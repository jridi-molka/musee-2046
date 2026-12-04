import * as THREE from 'three';

/**
 * Procedural exhibit models. Every model is generated from code (no external
 * assets to load or licence) and styled as a museum hologram. Real history is
 * rendered as solid luminous objects; future scenarios as orange wireframe
 * "projections", so the fact / scenario distinction is visible at a glance.
 */

export function fresnelMaterial(color, { power = 2.2, intensity = 1.4, opacity = 0.5 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: power }, uIntensity: { value: intensity }, uOpacity: { value: opacity }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        vec4 wp = modelMatrix * vec4(position,1.0);
        vW = wp.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uPower; uniform float uIntensity; uniform float uOpacity; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
        float scan = 0.85 + 0.15 * sin(vW.y * 40.0 - uTime * 3.0);
        gl_FragColor = vec4(uColor * uIntensity * scan, clamp(f * uOpacity + 0.04, 0.0, 1.0));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
}

function mat(color, { future = false, emissive = 0.6, opacity = 1 } = {}) {
  if (future) {
    return new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.85, toneMapped: false });
  }
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: emissive, metalness: 0.2, roughness: 0.35,
    transparent: opacity < 1, opacity,
  });
}

const glow = (color, opacity = 0.9) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false });

// ---------------------------------------------------------------- primitives
function helix(color, o) {
  const g = new THREE.Group();
  const turns = 2.2, n = 26, h = 1.1, r = 0.22;
  const sph = new THREE.SphereGeometry(0.035, 10, 8);
  const rung = new THREE.CylinderGeometry(0.008, 0.008, 1, 6);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), a = t * turns * Math.PI * 2, y = t * h - h / 2;
    const p1 = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const p2 = new THREE.Vector3(Math.cos(a + Math.PI) * r, y, Math.sin(a + Math.PI) * r);
    const m1 = new THREE.Mesh(sph, mat(color, o)); m1.position.copy(p1); g.add(m1);
    const m2 = new THREE.Mesh(sph, mat(0xffffff, o)); m2.position.copy(p2); g.add(m2);
    const rm = new THREE.Mesh(rung, glow(color, 0.5)); rm.position.copy(p1).add(p2).multiplyScalar(0.5);
    rm.scale.y = p1.distanceTo(p2); rm.lookAt(p2); rm.rotateX(Math.PI / 2); g.add(rm);
  }
  return g;
}

function spikeSphere(color, o) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 2), mat(color, o)));
  const spike = new THREE.ConeGeometry(0.03, 0.14, 6);
  const knob = new THREE.SphereGeometry(0.035, 8, 6);
  const v = new THREE.Vector3();
  for (let i = 0; i < 34; i++) {
    const phi = Math.acos(1 - 2 * (i + 0.5) / 34), th = Math.PI * (1 + Math.sqrt(5)) * i;
    v.setFromSphericalCoords(0.33, phi, th);
    const s = new THREE.Mesh(spike, mat(0xff6f9c, o)); s.position.copy(v); s.lookAt(v.clone().multiplyScalar(2)); s.rotateX(Math.PI / 2); g.add(s);
    const k = new THREE.Mesh(knob, glow(0xffb3c9)); k.position.copy(v.clone().multiplyScalar(1.22)); g.add(k);
  }
  // mRNA ribbon orbiting
  const pts = []; for (let i = 0; i <= 80; i++) { const a = i / 80 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * 0.55, Math.sin(a * 5) * 0.06, Math.sin(a) * 0.55)); }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 160, 0.012, 6, true), glow(color)));
  return g;
}

function vials(color, o) {
  const g = new THREE.Group();
  const body = new THREE.CylinderGeometry(0.06, 0.06, 0.26, 16);
  const cap = new THREE.CylinderGeometry(0.065, 0.065, 0.06, 16);
  for (let i = 0; i < 2; i++) {
    const v = new THREE.Group();
    v.add(new THREE.Mesh(body, mat(0xdff6ff, { ...o, opacity: 0.55, emissive: 0.2 })));
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 16), mat(color, o)); liquid.position.y = -0.04; v.add(liquid);
    const c = new THREE.Mesh(cap, mat(i ? 0xffc35a : 0x4c8dff, o)); c.position.y = 0.16; v.add(c);
    v.position.x = i ? 0.12 : -0.12; v.rotation.z = i ? -0.15 : 0.15; g.add(v);
  }
  const shield = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 8, 64), glow(color)); shield.rotation.x = Math.PI / 2; g.add(shield);
  const shield2 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.006, 8, 64), glow(color, 0.5)); shield2.rotation.x = Math.PI / 2.4; g.add(shield2);
  return g;
}

