import * as THREE from 'three';
import { animate } from 'animejs';
import { Stage, isMobile } from './stage.js';
import { ClothPair } from './physcloth.js';

/**
 * Vitrine de tecido: uma cortina iluminada de lado, que ondula onde o cursor passa.
 * Também serve para mostrar as pregas (modo "pleats", visto de cima em diagonal).
 */
export class Drape extends Stage {
  constructor(host, { fabric, mode = 'swatch', pleat = 'wave' } = {}) {
    super(host, { exposure: 1.05 });
    this.mode = mode;
    const mobile = isMobile();
    this.roomEnvironment(0.18);
    this.scene.background = new THREE.Color(mode === 'swatch' ? '#d9cfc0' : '#e9e2d6');

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(20, 12), new THREE.MeshStandardMaterial({ color: mode === 'swatch' ? '#d6cbbb' : '#ece5da', roughness: 1 }));
    wall.position.set(0, 1, -0.35);
    wall.receiveShadow = true;
    this.scene.add(wall);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 10), new THREE.MeshStandardMaterial({ color: '#cbbda9', roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.5;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.key = new THREE.SpotLight('#fff1dc', 70, 20, 0.7, 0.8, 1.6);
    this.key.position.set(mode === 'swatch' ? -4.2 : -2.6, 2.4, mode === 'swatch' ? 1.1 : 2.2);
    this.key.target.position.set(0.3, 0, 0);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.02;
    this.scene.add(this.key, this.key.target);
    const rim = new THREE.DirectionalLight('#ffd9b0', 1.0);
    rim.position.set(4, 1, 2);
    this.scene.add(rim);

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
    this.curtain.open = mode === 'swatch' ? 0.0 : 0.05;
    this.scene.add(this.curtain);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.8, 24), new THREE.MeshStandardMaterial({ color: '#5f432b', metalness: 0.6, roughness: 0.35 }));
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, 1.42, 0.08);
    rod.castShadow = true;
    this.scene.add(rod);

    this.camBase = mode === 'swatch' ? { pos: new THREE.Vector3(2.5, -0.95, 2.5), look: new THREE.Vector3(0.0, -0.55, 0) } : { pos: new THREE.Vector3(0.5, 1.9, 3.6), look: new THREE.Vector3(0, 0.15, 0) };
    this.pointer = new THREE.Vector2(0, 0);
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.08);

    host.addEventListener('pointermove', (e) => this.onPointer(e));
    host.addEventListener('pointerleave', () => (this.lastHit = null));
    host.addEventListener('pointerdown', (e) => {
      this.ndc(e);
      const p = this.curtain.intersect(this.ray);
      if (!p) return;
      if (e.pointerType === 'mouse') {
        this.curtain.grab(p);
        host.setPointerCapture(e.pointerId);
      } else this.curtain.poke(p, new THREE.Vector3(0, 0, -0.03), 0.5);
    });
    const up = () => this.curtain.release();
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    this.update = (dt) => this.frame(dt);
    this.lastRipple = 0;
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
    const p = this.curtain.intersect(this.ray);
    if (p && this.lastHit) {
      const v = p.clone().sub(this.lastHit).multiplyScalar(0.35);
      v.z -= 0.004;
      this.curtain.poke(p, v, 0.4);
    }
    this.lastHit = p;
  }

  /** Sobe o pano, troca o tecido e deixa cair de novo. */
  swapFabric(fabric) {
    this._swap?.pause();
    this._swap = animate(this.curtain, {
      lift: 3.6,
      duration: 650,
      ease: 'inQuart',
      onComplete: () => {
        this.curtain.setFabric(fabric);
        this.curtain.lift = 3.6;
        this.curtain.reset();
        this._swap = animate(this.curtain, { lift: 0, duration: 900, ease: 'outQuad' });
      },
    });
    return this._swap;
  }

  setPleat(p) {
    this.curtain.pleat = p;
    this.curtain.kick(1.2);
  }

  frame(dt) {
    this.curtain.update(dt);
    const { pos, look } = this.camBase;
    const px = this.mode === 'swatch' ? this.pointer.x * 0.12 : 0;
    const py = this.mode === 'swatch' ? this.pointer.y * 0.06 : 0;
    const mobile = this.width < 720;
    if (mobile && this.mode === 'swatch') this.camera.position.set(1.0 + px, -0.6, 3.9);
    else this.camera.position.set(pos.x + px, pos.y + py, pos.z + (mobile ? 1.4 : 0));
    this.camera.lookAt(look);
    this.camera.fov = mobile ? 48 : 35;
    this.camera.updateProjectionMatrix();
  }
}
