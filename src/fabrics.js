// Tecidos de demonstração. Texturas geradas no navegador (nada de foto real).
export const FABRICS = [
  {
    id: 'linho-cru',
    name: 'Linho Cru',
    family: 'Linho',
    composition: '70% linho · 30% poliéster',
    use: 'Salas e quartos com luz difusa',
    base: '#d8ccb6',
    thread: '#bfae92',
    opacity: 0.82,
    weave: 'linen',
  },
  {
    id: 'voil-bruma',
    name: 'Voil Bruma',
    family: 'Voil',
    composition: '100% poliéster texturizado',
    use: 'Janelas grandes, privacidade leve',
    base: '#f4f0e8',
    thread: '#e2dbcf',
    opacity: 0.42,
    weave: 'sheer',
  },
  {
    id: 'veludo-terracota',
    name: 'Veludo Terracota',
    family: 'Veludo',
    composition: '100% poliéster, toque de seda',
    use: 'Home theater, quartos, salas de jantar',
    base: '#8b4a35',
    thread: '#6e3626',
    opacity: 0.97,
    weave: 'velvet',
  },
  {
    id: 'blackout-grafite',
    name: 'Blackout Grafite',
    family: 'Blackout',
    composition: 'Tecido triplo com forro blackout',
    use: 'Quartos, escuro total',
    base: '#3e3c39',
    thread: '#2f2d2b',
    opacity: 1,
    weave: 'blackout',
  },
  {
    id: 'linho-oliva',
    name: 'Linho Oliva',
    family: 'Linho',
    composition: '55% linho · 45% viscose',
    use: 'Varandas fechadas e escritórios',
    base: '#7f7d5d',
    thread: '#66644a',
    opacity: 0.88,
    weave: 'linen',
  },
  {
    id: 'jacquard-areia',
    name: 'Jacquard Areia',
    family: 'Jacquard',
    composition: 'Algodão e poliéster, desenho tramado',
    use: 'Ambientes clássicos e suítes',
    base: '#c9b38c',
    thread: '#ad946b',
    opacity: 0.93,
    weave: 'jacquard',
  },
];

export const PLEATS = [
  { id: 'wave', name: 'Wave', note: 'Ondas contínuas e regulares' },
  { id: 'americana', name: 'Prega americana', note: 'Pregas costuradas em trio' },
  { id: 'franzida', name: 'Franzida', note: 'Volume solto e romântico' },
];

export const byId = (id) => FABRICS.find((f) => f.id === id) || FABRICS[0];

// ---------- texturas procedurais ----------

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const cache = new Map();

export function fabricTexture(fabric, size = 256) {
  const key = fabric.id + size;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = rng(fabric.id.length * 9973 + size);
  const [br, bg, bb] = hexToRgb(fabric.base);
  const [tr, tg, tb] = hexToRgb(fabric.thread);

  g.fillStyle = fabric.base;
  g.fillRect(0, 0, size, size);

  if (fabric.weave === 'velvet') {
    // brilho aveludado: manchas suaves e fibras finas
    for (let i = 0; i < 60; i++) {
      const x = r() * size, y = r() * size, rad = 20 + r() * 70;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      const light = r() > 0.5;
      grd.addColorStop(0, light ? 'rgba(255,220,200,0.10)' : 'rgba(40,10,0,0.14)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, size, size);
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${tr},${tg},${tb},${0.15 + r() * 0.2})`;
      g.fillRect(r() * size, r() * size, 1, 1 + r() * 2);
    }
  } else {
    const step = fabric.weave === 'sheer' ? 2 : fabric.weave === 'blackout' ? 2 : 3;
    // fios horizontais
    for (let y = 0; y < size; y += step) {
      const a = (fabric.weave === 'sheer' ? 0.18 : 0.28) * (0.5 + r());
      g.fillStyle = `rgba(${tr},${tg},${tb},${a})`;
      g.fillRect(0, y, size, 1);
      if (fabric.weave === 'linen' && r() > 0.86) {
        // slubs do linho
        const x = r() * size;
        g.fillStyle = `rgba(${Math.min(255, br + 25)},${Math.min(255, bg + 22)},${Math.min(255, bb + 18)},0.55)`;
        g.fillRect(x, y, 8 + r() * 30, 1);
      }
    }
    // fios verticais
    for (let x = 0; x < size; x += step) {
      const a = (fabric.weave === 'sheer' ? 0.12 : 0.2) * (0.5 + r());
      g.fillStyle = `rgba(${tr},${tg},${tb},${a})`;
      g.fillRect(x, 0, 1, size);
    }
    if (fabric.weave === 'jacquard') {
      g.strokeStyle = `rgba(${Math.min(255, br + 30)},${Math.min(255, bg + 26)},${Math.min(255, bb + 20)},0.45)`;
      g.lineWidth = 2;
      const cell = size / 4;
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const cx = i * cell + cell / 2, cy = j * cell + cell / 2;
          g.beginPath();
          g.moveTo(cx, cy - cell * 0.38);
          g.quadraticCurveTo(cx + cell * 0.3, cy, cx, cy + cell * 0.38);
          g.quadraticCurveTo(cx - cell * 0.3, cy, cx, cy - cell * 0.38);
          g.stroke();
        }
    }
    // ruído fino
    for (let i = 0; i < size * size * 0.08; i++) {
      const v = r() > 0.5 ? 255 : 0;
      g.fillStyle = `rgba(${v},${v},${v},${0.03 + r() * 0.04})`;
      g.fillRect(r() * size, r() * size, 1, 1);
    }
  }
  const url = c.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
