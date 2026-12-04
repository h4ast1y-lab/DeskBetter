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
  child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', SCRIPT], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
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
  child.on('exit', () => {
    child = null;
    if (!stopped) setTimeout(start, 3000);
  });
}

function command(cmd) {
  if (child && ['toggle', 'next', 'prev'].includes(cmd)) child.stdin.write(cmd + '\n');
}

function stop() {
  stopped = true;
  if (child) child.kill();
}

module.exports = { start, stop, command, now: () => current, onChange: (fn) => listeners.add(fn) };
