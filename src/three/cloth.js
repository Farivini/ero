import * as THREE from 'three';
import { weaveNormal, fabricAlbedo } from './textures.js';

const normalCache = new Map();
const albedoCache = new Map();
const getNormal = (kind) => {
  if (!normalCache.has(kind)) normalCache.set(kind, weaveNormal(kind));
  return normalCache.get(kind);
};
const getAlbedo = (f) => {
  if (!albedoCache.has(f.id)) albedoCache.set(f.id, fabricAlbedo(f));
  return albedoCache.get(f.id);
};

/** Material de tecido: PBR com sheen (brilho de fibra) e luz atravessando o pano. */
export function fabricMaterial(fabric, { glow = true } = {}) {
  const sheer = fabric.weave === 'sheer';
  const velvet = fabric.weave === 'velvet';
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(fabric.base),
    map: getAlbedo(fabric),
    normalMap: getNormal(fabric.weave),
    normalScale: new THREE.Vector2(velvet ? 0.25 : 0.55, velvet ? 0.25 : 0.55),
    roughness: velvet ? 0.62 : sheer ? 0.7 : 0.9,
    metalness: 0,
    sheen: velvet || fabric.weave === 'blackout' ? 1.0 : 0.55,
    sheenRoughness: velvet ? 0.6 : fabric.weave === 'blackout' ? 0.82 : 0.55,
    sheenColor: new THREE.Color(fabric.base).lerp(new THREE.Color('#fff4e6'), velvet ? 0.45 : 0.3),
    side: THREE.DoubleSide,
    transparent: sheer,
    opacity: sheer ? 0.5 : 1,
    depthWrite: !sheer,
  });
  const rep = velvet ? 3 : sheer ? 7 : 5;
  m.userData.repeat = rep;
  // luz que atravessa o tecido (translucidez barata)
  m.userData.uniforms = {
    uGlow: { value: 0 },
    uGlowColor: { value: new THREE.Color(fabric.base).lerp(new THREE.Color('#ffd9a0'), 0.35) },
    uThin: { value: { sheer: 1.05, linen: 0.6, jacquard: 0.35, velvet: 0.08, blackout: 0.0 }[fabric.weave] ?? 0.4 },
    uLightDir: { value: new THREE.Vector3(0.25, -0.45, 1).normalize() },
  };
  if (glow) {
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, m.userData.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aGlow;\nattribute float aAO;\nvarying float vGlow;\nvarying float vAO;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvAO = aAO;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow; uniform vec3 uGlowColor; uniform float uThin; uniform vec3 uLightDir; varying float vGlow; varying float vAO;')
        .replace(
          '#include <lights_fragment_end>',
          [
            '#include <lights_fragment_end>',
            // oclusão nas dobras: só na luz indireta
            'reflectedLight.indirectDiffuse *= vAO; reflectedLight.indirectSpecular *= vAO;',
            // luz atravessando o pano por trás (translucidez)
            'vec3 Lv = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);',
            'float back = pow(max(0.0, dot(normal, Lv)), 1.15);',
            'totalEmissiveRadiance += uGlowColor * vec3(1.7, 1.2, 0.85) * uGlow * vGlow * uThin * (0.25 + 0.75 * back) * (0.55 + 0.45 * vAO);',
          ].join('\n'),
        );
    };
    m.customProgramCacheKey = () => 'fabric-glow';
  }
  return m;
}

const PLEAT_SPEC = {
  wave: { per: 1, fullness: 1.9 },
  americana: { per: 1, fullness: 2.1 },
  franzida: { per: 2.3, fullness: 2.3 },
};

/**
 * Par de cortinas (duas folhas) com pregas calculadas por vértice.
 * width = largura do trilho; height = altura; folds = ondas por folha.
 */
export class CurtainPair extends THREE.Group {
  constructor({ width = 3.2, height = 2.6, folds = 9, segX = 150, segY = 44, fabric, pleat = 'wave', window: win = null }) {
    super();
    this.W = width;
    this.H = height;
    this.folds = folds;
    this.pleat = pleat;
    this.open = 0;
    this.time = 0;
    this.sway = 1;
    this.ripple = null; // {x,y,t}
    this.win = win; // {x0,x1,y0,y1} em coordenadas locais, para o brilho
    this.panels = [0, 1].map((side) => {
      const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
      geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
      const mesh = new THREE.Mesh(geo, null);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.side = side;
      mesh.userData.base = geo.attributes.position.array.slice();
      this.add(mesh);
      return mesh;
    });
    this.setFabric(fabric);
    this.update(0);
  }

  setFabric(fabric) {
    this.fabric = fabric;
    const old = this.panels[0].material;
    const m = fabricMaterial(fabric);
    for (const p of this.panels) {
      p.material = m;
      p.castShadow = fabric.weave !== 'sheer';
    }
    old?.dispose?.();
    this.material = m;
    if (this._glow != null) m.userData.uniforms.uGlow.value = this._glow;
    const rep = m.userData.repeat;
    [m.map, m.normalMap].forEach((t) => t && t.repeat.set(rep * 2, rep * 1.6));
  }

