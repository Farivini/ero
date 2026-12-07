import './style.css';
import { animate, createTimeline, stagger, onScroll, splitText, createDrawable, utils } from 'animejs';
import { Curtain } from './curtain.js';
import { FABRICS, byId, fabricTexture } from './fabrics.js';
import { openTryOn } from './tryon.js';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ============================================================
   Cena 2 · A luz (montada primeiro: fica atrás da abertura)
   ============================================================ */
const room = $('#room');
const roomWindow = $('#room-window');
const roomCurtainEl = $('#room-curtain');
const shaft = $('#shaft');
const floorLight = $('#floor-light');
const roomShade = $('#room-shade');
const wallGlow = $('.wall-glow');
const dust = $('#dust');
const meterFill = $('#meter-fill');
const meterNum = $('#meter-num');
const meter = $('.luz-meter');
const heroCopy = $('.hero-copy');
const caps = $$('.luz-captions p');

const roomCurtain = new Curtain(roomCurtainEl, { fabric: byId('linho-cru'), pleats: 13, style: 'wave' });

function placeRoomCurtain() {
  const w = roomWindow.offsetWidth;
  roomCurtainEl.style.left = `${roomWindow.offsetLeft - w * 0.14}px`;
  roomCurtainEl.style.width = `${w * 1.28}px`;
  roomCurtainEl.style.top = `${roomWindow.offsetTop - room.offsetHeight * 0.03}px`;
  roomCurtainEl.style.height = `${room.offsetHeight * 0.72 - (roomWindow.offsetTop - room.offsetHeight * 0.03) + 4}px`;
  roomCurtain.render();
}
placeRoomCurtain();
window.addEventListener('resize', () => {
  placeRoomCurtain();
  renderLight(luz.o);
});

// poeira na luz
for (let i = 0; i < 46; i++) {
  const d = document.createElement('i');
  d.style.left = `${utils.random(0, 100)}%`;
  d.style.top = `${utils.random(10, 100)}%`;
  d.style.transform = `scale(${utils.random(0.4, 1.3, 2)})`;
  dust.appendChild(d);
}
if (!reduced) {
  animate('#dust i', {
    translateX: () => utils.random(-40, 40),
    translateY: () => utils.random(-60, 20),
    opacity: [{ to: () => utils.random(0.2, 1, 2) }, { to: () => utils.random(0.1, 0.8, 2) }],
    duration: () => utils.random(5000, 9000),
    ease: 'inOutSine',
    loop: true,
    alternate: true,
  });
}

const luz = { o: 0 };
let capIndex = -1;

function renderLight(o) {
  roomCurtain.open = o;
  const W = room.clientWidth, H = room.clientHeight;
  const cr = { left: roomCurtainEl.offsetLeft, width: roomCurtainEl.offsetWidth };
  const wl = roomWindow.offsetLeft + 10, wr = roomWindow.offsetLeft + roomWindow.offsetWidth - 10;
  const wt = roomWindow.offsetTop + 10;
  const gap = roomCurtain.gap();
  const cx = cr.left + cr.width / 2;
  const x0 = Math.max(cx - (gap * cr.width) / 2, wl);
  const x1 = Math.min(cx + (gap * cr.width) / 2, wr);
  const lit = Math.max(0, x1 - x0) / (wr - wl); // 0..1
  // o linho deixa passar um pouco de luz mesmo fechado
  const amount = Math.min(1, 0.06 + lit * 1.05);
  const fy = H * 0.72;
  const proj = (x) => W * 0.5 + (x - W * 0.5) * 1.9 + W * 0.12;
  const poly = `polygon(${x0}px ${fy}px, ${x1}px ${fy}px, ${proj(x1)}px ${H}px, ${proj(x0)}px ${H}px)`;
  const shaftPoly = `polygon(${x0}px ${wt}px, ${x1}px ${wt}px, ${proj(x1)}px ${H}px, ${proj(x0)}px ${H}px)`;
  floorLight.style.clipPath = poly;
  shaft.style.clipPath = shaftPoly;
  dust.style.clipPath = shaftPoly;
  floorLight.style.opacity = Math.min(1, lit * 2.2);
  floorLight.firstElementChild.style.backgroundPosition = `${o * 260}px 0`;
  shaft.style.opacity = lit * 0.9;
  dust.style.opacity = lit;
  wallGlow.style.opacity = amount;
  roomShade.style.opacity = (1 - amount) * 0.92;
  meterFill.style.height = `${Math.round(amount * 100)}%`;
  meterNum.textContent = Math.round(amount * 100);
  meter.classList.toggle('lit', amount > 0.55);
  document.body.classList.toggle('room-dark', amount < 0.45);

  const ci = o < 0.12 ? -1 : o < 0.45 ? 0 : o < 0.8 ? 1 : 2;
  if (ci !== capIndex) {
    const prev = caps[capIndex];
    capIndex = ci;
    if (prev) animate(prev, { opacity: 0, translateY: -14, duration: 500, ease: 'outQuad' });
    const next = caps[ci];
    if (next) animate(next, { opacity: [0, 1], translateY: [18, 0], duration: 900, ease: 'outExpo' });
  }
  // a cópia some e as legendas aparecem em fundo claro
  caps.forEach((c) => (c.style.color = amount > 0.5 ? '#2b2926' : '#f6eee2'));
}
renderLight(0);

