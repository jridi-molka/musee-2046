import * as THREE from 'three';
import { Engine, detectWebGL } from './scene3d.js';
import { Controls } from './controls.js';
import { Picker } from './interactions/raycasting.js';
import { Interface } from './ui/interface.js';
import { AudioEngine } from './audio/sfx.js';
import { Narrator } from './audio/narration.js';
import { loadContent } from './data/content.js';
import { IntroWorld } from './world/intro.js';
import { HallWorld } from './world/museum.js';
import { RoomWorld } from './world/rooms.js';
import { wait } from './utils/tween.js';

/**
 * Application bootstrap and journey orchestration:
 * Intro → Portal → Capsule hall → Capsule → Warp → Exhibition room →
 * Exhibit discovery → back to the hall.
 */
class App {
  constructor() {
    this.ui = new Interface(this);
    this.state = 'loading';
    this.busy = false;
    this.soundOn = true;
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const weak = (navigator.hardwareConcurrency || 4) <= 4 || matchMedia('(pointer: coarse)').matches;
    this.qualityName = weak ? 'balanced' : 'high';
  }

  async init() {
    this.ui.loading(0.1, 'Chargement des archives…');
    try {
      this.content = await loadContent();
    } catch (e) {
      console.error(e);
      this.ui.fatal('Les données du musée n’ont pas pu être chargées. Vérifiez que le site est servi par un serveur web (npm run dev) et que public/data contient les fichiers JSON.');
      return;
    }
    this.ui.buildTextMuseum(this.content);
    this.ui.buildGuide(this.content);
    this.ui.loading(0.45, 'Préparation de la scène 3D…');

    if (!detectWebGL()) {
      this.ui.fatal('Votre navigateur ne permet pas l’affichage 3D (WebGL). Toute l’exposition reste disponible en version texte.');
      return;
    }
    try {
      this.engine = new Engine(document.getElementById('app'), { quality: this.qualityName });
    } catch (e) {
      console.error(e);
      this.ui.fatal('Impossible d’initialiser la 3D sur cet appareil. La version texte reste disponible.');
      return;
    }
    this.scene = this.engine.scene;
    this.rig = this.engine.rig;
    this.picker = new Picker(this.rig.camera);
    this.audio = new AudioEngine();
    this.narrator = new Narrator();
    this._wireNarrator();
    this.controls = new Controls(this.rig, this.engine.renderer.domElement, {
      onSelect: (ndc) => this._select(ndc),
      onLockChange: (locked) => { this.ui.setLocked(locked); this._updateHint(); },
    });
    this.controls.onJoystick = (a, x, y, jx, jy) => this.ui.joystick(a, x, y, jx, jy);
    this.controls.reducedMotion = this.reducedMotion;
    this._bindKeys();

    // the intro world renders behind the start screen as a living backdrop
    this.engine.setWorld(new IntroWorld(this));
    this.engine.world.update(0.001);
    this.engine.world.paused = true;
    const origUpdate = this.engine.world.update.bind(this.engine.world);
    this.engine.world.update = (dt) => { if (!this.engine.world.paused) origUpdate(dt); else { this.engine.world.planet.rotation.y += dt * 0.01; } };

    this.engine.onFrame((dt) => this._frame(dt));
    this.engine.start();
    this.ui.loading(1, 'Prêt.');
    this.ui.syncSettings({ quality: this.qualityName, reducedMotion: this.reducedMotion, sound: this.soundOn });
    this.ui.setInfo(`Rendu : ${this.engine.renderer.capabilities.isWebGL2 ? 'WebGL 2' : 'WebGL 1'} · voix : ${this.narrator.providerName}`);
    await wait(0.3);
    this.state = 'start';
    this.ui.showStart(this.content);
    window.__museum = this; // handy for debugging and automated tests
  }

  // ------------------------------------------------------------------ journey
  async begin({ intro = true } = {}) {
    if (this.state !== 'start') return;
    if (this.soundOn) this.audio.start();
    this.ui.hideStart();
    if (intro && !this.reducedMotion) {
      this.state = 'intro';
      this.ui.showIntro(true);
      const w = this.engine.world; w.paused = false;
    } else {
      this.state = 'transition';
      await this._goHall({ label: 'HUMANITY 2046', sub: 'Hall des capsules' });
    }
  }

