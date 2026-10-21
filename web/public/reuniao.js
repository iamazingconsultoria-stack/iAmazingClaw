/* reuniao.js: mostra quem está na reunião e a conversa, e deixa o dono escrever nela. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const aviso = (t) => { $('reAviso').textContent = t || ''; };

  // Cada linha da conversa é "**Nome** (hora): texto". Linhas que não casam aparecem inteiras.
  const RX = /^\*\*(.+?)\*\*\s*(?:\(([^)]*)\))?:\s*([\s\S]*)$/;
  function pintaMensagens(texto) {
    const caixa = $('reMensagens');
    caixa.textContent = '';
    const linhas = String(texto || '').split('\n').map(l => l.trim()).filter(Boolean);
    if (!linhas.length) {
      const v = document.createElement('p'); v.className = 're-vazio';
      v.textContent = 'Ainda não há mensagens. Quando os agentes estiverem na sala, as ideias aparecem aqui.';
      caixa.appendChild(v); return;
    }
    for (const l of linhas) {
      const m = RX.exec(l);
      const bolha = document.createElement('div'); bolha.className = 're-msg';
      if (m) {
        const nome = document.createElement('b'); nome.textContent = m[1];
        bolha.appendChild(nome);
        if (m[2]) { const h = document.createElement('span'); h.textContent = m[2]; bolha.appendChild(h); }
        const p = document.createElement('p'); p.textContent = m[3];
        bolha.appendChild(p);
      } else {
        const p = document.createElement('p'); p.textContent = l; bolha.appendChild(p);
      }
      caixa.appendChild(bolha);
    }
    caixa.scrollTop = caixa.scrollHeight;
  }

  function pintaGente(lista) {
    const ul = $('reParticipantes');
    ul.textContent = '';
    for (const a of lista) {
      const li = document.createElement('li');
      const nome = document.createElement('span'); nome.textContent = a.nome;
      const chave = document.createElement('input');
      chave.type = 'checkbox'; chave.checked = !!a.na_sala; chave.dataset.sala = a.id;
      chave.setAttribute('aria-label', 'Sala de reunião: ' + a.nome);
      const estado = document.createElement('small'); estado.textContent = a.na_sala ? 'na sala' : 'fora';
      const rot = document.createElement('label'); rot.append(chave, ' ', estado);
      li.append(nome, rot);
      ul.appendChild(li);
      chave.addEventListener('change', () => mudaSala(chave, a));
    }
  }

  async function mudaSala(chave, a) {
    const quer = chave.checked;
    chave.disabled = true;
    try {
      const r = await fetch('/api/v1/sala/' + encodeURIComponent(a.id), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ na_sala: quer }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok === false) throw new Error((d && d.error) || ('a API respondeu ' + r.status));
      a.na_sala = d.na_sala;
      chave.checked = d.na_sala;
      chave.closest('label').querySelector('small').textContent = d.na_sala ? 'na sala' : 'fora';
      aviso('');
    } catch (e) {
      chave.checked = !quer;
      aviso('Não consegui mudar: ' + e.message);
    } finally {
      chave.disabled = false;
    }
  }

  async function carrega() {
    try {
      const r = await fetch('/api/v1/reuniao', { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok === false) throw new Error((d && d.error) || ('a API respondeu ' + r.status));
      pintaGente(d.participantes || []);
      pintaMensagens(d.texto);
    } catch (e) {
      aviso('Não consegui carregar a reunião: ' + e.message);
    }
  }

  $('reForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const campo = $('reTexto');
    const texto = campo.value.trim();
    if (!texto) return;
    const botao = ev.submitter || ev.target.querySelector('button');
    botao.disabled = true;
    try {
      const r = await fetch('/api/v1/reuniao', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texto }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok === false) throw new Error((d && d.error) || ('a API respondeu ' + r.status));
      campo.value = '';
      aviso('');
      await carrega();
    } catch (e) {
      aviso('Não consegui enviar: ' + e.message);
    } finally {
      botao.disabled = false;
    }
  });

  carrega();
  setInterval(carrega, 15000);
})();
