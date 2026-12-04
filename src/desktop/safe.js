// Os widgets só podem pedir para abrir endereços da web, nunca arquivos ou programas.
function isWebUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

module.exports = { isWebUrl };