/* ============================================================
   Cena 1 · Abertura
   ============================================================ */
const intro = $('#intro');
const introCurtain = new Curtain($('.intro-curtain'), { fabric: byId('veludo-terracota'), pleats: 20, rod: false, breeze: !reduced });
const heroSplit = splitText('#hero-title', { chars: { class: 'char' } });
utils.set(heroSplit.chars, { opacity: 0, translateY: '0.6em' });
utils.set('.hero-kicker, .hero-copy .kicker, .hero-lede', { opacity: 0 });

function revealHero(delay = 0) {
  const tl = createTimeline({ delay });
  tl.add(heroSplit.chars, { opacity: [0, 1], translateY: ['0.6em', 0], rotate: [stagger([-6, 6]), 0], duration: 1400, delay: stagger(38), ease: 'outExpo' })
    .add('.hero-copy .kicker', { opacity: [0, 1], translateX: [-20, 0], duration: 900, ease: 'outExpo' }, '<<+=200')
    .add('.hero-lede', { opacity: [0, 0.85], translateY: [12, 0], duration: 900, ease: 'outExpo' }, '<<+=300')
    .add('#scroll-hint', { opacity: [0, 1], duration: 800 }, '<<+=400');
  return tl;
}

function runIntro() {
  document.body.classList.add('locked');
  const logo = splitText('.intro-logo', { chars: { class: 'char' } });
  utils.set(logo.chars, { opacity: 0, translateY: '40%' });
  utils.set('.intro-sub', { opacity: 0 });
  const tl = createTimeline({ defaults: { ease: 'outExpo' } });
  tl.add(logo.chars, { opacity: [0, 1], translateY: ['40%', '0%'], filter: ['blur(12px)', 'blur(0px)'], duration: 1400, delay: stagger(110) }, 300)
    .add('.intro-sub', { opacity: [0, 0.85], letterSpacing: ['0.8em', '0.4em'], duration: 1600 }, '<<+=350')
    .add('.intro-mark', { opacity: 0, translateY: -30, filter: 'blur(8px)', duration: 900, ease: 'inQuad' }, '+=650')
    .call(() => introCurtain.animateTo(1, { duration: 2300, ease: 'inOutQuart' }), '<<+=200')
    .add('.intro-curtain .curtain-panel.left', { translateX: '-105%', duration: 1500, ease: 'inOutQuart' }, '<<+=1700')
    .add('.intro-curtain .curtain-panel.right', { translateX: '105%', duration: 1500, ease: 'inOutQuart' }, '<<')
    .add('#room', { scale: [1.12, 1], duration: 3600, ease: 'outQuart' }, '<<-=2100')
    .call(() => {
      revealHero();
    }, '<<+=1200')
    .call(() => {
      intro.classList.add('done');
      introCurtain.destroy();
      document.body.classList.remove('locked');
    }, '+=600');
  return tl;
}

if (reduced || location.hash) {
  intro.classList.add('done');
  introCurtain.destroy();
  utils.set(heroSplit.chars, { opacity: 1, translateY: 0 });
  utils.set('.hero-copy .kicker, .hero-lede, #scroll-hint', { opacity: 1 });
} else {
  runIntro();
}

