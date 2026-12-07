import { animate, stagger, createTimeline, utils } from 'animejs';
import { ClothView } from './three/clothview.js';
import { FABRICS, PLEATS, byId, fabricTexture } from './fabrics.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const CW = 600; // tamanho "plano" da cortina antes da perspectiva
const CH = 600;

const state = {
  ready: false,
  step: 1,
  fabricId: 'linho-cru',
  pleat: 'wave',
  open: 0.35,
  corners: null, // em fração da foto [x,y] TL, TR, BR, BL
  isSample: false,
};

let curtain;
let els;

function init() {
  if (state.ready) return;
  state.ready = true;
  els = {
    root: $('#tryon'),
    wrap: $('#photo-wrap'),
    img: $('#tryon-photo'),
    empty: $('#tryon-empty'),
    host: $('#tryon-curtain-host'),
    curtainEl: $('#tryon-curtain'),
    poly: $('#quad-poly'),
    handles: $$('#photo-wrap .handle'),
    dim: $('#tryon-dim'),
    steps: $$('#tryon-steps li'),
    panels: $$('.panel-step'),
    openRange: $('#open-range'),
    openVal: $('#open-val'),
    width: $('#width-input'),
    summary: $('#summary'),
    wa: $('#wa-link'),
  };
  els.host.style.width = `${CW}px`;
  els.host.style.height = `${CH}px`;
  els.curtainEl.style.width = `${CW}px`;
  els.curtainEl.style.height = `${CH}px`;
  const view = new ClothView(els.curtainEl, { fabric: byId(state.fabricId), size: [CW, CH] });
  const pair = view.curtain;
  curtain = {
    get open() { return pair.open; },
    set open(v) { pair.open = v; },
    setFabric: (f) => pair.fabric !== f && pair.setFabric(f),
    setStyle: (p) => (pair.pleat = p),
    animateTo: (v, { duration = 1200, ease = 'inOutQuart' } = {}) => animate(pair, { open: v, duration, ease }),
  };
  curtain.open = 0;

  // tecidos
  const ms = $('#mini-swatches');
  FABRICS.forEach((f) => {
    const b = document.createElement('button');
    b.className = 'mini-swatch';
    b.dataset.id = f.id;
    b.style.backgroundImage = `url(${fabricTexture(f, 256)})`;
    b.style.backgroundColor = f.base;
    b.innerHTML = `<span>${f.name}</span>`;
    b.addEventListener('click', () => chooseFabric(f.id));
    ms.appendChild(b);
  });
  // pregas
  const pc = $('#pleat-chips');
  PLEATS.forEach((p) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.dataset.id = p.id;
    b.textContent = p.name;
    b.addEventListener('click', () => {
      state.pleat = p.id;
      curtain.setStyle(p.id);
      syncChips();
    });
    pc.appendChild(b);
  });
  syncChips();

  els.openRange.addEventListener('input', () => {
    state.open = els.openRange.value / 100;
    els.openVal.textContent = `${els.openRange.value}%`;
    curtain.open = state.open;
    updateDim();
  });

  $('#photo-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    state.isSample = false;
    loadPhoto(url);
  });
  $('#use-sample').addEventListener('click', () => {
    state.isSample = true;
    loadPhoto(sampleWindow());
  });
  $('#tryon-close').addEventListener('click', closeTryOn);
  $$('[data-goto]').forEach((b) => b.addEventListener('click', () => goto(+b.dataset.goto)));
  els.steps.forEach((li) =>
    li.addEventListener('click', () => {
      const s = +li.dataset.step;
      if (s === 1) return resetPhoto();
      if (els.img.src) goto(s);
    }),
  );
  setupHandles();
  window.addEventListener('resize', () => state.corners && layout());
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !els.root.hidden && closeTryOn());
}

