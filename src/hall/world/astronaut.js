import * as THREE from 'three';

/**
 * Procedural explorer in a white EVA-style suit, with a jointed skeleton so it
 * can walk, hesitate and reach toward the portal. Built from primitives: no
 * external model, no licence issue, ~60 draw calls.
 */
export function createAstronaut() {
  const suit = new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.62, metalness: 0.05 });
  const suitDark = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.7, metalness: 0.1 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.5, metalness: 0.4 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x0b1626, roughness: 0.05, metalness: 1.0, envMapIntensity: 2.2 });
  const glowCyan = new THREE.MeshBasicMaterial({ color: 0x7ff3ff, toneMapped: false });
  const glowRed = new THREE.MeshBasicMaterial({ color: 0xff5a6a, toneMapped: false });

  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.95; root.add(hips);

  // torso
  const torso = new THREE.Group(); hips.add(torso);
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 6, 16), suit);
  chest.scale.set(1.12, 1, 0.82); chest.position.y = 0.34; torso.add(chest);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 10, 24), suitDark); belt.rotation.x = Math.PI / 2; belt.scale.set(1.15, 0.85, 1); belt.position.y = 0.08; torso.add(belt);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.07), trim); panel.position.set(0, 0.36, 0.2); torso.add(panel);
  [[-0.06, 0x7ff3ff], [0, 0xff5a6a], [0.06, 0x7ff3ff]].forEach(([x, c]) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), c === 0xff5a6a ? glowRed : glowCyan); l.position.set(x, 0.38, 0.24); torso.add(l);
  });
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.24), suit); pack.position.set(0, 0.4, -0.27); torso.add(pack);
  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.44, 12), suitDark); packTop.rotation.z = Math.PI / 2; packTop.position.set(0, 0.7, -0.27); torso.add(packTop);
  const packLight = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.01), glowCyan); packLight.position.set(0, 0.25, -0.395); torso.add(packLight);

  // helmet
  const neck = new THREE.Group(); neck.position.y = 0.72; torso.add(neck);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 10, 24), suitDark); collar.rotation.x = Math.PI / 2; neck.add(collar);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 32, 24), suit); helmet.position.y = 0.17; neck.add(helmet);
  const vis = new THREE.Mesh(new THREE.SphereGeometry(0.205, 32, 20, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.22, Math.PI * 0.42), visor);
  vis.position.set(0, 0.17, 0.035); neck.add(vis);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 12), glowCyan); lamp.rotation.x = Math.PI / 2; lamp.position.set(0.17, 0.3, 0.1); neck.add(lamp);

  // limbs
  const limb = (r, len, mat) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), mat); m.position.y = -len / 2 - r * 0.4; return m; };
  const makeArm = (side) => {
    const shoulder = new THREE.Group(); shoulder.position.set(0.33 * side, 0.55, 0); torso.add(shoulder);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), suit); shoulder.add(pad);
    shoulder.add(limb(0.075, 0.22, suit));
    const elbow = new THREE.Group(); elbow.position.y = -0.33; shoulder.add(elbow);
    elbow.add(limb(0.068, 0.2, suit));
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.02, 8, 16), suitDark); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.3; elbow.add(cuff);
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), suitDark); glove.scale.set(0.9, 1.15, 0.7); glove.position.y = -0.38; elbow.add(glove);
    return { shoulder, elbow };
  };
  const makeLeg = (side) => {
    const hip = new THREE.Group(); hip.position.set(0.13 * side, 0, 0); hips.add(hip);
    hip.add(limb(0.095, 0.3, suit));
    const knee = new THREE.Group(); knee.position.y = -0.44; hip.add(knee);
    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), suitDark); kneePad.position.z = 0.03; knee.add(kneePad);
    knee.add(limb(0.085, 0.27, suit));
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.11, 0.3), suitDark); boot.position.set(0, -0.43, 0.05); knee.add(boot);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.31), trim); sole.position.set(0, -0.49, 0.05); knee.add(sole);
    return { hip, knee };
  };
  const armL = makeArm(-1), armR = makeArm(1), legL = makeLeg(-1), legR = makeLeg(1);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });

  const rig = { root, hips, torso, neck, armL, armR, legL, legR };
  let phase = 0;

  /** speed: 0 idle → 1 walking; reach: 0..1 right arm toward portal. */
  rig.animate = (dt, { speed = 1, reach = 0, t = 0 } = {}) => {
    phase += dt * 5.2 * speed;
    const s = Math.sin(phase), c = Math.cos(phase);
    const w = speed;
    legL.hip.rotation.x = s * 0.5 * w; legR.hip.rotation.x = -s * 0.5 * w;
    legL.knee.rotation.x = Math.max(0, -c) * 0.8 * w; legR.knee.rotation.x = Math.max(0, c) * 0.8 * w;
    armL.shoulder.rotation.x = -s * 0.4 * w; armL.elbow.rotation.x = -0.3 - 0.2 * w;
    armR.shoulder.rotation.x = s * 0.4 * w * (1 - reach) - reach * 1.35;
    armR.shoulder.rotation.z = reach * 0.15;
    armR.elbow.rotation.x = (-0.3 - 0.2 * w) * (1 - reach);
    hips.position.y = 0.95 + Math.abs(s) * 0.04 * w + Math.sin(t * 1.3) * 0.01 * (1 - w);
    torso.rotation.y = s * 0.06 * w;
    torso.rotation.x = 0.05 * w;
    neck.rotation.y = -s * 0.04 * w;
  };
  rig.animate(0, { speed: 0 });
  return rig;
}
