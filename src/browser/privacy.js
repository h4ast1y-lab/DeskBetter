// Regras de privacidade do navegador do Vitral. Só funções puras, para dar para testar sem Electron.

// Domínios de anúncios e rastreamento bloqueados em todos os sites (e seus subdomínios).
const TRACKERS = new Set([
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com',
  'googletagmanager.com', 'googletagservices.com', 'adservice.google.com', 'pagead2.googlesyndication.com',
  'connect.facebook.net', 'pixel.facebook.com', 'an.facebook.com', 'analytics.tiktok.com', 'ads.tiktok.com',
  'ads-twitter.com', 'analytics.twitter.com', 'ads.linkedin.com', 'px.ads.linkedin.com', 'snap.licdn.com',
  'sc-static.net', 'tr.snapchat.com', 'bat.bing.com', 'clarity.ms', 'mc.yandex.ru', 'mc.yandex.com',
  'scorecardresearch.com', 'quantserve.com', 'quantcount.com', 'criteo.com', 'criteo.net', 'taboola.com',
  'outbrain.com', 'adnxs.com', 'amazon-adsystem.com', 'hotjar.com', 'hotjar.io', 'mixpanel.com',
  'cdn.segment.com', 'api.segment.io', 'doubleverify.com', 'adsrvr.org', 'rubiconproject.com', 'pubmatic.com',
  'openx.net', 'casalemedia.com', 'moatads.com', 'fullstory.com', 'mouseflow.com', 'crazyegg.com',
  'appsflyer.com', 'adjust.com', 'kochava.com', 'chartbeat.com', 'chartbeat.net', 'yieldmo.com',
  'sharethrough.com', '33across.com', 'teads.tv', 'smartadserver.com', 'adform.net', 'bidswitch.net',
  'media.net', 'advertising.com', 'ads.yahoo.com', 'analytics.yahoo.com', 'bam.nr-data.net', 'js-agent.newrelic.com',
  'navdmp.com', 'adsafeprotected.com', 'serving-sys.com', 'zemanta.com', 'lijit.com', 'sovrn.com',
  'indexww.com', 'contextweb.com', 'gumgum.com', 'tapad.com', 'krxd.net', 'bluekai.com', 'demdex.net',
  'omtrdc.net', 'everesttech.net', 'mathtag.com', 'agkn.com', 'rlcdn.com', 'adroll.com', 'branch.io',
  'onesignal.com', 'pushcrew.com', 'popads.net', 'propellerads.com', 'exoclick.com', 'trafficjunky.net',
]);

// Parâmetros de rastreamento tirados dos endereços antes de abrir a página.
const TRACKING_PARAMS = /^(utm_[a-z_]+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|yclid|twclid|ttclid|_hsenc|_hsmi|mkt_tok|oly_[a-z_]+|vero_[a-z_]+|si)$/i;

const SEARCH = {
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=' },
  startpage: { name: 'Startpage', url: 'https://www.startpage.com/do/search?q=' },
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
};

const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };

// true se o domínio ou algum domínio acima dele está na lista.
function isTracker(host) {
  let h = String(host || '').toLowerCase().replace(/\.$/, '');
  while (h.includes('.')) {
    if (TRACKERS.has(h)) return true;
    h = h.slice(h.indexOf('.') + 1);
  }
  return false;
}

// Domínio "do site" (exemplo.com.br, exemplo.co.uk, exemplo.com), sem a lista pública completa.
function siteOf(host) {
  const parts = String(host || '').toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2 || /^\d+$/.test(parts[parts.length - 1])) return parts.join('.');
  const sld = parts[parts.length - 2];
  const take = sld.length <= 3 && /^(com|net|org|gov|edu|co|ac|ne|or|go|blog|art|app)$/.test(sld) ? 3 : 2;
  return parts.slice(-take).join('.');
}