  onIntroCue(id) { this.ui.introCue(id); }
  onIntroFinished() { if (this.state === 'intro') this._goHall({ label: 'Bienvenue en 2046', sub: 'Hall des capsules' }); }
  skipIntro() { if (this.state === 'intro') this._goHall({ label: 'HUMANITY 2046', sub: 'Hall des capsules' }); }

  async replayIntro() {
    if (this.busy) return;
    this.busy = true; this.state = 'transition'; this._leaveInteractive();
    await this.engine.transition({ color: 0x9ff3ff, label: 'Retour au point de départ', sub: '2006', ui: this.ui, audio: this.audio, reducedMotion: this.reducedMotion,
      makeWorld: () => { this.picker.clear(); return new IntroWorld(this); } });
    this.ui.hideHud();
    this.state = 'intro'; this.busy = false;
    this.ui.showIntro(true);
  }

  async _goHall({ label, sub, from } = {}) {
    this.busy = true; this.state = 'transition';
    this.ui.showIntro(false);
    this._leaveInteractive();
    await this.engine.transition({
      color: 0x9ff3ff, label, sub, ui: this.ui, audio: this.audio, reducedMotion: this.reducedMotion, enterArgs: { from },
      makeWorld: () => { this.picker.clear(); return new HallWorld(this); },
    });
    this.audio.setMood(0.5, 1);
    this.state = 'hall'; this.busy = false;
    this.ui.setLocation('Musée HUMANITY 2046', 'Hall des capsules');
    this._enableInteractive();
  }

  /** Enter a capsule (optionally focusing one exhibit) from anywhere. */
  async enterCapsule(id, exhibitId = null) {
    if (this.busy) return;
    const capsule = this.content.capsules.find((c) => c.id === id);
    if (!capsule) return;
    // already in that room → just walk to the exhibit
    if (this.state === 'room' && this.engine.world.capsule.id === id) {
      if (exhibitId) this.engine.world.focus(this.engine.world.stationById(exhibitId));
      return;
    }
    this.busy = true;
    const prev = this.state; this.state = 'transition';
    this._leaveInteractive();
    if (prev === 'hall' && !this.reducedMotion) {
      // pre-roll: approach the pod, it opens and becomes a portal, dive in
      const hall = this.engine.world, pod = hall.podFor(id);
      const { pos, look } = hall.approachPose(id, 4.4);
      await this.rig.flyTo(pos, look, { duration: 1.3 });
      this.audio.portalSurge();
      const opening = pod.activate(1.5);
      await wait(0.5);
      const into = pod.group.position.clone().setY(2.1);
      const beyond = into.clone().add(into.clone().setY(0).normalize().multiplyScalar(-6)).setY(2.1);
      await this.rig.flyTo(into, beyond, { duration: 1.3, fov: 105 });
      await opening;
    } else if (prev === 'room') {
      this.engine.world.focused && (await this.engine.world.unfocus());
    }
    const room = await this.engine.transition({
      color: capsule.style.color, label: `Capsule ${capsule.n} · ${capsule.tagline}`, sub: capsule.name,
      ui: this.ui, audio: this.audio, reducedMotion: this.reducedMotion,
      makeWorld: () => { this.picker.clear(); return new RoomWorld(this, capsule); },
    });
    this.audio.setMood(0.35 + (capsule.n.charCodeAt(1) % 5) * 0.1, [1, 1.12, 0.9, 0.84, 1.06, 1.19, 0.95][(+capsule.n - 1) % 7]);
    this.state = 'room'; this.busy = false;
    this.ui.setLocation(`Capsule ${capsule.n} · ${capsule.tagline}`, capsule.name, { inRoom: true });
    this._enableInteractive();
    if (exhibitId) { const st = room.stationById(exhibitId); if (st) room.focus(st); }
    else if (!this.reducedMotion) {
      // small arrival dolly into the room
      const p = this.rig.position.clone(); p.z -= 1.6;
      this.rig.flyTo(p, new THREE.Vector3(0, 2.2, p.z - 10), { duration: 1.4 });
    }
  }

