// Pages légères du musée (M3) : plan de salle, kiosque-fiche, recherche (M5).
// Aucune dépendance. L'import seul n'affiche rien (voir "Démarrage" en bas).
import './style.css'; // copilote.html (M5) reçoit le style par ce module

const SALLES_IDS = ['sante', 'espace', 'climat', 'numerique', 'societe'];
// En dev on revalide, sinon force-cache masque les mises à jour des JSON.
const CACHE = import.meta.env && import.meta.env.DEV ? 'no-cache' : 'force-cache';

/* ---------- Données ---------- */

let promesse = null;

async function lireJSON(url) {
  const rep = await fetch(url, { cache: CACHE });
  if (!rep.ok) throw new Error(`${url} : HTTP ${rep.status}`);
  return rep.json();
}

/** Charge une seule fois { oeuvres, salles }. */
export function loadData() {
  promesse ??= Promise.all([
    lireJSON('/data/oeuvres.json'),
    lireJSON('/data/salles.json'),
  ])
    .then(([oeuvres, salles]) => ({ oeuvres, salles }))
    .catch((erreur) => {
      promesse = null; // permet de réessayer
      throw erreur;
    });
  return promesse;
}

/* ---------- Recherche et filtres (réutilisables) ---------- */

// Minuscules sans accents : "sante" trouve "Santé".
const normaliser = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const parAnnee = (a, b) => a.annee - b.annee || a.titre.localeCompare(b.titre, 'fr');

/**
 * Tous les mots du terme doivent être présents. Terme vide = tout.
 * @param {string} terme
 * @param {Array} [liste] œuvres à fouiller (défaut : toutes)
 * @returns {Promise<Array>} triées par année
 */
export async function rechercheParMotCle(terme, liste) {
  const source = liste ?? (await loadData()).oeuvres;
  const mots = normaliser(terme).split(/\s+/).filter(Boolean);
  return source
    .filter((o) => {
      const texte = normaliser([o.titre, o.resume, o.texte, o.acteurs, o.annee].join(' '));
      return mots.every((m) => texte.includes(m));
    })
    .sort(parAnnee);
}

/**
 * Critère vide ou absent = ignoré.
 * @param {{salle?: string, periode?: 'reel'|'futur', type?: string}} [criteres]
 * @param {Array} [liste]
 * @returns {Promise<Array>} triées par année
 */
export async function filtrer({ salle, periode, type } = {}, liste) {
  const source = liste ?? (await loadData()).oeuvres;
  return source
    .filter((o) =>
      (!salle || o.salle === salle) &&
      (!periode || o.epoque === periode) &&
      (!type || o.type === type))
    .sort(parAnnee);
}

/* ---------- Accès par identifiant ---------- */

export const getSalle = async (id) =>
  SALLES_IDS.includes(id) ? (await loadData()).salles.find((s) => s.id === id) : undefined;
export const getOeuvre = async (id) => (await loadData()).oeuvres.find((o) => o.id === id);
export const getOeuvresParSalle = (id) => (id ? filtrer({ salle: id }) : Promise.resolve([]));

/* ---------- Outils de rendu ---------- */

const $ = (selecteur) => document.querySelector(selecteur);

// Crée un élément. Le texte passe par textContent : pas d'injection HTML.
function el(balise, attributs = {}, ...enfants) {
  const noeud = document.createElement(balise);
  for (const [cle, valeur] of Object.entries(attributs)) noeud.setAttribute(cle, valeur);
  noeud.append(...enfants.filter((e) => e !== null && e !== undefined));
  return noeud;
}

const lienFiche = (o) => `/fiche.html?id=${encodeURIComponent(o.id)}`;
const lienSalle = (id) => `/salle.html?id=${encodeURIComponent(id)}`;

function badge(epoque) {
  const futur = epoque === 'futur';
  return el('span', { class: `badge badge-${futur ? 'futur' : 'reel'}` }, futur ? 'Futur' : 'Réel');
}

