/* Élévation de façade au trait, générée à partir du nom du programme (identique à chaque affichage).
   Sert d'illustration tant que la collecte ne fournit pas de visuel du promoteur. */
(function (racine) {
  function graine(texte) { let h = 2166136261; for (const c of String(texte)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function alea(s) { return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

  function facadeSVG(nom, { largeur = 640, hauteur = 240 } = {}) {
    const r = alea(graine(nom));
    const sol = hauteur - 26, etages = 4 + Math.floor(r() * 4), travees = 5 + Math.floor(r() * 5);
    const hE = Math.min(30, (sol - 34) / (etages + 1)), lT = 30 + r() * 8;
    const lB = travees * lT + 24, x0 = Math.round((largeur - lB) / 2 + (r() - 0.5) * 120);
    const hB = etages * hE + 14, y0 = sol - hB;
    const attique = r() > 0.45;
    const trait = '#0A2540', fin = '#8EA2BA';
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largeur} ${hauteur}" role="img" aria-label="Élévation illustrative de la résidence ${String(nom).replace(/[<&"]/g, '')}" preserveAspectRatio="xMidYMax slice">`;
    s += `<rect width="${largeur}" height="${hauteur}" fill="#F3F6FA"/>`;
    // trame de calque
    for (let x = 0; x < largeur; x += 32) s += `<line x1="${x}" y1="0" x2="${x}" y2="${sol}" stroke="#E3E9F1" stroke-width="1"/>`;
    for (let y = sol; y > 0; y -= 32) s += `<line x1="0" y1="${y}" x2="${largeur}" y2="${y}" stroke="#E3E9F1" stroke-width="1"/>`;
    // arbres d'alignement
    for (let k = 0; k < 4; k++) {
      const tx = (k < 2 ? x0 - 30 - k * 46 : x0 + lB + 30 + (k - 2) * 46) + r() * 10, tr = 13 + r() * 8;
      if (tx < 10 || tx > largeur - 10) continue;
      s += `<line x1="${tx}" y1="${sol}" x2="${tx}" y2="${sol - 26}" stroke="${trait}" stroke-width="1.6"/><circle cx="${tx}" cy="${sol - 26 - tr}" r="${tr}" fill="#fff" stroke="${trait}" stroke-width="1.6"/>`;
    }
    // volume principal
    s += `<rect x="${x0}" y="${y0}" width="${lB}" height="${hB}" fill="#fff" stroke="${trait}" stroke-width="2"/>`;
    if (attique) s += `<rect x="${x0 + lT}" y="${y0 - hE}" width="${lB - 2 * lT}" height="${hE}" fill="#fff" stroke="${trait}" stroke-width="2"/>`;
    // socle et fenêtres
    s += `<line x1="${x0}" y1="${sol - hE - 4}" x2="${x0 + lB}" y2="${sol - hE - 4}" stroke="${trait}" stroke-width="1.4"/>`;
    const balcons = r() > 0.35;
    for (let e = 0; e < etages; e++) {
      const y = sol - (e + 1) * hE - 4;
      for (let t = 0; t < travees; t++) {
        const x = x0 + 12 + t * lT + lT * 0.22, w = lT * 0.56;
        if (e === 0) { if (t === Math.floor(travees / 2)) s += `<rect x="${x - 2}" y="${y + 6}" width="${w + 4}" height="${hE - 6}" fill="#E3E9F1" stroke="${trait}" stroke-width="1.4"/>`; else s += `<rect x="${x}" y="${y + 6}" width="${w}" height="${hE - 12}" fill="none" stroke="${fin}" stroke-width="1.2"/>`; continue; }
        s += `<rect x="${x}" y="${y + 5}" width="${w}" height="${hE - 9}" fill="none" stroke="${trait}" stroke-width="1.3"/><line x1="${x + w / 2}" y1="${y + 5}" x2="${x + w / 2}" y2="${y + hE - 4}" stroke="${fin}" stroke-width="1"/>`;
        if (balcons && (t + e) % 2 === 0) s += `<rect x="${x - 5}" y="${y + hE - 9}" width="${w + 10}" height="5" fill="#fff" stroke="${trait}" stroke-width="1.3"/>`;
      }
    }
    if (attique) for (let t = 1; t < travees - 1; t++) { const x = x0 + 12 + t * lT + lT * 0.22; s += `<rect x="${x}" y="${y0 - hE + 6}" width="${lT * 0.56}" height="${hE - 10}" fill="none" stroke="${trait}" stroke-width="1.3"/>`; }
    s += `<line x1="0" y1="${sol}" x2="${largeur}" y2="${sol}" stroke="${trait}" stroke-width="2.2"/></svg>`;
    return s;
  }
  racine.facadeSVG = facadeSVG;
  if (typeof module !== 'undefined') module.exports = { facadeSVG };
})(typeof window !== 'undefined' ? window : globalThis);
