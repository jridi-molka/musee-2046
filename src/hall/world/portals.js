import * as THREE from 'three';
import { dotTexture } from '../effects/particles.js';

/**
 * Portals and the warp tunnel used between worlds.
 *  - createPortal(): luminous ring with a swirling energy membrane.
 *  - WarpTunnel: self-contained scene of light streaks rushing past the camera,
 *    rendered while one world is disposed and the next is built.
 */

const membraneShader = {
  uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x5ad8ff) }, uIntensity: { value: 0.6 }, uOpen: { value: 1 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform float uTime; uniform vec3 uColor; uniform float uIntensity; uniform float uOpen;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
    void main(){
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p); if (r > 1.0) discard;
      float a = atan(p.y, p.x);
      float swirl = a + r * 4.0 - uTime * 1.2;
      float n = noise(vec2(swirl * 2.0, r * 6.0 - uTime * 2.0));
      float rings = 0.5 + 0.5 * sin(r * 24.0 - uTime * 5.0);
      float core = smoothstep(0.9, 0.0, r);
      float edge = smoothstep(0.55, 1.0, r);
      vec3 col = uColor * (0.4 + n * 0.9) * (0.6 + rings * 0.4) + vec3(1.0) * pow(core, 3.0) * 0.8;
      float alpha = (core * 0.55 + edge * 0.6 * n) * uIntensity * uOpen;
      gl_FragColor = vec4(col * uIntensity * 1.6, alpha);
    }`,
};

export function createPortal({ radius = 2, color = 0x5ad8ff, tube = 0.07 } = {}) {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x0b1a2a, emissive: color, emissiveIntensity: 2.2, metalness: 0.8, roughness: 0.25 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 24, 160), ringMat);
  g.add(ring);
  const outer = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.08, tube * 0.35, 12, 160), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, toneMapped: false }));
  g.add(outer);
  // segmented outer arc details
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    s.position.set(Math.cos(a) * radius * 1.16, Math.sin(a) * radius * 1.16, 0);
    s.rotation.z = a + Math.PI / 2;
    g.add(s);
  }
  const mem = new THREE.ShaderMaterial({ ...membraneShader, uniforms: THREE.UniformsUtils.clone(membraneShader.uniforms), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  mem.uniforms.uColor.value.set(color);
  const membrane = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.98, 64), mem);
  g.add(membrane);
  const light = new THREE.PointLight(color, 30, radius * 7, 2);
  g.add(light);
  g.userData = { ring, ringMat, membrane, mem, light, outer };
  g.userData.update = (t, k = 1) => {
    mem.uniforms.uTime.value = t;
    outer.rotation.z = t * 0.2;
    ringMat.emissiveIntensity = 1.8 + Math.sin(t * 2) * 0.3 + k;
  };
  return g;
}

export class WarpTunnel {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x01030a);
    this.camera = new THREE.PerspectiveCamera(80, 1, 0.1, 400);
    this.count = 900;
    const geo = new THREE.BoxGeometry(0.03, 0.03, 1);
    this.mat = new THREE.MeshBasicMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.9, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, this.count);
    this.mesh.frustumCulled = false;
    this.data = [];
    const dummy = new THREE.Object3D();
    const colors = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 7;
      this.data.push({ a, r, z: -Math.random() * 220, s: 0.6 + Math.random() * 0.8 });
      dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, 0); dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
      const w = Math.random();
      colors.set(w > 0.85 ? [1, 1, 1] : [1, 1, 1], i * 3);
    }
    this.scene.add(this.mesh);
    // glowing core at the end of the tunnel
    this.core = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: 0xaef6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.core.position.z = -120; this.core.scale.setScalar(60);
    this.scene.add(this.core);
    // faint tunnel walls
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0x1a4f8a, wireframe: true, transparent: true, opacity: 0.12 });
    this.tube = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 260, 24, 26, true), tubeMat);
    this.tube.rotation.x = Math.PI / 2; this.tube.position.z = -120;
    this.scene.add(this.tube);
    this.speed = 0; this.t = 0;
    this._dummy = dummy;
  }
  setColor(c) {
    this.mat.color.set(c).lerp(new THREE.Color(0xffffff), 0.25);
    this.core.material.color.set(c).lerp(new THREE.Color(0xffffff), 0.5);
    this.tube.material.color.set(c);
  }
  setAspect(a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }
  update(dt) {
    this.t += dt;
    const d = this._dummy;
    const stretch = 1 + this.speed * 0.18;
    for (let i = 0; i < this.count; i++) {
      const p = this.data[i];
      p.z += this.speed * p.s * dt;
      if (p.z > 5) p.z -= 225;
      const a = p.a + this.t * 0.15;
      d.position.set(Math.cos(a) * p.r, Math.sin(a) * p.r, p.z);
      d.scale.set(1, 1, stretch * p.s);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.tube.rotation.y += dt * 0.3;
    this.camera.rotation.z += dt * 0.08 * (this.speed / 60);
    this.core.scale.setScalar(50 + Math.sin(this.t * 6) * 4 + this.speed * 0.4);
  }
}
