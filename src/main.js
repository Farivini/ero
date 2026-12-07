import './style.css';
import { animate, createTimeline, stagger, onScroll, splitText, createDrawable, utils } from 'animejs';
import { FABRICS, byId, fabricTexture } from './fabrics.js';
import { openTryOn } from './tryon.js';
import { Room } from './three/room.js';
import { Drape } from './three/drape.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* ============================================================
   A sala em 3D (fixa atrás da página)
   ============================================================ */
const room = new Room($('#bg3d'));

const RS = room.state;
if (reduced) room.curtain.breeze = 0;
const meterFill = $('#meter-fill');
const meterNum = $('#meter-num');
const meter = $('.luz-meter');
const caps = $$('.luz-captions p');
let capIndex = -1;

function syncLuzUi() {
  const amount = room.light ?? 0.08;
  meterFill.style.height = `${Math.round(amount * 100)}%`;
  meterNum.textContent = Math.round(amount * 100);
  const lightBg = amount > 0.62;
  meter.classList.toggle('lit', lightBg);
  document.body.classList.toggle('room-dark', !lightBg);
  const ci = RS.open < 0.24 ? -1 : amount < 0.3 ? 0 : amount < 0.75 ? 1 : 2;
  if (ci !== capIndex) {
    const prev = caps[capIndex];
    capIndex = ci;
    if (prev) animate(prev, { opacity: 0, translateY: -14, duration: 500, ease: 'outQuad' });
    const next = caps[ci];
    if (next) animate(next, { opacity: [0, 1], translateY: [18, 0], duration: 900, ease: 'outExpo' });
  }
  caps.forEach((c) => {
    c.style.color = lightBg ? '#2b2926' : '#f6eee2';
    c.classList.toggle('on-dark', !lightBg);
  });
}

/* ------------------------------------------------------------
   Física: o cursor empurra a cortina, o mouse puxa o pano,
   e o scroll vira vento.
   ------------------------------------------------------------ */
{
  const cloth = room.curtain;
  let lastHit = null;
  let dragging = false;
  const interactive = (t) => t.closest('button, a, input, label, .topbar, .tryon, .fabric-list, .drape, .pregas-3d');
  const castFrom = (e) => room.castRay(e.clientX, e.clientY);
  window.addEventListener('pointermove', (e) => {
    if (!room.active) return;
    if (dragging) {
      const local = room.dragPoint(e.clientX, e.clientY);
      if (local) {
        cloth.drag(local);
        // puxar a borda da frente abre ou fecha a cortina pelo trilho
        if (room.grabInfo && room.grabInfo.col >= cloth.C - 6) {
          const half = cloth.W / 2;
          const w = room.grabInfo.panel.side === 0 ? local.x + half : half - local.x;
          RS.open = clamp01((1 - w / half) / (1 - 0.17));
        }
      }
      return;
    }
    if (reduced || interactive(e.target)) {
      lastHit = null;
      document.body.classList.remove('over-cloth');
      return;
    }
    const hit = castFrom(e);
    document.body.classList.toggle('over-cloth', !!hit);
    if (hit && lastHit) {
      const v = hit.clone().sub(lastHit).multiplyScalar(0.3);
      v.z -= 0.003;
      cloth.poke(hit, v, 0.45);
    }
    lastHit = hit;
  });
  window.addEventListener('pointerdown', (e) => {
    if (!room.active || interactive(e.target)) return;
    const hit = castFrom(e);
    if (!hit) return;
    if (e.pointerType === 'mouse' && e.button === 0) {
      room.grabInfo = cloth.grab(hit);
      dragging = !!room.grabInfo;
      if (dragging) {
        document.body.classList.add('dragging-cloth');
        e.preventDefault();
      }
    } else if (!reduced) {
      cloth.poke(hit, { x: 0, y: 0, z: -0.035 }, 0.6);
    }
  });
  const up = () => {
    if (!dragging) return;
    dragging = false;
    room.grabInfo = null;
    cloth.release();
    document.body.classList.remove('dragging-cloth');
  };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  // scroll = vento
  let lastY = scrollY, lastT = performance.now();
  window.addEventListener('scroll', () => {
    if (reduced) return;
    const now = performance.now();
    const v = (scrollY - lastY) / Math.max(16, now - lastT); // px/ms
    lastY = scrollY;
    lastT = now;
    const vv = Math.max(-3, Math.min(3, v));
    cloth.wind.z = Math.max(-1.6, Math.min(1.6, cloth.wind.z + vv * 0.5));
    cloth.wind.x = Math.max(-0.8, Math.min(0.8, cloth.wind.x + vv * 0.15));
  }, { passive: true });
}

/* ============================================================
   Cena 1 · Abertura: a câmera começa colada no tecido e recua
   ============================================================ */