function appliquerTheme(salle) {
  document.body.dataset.salle = salle.id;
  if (CSS.supports('color', salle.couleur)) {
    document.body.style.setProperty('--accent', salle.couleur);
  }
}

const NOMS_TYPES = { invention: 'Invention', decouverte: 'Découverte', aventure: 'Aventure' };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

// Image SVG du projet, ou rien si l'œuvre n'en a pas.
function image(o, attributs = {}) {
  if (!o?.image) return null;
  const img = el('img', {
    src: `/${o.image.replace(/^\//, '')}`,
    alt: o.alt ?? '',
    width: '320',
    height: '240',
    decoding: 'async',
    ...attributs,
  });
  img.addEventListener('error', () => img.replaceWith(attributs.class === 'artefact'
    ? el('p', { class: 'annee-holo', 'aria-hidden': 'true' }, String(o.annee)) : ''), { once: true });
  return img;
}

function listeDesSalles(salles) {
  return el('nav', { 'aria-label': 'Salles disponibles' },
    el('ul', {}, ...salles.map((s) => el('li', {}, el('a', { href: lienSalle(s.id) }, s.nom)))));
}

function afficherMessage(titre, texte, ...suite) {
  document.title = `${titre} · Musée 2046`;
  $('#titre').textContent = titre;
  $('#statut').textContent = texte;
  document.querySelectorAll('[data-contenu]').forEach((n) => { n.hidden = true; });
  $('#vue').replaceChildren(...suite,
    el('p', {}, el('a', { href: '/salle.html' }, 'Plan du musée'), ' · ',
      el('a', { href: '/index.html' }, 'Retour au Hall')));
}

/* ---------- Plan (salle.html) ---------- */

function noeud(href, code, badgeNoeud, nom, meta) {
  return el('li', {},
    el('a', { class: 'noeud', href },
      el('span', { class: 'noeud-haut' }, el('span', { class: 'code' }, code), badgeNoeud),
      el('span', { class: 'noeud-nom' }, nom),
      el('span', { class: 'noeud-meta' }, meta)));
}

// Panneau latéral : aperçu, description, deux statistiques, lien vers la frise.
function telemetrie({ titre, texte, oeuvres, lienFrise }) {
  const apercu = image(oeuvres.find((o) => o.image));
  $('#apercu').replaceChildren(...(apercu ? [apercu] : []));
  $('#detail-titre').textContent = titre;
  $('#detail-texte').textContent = texte;
  $('#stat-total').textContent = oeuvres.length;
  $('#stat-futur').textContent = oeuvres.filter((o) => o.epoque === 'futur').length;
  $('#cta').href = lienFrise;
}

/** salle absente = plan des 5 salles (mode dégradé du Hall 3D). */
export function renderSalle(salle, oeuvres, salles = []) {
  let noeuds;
  if (salle) {
    appliquerTheme(salle);
    document.title = `${salle.nom} · Musée 2046`;
    $('#titre').textContent = salle.nom;
    $('#sur-titre').textContent = 'Plan de salle';
    $('#compte').textContent = pluriel(oeuvres.length, 'souvenir');
    $('#statut').textContent = oeuvres.length
      ? 'Choisissez un souvenir.' : 'Aucun souvenir retrouvé dans cette salle.';
    noeuds = oeuvres.map((o, i) =>
      noeud(lienFiche(o), `Souvenir ${i + 1} · ${o.annee}`, badge(o.epoque), o.titre, o.resume));
    telemetrie({
      titre: salle.nom,
      texte: salle.intro,
      oeuvres,
      lienFrise: `/frise.html?salle=${encodeURIComponent(salle.id)}`,
    });
  } else {
    document.title = 'Plan du musée · Musée 2046';
    $('#titre').textContent = 'Plan du musée';
    $('#sur-titre').textContent = 'Navigation sans 3D';
    $('#compte').textContent = pluriel(salles.length, 'salle');
    $('#statut').textContent = 'Choisissez une salle.';
    const choisir = (s) => telemetrie({
      titre: s.nom,
      texte: s.intro,
      oeuvres: oeuvres.filter((o) => o.salle === s.id).sort(parAnnee),
      lienFrise: `/frise.html?salle=${encodeURIComponent(s.id)}`,
    });
    noeuds = salles.map((s, i) => {
      const n = oeuvres.filter((o) => o.salle === s.id).length;
      const li = noeud(lienSalle(s.id), `Salle ${i + 1}`, null, s.nom, pluriel(n, 'souvenir'));
      if (CSS.supports('color', s.couleur)) li.style.setProperty('--accent', s.couleur);
      // Le panneau suit la souris et le clavier.
      li.addEventListener('pointerenter', () => choisir(s));
      li.addEventListener('focusin', () => choisir(s));
      return li;
    });
    if (salles[0]) choisir(salles[0]);
  }
  $('#noeuds').replaceChildren(...noeuds);
}

