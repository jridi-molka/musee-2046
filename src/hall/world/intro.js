import * as THREE from 'three';
import { createAstronaut } from './astronaut.js';
import { createPortal } from './portals.js';
import { makeStars, DustField, Burst, dotTexture } from '../effects/particles.js';
import { disposeObject } from '../utils/dispose.js';

/**
 * STAGE 1 — Cinematic introduction.
 * An explorer walks across a floating bridge above the Earth toward the
 * "2046 loop". The camera follows, the loop ignites, the explorer reaches in
 * and dissolves into light, and the camera dives through.
 * Fully scripted by time; emits cues so the UI can time its titles.
 */

const PORTAL_Z = -24;
const KEYS = [
  { t: 0.0,  pos: [0, 7.5, 18],   look: [0, 3.2, -60] },
  { t: 3.6,  pos: [4.6, 1.9, 0.5], look: [0, 1.3, -6] },
  { t: 7.0,  pos: [1.8, 1.8, -6],  look: [0, 1.7, -20] },
  { t: 10.0, pos: [0.9, 1.9, -13.5], look: [0, 2.2, -24] },
  { t: 11.9, pos: [0, 2.2, -18.5], look: [0, 2.2, -24] },
  { t: 13.4, pos: [0, 2.2, -23.7], look: [0, 2.2, -40] },
];
const CUES = [
  { t: 0.6, id: 'title' },
  { t: 4.2, id: 'subtitle' },
  { t: 8.0, id: 'line' },
  { t: 11.2, id: 'touch' },
  { t: 12.8, id: 'dive' },
];

function planetMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.8, 0.35, -0.5).normalize() } },
    vertexShader: `varying vec3 vN; varying vec3 vP; varying vec3 vW;
      void main(){ vN = normalize(mat3(modelMatrix)*normal); vP = position; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uSun; varying vec3 vN; varying vec3 vP; varying vec3 vW;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*n3(p); p*=2.03; a*=.5;} return s; }
      void main(){
        vec3 p = normalize(vP);
        float land = smoothstep(0.52, 0.56, fbm(p*3.2));
        float cloud = smoothstep(0.5, 0.75, fbm(p*6.0 + vec3(uTime*0.01,0.,0.)));
        vec3 ocean = vec3(0.02,0.12,0.32), ground = vec3(0.08,0.2,0.12);
        vec3 col = mix(ocean, ground, land);
        col = mix(col, vec3(0.9,0.95,1.0), cloud*0.85);
        float diff = clamp(dot(normalize(vN), uSun), 0.0, 1.0);
        vec3 V = normalize(cameraPosition - vW);
        float rim = pow(1.0 - max(dot(normalize(vN), V), 0.0), 3.0);
        col = col * (0.08 + diff*1.1) + vec3(0.25,0.55,1.0)*rim*(0.4+diff);
        // city lights on the night side
        col += vec3(1.0,0.75,0.4) * step(0.72, n3(p*90.)) * land * (1.0-smoothstep(0.0,0.15,diff)) * 0.6;
        gl_FragColor = vec4(col,1.0);
      }`,
  });
}