  async returnToHall() {
    if (this.busy || this.state === 'hall') return;
    if (this.state !== 'room') { if (this.state === 'intro') this.skipIntro(); return; }
    const room = this.engine.world, from = room.capsule.id;
    this.busy = true;
    if (room.focused) await room.unfocus();
    this._leaveInteractive();
    if (!this.reducedMotion) {
      const tgt = room.portal.position.clone();
      await this.rig.flyTo(tgt.clone().add(new THREE.Vector3(0, 0.1, 2.2)), tgt, { duration: 0.9 });
      this.audio.portalSurge();
      await this.rig.flyTo(tgt.clone().add(new THREE.Vector3(0, 0, 0.2)), tgt.clone().add(new THREE.Vector3(0, 0, -5)), { duration: 0.7, fov: 100 });
    }
    this.busy = false;
    await this._goHall({ label: 'Retour au présent', sub: 'Hall des capsules', from });
  }

  // ------------------------------------------------------------------ narration
  _wireNarrator() {
    const n = this.narrator;
    n.on('state', (s) => { this.ui.setNarrationState(s); this.audio?.duck(s === 'playing'); });
    n.on('progress', (p) => this.ui.setNarrationProgress(p));
    n.on('caption', (t) => this.ui.caption(t));
    n.on('segment', (step) => {
      const room = this.engine?.world; if (!room?.focused) return;
      const i = room.focused.exhibit.narration.findIndex((s) => s.step === step);
      const idx = ['context', 'problem', 'innovation', 'solution', 'impact', 'future', 'sources'].indexOf(step);
      if (i >= 0 && idx !== room.focused.step) room.setStep(idx);
    });
    n.on('provider', (name) => this.ui.info(`Voix indisponible : bascule en mode « ${name} ».`));
  }

  narrateCurrent() {
    const room = this.engine.world; if (!room?.focused) return;
    if (this.soundOn) this.audio.start();
    const ex = room.focused.exhibit;
    // start from the step being displayed (sources step is not read aloud)
    const start = Math.max(0, Math.min(room.focused.step, ex.narration.length - 1));
    this.narrator.play(ex.narration, start);
  }

  // ------------------------------------------------------------------ interaction
  _enableInteractive() {
    this.controls.enabled = true;
    this.controls.allowLock = true;
    this._updateHint();
  }
  _leaveInteractive() {
    this.controls.enabled = false;
    this.controls.allowLock = false;
    this.controls.exitLock();
    this.narrator?.stop();
    this.ui.hideExhibit();
    this.ui.setNearHint(null);
    this.ui.setPointerTarget(null);
    this.ui.hint('');
  }
  _updateHint() {
    if (!this.controls.enabled) return;
    const touch = this.controls.isTouch;
    const base = touch ? 'Joystick à gauche pour marcher · glisser pour regarder · toucher pour ouvrir'
      : this.controls.locked ? 'Regard libre · WASD/flèches pour marcher · clic pour ouvrir · Échap pour libérer la souris'
        : 'Glisser pour regarder · WASD/flèches pour marcher · clic sur une capsule ou une vitrine · H : aide';
    this.ui.hint(this.state === 'hall' ? base : base.replace('une capsule ou ', ''));
  }

  _select(ndc) {
    if (this.busy) return true;
    if (this.state === 'room' && this.engine.world.focused) {
      // clicking while focused: on another exhibit → switch; elsewhere → nothing
      return this.picker.select(ndc);
    }
    return this.picker.select(ndc);
  }