const intro = $('#intro');
const heroSplit = splitText('#hero-title', { chars: { class: 'char' } });
utils.set(heroSplit.chars, { opacity: 0, translateY: '0.6em' });
utils.set('.hero-copy .kicker, .hero-lede, #scroll-hint', { opacity: 0 });

function revealHero(delay = 0) {
  const tl = createTimeline({ delay });
  tl.add(heroSplit.chars, { opacity: [0, 1], translateY: ['0.6em', 0], rotate: [stagger([-6, 6]), 0], duration: 1400, delay: stagger(38), ease: 'outExpo' })
    .add('.hero-copy .kicker', { opacity: [0, 1], translateX: [-20, 0], duration: 900, ease: 'outExpo' }, '<<+=200')
    .add('.hero-lede', { opacity: [0, 0.9], translateY: [12, 0], duration: 900, ease: 'outExpo' }, '<<+=300')
    .add('#scroll-hint', { opacity: [0, 1], duration: 800 }, '<<+=400');
  return tl;
}

function runIntro() {
  document.body.classList.add('locked');
  const logo = splitText('.intro-logo', { chars: { class: 'char' } });
  utils.set(logo.chars, { opacity: 0, translateY: '40%' });
  utils.set('.intro-sub', { opacity: 0 });
  RS.intro = 0;
  RS.open = 0;
  const tl = createTimeline({ defaults: { ease: 'outExpo' } });
  tl.add(logo.chars, { opacity: [0, 1], translateY: ['40%', '0%'], filter: ['blur(12px)', 'blur(0px)'], duration: 1200, delay: stagger(90) }, 250)
    .add('.intro-sub', { opacity: [0, 0.9], letterSpacing: ['0.8em', '0.4em'], duration: 1300 }, 650)
    .add('.intro-mark', { opacity: 0, translateY: -30, filter: 'blur(8px)', duration: 700, ease: 'inQuad' }, 2100)
    .add(RS, { open: 0.2, duration: 2600, ease: 'inOutQuart' }, 2200)
    .add(RS, { intro: 1, duration: 3400, ease: 'inOutSine' }, 2300)
    .call(() => revealHero(), 4300)
    .call(() => {
      intro.classList.add('done');
      document.body.classList.remove('locked');
    }, 5200);
  return tl;
}

if (reduced || location.hash) {
  intro.classList.add('done');
  RS.intro = 1;
  RS.open = 0.2;
  utils.set(heroSplit.chars, { opacity: 1, translateY: 0 });
  utils.set('.hero-copy .kicker, .hero-lede, #scroll-hint', { opacity: 1 });
} else {
  runIntro();
}

/* ============================================================
   Cena 2 · A luz: o scroll abre a cortina e o sol entra
   ============================================================ */
const luz = { p: 0 };
animate(luz, {
  p: [0, 1],
  ease: 'linear',
  duration: 1000,
  autoplay: onScroll({ target: '#luz', enter: 'start start', leave: 'end end', sync: 0.2 }),
  onUpdate: () => {
    if (RS.intro < 1 && luz.p < 0.01) return;
    RS.mood = 0;
    RS.open = 0.2 + clamp01(luz.p / 0.82) * 0.8;
    RS.push = clamp01(luz.p);
  },
});
animate('.hero-copy', {
  opacity: [1, 0],
  translateY: [0, -80],
  ease: 'linear',
  autoplay: onScroll({ target: '#luz', enter: 'start start', leave: '-22% start', sync: true }),
});
animate('#scroll-hint', { opacity: 0, ease: 'linear', autoplay: onScroll({ target: '#luz', enter: 'start start', leave: '-6% start', sync: true }) });

/* ============================================================
   Cena 3 · Manifesto
   ============================================================ */
const manifesto = splitText('#manifesto', { words: { class: 'word' } });
animate(manifesto.words, {
  opacity: [0.12, 1],
  ease: 'linear',
  delay: stagger(40),
  duration: 200,
  autoplay: onScroll({ target: '#manifesto', enter: '80% start', leave: '35% end', sync: 0.4 }),
});

/* ============================================================
   Cena 4 · Tecidos: vitrine 3D
   ============================================================ */
