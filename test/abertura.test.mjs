import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planejar } from '../ui/abertura.mjs';

test('planejar monta de cima para baixo, espalha entre os cursores e cabe no tempo', () => {
  const alvos = Array.from({ length: 26 }, (_, i) => ({ x: (i * 37) % 900, y: 600 - i * 20, w: 200, h: 80, texto: i % 3 ? undefined : 'Temas' }));
  const plano = planejar(alvos, 28);
  assert.equal(plano.length, 26);
  for (let i = 1; i < plano.length; i++) assert.ok(plano[i].alvo.y >= plano[i - 1].alvo.y);
  assert.equal(new Set(plano.map((p) => p.cursor)).size, 26);
  assert.ok(Math.max(...plano.map((p) => p.fim)) <= 2000, 'termina antes do limite da montagem');
  assert.ok(plano.filter((p) => p.alvo.texto).every((p) => p.digitar > 0));
});

test('planejar aguenta nenhuma peça e reaproveita cursores quando falta', () => {
  assert.deepEqual(planejar([]), []);
  const plano = planejar(Array.from({ length: 5 }, (_, i) => ({ x: 0, y: i, w: 10, h: 10 })), 2);
  assert.deepEqual(plano.map((p) => p.cursor), [0, 1, 0, 1, 0]);
});