function syringe(color, o) {
  const g = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 16), mat(0xe8f6ff, { ...o, opacity: 0.6, emissive: 0.25 }));
  barrel.rotation.z = Math.PI / 2; g.add(barrel);
  const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 16), mat(color, o)); fill.rotation.z = Math.PI / 2; fill.position.x = 0.08; g.add(fill);
  const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6), glow(0xffffff)); needle.rotation.z = Math.PI / 2; needle.position.x = 0.36; g.add(needle);
  const plunger = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.18), mat(0xffffff, o)); plunger.position.x = -0.3; g.add(plunger);
  // calendar ring: 12 months, 2 lit
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.02), (i === 0 || i === 6) ? glow(color) : glow(0x4a6a88, 0.5));
    m.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0); m.lookAt(0, 0, 0); g.add(m);
  }
  return g;
}

function globe(color, o, { ringDots = 0, cap = false } = {}) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), mat(0x0a3350, { ...o, emissive: 0.25 })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.365, 24, 16), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.35, toneMapped: false })));
  // pseudo-continents: random lit patches
  const patch = new THREE.SphereGeometry(0.03, 6, 4);
  const v = new THREE.Vector3();
  for (let i = 0; i < 140; i++) {
    v.randomDirection().multiplyScalar(0.37);
    if (Math.abs(v.y) > 0.32) continue;
    const m = new THREE.Mesh(patch, glow(color, 0.8)); m.position.copy(v); g.add(m);
  }
  if (cap) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.39, 32, 16, 0, Math.PI * 2 * 0.3, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xa7ff9a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false }));
    g.add(c);
  }
  if (ringDots) {
    for (let i = 0; i < ringDots; i++) {
      const a = i / ringDots * Math.PI * 2;
      const d = new THREE.Mesh(patch, glow(0xffffff, 0.9)); d.position.set(Math.cos(a) * 0.58, 0, Math.sin(a) * 0.58); d.scale.setScalar(0.5); g.add(d);
    }
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.004, 6, 120), glow(color, 0.6)); r.rotation.x = Math.PI / 2; g.add(r);
  }
  return g;
}

function network(color, o) {
  const g = new THREE.Group();
  const words = 7, nodes = [];
  const sph = new THREE.SphereGeometry(0.045, 12, 8);
  for (let row = 0; row < 2; row++) for (let i = 0; i < words; i++) {
    const p = new THREE.Vector3((i - (words - 1) / 2) * 0.16, row ? 0.32 : -0.32, 0);
    const m = new THREE.Mesh(sph, mat(row ? 0xffffff : color, o)); m.position.copy(p); g.add(m); nodes.push(p);
  }
  // attention arcs: every token attends to all others, with varying weight
  for (let i = 0; i < words; i++) for (let j = 0; j < words; j++) {
    const w = Math.exp(-Math.abs(i - j) * 0.6) * (i === 2 && j === 5 ? 3 : 1);
    if (w < 0.25) continue;
    const a = nodes[i], b = nodes[words + j];
    const mid = a.clone().add(b).multiplyScalar(0.5); mid.z += 0.18;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(16)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: Math.min(1, 0.25 * w + 0.15), toneMapped: false }));
    g.add(line);
  }
  return g;
}

function proteinFold(color, o, seed = 3) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pts = []; const p = new THREE.Vector3();
  for (let i = 0; i < 46; i++) {
    p.add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.22));
    p.clampLength(0, 0.42); pts.push(p.clone());
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 300, o.future ? 0.02 : 0.03, 8, false), mat(color, o)));
  // helices segments highlighted
  const hl = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.slice(10, 20)), 80, 0.045, 8, false);
  g.add(new THREE.Mesh(hl, mat(0xffd166, o)));
  return g;
}

function hexMirror(color, o) {
  const g = new THREE.Group();
  const hexG = new THREE.CylinderGeometry(0.1, 0.1, 0.02, 6);
  const gold = o.future ? mat(color, o) : new THREE.MeshStandardMaterial({ color: 0xffc76a, emissive: 0xb07a1a, emissiveIntensity: 0.6, metalness: 0.9, roughness: 0.25 });
  const coords = [[0, 0]];
  for (let ring = 1; ring <= 2; ring++) for (let k = 0; k < 6 * ring; k++) {
    const a = (k / (6 * ring)) * Math.PI * 2 + Math.PI / 6;
    coords.push([Math.cos(a) * ring * 0.18, Math.sin(a) * ring * 0.18]);
  }
  coords.slice(1, 19).forEach(([x, y]) => { const h = new THREE.Mesh(hexG, gold); h.rotation.x = Math.PI / 2; h.rotation.y = Math.PI / 6; h.position.set(x, y, 0); g.add(h); });
  const strut = new THREE.CylinderGeometry(0.006, 0.006, 0.6, 6);
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(strut, glow(0xdddddd)); const a = i / 3 * Math.PI * 2; s.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.28); s.lookAt(0, 0, 0.6); s.rotateX(Math.PI / 2); g.add(s); }
  const sec = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), glow(0xffffff)); sec.position.z = 0.56; g.add(sec);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.6), new THREE.MeshBasicMaterial({ color: 0xc8a2ff, transparent: true, opacity: 0.25, side: THREE.DoubleSide, toneMapped: false }));
  shade.position.set(0, -0.48, -0.12); shade.rotation.x = -Math.PI / 2.4; g.add(shade);
  return g;
}

