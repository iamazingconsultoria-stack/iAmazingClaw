'use strict';
// Sala de reunião: quem está na sala é um arquivo por agente, em <dir>/participantes/<slug>.
// Quem cria e apaga o arquivo é este Web (como root). Os agentes só leem a lista.

const fs = require('node:fs');
const path = require('node:path');

function criarSala({ dir, log }) {
  const pasta = path.join(dir, 'participantes');

  function naSala(slug) {
    return fs.existsSync(path.join(pasta, slug));
  }

  /** Muda a presença de um agente. Devolve se ele ficou na sala. */
  function define(slug, ativo) {
    fs.mkdirSync(pasta, { recursive: true, mode: 0o755 });
    const arquivo = path.join(pasta, slug);
    if (ativo) fs.writeFileSync(arquivo, '', { flag: 'a', mode: 0o644 });
    else fs.rmSync(arquivo, { force: true });
    log('info', `Sala de reunião: ${slug} ${ativo ? 'entrou na sala' : 'saiu da sala'}.`);
    return naSala(slug);
  }

  const reuniao = path.join(dir, 'reuniao.md');
  const LIMITE_LEITURA = 64 * 1024;

  /** Últimas linhas da conversa da reunião. Os agentes e o dono escrevem aqui, uma linha por mensagem. */
  function lerReuniao() {
    let texto = '';
    try {
      const st = fs.statSync(reuniao);
      const fd = fs.openSync(reuniao, 'r');
      try {
        const tamanho = Math.min(st.size, LIMITE_LEITURA);
        const buf = Buffer.alloc(tamanho);
        fs.readSync(fd, buf, 0, tamanho, st.size - tamanho);
        texto = buf.toString('utf8');
      } finally { fs.closeSync(fd); }
    } catch (_) { return ''; }
    return texto;
  }

  /** O dono escreve na reunião. Quebras de linha viram espaço para cada mensagem ficar numa linha. */
  function anotarDono(texto, hora) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o1777 });
    const linha = `**Zarvos (dono)** (${hora}): ${String(texto).replace(/\s+/g, ' ').trim()}\n`;
    fs.appendFileSync(reuniao, linha, { mode: 0o666 });
    fs.chmodSync(reuniao, 0o666);
  }

  return { naSala, define, lerReuniao, anotarDono };
}

module.exports = { criarSala };