let current = FABRICS[0];
const drape = new Drape($('#drape'), { fabric: current, mode: 'swatch' });
const list = $('#fabric-list');
const lightLabel = (f) => (f.opacity >= 0.99 ? 'Escuro total' : f.opacity > 0.9 ? 'Pouca luz' : f.opacity > 0.6 ? 'Luz filtrada' : 'Translúcido');
FABRICS.forEach((f) => {
  const li = document.createElement('li');
  li.innerHTML = `<button data-id="${f.id}"><span class="dot" style="background-color:${f.base};background-image:url(${fabricTexture(f, 128)})"></span><span class="fname">${f.name}</span><span class="ffam">${f.family}</span></button>`;
  li.firstElementChild.addEventListener('click', () => selectFabric(f));
  list.appendChild(li);
});
function selectFabric(f, instant = false) {
  if (f === current && !instant) return;
  current = f;
  $$('#fabric-list button').forEach((b) => b.classList.toggle('on', b.dataset.id === f.id));
  if (!instant) drape.swapFabric(f);
  const info = { 'di-comp': f.composition, 'di-use': f.use, 'di-light': lightLabel(f) };
  Object.entries(info).forEach(([id, txt]) => ($(`#${id}`).textContent = txt));
  animate('#drape-info span:not(.di-label)', { opacity: [0, 1], translateY: [8, 0], delay: stagger(60), duration: 700, ease: 'outExpo' });
}
selectFabric(current, true);
$('#drape-cta').addEventListener('click', () => openTryOn({ fabricId: current.id }));

$$('.split-title').forEach((el) => {
  el.innerHTML = el.textContent
    .trim()
    .split(/\s+/)
    .map((w) => `<span class="word"><span>${w}</span></span>`)
    .join(' ');
  animate(el.querySelectorAll('.word > span'), {
    translateY: ['105%', '0%'],
    duration: 1300,
    delay: stagger(70),
    ease: 'outExpo',
    autoplay: onScroll({ target: el, enter: '90% start' }),
  });
});
animate('#fabric-list li', {
  opacity: [0, 1],
  translateX: [-30, 0],
  delay: stagger(80),
  duration: 1100,
  ease: 'outExpo',
  autoplay: onScroll({ target: '#fabric-list', enter: '85% start' }),
});
animate('.drape', {
  clipPath: ['inset(12% 12% 12% 12% round 6px)', 'inset(0% 0% 0% 0% round 6px)'],
  duration: 1600,
  ease: 'outExpo',
  autoplay: onScroll({ target: '.drape', enter: '85% start' }),
});

/* ============================================================
   Cena 5 · Pregas
   ============================================================ */
const N = 180;
const shapes = {
  wave: (x) => 70 + 40 * Math.sin(((x - 40) / 72) * Math.PI * 2),
  americana: (x) => {
    const P = 90;
    const u = ((x - 40) % P) / P;
    if (u < 0.2) return 66 - 22 * Math.abs(Math.sin((u / 0.2) * Math.PI * 3));
    return 70 + 52 * Math.sin(((u - 0.2) / 0.8) * Math.PI);
  },
  franzida: (x) => 78 + 16 * Math.sin(x * 0.33) + 9 * Math.sin(x * 0.91 + 1.3) + 5 * Math.sin(x * 2.1),
};
const pts = Object.fromEntries(Object.entries(shapes).map(([k, fn]) => [k, Array.from({ length: N + 1 }, (_, i) => fn(40 + (720 * i) / N))]));
const toD = (ys) => ys.map((y, i) => `${i ? 'L' : 'M'}${(40 + (720 * i) / N).toFixed(1)} ${y.toFixed(1)}`).join(' ');
const pleatPath = $('#pleat-path');
pleatPath.setAttribute('d', toD(pts.wave));
const order = ['wave', 'americana', 'franzida'];
const names = {
  wave: ['Wave', 'Ondas contínuas e regulares, o caimento mais contemporâneo.'],
  americana: ['Prega americana', 'Pregas costuradas em trio, clássica e estruturada.'],
  franzida: ['Franzida', 'Volume solto, romântico, para tecidos leves.'],
};
const pregas3d = new Drape($('#pregas-3d'), { fabric: byId('linho-oliva'), mode: 'pleats', pleat: 'wave' });
let pregaIdx = 0;
const pregaState = { p: 0 };
animate(createDrawable('#rail'), { draw: ['0 0', '0 1'], duration: 1400, ease: 'inOutQuart', autoplay: onScroll({ target: '#pregas', enter: '60% start' }) });
animate(pleatPath, { opacity: [0, 1], duration: 1200, autoplay: onScroll({ target: '#pregas', enter: '50% start' }) });
animate(pregaState, {
  p: [0, 2],
  ease: 'linear',
  autoplay: onScroll({ target: '#pregas', enter: 'start start', leave: 'end end', sync: 0.3 }),
  onUpdate: () => {
    const p = pregaState.p;
    const seg = Math.min(1, Math.floor(p));
    const t = easeInOut(clamp01((p - seg - 0.25) / 0.5));
    const a = pts[order[seg]], b = pts[order[seg + 1]];
    pleatPath.setAttribute('d', toD(a.map((y, i) => y + (b[i] - y) * t)));
    const idx = p < 0.5 ? 0 : p < 1.5 ? 1 : 2;
    if (idx !== pregaIdx) {
      pregaIdx = idx;
      const key = order[idx];
      $$('#pregas-steps li').forEach((li, i) => li.classList.toggle('on', i === idx));
      pregas3d.setPleat(key);
      animate('#pregas-name, #pregas-note', {
        opacity: [{ to: 0, duration: 220 }, { to: 1, duration: 600 }],
        translateY: [{ to: -12, duration: 220 }, { from: 14, to: 0, duration: 600 }],
        ease: 'outQuad',
      });
      setTimeout(() => {
        $('#pregas-name').textContent = names[key][0];
        $('#pregas-note').textContent = names[key][1];
      }, 230);
    }
  },
});
function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/* ============================================================
   Cena 8 · Convite: a mesma sala ao entardecer
   ============================================================ */
