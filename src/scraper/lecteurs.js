'use strict';
/*
 * Lecteurs propres à chaque promoteur, écrits d'après le diagnostic de leur site (scripts/diagnostic-promoteur.js).
 * Chaque lecteur reçoit la page ({ $, html, url, json }) et renvoie des lots au format de l'extracteur :
 *   { ref, typologie, pieces, surface, annexes, etage, prixAffiche, tvaAffichee, typePrix, url }
 * Un lecteur qui ne trouve rien renvoie [] : l'extracteur générique prend alors le relais.
 * Les maisons, parkings, commerces et lots à prix maîtrisé ou social sont écartés (Jeanbrun : logement collectif).
 */
// chargement différé : extraction.js utilise lui-même ces lecteurs
const outils = () => require('./extraction');
const parseSurface = v => outils().parseSurface(v);
const parseTypologie = (v, p) => outils().parseTypologie(v, p);
const parseEtage = v => outils().parseEtage(v);

const nombre = t => { const v = parseFloat(String(t ?? '').replace(/[\s  ]/g, '').replace(',', '.').replace(/[^\d.]/g, '')); return isFinite(v) ? v : null; };
const tvaDe = t => { const m = String(t || '').match(/(\d+(?:[.,]\d+)?)\s*%/); return m ? nombre(m[1]) / 100 : null; };
const lot = (o) => ({ ref: null, typologie: null, pieces: null, surface: null, annexes: null, etage: null, prixAffiche: null, tvaAffichee: 0.2, typePrix: 'lot', url: null, ...o });

/* Procivis : chaque page de lot liste les autres lots du programme
   <li><a href="/acheter/programmes-neuf/…/<programme>/<lot>">Appartement T2 de 43,24 m² à 175 000 € - Réf. 290142</a></li> */
function procivis({ $, html }) {
  const tva = /tva\s*(?:à|a|réduite)?\s*5[,.]5/i.test(html) ? 0.055 : 0.2;
  const lots = [];
  $('li > a[href*="/acheter/programmes-neuf/"]').each((_, a) => {
    const t = $(a).text().replace(/[\s  ]+/g, ' ').trim();
    const m = t.match(/^Appartement\s*(T\d|studio)?\s*de\s*([\d.,]+)\s*m²\s*à\s*([\d\s.,]+)\s*€(?:\s*-\s*Réf\.\s*(\S+))?/i);
    if (!m) return;
    const ty = parseTypologie(m[1] || '', null);
    lots.push(lot({ ref: m[4] || null, typologie: ty.typologie, pieces: ty.pieces, surface: nombre(m[2]), prixAffiche: nombre(m[3]), tvaAffichee: tva, url: $(a).attr('href') }));
  });
  return lots;
}

/* Emerige : une ligne par lot
   <div class="table__content__dropdown__lot" data-price="650000" data-surface="44.69" data-floor="6"> … part--type « Studio » … prix + « TVA 20% » */
function emerige({ $ }) {
  const lots = [];
  $('.table__content__dropdown__lot').each((_, el) => {
    const r = $(el);
    const groupe = r.closest('.table__content__group');
    const nature = groupe.find('.table__content__resume__datas__type span').first().text().trim();
    if (nature && !/appartement/i.test(nature)) return;
    const typeTxt = r.find('[class*="part--type"]').first().text().trim() || groupe.find('.table__content__resume__datas__type').text().replace(nature, '').trim();
    // prix de la ligne avec leur taux : on retient le prix à TVA 20 % s'il est affiché
    const prix = [];
    r.find('[class*="price"]').each((_, p) => {
      const t = $(p).text().replace(/[\s  ]+/g, ' ');
      for (const m of t.matchAll(/([\d][\d\s.]*)\s*€\s*(?:TVA\s*([\d.,]+)\s*%)?/gi)) prix.push({ prix: nombre(m[1]), tva: m[2] ? nombre(m[2]) / 100 : null });
    });
    const p20 = prix.find(p => p.tva === 0.2) || prix.find(p => p.tva) || (r.attr('data-price') ? { prix: nombre(r.attr('data-price')), tva: 0.2 } : null);
    if (!p20 || !p20.prix) return;
    const lien = r.find('a[href*="lotSlug="]').attr('href') || '';
    const ref = (lien.match(/lotSlug=([^&]+)/) || [])[1] || null;
    const ty = parseTypologie(typeTxt, null);
    lots.push(lot({ ref: ref ? ref.toUpperCase() : null, typologie: ty.typologie, pieces: ty.pieces, surface: nombre(r.attr('data-surface')) || parseSurface(r.text()),
      etage: r.attr('data-floor') != null ? nombre(r.attr('data-floor')) : null, prixAffiche: p20.prix, tvaAffichee: p20.tva || 0.2 }));
  });
  return lots;
}

