/* reuniao.js: mostra quem está na reunião e a conversa, e deixa o dono escrever nela. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const aviso = (t) => { $('reAviso').textContent = t || ''; };

  // Cada linha da conversa é "**Nome** (hora): texto". Linhas que não casam aparecem inteiras.
  const RX = /^\*\*(.+?)\*\*\s*(?:\(([^)]*)\))?:\s*([\s\S]*)$/;
  let ultimoTexto = null;
  // Só refaz a lista quando chegou mensagem nova, e mantém a posição de leitura de quem subiu para ler.
  function pintaMensagens(texto, forcaFim) {
    const caixa = $('reMensagens');
    const atual = String(texto || '');
    if (atual === ultimoTexto && !forcaFim) return;
    const primeira = ultimoTexto === null;
    ultimoTexto = atual;
    const posicao = caixa.scrollTop;
    const noFim = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 40;
    caixa.textContent = '';
    const linhas = atual.split('\n').map(l => l.trim()).filter(Boolean);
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
    caixa.scrollTop = primeira || noFim || forcaFim ? caixa.scrollHeight : posicao;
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

  async function carrega(forcaFim) {
    try {
      const r = await fetch('/api/v1/reuniao', { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok === false) throw new Error((d && d.error) || ('a API respondeu ' + r.status));
      pintaGente(d.participantes || []);
      pintaMensagens(d.texto, forcaFim);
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
      await carrega(true);
    } catch (e) {
      aviso('Não consegui enviar: ' + e.message);
    } finally {
      botao.disabled = false;
    }
  });

  /* Microfone: grava, manda para a transcrição e põe o texto no campo, para o dono revisar e enviar. */
  let gravador = null, pedacos = [];
  const botaoMic = $('reMic');

  function marcaMic(gravando) {
    botaoMic.setAttribute('aria-pressed', gravando ? 'true' : 'false');
    botaoMic.title = gravando ? 'Parar e transcrever' : 'Falar';
  }

  async function transcreve(blob) {
    const fd = new FormData();
    fd.append('audio', blob, 'fala.webm');
    botaoMic.disabled = true;
    aviso('Transcrevendo a sua fala...');
    try {
      const r = await fetch('/api/v1/transcribe', { method: 'POST', body: fd });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok === false) throw new Error((d && (d.erro || d.error)) || ('a API respondeu ' + r.status));
      const campo = $('reTexto');
      const junto = (campo.value ? campo.value.trim() + ' ' : '') + (d.text || '').trim();
      campo.value = junto.trim();
      campo.focus();
      aviso('Confira o texto e toque em Enviar.');
    } catch (e) {
      aviso('Não consegui transcrever: ' + e.message);
    } finally {
      botaoMic.disabled = false;
    }
  }

  botaoMic.addEventListener('click', async () => {
    if (gravador && gravador.state === 'recording') { gravador.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { aviso('Este navegador não grava áudio. Escreva no campo de texto.'); return; }
    let fluxo;
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      aviso('Não consegui abrir o microfone: ' + (e.message || e.name));
      return;
    }
    pedacos = [];
    gravador = new MediaRecorder(fluxo);
    gravador.ondataavailable = (ev) => { if (ev.data && ev.data.size) pedacos.push(ev.data); };
    gravador.onstop = () => {
      fluxo.getTracks().forEach(t => t.stop());
      marcaMic(false);
      const blob = new Blob(pedacos, { type: gravador.mimeType || 'audio/webm' });
      if (blob.size >= 1024) transcreve(blob);
      else aviso('A gravação veio vazia. Toque no microfone, fale e toque de novo.');
    };
    gravador.start();
    marcaMic(true);
    aviso('Gravando... toque no microfone de novo para parar.');
  });

  carrega();
  setInterval(carrega, 15000);
})();
