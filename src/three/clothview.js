import * as THREE from 'three';
import { Stage } from './stage.js';
import { ClothPair } from './physcloth.js';

/** Cortina sozinha, fundo transparente, para aplicar em perspectiva sobre a foto da janela. */
export class ClothView extends Stage {
  constructor(host, { fabric, size = [600, 600] }) {
    super(host, { alpha: true, shadows: false, exposure: 0.92, fixedSize: size });
    this.roomEnvironment(0.35);
    const W = 3.2, H = 2.8;
    this.camera = new THREE.OrthographicCamera(-W / 2, W / 2, 0.06, -H, 0.1, 10);
    this.camera.position.set(0, 0, 4);
    this.camera.lookAt(0, 0, 0);
    const key = new THREE.DirectionalLight('#fff4e4', 2.2);
    key.position.set(-1.5, 1.2, 3);
    this.scene.add(key, new THREE.HemisphereLight('#fff8ee', '#a08a70', 0.45));
    this.curtain = new ClothPair({ width: W - 0.08, height: H - 0.06, folds: 8, cols: 48, rows: 32, iterations: 10, wallZ: -0.25, fabric, window: { x0: -1.2, x1: 1.2, y0: -2.6, y1: -0.1 } });
    this.curtain.position.set(0, -0.02, 0);
    this.curtain.setGlow(0.5);
    this.scene.add(this.curtain);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, W, 20), new THREE.MeshStandardMaterial({ color: '#6b4a2f', metalness: 0.6, roughness: 0.35 }));
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, 0.0, 0.1);
    this.scene.add(rod);
    this.update = (dt) => this.curtain.update(dt);
  }
}