const isThirdParty = (reqUrl, topUrl) => {
  const top = hostOf(topUrl);
  return !!top && siteOf(hostOf(reqUrl)) !== siteOf(top);
};

const isLocalHost = (host) =>
  host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost') || !host.includes('.') ||
  /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(host) || host.startsWith('[');

// O que o usuário digitou na barra vira endereço ou busca.
function toNavigation(input, engine = 'duckduckgo') {
  const v = String(input || '').trim();
  if (!v) return null;
  const search = (SEARCH[engine] || SEARCH.duckduckgo).url + encodeURIComponent(v);
  if (/\s/.test(v)) return search;
  if (/^https?:\/\//i.test(v)) { try { return new URL(v).href; } catch { return search; } }
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[^:/]+:\d+(\/|$)/.test(v)) return search; // file:, javascript: etc. nunca
  if (/^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/i.test(v)) {
    try { return new URL(`https://${v}`).href; } catch { return search; }
  }
  return search;
}

// Endereço a usar no lugar (https e sem parâmetros de rastreamento) ou null se já está bom.
// httpOk: domínios que o usuário aceitou abrir sem conexão segura.
function cleanNavigation(url, httpOk = new Set()) {
  let u;
  try { u = new URL(url); } catch { return null; }
  let changed = false;
  if (u.protocol === 'http:' && !isLocalHost(u.hostname) && !httpOk.has(u.hostname)) { u.protocol = 'https:'; changed = true; }
  for (const k of [...u.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(k)) { u.searchParams.delete(k); changed = true; }
  }
  return changed ? u.href : null;
}

// O navegador se apresenta como um Chrome comum: sem "Electron" nem "vitral", e com a versão
// reduzida (Chrome/140.0.0.0), igual à que o próprio Chrome manda, para todos parecerem iguais.
const cleanUserAgent = (ua) => String(ua)
  .replace(/\s(Electron|vitral)\/\S+/gi, '')
  .replace(/Chrome\/(\d+)[\d.]*/, 'Chrome/$1.0.0.0')
  .replace(/\s{2,}/g, ' ').trim();

// Client hints que revelam detalhes do computador (versão exata, modelo, arquitetura).
const HIGH_ENTROPY_HINTS = new Set(['sec-ch-ua-full-version', 'sec-ch-ua-full-version-list', 'sec-ch-ua-platform-version', 'sec-ch-ua-arch', 'sec-ch-ua-bitness', 'sec-ch-ua-model', 'sec-ch-ua-wow64', 'sec-ch-ua-form-factors']);

// Lista grande de domínios (uma por linha, "#" é comentário). Devolve um Set.
function parseDomainList(text) {
  const out = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const d = line.trim().toLowerCase().replace(/^\*\./, '');
    if (d && d[0] !== '#' && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)) out.add(d);
  }
  return out;
}

// true se o domínio ou algum acima dele está no Set.
function inList(set, host) {
  if (!set || !set.size) return false;
  let h = String(host || '').toLowerCase().replace(/\.$/, '');
  while (h.includes('.')) {
    if (set.has(h)) return true;
    h = h.slice(h.indexOf('.') + 1);
  }
  return false;
}

// Referer entre sites diferentes vira só a origem (https://site.com/), nunca o caminho da página.
function trimReferrer(referrer, reqUrl) {
  try {
    const r = new URL(referrer);
    if (siteOf(r.hostname) === siteOf(hostOf(reqUrl))) return referrer;
    return `${r.origin}/`;
  } catch { return null; }
}

const isTrackerIn = (big, host) => isTracker(host) || inList(big, host);
const isWebUrl = (url) => /^https?:$/.test((() => { try { return new URL(url).protocol; } catch { return ''; } })());

module.exports = { TRACKERS, SEARCH, HIGH_ENTROPY_HINTS, parseDomainList, inList, trimReferrer, isTrackerIn, isTracker, siteOf, isThirdParty, toNavigation, cleanNavigation, cleanUserAgent, isWebUrl, hostOf };
