import * as THREE from 'three';
import { tween, ease } from './utils/tween.js';

/**
 * First-person camera rig: position + yaw/pitch, eye height, and cinematic
 * fly-to transitions that hand control back to the visitor afterwards.
 */
export class CameraRig {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.05, 900);
    this.camera.rotation.order = 'YXZ';
    this.yaw = 0; this.pitch = 0;
    this.eyeHeight = 1.65;
    this.position = new THREE.Vector3(0, this.eyeHeight, 0);
    this.velocity = new THREE.Vector3();
    this.bob = 0;
    this.cinematic = false; // when true, input is ignored and camera is driven by tweens
    this._flight = null;
  }

  setPose(pos, lookAt) {
    this.position.copy(pos);
    if (lookAt) this.lookAt(lookAt);
    this.apply();
  }

  lookAt(target) {
    const d = new THREE.Vector3().subVectors(target, this.position);
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  }

  apply(bobAmount = 0) {
    this.camera.position.copy(this.position);
    this.camera.position.y += Math.sin(this.bob) * 0.025 * bobAmount;
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  forward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  right(out = new THREE.Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  /** Smoothly flies to a pose. Yaw takes the shortest way round. Returns a promise. */
  flyTo(toPos, toLook, { duration = 1.6, easing = ease.inOutCubic, fov } = {}) {
    this._flight?.cancel?.();
    const fromPos = this.position.clone();
    const fromYaw = this.yaw, fromPitch = this.pitch, fromFov = this.camera.fov;
    const probe = new CameraRig(1); probe.position.copy(toPos); probe.lookAt(toLook);
    let dy = probe.yaw - fromYaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const toPitch = probe.pitch;
    this.cinematic = true;
    this._flight = tween({
      duration, easing,
      onUpdate: (k) => {
        this.position.lerpVectors(fromPos, toPos, k);
        this.yaw = fromYaw + dy * k;
        this.pitch = fromPitch + (toPitch - fromPitch) * k;
        if (fov) { this.camera.fov = fromFov + (fov - fromFov) * k; this.camera.updateProjectionMatrix(); }
        this.apply();
      },
    });
    return this._flight.then((ok) => { this.cinematic = false; return ok; });
  }

  setFov(f) { this.camera.fov = f; this.camera.updateProjectionMatrix(); }
}