export function openTryOn({ fabricId, from } = {}) {
  init();
  if (fabricId) state.fabricId = fabricId;
  curtain.setFabric(byId(state.fabricId));
  syncChips();
  els.root.hidden = false;
  document.body.classList.add('locked');
  window.dispatchEvent(new Event('tryon:open'));
  if (location.hash !== '#provador') history.replaceState(null, '', '#provador');
  // abre em círculo a partir do botão tocado
  const x = from?.clientX ?? innerWidth / 2, y = from?.clientY ?? innerHeight / 2;
  animate(els.root, {
    opacity: [0, 1],
    clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${Math.hypot(innerWidth, innerHeight)}px at ${x}px ${y}px)`],
    duration: 1000,
    ease: 'inOutQuart',
    onComplete: () => (els.root.style.clipPath = 'none'),
  });
  animate('.tryon-empty > *', { opacity: [0, 1], translateY: [24, 0], delay: stagger(80, { start: 150 }), duration: 900, ease: 'outExpo' });
  if (els.img.src) goto(state.step === 1 ? 3 : state.step);
}

function closeTryOn() {
  animate(els.root, {
    opacity: 0,
    duration: 350,
    ease: 'inQuad',
    onComplete: () => {
      els.root.hidden = true;
      document.body.classList.remove('locked');
      window.dispatchEvent(new Event('tryon:close'));
      history.replaceState(null, '', location.pathname);
    },
  });
}

function resetPhoto() {
  els.img.removeAttribute('src');
  els.wrap.classList.remove('on');
  els.empty.style.display = '';
  state.corners = null;
  setStep(1);
}

function loadPhoto(src) {
  els.img.onload = () => {
    els.empty.style.display = 'none';
    els.wrap.classList.add('on');
    state.corners = state.isSample
      ? [[0.255, 0.115], [0.745, 0.115], [0.745, 0.865], [0.255, 0.865]]
      : [[0.25, 0.14], [0.75, 0.14], [0.75, 0.86], [0.25, 0.86]];
    curtain.open = 0;
    layout();
    goto(2);
    // os pontos chegam com mola
    animate(els.handles, { scale: [0, 1], duration: 900, delay: stagger(90), ease: 'outElastic(1, .55)' });
  };
  els.img.src = src;
}

function goto(step) {
  if (step >= 2 && !els.img.src) return;
  setStep(step);
  els.wrap.classList.toggle('locked', step >= 3);
  if (step === 2) {
    curtain.animateTo(0, { duration: 700 });
    updateDim(0);
  }
  if (step === 3) {
    curtain.setStyle(state.pleat);
    curtain.animateTo(state.open, { duration: 1600, ease: 'inOutQuart' });
    updateDim();
  }
  if (step === 4) buildSummary();
}

function setStep(step) {
  state.step = step;
  els.steps.forEach((li) => {
    const s = +li.dataset.step;
    li.classList.toggle('on', s === step);
    li.classList.toggle('done', s < step);
  });
  els.panels.forEach((p) => p.classList.toggle('on', +p.dataset.panel === step));
  const panel = els.panels.find((p) => +p.dataset.panel === step);
  if (panel) animate(panel.children, { opacity: [0, 1], translateY: [14, 0], delay: stagger(50), duration: 700, ease: 'outExpo' });
}

function chooseFabric(id) {
  state.fabricId = id;
  syncChips();
  // fecha, troca o tecido e abre de novo
  curtain.animateTo(0, { duration: 520, ease: 'inQuart' }).then(() => {
    curtain.setFabric(byId(id));
    curtain.animateTo(state.open, { duration: 1300, ease: 'outQuart' });
    updateDim();
  });
}

function syncChips() {
  $$('.mini-swatch').forEach((b) => b.classList.toggle('on', b.dataset.id === state.fabricId));
  $$('#pleat-chips .chip').forEach((b) => b.classList.toggle('on', b.dataset.id === state.pleat));
}

function updateDim(force) {
  const f = byId(state.fabricId);
  const closed = 1 - (force ?? state.open);
  const v = force === 0 ? 0 : Math.pow(f.opacity, 4) * closed * 0.55;
  els.dim.style.opacity = v.toFixed(3);
}

/* ---------- cantos e perspectiva ---------- */
function layout() {
  const W = els.img.clientWidth, H = els.img.clientHeight;
  const px = state.corners.map(([x, y]) => [x * W, y * H]);
  els.handles.forEach((h, i) => {
    h.style.left = `${px[i][0]}px`;
    h.style.top = `${px[i][1]}px`;
  });
  els.poly.setAttribute('points', px.map((p) => p.join(',')).join(' '));
  els.host.style.transform = homography(CW, CH, px);
}

function setupHandles() {
  els.handles.forEach((h, i) => {
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      animate(h, { scale: 1.25, duration: 250, ease: 'outQuad' });
      const move = (ev) => {
        const r = els.img.getBoundingClientRect();
        const x = utils.clamp((ev.clientX - r.left) / r.width, -0.05, 1.05);
        const y = utils.clamp((ev.clientY - r.top) / r.height, -0.05, 1.05);
        state.corners[i] = [x, y];
        layout();
      };
      const up = () => {
        h.removeEventListener('pointermove', move);
        h.removeEventListener('pointerup', up);
        h.removeEventListener('pointercancel', up);
        animate(h, { scale: 1, duration: 700, ease: 'outElastic(1, .5)' });
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up);
      h.addEventListener('pointercancel', up);
    });
  });
}

// matriz de perspectiva que leva o retângulo (0,0)-(w,h) ao quadrilátero
function homography(w, h, dst) {
  const src = [[0, 0], [w, 0], [w, h], [0, h]];
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const hm = solve(A, b);
  if (!hm) return 'none';
  const [a, b1, c, d, e, f, g, h2] = hm;
  return `matrix3d(${a},${d},0,${g},${b1},${e},0,${h2},0,0,1,0,${c},${f},0,1)`;
}

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let k2 = c; k2 <= n; k2++) M[r][k2] -= k * M[c][k2];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/* ---------- resumo e WhatsApp ---------- */
function buildSummary() {
  const f = byId(state.fabricId);
  const p = PLEATS.find((x) => x.id === state.pleat);
  const width = els.width.value.trim();
  const rows = [
    ['Tecido', f.name],
    ['Família', f.family],
    ['Prega', p.name],
    ['Abertura', `${Math.round(state.open * 100)}% aberta`],
    ['Largura do vão', width || 'medir na visita'],
  ];
  els.summary.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${escapeHtml(v)}</dd>`).join('');
  const msg = [
    'Olá, Erô! Montei uma cortina no site e quero um orçamento:',
    `• Tecido: ${f.name} (${f.family})`,
    `• Prega: ${p.name}`,
    `• Largura aproximada do vão: ${width || 'não medi ainda'}`,
    'Tenho a foto da janela e envio aqui na conversa.',
    '(enviado pela demonstração "A luz sob medida")',
  ].join('\n');
  els.wa.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
  animate('#summary dd', { opacity: [0, 1], translateX: [10, 0], delay: stagger(70), duration: 700, ease: 'outExpo' });
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/* ---------- janela de exemplo (desenhada no navegador) ---------- */
function sampleWindow() {
  const W = 1200, H = 900;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  // parede
  let gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, '#e9e0d1'); gr.addColorStop(1, '#d3c6b1');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // piso
  gr = g.createLinearGradient(0, 780, 0, H);
  gr.addColorStop(0, '#9a7452'); gr.addColorStop(1, '#7b5a3e');
  g.fillStyle = gr; g.fillRect(0, 790, W, H - 790);
  g.fillStyle = '#f1eadf'; g.fillRect(0, 776, W, 16);
  for (let x = -200; x < W + 200; x += 70) {
    g.strokeStyle = 'rgba(40,25,10,.25)'; g.beginPath(); g.moveTo(W / 2 + (x - W / 2) * 0.6, 792); g.lineTo(x * 1.3 - 180, H); g.stroke();
  }
  // janela
  const wx = 360, wy = 140, ww = 480, wh = 600;
  g.fillStyle = '#f7f2ea'; g.fillRect(wx - 18, wy - 18, ww + 36, wh + 36);
  gr = g.createLinearGradient(0, wy, 0, wy + wh);
  gr.addColorStop(0, '#86a9c6'); gr.addColorStop(0.55, '#cbd8de'); gr.addColorStop(1, '#f2d6b1');
  g.fillStyle = gr; g.fillRect(wx, wy, ww, wh);
  g.save(); g.beginPath(); g.rect(wx, wy, ww, wh); g.clip();
  // prédios ao longe
  g.fillStyle = 'rgba(120,130,140,.45)';
  [[0, 380, 70], [80, 330, 60], [150, 420, 90], [250, 360, 70], [330, 300, 80], [420, 400, 60]].forEach(([x, y, w]) => g.fillRect(wx + x, wy + y, w, wh - y));
  g.fillStyle = 'rgba(95,115,80,.85)';
  for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(wx + i * 38, wy + wh - 10, 40 + (i % 3) * 14, 0, Math.PI * 2); g.fill(); }
  g.restore();
  // caixilhos
  g.fillStyle = '#f7f2ea';
  g.fillRect(wx + ww / 2 - 6, wy, 12, wh);
  g.fillRect(wx, wy + wh * 0.62, ww, 10);
  // reflexo
  g.fillStyle = 'rgba(255,255,255,.18)';
  g.beginPath(); g.moveTo(wx + 40, wy); g.lineTo(wx + 140, wy); g.lineTo(wx + 20, wy + wh); g.lineTo(wx, wy + wh); g.lineTo(wx, wy + 60); g.fill();
  // sombra no canto e vinheta
  gr = g.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 800);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(30,20,10,.35)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // grão
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 14;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
}
