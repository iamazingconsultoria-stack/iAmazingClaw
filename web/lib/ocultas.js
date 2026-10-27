'use strict';
// Mensagens apagadas da tela. O dono escolhe, no painel, o que sai da conversa; a mensagem some
// só da tela. A lista fica num arquivo por agente, em <dir>/<slug>.json, e o agente continua
// lembrando delas (o histórico do agente não é tocado).

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const RX_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const RX_ID = /^[0-9a-f]{16}$/;
const MAX_IDS = 500;

function criarOcultas({ dir, log }) {
  const arquivoDe = (slug) => {
    if (!RX_SLUG.test(String(slug || ''))) throw new Error('agente inválido');
    return path.join(dir, `${slug}.json`);
  };

  function lista(slug) {
    try {
      const d = JSON.parse(fs.readFileSync(arquivoDe(slug), 'utf8'));
      return Array.isArray(d.ids) ? d.ids.filter((x) => RX_ID.test(x)) : [];
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      log('erro', `Mensagens apagadas de ${slug}: não consegui ler o arquivo (${e.code || e.message}).`);
      return [];
    }
  }

  /** Acrescenta ids à lista. Devolve a lista inteira, sem repetição. */
  function oculta(slug, ids) {
    if (!Array.isArray(ids) || !ids.length) throw new Error('escolha pelo menos uma mensagem');
    if (ids.length > MAX_IDS) throw new Error(`no máximo ${MAX_IDS} mensagens de uma vez`);
    if (!ids.every((x) => typeof x === 'string' && RX_ID.test(x))) throw new Error('uma das mensagens escolhidas não é válida');
    const atual = new Set(lista(slug));
    for (const id of ids) atual.add(id);
    const novo = [...atual];
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const arquivo = arquivoDe(slug);
    const tmp = `${arquivo}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ versao: 1, ids: novo }) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, arquivo);
    log('info', `Mensagens apagadas da tela de ${slug}: ${ids.length} (total ${novo.length}).`);
    return novo;
  }

  return { lista, oculta };
}

module.exports = { criarOcultas, RX_ID };