  setGlow(v) {
    this._glow = v;
    this.material.userData.uniforms.uGlow.value = v;
  }

  update(dt) {
    this.time += dt;
    const spec = PLEAT_SPEC[this.pleat] || PLEAT_SPEC.wave;
    const half = this.W / 2;
    const gather = 0.17;
    const t = this.time;
    for (const mesh of this.panels) {
      const side = mesh.userData.side; // 0 = esquerda, 1 = direita
      const pos = mesh.geometry.attributes.position;
      const glow = mesh.geometry.attributes.aGlow;
      const base = mesh.userData.base;
      const arr = pos.array;
      const n = pos.count;
      const o = this.open;
      // a borda da frente lidera; as pregas de trás seguem
      for (let i = 0; i < n; i++) {
        const u = base[i * 3] + 0.5; // 0..1 ao longo do pano (0 = parede, 1 = borda da frente)
        const v = base[i * 3 + 1] + 0.5; // 0 embaixo, 1 em cima
        const lag = (1 - u) * 0.22;
        const ou = Math.min(1, Math.max(0, (o - lag * (1 - o)) / (1 - lag * (1 - o) || 1)));
        const squeeze = 1 - ou * (1 - gather);
        const panelW = half * (1 - o * (1 - gather));
        const x = u * half * squeeze;
        const localW = Math.max(panelW, 0.05);
        const fabricLen = half * spec.fullness;
        const waves = this.folds * spec.per;
        const lambda = localW / waves;
        // amplitude que mantém o comprimento do tecido
        const ratio = Math.max(1.0001, fabricLen / localW);
        let A = (lambda / Math.PI) * Math.sqrt(ratio - 1) * 0.95;
        A = Math.min(A, 0.16);
        const down = 1 - v;
        const phase = (x / lambda) * Math.PI * 2 + Math.sin(u * 9.0 + side) * 0.35 * down;
        let z;
        if (this.pleat === 'americana') {
          const k = smooth(0.82, 0.97, v);
          const s = Math.sin(phase);
          z = A * ((1 - k) * s + k * (Math.pow(Math.abs(s), 0.5) * 2 - 1) * 0.6) * (1 + 0.25 * down);
        } else if (this.pleat === 'franzida') {
          z = A * (Math.sin(phase) * 0.8 + Math.sin(phase * 2.7 + u * 13) * 0.25) * (0.7 + 0.5 * down);
        } else {
          z = A * Math.sin(phase) * (0.9 + 0.22 * down);
        }
        // balanço suave (ar), mais forte embaixo e na borda da frente
        const free = 1 - o * 0.7;
        z += Math.sin(t * 0.9 + u * 6 + side * 2) * 0.012 * down * down * free * this.sway;
        let xOff = Math.sin(t * 0.7 + u * 3 + side) * 0.006 * down * down * u * free * this.sway;
        // bainha: as cristas descem um tiquinho
        const hem = down > 0.985 ? z * 0.08 : 0;
        const X = side === 0 ? -half + x + xOff : half - x - xOff;
        const Y = v * this.H - this.H + hem;
        // ondulação ao toque
        if (this.ripple) {
          const d = Math.hypot(X - this.ripple.x, Y - this.ripple.y);
          const age = t - this.ripple.t;
          const env = Math.exp(-age * 1.4) * Math.exp(-d * 1.6);
          z += Math.sin(d * 12 - age * 8) * 0.06 * env;
        }
        arr[i * 3] = X;
        arr[i * 3 + 1] = Y;
        arr[i * 3 + 2] = z + 0.08;
        // brilho: só onde o pano está na frente da janela
        if (this.win) {
          const w = this.win;
          const gx = smooth(w.x0 - 0.15, w.x0 + 0.1, X) * (1 - smooth(w.x1 - 0.1, w.x1 + 0.15, X));
          const gy = smooth(w.y0 - 0.1, w.y0 + 0.15, arr[i * 3 + 1]) * (1 - smooth(w.y1 - 0.15, w.y1 + 0.1, arr[i * 3 + 1]));
          glow.array[i] = gx * gy * (0.75 + 0.25 * Math.cos(phase));
        } else glow.array[i] = 0;
      }
      pos.needsUpdate = true;
      glow.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      // pregas muito juntas geram triângulos sem área: protege contra normais inválidas
      const nr = mesh.geometry.attributes.normal.array;
      for (let k = 0; k < nr.length; k += 3) {
        const l = nr[k] * nr[k] + nr[k + 1] * nr[k + 1] + nr[k + 2] * nr[k + 2];
        if (!(l > 1e-8)) { nr[k] = 0; nr[k + 1] = 0; nr[k + 2] = 1; }
      }
      mesh.geometry.computeBoundingSphere();
    }
  }
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