function atmosphere(radius) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vW; void main(){ vec3 V=normalize(cameraPosition-vW); float f=pow(1.0-abs(dot(normalize(vN),V)),4.0); gl_FragColor=vec4(vec3(0.3,0.65,1.0)*f*2.2, f); }`,
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
  }));
}

export class IntroWorld {
  constructor(app) {
    this.app = app;
    this.name = 'intro';
    this.root = new THREE.Group();
    this.time = 0;
    this.cueIndex = 0;
    this.done = false;
    this.burst = null;
    this._build();
  }

  _build() {
    const r = this.root;
    r.add(makeStars(3000, 400));
    // Earth
    const planet = new THREE.Mesh(new THREE.SphereGeometry(110, 96, 64), planetMaterial());
    planet.position.set(0, -124, -150); r.add(planet); this.planet = planet;
    const atm = atmosphere(116); atm.position.copy(planet.position); r.add(atm);
    // Sun flare on the limb
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: 0xfff1d6, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sun.position.set(38, -6, -170); sun.scale.setScalar(36); r.add(sun);
    const sunCore = sun.clone(); sunCore.material = sun.material.clone(); sunCore.material.color.set(0xffffff); sunCore.scale.setScalar(9); r.add(sunCore);

    // Lights
    r.add(new THREE.HemisphereLight(0x7fb6ff, 0x050810, 0.5));
    const key = new THREE.DirectionalLight(0xfff0dd, 2.4); key.position.set(30, 12, -40); r.add(key);
    const fill = new THREE.DirectionalLight(0x4aa8ff, 0.8); fill.position.set(-20, 6, 20); r.add(fill);

    // Floating bridge of light tiles
    const rows = 34, cols = 3;
    this.tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.86, 0.06, 0.86), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), rows * cols);
    this.tileColor = []; const dummy = new THREE.Object3D(); let i = 0;
    for (let z = 0; z < rows; z++) for (let x = 0; x < cols; x++) {
      dummy.position.set((x - 1) * 0.92, 0, 4 - z * 0.92); dummy.updateMatrix();
      this.tiles.setMatrixAt(i, dummy.matrix); this.tiles.setColorAt(i, new THREE.Color(0x061424)); i++;
    }
    r.add(this.tiles);
    this.tileRows = rows;
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0x5ad8ff, toneMapped: false });
    [-1.42, 1.42].forEach((x) => { const e = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, rows * 0.92), edgeMat); e.position.set(x, 0.04, 4 - (rows - 1) * 0.46); r.add(e); });

    // Portal — the 2046 loop
    this.portal = createPortal({ radius: 2.3, color: 0x5ad8ff });
    this.portal.position.set(0, 2.3, PORTAL_Z); r.add(this.portal);
    this.portal.userData.mem.uniforms.uIntensity.value = 0.25;
    // ground ring under the portal
    const halo = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.2, 64), new THREE.MeshBasicMaterial({ color: 0x5ad8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false }));
    halo.rotation.x = -Math.PI / 2; halo.position.set(0, 0.05, PORTAL_Z); r.add(halo); this.halo = halo;

    // Explorer
    this.astro = createAstronaut();
    this.astro.root.position.set(0, 0.03, -3);
    this.astro.root.rotation.y = Math.PI; // walk toward −z
    r.add(this.astro.root);

    this.dust = new DustField({ count: 500, size: [16, 6, 40], center: new THREE.Vector3(0, -1, -12), color: 0x8fd8ff, pointSize: 0.05, speed: 0.1 });
    r.add(this.dust.points);

    // camera path
    this.posCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => new THREE.Vector3(...k.pos)));
    this.lookCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => new THREE.Vector3(...k.look)));
    this.duration = KEYS[KEYS.length - 1].t;
  }

  enter() {
    const s = this.app.scene;
    s.background = new THREE.Color(0x000207);
    s.fog = null;
    this.app.rig.setFov(55);
    this._placeCamera(0);
    this.app.controls.enabled = false;
  }

  _placeCamera(t) {
    let i = 0;
    while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const u = THREE.MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1);
    const tt = (i + u) / (KEYS.length - 1);
    const p = this.posCurve.getPoint(tt), l = this.lookCurve.getPoint(tt);
    this.app.rig.setPose(p, l);
  }

  update(dt) {
    if (this.done) return;
    this.time += dt;
    const t = this.time;
    while (this.cueIndex < CUES.length && t >= CUES[this.cueIndex].t) this.app.onIntroCue?.(CUES[this.cueIndex++].id);

    // explorer walk: z from −3 (t=1.2) to PORTAL_Z+1.2 (t=10.8)
    const walkU = THREE.MathUtils.clamp((t - 1.2) / 9.6, 0, 1);
    const z = THREE.MathUtils.lerp(-3, PORTAL_Z + 1.25, walkU);
    const speed = t < 1.2 ? 0 : walkU < 1 ? Math.min(1, (t - 1.2) * 1.5) : Math.max(0, 1 - (t - 10.8) * 2);
    const reach = THREE.MathUtils.clamp((t - 10.2) / 0.9, 0, 1);
    this.astro.root.position.z = z;
    this.astro.animate(dt, { speed, reach, t });

    // dissolve the explorer into the loop
    if (t > 11.2) {
      const k = THREE.MathUtils.clamp((t - 11.2) / 0.7, 0, 1);
      this.astro.root.scale.setScalar(1 - k * 0.98);
      this.astro.root.position.y = 0.03 + k * 1.6;
      if (!this.burst) {
        this.burst = new Burst({ count: 500, color: 0xaff6ff, origin: new THREE.Vector3(0, 1.6, z), speed: 3.5, life: 2.2, size: 0.07 });
        this.root.add(this.burst.points);
        this.app.audio?.portalSurge();
      }
    }
    if (this.burst && !this.burst.update(dt)) { disposeObject(this.burst.points); this.burst = null; }

    // tiles light up under the explorer's steps
    const row = Math.round((4 - z) / 0.92);
    const c = new THREE.Color();
    for (let r = 0; r < this.tileRows; r++) {
      const lit = r <= row ? Math.max(0.15, 1 - (row - r) * 0.12) : 0;
      c.setRGB(0.01 + lit * 0.03, 0.03 + lit * 0.12, 0.06 + lit * 0.22);
      for (let x = 0; x < 3; x++) this.tiles.setColorAt(r * 3 + x, c);
    }
    this.tiles.instanceColor.needsUpdate = true;

    // loop ignites as the explorer approaches
    const ign = THREE.MathUtils.clamp((t - 6) / 5, 0, 1) * 0.75 + (t > 11.2 ? (t - 11.2) * 0.6 : 0);
    const u = this.portal.userData;
    u.update(t, ign * 1.5);
    u.mem.uniforms.uIntensity.value = 0.25 + ign * 0.9;
    u.light.intensity = 20 + ign * 45;
    this.halo.material.opacity = 0.25 + ign * 0.5;

    this.planet.material.uniforms.uTime.value = t;
    this.planet.rotation.y += dt * 0.004;
    this.dust.update(dt);

    this._placeCamera(Math.min(t, this.duration));
    if (t > 12.4) this.app.rig.setFov(55 + (t - 12.4) * 30);
    if (t >= this.duration && !this.done) { this.done = true; this.app.onIntroFinished?.(); }
  }

  collide(p) { return p; }

  dispose() { disposeObject(this.root); }
}
