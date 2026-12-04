// src/guide-widget.js : panneau de chat du Guide de 2046 (chargé au clic)
const STYLE = `
#guide-panneau{position:fixed;right:1rem;bottom:1rem;width:min(24rem,calc(100vw - 2rem));max-height:70vh;display:flex;flex-direction:column;background:#10131c;color:#fff;border:2px solid #7fdbff;border-radius:8px;z-index:1000;font:16px system-ui,sans-serif}
#guide-panneau[hidden]{display:none}
#guide-panneau header{display:flex;justify-content:space-between;align-items:center;padding:.5rem .75rem;border-bottom:1px solid #345}
#guide-panneau h2{margin:0;font-size:1rem}
#guide-messages{overflow-y:auto;padding:.75rem;flex:1;min-height:6rem}
#guide-messages p{margin:0 0 .6rem;white-space:pre-line}
#guide-messages .visiteur{color:#9ad}
#guide-panneau form{display:flex;gap:.4rem;padding:.5rem;border-top:1px solid #345}
#guide-panneau input{flex:1;padding:.4rem;font:inherit}
#guide-panneau button,#guide-panneau input{border-radius:4px;border:1px solid #7fdbff}
#guide-panneau button{background:#7fdbff;color:#000;padding:.4rem .7rem;cursor:pointer;font:inherit}
#guide-panneau :focus-visible{outline:3px solid #ffd166;outline-offset:2px}
`;

let panneau = null;
let messages = null;
let champ = null;
let declencheur = null;

function ajouter(texte, classe) {
  const p = document.createElement("p");
  p.className = classe;
  p.textContent = texte; // textContent : jamais de HTML injecté
  messages.appendChild(p);
  messages.scrollTop = messages.scrollHeight;
  return p;
}

function indisponible() {
  const p = ajouter("Le Guide est indisponible. ", "guide");
  const lien = document.createElement("a");
  lien.href = "frise.html";
  lien.textContent = "Utiliser la recherche de la frise";
  lien.style.color = "#7fdbff";
  p.appendChild(lien);
}

async function envoyer(question) {
  ajouter("Vous : " + question, "visiteur");
  const attente = ajouter("Le Guide réfléchit…", "guide");
  try {
    const rep = await fetch("/api/guide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await rep.json();
    attente.remove();
    if (rep.ok && data.answer) {
      const prefixe = data.mode === "catalogue" ? "Guide (mode catalogue) : " : "Guide : ";
      ajouter(prefixe + data.answer, "guide");
    } else if (rep.status === 429) {
      ajouter("Trop de questions, réessaie dans une minute.", "guide");
    } else {
      indisponible();
    }
  } catch {
    attente.remove();
    indisponible();
  }
}

function fermer() {
  panneau.hidden = true;
  if (declencheur) declencheur.focus();
}

function construire() {
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.appendChild(style);

  panneau = document.createElement("section");
  panneau.id = "guide-panneau";
  panneau.setAttribute("role", "dialog");
  panneau.setAttribute("aria-label", "Guide de 2046");
  panneau.innerHTML = `
    <header>
      <h2>Guide de 2046</h2>
      <button type="button" id="guide-fermer" aria-label="Fermer le Guide">Fermer</button>
    </header>
    <div id="guide-messages" aria-live="polite"></div>
    <form>
      <label for="guide-champ" style="position:absolute;left:-9999px">Votre question</label>
      <input id="guide-champ" type="text" maxlength="300" autocomplete="off" placeholder="Pose ta question">
      <button type="submit">Envoyer</button>
    </form>`;
  document.body.appendChild(panneau);

  messages = panneau.querySelector("#guide-messages");
  champ = panneau.querySelector("#guide-champ");

  panneau.querySelector("#guide-fermer").addEventListener("click", fermer);
  panneau.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") fermer();
  });
  panneau.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = champ.value.trim();
    if (!q) return;
    champ.value = "";
    envoyer(q);
  });
}

export function ouvrirGuide(question = "", origine = document.activeElement) {
  declencheur = origine;
  if (!panneau) construire();
  panneau.hidden = false;
  if (question) champ.value = question;
  champ.focus();
}
