import './style.css';
import { animate, createTimeline, stagger, onScroll, splitText, createDrawable, utils } from 'animejs';
import { FABRICS, byId, fabricTexture } from './fabrics.js';
import { openTryOn } from './tryon.js';
import { Room } from './three/room.js';
import { Drape } from './three/drape.js';
import Lenis from 'lenis';

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/* ============================================================
   Scroll macio (desktop). No toque fica o scroll nativo.
   ============================================================ */
const lenis = reduced ? null : new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true });
if (lenis) {
  (function raf(t) {
    lenis.raf(t);
    requestAnimationFrame(raf);
  })(performance.now());
}
window.addEventListener('tryon:open', () => lenis?.stop());
window.addEventListener('tryon:close', () => lenis?.start());
const lockScroll = (on) => {
  document.body.classList.toggle('locked', on);
  if (lenis) on ? lenis.stop() : lenis.start();
};
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || !lenis) return;
  const t = document.querySelector(a.getAttribute('href'));
  if (!t) return;
  e.preventDefault();
  lenis.scrollTo(t, { duration: 1.6, easing: (x) => 1 - Math.pow(1 - x, 4) });
});

/* ============================================================
   A sala em 3D (fixa atrás da página)
   ============================================================ */
const room = new Room($('#bg3d'));

const RS = room.state;
if (reduced) {
  room.curtain.breeze = 0;
  room.breathe = 0;
}
const meterFill = $('#meter-fill');
const meterNum = $('#meter-num');
const meter = $('.luz-meter');
const caps = $$('.luz-captions p');
let shownLight = 0.08;
const capWin = [[0.1, 0.36], [0.36, 0.64], [0.64, 1.2]];
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

