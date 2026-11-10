// compras.js: a política de compras do agente, que o DONO edita pela aba Compras.
//
// O QUE É. O arquivo `<agentDir>/.iaclaw/compras.json` diz em que sites o agente pode
// comprar, quanto por compra, quanto por mês e quando pedir aprovação. Quem LÊ esse arquivo
// e decide é o porteiro `scripts/compras.py` (skill `compras`). Este módulo é o outro lado:
// deixa o dono ver e mudar a política sem editar JSON à mão, e mostra o que já foi gasto.
//
// A RÉGUA DE VALIDAÇÃO É A MESMA DO PORTEIRO. O porteiro bloqueia política inválida, então
// gravar uma aqui deixaria o agente sem poder comprar, em silêncio. Por isso o que ele
// recusaria, esta tela recusa antes, com o motivo escrito.
//
// SÓ O DONO MUDA. A rota que grava é fechada para chave de API (ver `soHumano` no server.js):
// um assistente com token não afrouxa o próprio limite. Cada mudança vai para
// `.iaclaw/logs/permissoes.log`, o mesmo registro que o Gmail usa.
//
// NÃO GUARDA NENHUM DADO DE PAGAMENTO. Só domínios, valores e a regra de aprovação.

const fs = require('fs');
const path = require('path');

const MODELO = Object.freeze({
  habilitado: false,
  moeda: 'BRL',
  sites_permitidos: [],
  limite_por_compra: 0,
  limite_mensal: 0,
  aprovacao: 'sempre',
  aprovar_acima_de: 0,
});

const MAX_SITES = 50;
const MAX_VALOR = 1e9;
const STATUS_VALIDOS = ['proposta', 'aprovada', 'concluida', 'cancelada', 'falhou', 'bloqueada'];

/** `https://www.Loja.com.br/x` e `loja.com.br` viram `www.loja.com.br` e `loja.com.br`. */
function normalizarDominio(entrada) {
  const s = String(entrada == null ? '' : entrada).trim().toLowerCase();
  if (!s) return { erro: 'Há um site em branco na lista.' };
  let host;
  try {
    host = new URL(s.includes('://') ? s : `https://${s}`).hostname;
  } catch {
    return { erro: `"${entrada}" não parece um endereço de site.` };
  }
  host = host.replace(/\.$/, '');
  if (!host || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) {
    return { erro: `"${entrada}" não parece um endereço de site (ex.: loja.com.br).` };
  }
  return { host };
}

function numero(v, rotulo) {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > MAX_VALOR) {
    return { erro: `${rotulo} precisa ser um número maior ou igual a zero.` };
  }
  return { n: Math.round(n * 100) / 100 };
}

/** Valida a entrada da tela e devolve { politica } ou { erro }. */
function validar(entrada) {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
    return { erro: 'Política inválida.' };
  }
  const sites = [];
  const lista = Array.isArray(entrada.sites_permitidos) ? entrada.sites_permitidos : [];
  if (lista.length > MAX_SITES) return { erro: `No máximo ${MAX_SITES} sites.` };
  for (const item of lista) {
    const r = normalizarDominio(item);
    if (r.erro) return { erro: r.erro };
    if (!sites.includes(r.host)) sites.push(r.host);
  }
  const porCompra = numero(entrada.limite_por_compra, 'O limite por compra');
  if (porCompra.erro) return { erro: porCompra.erro };
  const mensal = numero(entrada.limite_mensal, 'O limite mensal');
  if (mensal.erro) return { erro: mensal.erro };
  const acima = numero(entrada.aprovar_acima_de == null ? 0 : entrada.aprovar_acima_de, 'O valor a partir do qual pede aprovação');
  if (acima.erro) return { erro: acima.erro };
  if (!['sempre', 'acima_de'].includes(entrada.aprovacao)) {
    return { erro: 'A regra de aprovação deve ser "sempre" ou "acima_de".' };
  }
  const moeda = String(entrada.moeda || 'BRL').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(moeda)) return { erro: 'A moeda deve ter três letras (ex.: BRL).' };
  if (mensal.n < porCompra.n) {
    return { erro: 'O limite mensal não pode ser menor que o limite por compra.' };
  }
  if (entrada.habilitado === true && sites.length === 0) {
    return { erro: 'Para ligar as compras, inclua ao menos um site permitido.' };
  }
  return {
    politica: {
      habilitado: entrada.habilitado === true,
      moeda,
      sites_permitidos: sites,
      limite_por_compra: porCompra.n,
      limite_mensal: mensal.n,
      aprovacao: entrada.aprovacao,
      aprovar_acima_de: acima.n,
    },
  };
}