// O scroll controla a luz: anime.js liga a animação ao scroll (sync)
animate(luz, {
  o: [0, 1],
  ease: 'inOutSine',
  duration: 1000,
  onUpdate: () => renderLight(luz.o),
  autoplay: onScroll({ target: '#luz', enter: 'start start', leave: 'end end', sync: 0.25 }),
});
animate('.hero-copy', {
  opacity: [1, 0],
  translateY: [0, -80],
  ease: 'linear',
  autoplay: onScroll({ target: '#luz', enter: 'start start', leave: '-25% start', sync: true }),
});
animate('#scroll-hint', {
  opacity: 0,
  ease: 'linear',
  autoplay: onScroll({ target: '#luz', enter: 'start start', leave: '-8% start', sync: true }),
});

/* ============================================================
   Cena 3 · Manifesto (palavra por palavra, como fios)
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
   Cena 4 · Tecidos
   ============================================================ */
const grid = $('#swatch-grid');
FABRICS.forEach((f) => {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.dataset.id = f.id;
  b.style.setProperty('--tex', `url(${fabricTexture(f, 256)})`);
  b.style.setProperty('--base', f.base);
  const opq = f.opacity >= 0.99 ? 'Escuro total' : f.opacity > 0.9 ? 'Pouca luz' : f.opacity > 0.6 ? 'Luz filtrada' : 'Translúcido';
  b.innerHTML = `<span class="cloth"></span><span class="opq">${opq}</span>
    <span class="meta"><span class="family">${f.family}</span><span class="name">${f.name}</span><span class="cta">Ver na minha janela →</span></span>`;
  b.addEventListener('click', () => openTryOn({ fabricId: f.id }));
  grid.appendChild(b);
});

// título em máscara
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

const cols = () => getComputedStyle(grid).gridTemplateColumns.split(' ').length;
animate('.swatch', {
  opacity: [0, 1],
  scale: [0.7, 1],
  translateY: [60, 0],
  rotate: [stagger([-5, 5], { from: 'center' }), 0],
  duration: 1600,
  delay: stagger(110, { grid: [cols(), Math.ceil(FABRICS.length / cols())], from: 'center' }),
  ease: 'outExpo',
  autoplay: onScroll({ target: grid, enter: '85% start' }),
});

// tecido ondula sob o cursor (filtro SVG animado pelo anime.js)
const ripple = { s: 0, f: 0.012 };
const rippleMap = $('#ripple-map');
const rippleTurb = $('#ripple-turb');
let rippleAnim;
$$('.swatch').forEach((sw) => {
  sw.addEventListener('pointerenter', () => {
    if (reduced) return;
    $$('.swatch.rippling').forEach((s) => s.classList.remove('rippling'));
    sw.classList.add('rippling');
    rippleAnim?.pause();
    rippleAnim = animate(ripple, {
      s: [{ to: 34, duration: 380, ease: 'outQuad' }, { to: 0, duration: 1800, ease: 'outElastic(1, .45)' }],
      f: [{ to: 0.02, duration: 380 }, { to: 0.012, duration: 1800 }],
      onUpdate: () => {
        rippleMap.setAttribute('scale', ripple.s.toFixed(2));
        rippleTurb.setAttribute('baseFrequency', `${ripple.f.toFixed(4)} ${(ripple.f * 3.2).toFixed(4)}`);
      },
      onComplete: () => sw.classList.remove('rippling'),
    });
  });
});