function syncLuzUi() {
  const amount = room.light ?? 0.08;
  shownLight += (amount - shownLight) * 0.12;
  meterFill.style.transform = `scaleY(${shownLight.toFixed(4)})`;
  meterNum.textContent = Math.round(shownLight * 100);
  const lightBg = amount > 0.62;
  meter.classList.toggle('lit', lightBg);
  document.body.classList.toggle('room-dark', !lightBg);
  // cada legenda entra e sai conforme a posição do scroll (vai e volta sem cortes)
  const p = luz.p;
  caps.forEach((c, i) => {
    const [a0, a1] = capWin[i];
    const w = a1 - a0;
    const tIn = clamp01((p - a0) / (w * 0.3));
    const tOut = i === caps.length - 1 ? 0 : clamp01((p - (a1 - w * 0.25)) / (w * 0.25));
    const v = easeOut(tIn) * (1 - tOut);
    c.style.opacity = v.toFixed(3);
    c.style.transform = `translate3d(0, ${((1 - tIn) * 22 - tOut * 18).toFixed(1)}px, 0)`;
    c.style.filter = v < 0.99 ? `blur(${((1 - v) * 6).toFixed(2)}px)` : 'none';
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
  const interactive = (t) => t.closest('button, a, input, label, .topbar, .tryon, .fabric-list, .drape, .pregas-3d, .scene-tecidos, .scene-pregas');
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
const heroSplit = splitText('#hero-title', { words: { wrap: 'clip', class: 'hword' } });
utils.set(heroSplit.words, { translateY: '110%' });
utils.set('.hero-copy .kicker, .hero-lede, #scroll-hint', { opacity: 0 });

function revealHero(delay = 0) {
  const tl = createTimeline({ delay });
  tl.add('.hero-copy .kicker', { opacity: [0, 1], clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'], duration: 1100, ease: 'inOutQuart' })
    .add(heroSplit.words, { translateY: ['110%', '0%'], duration: 1500, delay: stagger(90), ease: 'outExpo' }, '<<+=250')
    .add('.hero-lede', { opacity: [0, 0.9], translateY: [14, 0], filter: ['blur(6px)', 'blur(0px)'], duration: 1100, ease: 'outExpo' }, '<<+=500')
    .add('#scroll-hint', { opacity: [0, 1], duration: 900, ease: 'outQuad' }, '<<+=500');
  return tl;
}

async function runIntro() {
  lockScroll(true);
  document.body.classList.add('intro');
  const logo = splitText('.intro-logo', { chars: { class: 'char' } });
  utils.set(logo.chars, { opacity: 0, translateY: '35%' });
  utils.set('.intro-sub', { opacity: 0 });
  RS.intro = 0;
  RS.open = 0;
  RS.fade = 0;
  // espera o céu e os shaders, para a primeira imagem já sair redonda
  await Promise.race([room.ready, new Promise((r) => setTimeout(r, 3500))]);
  const tl = createTimeline({ defaults: { ease: 'outExpo' } });
  tl.add('#intro', { backgroundColor: ['rgba(18,13,9,1)', 'rgba(18,13,9,0)'], duration: 2600, ease: 'inOutSine' }, 0)
    .add(RS, { fade: 1, duration: 2800, ease: 'inOutSine' }, 0)
    .add(logo.chars, { opacity: [0, 1], translateY: ['35%', '0%'], filter: ['blur(14px)', 'blur(0px)'], duration: 1600, delay: stagger(110) }, 450)
    .add('.intro-line', { scaleX: [0, 1], duration: 1200, ease: 'inOutQuart' }, 1000)
    .add('.intro-sub', { opacity: [0, 0.9], letterSpacing: ['0.7em', '0.42em'], duration: 1500 }, 1150)
    .add('.intro-mark', { opacity: 0, translateY: -24, filter: 'blur(10px)', duration: 900, ease: 'inQuad' }, 2800)
    .add(RS, { open: 0.2, duration: 2400, ease: 'inOutQuart' }, 3000)
    .add(RS, { intro: 1, duration: 3800, ease: 'inOutSine' }, 3150)
    .call(() => {
      document.body.classList.remove('intro');
      revealHero();
    }, 5300)
    .call(() => {
      intro.classList.add('done');
      lockScroll(false);
    }, 6100);
  return tl;
}

if (reduced || location.hash) {
  intro.classList.add('done');
  RS.intro = 1;
  RS.open = 0.2;
  RS.fade = 1;
  utils.set(heroSplit.words, { translateY: '0%' });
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
let drape = null;
const whenNear = (el, fn) => {
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    fn();
  }, { rootMargin: '900px 0px' });
  io.observe(el);
};
whenNear($('#drape'), () => {
  drape = new Drape($('#drape'), { fabric: current, mode: 'swatch', events: $('#tecidos'), slot: $('#drape-slot'), reduced, closed: false });
  // a cortina corre no trilho e se fecha quando a seção chega
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    drape.drawIn();
  }, { threshold: 0.35 });
  io.observe($('#drape-slot'));
});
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
  if (!instant && drape) drape.swapFabric(f);
  else if (drape) drape.curtain.setFabric(f);
  const info = { 'di-comp': f.composition, 'di-use': f.use, 'di-light': lightLabel(f) };
  Object.entries(info).forEach(([id, txt]) => ($(`#${id}`).textContent = txt));
  animate('#drape-info span:not(.di-label)', { opacity: [0, 1], translateY: [8, 0], delay: stagger(60), duration: 700, ease: 'outExpo' });
}
selectFabric(current, true);
$('#drape-cta').addEventListener('click', (e) => openTryOn({ fabricId: current.id, from: e }));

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
animate('#drape-info > div, #drape-cta', {
  opacity: [0, 1],
  translateY: [16, 0],
  delay: stagger(90),
  duration: 1100,
  ease: 'outExpo',
  autoplay: onScroll({ target: '.vitrine-foot', enter: '95% start' }),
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
let pregaIdx = 0;
let pregas3d = null;
whenNear($('#pregas'), () => (pregas3d = new Drape($('#pregas-3d'), { fabric: byId('linho-oliva'), mode: 'pleats', pleat: order[pregaIdx], events: $('#pregas'), slot: $('#pregas-slot'), reduced })));
const pregaState = { p: 0 };
animate(createDrawable('#rail'), { draw: ['0 0', '0 1'], duration: 1400, ease: 'inOutQuart', autoplay: onScroll({ target: '#pregas', enter: '60% start' }) });
animate(pleatPath, { opacity: [0, 1], duration: 1200, autoplay: onScroll({ target: '#pregas', enter: '50% start' }) });
animate(pregaState, {
  p: [0, 2],
  ease: 'linear',
  autoplay: onScroll({ target: '#pregas', enter: 'start start', leave: 'end end', sync: 0.3 }),
  onUpdate: () => {
    const p = pregaState.p;
    if (pregas3d) pregas3d.progress = p / 2;
    const seg = Math.min(1, Math.floor(p));
    const t = easeInOut(clamp01((p - seg - 0.25) / 0.5));
    const a = pts[order[seg]], b = pts[order[seg + 1]];
    pleatPath.setAttribute('d', toD(a.map((y, i) => y + (b[i] - y) * t)));
    const idx = p < 0.5 ? 0 : p < 1.5 ? 1 : 2;
    if (idx !== pregaIdx) {
      pregaIdx = idx;
      const key = order[idx];
      $$('#pregas-steps li').forEach((li, i) => li.classList.toggle('on', i === idx));
      pregas3d?.setPleat(key);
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
let lastScrollY = 0;
function onScrollUi() {
  const y = window.scrollY;
  const goingDown = y > lastScrollY + 2, goingUp = y < lastScrollY - 2;
  if (goingDown && y > innerHeight * 0.6) topbar.classList.add('hide');
  else if (goingUp || y < 80) topbar.classList.remove('hide');
  lastScrollY = y;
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

$$('[data-open-tryon]').forEach((b) => b.addEventListener('click', (e) => openTryOn({ from: e })));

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
    const d = e.target.closest('.drape-slot, .pregas-slot');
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
