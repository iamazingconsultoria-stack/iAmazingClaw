'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarSala } = require('../lib/sala');

test('sala: entrar cria a presença e sair a apaga', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sala-'));
  try {
    const sala = criarSala({ dir, log: () => {} });
    assert.equal(sala.naSala('git'), false);
    assert.equal(sala.define('git', true), true);
    assert.equal(fs.existsSync(path.join(dir, 'participantes', 'git')), true);
    assert.equal(sala.define('git', false), false);
    assert.equal(fs.existsSync(path.join(dir, 'participantes', 'git')), false);
    // sair de quem já saiu não dá erro
    assert.equal(sala.define('git', false), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
