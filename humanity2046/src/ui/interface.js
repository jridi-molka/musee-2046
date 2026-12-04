import { STORY_STEPS, FUTURE_COLOR } from '../data/content.js';

/**
 * DOM interface layer: minimal cinematic HUD, exhibit dock (story steps +
 * narration controls), captions, accessible transcript and text museum,
 * guide drawer (alternative navigation), dialogs and transition overlays.
 * The 3D panels carry the exhibit text visually; this layer mirrors it for
 * screen readers and keyboard users.
 */

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Interface {
  constructor(app) {
    this.app = app;
    this.exhibit = null; this.room = null; this.step = 0;
    this.captionsOn = true;
    this._bind();
  }

  // ------------------------------------------------------------ loader / start
  loading(p, text) { $('loader-bar').style.width = Math.round(p * 100) + '%'; if (text) $('loader-status').textContent = text; }
  showStart(content) {
    $('loader').classList.add('hidden');
    $('start').classList.remove('hidden');
    const n = content.allExhibits.length, real = content.allExhibits.filter((e) => !e.isFuture).length;
    $('start-data').textContent = `${content.capsules.length} capsules · ${real} réalisations documentées · ${n - real} scénarios futurs · ${content.sourcesById.size} sources · données du ${content.generated}`;
    $('btn-begin').focus();
  }
  hideStart() { $('start').classList.add('hidden'); }
  error(msg) { const t = $('toast'); t.className = ''; t.textContent = msg; clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.add('hidden'), 7000); }
  info(msg, ms = 4000) { const t = $('toast'); t.className = 'info'; t.textContent = msg; clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.add('hidden'), ms); }
  fatal(msg) {
    $('loader').classList.remove('hidden');
    $('loader').querySelector('.loader-mark')?.remove();
    $('loader-status').innerHTML = esc(msg) + '<br><br><button class="btn primary" id="fatal-text">Ouvrir la version texte du musée</button>';
    $('fatal-text')?.addEventListener('click', () => this.openTextMuseum());
  }

  // ------------------------------------------------------------ intro
  showIntro(on) {
    $('intro-titles').classList.toggle('hidden', !on);
    $('btn-skip-intro').classList.toggle('hidden', !on);
    if (on) { $('intro-titles').querySelectorAll('*').forEach((e) => e.classList.remove('show', 'out')); $('btn-skip-intro').focus({ preventScroll: true }); }
  }
  introCue(id) {
    const T = $('intro-titles');
    const q = (s) => T.querySelector(s);
    if (id === 'title') q('.t-title').classList.add('show');
    if (id === 'subtitle') q('.t-sub').classList.add('show');
    if (id === 'line') { q('.t-title').classList.add('out'); q('.t-sub').classList.add('out'); q('.t-line').classList.add('show'); }
    if (id === 'touch') q('.t-line').classList.add('out');
  }

  // ------------------------------------------------------------ hud
  setLocation(kicker, title, { inRoom = false } = {}) {
    $('hud').classList.remove('hidden');
    $('where-kicker').textContent = kicker; $('where-title').textContent = title;
    $('btn-hall').classList.toggle('hidden', !inRoom);
    document.title = `${title} · HUMANITY 2046`;
  }
  hideHud() { $('hud').classList.add('hidden'); this.hint(''); $('crosshair').classList.add('hidden'); }
  hint(text) { const h = $('hint'); h.textContent = text; h.classList.toggle('hidden', !text); }
  setLocked(locked) { $('crosshair').classList.toggle('hidden', !locked); }
  setPointerTarget(entry, x, y, locked) {
    const l = $('pointer-label');
    $('crosshair').classList.toggle('active', !!entry);
    if (!entry || !entry.label) { l.classList.add('hidden'); document.body.style.cursor = ''; return; }
    l.textContent = entry.label; l.classList.remove('hidden');
    if (locked) { l.style.left = '50%'; l.style.top = '50%'; } else { l.style.left = x + 'px'; l.style.top = y + 'px'; }
    document.body.style.cursor = locked ? '' : 'pointer';
  }
  setNearHint(ex) {
    const n = $('near-hint');
    if (!ex) { n.classList.add('hidden'); return; }
    n.classList.toggle('future', ex.isFuture);
    n.innerHTML = `${ex.isFuture ? 'Scénario futur ≈' : ''}${esc(ex.year)} · <strong>${esc(ex.title)}</strong><br><span class="fineprint">Cliquez la vitrine ou appuyez sur <kbd>Entrée</kbd> pour explorer</span>`;
    n.classList.remove('hidden');
  }

  // ------------------------------------------------------------ exhibit dock
  showExhibit(ex, room) {
    this.exhibit = ex; this.room = room;
    const d = $('exhibit-dock');
    d.classList.remove('hidden'); d.classList.toggle('future', ex.isFuture);
    $('dock-badge').textContent = ex.isFuture ? `SCÉNARIO ≈${ex.year} · NON RÉALISÉ` : `${ex.year} · HISTOIRE RÉELLE`;
    $('dock-badge').classList.toggle('future', ex.isFuture);
    $('dock-title').textContent = ex.title;
    const steps = $('dock-steps'); steps.innerHTML = '';
    STORY_STEPS.forEach((s, i) => {
      const b = document.createElement('button');
      b.textContent = `${i + 1}. ${s.label}`; b.setAttribute('role', 'tab'); b.dataset.i = i;
      b.addEventListener('click', () => { this.app.narrator.stop(); room.setStep(i); });
      steps.appendChild(b);
    });
    $('ex-prev').disabled = room.stations[0].exhibit === ex;
    $('ex-next').disabled = room.stations[room.stations.length - 1].exhibit === ex;
    $('nar-play').title = `Voix : ${this.app.narrator.providerName}. La narration lit le texte affiché.`;
    $('near-hint').classList.add('hidden');
    this.hint('');
    this.setNarrationState('idle');
    $('nar-play').focus({ preventScroll: true });
  }
  updateExhibitStep(i) {
    this.step = i;
    $('dock-steps').querySelectorAll('button').forEach((b, k) => { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); b.tabIndex = k === i ? 0 : -1; });
    $('step-prev').disabled = i === 0; $('step-next').disabled = i === STORY_STEPS.length - 1;
    this._renderTranscript();
  }
  hideExhibit() {
    this.exhibit = null;
    $('exhibit-dock').classList.add('hidden'); $('transcript').classList.add('hidden'); $('captions').classList.add('hidden');
    $('dock-transcript').setAttribute('aria-expanded', 'false');
  }
  _renderTranscript() {
    const ex = this.exhibit; if (!ex) return;
    const s = STORY_STEPS[this.step]; const st = ex.story[s.key];
    let html = `<h3>${esc(s.label)} · ${esc(st.heading)}</h3>`;
    if (ex.isFuture) html += `<p class="c-future"><strong>${esc(ex.disclaimer)}</strong></p>`;
    html += `<p>${esc(st.text)}</p>`;
    if (s.key === 'sources' && st.links) html += '<ul>' + st.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.id)} · ${esc(l.title)}</a> <span class="fineprint">(${esc(l.type)})</span></li>`).join('') + '</ul>';
    $('transcript').innerHTML = html;
  }

  setNarrationState(state) {
    const play = $('nar-play'), pause = $('nar-pause'), stop = $('nar-stop');
    if (state === 'playing') { play.disabled = true; pause.disabled = false; pause.textContent = '❚❚ Pause'; stop.disabled = false; }
    else if (state === 'paused') { play.disabled = true; pause.disabled = false; pause.textContent = '▶ Reprendre'; stop.disabled = false; }
    else { play.disabled = false; pause.disabled = true; pause.textContent = '❚❚ Pause'; stop.disabled = true; play.textContent = state === 'ended' ? '↻ Réécouter' : '▶ Écouter'; }
  }
  setNarrationProgress(p) { $('nar-progress').style.width = (p * 100).toFixed(1) + '%'; $('nar-progress').parentElement.setAttribute('aria-valuenow', Math.round(p * 100)); }
  caption(text) { const c = $('captions'); c.textContent = text; c.classList.toggle('hidden', !text || !this.captionsOn || !this.exhibit); }

  // ------------------------------------------------------------ guide
  buildGuide(content) {
    const list = $('guide-list'); list.innerHTML = '';
    const hallBtn = document.createElement('button'); hallBtn.className = 'btn small'; hallBtn.textContent = 'Hall des capsules';
    hallBtn.addEventListener('click', () => { this.close('guide'); this.app.returnToHall(); });
    list.appendChild(hallBtn);
    content.capsules.forEach((c) => {
      const box = document.createElement('div'); box.className = 'guide-capsule';
      const color = '#' + c.style.color.toString(16).padStart(6, '0');
      const b = document.createElement('button'); b.className = 'btn small';
      b.innerHTML = `<span class="dot" style="background:${color}"></span><span>Capsule ${esc(c.n)} · ${esc(c.name)}</span>`;
      b.addEventListener('click', () => { this.close('guide'); this.app.enterCapsule(c.id); });
      box.appendChild(b);
      const ol = document.createElement('ol');
      c.exhibits.forEach((e) => {
        const li = document.createElement('li'); const eb = document.createElement('button');
        eb.innerHTML = `<span class="yr ${e.isFuture ? 'f' : ''}">${e.isFuture ? '≈' : ''}${e.year}</span><span>${esc(e.title)}${e.isFuture ? ' <em class="c-future">(scénario)</em>' : ''}</span>`;
        eb.addEventListener('click', () => { this.close('guide'); this.app.enterCapsule(c.id, e.id); });
        li.appendChild(eb); ol.appendChild(li);
      });
      box.appendChild(ol); list.appendChild(box);
    });
  }

  // ------------------------------------------------------------ text museum
  buildTextMuseum(content) {
    const body = $('tm-body');
    let html = `<p class="fineprint">Toutes les informations du musée, sans 3D. Bleu = histoire réelle documentée ; orange = scénario futur non réalisé. Données : ${esc(content.project)} (${esc(content.generated)}).</p>`;
    for (const c of content.capsules) {
      html += `<section><h3>Capsule ${esc(c.n)} · ${esc(c.name)} <span class="fineprint">(${esc(c.tagline)})</span></h3><p>${esc(c.question)}</p>`;
      for (const e of c.exhibits) {
        html += `<article class="${e.isFuture ? 'future' : ''}"><h4>${e.isFuture ? 'Scénario futur ≈' : ''}${esc(e.year)} · ${esc(e.title)}</h4>`;
        if (e.isFuture) html += `<p class="c-future"><strong>${esc(e.disclaimer)}</strong></p>`;
        html += '<dl>' + STORY_STEPS.map((s) => `<dt>${esc(s.label)} — ${esc(e.story[s.key].heading)}</dt><dd>${esc(e.story[s.key].text)}</dd>`).join('');
        html += '<dt>Liens</dt><dd>' + e.story.sources.links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.id)}</a>`).join(' · ') + '</dd></dl></article>';
      }
      if (c.awareness) {
        html += `<article><h4>Fenêtre 2046 → 2066</h4><dl><dt>Message</dt><dd>${esc(c.awareness.inspiring_message_2046_to_2066)}</dd><dt>À retenir</dt><dd>${c.awareness.awareness_messages.map(esc).join('\n')}</dd><dt>Problèmes restants</dt><dd>${c.awareness.remaining_problems.map(esc).join('\n')}</dd><dt>Agir aujourd'hui</dt><dd>${c.awareness.actions_today.map(esc).join('\n')}</dd></dl></article>`;
      }
      html += '</section>';
    }
    if (content.report.missing.length) html += `<section><h3>Champs manquants détectés</h3><p class="fineprint">${content.report.missing.map(esc).join(', ')}</p></section>`;
    body.innerHTML = html;
  }
  openTextMuseum() { this.open('textmuseum'); }

  // ------------------------------------------------------------ dialogs
  open(id) {
    ['guide', 'help', 'settings', 'textmuseum'].forEach((d) => d !== id && $(d).classList.add('hidden'));
    $(id).classList.remove('hidden');
    this.app.controls?.exitLock();
    this._returnFocus = document.activeElement;
    $(id).querySelector('button, a, select, input')?.focus();
  }
  close(id) { $(id).classList.add('hidden'); this._returnFocus?.focus?.({ preventScroll: true }); }
  toggle(id) { $(id).classList.contains('hidden') ? this.open(id) : this.close(id); }
  anyDialogOpen() { return ['guide', 'help', 'settings', 'textmuseum'].some((d) => !$(d).classList.contains('hidden')); }
  closeAll() { ['guide', 'help', 'settings', 'textmuseum'].forEach((d) => $(d).classList.add('hidden')); }

  // ------------------------------------------------------------ overlays
  async flash(to, dur, color) {
    const f = $('flash');
    if (color !== undefined) f.style.setProperty('--flash', '#' + color.toString(16).padStart(6, '0'));
    f.style.transition = `opacity ${dur}s ease`; f.style.opacity = to;
    await sleep(dur * 1000);
  }
  async fade(to, dur) { const f = $('fade'); f.style.transition = `opacity ${dur}s ease`; f.style.opacity = to; await sleep(dur * 1000); }
  warpLabel(title, sub = '') {
    const w = $('warp-label');
    if (!title) { w.classList.remove('show'); return; }
    w.querySelector('.wl-kicker').textContent = title; w.querySelector('.wl-title').textContent = sub;
    w.classList.add('show');
  }
  joystick(active, x, y, jx = 0, jy = 0) {
    const j = $('joystick');
    j.classList.toggle('hidden', !active);
    if (active) { j.style.left = x + 'px'; j.style.top = y + 'px'; j.firstElementChild.style.transform = `translate(${jx * 32}px, ${jy * 32}px)`; }
  }

  // ------------------------------------------------------------ wiring
  _bind() {
    const app = this.app;
    $('btn-begin').addEventListener('click', () => app.begin({ intro: true }));
    $('btn-begin-skip').addEventListener('click', () => app.begin({ intro: false }));
    $('opt-sound').addEventListener('change', (e) => app.setSound(e.target.checked));
    $('opt-quality').addEventListener('change', (e) => app.setQuality(e.target.value));
    $('btn-text-start').addEventListener('click', () => this.openTextMuseum());
    $('skip-to-text').addEventListener('click', (e) => { e.preventDefault(); this.openTextMuseum(); });
    $('btn-skip-intro').addEventListener('click', () => app.skipIntro());
    $('btn-hall').addEventListener('click', () => app.returnToHall());
    $('btn-guide').addEventListener('click', () => this.toggle('guide'));
    $('btn-text').addEventListener('click', () => this.toggle('textmuseum'));
    $('btn-help').addEventListener('click', () => this.toggle('help'));
    $('btn-settings').addEventListener('click', () => this.toggle('settings'));
    $('btn-sound').addEventListener('click', () => app.setSound(!app.soundOn));
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.close(b.dataset.close)));

    $('dock-close').addEventListener('click', () => this.room?.unfocus());
    $('step-prev').addEventListener('click', () => { app.narrator.stop(); this.room?.setStep(this.step - 1); });
    $('step-next').addEventListener('click', () => { app.narrator.stop(); this.room?.setStep(this.step + 1); });
    $('ex-prev').addEventListener('click', () => this.room?.focusRelative(-1));
    $('ex-next').addEventListener('click', () => this.room?.focusRelative(1));
    $('nar-play').addEventListener('click', () => app.narrateCurrent());
    $('nar-pause').addEventListener('click', () => (app.narrator.state === 'paused' ? app.narrator.resume() : app.narrator.pause()));
    $('nar-stop').addEventListener('click', () => app.narrator.stop());
    $('dock-transcript').addEventListener('click', (e) => {
      const t = $('transcript'); const show = t.classList.contains('hidden');
      t.classList.toggle('hidden', !show); e.currentTarget.setAttribute('aria-expanded', String(show));
    });

    $('set-quality').addEventListener('change', (e) => app.setQuality(e.target.value));
    $('set-motion').addEventListener('change', (e) => app.setReducedMotion(e.target.checked));
    $('set-rate').addEventListener('input', (e) => { app.narrator.rate = parseFloat(e.target.value); });
    $('set-captions').addEventListener('change', (e) => { this.captionsOn = e.target.checked; if (!this.captionsOn) $('captions').classList.add('hidden'); });
  }

  syncSettings({ quality, reducedMotion, sound }) {
    $('set-quality').value = quality; $('opt-quality').value = quality;
    $('set-motion').checked = reducedMotion;
    $('btn-sound').setAttribute('aria-pressed', String(sound)); $('opt-sound').checked = sound;
    $('btn-sound').textContent = sound ? 'Son' : 'Muet';
  }
  setInfo(text) { $('set-info').textContent = text; }
}

export { FUTURE_COLOR };