/* ============================================================
   Cena 5 · Pregas (vista de cima + frente)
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
const pts = Object.fromEntries(
  Object.entries(shapes).map(([k, fn]) => [k, Array.from({ length: N + 1 }, (_, i) => fn(40 + (720 * i) / N))]),
);
const toD = (ys) => ys.map((y, i) => `${i ? 'L' : 'M'}${(40 + (720 * i) / N).toFixed(1)} ${y.toFixed(1)}`).join(' ');
const pleatPath = $('#pleat-path');
pleatPath.setAttribute('d', toD(pts.wave));
const order = ['wave', 'americana', 'franzida'];
const names = { wave: ['Wave', 'Ondas contínuas e regulares, o caimento mais contemporâneo.'], americana: ['Prega americana', 'Pregas costuradas em trio, clássica e estruturada.'], franzida: ['Franzida', 'Volume solto, romântico, para tecidos leves.'] };
const frontCurtain = new Curtain($('#pregas-front'), { fabric: byId('linho-oliva'), pleats: 15, style: 'wave' });
frontCurtain.open = 0.08;
let pregaIdx = 0;
const pregaState = { p: 0 };

const rail = createDrawable('#rail');
animate(rail, { draw: ['0 0', '0 1'], duration: 1400, ease: 'inOutQuart', autoplay: onScroll({ target: '#pregas', enter: '60% start' }) });
animate(pleatPath, { opacity: [0, 1], duration: 1200, autoplay: onScroll({ target: '#pregas', enter: '50% start' }) });

animate(pregaState, {
  p: [0, 2],
  ease: 'linear',
  autoplay: onScroll({ target: '#pregas', enter: 'start start', leave: 'end end', sync: 0.3 }),
  onUpdate: () => {
    const p = pregaState.p;
    const seg = Math.min(1, Math.floor(p));
    const t = easeInOut(Math.min(1, Math.max(0, (p - seg - 0.25) / 0.5)));
    const a = pts[order[seg]], b = pts[order[seg + 1]];
    pleatPath.setAttribute('d', toD(a.map((y, i) => y + (b[i] - y) * t)));
    const idx = p < 0.5 ? 0 : p < 1.5 ? 1 : 2;
    if (idx !== pregaIdx) {
      pregaIdx = idx;
      const key = order[idx];
      $$('#pregas-steps li').forEach((li, i) => li.classList.toggle('on', i === idx));
      frontCurtain.setStyle(key);
      animate('#pregas-name, #pregas-note', {
        opacity: [{ to: 0, duration: 220 }, { to: 1, duration: 600 }],
        translateY: [{ to: -12, duration: 220 }, { from: 14, to: 0, duration: 600 }],
        ease: 'outQuad',
        onLoop: () => {},
      });
      setTimeout(() => {
        $('#pregas-name').textContent = names[key][0];
        $('#pregas-note').textContent = names[key][1];
      }, 230);
      frontCurtain.animateTo(0.08 + Math.random() * 0.001, { duration: 10 });
    }
  },
});
function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/* ============================================================
   Cena 8 · Convite: a cortina fecha e abre de novo
   ============================================================ */
const conviteCurtain = new Curtain($('#convite-curtain'), { fabric: byId('voil-bruma'), pleats: 18, style: 'wave' });
conviteCurtain.open = 0.75;
const convite = { p: 0 };
animate(convite, {
  p: [0, 1],
  ease: 'linear',
  autoplay: onScroll({ target: '#convite', enter: 'start start', leave: 'end end', sync: 0.3 }),
  onUpdate: () => {
    const p = convite.p;
    let o;
    if (p < 0.3) o = 0.75 - (p / 0.3) * 0.75; // fecha
    else if (p < 0.42) o = 0; // respira
    else o = Math.min(1, ((p - 0.42) / 0.38)) ; // abre
    conviteCurtain.open = easeInOut(Math.max(0, Math.min(1, o)));
    const copy = Math.max(0, Math.min(1, (p - 0.6) / 0.22));
    const el = $('#convite-copy');
    el.style.opacity = copy;
    el.style.transform = `translate(-50%, calc(-50% + ${(1 - copy) * 30}px))`;
    el.style.pointerEvents = copy > 0.6 ? 'auto' : 'none';
  },
});

/* ============================================================
   Topo, cursor e prova virtual
   ============================================================ */
const topbar = $('.topbar');
function onScrollUi() {
  const y = window.scrollY;
  const luzEnd = $('#luz').offsetTop + $('#luz').offsetHeight - innerHeight;
  const conv = $('#convite');
  const inConvite = y > conv.offsetTop - 80 && y < conv.offsetTop + conv.offsetHeight;
  const dark = (y < luzEnd && document.body.classList.contains('room-dark')) || inConvite || y > conv.offsetTop + conv.offsetHeight - 200;
  topbar.classList.toggle('dark', dark);
  topbar.classList.toggle('solid', y > luzEnd && !dark);
}
window.addEventListener('scroll', onScrollUi, { passive: true });
onScrollUi();

$$('[data-open-tryon]').forEach((b) => b.addEventListener('click', () => openTryOn({})));

// cursor-amostra
const cursor = $('#cursor');
if (matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced) {
  document.body.classList.add('has-cursor');
  const pos = { x: innerWidth / 2, y: innerHeight / 2 };
  const cur = { x: pos.x, y: pos.y };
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
    const s = e.target.closest('.swatch');
    const b = e.target.closest('button, a, label');
    if (s) {
      const f = byId(s.dataset.id);
      sw.style.backgroundImage = `url(${fabricTexture(f, 256)})`;
      sw.style.backgroundColor = f.base;
      label.textContent = f.name;
      animate(cursor, { width: 96, height: 96, marginLeft: -48, marginTop: -48, duration: 600, ease: 'outElastic(1, .6)' });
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
