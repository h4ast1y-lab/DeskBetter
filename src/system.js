// Desempenho do computador para o painel das outras telas: processador, placa de vídeo, memória,
// discos e rede. O Node mede processador, memória e discos; o system.ps1 (PowerShell em segundo plano)
// traz placa de vídeo, rede, frequência atual, temperatura e processos; o nvidia-smi, quando existe,
// traz uso, memória e temperatura das placas NVIDIA com mais precisão.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');

const SCRIPT = path.join(__dirname, 'system.ps1').replace('app.asar', 'app.asar.unpacked');
const HISTORY = 60; // pontos de cada gráfico (2 s cada: os últimos 2 minutos)

// ---------- contas (sem Windows; testadas) ----------

// Uso de cada núcleo entre duas leituras de os.cpus() (times), em %, e a média.
function cpuUsage(prev, next) {
  const cores = next.map((t, i) => {
    const p = prev?.[i];
    if (!p) return 0;
    const busy = (x) => x.user + x.nice + x.sys + x.irq;
    const total = (x) => busy(x) + x.idle;
    const dt = total(t) - total(p);
    return dt > 0 ? Math.max(0, Math.min(100, ((busy(t) - busy(p)) / dt) * 100)) : 0;
  });
  const total = cores.length ? cores.reduce((a, b) => a + b, 0) / cores.length : 0;
  return { total, cores };
}

// Saída do nvidia-smi (--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total
// --format=csv,noheader,nounits): memória em MiB.
function parseNvidia(stdout) {
  const num = (v) => (Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : null);
  return String(stdout || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, util, temp, used, total] = l.split(',').map((s) => s.trim());
    return {
      name,
      util: num(util),
      temp: num(temp),
      vramUsed: num(used) === null ? null : num(used) * 1048576,
      vramTotal: num(total) === null ? null : num(total) * 1048576,
    };
  }).filter((g) => g.name);
}

const push = (arr, v) => { arr.push(v); if (arr.length > HISTORY) arr.shift(); return arr; };

// ---------- leitura ----------

let timer = null;
let ps = null;
let stopped = true;
let prevCpu = null;
let extra = {}; // última linha do system.ps1
let nvidia = null; // [{...}] ou null
let nvidiaPath; // undefined: ainda não procurou; null: não tem
let drives = [];
let drivesAt = 0;
const hist = { cpu: [], gpu: [], ram: [], rx: [], tx: [] };
const listeners = new Set();
let last = null;

function startPs() {
  if (process.platform !== 'win32' || stopped) return;
  const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', SCRIPT], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  });
  ps = proc;
  let buf = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      try { extra = JSON.parse(line) || {}; } catch {}
    }
  });
  const gone = () => {
    if (ps !== proc) return;
    ps = null;
    if (!stopped) setTimeout(() => { if (!stopped && !ps) startPs(); }, 5000);
  };
  proc.on('exit', gone);
  proc.on('error', gone);
}

function findNvidia() {
  if (nvidiaPath !== undefined) return nvidiaPath;
  const candidates = [
    path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe'),
  ];
  nvidiaPath = process.platform === 'win32' ? candidates.find((p) => fs.existsSync(p)) || null : null;
  return nvidiaPath;
}

function readNvidia() {
  const exe = findNvidia();
  if (!exe) return;
  execFile(exe, ['--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total', '--format=csv,noheader,nounits'],
    { windowsHide: true, timeout: 3000 }, (err, stdout) => { nvidia = err ? null : parseNvidia(stdout); });
}

// Discos: letras de C a Z que existem, com espaço total e livre. Uma unidade de rede que não
// responde não pode travar o resto: cada uma tem 1,5 s.
async function readDrives() {
  if (process.platform !== 'win32' || !fs.promises.statfs) return [];
  const letters = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const one = (l) => Promise.race([
    fs.promises.statfs(`${l}:\\`).then((s) => ({ letter: l, total: s.blocks * s.bsize, free: s.bavail * s.bsize })),
    new Promise((r) => setTimeout(() => r(null), 1500)),
  ]).catch(() => null);
  const all = await Promise.all(letters.map((l) => (fs.existsSync(`${l}:\\`) ? one(l) : null)));
  return all.filter((d) => d && d.total > 0);
}

async function tick() {
  const times = os.cpus().map((c) => c.times);
  const cpu = cpuUsage(prevCpu, times);
  prevCpu = times;
  readNvidia();
  if (Date.now() - drivesAt > 30000) {
    drivesAt = Date.now();
    drives = await readDrives().catch(() => drives);
  }
  const nv = nvidia?.[0];
  const total = os.totalmem();
  const free = os.freemem();
  const ram = { total, used: total - free, pct: ((total - free) / total) * 100 };
  const gpuUtil = nv?.util ?? extra.gpuUtil ?? null;
  const vramTotal = nv?.vramTotal ?? (extra.vramTotal || null);
  const vramUsed = nv?.vramUsed ?? extra.vramUsed ?? null;
  const cpus = os.cpus();
  push(hist.cpu, cpu.total);
  push(hist.ram, ram.pct);
  push(hist.gpu, gpuUtil ?? 0);
  push(hist.rx, extra.rx ?? 0);
  push(hist.tx, extra.tx ?? 0);
  last = {
    at: Date.now(),
    cpu: {
      model: (cpus[0]?.model || 'Processador').replace(/\s+/g, ' ').trim(),
      pct: cpu.total,
      cores: cpu.cores,
      threads: cpus.length,
      mhz: extra.mhz || cpus[0]?.speed || null,
      temp: extra.temp ?? null,
      procs: extra.procs ?? null,
    },
    gpu: {
      name: nv?.name || extra.gpuName || null,
      pct: gpuUtil,
      vramUsed,
      vramTotal,
      shared: !nv && !!extra.vramShared,
      temp: nv?.temp ?? null,
    },
    ram,
    drives,
    net: { rx: extra.rx ?? null, tx: extra.tx ?? null },
    uptime: os.uptime(),
    os: `Windows ${os.release()}`,
    host: os.hostname(),
    history: { cpu: [...hist.cpu], gpu: [...hist.gpu], ram: [...hist.ram], rx: [...hist.rx], tx: [...hist.tx] },
  };
  listeners.forEach((fn) => fn(last));
}

// Liga só enquanto alguma tela mostra o painel (não gasta nada à toa).
function start() {
  if (!stopped) return;
  stopped = false;
  prevCpu = os.cpus().map((c) => c.times);
  startPs();
  tick().catch(() => {});
  timer = setInterval(() => tick().catch(() => {}), 2000);
}

function stop() {
  stopped = true;
  clearInterval(timer);
  timer = null;
  if (ps) { const p = ps; ps = null; p.kill(); }
}

module.exports = {
  start, stop, now: () => last, onChange: (fn) => listeners.add(fn), running: () => !stopped,
  cpuUsage, parseNvidia,
};
