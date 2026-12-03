// src/pingu.js — M6 : mode Pingu « Le pingouin prend la page »
// Pingu saute sur les éléments HTML de la page :
//   - les cartes <div> et les <p>  -> plateformes
//   - la barre <nav>               -> plafond
//   - les <button>                 -> ressorts
//   - les <span> fragments         -> objets à ramasser
// Aucun framework, aucun canvas : juste du DOM + getBoundingClientRect().
//
// Intégration (dans index.html, après le Hall) :
//   import { initPingu } from './src/pingu.js';
//   initPingu();   // branche le bouton #btn-pingu
//
// Le Hall 3D (M2) écoute deux événements pour mettre sa boucle en pause :
//   window.addEventListener('pingu:start', stopRenderLoop);
//   window.addEventListener('pingu:stop',  startRenderLoop);

// ---------- Réglages du jeu (à ajuster en testant) ----------
const GRAVITE = 2000;      // px/s²
const VITESSE = 320;       // px/s horizontal
const SAUT = 780;          // px/s  -> saut d'environ 150 px
const RESSORT = 1250;      // px/s  -> saut d'environ 390 px sur un bouton
const DUREE = 60;          // secondes de compte à rebours
const NB_FRAGMENTS = 5;
const PINGU_L = 34, PINGU_H = 40;

// Œuvres de secours si oeuvres.json n'est pas encore prêt (M4)
const OEUVRES_SECOURS = [
  { id: 'arn-messager', titre: 'Vaccins à ARN messager', annee: 2020, epoque: 'reel' },
  { id: 'jwst', titre: 'Télescope James Webb', annee: 2021, epoque: 'reel' },
  { id: 'iphone', titre: 'Le smartphone tactile', annee: 2007, epoque: 'reel' },
  { id: 'ville-ombre', titre: 'Les villes-ombrières', annee: 2038, epoque: 'futur' },
  { id: 'memoire-commune', titre: 'La Mémoire commune', annee: 2046, epoque: 'futur' },
];

// ---------- Pingu en SVG (à remplacer par la mascotte officielle KPS) ----------
const PINGU_SVG = `
<svg viewBox="0 0 34 40" width="34" height="40" aria-hidden="true">
  <ellipse cx="17" cy="22" rx="15" ry="17" fill="#1b1f2a"/>
  <ellipse cx="17" cy="25" rx="10" ry="13" fill="#f4f4f4"/>
  <circle cx="12.5" cy="14" r="2.2" fill="#fff"/><circle cx="21.5" cy="14" r="2.2" fill="#fff"/>
  <circle cx="13" cy="14.3" r="1.1" fill="#111"/><circle cx="21" cy="14.3" r="1.1" fill="#111"/>
  <path d="M14 18 L20 18 L17 21 Z" fill="#f5a623"/>
  <ellipse cx="11" cy="38.5" rx="5" ry="1.8" fill="#f5a623"/>
  <ellipse cx="23" cy="38.5" rx="5" ry="1.8" fill="#f5a623"/>
</svg>`;

