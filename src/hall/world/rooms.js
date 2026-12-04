import * as THREE from 'three';
import { buildExhibitModel, animateModel, fresnelMaterial } from './models.js';
import { createPortal } from './portals.js';
import { HoloPanel, makeTextSprite } from '../ui/holoPanel.js';
import { DustField, makeStars } from '../effects/particles.js';
import { disposeObject } from '../utils/dispose.js';
import { tween, ease } from '../utils/tween.js';
import { FUTURE_COLOR, STORY_STEPS } from '../data/content.js';

/**
 * STAGE 4/5 — First-person exhibition room for one capsule.
 * Layout (entrance at +z, visitor walks toward −z = forward in time):
 *   banner with the capsule question → exhibits alternating left/right in
 *   chronological order along a glowing floor timeline → the "2026 · today"
 *   gate, beyond which only future scenarios (orange) stand → the
 *   "2046 → 2066" window with the awareness content and the portal home.
 */

const W = 14, H = 7;
const PATTERN = { clinic: 0, datacenter: 1, biosphere: 2, observatory: 3, agora: 4, city: 5, archive: 6 };

function roomWallMaterial(color, pattern) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uPattern: { value: pattern } },
    vertexShader: `varying vec3 vW; varying vec2 vUv; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor; uniform float uPattern; varying vec3 vW; varying vec2 vUv;
      float hexd(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0,1.73))), p.x); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec2 q = vec2(vW.x + vW.z, vW.y);
        float y = vW.y / ${H.toFixed(1)};
        vec3 base = uColor * 0.035 + vec3(0.006,0.01,0.022);
        float m = 0.0;
        if (uPattern < 0.5) { // clinic: hex grid
          vec2 g = q * 1.6; vec2 r = vec2(1.0,1.73); vec2 a = mod(g, r) - r*0.5; vec2 b = mod(g - r*0.5, r) - r*0.5;
          vec2 c = dot(a,a) < dot(b,b) ? a : b; m = smoothstep(0.46, 0.5, hexd(c)) * 0.6;
        } else if (uPattern < 1.5) { // datacenter: vertical racks + blinking leds
          vec2 cell = floor(q * vec2(3.0, 6.0)); float led = step(0.82, h(cell)) * (0.5 + 0.5*sin(uTime*3.0 + h(cell)*20.0));
          vec2 f = fract(q * vec2(3.0, 6.0)); m = led * smoothstep(0.2,0.0,length(f-0.5)) * 2.0 + smoothstep(0.96,1.0,fract(q.x*0.75))*0.5;
        } else if (uPattern < 2.5) { // biosphere: organic waves
          m = smoothstep(0.92,1.0, sin(q.x*2.0 + sin(q.y*1.7 + uTime*0.3)*1.5)) * 0.5;
        } else if (uPattern < 3.5) { // observatory: star specks
          vec2 cell = floor(q*8.0); m = step(0.985, h(cell)) * 1.5;
        } else if (uPattern < 4.5) { // agora: warm horizontal bands
          m = smoothstep(0.9,1.0, sin(q.y*3.0)) * 0.35 + smoothstep(0.97,1.0, sin(q.x*1.2))*0.2;
        } else if (uPattern < 5.5) { // city: skyline silhouettes with windows
          float bh = 0.8 + h(vec2(floor(q.x*1.5),0.0)) * 2.5; float inB = step(vW.y, bh);
          vec2 w = fract(q*vec2(6.0,5.0)); m = inB * (0.08 + step(0.6,h(floor(q*vec2(6.0,5.0)))) * smoothstep(0.35,0.2,max(abs(w.x-0.5),abs(w.y-0.5))) * 0.9);
        } else { // archive: shelves of spines
          float shelf = smoothstep(0.95,1.0, fract(q.y*0.9)); vec2 sp = vec2(floor(q.x*9.0), floor(q.y*0.9));
          m = shelf*0.6 + step(0.35, h(sp)) * step(0.1, fract(q.y*0.9)) * step(fract(q.x*9.0), 0.7) * 0.18;
        }
        vec3 col = base + uColor * m * (1.0 - y*0.6);
        col += uColor * smoothstep(0.04,0.0,y) * 0.7 + uColor * smoothstep(0.985,1.0,y) * 0.4;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function floorMat(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec3 vW;
      void main(){
        vec2 g = abs(fract(vW.xz*0.5)-0.5);
        float grid = smoothstep(0.485,0.5,max(g.x,g.y));
        vec3 col = vec3(0.008,0.014,0.03) + uColor*grid*0.12;
        col += uColor * exp(-abs(vW.x)*2.2) * 0.08;
        gl_FragColor = vec4(col,1.0);
      }`,
  });
}

