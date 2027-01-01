'use strict';
/*
 * Lecteurs propres à chaque promoteur, écrits d'après le diagnostic de leur site (scripts/diagnostic-promoteur.js).
 * Chaque lecteur reçoit la page ({ $, html, url, json }) et renvoie des lots au format de l'extracteur :
 *   { ref, typologie, pieces, surface, annexes, etage, prixAffiche, tvaAffichee, typePrix, url }
 *   tvaSure : taux lu en clair à côté du prix (le contrôle TVA de la page ne le remet pas en cause)
 * Un lecteur peut aussi renvoyer { lots, programme } pour corriger le nom, la ville ou le code postal lus sur la page.
 * Un lecteur qui ne trouve rien renvoie [] : l'extracteur générique prend alors le relais.
 * Les parkings, commerces et lots à prix maîtrisé ou social sont écartés. Les maisons sont gardées avec nature: 'maison' :
 * le site résidence principale les propose, l'offre Jeanbrun (logement collectif) les écarte à l'export.
 */
// chargement différé : extraction.js utilise lui-même ces lecteurs
const outils = () => require('./extraction');
const parseSurface = v => outils().parseSurface(v);
const parseTypologie = (v, p) => outils().parseTypologie(v, p);
const parseEtage = v => outils().parseEtage(v);

const nombre = t => { const v = parseFloat(String(t ?? '').replace(/[\s  ]/g, '').replace(',', '.').replace(/[^\d.]/g, '')); return isFinite(v) ? v : null; };
const tvaDe = t => { const m = String(t || '').match(/(\d+(?:[.,]\d+)?)\s*%/); return m ? nombre(m[1]) / 100 : null; };
const MAISON = /maison|villa|pavillon/i;
const natureDe = t => (MAISON.test(String(t || '')) ? { nature: 'maison' } : {});
const lot = (o) => ({ ref: null, typologie: null, pieces: null, surface: null, annexes: null, etage: null, prixAffiche: null, tvaAffichee: 0.2, typePrix: 'lot', url: null, ...o });

/* Procivis : chaque page de lot liste les autres lots du programme
   <li><a href="/acheter/programmes-neuf/…/<programme>/<lot>">Appartement T2 de 43,24 m² à 175 000 € - Réf. 290142</a></li> */
function procivis({ $, html }) {
  const tva = /tva\s*(?:à|a|réduite)?\s*5[,.]5/i.test(html) ? 0.055 : 0.2;
  const lots = [];
  $('li > a[href*="/acheter/programmes-neuf/"]').each((_, a) => {
    const t = $(a).text().replace(/[\s\u00a0\u202f]+/g, ' ').trim();
    const m = t.match(/^(?:Appartement|Maison|Villa)\s*(T\d|studio)?\s*de\s*([\d.,]+)\s*m²\s*à\s*([\d\s.,]+)\s*€(?:\s*-\s*Réf\.\s*(\S+))?/i);
    if (!m) return;
    const ty = parseTypologie(m[1] || '', null);
    lots.push(lot({ ...natureDe(t.split(' ')[0]), ref: m[4] || null, typologie: ty.typologie, pieces: ty.pieces, surface: nombre(m[2]), prixAffiche: nombre(m[3]), tvaAffichee: tva, url: $(a).attr('href') }));
  });
  // nom du programme : bloc « Programme » → « SYLVA (Réf. : A1486) », puis la livraison
  const bloc = $('p').filter((_, x) => $(x).text().trim() === 'Programme').first().nextAll('p');
  const nom = bloc.eq(0).text().replace(/\(\s*Réf\.?[^)]*\)/i, '').replace(/\s+/g, ' ').trim() || null;
  const livraison = (bloc.eq(1).text().match(/(?:1er|\d+e)\s+trimestre\s+\d{4}|\d{4}/i) || [])[0] || null;
  // Procivis vend beaucoup en bail réel solidaire (BRS) ou en location-accession (PSLA) : résidence principale seulement
  const texte = $('main').text() || $('body').text();
  const accession = /bail\s+r[ée]el\s+(?:et\s+)?solidaire|\bBRS\b|\bPSLA\b|location[- ]accession|prix\s+ma[îi]tris/i.test(texte);
  return { lots, programme: { nom, livraison, accession } };
}

/* Marignan : tableau par typologie, colonnes « Prix TVA 20 % » et « Prix TVA réduite** » (badge « TVA 5.5% »).
   Les données structurées de la page ne donnent que le prix à TVA réduite : on lit donc le tableau. */
