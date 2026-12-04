import * as THREE from 'three';

let dotTex = null;
/** Soft round sprite texture shared by all particle systems. */
export function dotTexture() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

/**
 * Floating dust / energy motes in a box. update(dt) makes them drift upward and
 * wrap. Cheap: a single Points draw call.
 */
export class DustField {
  constructor({ count = 600, size = [20, 8, 20], center = new THREE.Vector3(), color = 0x7fd8ff, pointSize = 0.06, opacity = 0.7, speed = 0.15 } = {}) {
    this.size = size; this.center = center; this.speed = speed;
    const pos = new Float32Array(count * 3);
    this.seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * size[0];
      pos[i * 3 + 1] = Math.random() * size[1];
      pos[i * 3 + 2] = (Math.random() - 0.5) * size[2];
      this.seeds[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: pointSize, map: dotTexture(), color, transparent: true, opacity,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.position.copy(center);
    this.points.frustumCulled = false;
    this.t = 0;
  }
  update(dt) {
    this.t += dt;
    const a = this.points.geometry.attributes.position;
    const arr = a.array; const [sx, sy] = this.size;
    for (let i = 0; i < arr.length / 3; i++) {
      arr[i * 3 + 1] += dt * this.speed * (0.4 + (this.seeds[i] % 1));
      arr[i * 3] += Math.sin(this.t * 0.5 + this.seeds[i]) * dt * 0.05;
      if (arr[i * 3 + 1] > sy) arr[i * 3 + 1] = 0;
      if (Math.abs(arr[i * 3]) > sx / 2) arr[i * 3] *= -0.98;
    }
    a.needsUpdate = true;
  }
}

/** Static star field on a large sphere shell. */
export function makeStars(count = 2500, radius = 300, color = 0xcfe6ff) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
    const r = radius * (0.7 + Math.random() * 0.3);
    const s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(th), r * u, r * s * Math.sin(th)], i * 3);
    c.set(color).multiplyScalar(0.4 + Math.random() * 0.6);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 1.2, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

/**
 * Burst of particles that fly outward then fade (portal activation, capsule opening).
 */
export class Burst {
  constructor({ count = 400, color = 0x9ff3ff, origin = new THREE.Vector3(), speed = 4, life = 1.6, size = 0.08 }) {
    this.life = life; this.age = 0;
    const pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos.set([origin.x, origin.y, origin.z], i * 3);
      const v = new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.3 + Math.random()));
      this.vel.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mat = new THREE.PointsMaterial({ size, map: dotTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
  }
  update(dt) {
    this.age += dt;
    const a = this.points.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i++) { a[i] += this.vel[i] * dt; this.vel[i] *= 0.985; }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.mat.opacity = Math.max(0, 1 - this.age / this.life);
    return this.age < this.life;
  }
}
