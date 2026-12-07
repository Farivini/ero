import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Stage, isMobile } from './stage.js';
import { fabricMaterial } from './cloth.js';
import { ClothPair } from './physcloth.js';
import { woodTextures, plasterNormal, rugTexture } from './textures.js';
import { byId } from '../fabrics.js';

const WIN = { x0: -1.5, x1: 1.5, y0: 0.12, y1: 2.72, z: -3 };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

/**
 * A sala em 3D. Um só renderizador fixo atrás da página: de manhã na abertura
 * (cena da luz) e ao entardecer no convite.
 */
export class Room extends Stage {
  constructor(host) {
    super(host, { exposure: 0.95 });
    this.state = { open: 0, intro: 0, push: 0, mood: 0, lamp: 1, fade: 1, drift: 0 };
    const mobile = isMobile();
    this.renderer.shadowMap.autoUpdate = true;
    this.roomEnvironment(0.25);

    // céu lá fora (HDRIs CC0 do Poly Haven, via @pmndrs/assets)
    this.skies = {};
    const exr = new EXRLoader();
    const loadSky = async (name, mod) => {
      const url = (await mod).default;
      const tex = await exr.loadAsync(url);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      this.skies[name] = tex;
      if (name === 'day' && !this.scene.background) this.scene.background = tex;
    };
    const skies = Promise.all([loadSky('day', import('@pmndrs/assets/hdri/park.exr')), loadSky('dusk', import('@pmndrs/assets/hdri/sunset.exr'))]);
    // pronto = céus carregados e shaders compilados (sem tranco na abertura)
    this.ready = skies.then(() => (this.renderer.compileAsync ? this.renderer.compileAsync(this.scene, this.camera) : null)).catch(() => null);
    this.scene.background = new THREE.Color('#dfe6ea');
    this.scene.backgroundIntensity = 1.4;
    this.scene.backgroundRotation.set(0, Math.PI * 0.85, 0);

    this.buildArchitecture();
    this.buildFurniture();
    this.buildLights(mobile);
    this.buildShaft();

    this.curtain = new ClothPair({
      width: 4.3,
      height: 2.86,
      folds: 9,
      cols: mobile ? 40 : 60,
      rows: mobile ? 28 : 40,
      iterations: mobile ? 8 : 12,
      floorY: -2.895,
      wallZ: -0.19,
      fabric: byId('linho-cru'),
      window: { x0: WIN.x0, x1: WIN.x1, y0: WIN.y0 - 2.9, y1: WIN.y1 - 2.9 },
    });
    this.curtain.position.set(0, 2.9, WIN.z + 0.22);
    this.scene.add(this.curtain);

    // trilho
    const rodMat = new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 0.35, metalness: 0.6 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 4.7, 24), rodMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, 2.92, WIN.z + 0.24);
    rod.castShadow = true;
    this.scene.add(rod);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(new THREE.SphereGeometry(0.038, 24, 16), rodMat);
      fin.position.set(s * 2.37, 2.92, WIN.z + 0.24);
      this.scene.add(fin);
    }

    // pós-processamento: bloom suave na luz da janela
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // protege o bloom de pixels inválidos ou estourados
    this.composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0,0.0,0.0,1.0); gl_FragColor = vec4(min(c.rgb, vec3(16.0)), c.a); }',
    }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.1, 0.3, 0.98);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.onResize = (w, h) => {
      this.composer.setSize(w, h);
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
    };
    this.resize();

    this.camera.fov = 38;
    this.lookAt = new THREE.Vector3();
    this.update = (dt) => this.frame(dt);
    this.ray = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
  }

  /** Raio da tela até o pano; devolve o ponto em coordenadas da cortina. */
  castRay(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    this._ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this._ndc, this.camera);
    return this.curtain.intersect(this.ray);
  }

  /** Para arrastar: ponto no plano vertical que passa pela partícula agarrada. */
  dragPoint(cx, cy) {
    const g = this.curtain.grabbed;
    if (!g) return null;
    const r = this.canvas.getBoundingClientRect();
    this._ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this._ndc, this.camera);
    const wz = this.curtain.localToWorld(g.grabTarget.clone()).z;
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -wz), hit)) return null;
    const local = this.curtain.worldToLocal(hit);
    local.y = Math.min(-0.05, Math.max(-2.85, local.y));
    return local;
  }

  buildArchitecture() {
    const s = this.scene;
    const plaster = plasterNormal();
    plaster.repeat.set(6, 3);
    const wallMat = new THREE.MeshStandardMaterial({ color: '#e9e2d6', roughness: 0.92, normalMap: plaster, normalScale: new THREE.Vector2(0.15, 0.15) });
    const add = (geo, mat, x, y, z, { cast = false, receive = true } = {}) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = cast;
      m.receiveShadow = receive;
      s.add(m);
      return m;
    };
    const T = 0.3;
    const zc = WIN.z - T / 2;
    // parede do fundo com o vão da janela
    add(new THREE.BoxGeometry(4 + WIN.x0 + 1, 3.1, T), wallMat, (-5 + WIN.x0) / 2, 1.55, zc, { cast: true });
    add(new THREE.BoxGeometry(5 - WIN.x1, 3.1, T), wallMat, (5 + WIN.x1) / 2, 1.55, zc, { cast: true });
    add(new THREE.BoxGeometry(WIN.x1 - WIN.x0, 3.1 - WIN.y1, T), wallMat, 0, (3.1 + WIN.y1) / 2, zc, { cast: true });
    add(new THREE.BoxGeometry(WIN.x1 - WIN.x0, WIN.y0, T), wallMat, 0, WIN.y0 / 2, zc, { cast: true });
    // paredes laterais e teto
    add(new THREE.BoxGeometry(0.2, 3.1, 12), wallMat, -5.1, 1.55, 3);
    add(new THREE.BoxGeometry(0.2, 3.1, 12), wallMat, 5.1, 1.55, 3);
    add(new THREE.BoxGeometry(10.4, 0.2, 12), new THREE.MeshStandardMaterial({ color: '#f1ece4', roughness: 1 }), 0, 3.2, 3);
    // piso de madeira com verniz acetinado
    const wood = woodTextures(isMobile() ? 1024 : 2048);
    wood.map.repeat.set(2.2, 2.2);
    wood.rough.repeat.set(2.2, 2.2);
    const floorMat = new THREE.MeshPhysicalMaterial({ map: wood.map, roughnessMap: wood.rough, roughness: 1, clearcoat: 0.35, clearcoatRoughness: 0.32 });
    const floor = add(new THREE.PlaneGeometry(10.4, 12), floorMat, 0, 0, 3);
    floor.rotation.x = -Math.PI / 2;
    // rodapé
    const baseMat = new THREE.MeshStandardMaterial({ color: '#f4efe7', roughness: 0.6 });
    add(new THREE.BoxGeometry(10, 0.12, 0.02), baseMat, 0, 0.06, WIN.z + 0.01);
    // caixilhos da janela
    const frameMat = new THREE.MeshStandardMaterial({ color: '#f2eee8', roughness: 0.4 });
    const fz = WIN.z - 0.16;
    const fw = 0.06, fd = 0.1;
    const W = WIN.x1 - WIN.x0, H = WIN.y1 - WIN.y0;
    add(new THREE.BoxGeometry(W, fw, fd), frameMat, 0, WIN.y1 - fw / 2, fz, { cast: true });
    add(new THREE.BoxGeometry(W, fw, fd), frameMat, 0, WIN.y0 + fw / 2, fz, { cast: true });
    add(new THREE.BoxGeometry(fw, H, fd), frameMat, WIN.x0 + fw / 2, (WIN.y0 + WIN.y1) / 2, fz, { cast: true });
    add(new THREE.BoxGeometry(fw, H, fd), frameMat, WIN.x1 - fw / 2, (WIN.y0 + WIN.y1) / 2, fz, { cast: true });
    add(new THREE.BoxGeometry(0.05, H, fd), frameMat, 0, (WIN.y0 + WIN.y1) / 2, fz, { cast: true });
    add(new THREE.BoxGeometry(W, 0.045, fd), frameMat, 0, 2.02, fz, { cast: true });
    // vidro com reflexo leve
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.06, envMapIntensity: 1.5 }),
    );
    glass.position.set(0, (WIN.y0 + WIN.y1) / 2, fz - 0.01);
    s.add(glass);
  }

  buildFurniture() {
    const s = this.scene;
    const linen = fabricMaterial(byId('linho-cru'), { glow: false });
    linen.color.set('#e4dccd');
    linen.map.repeat.set(3, 3);
    linen.normalMap.repeat.set(3, 3);
    const sofa = new THREE.Group();
    const part = (w, h, d, x, y, z, r = 0.06, mat = linen) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      sofa.add(m);
    };
    part(2.3, 0.3, 0.98, 0, 0.27, 0, 0.05);
    part(1.12, 0.17, 0.82, -0.57, 0.5, 0.06, 0.07);
    part(1.12, 0.17, 0.82, 0.57, 0.5, 0.06, 0.07);
    part(2.3, 0.52, 0.24, 0, 0.62, -0.38, 0.09);
    part(0.24, 0.42, 0.98, -1.15, 0.5, 0, 0.09);
    part(0.24, 0.42, 0.98, 1.15, 0.5, 0, 0.09);
    const accent = fabricMaterial(byId('veludo-terracota'), { glow: false });
    const pillow = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.42, 0.14, 4, 0.07), accent);
    pillow.position.set(-0.72, 0.78, -0.2);
    pillow.rotation.set(-0.2, 0.15, 0.12);
    pillow.castShadow = true;
    sofa.add(pillow);
    const legMat = new THREE.MeshStandardMaterial({ color: '#3a2a1c', roughness: 0.5 });
    for (const [x, z] of [[-1.05, -0.4], [1.05, -0.4], [-1.05, 0.4], [1.05, 0.4]]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.12, 12), legMat);
      l.position.set(x, 0.06, z);
      sofa.add(l);
    }
    sofa.position.set(-2.9, 0, 1.5);
    sofa.rotation.y = 0.55;
    s.add(sofa);

    // tapete
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1 }));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(-0.6, 0.004, 1.2);
    rug.rotation.z = 0.08;
    rug.receiveShadow = true;
    s.add(rug);

    // mesa lateral com vaso
    const oak = new THREE.MeshStandardMaterial({ color: '#8d6646', roughness: 0.45 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 48), oak);
    top.position.set(-0.75, 0.52, 0.0);
    top.castShadow = top.receiveShadow = true;
    s.add(top);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.5, 16), oak);
    stem.position.set(-0.75, 0.25, 0.0);
    stem.castShadow = true;
    s.add(stem);
    const vaseProfile = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      vaseProfile.push(new THREE.Vector2(0.02 + Math.sin(t * Math.PI) * 0.09 + (1 - t) * 0.03, t * 0.34));
    }
    const ceramic = new THREE.MeshPhysicalMaterial({ color: '#c9b9a3', roughness: 0.35, clearcoat: 0.5 });
    const vase = new THREE.Mesh(new THREE.LatheGeometry(vaseProfile, 48), ceramic);
    vase.position.set(-0.72, 0.54, 0.02);
    vase.castShadow = true;
    s.add(vase);
    const twig = new THREE.MeshStandardMaterial({ color: '#4d3a28', roughness: 0.8 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * 0.08, 0.35, Math.sin(a) * 0.08), new THREE.Vector3(Math.cos(a) * 0.22, 0.75 + i * 0.04, Math.sin(a) * 0.2)];
      const br = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.006, 6), twig);
      br.position.set(-0.72, 0.86, 0.02);
      br.castShadow = true;
      s.add(br);
    }

    // luminária de piso (acesa com a cortina fechada)
    const metal = new THREE.MeshStandardMaterial({ color: '#2d2620', roughness: 0.35, metalness: 0.7 });
    const lamp = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.025, 32), metal);
    base.position.y = 0.012;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.45, 12), metal);
    pole.position.y = 0.74;
    this.shadeMat = new THREE.MeshPhysicalMaterial({ color: '#efe3cf', roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color('#ffb46a'), emissiveIntensity: 1.2, sheen: 0.5 });
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.26, 0.34, 48, 1, true), this.shadeMat);
    shade.position.y = 1.55;
    [base, pole, shade].forEach((m) => {
      m.castShadow = true;
      lamp.add(m);
    });
    lamp.position.set(2.75, 0, 0.35);
    s.add(lamp);
    this.lampLight = new THREE.PointLight('#ffad62', 3, 7, 2);
    this.lampLight.position.set(2.75, 1.5, 0.35);
    this.lampLight.castShadow = !isMobile();
    this.lampLight.shadow.mapSize.set(512, 512);
    this.lampLight.shadow.bias = -0.002;
    s.add(this.lampLight);

    // vaso grande de chão perto da janela
    const tall = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      tall.push(new THREE.Vector2(0.12 + Math.sin(t * Math.PI * 0.9) * 0.14, t * 0.62));
    }
    const pot = new THREE.Mesh(new THREE.LatheGeometry(tall, 48), new THREE.MeshStandardMaterial({ color: '#8c6b52', roughness: 0.75 }));
    pot.position.set(2.45, 0, -2.25);
    pot.castShadow = pot.receiveShadow = true;
    s.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#4f6140', roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const len = 0.5 + Math.random() * 0.55;
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.16, len, 1, 6), leafMat);
      const p = leaf.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) + len / 2;
        p.setX(k, p.getX(k) * Math.sin((y / len) * Math.PI) * 1.1);
        p.setZ(k, Math.pow(y / len, 2) * 0.25);
      }
      leaf.geometry.computeVertexNormals();
      leaf.geometry.translate(0, len / 2, 0);
      leaf.position.set(2.45, 0.6, -2.25);
      leaf.rotation.set(0.35 + Math.random() * 0.4, a, 0);
      leaf.castShadow = true;
      s.add(leaf);
    }
  }

  buildLights(mobile) {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight('#f3ecdf', '#8a6a4f', 0.25);
    s.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffd7a8', 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -5; sc.right = 5; sc.top = 5; sc.bottom = -5; sc.near = 1; sc.far = 30;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.012;
    this.sun.shadow.radius = 3;
    s.add(this.sun);
    s.add(this.sun.target);
    // luz que entra rebatida da janela (preenchimento)
    this.windowFill = new THREE.SpotLight('#ffe7cc', 0, 14, 0.9, 1, 2);
    this.windowFill.position.set(0, 1.6, WIN.z - 0.4);
    this.windowFill.target.position.set(0, 0.6, 3);
    s.add(this.windowFill, this.windowFill.target);
  }

  buildShaft() {
    // feixe de luz volumétrico falso + poeira
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    geo.setAttribute('aT', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 1, 1, 1]), 1));
    geo.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
    this.shaftMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uI: { value: 0 }, uColor: { value: new THREE.Color('#ffd9a8') } },
      vertexShader: 'attribute float aT; varying float vT; void main(){ vT = aT; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float uI; uniform vec3 uColor; varying float vT; void main(){ float a = uI * smoothstep(0.0,0.2,vT) * pow(1.0 - vT, 2.0) * 0.035; gl_FragColor = vec4(uColor * a, a); }',
    });
    this.shaft = new THREE.Mesh(geo, this.shaftMat);
    this.shaft.frustumCulled = false;
    this.scene.add(this.shaft);

    const N = 420;
    const pg = new THREE.BufferGeometry();
    const p = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      p[i * 3] = (Math.random() - 0.5) * 3.4;
      p[i * 3 + 1] = Math.random() * 2.6;
      p[i * 3 + 2] = -2.8 + Math.random() * 4.2;
      seed[i] = Math.random();
    }
    pg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    pg.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uI: { value: 0 }, uX0: { value: 0 }, uX1: { value: 0 }, uPx: { value: this.renderer.getPixelRatio() } },
      vertexShader: `attribute float seed; uniform float uT; uniform float uPx; varying float vA; uniform float uX0; uniform float uX1;
        void main(){ vec3 q = position; q.x += sin(uT*0.2 + seed*30.0)*0.15; q.y += sin(uT*0.13 + seed*12.0)*0.2; q.z += cos(uT*0.17+seed*9.0)*0.15;
        // dentro do feixe: o feixe desce da janela para a sala
        float depth = (q.z + 3.0) / 4.2; float shift = depth * 1.1;
        float inside = smoothstep(uX0 - 0.1, uX0 + 0.2, q.x - shift) * (1.0 - smoothstep(uX1 - 0.2, uX1 + 0.1, q.x - shift));
        float floorFade = smoothstep(0.0, 0.5, q.y - (1.0-depth)*0.0);
        vA = inside * (0.35 + 0.65*fract(seed*7.13)) * floorFade;
        vec4 mv = modelViewMatrix * vec4(q,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp((2.0 + seed*3.0) * uPx * (3.0 / max(0.3, -mv.z)), 0.0, 24.0); }`,
      fragmentShader: 'uniform float uI; varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d) * vA * uI; gl_FragColor = vec4(vec3(1.0,0.93,0.8)*a, a); }',
    });
    this.dust = new THREE.Points(pg, this.dustMat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  updateShaft(x0, x1, intensity) {
    const dir = this.sun.target.position.clone().sub(this.sun.position).normalize();
    const pts = [
      [x0, WIN.y1], [x1, WIN.y1], [x1, WIN.y0], [x0, WIN.y0],
    ];
    const arr = this.shaft.geometry.attributes.position.array;
    pts.forEach(([x, y], i) => {
      const P = new THREE.Vector3(x, y, WIN.z - 0.15);
      arr[i * 3] = P.x; arr[i * 3 + 1] = P.y; arr[i * 3 + 2] = P.z;
      const t = (0.0 - P.y) / dir.y;
      const Q = P.clone().addScaledVector(dir, Math.max(0.6, t));
      arr[(i + 4) * 3] = Q.x; arr[(i + 4) * 3 + 1] = Math.max(0, Q.y); arr[(i + 4) * 3 + 2] = Q.z;
    });
    this.shaft.geometry.attributes.position.needsUpdate = true;
    this.shaftMat.uniforms.uI.value = intensity;
    this.dustMat.uniforms.uI.value = intensity;
    this.dustMat.uniforms.uX0.value = x0;
    this.dustMat.uniforms.uX1.value = x1;
  }

  /** Abertura entre as folhas, em metros, recortada pela janela. */
  gapRange() {
    const half = this.curtain.W / 2;
    const covered = half * (1 - clamp01(this.curtain.open) * (1 - 0.17));
    const g = Math.max(0, half - covered);
    return [Math.max(-g, WIN.x0 + 0.05), Math.min(g, WIN.x1 - 0.05)];
  }

  frame(dt) {
    const st = this.state;
    const mood = st.mood;
    this.curtain.open = st.open;
    this.curtain.update(dt);

    const [gx0, gx1] = this.gapRange();
    const lit = clamp01((gx1 - gx0) / (WIN.x1 - WIN.x0));
    // sol: manhã (alto, dourado) -> entardecer (baixo, alaranjado)
    this.sun.position.set(lerp(-3.2, 3.8, mood), lerp(5.6, 2.4, mood), lerp(-9, -9.5, mood));
    this.sun.target.position.set(lerp(1.1, -1.6, mood), 0, lerp(1.2, 1.6, mood));
    this.sun.color.set(mood > 0.5 ? '#ff9a55' : '#ffd8a6');
    const amount = 0.08 + lit * 0.92;
    this.sun.intensity = lerp(5, 4.2, mood) * Math.min(1, lit * 1.4);
    this.windowFill.intensity = (2 + 8 * lit) * lerp(1, 0.7, mood);
    this.windowFill.color.set(mood > 0.5 ? '#ffc28a' : '#ffe8d0');
    this.scene.environmentIntensity = lerp(0.06, 0.32, amount) * lerp(1, 0.6, mood);
    this.hemi.intensity = lerp(0.05, 0.3, amount);
    const lamp = clamp01(st.lamp * (1 - lit * 1.3) + mood * 0.6);
    this.lampLight.intensity = lamp * 4.5;
    this.shadeMat.emissiveIntensity = 0.15 + lamp * 1.6;
    this.curtain.setGlow(mood > 0.5 ? 0.8 : 1.1);
    this.curtain.material.userData.uniforms.uLightDir.value.copy(this.sun.target.position).sub(this.sun.position).normalize();
    this.renderer.toneMappingExposure = lerp(0.8, 0.9, amount) * lerp(1, 0.95, mood) * Math.max(0.0001, st.fade);
    this.updateShaft(gx0, gx1, lit * lerp(1, 0.75, mood));
    this.dustMat.uniforms.uT.value += dt;

    // céu
    const sky = mood > 0.5 ? this.skies.dusk : this.skies.day;
    if (sky && this.scene.background !== sky) this.scene.background = sky;
    this.scene.backgroundIntensity = lerp(0.7, 0.75, mood);
    this.scene.backgroundRotation.y = mood > 0.5 ? Math.PI * 1.15 : Math.PI * 0.85;

    // câmera: abertura colada no tecido -> recua em arco; scroll empurra devagar com deriva lateral
    const mobile = this.width < 720;
    const intro = ease(st.intro);
    const near = new THREE.Vector3(0.05, 1.5, -0.75);
    const far = new THREE.Vector3(mobile ? -0.2 : 0.6, 1.4, mobile ? 6.6 : 5.8);
    const pushed = new THREE.Vector3(mobile ? -0.25 : -0.15, 1.36, mobile ? 5.6 : 4.7);
    const dusk = new THREE.Vector3(0.0, 1.45, mobile ? 3.4 : 2.3);
    const pos = near.clone().lerp(far, intro);
    pos.y += Math.sin(intro * Math.PI) * 0.18; // arco
    pos.lerp(pushed, st.push * intro);
    pos.x += Math.sin(st.push * Math.PI) * (mobile ? 0.1 : 0.22);
    const look = new THREE.Vector3(0, 1.52, -3).lerp(new THREE.Vector3(mobile ? 0 : -0.2, 1.3, -3), intro);
    look.x += st.push * 0.25;
    pos.lerp(dusk, mood);
    look.lerp(new THREE.Vector3(0, 1.45, -3), mood);
    // pequena respiração da câmera
    const tt = this.curtain.time;
    const br = this.breathe ?? 1; // 0 com movimento reduzido
    pos.x += Math.sin(tt * 0.21) * 0.025 * br;
    pos.y += Math.sin(tt * 0.17 + 1) * 0.015 * br;
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    this.camera.fov = (mobile ? 54 : 42) - (1 - intro) * (mobile ? 12 : 10);
    this.camera.updateProjectionMatrix();
    this.light = amount;
  }
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
