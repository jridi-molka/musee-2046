/**
 * Content layer — loads the research JSON files (the single source of truth)
 * and maps them onto the museum's 3D model:
 *
 *   capsules.json        → one Capsule per entry (hall pod + exhibition room)
 *   achievements.json    → one Exhibit per achievement, placed in its capsule room
 *   timelines.json       → chronological order per capsule (validated against achievements)
 *   awareness.json       → the "2046 → 2066" window at the end of each room
 *   sources.json         → source cards shown on every exhibit's "Sources" step
 *
 * Nothing here invents content. When a field the experience would like is
 * missing, it is recorded in `report.missing` and the UI says so instead of
 * filling the gap.
 */

const FILES = ['capsules', 'achievements', 'awareness', 'sources', 'timelines'];

/** Visual identity per capsule (purely presentational, not content). */
export const CAPSULE_STYLE = {
  health:     { color: 0x38f2c8, accent: 0x9dfff0, fog: 0x031a1c, icon: 'helix',    atmosphere: 'clinic' },
  technology: { color: 0x4c8dff, accent: 0xb8d0ff, fog: 0x050a22, icon: 'network',  atmosphere: 'datacenter' },
  climate:    { color: 0x6fe36a, accent: 0xd6ffc9, fog: 0x04160b, icon: 'globe',    atmosphere: 'biosphere' },
  space:      { color: 0xa98bff, accent: 0xe3d9ff, fog: 0x07051a, icon: 'mirror',   atmosphere: 'observatory' },
  society:    { color: 0xffc35a, accent: 0xffe9c2, fog: 0x1a1006, icon: 'circle',   atmosphere: 'agora' },
  transport:  { color: 0x34d1ff, accent: 0xc6f3ff, fog: 0x031420, icon: 'car',      atmosphere: 'city' },
  culture:    { color: 0xff6fae, accent: 0xffd2e6, fog: 0x1a0612, icon: 'wave',     atmosphere: 'archive' },
};

export const FUTURE_COLOR = 0xff9a3c; // orange = scenario, matching the PDF's colour code

/** The six-step story (+ sources) required for every exhibit. */
export const STORY_STEPS = [
  { key: 'context',  label: 'Contexte' },
  { key: 'problem',  label: 'Problème' },
  { key: 'innovation', label: 'Innovation' },
  { key: 'solution', label: 'Solution' },
  { key: 'impact',   label: 'Impact' },
  { key: 'future',   label: 'Vers 2046' },
  { key: 'sources',  label: 'Sources' },
];

const REQUIRED_FIELDS = [
  'id', 'capsule', 'title', 'year', 'status', 'problem', 'historical_context',
  'solution', 'how_it_works', 'impact', 'remaining_challenges', 'museum_description', 'sources',
];
const SCENARIO_FIELDS = ['scientific_foundation', 'development_roadmap', 'risks_and_limitations', 'disclaimer'];

async function loadJSON(name) {
  const url = `${import.meta.env.BASE_URL}data/${name}.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Impossible de charger ${name}.json (${res.status})`);
  return res.json();
}

/** Builds the 6-step story for an exhibit from existing fields only. */
function buildStory(a, linkedScenario, sourcesById) {
  const isFuture = a.status === 'FUTURE_SCENARIO';
  const join = (...parts) => parts.filter(Boolean).join('\n\n');
  const milestones = (a.milestones || [])
    .map((m) => `${m.year} — ${m.label} (${m.stage})`).join('\n');

  const story = {
    context: { heading: 'Que se passait-il ?', text: a.historical_context },
    problem: { heading: 'Le défi', text: a.problem },
    innovation: {
      heading: isFuture ? 'L’idée envisagée' : 'Ce qui a émergé',
      text: join(a.how_it_works,
        a.people_and_organizations?.length ? `Acteurs : ${a.people_and_organizations.join(', ')}.` : ''),
    },
    solution: {
      heading: isFuture ? 'Feuille de route possible' : 'Comment le problème a été traité',
      text: isFuture
        ? join(a.solution, a.development_roadmap?.length ? 'Étapes : ' + a.development_roadmap.join(' → ') + '.' : '')
        : join(a.solution, milestones ? 'Jalons :\n' + milestones : ''),
    },
    impact: {
      heading: isFuture ? 'Impact envisagé' : 'Ce qui a changé',
      text: join(a.impact, a.before_after),
    },
    future: {
      heading: isFuture ? 'Fondement et limites' : 'Et en 2046 ?',
      text: isFuture
        ? join(`Fondement scientifique : ${a.scientific_foundation}`,
               `Risques et limites : ${a.risks_and_limitations}`,
               a.awareness_message ? `À retenir : ${a.awareness_message}` : '')
        : join(`Défis restants : ${a.remaining_challenges}`,
               linkedScenario
                 ? `Scénario futur lié (non réalisé) : « ${linkedScenario.title} », horizon ${linkedScenario.year}. Voir la vitrine orange de cette salle.`
                 : 'Aucun scénario 2026-2046 n’est rattaché à cette réalisation dans les données de l’étape 1.'),
    },
    sources: {
      heading: 'Sources et fiabilité',
      text: join(
        `Niveau de confiance : ${a.confidence_level} — ${a.confidence_justification}`,
        (a.sources || []).map((id) => {
          const s = sourcesById.get(id);
          return s ? `${id} · ${s.author} (${s.publication_date}) — ${s.title}` : `${id} · source introuvable dans sources.json`;
        }).join('\n'),
      ),
      links: (a.sources || []).map((id) => sourcesById.get(id)).filter(Boolean),
    },
  };
  return story;
}