function marignan({ $ }) {
  const lots = [];
  $('tr').filter((_, tr) => $(tr).find('td.lot-type').length).each((_, tr) => {
    const r = $(tr);
    const type = r.find('td.lot-type').text().trim();
    if (!/appartement|studio|maison|villa/i.test(type)) return;
    const prix = {};
    r.find('.lot-prix-ligne').each((_, l) => {
      const titre = $(l).find('.lot-prix-titre').text(), v = nombre($(l).find('.lot-prix-valeur').text());
      if (v) prix[/20\s*%/.test(titre) ? 't20' : /r[ée]duite|5[,.]5|\b7\s*%|10\s*%/i.test(titre) ? 'reduite' : 'autre'] = v;
    });
    // colonnes du tableau, si la version mobile des prix est absente
    if (!Object.keys(prix).length) {
      const entetes = r.closest('table').find('thead th').map((_, th) => $(th).text().trim()).get();
      r.children('td').each((i, td) => { const v = nombre($(td).text()); const h = entetes[i] || ''; if (v && /prix/i.test(h)) prix[/20\s*%/.test(h) ? 't20' : /r[ée]duite/i.test(h) ? 'reduite' : 'autre'] = v; });
    }
    const p = prix.t20 ? { prix: prix.t20, tva: 0.2 } : prix.autre ? { prix: prix.autre, tva: 0.2 } : prix.reduite ? { prix: prix.reduite, tva: 0.055 } : null;
    if (!p) return; // « Prix sur demande »
    const ty = parseTypologie(type, null);
    const details = r.find('td.lot-detail').map((_, x) => $(x).text().trim()).get();
    lots.push(lot({ ...natureDe(type), ref: r.find('[data-lot]').attr('data-lot') || null, typologie: ty.typologie, pieces: ty.pieces,
      surface: parseSurface(r.find('td.lot-surface').text()), etage: parseEtage(details[0]), prixAffiche: p.prix, tvaAffichee: p.tva, tvaSure: p.tva === 0.2 && !!prix.t20 }));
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
    if (nature && !/appartement|maison|villa/i.test(nature)) return;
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
    lots.push(lot({ ...natureDe(nature), ref: ref ? ref.toUpperCase() : null, typologie: ty.typologie, pieces: ty.pieces, surface: nombre(r.attr('data-surface')) || parseSurface(r.text()),
      etage: r.attr('data-floor') != null ? nombre(r.attr('data-floor')) : null, prixAffiche: p20.prix, tvaAffichee: p20.tva || 0.2, tvaSure: !!p20.tva }));
  });
  return lots;
}

/* Pichet : un bloc par typologie <div class="lots" data-nature="Appartements" data-typology="T3">,
   avec en tête « À partir de 155 805 € » (et « Jusqu'à … »), puis une ligne par lot (Lot, Surface, Etage, Extérieur)
   SANS prix : on retient pour chaque typologie le prix « à partir de » avec la plus petite surface disponible. */
function pichet({ $ }) {
  const lots = [];
  $('.lots[data-typology]').each((_, bloc) => {
    const b = $(bloc);
    if (!/appartement|maison|villa/i.test(b.attr('data-nature') || 'appartement')) return;
    const ty = parseTypologie(b.attr('data-typology'), null);
    // une colonne par taux (« PRIX TVA 5.5% », « PRIX TVA 10% », « PRIX TVA 20% ») : prix « à partir de » à TVA 20 %
    // s'il est publié, sinon le prix à TVA réduite avec son taux
    const colonnes = b.find('.header-lots .lots-details-item').map((_, it) => {
      const p = $(it).find('.lots-price').first().clone(); p.find('.index').remove();
      return { prix: nombre(p.text()), tva: tvaDe($(it).find('.title-price').text()) };
    }).get().filter(c => c.prix);
    const choix = colonnes.find(c => c.tva === 0.2) || colonnes.filter(c => c.tva).sort((a, c) => c.tva - a.tva)[0] || null;
    const prix = choix ? [choix.prix] : b.find('.header-lots .lots-price').map((_, p) => { const c = $(p).clone(); c.find('.index').remove(); return nombre(c.text()); }).get().filter(Boolean);
    if (!prix.length) return;
    const lignes = b.find('.item-lots').map((_, el) => {
      const v = $(el).find('.value').map((_, x) => $(x).text().trim()).get();
      return { ref: v[0] || null, surface: parseSurface(v.find(x => /m²/.test(x)) || v[1]), etage: parseEtage(v[2]) };
    }).get().filter(l => l.surface).sort((a, c) => a.surface - c.surface);
    if (!lignes.length) return;
    const unique = lignes.length === 1 && prix.length === 1;
    lots.push(lot({ ...natureDe(b.attr('data-nature')), ref: unique ? lignes[0].ref : null, typologie: ty.typologie, pieces: ty.pieces, surface: lignes[0].surface, etage: unique ? lignes[0].etage : null,
      prixAffiche: Math.min(...prix), tvaAffichee: choix?.tva || 0.2, tvaSure: !!choix?.tva, typePrix: 'a_partir_de' }));
  });
  return lots;
}

