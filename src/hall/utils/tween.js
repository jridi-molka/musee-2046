/** Tiny tween engine driven by the main animation loop (no dependency). */
export const ease = {
  linear: (t) => t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  inExpo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
};

const active = new Set();

/**
 * tween({ duration, ease, onUpdate(t), onComplete }) → Promise
 * duration in seconds. Returns a promise with a .cancel() method.
 */
export function tween({ duration = 1, easing = ease.inOutCubic, onUpdate, onComplete, delay = 0 }) {
  let resolveFn;
  const p = new Promise((r) => (resolveFn = r));
  const t = { elapsed: -delay, duration: Math.max(duration, 0.0001), easing, onUpdate, onComplete, resolve: resolveFn, done: false };
  active.add(t);
  p.cancel = () => { t.done = true; active.delete(t); resolveFn(false); };
  return p;
}

export function updateTweens(dt) {
  for (const t of active) {
    t.elapsed += dt;
    if (t.elapsed < 0) continue;
    const k = Math.min(t.elapsed / t.duration, 1);
    t.onUpdate?.(t.easing(k), k);
    if (k >= 1) {
      active.delete(t);
      t.done = true;
      t.onComplete?.();
      t.resolve(true);
    }
  }
}

export function cancelAllTweens() {
  for (const t of active) t.resolve(false);
  active.clear();
}

export const wait = (s) => tween({ duration: s });