/** Narration script: what the voice reads, step by step (same text as the panels). */
function buildNarration(ex) {
  const intro = ex.isFuture
    ? `Scénario futur possible, horizon ${ex.year}. Ce n'est pas un événement réel. ${ex.title}.`
    : `${ex.year}. ${ex.title}.`;
  return STORY_STEPS.filter((s) => s.key !== 'sources').map((s, i) => ({
    step: s.key,
    text: (i === 0 ? intro + ' ' : '') + `${s.label}. ` + ex.story[s.key].text.replace(/\n+/g, ' '),
  }));
}

export async function loadContent() {
  const [capsules, achievementsDoc, awareness, sourcesDoc, timelines] = await Promise.all(FILES.map(loadJSON));
  const report = { missing: [], warnings: [] };

  const sourcesById = new Map(sourcesDoc.sources.map((s) => [s.id, s]));
  const achievements = achievementsDoc.achievements;

  // --- validation: report, never fabricate ---------------------------------
  for (const a of achievements) {
    const need = a.status === 'FUTURE_SCENARIO' ? [...REQUIRED_FIELDS, ...SCENARIO_FIELDS] : REQUIRED_FIELDS;
    for (const f of need) {
      if (a[f] === undefined || a[f] === null || a[f] === '') report.missing.push(`${a.id}.${f}`);
    }
    for (const sid of a.sources || []) if (!sourcesById.has(sid)) report.missing.push(`${a.id} → source ${sid}`);
  }
  for (const c of capsules) {
    if (!awareness[c.id]) report.missing.push(`awareness.${c.id}`);
    if (!timelines[c.id]) report.missing.push(`timelines.${c.id}`);
  }

  // --- link real achievements to the scenario built on the same sources ----
  const scenarioFor = new Map();
  for (const f of achievements.filter((a) => a.status === 'FUTURE_SCENARIO')) {
    const real = achievements.find((r) => r.status === 'REAL' && r.capsule === f.capsule
      && r.sources?.some((s) => f.sources?.includes(s)));
    if (real) scenarioFor.set(real.id, f);
  }

  // --- build capsules in their numbered order, exhibits in timeline order ---
  const model = capsules
    .slice()
    .sort((a, b) => a.n.localeCompare(b.n))
    .map((c) => {
      const order = (timelines[c.id] || []).map((t) => t.id);
      const items = achievements.filter((a) => a.capsule === c.id);
      items.sort((x, y) => {
        const ix = order.indexOf(x.id), iy = order.indexOf(y.id);
        if (ix !== -1 && iy !== -1) return ix - iy;
        return x.year - y.year;
      });
      // check that the timeline file agrees with achievements
      for (const t of timelines[c.id] || []) {
        if (!items.find((i) => i.id === t.id)) report.warnings.push(`timelines.${c.id} cite ${t.id} absent d'achievements.json`);
      }
      const exhibits = items.map((a, index) => {
        const ex = {
          ...a,
          index,
          isFuture: a.status === 'FUTURE_SCENARIO',
          linkedScenario: scenarioFor.get(a.id) || null,
        };
        ex.story = buildStory(a, ex.linkedScenario, sourcesById);
        ex.narration = buildNarration(ex);
        return ex;
      });
      const years = exhibits.map((e) => e.year);
      return {
        ...c,
        style: CAPSULE_STYLE[c.id] || CAPSULE_STYLE.technology,
        exhibits,
        awareness: awareness[c.id] || null,
        realCount: exhibits.filter((e) => !e.isFuture).length,
        futureCount: exhibits.filter((e) => e.isFuture).length,
        yearRange: years.length ? [Math.min(...years), Math.max(...years)] : null,
      };
    });

  if (report.missing.length) console.warn('[content] Champs manquants :', report.missing);
  if (report.warnings.length) console.warn('[content] Avertissements :', report.warnings);

  return {
    project: achievementsDoc.project,
    generated: achievementsDoc.generated,
    capsules: model,
    allExhibits: model.flatMap((c) => c.exhibits).sort((a, b) => a.year - b.year),
    sourcesById,
    report,
  };
}
