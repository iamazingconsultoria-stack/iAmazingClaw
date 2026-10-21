'use strict';
// Conta do painel: a pessoa vê o usuário de entrada e troca a senha. Para trocar, pede a senha atual de novo,
// assim uma sessão esquecida aberta em outro aparelho não troca a senha sozinha.

const { parseHash } = require('./auth');
const { caminhoWebEnv, gravaHashNoEnvArquivo } = require('./primeiro-acesso');

function criarConta({ config, auth, log }) {
  const webEnv = caminhoWebEnv(config);
  const erro = (status, msg, extra) => ({ status, corpo: Object.assign({ ok: false, erro: msg }, extra || {}) });

  return {
    dados() {
      return { ok: true, usuario: auth.usuario };
    },

    async trocaSenha(dados, ip) {
      const { atual, nova, confirmacao } = dados || {};
      if (typeof atual !== 'string' || !atual) return erro(400, 'Digite a senha atual.');
      if (typeof nova !== 'string') return erro(400, 'Digite a senha nova.');
      if (nova !== confirmacao) return erro(400, 'As senhas novas não conferem.');
      if (nova.length < 12) return erro(400, `A senha nova precisa ter pelo menos 12 caracteres (a sua tem ${nova.length}).`);
      if (nova.toLowerCase() === 'admin') return erro(400, 'Essa senha é fácil demais de adivinhar. Escolha outra.');
      if (nova === atual) return erro(400, 'A senha nova precisa ser diferente da atual.');

      const confere = await auth.verificaSenha(auth.usuario, atual, ip);
      if (!confere.ok) {
        if (confere.limite) return erro(429, confere.erro, { retryAfter: confere.retryAfter });
        return erro(403, confere.trancado ? confere.erro : 'A senha atual não confere.');
      }

      let hash;
      try {
        hash = await auth.gerarHash(nova);
      } catch (e) {
        if (e.ocupado) return erro(429, e.message, { retryAfter: 2 });
        log('erro', `Conta: falha ao gerar o hash da senha nova (${e.message}).`);
        return erro(500, 'Não consegui processar a senha agora. Tente de novo em instantes.');
      }
      const valida = parseHash(hash);
      if (valida.erro) {
        log('erro', `Conta: o hash da senha nova não foi aceito (${valida.erro}). Nada foi trocado.`);
        return erro(500, 'Não consegui preparar a senha nova. Nada foi trocado; tente de novo.');
      }

      try {
        gravaHashNoEnvArquivo(webEnv, hash);
      } catch (e) {
        log('erro', `Conta: não consegui gravar a senha nova em ${webEnv} (${e.code || e.message}). A senha antiga continua valendo.`);
        return erro(500, `Não consegui gravar a senha nova no servidor (${e.code || e.message}). A senha antiga continua valendo.`);
      }
      auth.definirHash(hash);
      log('info', `Conta: senha trocada para ${auth.usuario} (ip ${ip}).`);
      return { status: 200, corpo: { ok: true, mensagem: 'Senha trocada. No próximo acesso, use a senha nova.' } };
    },
  };
}

module.exports = { criarConta };