/* BNP Paribas Immobilier : grille de prix par typologie (li.accordion-item, titre « 3 pièces »),
   une ligne par lot : .views-field-field-reference-interne-lot, -surface, -floor, prix -prix-ttc-vingt + taux.
   La ville et le département sont dans le titre : <span class="program--city">, <span class="program--dept">. */
function bnp({ $, url }) {
  const lots = [];
  $('#gridAccordion > li, .accordion-item').each((_, it) => {
    const g = $(it);
    const titre = g.find('.area_1_title').first().text().trim();
    if (/parking|commerce/i.test(titre)) return;
    const ty = parseTypologie(titre, null);
    g.find('.lot-inner-wrapper').each((_, el) => {
      const r = $(el);
      const prix = nombre(r.find('[class*="views-field-field-prix-ttc"]').first().text());
      if (!prix) return;
      lots.push(lot({ ...natureDe(titre), ref: r.find('.views-field-field-reference-interne-lot').text().trim() || null, typologie: ty.typologie, pieces: ty.pieces,
        surface: parseSurface(r.find('.views-field-field-surface').text()), etage: parseEtage(r.find('.views-field-field-floor').text()),
        prixAffiche: prix, tvaAffichee: tvaDe(r.find('[class*="views-field-field-taux-tva"]').text()) || 0.2, tvaSure: !!tvaDe(r.find('[class*="views-field-field-taux-tva"]').text()) }));
    });
  });
  const ville = $('h1 .program--city').text().trim();
  const dep = ($('h1 .program--dept').text().match(/\d{2,3}|2[AB]/i) || [])[0];
  const cp = (decodeURIComponent(new URL(url).pathname).match(/-(\d{5})\/[^/]+\/?$/) || [])[1];
  return { lots, programme: { nom: $('h1 .program--name').text().trim() || null, ville: ville || null, departementIndice: dep || null, codePostal: cp || null } };
}

/* Demathieu Bard Immobilier : accordéon par typologie (h3 > .typologie « Studio », « 2 pièces »),
   puis <ul class="lots typologie"> : en-tête (N° de lot, Surface, Prestations, Orientation, Étage, Prix TVA 20%)
   et une ligne <li data-numero="3-A.4.1"> par lot. Ville et code postal dans l'en-tête de la fiche. */
function demathieu({ $ }) {
  const lots = [];
  $('.accordion.lots h3').each((_, h) => {
    const typo = $(h).find('.typologie').text().trim();
    if (!typo || /parking|commerce|local/i.test(typo)) return;
    const ty = parseTypologie(typo, null);
    const liste = $(h).next().find('ul.lots');
    const entete = liste.find('li.list-header > div').map((_, d) => $(d).text().trim()).get();
    const col = re => entete.findIndex(t => re.test(t));
    const iSurf = col(/surface/i), iEt = col(/étage|etage/i), iPresta = col(/prestation/i);
    // colonnes de prix (« Prix TVA 5,5 % », « Prix TVA 20 % ») : celle à TVA 20 % d'abord, si elle est renseignée
    const colonnesPrix = entete.map((t, i) => ({ i, tva: tvaDe(t) })).filter(x => /prix/i.test(entete[x.i])).sort((a, b) => (b.tva === 0.2) - (a.tva === 0.2));
    liste.find('li[data-numero]').each((_, li) => {
      const c = $(li).children('div').map((_, d) => { const x = $(d).clone(); x.find('.mobile_only').remove(); return x.text().replace(/[\s  ]+/g, ' ').trim(); }).get();
      const choix = colonnesPrix.map(x => ({ prix: nombre((c[x.i] || '').match(/[\d\s.]+(?=\s*€)/)?.[0]), tva: x.tva })).find(x => x.prix);
      if (!choix) return;
      const prix = choix.prix, tvaEntete = choix.tva;
      lots.push(lot({ ...natureDe(typo), ref: $(li).attr('data-numero') || c[0] || null, typologie: ty.typologie, pieces: ty.pieces, surface: parseSurface(c[iSurf]),
        annexes: iPresta >= 0 ? (parseSurface((c[iPresta].match(/\(([\d.,]+\s*m²)\)/) || [])[1]) || null) : null,
        etage: parseEtage(c[iEt]), prixAffiche: prix, tvaAffichee: tvaEntete || 0.2, tvaSure: !!tvaEntete }));
    });
  });
  const villeBrute = $('.pr-header_content__place___city').first().text().replace(/\s+/g, ' ').trim();
  const ville = villeBrute ? villeBrute.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, m => m.toUpperCase()).replace(/ (\d+)eme Arrondissement$/i, ' $1e Arrondissement') : null;
  const cp = ($('.pr-header_content__place___cp').first().text().match(/\d{5}/) || [])[0] || null;
  return { lots, programme: { nom: $('h1.pr-header_content__name').text().replace(/\s+/g, ' ').trim() || null, ville, codePostal: cp } };
}

