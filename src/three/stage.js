import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const isMobile = () => matchMedia('(max-width: 820px)').matches || matchMedia('(pointer: coarse)').matches;

/** Renderizador ligado a um elemento: redimensiona, pausa fora da tela e roda o loop. */
export class Stage {
  constructor(host, { alpha = false, shadows = true, exposure = 1, fixedSize = null } = {}) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile() ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = exposure;
    if (shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    if (alpha) this.renderer.setClearColor(0x000000, 0);
    host.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.05, 80);
    this.timer = new THREE.Timer();
    this.timer.connect?.(document);
    this.fixedSize = fixedSize;
    this.visible = true;
    this.active = true;
    this._tick = this._tick.bind(this);
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(host);
    this._io = new IntersectionObserver(([e]) => (this.visible = e.isIntersecting), { rootMargin: '100px' });
    this._io.observe(host);
    this.resize();
    requestAnimationFrame(this._tick);
  }

  roomEnvironment(intensity = 0.4) {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = env;
    this.scene.environmentIntensity = intensity;
    pmrem.dispose();
    return env;
  }

  resize() {
    const w = this.fixedSize ? this.fixedSize[0] : this.host.clientWidth;
    const h = this.fixedSize ? this.fixedSize[1] : this.host.clientHeight;
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    if (this.camera.isPerspectiveCamera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.onResize?.(w, h);
  }

  /** Se os quadros ficam lentos, baixa a resolução aos poucos (e o bloom, se houver). */
  adapt(raw) {
    if (raw > 0.25) return; // aba voltou do fundo
    this._avg = this._avg == null ? raw : this._avg * 0.95 + raw * 0.05;
    this._t = (this._t || 0) + raw;
    if (this._t < 1.5) return;
    this._t = 0;
    const pr = this.renderer.getPixelRatio();
    if (this._avg > 0.024 && pr > 1) {
      this.renderer.setPixelRatio(Math.max(1, pr - 0.25));
      this.resize();
    } else if (this._avg > 0.03 && this.bloom?.enabled) {
      this.bloom.enabled = false;
    }
  }

  _tick() {
    requestAnimationFrame(this._tick);
    this.timer.update();
    const raw = this.timer.getDelta();
    const dt = Math.min(raw, 0.05);
    if (!this.visible || !this.active || document.hidden) return;
    this.adapt(raw);
    this.update?.(dt);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
}