function asteroid(color, o, { shield = false } = {}) {
  const g = new THREE.Group();
  const rock = (r, d) => {
    const geo = new THREE.IcosahedronGeometry(r, 3); const pa = geo.attributes.position; const v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); v.multiplyScalar(1 + (Math.sin(v.x * 23) * Math.cos(v.y * 17) * Math.sin(v.z * 19)) * d); pa.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, o.future ? mat(color, o) : new THREE.MeshStandardMaterial({ color: 0x8a8079, roughness: 0.95, emissive: 0x221a14, emissiveIntensity: 0.4, flatShading: true }));
  };
  const didy = rock(0.26, 0.12); g.add(didy);
  const dimo = rock(0.08, 0.2); dimo.position.set(0.5, 0, 0); g.add(dimo);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.003, 6, 100), glow(color, 0.6)); orbit.rotation.x = Math.PI / 2; g.add(orbit);
  const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.003, 6, 100), glow(0xff9a3c, 0.7)); orbit2.rotation.x = Math.PI / 2; g.add(orbit2);
  const probe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), glow(0xffffff)); probe.position.set(0.75, 0.08, 0.25); g.add(probe);
  const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.35, 6), glow(color, 0.8)); trail.position.set(0.88, 0.12, 0.38); trail.lookAt(0.5, 0, 0); trail.rotateX(Math.PI / 2); g.add(trail);
  g.userData.spin = dimo;
  if (shield) {
    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.45, toneMapped: false }));
    g.add(dome);
  }
  return g;
}

function treaty(color, o, { people = 12 } = {}) {
  const g = new THREE.Group();
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.03), mat(0xeaf4ff, { ...o, emissive: 0.35 })); tab.position.y = 0.1; g.add(tab);
  for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.035), glow(color)); l.position.set(0, 0.25 - i * 0.06, 0.001); g.add(l); }
  const body = new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), head = new THREE.SphereGeometry(0.035, 10, 8);
  for (let i = 0; i < people; i++) {
    const a = i / people * Math.PI * 2;
    const p = new THREE.Group();
    p.add(new THREE.Mesh(body, mat(i % 3 ? color : 0xffffff, o)));
    const h = new THREE.Mesh(head, mat(0xffffff, o)); h.position.y = 0.11; p.add(h);
    p.position.set(Math.cos(a) * 0.5, -0.3, Math.sin(a) * 0.5); g.add(p);
  }
  const r = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.006, 6, 80), glow(color, 0.7)); r.rotation.x = Math.PI / 2; r.position.y = -0.38; g.add(r);
  return g;
}

function car(color, o) {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.42, 0); shape.lineTo(0.42, 0); shape.lineTo(0.44, 0.1); shape.quadraticCurveTo(0.3, 0.14, 0.18, 0.15);
  shape.quadraticCurveTo(0.05, 0.28, -0.12, 0.27); shape.quadraticCurveTo(-0.3, 0.25, -0.4, 0.14); shape.lineTo(-0.42, 0);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }), mat(color, { ...o, emissive: 0.35 }));
  body.position.z = -0.15; g.add(body);
  const wheel = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 20);
  [[-0.26, -0.17], [0.26, -0.17], [-0.26, 0.17], [0.26, 0.17]].forEach(([x, z]) => { const w = new THREE.Mesh(wheel, mat(0x1b2633, { ...o, emissive: 0.1 })); w.rotation.x = Math.PI / 2; w.position.set(x, 0, z); g.add(w); });
  // lightning bolt
  const bolt = new THREE.Shape(); bolt.moveTo(0, 0.12); bolt.lineTo(-0.05, 0); bolt.lineTo(0, 0); bolt.lineTo(-0.03, -0.12); bolt.lineTo(0.06, 0.03); bolt.lineTo(0.01, 0.03); bolt.lineTo(0.04, 0.12);
  const b = new THREE.Mesh(new THREE.ShapeGeometry(bolt), glow(0xfff36b)); b.position.set(0, 0.45, 0); b.scale.setScalar(1.4); g.add(b);
  // sales bars rising (2014→2025 trend shape, illustrative)
  g.position.y = -0.1;
  return g;
}

