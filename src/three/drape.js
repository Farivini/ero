import * as THREE from 'three';
import { animate } from 'animejs';
import { Stage, isMobile } from './stage.js';
import { ClothPair } from './physcloth.js';

/**
 * Cortina sem moldura: o canvas é transparente e cobre a seção inteira, então o pano
 * pendura de um trilho que atravessa a tela e se mistura ao fundo da página.
 * Só a sombra do tecido aparece na parede e no chão (ShadowMaterial).
 * O enquadramento segue um elemento "slot" da página; o resto do canvas continua a cena.
 *
 * mode 'swatch': vitrine de tecidos (troca de tecido abrindo e fechando no trilho).
 * mode 'pleats': modelos de prega, visto um pouco de cima para ler a forma no trilho.
 */
export class Drape extends Stage {
  constructor(host, { fabric, mode = 'swatch', pleat = 'wave', events = host, slot = null, reduced = false, closed = true } = {}) {
    super(host, { exposure: 1.05, alpha: true });
    this.mode = mode;
    this.slot = slot;
    this.reduced = reduced;
    this.progress = 0;
    const mobile = isMobile();
    this.roomEnvironment(0.2);

    // parede e chão invisíveis: só recebem sombra
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), new THREE.ShadowMaterial({ color: '#4a3420', opacity: 0.16 }));
    wall.position.set(0, 1, -0.42);
    wall.receiveShadow = true;
    this.scene.add(wall);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 20), new THREE.ShadowMaterial({ color: '#4a3420', opacity: 0.22 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.5;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.key = new THREE.SpotLight('#fff1dc', 80, 24, 0.75, 0.85, 1.5);
    this.key.position.set(mode === 'swatch' ? -3.6 : -2.0, 3.0, mode === 'swatch' ? 2.0 : 2.8);
    this.key.target.position.set(0.3, -0.2, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 4;
    this.scene.add(this.key, this.key.target);
    const rim = new THREE.DirectionalLight('#ffd9b0', 0.9);
    rim.position.set(4, 1.5, 2);
    this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight('#fff6ea', '#b89c7c', 0.45));
    const fill = new THREE.DirectionalLight('#fff4e6', 0.7);
    fill.position.set(3, 2, 5);
    this.scene.add(fill);

    this.curtain = new ClothPair({
      width: mode === 'swatch' ? 3.4 : 3.0,
      height: 2.88,
      folds: mode === 'swatch' ? 5 : 7,
      cols: mobile ? 40 : 56,
      rows: mobile ? 28 : 40,
      iterations: mobile ? 8 : 12,
      floorY: -2.9,
      wallZ: -0.4,
      fabric,
      pleat,
    });
    this.curtain.position.set(0, 1.4, 0);
    // a vitrine começa aberta e se fecha quando chega na tela
    this.curtain.open = mode === 'swatch' ? (closed || reduced ? 0 : 1) : 0.05;
    this.curtain.reset();
    if (reduced) this.curtain.breeze = 0;
    this.scene.add(this.curtain);

    // trilho que atravessa a tela inteira
    const metal = new THREE.MeshStandardMaterial({ color: '#5f432b', metalness: 0.6, roughness: 0.35 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 60, 16), metal);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, 1.44, 0.04);
    rod.castShadow = true;
    this.scene.add(rod);

    this.dir = mode === 'swatch' ? new THREE.Vector3(0.1, 0.03, 1) : new THREE.Vector3(0.08, 0.62, 1);
    this.pointer = new THREE.Vector2(0, 0);
    this.look = new THREE.Vector2(0, 0); // parallax suave
    this.ray = new THREE.Raycaster();
    this.view = null;

    const skip = (e) => e.target.closest?.('button, a, input, label, .fabric-list, .drape-info, .pregas-steps');
    events.addEventListener('pointermove', (e) => this.onPointer(e));
    events.addEventListener('pointerleave', () => (this.lastHit = null));
    events.addEventListener('pointerdown', (e) => {
      if (skip(e)) return;
      this.ndc(e);
      const p = this.curtain.intersect(this.ray);
      if (!p) return;
      if (e.pointerType === 'mouse') {
        this.curtain.grab(p);
        events.setPointerCapture(e.pointerId);
        document.body.classList.add('dragging-cloth');
      } else if (!reduced) this.curtain.poke(p, new THREE.Vector3(0, 0, -0.03), 0.5);
    });
    const up = () => {
      this.curtain.release();
      document.body.classList.remove('dragging-cloth');
    };
    events.addEventListener('pointerup', up);
    events.addEventListener('pointercancel', up);
    this.update = (dt) => this.frame(dt);
  }

  ndc(e) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.pointer, this.camera);
  }

  onPointer(e) {
    this.ndc(e);
    if (this.curtain.grabbed) {
      const hit = new THREE.Vector3();
      const g = this.curtain.grabbed.grabTarget;
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -this.curtain.localToWorld(g.clone()).z);
      if (this.ray.ray.intersectPlane(plane, hit)) this.curtain.drag(this.curtain.worldToLocal(hit));
      return;
    }
    if (this.reduced || e.pointerType !== 'mouse') return;
    const p = this.curtain.intersect(this.ray);
    if (p && this.lastHit) {
      const v = p.clone().sub(this.lastHit).multiplyScalar(0.35);
      v.z -= 0.004;
      this.curtain.poke(p, v, 0.4);
    }
    this.lastHit = p;
  }

  /** Fecha a cortina correndo as argolas pelo trilho (entrada da seção). */
  drawIn() {
    if (this._drawn) return;
    this._drawn = true;
    if (this.reduced) return;
    this._swap?.pause();
    this._swap = animate(this.curtain, { open: 0, duration: 2600, ease: 'inOutQuart' });
  }

  /** Troca no lugar: abre o pano até o canto, troca o tecido e fecha de novo com o novo. */
  swapFabric(fabric) {
    this._drawn = true;
    this._swap?.pause();
    const c = this.curtain;
    if (this.reduced) {
      c.setFabric(fabric);
      c.open = 0;
      return;
    }
    const from = c.open;
    this._swap = animate(c, {
      open: 0.96,
      duration: 650 + (0.96 - from) * 450,
      ease: 'inOutQuad',
      onComplete: () => {
        c.setFabric(fabric);
        this._swap = animate(c, { open: 0, duration: 1500, ease: 'inOutCubic' });
      },
    });
    return this._swap;
  }

  setPleat(p) {
    this.curtain.pleat = p;
    if (!this.reduced) this.curtain.kick(1.2);
  }

  /** Retângulo do slot dentro do canvas (o canvas cobre a seção). */
  measure() {
    const cr = this.canvas.getBoundingClientRect();
    const sr = this.slot ? this.slot.getBoundingClientRect() : cr;
    if (!sr.width || !sr.height) return this.view;
    this.view = { x: sr.left - cr.left, y: sr.top - cr.top, w: sr.width, h: sr.height };
    return this.view;
  }

  frame(dt) {
    this.curtain.update(dt);
    const v = this.measure();
    if (!v) return;
    const cam = this.camera;
    const mobile = this.width < 720;
    cam.fov = mobile ? 40 : 32;
    cam.aspect = v.w / v.h;
    // parallax e órbita suaves
    if (!this.reduced) {
      const k = Math.min(1, dt * 3);
      this.look.x += (this.pointer.x * (this.mode === 'swatch' ? 0.1 : 0.05) - this.look.x) * k;
      this.look.y += (this.pointer.y * 0.04 - this.look.y) * k;
    }
    const dir = this.dir.clone();
    if (this.mode === 'pleats') dir.x += (this.progress - 0.5) * 0.4;
    dir.x += this.look.x;
    dir.y += this.look.y;
    dir.normalize();
    // cabe a cortina inteira no slot (o resto do canvas continua a cena)
    const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const W = this.curtain.W;
    const H = this.curtain.H + 0.12;
    const m = this.mode === 'swatch' ? 1.02 : 1.08;
    // no celular (slot em pé) a cortina cobre a altura e sangra pelas laterais
    const dW = ((W / 2) * m) / (t * cam.aspect);
    const dH = ((H / 2) * m) / t;
    const dist = (cam.aspect < 0.95 ? Math.max(dH, dW * 0.62) : Math.max(dW, dH)) + (this.mode === 'pleats' ? 0.6 : 0.3);
    const center = new THREE.Vector3(0, 1.44 - H / 2 + 0.04, 0);
    cam.position.copy(center).addScaledVector(dir, dist);
    cam.lookAt(center);
    cam.setViewOffset(v.w, v.h, -v.x, -v.y, this.width, this.height);
    cam.updateProjectionMatrix();
  }
}
