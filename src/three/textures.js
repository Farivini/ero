import * as THREE from 'three';

// Texturas geradas no navegador: nada de foto de terceiros.

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

// ruído de valor suave (1D) para os veios da madeira
function makeNoise(r) {
  const p = Array.from({ length: 512 }, () => r());
  return (x) => {
    const i = Math.floor(x), f = x - i, a = p[i & 511], b = p[(i + 1) & 511];
    const t = f * f * (3 - 2 * f);
    return a + (b - a) * t;
  };
}

/** Piso de madeira em tábuas largas (cor + rugosidade). */
export function woodTextures(size = 2048) {
  const r = rng(7);
  const n = makeNoise(r);
  const [c, g] = canvas(size);
  const [rc, rg] = canvas(size);
  const planks = 6;
  const pw = size / planks;
  const tones = ['#b98d62', '#a97d55', '#c09468', '#a5784f', '#b4875c', '#9f744e'];
  for (let i = 0; i < planks; i++) {
    const x0 = i * pw;
    // cada tábua é cortada em 2 comprimentos com junta desencontrada
    const cut = size * (0.3 + r() * 0.5);
    [[0, cut], [cut, size]].forEach(([y0, y1], k) => {
      const base = tones[(i * 2 + k) % tones.length];
      g.fillStyle = base;
      g.fillRect(x0, y0, pw, y1 - y0);
      // veios
      const seed = r() * 100;
      for (let x = 0; x < pw; x += 1) {
        const v = n(seed + x * 0.035) * 0.6 + n(seed * 2 + x * 0.19) * 0.4;
        const a = 0.05 + v * 0.16;
        g.fillStyle = v > 0.55 ? `rgba(70,40,20,${a})` : `rgba(255,230,200,${a * 0.5})`;
        g.fillRect(x0 + x, y0, 1, y1 - y0);
      }
      // nós e manchas
      for (let j = 0; j < 3; j++) {
        const cx = x0 + r() * pw, cy = y0 + r() * (y1 - y0), rad = 10 + r() * 40;
        const grd = g.createRadialGradient(cx, cy, 0, cx, cy, rad * 3);
        grd.addColorStop(0, 'rgba(60,35,15,.25)');
        grd.addColorStop(1, 'rgba(60,35,15,0)');
        g.fillStyle = grd;
        g.fillRect(cx - rad * 3, cy - rad * 3, rad * 6, rad * 6);
      }
      // juntas
      g.fillStyle = 'rgba(40,22,10,.55)';
      g.fillRect(x0, y0, 2, y1 - y0);
      g.fillRect(x0, y0, pw, 2);
      // rugosidade: verniz acetinado com variação
      rg.fillStyle = `rgb(${120 + r() * 30},${120 + r() * 30},${120 + r() * 30})`;
      rg.fillRect(x0, y0, pw, y1 - y0);
      rg.fillStyle = 'rgb(230,230,230)';
      rg.fillRect(x0, y0, 3, y1 - y0);
    });
  }
  // micro‑riscos na rugosidade
  for (let i = 0; i < 1400; i++) {
    rg.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.1})`;
    rg.beginPath();
    const x = r() * size, y = r() * size;
    rg.moveTo(x, y);
    rg.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 60);
    rg.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const rough = new THREE.CanvasTexture(rc);
  [map, rough].forEach((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  });
  return { map, rough };
}

/** Mapa de normal de trama de tecido. */
export function weaveNormal(kind = 'linen', size = 512) {
  const r = rng(kind.length * 31 + 5);
  const [c, g] = canvas(size);
  // altura: fios horizontais e verticais alternados
  const h = new Float32Array(size * size);
  const cell = kind === 'sheer' ? 3 : kind === 'velvet' ? 1 : kind === 'blackout' ? 2 : 4;
  const slub = makeNoise(r);
  for (let y = 0; y < size; y++) {
    const thickY = 0.75 + slub(y * 0.07) * 0.5;
    for (let x = 0; x < size; x++) {
      let v;
      if (kind === 'velvet') {
        v = r() * 0.5 + slub(x * 0.02 + y * 0.013) * 0.5;
      } else {
        const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
        const over = (cx + cy) % 2 === 0;
        const fx = (x % cell) / cell, fy = (y % cell) / cell;
        const warp = Math.sin(fx * Math.PI);
        const weft = Math.sin(fy * Math.PI) * thickY;
        v = over ? weft * 0.9 + warp * 0.3 : warp * 0.9 + weft * 0.3;
        v += (r() - 0.5) * 0.15;
        if (kind === 'jacquard') {
          const px = (x / size) * 8, py = (y / size) * 8;
          const d = Math.abs(Math.sin(px * Math.PI) * 0.5 - (py % 1) + 0.5);
          if (d < 0.09) v += 0.6;
        }
      }
      h[y * size + x] = v;
    }
  }
  const img = g.createImageData(size, size);
  const k = kind === 'velvet' ? 1.2 : 2.6;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const l = h[y * size + ((x - 1 + size) % size)], rr = h[y * size + ((x + 1) % size)];
      const u = h[((y - 1 + size) % size) * size + x], d = h[((y + 1) % size) * size + x];
      let nx = (l - rr) * k, ny = (d - u) * k, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      img.data[i * 4] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i * 4 + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i * 4 + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i * 4 + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Variação de cor do fio (mancha leve), multiplicada pela cor do tecido. */
export function fabricAlbedo(fabric, size = 512) {
  const r = rng(fabric.id.length * 97);
  const [c, g] = canvas(size);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  const n = makeNoise(r);
  for (let y = 0; y < size; y++) {
    const v = n(y * 0.05) * 0.5 + n(y * 0.3) * 0.5;
    g.fillStyle = `rgba(0,0,0,${0.02 + v * 0.06})`;
    g.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x++) {
    const v = n(500 + x * 0.08);
    g.fillStyle = `rgba(0,0,0,${v * 0.04})`;
    g.fillRect(x, 0, 1, size);
  }
  if (fabric.weave === 'jacquard') {
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.lineWidth = 3;
    const cell = size / 4;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const cx = i * cell + cell / 2, cy = j * cell + cell / 2;
        g.beginPath();
        g.moveTo(cx, cy - cell * 0.4);
        g.quadraticCurveTo(cx + cell * 0.32, cy, cx, cy + cell * 0.4);
        g.quadraticCurveTo(cx - cell * 0.32, cy, cx, cy - cell * 0.4);
        g.stroke();
      }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Normal sutil de reboco para as paredes. */
export function plasterNormal(size = 512) {
  const r = rng(11);
  const [c, g] = canvas(size);
  const img = g.createImageData(size, size);
  const h = new Float32Array(size * size);
  for (let i = 0; i < h.length; i++) h[i] = r();
  // borra um pouco
  for (let pass = 0; pass < 2; pass++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        h[i] = (h[i] * 2 + h[y * size + ((x + 1) % size)] + h[((y + 1) % size) * size + x]) / 4;
      }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const nx = (h[i] - h[y * size + ((x + 1) % size)]) * 1.5;
      const ny = (h[i] - h[((y + 1) % size) * size + x]) * 1.5;
      img.data[i * 4] = (nx * 0.5 + 0.5) * 255;
      img.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i * 4 + 2] = 255;
      img.data[i * 4 + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Tapete de lã com borda. */
export function rugTexture(size = 1024) {
  const r = rng(3);
  const [c, g] = canvas(size, size * 0.66);
  const H = size * 0.66;
  g.fillStyle = '#d9cfbf';
  g.fillRect(0, 0, size, H);
  for (let i = 0; i < 26000; i++) {
    const v = r();
    g.fillStyle = v > 0.5 ? 'rgba(255,250,240,.25)' : 'rgba(120,100,80,.12)';
    g.fillRect(r() * size, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  g.strokeStyle = 'rgba(150,120,95,.55)';
  g.lineWidth = 14;
  g.strokeRect(46, 46, size - 92, H - 92);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