  _frame(dt) {
    if (!this.engine.world) return;
    const interactive = (this.state === 'hall' || this.state === 'room') && !this.busy;
    if (interactive) {
      this.controls.update(dt, (p, r) => this.engine.world.collide(p, r));
      const focused = this.state === 'room' && this.engine.world.focused;
      const ndc = this.controls.locked ? new THREE.Vector2(0, 0) : this.controls.pointer;
      const e = this.picker.updateHover(ndc, !this.ui.anyDialogOpen() && !this.rig.cinematic && !focused && !this.controls.drag?.moved);
      const sx = (ndc.x + 1) / 2 * innerWidth, sy = (1 - ndc.y) / 2 * innerHeight;
      this.ui.setPointerTarget(this.controls.isTouch ? null : e, sx, sy, this.controls.locked);
    }
    // adaptive quality: if the hall runs badly for a few seconds, step down once
    if (this.state === 'hall' && !this._adapted && this.engine.fps.value < 28 && performance.now() - (this._hallSince ||= performance.now()) > 5000) {
      this._adapted = true;
      if (this.qualityName !== 'low') { this.setQuality(this.qualityName === 'high' ? 'balanced' : 'low'); this.ui.info('Qualité graphique ajustée automatiquement pour garder une navigation fluide.'); }
    }
  }

  _bindKeys() {
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, select, textarea')) return;
      const k = e.key;
      const room = this.state === 'room' ? this.engine.world : null;
      if (k === 'Escape') {
        if (this.state === 'intro') { this.skipIntro(); return; }
        if (this.ui.anyDialogOpen()) { this.ui.closeAll(); return; }
        if (room?.focused) { room.unfocus(); return; }
        return;
      }
      if (this.state === 'start' || this.state === 'loading') return;
      if (this.state === 'intro' && (k === ' ' || k === 'Enter')) { e.preventDefault(); this.skipIntro(); return; }
      const onButton = e.target.closest?.('button, a');
      if (k === 'h' || k === 'H' || k === '?') { this.ui.toggle('help'); return; }
      if (k === 'm' || k === 'M') { this.ui.toggle('guide'); return; }
      if (k === 't' || k === 'T') { this.ui.toggle('textmuseum'); return; }
      if (k === 'v' || k === 'V') { this.setSound(!this.soundOn); return; }
      if (this.ui.anyDialogOpen() || this.busy) return;
      if ((k === 'r' || k === 'R') && room) { this.returnToHall(); return; }
      if (room?.focused) {
        if (k === 'ArrowRight') { e.preventDefault(); this.narrator.stop(); room.setStep(room.focused.step + 1); }
        else if (k === 'ArrowLeft') { e.preventDefault(); this.narrator.stop(); room.setStep(room.focused.step - 1); }
        else if (k === ' ' && !onButton) { e.preventDefault(); const n = this.narrator; n.state === 'playing' ? n.pause() : n.state === 'paused' ? n.resume() : this.narrateCurrent(); }
        else if (k === 'n' || k === 'N') room.focusRelative(1);
        else if (k === 'p' || k === 'P') room.focusRelative(-1);
        return;
      }
      if ((k === 'Enter' || k === 'e' || k === 'E') && !onButton) {
        e.preventDefault();
        const hovered = this.picker.hovered;
        if (hovered) { hovered.onSelect(); return; }
        if (this.state === 'hall') { const pod = this.engine.world.nearestPod(); if (pod) this.enterCapsule(pod.capsule.id); }
        if (room?.near) room.focus(room.near);
        return;
      }
      if (room && (k === 'n' || k === 'N')) room.focusRelative(1);
      if (room && (k === 'p' || k === 'P')) room.focusRelative(-1);
    });
  }

  // ------------------------------------------------------------------ settings
  setSound(on) {
    this.soundOn = on;
    if (on) this.audio?.start();
    this.audio?.setMuted(!on);
    if (!on) this.narrator?.stop();
    this.ui.syncSettings({ quality: this.qualityName, reducedMotion: this.reducedMotion, sound: on });
  }
  setQuality(q) {
    this.qualityName = q; this.engine?.setQuality(q);
    this.ui.syncSettings({ quality: q, reducedMotion: this.reducedMotion, sound: this.soundOn });
  }
  setReducedMotion(on) {
    this.reducedMotion = on; if (this.controls) this.controls.reducedMotion = on;
    this.ui.syncSettings({ quality: this.qualityName, reducedMotion: on, sound: this.soundOn });
  }
}

const app = new App();
app.init();
