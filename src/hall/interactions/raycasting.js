import * as THREE from 'three';

/**
 * Registry of interactive objects + raycast picking.
 * register(object3D, { kind, data, maxDistance, onHover(bool), onSelect() })
 * Hover is evaluated every frame from the pointer (or screen centre when the
 * pointer is locked), so approaching an object with the crosshair highlights it.
 */
export class Picker {
  constructor(camera) {
    this.camera = camera;
    this.ray = new THREE.Raycaster();
    this.items = new Map(); // hit-mesh → entry
    this.targets = [];
    this.hovered = null;
  }

  register(hitObject, entry) {
    entry.object = hitObject;
    entry.maxDistance ??= 14;
    hitObject.traverse((o) => { if (o.isMesh) { this.items.set(o, entry); this.targets.push(o); } });
    return entry;
  }

  clear() {
    if (this.hovered) this.hovered.onHover?.(false);
    this.hovered = null; this.items.clear(); this.targets = [];
  }

  pick(ndc) {
    this.ray.setFromCamera(ndc, this.camera);
    const hits = this.ray.intersectObjects(this.targets, false);
    for (const h of hits) {
      const e = this.items.get(h.object);
      if (!e || e.enabled === false) continue;
      if (h.distance > e.maxDistance) return null;
      return e;
    }
    return null;
  }

  updateHover(ndc, enabled = true) {
    const e = enabled ? this.pick(ndc) : null;
    if (e !== this.hovered) {
      this.hovered?.onHover?.(false);
      this.hovered = e;
      e?.onHover?.(true);
    }
    return e;
  }

  select(ndc) {
    const e = this.pick(ndc);
    if (e) { e.onSelect?.(); return true; }
    return false;
  }
}