/* Icade : une carte par lot <div class="block-lot"> : .ref « n°2001 », .title (« Studio », « 2 pièces ») + .sub (surface),
   .info li (étage…), un ou plusieurs prix .price-container (.price + .tva « TVA 20% » / « TVA 5.5% »). */
function icade({ $ }) {
  const lots = [];
  $('.block-lot').each((_, el) => {
    const r = $(el);
    const titre = r.find('.title > span').first().text().trim() || r.find('.title').text().trim();
    if (/parking|commerce|local/i.test(titre)) return;
    const prix = r.find('.price-container').map((_, p) => ({ prix: nombre($(p).find('.price').text()), tva: tvaDe($(p).find('.tva').text()) })).get().filter(p => p.prix);
    const p = prix.find(x => x.tva === 0.2) || prix[0];
    if (!p) return;
    const ty = parseTypologie(titre, null);
    const infos = r.find('.info li').map((_, x) => $(x).text().trim()).get();
    lots.push(lot({ ...natureDe(titre), ref: (r.find('.ref').first().text().replace(/^\s*n°\s*/i, '').trim()) || null, typologie: ty.typologie, pieces: ty.pieces,
      surface: parseSurface(r.find('.title .sub').text()), etage: parseEtage(infos.find(x => /rdc|étage|etage|^r\+?\d|^\d/i.test(x)) || null),
      prixAffiche: p.prix, tvaAffichee: p.tva || 0.2, tvaSure: !!p.tva }));
  });
  return lots;
}

/* Vinci Immobilier : la page charge ses lots par l'API /api/offres/lotsV4/batch (un objet par programme,
   lots regroupés par nature : Appartement, Maison, Parking…). Résidences gérées et prix maîtrisés écartés. */
/* objets JSON inclus dans le code de la page, repérés par leur début (ex. '{"titre":'), extraits en équilibrant les accolades */
function objetsJSON(texte, debut) {
  const out = [];
  for (let i = texte.indexOf(debut); i >= 0; i = texte.indexOf(debut, i + 1)) {
    let prof = 0, chaine = false, echap = false, j = i;
    for (; j < texte.length; j++) {
      const c = texte[j];
      if (chaine) { if (echap) echap = false; else if (c === '\\') echap = true; else if (c === '"') chaine = false; continue; }
      if (c === '"') chaine = true; else if (c === '{') prof++; else if (c === '}' && --prof === 0) break;
    }
    try { out.push(JSON.parse(texte.slice(i, j + 1))); } catch { /* fragment non JSON (texte échappé) */ }
  }
  return out;
}

