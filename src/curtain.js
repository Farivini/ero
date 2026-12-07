import { animate, stagger } from 'animejs';
import { fabricTexture } from './fabrics.js';

const GATHER = 0.2; // quanto do painel sobra quando a cortina está toda aberta

/**
 * Cortina de duas folhas feita de faixas (pregas). Cada prega tem o seu próprio
 * estado de abertura, para que o anime.js possa escalonar o movimento: a borda
 * da frente sai primeiro e o tecido "assenta" logo depois, como tecido de verdade.
 */
export class Curtain {
  constructor(root, { fabric, pleats = 16, style = 'wave', rod = true, breeze = false } = {}) {
    this.root = root;
    this.root.classList.add('curtain');
    this.count = pleats;
    this.breeze = breeze;
    this.root.innerHTML = '';
    if (rod) {
      const r = document.createElement('div');
      r.className = 'curtain-rod';
      this.root.appendChild(r);
    }
    this.panels = ['left', 'right'].map((side) => {
      const p = document.createElement('div');
      p.className = `curtain-panel ${side}`;
      this.root.appendChild(p);
      return p;
    });
    this.states = [[], []];
    this.strips = [[], []];
    this.panels.forEach((panel, pi) => {
      for (let i = 0; i < pleats; i++) {
        const s = document.createElement('div');
        s.className = 'pleat';
        s.innerHTML = '<i class="ring"></i>';
        panel.appendChild(s);
        this.strips[pi].push(s);
        this.states[pi].push({ o: 0, sway: 0 });
      }
    });
    this.setStyle(style);
    this.setFabric(fabric);
    this._ro = new ResizeObserver(() => this.render());
    this._ro.observe(root);
    this.render();
    this._io = new IntersectionObserver(([e]) => (this._visible = e.isIntersecting));
    this._io.observe(root);
    if (breeze) this._breeze();
  }

  setFabric(fabric) {
    if (!fabric) return;
    this.fabric = fabric;
    const url = fabricTexture(fabric);
    this.root.style.setProperty('--fabric', `url(${url})`);
    this.root.style.setProperty('--fabric-base', fabric.base);
    this.root.style.setProperty('--fabric-alpha', fabric.opacity);
    this.root.dataset.weave = fabric.weave;
  }

  setStyle(style) {
    this.style = style;
    this.root.dataset.pleat = style;
  }

  get open() {
    return this.states[0][this.count - 1].o;
  }

  /** Abre/fecha na hora, sem animação (usado pelo scroll sincronizado). */
  set open(v) {
    const n = this.count;
    this.states.forEach((arr) =>
      arr.forEach((st, i) => {
        // a borda da frente lidera; as pregas de trás atrasam um pouco
        const lag = (1 - i / (n - 1)) * 0.18;
        st.o = clamp01((v - lag * (1 - v)) / (1 - lag * (1 - v) || 1));
      }),
    );
    this.render();
  }

  /** Abre/fecha com animação escalonada. Retorna a animação do anime.js. */
  animateTo(target, { duration = 1800, ease = 'inOutQuart', delay = 0, from = 'last' } = {}) {
    const flat = [...this.states[0], ...this.states[1]];
    return animate(flat, {
      o: target,
      duration,
      ease,
      delay: (el, i) => delay + stagger(38, { from, total: this.count })(el, i % this.count),
      onUpdate: () => this.render(),
    });
  }

  render() {
    const W = this.root.clientWidth;
    if (!W) return;
    const panelW = W / 2;
    const w = panelW / this.count;
    this.panels.forEach((panel, pi) => {
      const arr = this.states[pi];
      let x = 0;
      arr.forEach((st, i) => {
        const squeeze = 1 - st.o * (1 - GATHER);
        const s = this.strips[pi][i];
        const width = w * squeeze;
        s.style.width = `${w * (i === this.count - 1 ? 1.9 : 1.18)}px`;
        s.style.transform = `translate3d(${x}px,0,0) scaleX(${(squeeze * 1.0).toFixed(4)}) skewX(${st.sway.toFixed(3)}deg)`;
        s.style.setProperty('--d', (0.32 + st.o * 0.55).toFixed(3));
        s.style.backgroundPosition = `${-i * w}px 0`;
        x += width;
      });
    });
    this.root.style.setProperty('--gap', this.gap().toFixed(4));
  }

  /** Fração da largura total que está aberta no meio (0 = fechada). */
  gap() {
    const covered = this.states[0].reduce((a, st) => a + (1 - st.o * (1 - GATHER)), 0) / this.count;
    return 1 - covered;
  }

  _breeze() {
    let t = 0;
    const tick = () => {
      t += 0.016;
      this.states.forEach((arr, pi) =>
        arr.forEach((st, i) => {
          const free = 1 - st.o;
          st.sway = Math.sin(t * 1.3 + i * 0.55 + pi * 2) * 0.4 * free * (i / this.count);
        }),
      );
      if (!document.hidden && this.root.offsetParent && this._visible !== false) this.render();
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    this._ro.disconnect();
    this._io.disconnect();
  }
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