async function pageSalle(id, { oeuvres, salles }) {
  if (!id) {
    renderSalle(null, oeuvres, salles);
    return;
  }
  const salle = await getSalle(id);
  if (!salle) {
    afficherMessage('Salle introuvable', 'Cette salle n’existe pas. Choisissez-en une :',
      listeDesSalles(salles));
    return;
  }
  renderSalle(salle, await getOeuvresParSalle(id));
}

/* ---------- Kiosque (fiche.html) ---------- */

function vignette(o, courante) {
  const attributs = { class: 'vignette', href: lienFiche(o) };
  if (o.id === courante.id) attributs['aria-current'] = 'page';
  return el('li', {},
    el('a', attributs,
      image(o, { alt: '' }), // décorative : le titre nomme déjà le lien
      el('span', {}, o.titre),
      el('small', {}, String(o.annee))));
}

/** @param {Array} voisines œuvres de la même salle, triées. */
export function renderFiche(o, voisines = [o], salle) {
  if (salle) appliquerTheme(salle);
  document.title = `${o.titre} · Musée 2046`;
  $('#titre').textContent = o.titre;
  $('#annee').textContent = o.annee;
  $('#categorie').textContent = salle?.nom ?? '';
  $('#ere').replaceChildren(NOMS_TYPES[o.type] ?? o.type, ' ', badge(o.epoque));
  $('#recit').textContent = o.texte;
  $('#acteurs').textContent = o.acteurs;
  $('#bref').textContent = o.resume;
  const grande = image(o, { class: 'artefact' });
  $('#artefact').replaceChildren(grande ?? el('p', { class: 'annee-holo', 'aria-hidden': 'true' }, String(o.annee)));

  // 4 vignettes autour de l'œuvre courante, puis 3 autres en panneaux.
  const i = voisines.findIndex((x) => x.id === o.id);
  const debut = Math.max(0, Math.min(i - 1, voisines.length - 4));
  const proches = voisines.slice(debut, debut + 4);
  $('#vignettes').replaceChildren(...proches.map((x) => vignette(x, o)));

  const autres = [...voisines.slice(debut + 4), ...voisines.slice(0, debut)].slice(0, 3);
  $('#secondaires').hidden = autres.length === 0;
  $('#cartes').replaceChildren(...autres.map((x) =>
    el('li', {},
      el('a', { class: 'carte', href: lienFiche(x) },
        image(x, { alt: '', loading: 'lazy' }),
        el('span', { class: 'noeud-nom' }, x.titre),
        el('span', { class: 'code' }, String(x.annee))))));

  for (const [sel, x, libelle] of [['#prec', voisines[i - 1], 'Précédent'], ['#suiv', voisines[i + 1], 'Suivant']]) {
    const lien = $(sel);
    lien.hidden = !x;
    if (x) {
      lien.href = lienFiche(x);
      lien.textContent = `${libelle} : ${x.titre}`;
    }
  }
  $('#vers-salle').href = lienSalle(o.salle);

  // « Analyse » : affiche un relevé dans la zone de statut. Échap referme.
  const bouton = $('#analyse');
  const statut = $('#statut');
  const analyser = (actif) => {
    bouton.setAttribute('aria-pressed', String(actif));
    statut.textContent = actif
      ? `Analyse : souvenir ${i + 1} sur ${voisines.length} de la salle, ${o.epoque === 'futur' ? 'venu du futur' : 'réel'}, ${o.annee}.`
      : 'Hologramme prêt.';
  };
  bouton.onclick = () => analyser(bouton.getAttribute('aria-pressed') !== 'true');
  document.onkeydown = (e) => {
    if (e.key === 'Escape' && bouton.getAttribute('aria-pressed') === 'true') analyser(false);
  };
  analyser(false);
}

