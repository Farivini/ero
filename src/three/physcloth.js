import * as THREE from 'three';
import { fabricMaterial } from './cloth.js';

/*
 * Cortina com física de tecido (Verlet / position based dynamics).
 * Cada folha é uma malha de partículas presa no trilho pelas argolas de cima.
 * Abrir a cortina é deslizar as argolas: o pano de baixo vem atrás, com peso e balanço.
 * Vento (scroll), toque, puxar com o mouse e o peso da bainha agem sobre as partículas.
 */

const GATHER = 0.17;
const PLEATS = {
  wave: { fullness: 1.9, freq: 1 },
  americana: { fullness: 2.1, freq: 1 },
  franzida: { fullness: 2.4, freq: 2.2 },
};

// peso e resposta ao vento por tecido
const BODY = {
  linen: { mass: 1, drag: 0.985, wind: 1 },
  sheer: { mass: 0.55, drag: 0.978, wind: 2.1 },
  velvet: { mass: 1.7, drag: 0.99, wind: 0.55 },
  blackout: { mass: 1.5, drag: 0.99, wind: 0.6 },
  jacquard: { mass: 1.25, drag: 0.987, wind: 0.8 },
};

class Panel {
  constructor({ side, C, R, half, H, mesh }) {
    this.side = side; // 0 esquerda, 1 direita
    this.C = C;
    this.R = R;
    this.half = half;
    this.H = H;
    this.mesh = mesh;
    const n = C * R;
    this.pos = new Float32Array(n * 3);
    this.prev = new Float32Array(n * 3);
    this.pinned = new Uint8Array(n);
    this.grab = -1;
    this.grabTarget = new THREE.Vector3();
    for (let i = 0; i < C; i++) this.pinned[i] = 1; // linha de cima (argolas)
    this.restV = H / (R - 1);
    // restrições: [a, b, rest, stiffStretch, stiffCompress]
    const cons = [];
    const id = (i, j) => j * C + i;
    for (let j = 0; j < R; j++)
      for (let i = 0; i < C; i++) {
        if (i < C - 1) cons.push([id(i, j), id(i + 1, j), 'h', 1, 0]); // o pano não empurra quando franzido: ele dobra
        if (j < R - 1) cons.push([id(i, j), id(i, j + 1), 'v', 1, 0.9]);
        if (i < C - 1 && j < R - 1) {
          cons.push([id(i, j), id(i + 1, j + 1), 'd', 0.5, 0]);
          cons.push([id(i + 1, j), id(i, j + 1), 'd', 0.5, 0]);
        }
        if (j < R - 2) cons.push([id(i, j), id(i, j + 2), 'v2', 0.6, 0.6]); // dobra vertical: o pano cai reto
        if (i < C - 2) cons.push([id(i, j), id(i + 2, j), 'h2', 0.25, 0]); // dobra horizontal macia
      }
    this.nc = cons.length;
    this.ca = new Uint32Array(this.nc);
    this.cb = new Uint32Array(this.nc);
    this.ck = new Uint8Array(this.nc);
    this.cs = new Float32Array(this.nc);
    this.cc = new Float32Array(this.nc);
    this.cr = new Float32Array(this.nc);
    const kinds = { h: 0, v: 1, d: 2, v2: 3, h2: 4 };
    cons.forEach(([a, b, k, s, c], i) => {
      this.ca[i] = a;
      this.cb[i] = b;
      this.ck[i] = kinds[k];
      this.cs[i] = s;
      this.cc[i] = c;
    });
  }

  setRest(restH) {
    const rv = this.restV;
    const rd = Math.hypot(restH, rv);
    const map = [restH, rv, rd, rv * 2, restH * 2];
    for (let i = 0; i < this.nc; i++) this.cr[i] = map[this.ck[i]];
  }
}

