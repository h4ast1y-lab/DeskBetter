// Mantém o media.ps1 rodando em segundo plano e guarda o que está tocando.
const path = require('path');
const { spawn } = require('child_process');

const SCRIPT = path.join(__dirname, 'media.ps1').replace('app.asar', 'app.asar.unpacked');

let child = null;
let stopped = false;
let current = { title: '', artist: '', status: 'Closed', app: '' };
const listeners = new Set();

function start() {
  stopped = false;
  const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', SCRIPT], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  child = proc;
  // Sem estes ouvintes, um PowerShell que não abre ou que morreu (escrever no stdin dele dá EPIPE)
  // vira erro sem tratamento e derruba o processo principal.
  proc.stdin.on('error', () => {});
  let buf = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      try {
        current = JSON.parse(line);
        listeners.forEach((fn) => fn(current));
      } catch {}
    }
  });
  // Caiu (ou nem abriu): tenta de novo em 3 s.
  const gone = () => {
    if (child !== proc) return;
    child = null;
    if (!stopped) setTimeout(() => { if (!stopped && !child) start(); }, 3000);
  };
  proc.on('exit', gone);
  proc.on('error', gone);
}

function command(cmd) {
  if (child && child.stdin.writable && ['toggle', 'next', 'prev'].includes(cmd)) child.stdin.write(cmd + '\n');
}

function stop() {
  stopped = true;
  if (child) child.kill();
}

module.exports = { start, stop, command, now: () => current, onChange: (fn) => listeners.add(fn) };