async function pageFiche(id, { salles }) {
  const o = await getOeuvre(id);
  if (!o) {
    afficherMessage('Souvenir introuvable', 'Ce souvenir s’est effacé. Choisissez une salle :',
      listeDesSalles(salles));
    return;
  }
  renderFiche(o, await getOeuvresParSalle(o.salle), salles.find((s) => s.id === o.salle));
}

/* ---------- Frise ---------- */

function etape(o, salles) {
  const salle = salles.find((s) => s.id === o.salle);
  const li = el('li', {},
    el('p', { class: 'code' }, `${o.annee} · ${salle?.nom ?? ''} `, badge(o.epoque)),
    el('h3', {}, el('a', { href: lienFiche(o) }, o.titre)),
    el('p', {}, o.resume));
  if (salle && CSS.supports('color', salle.couleur)) li.style.setProperty('--accent', salle.couleur);
  return li;
}

async function pageFrise(_, { oeuvres, salles }) {
  const form = $('#filtres');
  const { q, salle, periode, type } = form.elements;
  salle.append(...salles.map((s) => el('option', { value: s.id }, s.nom)));
  type.append(...Object.entries(NOMS_TYPES).map(([v, nom]) => el('option', { value: v }, nom)));
  const demandee = new URLSearchParams(location.search).get('salle');
  if (salles.some((s) => s.id === demandee)) salle.value = demandee;

  let tour = 0; // ignore un rendu dépassé par une saisie plus récente
  const actualiser = async () => {
    const numero = ++tour;
    const trouves = await rechercheParMotCle(q.value, oeuvres);
    const liste = await filtrer({ salle: salle.value, periode: periode.value, type: type.value }, trouves);
    if (numero !== tour) return;
    $('#statut').textContent = liste.length
      ? `${pluriel(liste.length, 'résultat')}.` : 'Aucun résultat. Réinitialisez les filtres.';
    for (const epoque of ['reel', 'futur']) {
      const partie = liste.filter((o) => o.epoque === epoque);
      $(`#liste-${epoque}`).replaceChildren(...partie.map((o) => etape(o, salles)));
    }
  };

  form.addEventListener('input', actualiser);
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('reset', () => setTimeout(() => { salle.value = ''; actualiser(); }));
  form.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); form.reset(); } });
  await actualiser();
}

/* ---------- Démarrage ---------- */

const PAGES = { salle: pageSalle, fiche: pageFiche, frise: pageFrise };
const afficher = typeof document !== 'undefined' && PAGES[document.body.dataset.page];

if (afficher) {
  // Onglet caché : les animations sont mises en pause (CSS).
  const pause = () => document.documentElement.classList.toggle('pause', document.hidden);
  document.addEventListener('visibilitychange', pause);
  pause();

  const id = new URLSearchParams(location.search).get('id');
  loadData()
    .then((donnees) => afficher(id, donnees))
    .catch((erreur) => {
      console.error(erreur);
      afficherMessage('Mémoire inaccessible',
        'Les données du musée n’ont pas pu être chargées. Rechargez la page ou revenez plus tard.');
    });
}
