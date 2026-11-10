// compras.js: a tela da aba Compras.
//
// O QUE ELA FAZ: o dono registra os sites em que o agente pode comprar e os limites de gasto,
// e vê o que já foi comprado neste mês. Quem decide cada compra é o porteiro
// (scripts/compras.py, skill `compras`); esta tela só edita a política que ele lê.
//
// TRÊS COISAS QUE ELA PRECISA DIZER:
//   1. COMEÇA DESLIGADA. Sem política ligada e com ao menos um site, o agente não compra nada.
//   2. A TELA NÃO GUARDA CARTÃO. Login, 2FA e pagamento ficam com o dono, pela aba Tela. O
//      agente paga com o método que já está salvo na conta do site.
//   3. O LIMITE QUE PROTEGE DE VERDADE É O DO CARTÃO. Esta política segura engano e texto
//      malicioso; um cartão virtual com teto segura qualquer coisa.
//
// Como a aba Cofre, este arquivo NÃO usa o `API.get`: ele preserva o motivo do erro que o
// servidor escreveu, que numa tela de dinheiro vale mais que um "não funcionou".

(function () {
  const BASE = window.IACLAW_BASE || '';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function quando(iso) {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function dinheiro(v, moeda) {
    const n = Number(v) || 0;
    try { return n.toLocaleString('pt-BR', { style: 'currency', currency: moeda || 'BRL' }); } catch { return n.toFixed(2); }
  }

  async function chamar(url, opcoes) {
    let res;
    try {
      res = await fetch(BASE + url, opcoes);
    } catch (e) {
      return { ok: false, status: 0, corpo: { error: `Não alcancei o painel: ${e.message}` } };
    }
    if (res.status === 401) { window.location = BASE + '/login.html'; return { ok: false, status: 401, corpo: {} }; }
    let corpo = {};
    try { corpo = await res.json(); } catch { /* resposta sem json */ }
    return { ok: res.ok, status: res.status, corpo };
  }

  function motivoDoErro(r) {
    const c = r.corpo || {};
    if (c.error && c.howToFix) return `${c.error} ${c.howToFix}`;
    return c.error || `O painel respondeu ${r.status}.`;
  }

  const SELO = {
    proposta: ['aguardando você', 'A compra foi montada e espera o seu "pode comprar".'],
    aprovada: ['aprovada', 'Você aprovou, ou a regra dispensou a aprovação.'],
    concluida: ['concluída', 'A compra foi feita e conta no limite do mês.'],
    cancelada: ['cancelada', 'Você disse que não, ou o agente desistiu.'],
    falhou: ['falhou', 'O pagamento não passou. Não foi cobrado pelo agente.'],
    bloqueada: ['bloqueada', 'O porteiro recusou: fora da política.'],
  };

  let dados = null;
  let sites = [];
  let aviso = null;
  let ocupado = false;

  function raiz() { return document.getElementById('compras-root'); }

  function passosDoTutorial() {
    return [
      { chave: 'tela', alvo: null, titulo: 'Aqui você autoriza o agente a comprar',
        corpo: 'O agente só compra em sites que você listar aqui, até os limites que você definir, e (por padrão) só depois do seu "pode comprar" no chat. Começa desligado.',
        porque: 'Dinheiro é o caso em que a regra precisa valer no dia em que o agente se enganar. Por isso quem decide cada compra é um script que lê esta política, e não o julgamento do agente.' },
      { chave: 'sites', alvo: '#compras-root .compras-sites', titulo: 'Sites autorizados',
        corpo: 'Escreva o endereço (loja.com.br) e clique em adicionar. Vale também para www.loja.com.br e outros subdomínios, mas não para um endereço parecido.',
        porque: 'Uma lista curta e conhecida é a melhor defesa contra uma página que finge ser a loja certa.' },
      { chave: 'limites', alvo: '#compras-root .compras-limites', titulo: 'Limites e aprovação',
        corpo: 'O limite por compra e o mensal incluem frete. Com "sempre", o agente pede a sua aprovação em toda compra; com "acima de", só nas maiores que o valor que você escolher.',
        porque: 'Comece com aprovação sempre. Só afrouxe depois de ver o agente comprando certo algumas vezes.' },
      { chave: 'pagamento', alvo: '#compras-root .compras-pagamento', titulo: 'O pagamento fica com você',
        corpo: 'Esta tela não guarda cartão. Você entra na conta da loja pela aba Tela, deixa um método de pagamento salvo, e o agente usa esse. O ideal é um cartão virtual com teto de valor.',
        porque: 'A política segura engano e texto malicioso, mas o teto do cartão segura qualquer falha. É a única proteção que não depende do agente.' },
    ];
  }

  function aviso_() {
    if (!aviso) return '';
    const classe = aviso.tipo === 'erro' ? 'app-erro' : 'cofre-ok';
    const titulo = aviso.tipo === 'erro' ? '<strong>Não consegui fazer isto.</strong>' : '';
    return `<div class="${classe} cofre-aviso">${titulo}<p>${esc(aviso.texto)}</p></div>`;
  }

  function blocoSites() {
    const itens = sites.length
      ? sites.map((s, i) => `<li><code>${esc(s)}</code>
          <button type="button" class="btn-leve compras-tirar" data-i="${i}" title="Tira este site da lista (vale ao salvar).">tirar</button></li>`).join('')
      : '<li class="compras-vazio">Nenhum site autorizado ainda. Sem site, o agente não compra.</li>';
    return `<div class="cartao compras-sites">
        <div class="section-title">Sites autorizados
          <button type="button" class="app-ajuda-secao" data-tutorial="sites" aria-label="O que são os sites autorizados" title="O que são os sites autorizados">?</button>
        </div>
        <ul class="compras-lista">${itens}</ul>
        <div class="cofre-campo">
          <label for="compras-novo-site">Adicionar site</label>
          <input type="text" id="compras-novo-site" spellcheck="false" autocomplete="off" placeholder="loja.com.br">
        </div>
        <div class="cofre-botoes"><button type="button" class="btn-leve" id="compras-add">adicionar</button></div>
      </div>`;
  }

  function blocoLimites() {
    const p = dados.politica;
    return `<div class="cartao compras-limites">
        <div class="section-title">Limites e aprovação
          <button type="button" class="app-ajuda-secao" data-tutorial="limites" aria-label="Como funcionam os limites" title="Como funcionam os limites">?</button>
        </div>
        <div class="cofre-campo"><label for="compras-por">Limite por compra (${esc(p.moeda)}, com frete)</label>
          <input type="text" inputmode="decimal" id="compras-por" value="${esc(p.limite_por_compra)}"></div>
        <div class="cofre-campo"><label for="compras-mes">Limite por mês (${esc(p.moeda)})</label>
          <input type="text" inputmode="decimal" id="compras-mes" value="${esc(p.limite_mensal)}"></div>
        <div class="cofre-campo"><label for="compras-aprov">Aprovação</label>
          <select id="compras-aprov">
            <option value="sempre"${p.aprovacao === 'sempre' ? ' selected' : ''}>Sempre (recomendado)</option>
            <option value="acima_de"${p.aprovacao === 'acima_de' ? ' selected' : ''}>Só acima de um valor</option>
          </select></div>
        <div class="cofre-campo" id="compras-acima-linha"${p.aprovacao === 'acima_de' ? '' : ' hidden'}>
          <label for="compras-acima">Pedir aprovação acima de (${esc(p.moeda)})</label>
          <input type="text" inputmode="decimal" id="compras-acima" value="${esc(p.aprovar_acima_de)}"></div>
      </div>`;
  }

  function blocoLigar() {
    const p = dados.politica;
    return `<div class="cartao compras-ligar">
        <div class="section-title">Compras ${p.habilitado ? '<span class="cofre-selo ativa">ligadas</span>' : '<span class="cofre-selo revogada">desligadas</span>'}</div>
        <label class="compras-check"><input type="checkbox" id="compras-hab"${p.habilitado ? ' checked' : ''}>
          Permitir que o agente compre, dentro desta política</label>
        <p class="ajuda-secao">Gasto concluído neste mês: <b>${esc(dinheiro(dados.gastoMes, p.moeda))}</b>
          de ${esc(dinheiro(p.limite_mensal, p.moeda))}.</p>
        <div class="cofre-botoes"><button type="button" class="btn-principal" id="compras-salvar">salvar a política</button></div>
      </div>`;
  }

  function blocoPagamento() {
    return `<div class="cartao compras-pagamento">
        <div class="section-title">O pagamento fica com você
          <button type="button" class="app-ajuda-secao" data-tutorial="pagamento" aria-label="Onde fica o pagamento" title="Onde fica o pagamento">?</button>
        </div>
        <p class="ajuda-secao">Esta tela <b>não guarda cartão, CVV nem senha</b>. Entre na conta da loja pela aba <b>Tela</b>
          e deixe um método de pagamento salvo: o agente usa esse. Login e 2FA são sempre seus.</p>
        <p class="ajuda-secao"><b>A proteção que não depende do agente</b> é o teto do cartão. Prefira um cartão virtual com
          limite, ou saldo pré-pago só para ele. A política acima segura engano e texto malicioso, não um agente decidido
          a contorná-la.</p>
      </div>`;
  }

  function blocoHistorico() {
    const ev = dados.recentes || [];
    if (!ev.length) {
      return `<div class="cartao"><div class="section-title">Compras recentes</div>
        <div class="app-vazio"><strong>Nenhuma compra registrada ainda.</strong></div></div>`;
    }
    const linhas = ev.map((e) => {
      const s = SELO[e.status] || [e.status, ''];
      return `<tr>
        <td data-rot="Quando">${esc(quando(e.quando))}</td>
        <td data-rot="Site">${esc(e.site)}</td>
        <td data-rot="Item">${esc(e.item)}${e.ref ? ` <code>${esc(e.ref)}</code>` : ''}</td>
        <td data-rot="Valor">${esc(dinheiro(e.valor, dados.politica.moeda))}</td>
        <td data-rot="Estado"><span class="cofre-selo origem" title="${esc(s[1])}">${esc(s[0])}</span></td></tr>`;
    }).join('');
    return `<div class="cartao"><div class="section-title">Compras recentes</div>
      <table class="pixel-table cofre-tabela"><thead><tr><th>Quando</th><th>Site</th><th>Item</th><th>Valor</th><th>Estado</th></tr></thead>
      <tbody>${linhas}</tbody></table></div>`;
  }

  function desenhar() {
    const r = raiz();
    if (!r) return;
    if (!dados) { r.innerHTML = '<div class="app-carregando">Carregando...</div>'; return; }
    const ajuda = 'Em que sites o agente pode comprar e até quanto. Começa desligado, e o pagamento fica sempre com você.';
    r.innerHTML = `<div class="app-cabeca">
        <div class="app-cabeca-linha"><h2 title="${esc(ajuda)}">Compras do agente</h2>
          <button type="button" class="app-tutorial-abrir" id="compras-tutorial" title="Uma visita guiada por esta tela.">Tutorial</button>
          <button type="button" class="app-ajuda-secao" data-tutorial="tela" aria-label="O que é esta tela" title="O que é esta tela">?</button></div>
        <p>${esc(ajuda)}</p></div>
      ${aviso_()}
      ${dados.ilegivel ? `<div class="app-erro"><strong>Atenção.</strong><p>${esc(dados.ilegivel)}</p></div>` : ''}
      ${blocoLigar()}${blocoSites()}${blocoLimites()}${blocoPagamento()}${blocoHistorico()}`;
    ligar();
  }

  function ligar() {
    const r = raiz();
    const abrir = (chave) => window.DGTutorial && window.DGTutorial.abrir(passosDoTutorial(), chave);
    const t = r.querySelector('#compras-tutorial');
    if (t) t.addEventListener('click', () => abrir('tela'));
    r.querySelectorAll('[data-tutorial]').forEach((b) => b.addEventListener('click', () => abrir(b.dataset.tutorial)));
    r.querySelectorAll('.compras-tirar').forEach((b) => b.addEventListener('click', () => {
      sites.splice(Number(b.dataset.i), 1); lembrarCampos(); desenhar();
    }));
    r.querySelector('#compras-add').addEventListener('click', adicionar);
    r.querySelector('#compras-novo-site').addEventListener('keydown', (e) => { if (e.key === 'Enter') adicionar(); });
    r.querySelector('#compras-aprov').addEventListener('change', (e) => {
      r.querySelector('#compras-acima-linha').hidden = e.target.value !== 'acima_de';
    });
    r.querySelector('#compras-salvar').addEventListener('click', salvar);
  }

  // Quem remove ou adiciona um site redesenha a tela; sem isto o que foi digitado nos limites sumiria.
  function lembrarCampos() {
    const r = raiz();
    const v = (id) => { const e = r.querySelector(id); return e ? e.value : null; };
    const p = dados.politica;
    if (v('#compras-por') !== null) p.limite_por_compra = v('#compras-por');
    if (v('#compras-mes') !== null) p.limite_mensal = v('#compras-mes');
    if (v('#compras-aprov') !== null) p.aprovacao = v('#compras-aprov');
    if (v('#compras-acima') !== null) p.aprovar_acima_de = v('#compras-acima');
    const h = r.querySelector('#compras-hab');
    if (h) p.habilitado = h.checked;
  }

  function adicionar() {
    const campo = raiz().querySelector('#compras-novo-site');
    const valor = campo.value.trim();
    if (!valor) return;
    lembrarCampos();
    // A validação de verdade é do servidor (mesma régua do porteiro); aqui só evita duplicar.
    if (!sites.includes(valor.toLowerCase())) sites.push(valor.toLowerCase());
    desenhar();
  }

  async function salvar() {
    if (ocupado) return;
    lembrarCampos();
    const p = dados.politica;
    ocupado = true;
    const r = await chamar('/api/compras', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        habilitado: p.habilitado, moeda: p.moeda, sites_permitidos: sites,
        limite_por_compra: p.limite_por_compra, limite_mensal: p.limite_mensal,
        aprovacao: p.aprovacao, aprovar_acima_de: p.aprovar_acima_de,
      }),
    });
    ocupado = false;
    if (r.ok) {
      dados = r.corpo; sites = [...(dados.politica.sites_permitidos || [])];
      aviso = { tipo: 'ok', texto: dados.politica.habilitado
        ? 'Política salva. As compras estão ligadas e valem já na próxima conversa, sem reiniciar o agente.'
        : 'Política salva. As compras continuam desligadas.' };
    } else {
      aviso = { tipo: 'erro', texto: motivoDoErro(r) };
    }
    desenhar();
  }

  async function carregar() {
    const r = await chamar('/api/compras');
    if (!r.ok) {
      const el = raiz();
      if (el) el.innerHTML = `<div class="app-erro"><strong>Não consegui abrir as compras.</strong><p>${esc(motivoDoErro(r))}</p></div>`;
      return;
    }
    dados = r.corpo; sites = [...(dados.politica.sites_permitidos || [])];
    desenhar();
  }

  window.DGCompras = { carregar };
})();