function vinci({ json, url, html }) {
  const lots = [];
  // la page peut charger d'autres programmes (suggestions) : on ne garde que le sien (nid = identifiant final de l'adresse)
  const nid = (String(url || '').match(/-(\d+)\/?(?:[?#].*)?$/) || [])[1];
  let tous = (json || []).filter(j => /\/api\/offres\/lotsV4\//.test(j.url)).flatMap(j => [].concat(j.data || [])).filter(Boolean);
  // sans réponse de l'API (page lue sans navigateur) : les mêmes données sont incluses dans la page
  if (!tous.length && html) tous = objetsJSON(html, '{"titre":').filter(p => p && p.lots && typeof p.lots === 'object' && ('reference_operation' in p || 'residenceGeree' in p));
  const siens = nid && tous.some(p => String(p.nid) === nid) ? tous.filter(p => String(p.nid) === nid) : tous;
  for (const j of [{ data: siens }]) {
    for (const prog of j.data) {
      if (!prog) continue;
      // résidence gérée : on ne garde que les lots que Vinci déclare éligibles au Jeanbrun (location nue)
      const geree = +prog.residenceGeree === 1;
      // groupes de lots indexés par nature (« Appartement ») ou par typologie (« 2 pièces ») selon les programmes
      for (const [cle, groupe] of Object.entries(prog.lots || {})) {
        const nature = groupe.nature_simplifiee || cle;
        if (!/appartement|maison|villa/i.test(nature)) continue;
        for (const l of groupe.lots || []) {
          if (l.field_statut && !/libre|disponible/i.test(l.field_statut)) continue;
          if ((+l.prix_maitrises || 0) > 0 || (+l.prix_social || 0) > 0 || l.is_fictitious) continue;
          if (geree && !(Array.isArray(l.field_dispositif) && l.field_dispositif.some(d => /jeanbrun/i.test(d)))) continue;
          const prix20 = +l.field_prix_tx_de_tva_normal || 0;
          const prix = prix20 || +l.field_prix_tva_reduite || 0;
          if (!prix) continue;
          const ty = parseTypologie(l.field_typologie_lot || groupe.field_typologie_lot || l.type_de_lot || '', +groupe.nombre_pieces || null);
          const annexes = ['field_surface_terrasse', 'field_surface_loggia', 'field_surface_balcon', 'field_surface_jardin'].reduce((s, k) => s + (+l[k] || 0), 0);
          lots.push(lot({ ...natureDe(nature), ref: l.field_numero_lot || l.nid || null, typologie: ty.typologie, pieces: ty.pieces, surface: +l.field_surface_habitable || null,
            annexes: annexes || null, etage: parseEtage(l.field_etage), prixAffiche: prix, tvaAffichee: prix20 ? (+l.taux_tva_normale || 20) / 100 : (+l.taux_tva_reduite || 5.5) / 100, tvaSure: true }));
        }
      }
    }
  }
  return lots;
}

/* Quartus : les lots sont dans la page programme (accordéon fermé, déjà présent dans le HTML), groupés par typologie
   <div class="content_lot"><div class="header_lot"><p class="pieces">T2</p>…</div>
     <div class="body_lot"><div class="item_lot"> .col_lot.lot (réf.) · .floor · .size · .more (Terrasse 26.22 m², Jardin…)
       · .price .value (prix remisé ; .not-barred-value = prix barré) · .lot-details a (page du lot)
   Les groupes « PARKING », « CAVE »… sont écartés. Nom, adresse et coordonnées : JSON-LD de la page. */
function quartus({ $, html }) {
  const lots = [];
  // étiquette du programme « TVA 5.5 » : tous les prix affichés sont à TVA réduite (confirmé par Quartus, décembre 2026)
  const etiquette = $('.tag-label-black').map((_, e) => $(e).text()).get().join(' ');
  const tvaProgramme = /TVA\s*5[.,]5/i.test(etiquette) ? 0.055 : /TVA\s*7\b/i.test(etiquette) ? 0.07 : null;
  $('.content_lot').each((_, g) => {
    const entete = $(g).find('.header_lot .pieces').first().text().replace(/\s+/g, ' ').trim();
    if (!/^(T\s*\d|studio|maison|villa)/i.test(entete)) return; // parkings, caves, commerces
    const ty = parseTypologie(entete, null);
    $(g).find('.item_lot').each((_, el) => {
      const col = c => $(el).find(`.col_lot.${c}`).first();
      const prixTxt = col('price').find('.value').first().text() || col('price').text();
      const prixAffiche = nombre(prixTxt);
      const surface = parseSurface(col('size').text());
      if (!prixAffiche || !surface) return; // « Prix sur demande »
      // annexes : terrasses, balcons et loggias (les jardins ne comptent pas dans la surface utile)
      let annexes = 0;
      col('more').find('p').each((_, x) => { const t = $(x).text().replace(/\s+/g, ' '); if (/terrasse|balcon|loggia/i.test(t)) annexes += parseSurface(t) || 0; });
      lots.push(lot({ ...natureDe(entete),
        ref: col('lot').text().replace(/\s+/g, ' ').trim() || null, typologie: ty.typologie, pieces: ty.pieces, surface,
        annexes: annexes ? Math.round(annexes * 100) / 100 : null, etage: parseEtage(col('floor').text().trim()),
        prixAffiche, tvaAffichee: tvaDe(prixTxt) || tvaProgramme || 0.2, ...(tvaProgramme ? { tvaSure: true } : {}),
        url: $(el).find('.lot-details a[href]').attr('href') || null
      }));
    });
  });
  const livraison = (String(html).match(/Livraison\s*:\s*([^<\n]{3,40})/i) || [])[1];
  return { lots, programme: { livraison: livraison ? livraison.replace(/\s+/g, ' ').replace(/(\d)\s*(?:ème|eme|e)\b/i, '$1e').replace(/1\s*er\b/i, '1er').trim() : null } };
}

/* MDH Promotion : un tableau par typologie (Lot · Surface · Annexes · Prix · Plans), dans un accordéon dont l'en-tête dit « 2 pièces …
   15 lots disponibles ». Le prix affiché est souvent à TVA réduite ; le lien « Simulation Jeanbrun » de la ligne porte le prix à
   TVA 20 % (?prix=185046.73&surface=45.35&annexe=13.34) : c'est lui qu'on retient, et le prix affiché devient le prix réduit. */
function mdh({ $, url }) {
  const lots = [];
  $('table tr').each((_, tr) => {
    const c = $(tr).find('td');
    if (c.length < 4) return;
    const texte = i => $(c[i]).text().replace(/[\s\u00a0\u202f]+/g, ' ').trim();
    const affiche = nombre((c.map((i) => texte(i)).get().join(' ').match(/(\d{1,3}(?: \d{3})+)\s*€/) || [])[1]);
    const surface = parseSurface(texte(1));
    if (!affiche || !surface || /\b(vendu|réservé|optionné|sous option)\b/i.test($(tr).text())) return;
    // typologie : en-tête de l'accordéon qui contient le tableau
    let type = '';
    for (let e = $(tr).closest('table'), n = 0; n < 6 && e.length && !type; n++, e = e.parent()) {
      const t = e.prevAll().map((_, x) => $(x).text().replace(/\s+/g, ' ')).get().find(t => /lots? disponibles?/i.test(t));
      if (t) type = (t.match(/studio|\d\s*pi[eè]ces?|maison|villa/i) || [''])[0];
    }
    const ty = parseTypologie(type, null), lien = $(tr).find('a[href*="jeanbrun"][href*="prix="]').attr('href');
    let q = null; try { q = lien ? new URL(lien, url).searchParams : null; } catch { /* lien illisible */ }
    const plein = q ? +q.get('prix') : 0, taux = plein > affiche ? [0.055, 0.07, 0.1].find(t => Math.abs(affiche / plein * 1.2 - 1 - t) < 0.002) : null;
    const etage = texte(0).match(/(\d{1,2})\s*(?:er|e|ème)\s*étage|(rdc|rez)/i);
    lots.push(lot({ ...natureDe(type), ref: texte(0).split(' ')[0] || null, typologie: ty.typologie, pieces: ty.pieces, surface,
      annexes: q && +q.get('annexe') > 0 ? +q.get('annexe') : null, etage: etage ? (etage[2] ? 0 : +etage[1]) : null,
      ...(taux ? { prixAffiche: Math.round(plein), prixReduit: affiche, tvaReduite: taux, tvaSure: true } : { prixAffiche: affiche, ...(plein && Math.abs(plein - affiche) < 2 ? { tvaSure: true } : {}) }) }));
  });
  // visuel du programme : « Les Allées du Bois à Melun (77000) »
  const m = $('img[alt]').map((_, i) => $(i).attr('alt')).get().map(a => a.match(/^(.+) à (.+?) \((\d{5})\)$/)).find(Boolean);
  return { lots, programme: m ? { nom: m[1].trim(), ville: m[2].trim(), codePostal: m[3] } : {} };
}

// Urbat (filiale de Vinci Immobilier) : ses programmes renvoient vers les pages de vinci-immobilier.com, lues comme celles de Vinci
const LECTEURS = { 'mdh-promotion': mdh, procivis, marignan, emerige, pichet, 'vinci-immobilier': vinci, urbat: vinci, 'bnp-paribas-immobilier': bnp, 'demathieu-bard-immobilier': demathieu, icade, quartus };

module.exports = { LECTEURS, procivis, marignan, emerige, pichet, vinci, bnp, demathieu, icade, quartus, mdh };