function city(color, o) {
  const g = new THREE.Group();
  let s = 7; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    if (x === 0 || z === 0) continue;
    const h = 0.1 + rnd() * 0.5;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.12), mat(color, o)); b.position.set(x * 0.17, h / 2 - 0.3, z * 0.17); g.add(b);
  }
  const road = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.008, 6, 64), glow(0xffffff, 0.8)); road.rotation.x = Math.PI / 2; road.position.y = -0.3; g.add(road);
  const bus = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.05), glow(0xfff36b)); bus.position.set(0.3, -0.27, 0); g.add(bus); g.userData.orbiter = bus;
  return g;
}

function waveRing(color, o) {
  const g = new THREE.Group();
  const bar = new THREE.BoxGeometry(0.025, 1, 0.025);
  const n = 48;
  g.userData.bars = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    const m = new THREE.Mesh(bar, mat(i % 4 ? color : 0xffffff, o));
    m.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
    m.scale.y = 0.1 + Math.abs(Math.sin(i * 0.7)) * 0.4;
    g.add(m); g.userData.bars.push(m);
  }
  return g;
}

function archive(color, o) {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.3 - i * 0.02, 0.3 - i * 0.02, 0.03, 32), mat(i % 2 ? color : 0xffffff, o));
    d.position.y = -0.3 + i * 0.1; g.add(d);
  }
  g.add(waveRing(color, o));
  return g;
}

function accessibleStreet(color, o) {
  const g = new THREE.Group();
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.3), mat(color, o)); ramp.rotation.z = 0.25; g.add(ramp);
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.3), mat(color, o)); step.position.set(0.55, 0.0, 0); g.add(step);
  const sym = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 8, 48), glow(0xffffff)); sym.position.set(-0.15, 0.4, 0); g.add(sym);
  g.add(treaty(color, o, { people: 8 }).children.slice(-1)[0]);
  return g;
}

// -------------------------------------------------- mapping exhibit → model
const BY_ID = {
  'HEALTH-003': (c, o) => spikeSphere(c, o),
  'HEALTH-001': (c, o) => vials(c, o),
  'HEALTH-002': (c, o) => helix(c, o),
  'HEALTH-004': (c, o) => syringe(c, o),
  'HEALTH-F001': (c, o) => globe(c, o),
  'HEALTH-F002': (c, o) => helix(c, o),
  'TECH-001': (c, o) => network(c, o),
  'TECH-002': (c, o) => proteinFold(c, o, 3),
  'TECH-F001': (c, o) => proteinFold(c, o, 11),
  'CLIMATE-001': (c, o) => globe(c, o, { ringDots: 195 }),
  'CLIMATE-002': (c, o) => globe(c, o, { cap: true }),
  'CLIMATE-F001': (c, o) => globe(c, o, { cap: true }),
  'SPACE-001': (c, o) => hexMirror(c, o),
  'SPACE-002': (c, o) => asteroid(c, o),
  'SPACE-F001': (c, o) => asteroid(c, o, { shield: true }),
  'SOCIETY-001': (c, o) => treaty(c, o),
  'SOCIETY-F001': (c, o) => accessibleStreet(c, o),
  'TRANSPORT-001': (c, o) => car(c, o),
  'TRANSPORT-F001': (c, o) => city(c, o),
  'CULTURE-001': (c, o) => waveRing(c, o),
  'CULTURE-F001': (c, o) => archive(c, o),
};

const BY_ICON = {
  helix: (c) => helix(c, {}),
  network: (c) => network(c, {}),
  globe: (c) => globe(c, {}),
  mirror: (c) => hexMirror(c, {}),
  circle: (c) => treaty(c, {}),
  car: (c) => car(c, {}),
  wave: (c) => waveRing(c, {}),
};

export function buildExhibitModel(exhibit, color, futureColor) {
  const o = { future: exhibit.isFuture };
  const c = exhibit.isFuture ? futureColor : color;
  const make = BY_ID[exhibit.id] || ((cc, oo) => (oo.future ? globe(cc, oo) : spikeSphere(cc, oo)));
  return make(c, o);
}

export function buildCapsuleIcon(icon, color) {
  return (BY_ICON[icon] || BY_ICON.globe)(color);
}

/** Small per-frame animation hooks for models that have moving parts. */
export function animateModel(model, t) {
  model.traverse((o) => {
    if (o.userData.bars) o.userData.bars.forEach((b, i) => { b.scale.y = 0.12 + Math.abs(Math.sin(t * 2 + i * 0.6)) * 0.45; });
    if (o.userData.orbiter) { const a = t * 0.8; o.userData.orbiter.position.set(Math.cos(a) * 0.3, -0.27, Math.sin(a) * 0.3); o.userData.orbiter.rotation.y = -a; }
    if (o.userData.spin) { const a = t * 0.6; o.userData.spin.position.set(Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48); }
  });
}
