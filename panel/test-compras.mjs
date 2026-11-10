// test-compras.mjs: a política de compras que o dono edita na aba Compras.
//
// Roda contra uma pasta temporária. Confere duas coisas: a régua de validação, e que o
// arquivo gravado por esta tela é aceito pelo porteiro de verdade (scripts/compras.py), porque
// as duas pontas precisam concordar. `node test-compras.mjs` na pasta do painel.

import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { buildCompras, validar, normalizarDominio } = require('./lib/compras.js');

const RAIZ = fs.mkdtempSync(path.join(os.tmpdir(), 'compras-teste-'));
const compras = buildCompras({ agentDir: RAIZ });
const PORTEIRO = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'scripts', 'compras.py');

let falhas = 0;
function ok(condicao, oQue) {
  if (condicao) console.log(`  ok   ${oQue}`);
  else { console.log(`  FALHOU  ${oQue}`); falhas++; }
}
const base = { habilitado: true, moeda: 'BRL', sites_permitidos: ['loja.com.br'], limite_por_compra: 300, limite_mensal: 1000, aprovacao: 'sempre', aprovar_acima_de: 0 };
const porteiro = (...args) => spawnSync('python3', ['-I', PORTEIRO, ...args, '--ws', RAIZ], { encoding: 'utf-8' });

console.log('\nEndereços de site');
ok(normalizarDominio('https://WWW.Loja.com.br/carrinho?x=1').host === 'www.loja.com.br', 'URL vira domínio em minúsculas');
ok(normalizarDominio('loja.com.br').host === 'loja.com.br', 'domínio simples passa');
for (const ruim of ['', 'loja', 'loja com br', 'http://', '*.loja.com.br', 'loja..com', '-x.com'])
  ok(!!normalizarDominio(ruim).erro, `recusa "${ruim}"`);

console.log('\nValidação da política');
ok(!validar(base).erro, 'política correta passa');
ok(validar({ ...base, sites_permitidos: ['A.com', 'a.com'] }).politica.sites_permitidos.length === 1, 'sites repetidos viram um');
ok(!!validar({ ...base, sites_permitidos: [] }).erro, 'ligar sem nenhum site é recusado');
ok(!validar({ ...base, habilitado: false, sites_permitidos: [] }).erro, 'desligada sem sites é permitido');
ok(!!validar({ ...base, limite_por_compra: -1 }).erro, 'limite negativo recusado');
ok(!!validar({ ...base, limite_por_compra: 'abc' }).erro, 'limite que não é número recusado');
ok(!!validar({ ...base, limite_mensal: Infinity }).erro, 'limite infinito recusado');
ok(!!validar({ ...base, limite_mensal: 100 }).erro, 'mensal menor que o por compra recusado');
ok(!!validar({ ...base, aprovacao: 'nunca' }).erro, 'regra de aprovação inventada recusada');
ok(!!validar({ ...base, moeda: 'REAL' }).erro, 'moeda com mais de 3 letras recusada');
ok(validar({ ...base, limite_por_compra: '99,90' }).politica.limite_por_compra === 99.9, 'vírgula decimal aceita');
ok(!!validar(null).erro && !!validar([]).erro, 'corpo inválido recusado');
ok(!!validar({ ...base, sites_permitidos: Array(51).fill('a.com') }).erro, 'mais de 50 sites recusado');

console.log('\nEstado inicial');
let e = compras.estado();
ok(e.existe === false && e.politica.habilitado === false, 'sem arquivo: desligada');
ok(e.gastoMes === 0 && e.recentes.length === 0, 'sem histórico');
ok(porteiro('checar', '--site', 'loja.com.br', '--valor', '10').status === 1, 'o porteiro bloqueia enquanto não há política');

console.log('\nGravar');
ok(!!compras.salvar({ ...base, limite_por_compra: -5 }, 'Paulo').erro, 'entrada ruim não grava');
ok(!fs.existsSync(compras.arquivo), 'e nenhum arquivo é criado');
const s = compras.salvar(base, 'Paulo');
ok(s.ok === true && s.politica.habilitado === true, 'entrada boa grava');
ok((fs.statSync(compras.arquivo).mode & 0o777) === 0o600, 'arquivo com permissão 600');
const log = fs.readFileSync(path.join(RAIZ, '.iaclaw', 'logs', 'permissoes.log'), 'utf-8');
ok(/compras alterado por Paulo/.test(log), 'a mudança fica no permissoes.log com o nome de quem mudou');

console.log('\nO porteiro aceita o que a tela gravou');
let r = porteiro('checar', '--site', 'https://www.loja.com.br/x', '--valor', '50');
ok(r.status === 0 && JSON.parse(r.stdout).decisao === 'precisa_aprovacao', 'aprovação "sempre": precisa_aprovacao');
r = porteiro('checar', '--site', 'outra.com', '--valor', '50');
ok(r.status === 1, 'site fora da lista: bloqueada');
r = porteiro('checar', '--site', 'loja.com.br', '--valor', '400');
ok(r.status === 1, 'acima do limite por compra: bloqueada');
compras.salvar({ ...base, aprovacao: 'acima_de', aprovar_acima_de: 100 }, 'Paulo');
r = porteiro('checar', '--site', 'loja.com.br', '--valor', '50');
ok(r.status === 0 && JSON.parse(r.stdout).decisao === 'pode_prosseguir', 'acima_de 100: compra de 50 segue sem aprovação');

console.log('\nHistórico e gasto do mês');
porteiro('registrar', '--status', 'concluida', '--site', 'loja.com.br', '--item', 'Cabo', '--valor', '80', '--ref', 'P1');
porteiro('registrar', '--status', 'cancelada', '--site', 'loja.com.br', '--item', 'Mouse', '--valor', '120');
fs.appendFileSync(path.join(RAIZ, '.iaclaw', 'logs', 'compras.log'), 'linha estragada\n');
e = compras.estado();
ok(e.gastoMes === 80, 'só a compra concluída conta no mês');
ok(e.recentes.length === 2 && e.recentes[0].status === 'cancelada', 'recentes: mais nova primeiro, linha estragada ignorada');

console.log('\nArquivo corrompido');
fs.writeFileSync(compras.arquivo, '{');
e = compras.estado();
ok(!!e.ilegivel && e.politica.habilitado === false, 'a tela avisa e mostra desligada');
ok(compras.salvar(base, 'Paulo').ok === true, 'salvar de novo conserta');

fs.rmSync(RAIZ, { recursive: true, force: true });
console.log(falhas ? `\n${falhas} falha(s)\n` : '\ntudo certo\n');
process.exit(falhas ? 1 : 0);
