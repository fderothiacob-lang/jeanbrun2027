/* Perspective d'illustration (vue 3/4 en couleur), générée à partir du nom du programme.
   Utilisée UNIQUEMENT pour les programmes fictifs de la démonstration : sur le site réel, ce sont
   les perspectives publiées par les promoteurs qui s'affichent (ou, à défaut, l'élévation schématique). */
(function (racine) {
  function graine(t) { let h = 2166136261; for (const c of String(t)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function alea(s) { return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
  const lerp = (a, b, t) => a + (b - a) * t;
  const pt = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  const poly = (pts, fill, extra = '') => `<polygon points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="${fill}" ${extra}/>`;

  // rendu d'architecte en couleur : façades claires, vitrages bleu nuit, ciel bleu, végétation verte
  const MATIERES = [
    { nom: 'blanc', clair: '#FBFAF7', ombre: '#D9DEE6', socle: '#5E6E82', cadre: '#1C3350', balcon: '#F2B533' },
    { nom: 'pierre', clair: '#F1E7D6', ombre: '#CDBFA8', socle: '#6F6556', cadre: '#223853', balcon: '#FFFFFF' },
    { nom: 'brique', clair: '#D98F6E', ombre: '#A8644A', socle: '#4A3A35', cadre: '#F7F1EA', balcon: '#2B3F5C' },
    { nom: 'bois', clair: '#E3CDAA', ombre: '#B59670', socle: '#3E4B5C', cadre: '#1E2B3B', balcon: '#F4F6F8' },
    { nom: 'enduit bleuté', clair: '#EEF3F9', ombre: '#C3D0E0', socle: '#384D69', cadre: '#0F2742', balcon: '#7FB2E6' }
  ];
  const CIELS = [
    ['#7FB3E6', '#BFD9F2', '#EAF3FB'],
    ['#93BFEA', '#CFE2F5', '#F1F6FB'],
    ['#F2C38F', '#F7DEC0', '#FBF0E2']
  ];

  function perspectiveSVG(nom, variante = 0) {
    const r = alea(graine(nom) + variante * 7919);
    const rb = alea(graine(nom)); // caractère du bâtiment commun à toutes les vues
    const W = 800, H = 500, horizon = 330 + variante * 6;
    const m = MATIERES[Math.floor(rb() * MATIERES.length)];
    const ciel = CIELS[variante % CIELS.length];
    const etages = 5 + Math.floor(rb() * 4), travG = 5 + Math.floor(rb() * 4), travD = 3 + Math.floor(rb() * 3);
    const attique = rb() > 0.35, vegetalise = rb() > 0.4;
    const gauche = variante % 2 === 0;
    // points de fuite et arête avant
    const x0 = gauche ? 455 + r() * 60 : 345 - r() * 60;
    const VG = [gauche ? -420 : -700, horizon - 10], VD = [gauche ? 1500 : 1220, horizon - 10];
    const hEt = 34 + rb() * 6, base = horizon + 70 + variante * 8, haut = base - etages * hEt - 22;
    const B0 = [x0, base], T0 = [x0, haut];
    // arêtes lointaines placées dans le cadre (marges de 60 à 90 px)
    const xG = 60 + r() * 30, xD = W - 60 - r() * 30;
    const tG = (x0 - xG) / (x0 - VG[0]), tD = (xD - x0) / (VD[0] - x0);
    const BG = pt(B0, VG, tG), TG = pt(T0, VG, tG), BD = pt(B0, VD, tD), TD = pt(T0, VD, tD);
    const id = 'p' + (graine(nom) % 100000) + 'v' + variante;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`;
    s += `<defs><linearGradient id="${id}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ciel[0]}"/><stop offset=".7" stop-color="${ciel[1]}"/><stop offset="1" stop-color="${ciel[2]}"/></linearGradient>`;
    s += `<linearGradient id="${id}v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7D93AD"/><stop offset=".5" stop-color="#3E5674"/><stop offset="1" stop-color="#1E3250"/></linearGradient>`;
    s += `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#CFE0C3"/><stop offset="1" stop-color="#B5CDA6"/></linearGradient></defs>`;
    s += `<rect width="${W}" height="${H}" fill="url(#${id}c)"/>`;
    // nuages
    for (let k = 0; k < 2; k++) { const cx = r() * W, cy = 50 + r() * 80, w = 90 + r() * 120; s += `<ellipse cx="${cx}" cy="${cy}" rx="${w}" ry="${w * 0.13}" fill="#fff" opacity=".6"/><ellipse cx="${cx + w * 0.35}" cy="${cy - 7}" rx="${w * 0.45}" ry="${w * 0.12}" fill="#fff" opacity=".55"/>`; }
    // immeubles voisins, estompés
    for (let k = 0; k < 4; k++) {
      const bx = r() * W, bw = 70 + r() * 110, bh = 70 + r() * 120;
      s += `<rect x="${bx.toFixed(0)}" y="${(horizon + 40 - bh).toFixed(0)}" width="${bw.toFixed(0)}" height="${bh.toFixed(0)}" fill="#C6D6E6" opacity=".85"/>`;
    }
    // sol : trottoir et chaussée
    s += `<rect y="${horizon + 30}" width="${W}" height="${H - horizon - 30}" fill="url(#${id}s)"/>`;
    s += poly([[0, base + 16], [W, base + 16], [W, H], [0, H]], '#8F9AA8');
    s += poly([[0, base + 4], [W, base + 4], [W, base + 16], [0, base + 16]], '#E8EBEF');
    // ombre portée du bâtiment
    s += poly([BG, B0, BD, [BD[0] + 90, BD[1] + 14], [B0[0] + 70, base + 22], [BG[0] + 40, BG[1] + 18]], '#1C3350', 'opacity=".10"');

    // faces
    const faceG = { bas0: B0, haut0: T0, bas1: BG, haut1: TG, trav: travG, clair: gauche };
    const faceD = { bas0: B0, haut0: T0, bas1: BD, haut1: TD, trav: travD, clair: !gauche };
    const point = (f, u, v) => { const b = pt(f.bas0, f.bas1, u), h = pt(f.haut0, f.haut1, u); return pt(b, h, v); };
    const dessinerFace = f => {
      const coul = f.clair ? m.clair : m.ombre;
      let o = poly([f.bas0, f.bas1, f.haut1, f.haut0], coul);
      const hTot = f.bas0[1] - f.haut0[1];
      const vSocle = (hEt + 8) / hTot;
      o += poly([point(f, 0, 0), point(f, 1, 0), point(f, 1, vSocle), point(f, 0, vSocle)], m.socle);
      // vitrines du rez-de-chaussée
      for (let t = 0; t < f.trav; t++) {
        const u0 = (t + 0.12) / f.trav, u1 = (t + 0.88) / f.trav;
        o += poly([point(f, u0, 0.012), point(f, u1, 0.012), point(f, u1, vSocle * 0.82), point(f, u0, vSocle * 0.82)], `url(#${id}v)`, 'opacity=".9"');
      }
      // étages courants
      for (let e = 1; e < etages + (attique ? 0 : 1); e++) {
        const v0 = vSocle + (e - 1) * (1 - vSocle - 22 / hTot) / etages, v1 = v0 + (1 - vSocle - 22 / hTot) / etages;
        for (let t = 0; t < f.trav; t++) {
          const u0 = (t + 0.2) / f.trav, u1 = (t + 0.8) / f.trav;
          o += poly([point(f, u0, v0 + 0.012), point(f, u1, v0 + 0.012), point(f, u1, v1 - 0.022), point(f, u0, v1 - 0.022)], `url(#${id}v)`);
          o += poly([point(f, (u0 + u1) / 2 - 0.004, v0 + 0.012), point(f, (u0 + u1) / 2 + 0.004, v0 + 0.012), point(f, (u0 + u1) / 2 + 0.004, v1 - 0.022), point(f, (u0 + u1) / 2 - 0.004, v1 - 0.022)], m.cadre, 'opacity=".55"');
          if ((t + e) % 2 === 0 && f.clair) {
            const ub0 = u0 - 0.05 / f.trav, ub1 = u1 + 0.05 / f.trav;
            o += poly([point(f, ub0, v0), point(f, ub1, v0), point(f, ub1, v0 + 0.018), point(f, ub0, v0 + 0.018)], m.balcon);
            o += poly([point(f, ub0, v0 + 0.018), point(f, ub1, v0 + 0.018), point(f, ub1, v0 + 0.07), point(f, ub0, v0 + 0.07)], '#DDEBEF', 'opacity=".45"');
          }
        }
      }
      // corniche
      o += poly([point(f, 0, 1 - 18 / hTot), point(f, 1, 1 - 18 / hTot), point(f, 1, 1), point(f, 0, 1)], f.clair ? m.ombre : m.socle, 'opacity=".6"');
      return o;
    };
    s += dessinerFace(faceD) + dessinerFace(faceG);
    // attique en retrait
    if (attique) {
      const hA = hEt * 0.95, r0 = 0.12;
      const A = point(faceG, r0, 1), Bp = point(faceD, r0, 1), C = point(faceG, 1 - r0, 1), D = point(faceD, 1 - r0, 1);
      const sommet = (p) => [p[0], p[1] - hA];
      const avant = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2];
      s += poly([avant, D, sommet(D), sommet(avant)], gauche ? m.ombre : m.clair);
      s += poly([avant, C, sommet(C), sommet(avant)], gauche ? m.clair : m.ombre);
      s += poly([sommet(avant), sommet(C), [sommet(C)[0], sommet(C)[1] - 4], [sommet(avant)[0], sommet(avant)[1] - 4]], m.socle);
      for (let k = 1; k < 4; k++) { const q = pt(avant, C, k / 4.2), w = (C[0] - avant[0]) / 14; s += poly([[q[0] - w, q[1] - 6], [q[0] + w, q[1] - 6 + w * (C[1] - avant[1]) / (C[0] - avant[0] || 1)], [q[0] + w, q[1] - hA + 10], [q[0] - w, q[1] - hA + 8]], `url(#${id}v)`); }
    }
    if (vegetalise) for (let k = 0; k < 9; k++) { const q = pt(TG, TD, r()); s += `<circle cx="${q[0].toFixed(0)}" cy="${(q[1] - 3).toFixed(0)}" r="${(4 + r() * 5).toFixed(1)}" fill="${k % 2 ? '#6FA35C' : '#8DBA70'}"/>`; }
    // arête avant éclairée
    s += `<line x1="${x0}" y1="${haut}" x2="${x0}" y2="${base}" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>`;
    // arbres d'alignement au premier plan
    const nbArbres = 3 + Math.floor(r() * 3);
    for (let k = 0; k < nbArbres; k++) {
      const ax = (k + 0.3 + r() * 0.4) * W / nbArbres, ay = base + 18 + r() * 30, hT = 72 + r() * 40, rr = 20 + r() * 12;
      s += `<ellipse cx="${ax}" cy="${ay + 4}" rx="${rr * 0.85}" ry="${rr * 0.16}" fill="#1C3350" opacity=".08"/>`;
      s += `<rect x="${ax - 2.5}" y="${ay - hT * 0.5}" width="5" height="${hT * 0.5}" fill="#6B5848"/>`;
      s += `<circle cx="${ax}" cy="${ay - hT * 0.72}" r="${rr * 0.8}" fill="#5E954F"/><circle cx="${ax + rr * 0.32}" cy="${ay - hT * 0.8}" r="${rr * 0.52}" fill="#86B86B"/><circle cx="${ax - rr * 0.36}" cy="${ay - hT * 0.64}" r="${rr * 0.5}" fill="#4F8545"/><circle cx="${ax + rr * 0.1}" cy="${ay - hT * 0.9}" r="${rr * 0.3}" fill="#A6CE8A" opacity=".9"/>`;
    }
    s += '</svg>';
    return s;
  }
  const perspectiveURI = (nom, v) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(perspectiveSVG(nom, v));
  racine.perspectiveSVG = perspectiveSVG;
  racine.perspectiveURI = perspectiveURI;
  if (typeof module !== 'undefined') module.exports = { perspectiveSVG, perspectiveURI };
})(typeof window !== 'undefined' ? window : globalThis);