export class ClothPair extends THREE.Group {
  constructor({ width = 3.2, height = 2.6, folds = 9, cols = 60, rows = 38, fabric, pleat = 'wave', window: win = null, floorY = null, wallZ = -0.2, iterations = 12 }) {
    super();
    this.W = width;
    this.H = height;
    this.folds = folds;
    this.pleat = pleat;
    this.open = 0;
    this.time = 0;
    this.win = win;
    this.floorY = floorY ?? -height - 0.03;
    this.wallZ = wallZ;
    this.iterations = iterations;
    this.wind = new THREE.Vector3(0, 0, 0);
    this.breeze = 1;
    this.C = cols;
    this.R = rows;
    const half = width / 2;
    this.panels = [0, 1].map((side) => {
      const geo = new THREE.PlaneGeometry(1, 1, cols - 1, rows - 1);
      geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
      geo.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(1), 1));
      const mesh = new THREE.Mesh(geo, null);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.add(mesh);
      const p = new Panel({ side, C: cols, R: rows, half, H: height, mesh });
      return p;
    });
    this.setFabric(fabric);
    this.reset();
  }

  setFabric(fabric) {
    this.fabric = fabric;
    const old = this.panels[0].mesh.material;
    const m = fabricMaterial(fabric);
    for (const p of this.panels) {
      p.mesh.material = m;
      p.mesh.castShadow = fabric.weave !== 'sheer';
    }
    old?.dispose?.();
    this.material = m;
    if (this._glow != null) m.userData.uniforms.uGlow.value = this._glow;
    const rep = m.userData.repeat;
    [m.map, m.normalMap].forEach((t) => t && t.repeat.set(rep * 2, rep * 1.6));
    this.body = BODY[fabric.weave] || BODY.linen;
    // um sopro ao trocar de tecido, para ele assentar de novo
    this.kick(0.6);
  }

  setGlow(v) {
    this._glow = v;
    this.material.userData.uniforms.uGlow.value = v;
  }

  /** Posição das argolas no trilho para a abertura e a prega atuais. */
  header(panel, i, out) {
    const spec = PLEATS[this.pleat] || PLEATS.wave;
    const half = this.W / 2;
    const C = this.C;
    const u = i / (C - 1);
    // a borda da frente lidera
    const o = this.open;
    const lag = (1 - u) * 0.18;
    const ou = Math.min(1, Math.max(0, (o - lag * (1 - o)) / (1 - lag * (1 - o) || 1)));
    const width = half * (1 - ou * (1 - GATHER));
    const x = u * width;
    const restH = (half * spec.fullness) / (C - 1);
    const spacing = width / (C - 1);
    const waves = this.folds * spec.freq;
    const lambda = width / waves;
    let A = (lambda / Math.PI) * Math.sqrt(Math.max(0, restH / Math.max(spacing, 1e-4) - 1)) * 0.95;
    A = Math.min(A, 0.15);
    const phase = (u * waves) * Math.PI * 2;
    let z;
    if (this.pleat === 'americana') {
      const s = Math.sin(phase);
      z = A * (Math.pow(Math.abs(s), 0.45) * 2 - 1) * 0.65;
    } else if (this.pleat === 'franzida') {
      z = A * (Math.sin(phase) * 0.75 + Math.sin(phase * 2.3 + 1) * 0.25);
    } else z = A * Math.sin(phase);
    const X = panel.side === 0 ? -half + x : half - x;
    out[0] = X;
    out[1] = this.lift || 0;
    out[2] = z;
    return restH;
  }

  reset() {
    const h = [0, 0, 0];
    for (const p of this.panels) {
      let restH = 0;
      for (let j = 0; j < this.R; j++)
        for (let i = 0; i < this.C; i++) {
          restH = this.header(p, i, h);
          const k = (j * this.C + i) * 3;
          p.pos[k] = p.prev[k] = h[0];
          p.pos[k + 1] = p.prev[k + 1] = h[1] - j * p.restV;
          p.pos[k + 2] = p.prev[k + 2] = h[2] * (1 + (j / this.R) * 0.15);
        }
      p.setRest(restH);
    }
    this.writeMesh();
  }

  /** Empurrão geral (vento repentino). */
  kick(s = 1) {
    for (const p of this.panels)
      for (let k = 0; k < p.pos.length; k += 3) {
        const j = Math.floor(k / 3 / this.C) / this.R;
        p.prev[k + 2] -= (Math.random() * 0.5 + 0.5) * 0.012 * s * j;
      }
  }

  /** Toque/rastro do cursor: dá velocidade às partículas perto do ponto (coordenadas locais). */
  poke(point, vel, radius = 0.35) {
    const r2 = radius * radius;
    for (const p of this.panels)
      for (let k = 0, n = 0; k < p.pos.length; k += 3, n++) {
        if (p.pinned[n]) continue;
        const dx = p.pos[k] - point.x, dy = p.pos[k + 1] - point.y, dz = p.pos[k + 2] - point.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;
        const f = 1 - Math.sqrt(d2) / radius;
        p.prev[k] -= vel.x * f;
        p.prev[k + 1] -= vel.y * f;
        p.prev[k + 2] -= vel.z * f;
      }
  }

  /** Agarra a partícula mais próxima do ponto (local). Retorna o painel ou null. */
  grab(point) {
    let best = null, bd = 0.25 * 0.25;
    for (const p of this.panels)
      for (let k = 0, n = 0; k < p.pos.length; k += 3, n++) {
        if (p.pinned[n]) continue;
        const d = (p.pos[k] - point.x) ** 2 + (p.pos[k + 1] - point.y) ** 2 + (p.pos[k + 2] - point.z) ** 2;
        if (d < bd) {
          bd = d;
          best = [p, n];
        }
      }
    if (!best) return null;
    const [p, n] = best;
    p.grab = n;
    p.grabTarget.set(p.pos[n * 3], p.pos[n * 3 + 1], p.pos[n * 3 + 2]);
    this.grabbed = p;
    return { panel: p, col: n % this.C, row: Math.floor(n / this.C) };
  }

  drag(point) {
    if (this.grabbed) this.grabbed.grabTarget.copy(point);
  }

  release() {
    if (this.grabbed) this.grabbed.grab = -1;
    this.grabbed = null;
  }

  step(dt) {
    const g = -9.8 * this.body.mass;
    const drag = this.body.drag;
    const windK = this.body.wind;
    const t = this.time;
    const C = this.C, R = this.R;
    const h = [0, 0, 0];
    const dt2 = dt * dt;
    for (const p of this.panels) {
      const P = p.pos, Q = p.prev;
      // argolas
      for (let i = 0; i < C; i++) {
        this.header(p, i, h);
        const k = i * 3;
        // argolas deslizam pelo trilho com velocidade de mão (no máx. ~1,8 m/s)
        const mx = 0.03;
        P[k] += Math.max(-mx, Math.min(mx, (h[0] - P[k]) * 0.3));
        P[k + 1] += Math.max(-0.06, Math.min(0.06, (h[1] - P[k + 1]) * 0.3));
        P[k + 2] += (h[2] - P[k + 2]) * 0.3;
        Q[k] = P[k]; Q[k + 1] = P[k + 1]; Q[k + 2] = P[k + 2];
      }
      // integração
      for (let n = C; n < C * R; n++) {
        const k = n * 3;
        const j = Math.floor(n / C) / (R - 1);
        const i = (n % C) / (C - 1);
        let vx = (P[k] - Q[k]) * drag;
        let vy = (P[k + 1] - Q[k + 1]) * drag;
        let vz = (P[k + 2] - Q[k + 2]) * drag;
        // resistência do ar: o pano não sai voando
        const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (sp > 0.045) {
          const f = 0.045 / sp;
          vx *= f; vy *= f; vz *= f;
        }
        Q[k] = P[k]; Q[k + 1] = P[k + 1]; Q[k + 2] = P[k + 2];
        // vento: brisa contínua + rajadas do scroll, mais forte embaixo
        const gust = Math.sin(t * 1.3 + i * 5 + p.side * 2.1) * 0.5 + Math.sin(t * 0.47 + i * 2.3 + j * 3) * 0.5;
        const wz = (this.wind.z + gust * 0.35 * this.breeze) * windK * j;
        const wx = this.wind.x * windK * j;
        const hem = n >= C * (R - 1) ? 2.2 : 1; // bainha com peso
        P[k] += vx + wx * dt2;
        P[k + 1] += vy + g * hem * dt2;
        P[k + 2] += vz + wz * dt2;
      }
      // atrito leve no chão (uma vez por passo)
      for (let k = C * 3; k < P.length; k += 3)
        if (P[k + 1] <= this.floorY + 1e-3) {
          Q[k] = P[k] - (P[k] - Q[k]) * 0.9;
          Q[k + 2] = P[k + 2] - (P[k + 2] - Q[k + 2]) * 0.9;
        }
      // restrições
      const { ca, cb, cr, cs, cc, nc, pinned } = p;
      for (let it = 0; it < this.iterations; it++) {
        for (let c = 0; c < nc; c++) {
          const a = ca[c] * 3, b = cb[c] * 3;
          const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          const diff = (d - cr[c]) / d;
          const s = diff > 0 ? cs[c] : cc[c];
          if (s === 0) continue;
          const pa = pinned[ca[c]], pb = pinned[cb[c]];
          if (pa && pb) continue;
          const f = diff * s * (pa || pb ? 1 : 0.5);
          if (!pa) {
            P[a] += dx * f; P[a + 1] += dy * f; P[a + 2] += dz * f;
          }
          if (!pb) {
            P[b] -= dx * f; P[b + 1] -= dy * f; P[b + 2] -= dz * f;
          }
        }
        // agarrado pelo mouse
        if (p.grab >= 0) {
          const k = p.grab * 3;
          P[k] += (p.grabTarget.x - P[k]) * 0.5;
          P[k + 1] += (p.grabTarget.y - P[k + 1]) * 0.5;
          P[k + 2] += (p.grabTarget.z - P[k + 2]) * 0.5;
        }
        // chão e parede
        for (let k = C * 3; k < P.length; k += 3) {
          if (P[k + 1] < this.floorY) P[k + 1] = this.floorY;
          if (P[k + 2] < this.wallZ) P[k + 2] = this.wallZ;
        }
      }
    }
  }

  update(dt) {
    const step = 1 / 60;
    this.acc = (this.acc || 0) + Math.min(dt, 0.05);
    let n = 0;
    while (this.acc >= step && n < 3) {
      this.time += step;
      this.step(step);
      this.acc -= step;
      n++;
    }
    // o vento do scroll se acalma sozinho
    this.wind.multiplyScalar(Math.pow(0.04, dt));
    this.writeMesh();
  }

  writeMesh() {
    for (const p of this.panels) {
      const geo = p.mesh.geometry;
      const arr = geo.attributes.position.array;
      arr.set(p.pos);
      if (this.win) {
        const w = this.win, glow = geo.attributes.aGlow.array;
        for (let n = 0; n < glow.length; n++) {
          const X = p.pos[n * 3], Y = p.pos[n * 3 + 1];
          const gx = smooth(w.x0 - 0.15, w.x0 + 0.1, X) * (1 - smooth(w.x1 - 0.1, w.x1 + 0.15, X));
          const gy = smooth(w.y0 - 0.1, w.y0 + 0.15, Y) * (1 - smooth(w.y1 - 0.15, w.y1 + 0.1, Y));
          glow[n] = gx * gy;
        }
        geo.attributes.aGlow.needsUpdate = true;
      }
      // oclusão das dobras: profundidade em relação à média da linha
      const ao = geo.attributes.aAO.array;
      const C = this.C;
      for (let j = 0; j < this.R; j++) {
        let mean = 0;
        for (let i = 0; i < C; i++) mean += p.pos[(j * C + i) * 3 + 2];
        mean /= C;
        for (let i = 0; i < C; i++) {
          const zf = p.pos[(j * C + i) * 3 + 2] - mean;
          ao[j * C + i] = 0.62 + 0.38 * smooth(-0.075, 0.035, zf);
        }
      }
      geo.attributes.aAO.needsUpdate = true;
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      const nr = geo.attributes.normal.array;
      for (let k = 0; k < nr.length; k += 3) {
        const l = nr[k] * nr[k] + nr[k + 1] * nr[k + 1] + nr[k + 2] * nr[k + 2];
        if (!(l > 1e-8)) { nr[k] = 0; nr[k + 1] = 0; nr[k + 2] = 1; }
      }
    }
  }

  /** Raio contra as malhas: devolve o ponto (local) ou null. */
  intersect(raycaster) {
    const hits = raycaster.intersectObjects(this.panels.map((p) => p.mesh), false);
    if (!hits.length) return null;
    return this.worldToLocal(hits[0].point.clone());
  }
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
