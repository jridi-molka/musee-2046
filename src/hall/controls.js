import * as THREE from 'three';

/**
 * Input layer: keyboard (WASD / arrows / ZQSD on AZERTY via physical codes),
 * mouse look (drag, or pointer lock for full mouse-look), and touch
 * (left virtual joystick to walk, right side drag to look, tap to select).
 *
 * It only produces intentions (move vector, look deltas, select events); the
 * world decides what is walkable through its `collide()` function.
 */
export class Controls {
  constructor(rig, dom, { onSelect, onHoverMove, onLockChange } = {}) {
    this.rig = rig; this.dom = dom;
    this.enabled = false;
    this.keys = new Set();
    this.locked = false;
    this.lookSpeed = 0.0022;
    this.moveSpeed = 3.2;
    this.onSelect = onSelect; this.onHoverMove = onHoverMove; this.onLockChange = onLockChange;
    this.pointer = new THREE.Vector2(0, 0); // NDC of mouse (or 0,0 when locked)
    this.drag = null;
    this.joy = { active: false, id: null, x: 0, y: 0, ox: 0, oy: 0 };
    this.lookTouch = null;
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this._bind();
  }

  _bind() {
    const d = this.dom;
    this._kd = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      const moveKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
      // Arrow keys move only when focus is on the 3D canvas or body, so they still work inside UI lists.
      const onUI = e.target.closest?.('button, [role="dialog"], nav, .ui-panel');
      if (moveKeys.includes(e.code) && !(onUI && e.code.startsWith('Arrow'))) {
        this.keys.add(e.code);
        if (this.enabled && e.code.startsWith('Arrow')) e.preventDefault();
      }
    };
    this._ku = (e) => this.keys.delete(e.code);
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);
    window.addEventListener('blur', () => this.keys.clear());

    d.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (this.locked) {
        if (this.enabled && !this.rig.cinematic) this._look(e.movementX, e.movementY);
        return;
      }
      const r = d.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.onHoverMove?.();
      if (this.drag && (e.buttons & 1)) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        this.drag.moved += Math.abs(dx) + Math.abs(dy);
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        if (this.enabled && !this.rig.cinematic) this._look(-dx * 1.4, -dy * 1.4, true);
      }
    });
    d.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      const wasClick = this.drag && this.drag.moved < 6;
      this.drag = null;
      if (!wasClick || !this.enabled) return;
      const handled = this.onSelect?.(this.locked ? new THREE.Vector2(0, 0) : this.pointer.clone());
      // Clicking empty space enters full mouse-look (pointer lock) on desktop.
      if (!handled && !this.locked && !this.isTouch && this.allowLock) d.requestPointerLock?.();
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === d;
      if (this.locked) this.pointer.set(0, 0);
      this.onLockChange?.(this.locked);
    });

    // --- touch -----------------------------------------------------------
    d.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (t.clientX < window.innerWidth * 0.4 && !this.joy.active) {
          Object.assign(this.joy, { active: true, id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 });
          this.onJoystick?.(true, t.clientX, t.clientY, 0, 0);
        } else if (!this.lookTouch) {
          this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t0: performance.now() };
        }
      }
    }, { passive: true });
    d.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) {
          const dx = t.clientX - this.joy.ox, dy = t.clientY - this.joy.oy;
          const m = Math.min(1, Math.hypot(dx, dy) / 55);
          const a = Math.atan2(dy, dx);
          this.joy.x = Math.cos(a) * m; this.joy.y = Math.sin(a) * m;
          this.onJoystick?.(true, this.joy.ox, this.joy.oy, this.joy.x, this.joy.y);
        } else if (this.lookTouch && t.identifier === this.lookTouch.id) {
          const dx = t.clientX - this.lookTouch.x, dy = t.clientY - this.lookTouch.y;
          this.lookTouch.x = t.clientX; this.lookTouch.y = t.clientY;
          if (this.enabled && !this.rig.cinematic) this._look(-dx * 2.2, -dy * 2.2, true);
        }
      }
    }, { passive: true });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.joy.active && t.identifier === this.joy.id) { this.joy.active = false; this.joy.x = this.joy.y = 0; this.onJoystick?.(false); }
        if (this.lookTouch && t.identifier === this.lookTouch.id) {
          const moved = Math.hypot(t.clientX - this.lookTouch.sx, t.clientY - this.lookTouch.sy);
          if (moved < 10 && performance.now() - this.lookTouch.t0 < 350 && this.enabled) {
            const r = d.getBoundingClientRect();
            this.onSelect?.(new THREE.Vector2(((t.clientX - r.left) / r.width) * 2 - 1, -((t.clientY - r.top) / r.height) * 2 + 1));
          }
          this.lookTouch = null;
        }
      }
    };
    d.addEventListener('touchend', end); d.addEventListener('touchcancel', end);
  }

  /** Pointer-lock deltas turn the view directly; drag callers pass negated deltas ("grab the scene"). */
  _look(dx, dy) {
    this.rig.yaw -= dx * this.lookSpeed;
    this.rig.pitch -= dy * this.lookSpeed;
    this.rig.pitch = THREE.MathUtils.clamp(this.rig.pitch, -1.2, 1.2);
  }

  exitLock() { if (this.locked) document.exitPointerLock?.(); }

  /** Integrates movement; `collide(pos, radius)` returns a corrected position. */
  update(dt, collide) {
    const rig = this.rig;
    if (!this.enabled || rig.cinematic) { rig.velocity.set(0, 0, 0); return; }
    const k = this.keys;
    let fx = 0, fz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz -= 1;
    if (k.has('KeyA')) fx -= 1;
    if (k.has('KeyD')) fx += 1;
    // Left/right arrows turn (comfortable for keyboard-only visitors); A/D strafe.
    if (k.has('ArrowLeft')) rig.yaw += 1.8 * dt;
    if (k.has('ArrowRight')) rig.yaw -= 1.8 * dt;
    if (this.joy.active) { fx += this.joy.x; fz += -this.joy.y; }
    const run = k.has('ShiftLeft') || k.has('ShiftRight') ? 1.7 : 1;
    const target = new THREE.Vector3();
    if (fx || fz) {
      const f = rig.forward(new THREE.Vector3()), r = rig.right(new THREE.Vector3());
      target.addScaledVector(f, fz).addScaledVector(r, fx);
      if (target.lengthSq() > 1) target.normalize();
      target.multiplyScalar(this.moveSpeed * run);
    }
    rig.velocity.lerp(target, 1 - Math.exp(-10 * dt));
    const next = rig.position.clone().addScaledVector(rig.velocity, dt);
    const fixed = collide ? collide(next, 0.35) : next;
    rig.position.copy(fixed);
    const sp = rig.velocity.length();
    rig.bob += sp * dt * 2.4;
    rig.apply(Math.min(sp / 3, 1) * (this.reducedMotion ? 0 : 1));
  }
}
