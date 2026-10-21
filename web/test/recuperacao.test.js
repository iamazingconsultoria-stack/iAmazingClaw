'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { criarAuth } = require('../lib/auth');
const { criarRecuperacao, montaMensagem } = require('../lib/recuperacao');
const { pastaTemp } = require('./ajuda');

function montaTeste(extra) {
  const dir = pastaTemp();
  const config = {
    env: Object.assign({
      IACLAW_PANEL_USER: 'Nexi', IACLAW_PANEL_EMAIL: 'dono@exemplo.com', IACLAW_PANEL_URL: 'https://painel.exemplo.com/',
      IACLAW_PRIMEIRO_ACESSO: path.join(dir, 'primeiro-acesso.json'), IACLAW_WEB_ENV: path.join(dir, 'web.env'),
    }, extra || {}),
    dataDir: dir, sessaoDias: 1, proxiesConfiaveis: [],
  };
  const auth = criarAuth({ config, log: () => {} });
  const enviados = [];
  const rec = criarRecuperacao({ config, auth, log: () => {}, enviar: async (p, a, c) => { enviados.push({ p, a, c }); } });
  return { config, rec, enviados };
}

test('esqueci o usuário manda o usuário para o e-mail cadastrado', async () => {
  const { rec, enviados } = montaTeste();
  const r = await rec.pedido('usuario', '1.1.1.1');
  assert.equal(r.status, 200);
  assert.equal(enviados[0].p, 'dono@exemplo.com');
  assert.match(enviados[0].c, /Nexi/);
});

test('esqueci a senha manda um link de uso único, e só o hash fica no disco', async () => {
  const { config, rec, enviados } = montaTeste();
  assert.equal((await rec.pedido('senha', '1.1.1.1')).status, 200);
  const link = enviados[0].c.match(/(https:\/\/\S+)/)[1];
  assert.match(link, /^https:\/\/painel\.exemplo\.com\/primeiro-acesso#/);
  const token = link.split('#')[1];
  const texto = fs.readFileSync(config.env.IACLAW_PRIMEIRO_ACESSO, 'utf8');
  assert.ok(!texto.includes(token));
  assert.equal(JSON.parse(texto).token_sha256, crypto.createHash('sha256').update(token).digest('hex'));
});

test('limite de pedidos por IP e tipo inválido', async () => {
  const { rec } = montaTeste();
  for (let i = 0; i < 5; i++) await rec.pedido('usuario', '2.2.2.2');
  assert.equal((await rec.pedido('usuario', '2.2.2.2')).status, 429);
  assert.equal((await rec.pedido('outra', '3.3.3.3')).status, 400);
});

test('sem e-mail configurado não envia e responde a mesma coisa', async () => {
  const { rec, enviados } = montaTeste({ IACLAW_PANEL_EMAIL: '' });
  const r = await rec.pedido('senha', '4.4.4.4');
  assert.equal(r.status, 200);
  assert.equal(enviados.length, 0);
});

test('a mensagem sai em UTF-8 com o assunto codificado', () => {
  const m = montaMensagem({ de: 'a@b.c', para: 'd@e.f', assunto: 'Trocar a senha', corpo: 'Olá, tudo bem?' });
  assert.match(m, /To: d@e\.f/);
  assert.match(m, /Content-Transfer-Encoding: base64/);
});
