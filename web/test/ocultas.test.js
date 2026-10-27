'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarOcultas } = require('../lib/ocultas');

const ID1 = 'a1b2c3d4e5f60718';
const ID2 = '0011223344556677';

function novo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocultas-'));
  const avisos = [];
  return { dir, avisos, o: criarOcultas({ dir: path.join(dir, 'ocultas'), log: (n, t) => avisos.push([n, t]) }) };
}

test('sem arquivo, a lista começa vazia', () => {
  const { o } = novo();
  assert.deepEqual(o.lista('nexi'), []);
});

test('acrescenta ids sem repetir e guarda por agente', () => {
  const { o } = novo();
  assert.deepEqual(o.oculta('nexi', [ID1]), [ID1]);
  assert.deepEqual(o.oculta('nexi', [ID1, ID2]), [ID1, ID2]);
  assert.deepEqual(o.lista('nexi'), [ID1, ID2]);
  assert.deepEqual(o.lista('val'), []);
});

test('recusa id fora do formato, lista vazia e slug inválido', () => {
  const { o } = novo();
  assert.throws(() => o.oculta('nexi', []), /pelo menos uma/);
  assert.throws(() => o.oculta('nexi', ['../x']), /não é válida/);
  assert.throws(() => o.oculta('nexi', [ID1, 5]), /não é válida/);
  assert.throws(() => o.oculta('../nexi', [ID1]), /agente inválido/);
});

test('recusa mais de 500 de uma vez', () => {
  const { o } = novo();
  const muitos = Array.from({ length: 501 }, (_, i) => i.toString(16).padStart(16, '0'));
  assert.throws(() => o.oculta('nexi', muitos), /no máximo 500/);
});

test('arquivo corrompido não derruba: volta lista vazia e avisa', () => {
  const { o, dir, avisos } = novo();
  fs.mkdirSync(path.join(dir, 'ocultas'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ocultas', 'nexi.json'), '{ruim');
  assert.deepEqual(o.lista('nexi'), []);
  assert.equal(avisos.length, 1);
});
