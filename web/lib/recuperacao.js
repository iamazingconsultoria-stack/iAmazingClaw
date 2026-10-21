'use strict';
// Esqueci o usuário / esqueci a senha: manda a informação para o e-mail cadastrado (IACLAW_PANEL_EMAIL).
// Sempre responde a mesma coisa, para ninguém descobrir por aqui se um usuário existe.
// O envio usa o SMTP do Gmail, com a senha de app em IACLAW_SMTP_PASSWORD (web.env, permissão 600).
// A troca de senha reaproveita o link de primeiro acesso: um token de uso único, de 30 minutos.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { caminhoArquivo } = require('./primeiro-acesso');

const JANELA_MS = 15 * 60 * 1000;
const MAX_PEDIDOS = 5;
const VALIDADE_MS = 30 * 60 * 1000;
const SMTP_URL = 'smtps://smtp.gmail.com:465';
const MENSAGEM_OK = 'Se os dados estiverem certos, a mensagem chega no e-mail cadastrado em alguns minutos. Confira também a pasta de spam.';

const sha256hex = (v) => crypto.createHash('sha256').update(v).digest('hex');

function gravaAtomico(arquivo, texto) {
  const tmp = `${arquivo}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, texto, { mode: 0o600 });
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, arquivo);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* não existia */ }
    throw e;
  }
}

const cabecalhoAssunto = (texto) => `=?UTF-8?B?${Buffer.from(texto, 'utf8').toString('base64')}?=`;

/** Monta a mensagem em texto simples (UTF-8, corpo em base64 para não chegar truncado). */
function montaMensagem({ de, para, assunto, corpo }) {
  return [
    `From: IA Claw <${de}>`,
    `To: ${para}`,
    `Subject: ${cabecalhoAssunto(assunto)}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(corpo, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n'),
  ].join('\r\n');
}

/**
 * Envia um e-mail pelo SMTP do Gmail usando o curl. A senha vai num arquivo de configuração (600), não na linha de comando.
 * Devolve uma promessa; rejeita com a causa em português simples.
 */
function enviaEmail(config, para, assunto, corpo, log) {
  return new Promise((resolve, reject) => {
    const usuario = String(config.env.IACLAW_SMTP_USER || '').trim();
    const senha = String(config.env.IACLAW_SMTP_PASSWORD || '');
    if (!usuario || !senha) return reject(new Error('falta IACLAW_SMTP_USER ou IACLAW_SMTP_PASSWORD no web.env'));
    if (/["\\\r\n]/.test(senha) || /["\\\r\n]/.test(usuario)) return reject(new Error('a senha de envio tem caracteres que não podem ficar no arquivo de configuração'));
    const pasta = config.dataDir;
    const id = crypto.randomBytes(6).toString('hex');
    const msgArq = path.join(pasta, `recuperacao-${id}.eml`);
    const cfgArq = path.join(pasta, `recuperacao-${id}.curl`);
    const limpa = () => { for (const f of [msgArq, cfgArq]) { try { fs.unlinkSync(f); } catch (_) { /* já não existe */ } } };
    try {
      gravaAtomico(msgArq, montaMensagem({ de: usuario, para, assunto, corpo }));
      gravaAtomico(cfgArq, `user = "${usuario}:${senha}"\n`);
    } catch (e) {
      limpa();
      return reject(new Error(`não consegui preparar o envio (${e.code || e.message})`));
    }
    const args = ['--silent', '--show-error', '--max-time', '60', '-K', cfgArq, '--url', SMTP_URL,
      '--mail-from', usuario, '--mail-rcpt', para, '--upload-file', msgArq];
    execFile('curl', args, { timeout: 90000 }, (erro, _out, err) => {
      limpa();
      if (erro) {
        const motivo = String(err || erro.message || '').split('\n')[0].slice(0, 200);
        log('erro', `Recuperação: o envio falhou (${motivo}). Confira a senha de app do Gmail em IACLAW_SMTP_PASSWORD.`);
        return reject(new Error(motivo || 'o servidor de e-mail recusou o envio'));
      }
      resolve();
    });
  });
}

function criarRecuperacao({ config, auth, log, agora, enviar }) {
  const relogio = agora || (() => Date.now());
  const pedidos = new Map(); // ip -> [timestamps]
  const destino = () => String(config.env.IACLAW_PANEL_EMAIL || '').trim();
  const envio = enviar || ((para, assunto, corpo) => enviaEmail(config, para, assunto, corpo, log));

  function limite(ip) {
    const t = relogio();
    const lista = (pedidos.get(ip) || []).filter((x) => t - x < JANELA_MS);
    if (lista.length >= MAX_PEDIDOS) {
      pedidos.set(ip, lista);
      return true;
    }
    lista.push(t); pedidos.set(ip, lista);
    if (pedidos.size > 5000) for (const [k, v] of pedidos) if (!v.some((x) => t - x < JANELA_MS)) pedidos.delete(k);
    return false;
  }

  /** Grava um token de primeiro acesso novo (o antigo deixa de valer). Só o sha256 vai para o disco. */
  function novoLinkDeSenha() {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = relogio();
    const dado = { versao: 1, usuario: auth.usuario, token_sha256: sha256hex(token), criado: t, expira: t + VALIDADE_MS, usado_em: null };
    gravaAtomico(caminhoArquivo(config), JSON.stringify(dado) + '\n');
    return token;
  }

  return {
    async pedido(tipo, ip) {
      if (limite(ip || '?')) {
        log('aviso', `Recuperação: muitos pedidos seguidos (ip ${ip}).`);
        return { status: 429, corpo: { ok: false, erro: 'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.' }, retryAfter: 900 };
      }
      if (tipo !== 'usuario' && tipo !== 'senha') {
        return { status: 400, corpo: { ok: false, erro: 'Escolha se quer lembrar o usuário ou trocar a senha.' } };
      }
      const para = destino();
      const base = String(config.env.IACLAW_PANEL_URL || '').replace(/\/+$/, '');
      if (!para || !base) {
        log('erro', 'Recuperação: falta IACLAW_PANEL_EMAIL ou IACLAW_PANEL_URL no web.env. Nada foi enviado.');
        return { status: 200, corpo: { ok: true, mensagem: MENSAGEM_OK } };
      }
      try {
        if (tipo === 'usuario') {
          await envio(para, 'Seu usuário do painel', `Seu usuário para entrar no painel é: ${auth.usuario}\n\nSe você não pediu, pode ignorar esta mensagem.\n`);
        } else {
          const token = novoLinkDeSenha();
          await envio(para, 'Trocar a senha do painel', `Abra este link para cadastrar uma senha nova. Ele vale 30 minutos e funciona uma vez só:\n\n${base}/primeiro-acesso#${token}\n\nSe você não pediu, pode ignorar esta mensagem.\n`);
        }
        log('info', `Recuperação: pedido de ${tipo} enviado (ip ${ip}).`);
      } catch (e) {
        log('erro', `Recuperação: não enviei o e-mail (${e.message}).`);
      }
      return { status: 200, corpo: { ok: true, mensagem: MENSAGEM_OK } };
    },
  };
}

module.exports = { criarRecuperacao, montaMensagem, MENSAGEM_OK };