const convite = { p: 0 };
const conviteCopy = $('#convite-copy');
animate(convite, {
  p: [0, 1],
  ease: 'linear',
  autoplay: onScroll({ target: '#convite', enter: 'end start', leave: 'end end', sync: 0.25 }),
  onUpdate: () => {
    const p = convite.p;
    let o;
    if (p < 0.38) o = 1 - easeInOut(clamp01(p / 0.38));
    else if (p < 0.48) o = 0;
    else o = easeInOut(clamp01((p - 0.48) / 0.34)) * 0.92;
    RS.open = o;
    RS.mood = easeInOut(clamp01((p - 0.2) / 0.25));
    RS.push = 1;
    const copy = clamp01((p - 0.7) / 0.18);
    conviteCopy.style.opacity = copy;
    conviteCopy.style.transform = `translate(-50%, calc(-50% + ${(1 - copy) * 30}px))`;
    conviteCopy.style.pointerEvents = copy > 0.6 ? 'auto' : 'none';
  },
});

/* ============================================================
   Topo, renderização sob demanda, cursor e prova virtual
   ============================================================ */
const topbar = $('.topbar');
const luzEl = $('#luz');
const convEl = $('#convite');
function onScrollUi() {
  const y = window.scrollY;
  const vh = innerHeight;
  const luzEnd = luzEl.offsetTop + luzEl.offsetHeight - vh;
  const inLuz = y < luzEl.offsetTop + luzEl.offsetHeight;
  const inConvite = y + vh > convEl.offsetTop && y < convEl.offsetTop + convEl.offsetHeight;
  room.active = inLuz || inConvite;
  const dark = (y < luzEnd && document.body.classList.contains('room-dark')) || (inConvite && y > convEl.offsetTop - 80);
  topbar.classList.toggle('dark', dark);
  topbar.classList.toggle('solid', y > luzEnd && !dark && !inConvite);
}
window.addEventListener('scroll', onScrollUi, { passive: true });
onScrollUi();
(function uiLoop() {
  if (room.active) syncLuzUi();
  requestAnimationFrame(uiLoop);
})();

$$('[data-open-tryon]').forEach((b) => b.addEventListener('click', () => openTryOn({})));

const cursor = $('#cursor');
if (matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced) {
  document.body.classList.add('has-cursor');
  const pos = { x: innerWidth / 2, y: innerHeight / 2 };
  const cur = { ...pos };
  window.addEventListener('pointermove', (e) => {
    pos.x = e.clientX;
    pos.y = e.clientY;
  });
  const tick = () => {
    cur.x += (pos.x - cur.x) * 0.2;
    cur.y += (pos.y - cur.y) * 0.2;
    cursor.style.transform = `translate3d(${cur.x}px, ${cur.y}px, 0)`;
    requestAnimationFrame(tick);
  };
  tick();
  const sw = cursor.querySelector('.cursor-swatch');
  const label = cursor.querySelector('.cursor-label');
  document.addEventListener('pointerover', (e) => {
    const d = e.target.closest('.drape');
    const b = e.target.closest('button, a, label');
    if (d) {
      sw.style.backgroundImage = `url(${fabricTexture(current, 256)})`;
      sw.style.backgroundColor = current.base;
      label.textContent = 'toque no tecido';
      animate(cursor, { width: 84, height: 84, marginLeft: -42, marginTop: -42, duration: 600, ease: 'outElastic(1, .6)' });
      animate([sw, label], { opacity: 1, duration: 300 });
    } else if (b) {
      animate(cursor, { width: 44, height: 44, marginLeft: -22, marginTop: -22, backgroundColor: 'rgba(168,100,63,.25)', duration: 400, ease: 'outExpo' });
      animate([sw, label], { opacity: 0, duration: 200 });
    } else {
      animate(cursor, { width: 14, height: 14, marginLeft: -7, marginTop: -7, backgroundColor: '#2b2926', duration: 400, ease: 'outExpo' });
      animate([sw, label], { opacity: 0, duration: 200 });
    }
  });
}

if (location.hash === '#provador') openTryOn({});