// ---------- Styles injectés une seule fois ----------
const CSS = `
#pingu-layer{position:fixed;inset:0;z-index:1000;overflow:hidden;
  background:radial-gradient(ellipse at top,#1d2b4f 0%,#0a0f1f 70%);color:#e8f1ff;
  font-family:system-ui,sans-serif}
#pingu-layer nav{position:absolute;left:0;right:0;top:0;height:48px;display:flex;
  align-items:center;gap:1rem;padding:0 1rem;background:#0d1530;border-bottom:2px solid #4fd1ff}
#pingu-layer nav h2{font-size:1rem;margin:0;flex:1}
#pingu-layer nav .stat{font-variant-numeric:tabular-nums}
#pingu-layer nav button{background:#4fd1ff;color:#041020;border:0;border-radius:6px;padding:.35rem .8rem;font-weight:600;cursor:pointer}
#pingu-layer .p-carte{position:absolute;height:56px;box-sizing:border-box;padding:.4rem .6rem;
  background:#16224a;border:2px solid #4fd1ff;border-radius:8px;font-size:.8rem;line-height:1.2;overflow:hidden}
#pingu-layer .p-carte strong{display:block;font-size:.85rem}
#pingu-layer .p-carte .badge{font-size:.7rem;opacity:.8}
#pingu-layer p.p-ledge{position:absolute;height:22px;margin:0;padding:0 .4rem;box-sizing:border-box;
  background:#2a3566;border-top:3px solid #b18cff;font-size:.7rem;line-height:19px;white-space:nowrap;overflow:hidden}
#pingu-layer button.p-ressort{position:absolute;height:26px;width:64px;border:0;border-radius:6px 6px 0 0;
  background:#ff5fa2;color:#fff;font-weight:700;font-size:.7rem;cursor:default}
#pingu-layer button.p-ressort.boing{animation:p-boing .25s}
#pingu-layer span.p-frag{position:absolute;width:24px;height:24px;border-radius:50%;
  background:radial-gradient(circle,#fff 0%,#7ff 40%,rgba(80,200,255,0) 70%);animation:p-flotte 1.6s ease-in-out infinite}
#pingu-layer span.p-frag.pris{display:none}
#pingu-layer .p-pingu{position:absolute;left:0;top:0;width:${PINGU_L}px;height:${PINGU_H}px;will-change:transform}
#pingu-layer .p-sol{position:absolute;left:0;right:0;bottom:0;height:4px;background:#4fd1ff}
#pingu-layer .p-aide{position:absolute;left:50%;transform:translateX(-50%);bottom:10px;font-size:.75rem;opacity:.75;margin:0}
#pingu-layer .p-fin{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:1rem;background:rgba(5,10,25,.85);text-align:center}
#pingu-layer .p-fin h2{font-size:2rem;margin:0}
#pingu-layer .p-fin button{font-size:1rem;padding:.6rem 1.2rem;border-radius:8px;border:0;background:#4fd1ff;font-weight:700;cursor:pointer}
#pingu-layer :focus-visible{outline:3px solid #ffd84f;outline-offset:2px}
.p-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@keyframes p-flotte{50%{transform:translateY(-6px)}}
@keyframes p-boing{50%{transform:scaleY(.6)}}
@media (prefers-reduced-motion: reduce){
  #pingu-layer span.p-frag,#pingu-layer button.p-ressort.boing{animation:none}
}`;

// ---------- État du jeu (tout est remis à null en quittant : Red Bull) ----------
let jeu = null;

/** Branche le bouton « Aider Pingu ». À appeler une fois au chargement du Hall. */
export function initPingu(selecteurBouton = '#btn-pingu') {
  const bouton = document.querySelector(selecteurBouton);
  if (!bouton) return console.warn('[pingu] bouton introuvable :', selecteurBouton);
  bouton.addEventListener('click', () => startPingu(bouton));
}