/* Pichet : un bloc par typologie <div class="lots" data-nature="Appartements" data-typology="T3">,
   puis une ligne par lot <div class="item-lots" data-lot-id="…"> : Lot, Surface, Etage, Extérieur, prix */
function pichet({ $ }) {
  const lots = [];
  $('.lots[data-typology]').each((_, bloc) => {
    const b = $(bloc);
    if (!/appartement/i.test(b.attr('data-nature') || 'appartement')) return;
    const ty = parseTypologie(b.attr('data-typology'), null);
    b.find('.item-lots').each((_, el) => {
      const r = $(el);
      // texte cellule par cellule (.text() collerait « A12 » et « 43 m² »)
      const cellules = r.find('*').filter((_, c) => !$(c).children().length).map((_, c) => $(c).text().trim()).get().filter(Boolean);
      const t = cellules.join(' | ').replace(/[\s  ]+/g, ' ');
      const valeurs = r.find('.value').map((_, v) => $(v).text().trim()).get();
      const prix = (r.find('[class*="price"]').text().replace(/[\s  ]+/g, ' ').match(/(\d[\d\s.]{3,})\s*€/) || t.match(/(\d[\d\s.]{3,})\s*€/) || [])[1];
      const surface = parseSurface(cellules.find(c => /m²/.test(c)) || valeurs[1]);
      if (!prix || !surface) return;
      lots.push(lot({ ref: valeurs[0] || r.attr('data-lot-id') || null, typologie: ty.typologie, pieces: ty.pieces, surface,
        etage: parseEtage(valeurs.find((v, k) => k >= 2 && /^(rdc|\d{1,2})$/i.test(v.trim()))), prixAffiche: nombre(prix), tvaAffichee: tvaDe((t.match(/TVA\s*[\d.,]+\s*%/i) || [])[0]) || 0.2 }));
    });
  });
  return lots;
}

/* Vinci Immobilier : la page charge ses lots par l'API /api/offres/lotsV4/batch (un objet par programme,
   lots regroupés par nature : Appartement, Maison, Parking…). Résidences gérées et prix maîtrisés écartés. */
function vinci({ json }) {
  const lots = [];
  for (const j of json || []) {
    if (!/\/api\/offres\/lotsV4\//.test(j.url)) continue;
    for (const prog of [].concat(j.data || [])) {
      if (!prog || +prog.residenceGeree === 1) continue;
      for (const [nature, groupe] of Object.entries(prog.lots || {})) {
        if (!/appartement/i.test(nature)) continue;
        for (const l of groupe.lots || []) {
          if (l.field_statut && !/libre|disponible/i.test(l.field_statut)) continue;
          if ((+l.prix_maitrises || 0) > 0 || (+l.prix_social || 0) > 0 || l.is_fictitious) continue;
          const prix20 = +l.field_prix_tx_de_tva_normal || 0;
          const prix = prix20 || +l.field_prix_tva_reduite || 0;
          if (!prix) continue;
          const ty = parseTypologie(l.type_de_lot || l.field_typologie_lot || '', +groupe.nombre_pieces || null);
          const annexes = ['field_surface_terrasse', 'field_surface_loggia', 'field_surface_balcon', 'field_surface_jardin'].reduce((s, k) => s + (+l[k] || 0), 0);
          lots.push(lot({ ref: l.field_numero_lot || l.nid || null, typologie: ty.typologie, pieces: ty.pieces, surface: +l.field_surface_habitable || null,
            annexes: annexes || null, etage: parseEtage(l.field_etage), prixAffiche: prix, tvaAffichee: prix20 ? (+l.taux_tva_normale || 20) / 100 : (+l.taux_tva_reduite || 5.5) / 100 }));
        }
      }
    }
  }
  return lots;
}

const LECTEURS = { procivis, emerige, pichet, 'vinci-immobilier': vinci };

module.exports = { LECTEURS, procivis, emerige, pichet, vinci };
