import * as THREE from 'three';

/**
 * Holographic panels drawn on a canvas and mapped onto a plane in the 3D
 * scene, so exhibit information lives inside the museum rather than in a
 * floating web card. The same text is mirrored to an accessible DOM region
 * by the interface layer.
 */

const FONT = '"Segoe UI", "Helvetica Neue", Inter, system-ui, sans-serif';
const hex = (c) => '#' + new THREE.Color(c).getHexString();

export function wrapText(ctx, text, maxWidth) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    if (!para.trim()) { lines.push(''); continue; }
    let line = '';
    for (const word of para.split(/\s+/)) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
      else line = test;
    }
    lines.push(line);
  }
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function frame(ctx, W, H, color, alpha = 0.78) {
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(6,14,32,${alpha})`);
  g.addColorStop(1, `rgba(2,6,16,${alpha + 0.08})`);
  roundRect(ctx, 6, 6, W - 12, H - 12, 28);
  ctx.fillStyle = g; ctx.fill();
  // scanlines
  ctx.save(); ctx.clip();
  ctx.globalAlpha = 0.05; ctx.fillStyle = color;
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 1);
  ctx.restore();
  ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.globalAlpha = 0.9;
  roundRect(ctx, 6, 6, W - 12, H - 12, 28); ctx.stroke();
  ctx.globalAlpha = 1;
  // corner ticks
  ctx.fillStyle = color;
  [[24, 24], [W - 64, 24], [24, H - 30], [W - 64, H - 30]].forEach(([x, y]) => ctx.fillRect(x, y, 40, 4));
}

export class HoloPanel {
  /** width/height in world metres; resolution in px for the width. */
  constructor({ width = 1.6, height = 2, px = 1024, color = 0x5ad8ff } = {}) {
    this.W = px; this.H = Math.round(px * (height / width));
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.W; this.canvas.height = this.H;
    this.ctx = this.canvas.getContext('2d');
    this.color = hex(color);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    // slightly below 1.0 so white text stays under the bloom threshold and remains crisp
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture, color: 0xd4d4d4, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), this.material);
    this.mesh.renderOrder = 5;
  }

  setColor(c) { this.color = hex(c); }

  /** Small label: kicker line, title, sub line. */
  drawLabel({ kicker = '', title = '', sub = '', badge = '', badgeColor }) {
    const { ctx, W, H } = this;
    frame(ctx, W, H, this.color, 0.7);
    const pad = 44;
    ctx.textBaseline = 'top';
    ctx.fillStyle = this.color;
    ctx.font = `600 ${Math.round(H * 0.12)}px ${FONT}`;
    ctx.fillText(kicker.toUpperCase(), pad, H * 0.12);
    if (badge) {
      ctx.font = `700 ${Math.round(H * 0.085)}px ${FONT}`;
      const bw = ctx.measureText(badge).width + 36;
      ctx.fillStyle = hex(badgeColor ?? this.color);
      roundRect(ctx, W - pad - bw, H * 0.1, bw, H * 0.15, 14); ctx.fill();
      ctx.fillStyle = '#03101c'; ctx.fillText(badge, W - pad - bw + 18, H * 0.13);
    }
    ctx.fillStyle = '#f2f8ff';
    let size = Math.round(H * 0.17);
    let lines;
    do {
      ctx.font = `600 ${size}px ${FONT}`;
      lines = wrapText(ctx, title, W - pad * 2);
      size -= 2;
    } while (lines.length * size * 1.18 > H * 0.5 && size > 14);
    lines.forEach((l, i) => ctx.fillText(l, pad, H * 0.32 + i * size * 1.2));
    ctx.fillStyle = 'rgba(220,235,255,0.75)';
    ctx.font = `400 ${Math.round(H * 0.095)}px ${FONT}`;
    wrapText(ctx, sub, W - pad * 2).slice(0, 2).forEach((l, i) => ctx.fillText(l, pad, H * 0.8 - (1 - i) * H * 0.0 + i * H * 0.1));
    this.texture.needsUpdate = true;
  }

  /**
   * Exhibit panel. state = { exhibit, stepIndex (−1 = overview), steps, accent }
   */
  drawExhibit({ exhibit, stepIndex = -1, steps = [], futureColor = 0xff9a3c }) {
    const { ctx, W, H } = this;
    const isF = exhibit.isFuture;
    const col = isF ? hex(futureColor) : this.color;
    frame(ctx, W, H, col, 0.82);
    const pad = 64;
    ctx.textBaseline = 'top';

    // header: year + status badge
    ctx.fillStyle = col;
    ctx.font = `700 64px ${FONT}`;
    ctx.fillText(isF ? `≈ ${exhibit.year}` : String(exhibit.year), pad, 56);
    const badge = isF ? 'SCÉNARIO FUTUR · NON RÉALISÉ' : 'HISTOIRE RÉELLE · DOCUMENTÉE';
    ctx.font = `700 26px ${FONT}`;
    const bw = ctx.measureText(badge).width + 40;
    roundRect(ctx, W - pad - bw, 66, bw, 48, 24); ctx.fill();
    ctx.fillStyle = '#04101e'; ctx.fillText(badge, W - pad - bw + 20, 77);

    // title
    ctx.fillStyle = '#ffffff';
    let size = 60, lines;
    do { ctx.font = `600 ${size}px ${FONT}`; lines = wrapText(ctx, exhibit.title, W - pad * 2); size -= 2; }
    while (lines.length > 2 && size > 34);
    let y = 150;
    lines.forEach((l) => { ctx.fillText(l, pad, y); y += size * 1.22; });
    y += 14;

    // step tabs
    if (steps.length) {
      const tabW = (W - pad * 2) / steps.length;
      steps.forEach((s, i) => {
        const active = i === stepIndex;
        ctx.fillStyle = active ? col : 'rgba(255,255,255,0.12)';
        ctx.fillRect(pad + i * tabW + 3, y, tabW - 6, 8);
        ctx.font = `${active ? 700 : 500} 24px ${FONT}`;
        ctx.fillStyle = active ? '#ffffff' : 'rgba(210,225,245,0.55)';
        const tw = ctx.measureText(s.label).width;
        ctx.fillText(s.label, pad + i * tabW + (tabW - tw) / 2, y + 18);
      });
      y += 66;
    }

    // body
    let heading, body;
    if (stepIndex < 0) {
      heading = 'Dans cette vitrine';
      body = exhibit.museum_description + '\n\n' + (exhibit.exhibition_experience ? `Expérience prévue : ${exhibit.exhibition_experience}` : '');
    } else {
      const st = exhibit.story[steps[stepIndex].key];
      heading = st.heading; body = st.text;
    }
    ctx.fillStyle = col;
    ctx.font = `600 44px ${FONT}`;
    ctx.fillText(heading, pad, y); y += 66;

    const footerH = 110;
    const avail = H - y - footerH;
    let bs = 44;
    do { ctx.font = `400 ${bs}px ${FONT}`; lines = wrapText(ctx, body, W - pad * 2); bs -= 1; }
    while (lines.length * (bs + 1) * 1.38 > avail && bs > 18);
    ctx.fillStyle = 'rgba(232,242,255,0.94)';
    lines.forEach((l) => { ctx.fillText(l, pad, y); y += (bs + 1) * 1.38; });

    // footer
    ctx.fillStyle = 'rgba(200,220,245,0.55)';
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText(`${exhibit.id} · ${exhibit.type} · confiance ${exhibit.confidence_level} · sources ${exhibit.sources.join(', ')}`, pad, H - 92);
    if (isF) {
      ctx.fillStyle = col;
      ctx.font = `600 22px ${FONT}`;
      ctx.fillText('Hypothèse fondée sur des recherches existantes — ce n’est pas un fait.', pad, H - 60);
    }
    this.texture.needsUpdate = true;
  }

  /** Free text board (room entrance / 2046 window). */
  drawBoard({ kicker, title, paragraphs = [], accent }) {
    const { ctx, W, H } = this;
    const col = accent ? hex(accent) : this.color;
    frame(ctx, W, H, col, 0.72);
    const pad = 70; let y = 64;
    ctx.textBaseline = 'top';
    ctx.fillStyle = col; ctx.font = `700 30px ${FONT}`;
    ctx.fillText(kicker.toUpperCase(), pad, y); y += 58;
    ctx.fillStyle = '#fff';
    let size = 56, lines;
    do { ctx.font = `600 ${size}px ${FONT}`; lines = wrapText(ctx, title, W - pad * 2); size -= 2; } while (lines.length > 3 && size > 28);
    lines.forEach((l) => { ctx.fillText(l, pad, y); y += size * 1.2; });
    y += 24;
    let bs = 30;
    const flat = () => paragraphs.flatMap((p) => [...(p.h ? [{ h: p.h }] : []), ...wrapText(ctx, p.t, W - pad * 2).map((t) => ({ t })), { gap: true }]);
    let rows;
    do { ctx.font = `400 ${bs}px ${FONT}`; rows = flat(); bs -= 1; }
    while (rows.length * bs * 1.4 > H - y - 50 && bs > 16);
    for (const r of rows) {
      if (r.gap) { y += bs * 0.5; continue; }
      if (r.h) { ctx.fillStyle = col; ctx.font = `700 ${bs * 0.8}px ${FONT}`; ctx.fillText(r.h.toUpperCase(), pad, y); y += bs * 1.3; ctx.font = `400 ${bs}px ${FONT}`; continue; }
      ctx.fillStyle = 'rgba(235,244,255,0.92)'; ctx.fillText(r.t, pad, y); y += bs * 1.4;
    }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose(); this.material.dispose(); this.mesh.geometry.dispose();
  }
}

/** Simple text sprite (used for floating year labels). */
export function makeTextSprite(text, { color = '#bfeaff', size = 64, weight = 600, height = 0.3 } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `${weight} ${size}px ${FONT}`;
  const w = Math.ceil(ctx.measureText(text).width) + 24;
  c.width = w; c.height = size + 24;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color; ctx.textBaseline = 'middle';
  ctx.fillText(text, 12, c.height / 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(height * (c.width / c.height), height, 1);
  return s;
}
