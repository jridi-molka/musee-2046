import * as THREE from 'three';
import { fresnelMaterial, buildCapsuleIcon } from './models.js';
import { HoloPanel } from '../ui/holoPanel.js';
import { Burst } from '../effects/particles.js';
import { tween, ease } from '../utils/tween.js';
import { disposeObject } from '../utils/dispose.js';

/**
 * A capsule pod in the main hall: stepped pedestal, glass capsule with a
 * floating emblem, orbiting rings, a light column and a holographic label.
 * Hover/approach → highlight + preview. Activate → the pod opens and becomes
 * a portal the camera dives into.
 */
export class CapsulePod {
  constructor(capsule, { reducedMotion = false } = {}) {
    this.capsule = capsule;
    this.color = new THREE.Color(capsule.style.color);
    this.group = new THREE.Group();
    this.hover = 0; this.hoverTarget = 0;
    this.activation = 0;
    this.reducedMotion = reducedMotion;
    this.bursts = [];
    this._build();
  }

  _build() {
    const g = this.group, col = this.capsule.style.color;
    // stepped pedestal
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x0b1424, metalness: 0.75, roughness: 0.28 });
    [[1.9, 0.18, 0], [1.55, 0.18, 0.18], [1.2, 0.18, 0.36]].forEach(([r, h, y]) => {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.06, h, 48), stepMat);
      s.position.y = y + h / 2; g.add(s);
      const edge = new THREE.Mesh(new THREE.TorusGeometry(r + 0.01, 0.012, 6, 96), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
      edge.rotation.x = Math.PI / 2; edge.position.y = y + h; g.add(edge);
    });
    // glass pod (two halves so it can open)
    this.glassMat = fresnelMaterial(col, { opacity: 0.75, intensity: 1.3 });
    this.top = new THREE.Mesh(new THREE.CapsuleGeometry(0.85, 1.4, 10, 32).translate(0, 0, 0), this.glassMat);
    this.top.position.y = 0.54 + 0.85 + 0.7;
    g.add(this.top);
    // inner beam
    this.beamMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 7.5, 32, 1, true), this.beamMat);
    this.beam.position.y = 0.54 + 3.75; g.add(this.beam);
    // emblem
    this.icon = buildCapsuleIcon(this.capsule.style.icon, col);
    this.icon.position.y = 2.1; this.icon.scale.setScalar(1.15); g.add(this.icon);
    // orbit rings
    this.rings = [0, 1, 2].map((i) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(1.15 + i * 0.18, 0.012, 8, 120), new THREE.MeshBasicMaterial({ color: i === 1 ? 0xffffff : col, transparent: true, opacity: 0.8, toneMapped: false }));
      r.position.y = 2.1; r.rotation.x = Math.PI / 2 + (i - 1) * 0.35; g.add(r); return r;
    });
    // number plate on the pedestal
    this.light = new THREE.PointLight(col, 14, 9, 2); this.light.position.y = 2.2; g.add(this.light);

    // floating label
    this.label = new HoloPanel({ width: 2.6, height: 0.9, px: 640, color: col });
    const c = this.capsule;
    this.label.drawLabel({ kicker: `Capsule ${c.n} · ${c.tagline}`, title: c.name, sub: `${c.realCount} réalisation(s) réelle(s) · ${c.futureCount} scénario(s) futur(s)` });
    this.label.mesh.position.y = 4.6; g.add(this.label.mesh);

    // preview board (shown on hover)
    this.preview = new HoloPanel({ width: 2.4, height: 1.7, px: 760, color: col });
    const yr = c.yearRange ? `${c.yearRange[0]} → ${c.yearRange[1]}` : 'aucune donnée';
    this.preview.drawBoard({
      kicker: `Aperçu · ${c.exhibits.length} vitrines · ${yr}`,
      title: c.question,
      paragraphs: [
        { h: 'Dans la capsule', t: c.exhibits.map((e) => `${e.isFuture ? '≈' : ''}${e.year} · ${e.title}`).join('\n') },
        { t: 'Cliquez (ou Entrée) pour entrer dans la capsule.' },
      ],
    });
    this.preview.mesh.position.set(0, 2.4, 0); this.preview.material.opacity = 0; this.preview.mesh.visible = false;
    g.add(this.preview.mesh);

    // invisible hit volume
    this.hit = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 4.6, 16), new THREE.MeshBasicMaterial({ visible: false }));
    this.hit.position.y = 2.3; g.add(this.hit);
  }

  /** Called every frame. `camPos` used to billboard labels. */
  update(dt, t, camPos) {
    this.hover += (this.hoverTarget - this.hover) * (1 - Math.exp(-8 * dt));
    const h = this.hover, a = this.activation;
    const spin = this.reducedMotion ? 0.2 : 1;
    this.icon.rotation.y += dt * (0.5 + h * 1.2 + a * 6) * spin;
    this.icon.position.y = 2.1 + Math.sin(t * 1.3 + this.capsule.n * 1.0) * 0.08 * spin + a * 0.6;
    this.rings.forEach((r, i) => {
      r.rotation.z += dt * (0.3 + i * 0.15 + h * 0.8 + a * 8) * (i % 2 ? -1 : 1) * spin;
      r.scale.setScalar(1 + h * 0.08 + a * (0.6 + i * 0.3));
    });
    this.glassMat.uniforms.uTime.value = t;
    this.glassMat.uniforms.uIntensity.value = 1.3 + h * 1.2 + a * 3;
    this.beamMat.opacity = 0.14 + h * 0.18 + a * 0.6;
    this.beam.scale.set(1 + a * 0.8, 1, 1 + a * 0.8);
    this.light.intensity = 14 + h * 16 + a * 80;
    this.top.position.y = 2.09 + a * 2.2;

    // billboard labels toward camera (Y axis only)
    const look = (m) => { const wp = m.getWorldPosition(new THREE.Vector3()); m.rotation.y = Math.atan2(camPos.x - wp.x, camPos.z - wp.z) - this.group.rotation.y; };
    look(this.label.mesh);
    if (this.preview.mesh.visible || h > 0.01) {
      // place the preview on the camera side, offset to the right of the pod
      const toCam = new THREE.Vector3(camPos.x - this.group.position.x, 0, camPos.z - this.group.position.z).normalize();
      const right = new THREE.Vector3(toCam.z, 0, -toCam.x);
      this.preview.mesh.position.set(right.x * 2.6 + toCam.x * 0.6, 2.5, right.z * 2.6 + toCam.z * 0.6);
      look(this.preview.mesh);
    }
    this.preview.mesh.visible = h > 0.02;
    this.preview.material.opacity = Math.min(1, h * 1.2);
    this.preview.mesh.scale.setScalar(0.85 + h * 0.15);
    this.bursts = this.bursts.filter((b) => { const alive = b.update(dt); if (!alive) disposeObject(b.points); return alive; });
  }

  setHover(v) { this.hoverTarget = v ? 1 : 0; }

  /** Opening animation; resolves when the pod has become a portal. */
  activate(duration = 1.4) {
    this.hoverTarget = 0;
    const b = new Burst({ count: 450, color: this.capsule.style.accent, origin: new THREE.Vector3(0, 2.1, 0), speed: 3, life: 2, size: 0.06 });
    this.group.add(b.points); this.bursts.push(b);
    return tween({ duration, easing: ease.inOutCubic, onUpdate: (k) => { this.activation = k; } });
  }

  reset() { this.activation = 0; }

  dispose() { this.label.dispose(); this.preview.dispose(); disposeObject(this.group); }
}