function buildCompras(config) {
  const dir = path.join(config.agentDir, '.iaclaw');
  const arquivo = path.join(dir, 'compras.json');
  const logCompras = path.join(dir, 'logs', 'compras.log');
  const logPermissoes = path.join(dir, 'logs', 'permissoes.log');

  function lerPolitica() {
    try {
      const bruto = JSON.parse(fs.readFileSync(arquivo, 'utf-8'));
      return { existe: true, politica: { ...MODELO, ...bruto } };
    } catch (e) {
      if (e.code === 'ENOENT') return { existe: false, politica: { ...MODELO } };
      return { existe: true, politica: { ...MODELO }, ilegivel: `O arquivo da política está ilegível (${e.message}). Salvar de novo aqui o conserta.` };
    }
  }

  function lerEventos() {
    let texto = '';
    try { texto = fs.readFileSync(logCompras, 'utf-8'); } catch { return []; }
    const eventos = [];
    for (const linha of texto.split('\n')) {
      if (!linha.trim()) continue;
      try { eventos.push(JSON.parse(linha)); } catch { /* linha estragada não derruba a tela */ }
    }
    return eventos;
  }

  function estado() {
    const { existe, politica, ilegivel } = lerPolitica();
    const mes = new Date().toISOString().slice(0, 7);
    const eventos = lerEventos();
    const gastoMes = eventos
      .filter((e) => e && e.status === 'concluida' && String(e.quando || '').startsWith(mes))
      .reduce((s, e) => s + (Number(e.valor) || 0), 0);
    const recentes = eventos
      .filter((e) => e && STATUS_VALIDOS.includes(e.status))
      .slice(-20)
      .reverse();
    return {
      existe,
      ilegivel: ilegivel || null,
      politica,
      gastoMes: Math.round(gastoMes * 100) / 100,
      recentes,
    };
  }

  function salvar(entrada, quem) {
    const v = validar(entrada);
    if (v.erro) return { erro: v.erro, status: 400 };
    const antes = lerPolitica().politica;
    try {
      fs.mkdirSync(path.dirname(logPermissoes), { recursive: true });
      // Escrita atômica: o porteiro nunca lê um arquivo pela metade.
      const tmp = `${arquivo}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify(v.politica, null, 2)}\n`, { mode: 0o600 });
      fs.renameSync(tmp, arquivo);
      const resumo = (p) => `habilitado=${p.habilitado} sites=${(p.sites_permitidos || []).join(',') || '-'} `
        + `porCompra=${p.limite_por_compra} mensal=${p.limite_mensal} aprovacao=${p.aprovacao}`
        + `${p.aprovacao === 'acima_de' ? `(${p.aprovar_acima_de})` : ''}`;
      fs.appendFileSync(logPermissoes,
        `${new Date().toISOString()} compras alterado por ${quem || 'dono'} (painel): ${resumo(antes)} -> ${resumo(v.politica)}\n`);
    } catch (e) {
      return { erro: `Não consegui gravar a política: ${e.message}`, status: 500 };
    }
    return { ok: true, ...estado() };
  }

  return { estado, salvar, arquivo };
}

module.exports = { buildCompras, validar, normalizarDominio, MODELO };
