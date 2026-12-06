const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { isFingerprint, isPdfPath, cleanRecents, upsertRecent, MAX_RECENTES } = require('../src/leitor/dados');

const fp = (n) => n.toString(16).padStart(32, '0');
const pdf = (nome) => path.resolve('pdfs', `${nome}.pdf`);

test('leitor: só abre caminhos absolutos de .pdf e impressões digitais válidas', () => {
  assert.ok(isPdfPath(pdf('livro')));
  assert.ok(isPdfPath(pdf('LIVRO').replace(/pdf$/, 'PDF')));
  assert.ok(!isPdfPath('livro.pdf'));
  assert.ok(!isPdfPath(path.resolve('livro.exe')));
  assert.ok(!isPdfPath(`${pdf('a')}\0.pdf`));
  assert.ok(!isPdfPath(null));
  assert.ok(isFingerprint('24F9B93C6FE4DC8E96AD3C857BC6D585'));
  assert.ok(!isFingerprint('../../x'));
  assert.ok(!isFingerprint('abc'));
});

test('leitor: recentes limpos, sem repetidos, mais novo primeiro e com limite', () => {
  const lista = cleanRecents([
    { fp: fp(1), arquivo: pdf('um'), aberto: 10, pagina: 3, paginas: 9, progresso: 2, capa: 'javascript:alert(1)' },
    { fp: fp(2), arquivo: pdf('dois'), aberto: 20, capa: 'data:image/jpeg;base64,AAAA' },
    { fp: fp(1), arquivo: pdf('um-de-novo'), aberto: 5 },
    { fp: 'ruim', arquivo: pdf('x') },
    { fp: fp(3), arquivo: 'relativo.pdf' },
    null,
  ]);
  assert.deepEqual(lista.map((r) => r.nome), ['dois', 'um']);
  assert.equal(lista[1].progresso, 1);
  assert.equal(lista[1].capa, null);
  assert.equal(lista[0].capa, 'data:image/jpeg;base64,AAAA');
  const muitos = Array.from({ length: MAX_RECENTES + 5 }, (_, i) => ({ fp: fp(i + 1), arquivo: pdf(`l${i}`), aberto: i }));
  assert.equal(cleanRecents(muitos).length, MAX_RECENTES);
  assert.equal(cleanRecents('lixo').length, 0);
});

test('leitor: abrir de novo sobe o PDF e mantém a capa e a página de antes', () => {
  let lista = upsertRecent([], { fp: fp(1), arquivo: pdf('um'), capa: 'data:image/png;base64,AA==', pagina: 4, aberto: 1 });
  lista = upsertRecent(lista, { fp: fp(2), arquivo: pdf('dois'), aberto: 2 });
  lista = upsertRecent(lista, { fp: fp(1).toUpperCase(), arquivo: pdf('um'), capa: null, aberto: 3 });
  assert.deepEqual(lista.map((r) => r.nome), ['um', 'dois']);
  assert.equal(lista[0].capa, 'data:image/png;base64,AA==');
  assert.equal(lista[0].pagina, 4);
  assert.deepEqual(upsertRecent(lista, { fp: 'x', arquivo: pdf('y') }), lista);
});
