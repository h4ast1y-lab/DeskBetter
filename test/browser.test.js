const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/browser/privacy');
const { chromeTheme, folderName } = require('../src/browser/chromeTheme');

test('rastreadores: domínio e subdomínios', () => {
  assert.ok(P.isTracker('doubleclick.net'));
  assert.ok(P.isTracker('stats.g.doubleclick.net'));
  assert.ok(P.isTracker('www.google-analytics.com'));
  assert.ok(!P.isTracker('google.com'));
  assert.ok(!P.isTracker('notdoubleclick.net'));
  assert.ok(!P.isTracker(''));
});

test('terceiros: mesmo site com subdomínios e domínios .com.br', () => {
  assert.strictEqual(P.siteOf('www.globo.com.br'), 'globo.com.br');
  assert.strictEqual(P.siteOf('a.b.example.co.uk'), 'example.co.uk');
  assert.strictEqual(P.siteOf('m.youtube.com'), 'youtube.com');
  assert.ok(!P.isThirdParty('https://static.youtube.com/x.js', 'https://www.youtube.com/'));
  assert.ok(P.isThirdParty('https://www.google-analytics.com/a.js', 'https://g1.globo.com/'));
  assert.ok(!P.isThirdParty('https://x.com/a', ''));
});

test('barra: endereço, busca e esquemas perigosos', () => {
  assert.strictEqual(P.toNavigation('youtube.com'), 'https://youtube.com/');
  assert.strictEqual(P.toNavigation('http://exemplo.com/a'), 'http://exemplo.com/a');
  assert.strictEqual(P.toNavigation('localhost:3000'), 'https://localhost:3000/');
  assert.match(P.toNavigation('santo do dia'), /^https:\/\/duckduckgo\.com\/\?q=santo%20do%20dia$/);
  assert.match(P.toNavigation('file:///C:/Windows'), /^https:\/\/duckduckgo\.com/);
  assert.match(P.toNavigation('javascript:alert(1)'), /^https:\/\/duckduckgo\.com/);
  assert.match(P.toNavigation('missa', 'brave'), /^https:\/\/search\.brave\.com/);
  assert.strictEqual(P.toNavigation('  '), null);
});

test('navegação limpa: https e sem parâmetros de rastreamento', () => {
  assert.strictEqual(P.cleanNavigation('http://exemplo.com/a'), 'https://exemplo.com/a');
  assert.strictEqual(P.cleanNavigation('http://localhost:8080/'), null);
  assert.strictEqual(P.cleanNavigation('http://192.168.0.1/'), null);
  assert.strictEqual(P.cleanNavigation('http://exemplo.com/', new Set(['exemplo.com'])), null);
  assert.strictEqual(P.cleanNavigation('https://a.com/p?utm_source=x&id=3&fbclid=y'), 'https://a.com/p?id=3');
  assert.strictEqual(P.cleanNavigation('https://a.com/p?id=3'), null);
});

test('user agent sem Electron nem vitral', () => {
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) vitral/0.1.0 Chrome/140.0.0.0 Electron/45.6.1 Safari/537.36';
  assert.strictEqual(P.cleanUserAgent(ua), 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36');
});

test('tema do Chrome a partir do tema do Vitral', () => {
  const m = chromeTheme({ name: 'Noite/estrelada', colors: { accent: '#b75ff2', glass: '#1d0826', glassAlpha: 130, card: '#0d0d14', cardText: '#e8e8f4' } });
  assert.strictEqual(m.manifest_version, 3);
  assert.deepStrictEqual(m.theme.colors.toolbar, [13, 13, 20]);
  assert.deepStrictEqual(m.theme.colors.ntp_link, [183, 95, 242]);
  for (const v of Object.values(m.theme.colors)) assert.ok(v.every((n) => Number.isInteger(n) && n >= 0 && n <= 255));
  assert.strictEqual(folderName({ name: 'Noite/estrelada' }), 'Vitral - Noiteestrelada');
  assert.ok(chromeTheme({}).theme.colors.frame.length === 3);
});

test('lista ampliada: leitura e busca por domínio acima', () => {
  const set = P.parseDomainList('# comentário\nads.exemplo.com\n*.metrics.site.com.br\n\ninvalido\nBAD DOMAIN.com\n');
  assert.deepStrictEqual([...set].sort(), ['ads.exemplo.com', 'metrics.site.com.br']);
  assert.ok(P.inList(set, 'x.ads.exemplo.com'));
  assert.ok(!P.inList(set, 'exemplo.com'));
  assert.ok(P.isTrackerIn(set, 'a.metrics.site.com.br'));
  assert.ok(P.isTrackerIn(null, 'doubleclick.net'));
});

test('referer entre sites vira só a origem; user agent com versão reduzida', () => {
  assert.strictEqual(P.trimReferrer('https://banco.com.br/conta/123?x=1', 'https://cdn.outro.com/a.js'), 'https://banco.com.br/');
  assert.strictEqual(P.trimReferrer('https://www.g1.com/n/1', 'https://img.g1.com/f.jpg'), 'https://www.g1.com/n/1');
  assert.strictEqual(P.trimReferrer('lixo', 'https://a.com/'), null);
  assert.match(P.cleanUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/156.0.8078.129 Electron/45.6.1 Safari/537.36'), /Chrome\/156\.0\.0\.0 Safari/);
  assert.ok(P.HIGH_ENTROPY_HINTS.has('sec-ch-ua-full-version-list'));
});