/** Lance le mode Pingu. `boutonOrigine` reçoit le focus en sortant. */
export async function startPingu(boutonOrigine = null) {
  if (jeu) return; // déjà lancé
  if (!document.getElementById('pingu-style')) {
    const st = document.createElement('style');
    st.id = 'pingu-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // 1. Prévenir le Hall 3D : il arrête sa boucle de rendu
  window.dispatchEvent(new CustomEvent('pingu:start'));

  const oeuvres = await chargerOeuvres();
  const ctrl = new AbortController(); // retire TOUS les écouteurs d'un coup

  jeu = {
    ctrl, boutonOrigine, oeuvres,
    x: 40, y: 0, vx: 0, vy: 0, dir: 1, auSol: false,
    touches: new Set(),
    solides: [], fragments: [],
    ramasses: 0, reste: DUREE, fini: false,
    raf: 0, dernier: 0,
  };

  construireNiveau();
  mesurerSolides();

  const sig = { signal: ctrl.signal };
  window.addEventListener('keydown', surToucheBas, sig);
  window.addEventListener('keyup', e => jeu?.touches.delete(e.code), sig);
  window.addEventListener('resize', () => { placerElements(); mesurerSolides(); }, sig);
  document.addEventListener('visibilitychange', () => {
    if (!jeu) return;
    if (document.hidden) cancelAnimationFrame(jeu.raf);
    else { jeu.dernier = performance.now(); jeu.raf = requestAnimationFrame(boucle); }
  }, sig);

  jeu.couche.querySelector('[data-quitter]').addEventListener('click', stopPingu, sig);
  jeu.couche.focus();

  jeu.dernier = performance.now();
  jeu.raf = requestAnimationFrame(boucle);
}

/** Quitte le mode Pingu et libère tout (écouteurs, boucle, DOM). */
export function stopPingu() {
  if (!jeu) return;
  cancelAnimationFrame(jeu.raf);
  jeu.ctrl.abort();             // retire tous les addEventListener du jeu
  jeu.couche.remove();          // retire tout le DOM du jeu
  const origine = jeu.boutonOrigine;
  jeu = null;                   // plus aucune référence -> le GC peut tout libérer
  window.dispatchEvent(new CustomEvent('pingu:stop'));
  origine?.focus();
}

// ---------- Données ----------
async function chargerOeuvres() {
  try {
    const rep = await fetch('/data/oeuvres.json');
    if (!rep.ok) throw new Error(rep.status);
    const brut = await rep.json();
    // accepte [ ... ] ou { "oeuvres": [ ... ] }
    const liste = Array.isArray(brut) ? brut : (brut.oeuvres || []);
    // on garde seulement les œuvres complètes (titre + année)
    const valides = liste.filter(o => o && o.titre && o.annee);
    // 5 œuvres au hasard, complétées par les œuvres de secours s'il en manque
    const choix = [...valides].sort(() => Math.random() - 0.5).slice(0, NB_FRAGMENTS);
    for (const o of OEUVRES_SECOURS) {
      if (choix.length >= NB_FRAGMENTS) break;
      if (!choix.some(c => c.id === o.id)) choix.push(o);
    }
    return choix;
  } catch {
    return OEUVRES_SECOURS;
  }
}

// ---------- Construction du niveau en HTML ----------
function construireNiveau() {
  const c = document.createElement('section');
  c.id = 'pingu-layer';
  c.tabIndex = -1;
  c.setAttribute('role', 'dialog');
  c.setAttribute('aria-modal', 'true');
  c.setAttribute('aria-label', 'Mode Pingu : récupère les fragments de souvenirs');

  const cartes = jeu.oeuvres.map((o, i) => `
    <div class="p-carte" data-solide="plateforme" data-pos="carte${i}">
      <strong>${echapper(o.titre)}</strong>
      <span class="badge">${o.annee} · ${o.epoque === 'futur' ? 'Futur' : 'Réel'}</span>
    </div>`).join('');

  const frags = jeu.oeuvres.map((o, i) =>
    `<span class="p-frag" data-frag="${i}" data-pos="frag${i}" aria-hidden="true"></span>`).join('');

  c.innerHTML = `
    <nav data-solide="plafond" aria-label="Mode Pingu">
      <h2>Aide Pingu à sauver la mémoire</h2>
      <span class="stat" data-compteur>Fragments : 0 / ${NB_FRAGMENTS}</span>
      <span class="stat" data-temps>⏱ ${DUREE} s</span>
      <button type="button" data-quitter>Quitter (Échap)</button>
    </nav>
    ${cartes}
    <p class="p-ledge" data-solide="plateforme" data-pos="ledge0">Souvenir de 2026…</p>
    <p class="p-ledge" data-solide="plateforme" data-pos="ledge1">…l'Oubli approche</p>
    <button type="button" class="p-ressort" data-solide="ressort" data-pos="ressort0" tabindex="-1" aria-hidden="true">BOING</button>
    <button type="button" class="p-ressort" data-solide="ressort" data-pos="ressort1" tabindex="-1" aria-hidden="true">BOING</button>
    ${frags}
    <div class="p-pingu" aria-hidden="true">${PINGU_SVG}</div>
    <div class="p-sol"></div>
    <p class="p-aide">← → ou Q/D : bouger · Espace / ↑ / Z : sauter · Échap : quitter</p>
    <div class="p-sr" aria-live="polite" data-annonce></div>`;

  document.body.appendChild(c);
  jeu.couche = c;
  jeu.pinguEl = c.querySelector('.p-pingu');
  jeu.annonce = c.querySelector('[data-annonce]');
  jeu.compteur = c.querySelector('[data-compteur]');
  jeu.temps = c.querySelector('[data-temps]');
  jeu.fragments = [...c.querySelectorAll('.p-frag')].map(el => ({ el, pris: false, r: null }));

  placerElements();
  jeu.x = window.innerWidth * 0.04 + 90;        // entre le ressort gauche et la 1re carte
  jeu.y = window.innerHeight - PINGU_H - 4;
  annoncer('Mode Pingu lancé. Flèches pour bouger, Espace pour sauter, Échap pour quitter.');
}

// Place les éléments selon la taille de l'écran : 4 étages espacés d'environ 120 px
// (un saut normal monte ~150 px, donc chaque étage est atteignable).
function placerElements() {
  const W = window.innerWidth, H = window.innerHeight;
  const ecart = Math.min(120, (H - 48 - 90) / 4);
  const etage = n => H - 4 - ecart * n;        // haut de l'étage n (0 = sol)
  const larg = f => Math.max(140, W * f);

  // [x en fraction de W, étage, largeur en fraction] ; cartes = hauteur 56
  const plan = {
    carte0: [0.14, 1, 0.20], carte1: [0.62, 2, 0.20], carte2: [0.12, 3, 0.20],
    carte3: [0.42, 4, 0.20], carte4: [0.66, 1, 0.14],
    ledge0: [0.38, 2, 0.16], ledge1: [0.70, 3, 0.12],
  };
  const pose = (el, x, y, w) => { el.style.left = x + 'px'; el.style.top = y + 'px'; if (w) el.style.width = w + 'px'; };

  for (const el of jeu.couche.querySelectorAll('[data-pos]')) {
    const id = el.dataset.pos;
    if (plan[id]) {
      const [fx, n, fw] = plan[id];
      pose(el, W * fx, etage(n), larg(fw));
    }
  }
  // ressorts posés au sol
  pose(jeu.couche.querySelector('[data-pos="ressort0"]'), W * 0.04, H - 4 - 26);
  pose(jeu.couche.querySelector('[data-pos="ressort1"]'), W - 64 - W * 0.04, H - 4 - 26);

  // fragments : au-dessus des cartes 0..3, et le 5e en hauteur à droite (atteignable via le ressort)
  const cartes = [...jeu.couche.querySelectorAll('.p-carte')];
  jeu.fragments.forEach((f, i) => {
    if (i < 4) {
      const c = cartes[i];
      pose(f.el, parseFloat(c.style.left) + parseFloat(c.style.width) / 2 - 12, parseFloat(c.style.top) - 50);
    } else {
      pose(f.el, W - 64 - W * 0.04 + 20, Math.max(60, H - 4 - 360));
    }
  });
}

// On lit les rectangles UNE fois (et au resize), pas à chaque image :
// getBoundingClientRect() à chaque frame forcerait le navigateur à recalculer la mise en page.
function mesurerSolides() {
  jeu.solides = [...jeu.couche.querySelectorAll('[data-solide]')].map(el => {
    const r = el.getBoundingClientRect();
    return { el, type: el.dataset.solide, l: r.left, t: r.top, r: r.right, b: r.bottom };
  });
  for (const f of jeu.fragments) {
    const r = f.el.getBoundingClientRect();
    f.r = { l: r.left, t: r.top, r: r.right, b: r.bottom };
  }
}

// ---------- Clavier ----------
const GAUCHE = ['ArrowLeft', 'KeyA', 'KeyQ'];      // KeyA = touche Q sur un clavier AZERTY
const DROITE = ['ArrowRight', 'KeyD'];
const SAUTER = ['Space', 'ArrowUp', 'KeyW', 'KeyZ']; // KeyW = touche Z en AZERTY

function surToucheBas(e) {
  if (!jeu) return;
  if (e.code === 'Escape') { e.preventDefault(); return stopPingu(); }
  if ([...GAUCHE, ...DROITE, ...SAUTER, 'ArrowDown'].includes(e.code)) {
    // ne pas empêcher Espace/Entrée sur les boutons de l'écran de fin
    if (e.target.tagName === 'BUTTON' && (e.code === 'Space')) return;
    e.preventDefault();
    jeu.touches.add(e.code);
  }
}
const appuye = liste => liste.some(k => jeu.touches.has(k));

// ---------- Boucle de jeu ----------
function boucle(t) {
  if (!jeu || jeu.fini) return;
  const dt = Math.min((t - jeu.dernier) / 1000, 1 / 30); // évite les grands sauts après un lag
  jeu.dernier = t;

  // Chrono
  const avant = Math.ceil(jeu.reste);
  jeu.reste -= dt;
  if (Math.ceil(jeu.reste) !== avant) jeu.temps.textContent = `⏱ ${Math.max(0, Math.ceil(jeu.reste))} s`;
  if (jeu.reste <= 0) return finir(false);

  physique(dt);
  ramasser();
  jeu.pinguEl.style.transform = `translate(${jeu.x}px, ${jeu.y}px) scaleX(${jeu.dir})`;

  jeu.raf = requestAnimationFrame(boucle);
}

function physique(dt) {
  const W = window.innerWidth, H = window.innerHeight;

  // Entrées
  jeu.vx = (appuye(DROITE) ? VITESSE : 0) - (appuye(GAUCHE) ? VITESSE : 0);
  if (jeu.vx) jeu.dir = Math.sign(jeu.vx);  // Pingu regarde dans le sens de la marche
  if (appuye(SAUTER) && jeu.auSol) { jeu.vy = -SAUT; jeu.auSol = false; }
  jeu.vy += GRAVITE * dt;

  // Axe X : on bouge, puis on se décolle des murs
  jeu.x += jeu.vx * dt;
  for (const s of jeu.solides) {
    if (!chevauche(s)) continue;
    if (jeu.vx > 0) jeu.x = s.l - PINGU_L;
    else if (jeu.vx < 0) jeu.x = s.r;
  }
  jeu.x = Math.max(0, Math.min(W - PINGU_L, jeu.x));

  // Axe Y : on bouge, puis on se pose ou on se cogne
  jeu.y += jeu.vy * dt;
  jeu.auSol = false;
  for (const s of jeu.solides) {
    if (!chevauche(s)) continue;
    if (jeu.vy > 0) {                 // on tombe -> on atterrit dessus
      jeu.y = s.t - PINGU_H;
      if (s.type === 'ressort') {
        jeu.vy = -RESSORT;
        s.el.classList.remove('boing'); void s.el.offsetWidth; s.el.classList.add('boing');
      } else { jeu.vy = 0; jeu.auSol = true; }
    } else if (jeu.vy < 0) {          // on monte -> on se cogne la tête
      jeu.y = s.b;
      jeu.vy = 0;
    }
  }
  // Sol de l'écran
  if (jeu.y + PINGU_H >= H - 4) { jeu.y = H - 4 - PINGU_H; jeu.vy = 0; jeu.auSol = true; }
}

function chevauche(s) {
  return jeu.x < s.r && jeu.x + PINGU_L > s.l && jeu.y < s.b && jeu.y + PINGU_H > s.t;
}

function ramasser() {
  for (let i = 0; i < jeu.fragments.length; i++) {
    const f = jeu.fragments[i];
    if (f.pris || !chevauche(f.r)) continue;
    f.pris = true;
    f.el.classList.add('pris');
    jeu.ramasses++;
    const o = jeu.oeuvres[i];
    jeu.compteur.textContent = `Fragments : ${jeu.ramasses} / ${NB_FRAGMENTS}`;
    annoncer(`Fragment ${jeu.ramasses} sur ${NB_FRAGMENTS} : ${o.titre} (${o.annee}, ${o.epoque === 'futur' ? 'imaginé' : 'réel'}).`);
    if (jeu.ramasses === NB_FRAGMENTS) return finir(true);
  }
}

// ---------- Fin de partie ----------
function finir(victoire) {
  jeu.fini = true;
  cancelAnimationFrame(jeu.raf);
  jeu.touches.clear();
  const liste = jeu.oeuvres
    .map(o => `<li><a href="/fiche.html?id=${encodeURIComponent(o.id)}">${echapper(o.titre)}</a> (${o.annee})</li>`)
    .join('');
  const fin = document.createElement('div');
  fin.className = 'p-fin';
  fin.innerHTML = victoire
    ? `<h2>Mémoire restaurée !</h2><p>Pingu a sauvé ces souvenirs :</p><ul>${liste}</ul>`
    : `<h2>L'Oubli a gagné…</h2><p>${jeu.ramasses} fragment(s) sur ${NB_FRAGMENTS}. Réessaie !</p>`;
  fin.insertAdjacentHTML('beforeend',
    `<div><button type="button" data-rejouer>Rejouer</button> <button type="button" data-fermer>Retour au Hall</button></div>`);
  jeu.couche.appendChild(fin);
  const sig = { signal: jeu.ctrl.signal };
  fin.querySelector('[data-rejouer]').addEventListener('click', () => {
    const origine = jeu.boutonOrigine; stopPingu(); startPingu(origine);
  }, sig);
  fin.querySelector('[data-fermer]').addEventListener('click', stopPingu, sig);
  annoncer(victoire ? 'Victoire : mémoire restaurée !' : 'Temps écoulé.');
  fin.querySelector('button').focus();
}

// ---------- Utilitaires ----------
function annoncer(txt) { if (jeu?.annonce) jeu.annonce.textContent = txt; }
function echapper(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
