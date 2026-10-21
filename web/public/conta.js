/* conta.js: mostra o usuário de entrada do painel e troca a senha (pede a senha atual). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const aviso = (t, erro) => { const a = $('coAviso'); a.textContent = t || ''; a.classList.toggle('erro', !!erro); };

  async function carregaUsuario() {
    try {
      const r = await fetch('/api/v1/conta', { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok === false) throw new Error((d && d.erro) || ('a API respondeu ' + r.status));
      $('coUsuario').textContent = d.usuario || '(sem usuário cadastrado)';
    } catch (e) {
      $('coUsuario').textContent = '(não consegui carregar)';
      aviso('Não consegui carregar a conta: ' + e.message, true);
    }
  }

  $('coForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nova = $('coNova').value;
    const confirmacao = $('coConfirmacao').value;
    if (nova !== confirmacao) { aviso('As senhas novas não conferem.', true); return; }
    const botao = $('coBotao');
    botao.disabled = true;
    aviso('Trocando a senha...');
    try {
      const r = await fetch('/api/v1/conta/senha', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ atual: $('coAtual').value, nova, confirmacao }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d || d.ok === false) throw new Error((d && d.erro) || ('a API respondeu ' + r.status));
      ev.target.reset();
      aviso(d.mensagem || 'Senha trocada.');
    } catch (e) {
      aviso(e.message, true);
    } finally {
      botao.disabled = false;
    }
  });

  carregaUsuario();
})();