export class RoomWorld {
  constructor(app, capsule) {
    this.app = app;
    this.capsule = capsule;
    this.name = 'room';
    this.root = new THREE.Group();
    this.stations = [];
    this.colliders = [];
    this.panels = [];
    this.time = 0;
    this.focused = null;
    this.near = null;
    const n = capsule.exhibits.length;
    this.L = Math.max(22, 15 + 3.6 * (n - 1));
    this._build();
  }

  zOf(i) { return this.L / 2 - 7 - i * 3.6; }

  _build() {
    const c = this.capsule, col = c.style.color, L = this.L, r = this.root;
    // shell
    const wallMat = roomWallMaterial(col, PATTERN[c.style.atmosphere] ?? 0);
    this.wallMat = wallMat;
    const ceilMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.04).add(new THREE.Color(0x010204)) });
    this.ceilMat = ceilMat;
    const box = new THREE.Mesh(new THREE.BoxGeometry(W, H, L), [wallMat, wallMat, ceilMat, ceilMat, wallMat, wallMat]);
    box.geometry.scale(-1, 1, 1); // render inside faces
    box.position.y = H / 2; r.add(box);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), floorMat(col));
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = 0.001; r.add(this.floor);
    // ceiling light lines
    [-3.5, 0, 3.5].forEach((x) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, L - 2), new THREE.MeshBasicMaterial({ color: x ? col : 0xffffff, toneMapped: false, transparent: true, opacity: x ? 0.7 : 0.35 }));
      strip.position.set(x, H - 0.05, 0); r.add(strip);
    });
    r.add(new THREE.HemisphereLight(new THREE.Color(col).lerp(new THREE.Color(0xffffff), 0.5), 0x040608, 0.8));
    const dl = new THREE.DirectionalLight(0xffffff, 0.5); dl.position.set(2, 8, 4); r.add(dl);

    this._buildTimeline();
    c.exhibits.forEach((e, i) => this._buildStation(e, i));
    this._buildEntrance();
    this._buildWindow2046();
    this._buildAtmosphere();
  }

  _buildTimeline() {
    const c = this.capsule, L = this.L, ex = c.exhibits;
    const firstF = ex.findIndex((e) => e.isFuture);
    const zGate = firstF > 0 ? (this.zOf(firstF - 1) + this.zOf(firstF)) / 2 : firstF === 0 ? this.zOf(0) + 2 : null;
    const zStart = L / 2 - 3, zEnd = -L / 2 + 5;
    const strip = (z0, z1, color) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, Math.abs(z0 - z1)), new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.9 }));
      m.rotation.x = -Math.PI / 2; m.position.set(0, 0.01, (z0 + z1) / 2); this.root.add(m);
    };
    if (zGate !== null) { strip(zStart, zGate, c.style.color); strip(zGate, zEnd, FUTURE_COLOR); }
    else strip(zStart, zEnd, c.style.color);
    // year markers on the floor line
    const startYear = makeTextSprite('2006', { height: 0.3, color: '#ffffff' });
    startYear.position.set(0, 0.35, zStart); this.root.add(startYear);
    ex.forEach((e, i) => {
      const z = this.zOf(i);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 32), new THREE.MeshBasicMaterial({ color: e.isFuture ? FUTURE_COLOR : c.style.color, toneMapped: false }));
      dot.rotation.x = -Math.PI / 2; dot.position.set(0, 0.012, z); this.root.add(dot);
      const s = makeTextSprite(`${e.isFuture ? '≈' : ''}${e.year}`, { height: 0.22, color: e.isFuture ? '#ffbf80' : '#ffffff' });
      s.position.set(0, 0.25, z); this.root.add(s);
      // connector from the floor line to the station
      const side = i % 2 ? 1 : -1;
      const link = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.05), new THREE.MeshBasicMaterial({ color: e.isFuture ? FUTURE_COLOR : c.style.color, transparent: true, opacity: 0.5, toneMapped: false }));
      link.rotation.x = -Math.PI / 2; link.position.set(side * 1.7, 0.011, z + 0.9); this.root.add(link);
    });
    const endYear = makeTextSprite('2046', { height: 0.34, color: '#ffbf80' });
    endYear.position.set(0, 0.35, zEnd); this.root.add(endYear);

    if (zGate !== null) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.07, 12, 120, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffd2a0, toneMapped: false }));
      arch.position.set(0, 0, zGate); this.root.add(arch);
      const veil = new THREE.Mesh(new THREE.CircleGeometry(5.15, 64, 0, Math.PI), fresnelMaterial(FUTURE_COLOR, { opacity: 0.25, intensity: 0.6 }));
      veil.material.uniforms.uOpacity.value = 0.12; veil.position.set(0, 0, zGate); this.root.add(veil); this.veil = veil;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, 0.06), new THREE.MeshBasicMaterial({ color: 0xffd2a0, toneMapped: false }));
      line.rotation.x = -Math.PI / 2; line.position.set(0, 0.013, zGate); this.root.add(line);
      const t1 = makeTextSprite('2026 · AUJOURD’HUI', { height: 0.42, color: '#ffffff', weight: 700 });
      t1.position.set(0, 4.55, zGate); this.root.add(t1);
      const t2 = makeTextSprite('Au-delà : scénarios futurs possibles — non réalisés', { height: 0.26, color: '#ffbf80' });
      t2.position.set(0, 4.12, zGate); this.root.add(t2);
      this.zGate = zGate;
    }
  }

  _buildStation(e, i) {
    const c = this.capsule, side = i % 2 ? 1 : -1, z = this.zOf(i);
    const col = e.isFuture ? FUTURE_COLOR : c.style.color;
    const g = new THREE.Group(); this.root.add(g);
    const pedPos = new THREE.Vector3(side * 3.7, 0, z + 0.9);
    // pedestal
    const ped = new THREE.Group(); ped.position.copy(pedPos); g.add(ped);
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x0b1322, metalness: 0.7, roughness: 0.3 });
    [[0.85, 0], [0.68, 0.16]].forEach(([rr, y]) => {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr + 0.04, 0.16, 40), stepMat); s.position.y = y + 0.08; ped.add(s);
      const edge = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.01, 6, 64), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); edge.rotation.x = Math.PI / 2; edge.position.y = y + 0.16; ped.add(edge);
    });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.5, 32), stepMat); column.position.y = 0.57; ped.add(column);
    const glassMat = fresnelMaterial(col, { opacity: 0.65, intensity: 1.1 });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 1.5, 40, 1, true), glassMat); glass.position.y = 1.57; ped.add(glass);
    const capTop = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.015, 6, 64), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); capTop.rotation.x = Math.PI / 2; capTop.position.y = 2.32; ped.add(capTop);
    const model = buildExhibitModel(e, c.style.color, FUTURE_COLOR);
    model.position.y = 1.5; model.scale.setScalar(0.95); ped.add(model);
    const light = new THREE.PointLight(col, 6, 5, 2); light.position.set(0, 2.6, 0); ped.add(light);

    // label plate in front of pedestal (faces the aisle)
    const label = new HoloPanel({ width: 1.1, height: 0.38, px: 512, color: col });
    label.drawLabel({ kicker: `${e.isFuture ? '≈ ' : ''}${e.year}`, title: e.title, sub: '', badge: e.isFuture ? 'SCÉNARIO' : 'RÉEL', badgeColor: col });
    label.mesh.position.set(pedPos.x - side * 0.95, 0.62, pedPos.z); label.mesh.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    label.mesh.rotation.x = 0; g.add(label.mesh);

    // story panel beside the pedestal
    const panel = new HoloPanel({ width: 1.6, height: 2.0, px: 1024, color: col });
    panel.mesh.position.set(side * 3.9, 1.72, z - 0.95);
    panel.mesh.rotation.y = side > 0 ? -Math.PI / 2 + 0.18 : Math.PI / 2 - 0.18;
    g.add(panel.mesh);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.7), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
    frame.position.set(side * 3.95, 0.66, z - 0.95); frame.rotation.y = panel.mesh.rotation.y + Math.PI / 2; g.add(frame);
    panel.drawExhibit({ exhibit: e, stepIndex: -1, steps: STORY_STEPS });

    // hit volume (pedestal + glass)
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.4, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(pedPos.x, 1.2, pedPos.z); g.add(hit);

    const st = { exhibit: e, index: i, side, z, group: g, ped, model, glassMat, light, panel, label, hover: 0, hoverTarget: 0, focus: 0, step: -1, color: col };
    this.stations.push(st); this.panels.push(panel, label);
    const entry = {
      kind: 'exhibit', data: e, label: `${e.year} · ${e.title}`, maxDistance: 9,
      onHover: (v) => { st.pointed = v; if (v) this.app.audio?.hover(); },
      onSelect: () => this.focus(st),
    };
    this.app.picker.register(hit, entry);
    this.app.picker.register(panel.mesh, { ...entry });
    this.colliders.push({ x: pedPos.x, z: pedPos.z, r: 0.95 }, { x: side * 3.9, z: z - 0.95, r: 0.6 }, { x: side * 3.9, z: z - 0.35, r: 0.5 }, { x: side * 3.9, z: z - 1.6, r: 0.5 });
  }

  _buildEntrance() {
    const c = this.capsule, L = this.L;
    const banner = new HoloPanel({ width: 6.4, height: 1.9, px: 1400, color: c.style.color });
    banner.drawBoard({
      kicker: `Capsule ${c.n} · ${c.tagline} · ${c.exhibits.length} vitrines de ${c.yearRange[0]} à ${c.yearRange[1]}`,
      title: c.name,
      paragraphs: [{ t: c.question }, { t: 'Avancez dans le temps : bleu = histoire réelle documentée, orange = scénario futur non réalisé.' }],
    });
    banner.mesh.position.set(0, 4.6, L / 2 - 4.2); banner.mesh.rotation.y = 0; this.root.add(banner.mesh);
    this.panels.push(banner);
    // doorway frame behind the spawn
    const door = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.05, 8, 80, Math.PI), new THREE.MeshBasicMaterial({ color: c.style.color, toneMapped: false }));
    door.position.set(0, 0, L / 2 - 0.05); this.root.add(door);
  }

  _buildWindow2046() {
    const c = this.capsule, L = this.L, aw = c.awareness, zEnd = -L / 2 + 0.12;
    const mk = (w, h, px, x, y, draw, accent = FUTURE_COLOR) => {
      const p = new HoloPanel({ width: w, height: h, px, color: accent });
      draw(p); p.mesh.position.set(x, y, zEnd); this.root.add(p.mesh); this.panels.push(p); return p;
    };
    if (aw) {
      mk(6.2, 3.0, 1300, 0, 4.9, (p) => p.drawBoard({
        kicker: 'Fenêtre 2046 → 2066 · message aux générations futures',
        title: aw.inspiring_message_2046_to_2066,
        paragraphs: [{ h: 'Ce que les visiteurs peuvent retenir', t: aw.awareness_messages.map((m) => '• ' + m).join('\n') }],
      }), 0xffffff);
      mk(2.6, 2.8, 760, -4.9, 2.2, (p) => p.drawBoard({ kicker: 'Encore à résoudre', title: 'Problèmes restants', paragraphs: [{ t: aw.remaining_problems.map((m) => '• ' + m).join('\n') }] }), FUTURE_COLOR);
      mk(2.6, 2.8, 760, 4.9, 2.2, (p) => p.drawBoard({ kicker: 'Dès aujourd’hui', title: 'Ce que chacun peut faire', paragraphs: [{ t: aw.actions_today.map((m) => '• ' + m).join('\n') }] }), c.style.color);
    } else {
      mk(6, 2, 1200, 0, 4.9, (p) => p.drawBoard({ kicker: 'Données manquantes', title: 'awareness.json ne contient pas d’entrée pour cette capsule.', paragraphs: [] }));
    }
    // portal home
    const portal = createPortal({ radius: 1.4, color: c.style.color, tube: 0.05 });
    portal.position.set(0, 1.6, -L / 2 + 0.4);
    this.root.add(portal); this.portal = portal;
    const lab = makeTextSprite('Retour au hall des capsules', { height: 0.2, color: '#ffffff' });
    lab.position.set(0, 3.17, -L / 2 + 0.9); this.root.add(lab);
    this.app.picker.register(portal.userData.membrane, {
      kind: 'portal', label: 'Retour au hall', maxDistance: 10,
      onHover: (v) => { portal.userData.mem.uniforms.uIntensity.value = v ? 1.2 : 0.7; },
      onSelect: () => this.app.returnToHall(),
    });
    portal.userData.mem.uniforms.uIntensity.value = 0.7;
  }

  _buildAtmosphere() {
    const c = this.capsule, at = c.style.atmosphere, L = this.L;
    this.dust = new DustField({ count: 420, size: [W - 1, H, L - 1], color: c.style.accent, pointSize: at === 'clinic' ? 0.09 : 0.05, opacity: 0.6, speed: at === 'biosphere' ? 0.25 : 0.1 });
    this.root.add(this.dust.points);
    if (at === 'observatory') {
      const stars = makeStars(900, 3.2, 0xe3d9ff); stars.material.size = 0.05; stars.position.set(0, H - 0.6, 0); stars.scale.set(2, 0.15, L / 6); this.root.add(stars);
      const planet = new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 24), new THREE.MeshStandardMaterial({ color: 0x6d5ac8, emissive: 0x2a1a6a, emissiveIntensity: 0.8, roughness: 0.6 }));
      planet.position.set(-2.5, H - 1.6, 0); this.root.add(planet);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.6, 64), new THREE.MeshBasicMaterial({ color: 0xcbb8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.5 }));
      ring.rotation.x = 1.2; ring.position.copy(planet.position); this.root.add(ring); this.spinner = planet;
    } else if (at === 'biosphere') {
      for (let i = 0; i < 26; i++) {
        const h = 1 + Math.random() * 3;
        const v = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, h, 4), new THREE.MeshBasicMaterial({ color: 0x8dff7a, transparent: true, opacity: 0.6, toneMapped: false }));
        const side = Math.random() < 0.5 ? -1 : 1;
        v.position.set(side * (W / 2 - 0.3), H - h / 2, (Math.random() - 0.5) * (L - 2)); this.root.add(v);
      }
    } else if (at === 'agora') {
      [2, 3.2].forEach((rr) => { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false })); t.rotation.x = Math.PI / 2; t.position.set(0, H - 0.4, 0); this.root.add(t); });
    } else if (at === 'datacenter' || at === 'city' || at === 'archive' || at === 'clinic') {
      // floating ceiling rings in the accent colour
      for (let z = -L / 2 + 4; z < L / 2 - 2; z += 7) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.02, 6, 64), new THREE.MeshBasicMaterial({ color: c.style.accent, toneMapped: false, transparent: true, opacity: 0.7 }));
        t.rotation.x = Math.PI / 2; t.position.set(0, H - 0.5, z); this.root.add(t);
      }
    }
  }

  enter() {
    const s = this.app.scene, c = this.capsule;
    s.background = new THREE.Color(c.style.fog);
    s.fog = new THREE.Fog(c.style.fog, 8, this.L + 8);
    this.app.rig.setFov(62);
    const start = new THREE.Vector3(0, 1.65, this.L / 2 - 1.2);
    this.app.rig.setPose(start, new THREE.Vector3(0, 2.6, 0));
  }

  /** Spawn already focused on an exhibit (from the hall frieze or the guide). */
  stationById(id) { return this.stations.find((s) => s.exhibit.id === id); }

  /** Frames the story panel (hero) with the exhibit model beside it, above the dock. */
  focusPose(st) {
    const panel = st.panel.mesh;
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(panel.quaternion);
    const toPed = st.ped.position.clone().setY(panel.position.y).sub(panel.position);
    const cam = this.app.rig.camera;
    if (cam.aspect < 1) {
      // portrait screens: centre the panel and step back until its width fits
      const halfH = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect);
      const dist = Math.max(2.2, 0.92 / Math.tan(halfH));
      const pos = panel.position.clone().addScaledVector(normal, dist); pos.y = 1.62;
      const look = panel.position.clone(); look.y = 1.45;
      return { pos, look };
    }
    const look = panel.position.clone().addScaledVector(toPed, 0.24); look.y = 1.5;
    const pos = panel.position.clone().addScaledVector(normal, 2.2).addScaledVector(toPed.clone().normalize(), 0.3);
    pos.y = 1.62;
    return { pos, look };
  }

  async focus(st, step = 0) {
    if (this.focused === st) return;
    if (this.focused) this._unfocusVisual(this.focused);
    else this.returnPose = { pos: this.app.rig.position.clone(), yaw: this.app.rig.yaw, pitch: this.app.rig.pitch };
    this.focused = st;
    this.app.controls.exitLock();
    this.app.audio?.select();
    const { pos, look } = this.focusPose(st);
    this.app.ui.showExhibit(st.exhibit, this);
    this.setStep(step, { silent: true });
    tween({ duration: 0.8, easing: ease.outCubic, onUpdate: (k) => { st.focus = k; } });
    await this.app.rig.flyTo(pos, look, { duration: this.app.reducedMotion ? 0.01 : 1.4 });
    this.app.rig.cinematic = true; // keep the visitor in focus until they leave it
  }

  setStep(i, { silent = false } = {}) {
    const st = this.focused; if (!st) return;
    i = THREE.MathUtils.clamp(i, 0, STORY_STEPS.length - 1);
    st.step = i;
    // brief hologram flicker on page change
    if (!silent && !this.app.reducedMotion) tween({ duration: 0.35, onUpdate: (k) => { st.panel.material.opacity = 0.35 + 0.65 * k; } });
    st.panel.drawExhibit({ exhibit: st.exhibit, stepIndex: i, steps: STORY_STEPS });
    this.app.ui.updateExhibitStep(i);
    if (!silent) this.app.audio?.tick();
  }

  _unfocusVisual(st) {
    st.step = -1;
    st.panel.drawExhibit({ exhibit: st.exhibit, stepIndex: -1, steps: STORY_STEPS });
    tween({ duration: 0.6, onUpdate: (k) => { st.focus = 1 - k; } });
  }

  async unfocus() {
    const st = this.focused; if (!st) return;
    this.focused = null;
    this.app.narrator.stop();
    this.app.ui.hideExhibit();
    this._unfocusVisual(st);
    const rp = this.returnPose;
    this.app.rig.cinematic = false;
    if (rp) {
      const look = rp.pos.clone().add(new THREE.Vector3(-Math.sin(rp.yaw), Math.tan(rp.pitch), -Math.cos(rp.yaw)));
      await this.app.rig.flyTo(rp.pos, look, { duration: this.app.reducedMotion ? 0.01 : 1.0 });
    }
    this.app.rig.cinematic = false;
  }

  /** Guided navigation: next/previous exhibit in chronological order. */
  focusRelative(delta) {
    const cur = this.focused ? this.focused.index : delta > 0 ? -1 : this.stations.length;
    const next = this.stations[cur + delta];
    if (next) this.focus(next);
  }

  update(dt) {
    this.time += dt; const t = this.time;
    this.wallMat.uniforms.uTime.value = t;
    const cam = this.app.rig.position;
    // proximity: the nearest exhibit within reach that the visitor is facing
    let near = null, best = 4.0;
    const fwd = this.app.rig.forward(new THREE.Vector3());
    for (const st of this.stations) {
      const dx = st.ped.position.x - cam.x, dz = st.ped.position.z - cam.z, d = Math.hypot(dx, dz);
      const facing = (dx * fwd.x + dz * fwd.z) / (d || 1);
      if (d < best && facing > -0.15) { best = d; near = st; }
    }
    if (this.focused) near = null;
    if (near !== this.near) { this.near = near; if (near) this.app.audio?.hover(); this.app.ui.setNearHint(near ? near.exhibit : null); }
    for (const st of this.stations) {
      st.hoverTarget = st.pointed || st === this.near ? 1 : 0;
      st.hover += (st.hoverTarget - st.hover) * (1 - Math.exp(-8 * dt));
      const k = Math.max(st.hover, st.focus);
      const rm = this.app.reducedMotion ? 0.25 : 1;
      st.model.rotation.y += dt * (0.35 + k * 0.9) * rm;
      st.model.position.y = 1.5 + Math.sin(t * 1.4 + st.index) * 0.04 * rm + k * 0.12;
      st.model.scale.setScalar(0.95 + st.focus * 0.2);
      animateModel(st.model, t);
      st.glassMat.uniforms.uTime.value = t;
      st.glassMat.uniforms.uIntensity.value = 1.0 + st.hover * 1.4 - st.focus * 0.55;
      st.light.intensity = 6 + k * 14;
      if (st.step < 0) st.panel.material.opacity = 0.72 + k * 0.28;
    }
    this.portal.userData.update(t, 0);
    if (this.veil) this.veil.material.uniforms.uTime.value = t;
    if (this.spinner) this.spinner.rotation.y += dt * 0.2;
    this.dust.update(dt);
    // walking into the portal takes you home
    if (!this.leaving && Math.abs(cam.x) < 1.1 && cam.z < -this.L / 2 + 1.75) { this.leaving = true; this.app.returnToHall(); }
  }

  collide(p, rad) {
    const L = this.L;
    p.x = THREE.MathUtils.clamp(p.x, -W / 2 + 0.6, W / 2 - 0.6);
    p.z = THREE.MathUtils.clamp(p.z, -L / 2 + 1.2, L / 2 - 0.6);
    for (const c of this.colliders) {
      const dx = p.x - c.x, dz = p.z - c.z, dd = Math.hypot(dx, dz), m = c.r + rad;
      if (dd < m && dd > 1e-4) { p.x = c.x + (dx / dd) * m; p.z = c.z + (dz / dd) * m; }
    }
    p.y = 1.65;
    return p;
  }

  dispose() {
    this.panels.forEach((p) => p.dispose());
    disposeObject(this.root);
  }
}
