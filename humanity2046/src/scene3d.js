import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CameraRig } from './camera.js';
import { WarpTunnel } from './world/portals.js';
import { updateTweens, tween, ease, wait } from './utils/tween.js';

/**
 * Engine: renderer, post-processing, shared scene, camera rig, the single
 * requestAnimationFrame loop, world switching (with disposal) and the warp
 * transition between worlds.
 */

export const QUALITY = {
  high:     { pixelRatio: 2,    bloom: true,  bloomScale: 1 },
  balanced: { pixelRatio: 1.25, bloom: true,  bloomScale: 0.5 },
  low:      { pixelRatio: 1,    bloom: false, bloomScale: 0.5 },
};

export function detectWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export class Engine {
  constructor(container, { quality = 'balanced' } = {}) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('tabindex', '0');
    this.renderer.domElement.setAttribute('aria-label', 'Vue 3D du musée. Cliquez pour regarder librement, flèches ou WASD pour marcher.');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    pmrem.dispose();

    this.rig = new CameraRig(innerWidth / innerHeight);
    this.warp = new WarpTunnel();
    this.warpActive = false;

    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.rig.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.85, 0.55, 0.72);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.world = null;
    this.hooks = [];
    this.clock = new THREE.Clock();
    this.fps = { frames: 0, time: 0, value: 60 };
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  setQuality(name) {
    this.qualityName = name; this.quality = QUALITY[name] || QUALITY.balanced;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality.pixelRatio));
    this.bloom.enabled = this.quality.bloom;
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio?.(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.bloom.setSize(w * this.quality.bloomScale, h * this.quality.bloomScale);
    this.rig.camera.aspect = w / h; this.rig.camera.updateProjectionMatrix();
    this.warp.setAspect(w / h);
  }

  /** Replaces the current world, disposing every GPU resource of the old one. */
  setWorld(world, enterArgs) {
    if (this.world) { this.world.dispose(); }
    this.world = world;
    this.scene.add(world.root);
    world.enter?.(enterArgs);
  }

  onFrame(fn) { this.hooks.push(fn); }

  start() {
    const loop = () => {
      this._raf = requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.fps.frames++; this.fps.time += dt;
      if (this.fps.time >= 1) { this.fps.value = this.fps.frames / this.fps.time; this.fps.frames = 0; this.fps.time = 0; }
      updateTweens(dt);
      for (const h of this.hooks) h(dt);
      if (this.warpActive) {
        this.warp.update(dt);
        this.renderPass.scene = this.warp.scene; this.renderPass.camera = this.warp.camera;
      } else {
        this.world?.update?.(dt);
        this.renderPass.scene = this.scene; this.renderPass.camera = this.rig.camera;
      }
      if (this.quality.bloom) this.composer.render();
      else this.renderer.render(this.renderPass.scene, this.renderPass.camera);
    };
    loop();
  }

  /**
   * Warp transition: flash → light tunnel (old world disposed, new world built
   * and its shaders compiled while hidden) → flash → new world.
   */
  async transition({ color = 0x9ff3ff, makeWorld, enterArgs, ui, audio, reducedMotion = false, label = '', sub = '' }) {
    if (reducedMotion) {
      await ui.fade(1, 0.45);
      const w = makeWorld(); this.setWorld(w, enterArgs);
      await this._compile();
      await ui.fade(0, 0.6);
      return w;
    }
    audio?.whoosh(2.6, true);
    await ui.flash(1, 0.28, color);
    this.warp.setColor(color);
    this.warp.speed = 25;
    this.warpActive = true;
    ui.warpLabel(label, sub);
    ui.flash(0, 0.35, color);
    const accel = tween({ duration: 1.2, easing: ease.inCubic, onUpdate: (k) => { this.warp.speed = 25 + k * 170; } });
    await wait(0.45);
    // heavy work happens here, hidden behind the tunnel
    if (this.world) { this.world.dispose(); this.world = null; }
    const w = makeWorld();
    this.scene.add(w.root);
    w.enter?.(enterArgs);
    this.world = w;
    await this._compile();
    await accel;
    await wait(0.35);
    await ui.flash(1, 0.3, color);
    this.warpActive = false;
    ui.warpLabel('');
    this.renderPass.scene = this.scene; this.renderPass.camera = this.rig.camera;
    tween({ duration: 0.9, onUpdate: (k) => { this.warp.speed = 195 * (1 - k); } });
    ui.flash(0, 0.8, color);
    return w;
  }

  async _compile() {
    try {
      if (this.renderer.compileAsync) await this.renderer.compileAsync(this.scene, this.rig.camera);
      else this.renderer.compile(this.scene, this.rig.camera);
    } catch (e) { console.warn('[engine] shader precompile skipped', e); }
  }
}
