// Proteção contra "impressão digital" (fingerprinting), carregada em cada página e iframe do navegador.
// Roda antes dos scripts do site e não expõe nada para a página. Pergunta uma vez ao processo principal
// se está ligada para este site e qual a semente do dia (muda o ruído a cada sessão).
const { contextBridge, ipcRenderer } = require('electron');

let cfg = null;
try { cfg = ipcRenderer.sendSync('navegador:shield', location.href); } catch { cfg = null; }

if (cfg && cfg.on) {
  contextBridge.executeInMainWorld({
    args: [cfg.seed],
    func: (seed) => {
      // Ruído estável por site e sessão: o mesmo site vê sempre o mesmo valor, sites diferentes veem outros.
      let h = 2166136261 ^ seed;
      for (const c of location.hostname) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      const rand = (i) => {
        let x = (h ^ Math.imul(i + 1, 2654435761)) >>> 0;
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        return (x >>> 0) / 4294967296;
      };
      // Troca uma função mantendo a aparência de nativa: toString devolve o texto da original.
      const originals = new WeakMap();
      const proxy = (orig, apply) => { const p = new Proxy(orig, { apply }); originals.set(p, orig); return p; };
      const FTS = Function.prototype.toString;
      Function.prototype.toString = proxy(FTS, (fn, self, args) => Reflect.apply(fn, originals.get(self) || self, args));
      const wrap = (obj, name, make) => {
        const orig = obj && obj[name];
        if (typeof orig !== 'function') return;
        try { Object.defineProperty(obj, name, { value: proxy(orig, make(orig)), writable: true, configurable: true }); } catch { /* deixa */ }
      };
      const getter = (obj, name, value) => {
        const d = obj && Object.getOwnPropertyDescriptor(obj, name);
        if (!d || !d.get) return;
        try { Object.defineProperty(obj, name, { ...d, get: proxy(d.get, () => value) }); } catch { /* deixa */ }
      };

      // Canvas: alguns pixels mudam 1 ponto de cor, invisível, mas o "desenho de teste" fica diferente.
      const noise = (data) => {
        const n = Math.max(1, Math.min(64, data.length >> 12));
        for (let k = 0; k < n; k++) {
          const i = (Math.floor(rand(k) * (data.length >> 2)) << 2) + Math.floor(rand(k + 99) * 3);
          data[i] = data[i] ^ 1;
        }
      };
      const C2D = window.CanvasRenderingContext2D?.prototype;
      wrap(C2D, 'getImageData', (orig) => (fn, ctx, args) => {
        const img = Reflect.apply(orig, ctx, args);
        noise(img.data);
        return img;
      });
      const noisyCopy = (canvas) => {
        if (!canvas.width || !canvas.height || canvas.width * canvas.height > 4e6) return canvas;
        const ctx = canvas.getContext('2d');
        if (!ctx) return canvas;
        const copy = document.createElement('canvas');
        copy.width = canvas.width; copy.height = canvas.height;
        copy.getContext('2d').putImageData(ctx.getImageData(0, 0, canvas.width, canvas.height), 0, 0);
        return copy;
      };
      const CANVAS = window.HTMLCanvasElement?.prototype;
      for (const name of ['toDataURL', 'toBlob']) {
        wrap(CANVAS, name, (orig) => (fn, canvas, args) => {
          let target = canvas;
          try { target = noisyCopy(canvas); } catch { target = canvas; }
          return Reflect.apply(orig, target, args);
        });
      }

      // WebGL: placa de vídeo genérica no lugar do modelo exato.
      for (const GL of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
        wrap(GL?.prototype, 'getParameter', (orig) => (fn, gl, args) => {
          if (args[0] === 0x9245) return 'Google Inc. (Intel)';
          if (args[0] === 0x9246) return 'ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)';
          return Reflect.apply(orig, gl, args);
        });
      }

      // Áudio: ruído mínimo (inaudível) nas leituras usadas para identificar o aparelho.
      const touched = new WeakSet();
      wrap(window.AudioBuffer?.prototype, 'getChannelData', (orig) => (fn, buf, args) => {
        const data = Reflect.apply(orig, buf, args);
        if (!touched.has(data)) {
          touched.add(data);
          for (let k = 0; k < Math.min(data.length, 32); k++) {
            const i = Math.floor(rand(k + 7) * data.length);
            data[i] += (rand(k + 500) - 0.5) * 1e-7;
          }
        }
        return data;
      });
      wrap(window.AnalyserNode?.prototype, 'getFloatFrequencyData', (orig) => (fn, node, args) => {
        Reflect.apply(orig, node, args);
        const arr = args[0];
        for (let k = 0; k < Math.min(arr?.length || 0, 16); k++) arr[Math.floor(rand(k + 300) * arr.length)] += (rand(k) - 0.5) * 1e-4;
      });

      // Hardware: valores comuns no lugar dos reais.
      const NAV = window.Navigator?.prototype;
      getter(NAV, 'hardwareConcurrency', 4);
      getter(NAV, 'deviceMemory', 8);
      if (NAV && 'getBattery' in NAV) try { delete NAV.getBattery; } catch { /* deixa */ }
      // Client hints pelo JavaScript: só os dados básicos.
      const UAD = window.NavigatorUAData?.prototype;
      wrap(UAD, 'getHighEntropyValues', () => (fn, uad) => Promise.resolve({ brands: uad.brands, mobile: uad.mobile, platform: uad.platform }));
    },
  });
}
