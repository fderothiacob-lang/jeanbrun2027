'use strict';
/* Lecteurs propres aux promoteurs, testés sur des extraits relevés par le diagnostic de leurs sites (décembre 2026) */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { extrairePage } = require('../src/scraper/extraction');
const F = n => fs.readFileSync(path.join(__dirname, 'fixtures/lecteurs', n), 'utf8');

test('Procivis : lots listés « Appartement de 69,23 m² à 337 000 € - Réf. 003 »', () => {
  const r = extrairePage(F('procivis.html'), 'https://www.procivis.fr/acheter/programmes-neuf/occitanie/gard/uzes/tjvcejfw/1gjfbb46', { promoteur: { id: 'procivis' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.ok(r.lots.length >= 2);
  const l = r.lots.find(x => x.ref === '003');
  assert.deepStrictEqual([l.surface, l.prixAffiche, l.tvaAffichee], [69.23, 337000, 0.2]);
  assert.match(l.url, /^https:\/\/www\.procivis\.fr\/acheter\//);
});

test('Emerige : prix à TVA 20 % retenu, maisons gardées à part', () => {
  const r = extrairePage(F('emerige.html'), 'https://www.emerige.com/ile-de-france/92/neuilly-sur-seine/collection-pierret/', { promoteur: { id: 'emerige' } });
  assert.strictEqual(r.origine, 'lecteur');
  const apparts = r.lots.filter(l => l.nature !== 'maison');
  assert.strictEqual(apparts.length, 1);
  assert.deepStrictEqual([apparts[0].ref, apparts[0].typologie, apparts[0].surface, apparts[0].prixAffiche, apparts[0].tvaAffichee, apparts[0].etage], ['B302', 'T2', 41.1, 282474, 0.2, 3]);
  assert.deepStrictEqual(r.lots.filter(l => l.nature === 'maison').map(l => [l.typologie, l.surface]), [['T3', 80.63]], 'maison gardée pour le site résidence principale');
});

test('Pichet : prix « à partir de » par typologie, avec la plus petite surface', () => {
  const r = extrairePage(F('pichet.html'), 'https://www.pichet.fr/programme-neuf/programme-immobilier-neuf-lormont-connexion-hestia', { promoteur: { id: 'pichet' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.deepStrictEqual(r.lots.map(l => [l.ref, l.typologie, l.surface, l.prixAffiche, l.typePrix, l.nature || 'appartement']), [[null, 'T3', 61, 155805, 'a_partir_de', 'appartement'], ['B05', 'T4', 92, 230609, 'a_partir_de', 'appartement'], ['M1', 'T4', 90, 320000, 'a_partir_de', 'maison']]);
});

test('BNP Paribas Immobilier : grille de prix par lot, ville et département du titre', () => {
  const r = extrairePage(F('bnp.html'), 'https://logement.bnpparibas.fr/logement-neuf/central-view', { promoteur: { id: 'bnp-paribas-immobilier' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.strictEqual(r.lots.length, 30);
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].etage, r.lots[0].prixAffiche, r.lots[0].tvaAffichee], ['C0134', 'T3', 71.8, 1, 349000, 0.2]);
  assert.deepStrictEqual([r.programme.nom, r.programme.ville, r.programme.departementIndice], ['Central View', 'Nanterre', '92']);
});

test('Demathieu Bard : lignes data-numero, prix à TVA 20 %, ville et code postal de l’en-tête', () => {
  const r = extrairePage(F('demathieu.html'), 'https://demathieu-bard-immobilier.com/programme/la-hora-lyon-2eme-arrondissement-appartement-neuf/', { promoteur: { id: 'demathieu-bard-immobilier' } });
  assert.strictEqual(r.lots.length, 63);
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].annexes, r.lots[0].etage, r.lots[0].prixAffiche], ['3-A.4.1', 'T1', 38.1, 6.4, 4, 260000]);
  assert.deepStrictEqual([r.programme.nom, r.programme.codePostal], ['LA HORA', '69002']);
});

test('Icade : une carte par lot, prix à TVA 20 % retenu quand deux taux sont affichés', () => {
  const r = extrairePage(F('icade.html'), 'https://www.icade-immobilier.com/programmes-immobiliers-neufs-montmagny/althea,p32148', { promoteur: { id: 'icade' } });
  assert.strictEqual(r.lots.length, 26);
  assert.ok(r.lots.every(l => l.tvaAffichee === 0.2 && l.surface > 20));
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].etage, r.lots[0].prixAffiche], ['2001', 'T1', 32.37, 0, 194000]);
});

test('Vinci Immobilier : API des lots, seuls les appartements libres au prix du marché', () => {
  const json = [{ url: 'https://www.vinci-immobilier.com/api/offres/lotsV4/batch?site=v4&refProgs=TEST', data: JSON.parse(F('vinci.json')) }];
  const r = extrairePage('<html><body><h1>Mosaik</h1></body></html>', 'https://www.vinci-immobilier.com/trouver-son-logement/mosaik-116023', { promoteur: { id: 'vinci-immobilier' }, jsonIntercepte: json });
  assert.strictEqual(r.lots.filter(l => l.nature !== 'maison').length, 1, 'prix maîtrisé, réservé, parking et résidence gérée hors Jeanbrun écartés');
  assert.ok(r.lots.filter(l => l.nature === 'maison').length <= 1, 'maison gardée à part');
  const tous = extrairePage('<html><body></body></html>', 'https://www.vinci-immobilier.com/trouver-son-logement/residence', { promoteur: { id: 'vinci-immobilier' }, jsonIntercepte: json });
  assert.ok(tous.lots.some(l => l.ref === 'G1' && l.prixAffiche === 176900), 'résidence gérée : lot déclaré éligible au Jeanbrun gardé');
  const a = r.lots.find(l => l.nature !== 'maison');
  assert.deepStrictEqual([a.ref, a.typologie, a.surface, a.annexes, a.etage, a.prixAffiche, a.tvaAffichee], ['A203', 'T2', 42.5, 6.2, 2, 231000, 0.2]);
});

test('Exclusion des programmes BRS et PSLA', () => {
  const { programmeAccession } = require('../src/scraper/persistance');
  assert.strictEqual(programmeAccession({ nom: 'Résidence Garibaldi BRS' }), true);
  assert.strictEqual(programmeAccession({ nom: 'Les Jardins' }, 'https://x.fr/logement-neuf-psla-angers'), true);
  assert.strictEqual(programmeAccession({ nom: 'Les Venelles du Landy' }, 'https://www.eiffage-immobilier.fr/logement-neuf-st-denis-les-venelles-du-landy'), false);
});

test('Marignan : prix à TVA 20 % du tableau (les données structurées ne donnent que le prix à TVA réduite)', () => {
  const r = extrairePage(F('marignan.html'), 'https://www.marignan-immobilier.com/habiter/programmes-neufs/le-jade-saint-denis-01095', { promoteur: { id: 'marignan' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.deepStrictEqual(r.lots.map(l => [l.ref, l.typologie, l.surface, l.etage, l.prixAffiche, l.tvaAffichee]),
    [['B001', 'T1', 37.07, 0, 183583, 0.2], ['A001', 'T2', 46.73, 0, 203602, 0.2], ['A101', 'T3', 66.08, 1, 250464, 0.2], ['A306', 'T4', 81.52, 3, 348853, 0.2]],
    'lots « Prix sur demande » ignorés');
});

test('Procivis : programme en bail réel solidaire repéré dans la description et écarté', () => {
  const { programmeAccession } = require('../src/scraper/persistance');
  const r = extrairePage(F('procivis-brs.html'), 'https://www.procivis.fr/acheter/programmes-neuf/pays-de-la-loire/loire-atlantique/nantes/daq7p3tr/z48jc7fa', { promoteur: { id: 'procivis' } });
  assert.strictEqual(r.lots.length, 15);
  assert.deepStrictEqual([r.programme.nom, r.programme.livraison, r.programme.accession], ['SYLVA', '4e trimestre 2028', true]);
  assert.strictEqual(programmeAccession(r.programme), true);
  assert.strictEqual(programmeAccession({ nom: 'Résidence du Parc', accession: false }), false);
  assert.strictEqual(programmeAccession({ nom: 'Vendu en Bail réel et Solidaire' }), true);
});

test('Vinci Immobilier : groupes par typologie (« 2 pièces »), prix TTC à TVA 20 % et non le prix hors taxes', () => {
  const r = extrairePage('<html><body><h1>Alba</h1></body></html>', 'https://www.vinci-immobilier.com/trouver-son-logement/alba-130686', { promoteur: { id: 'vinci-immobilier' }, jsonIntercepte: JSON.parse(F('vinci-alba.json')) });
  assert.strictEqual(r.origine, 'lecteur');
  assert.deepStrictEqual(r.lots.slice(0, 2).map(l => [l.ref, l.typologie, l.surface, l.prixAffiche, l.tvaAffichee]), [['LA102', 'T2', 47.05, 156700, 0.2], ['LA214', 'T2', 46.91, 165200, 0.2]]);
  assert.strictEqual(r.lots.length, 7);
  assert.ok(r.lots.every(l => l.typologie), 'typologie lue pour chaque lot');
});

test('Vinci Immobilier : page lue sans navigateur (données incluses dans la page), jamais de lecture générique', () => {
  const { PROMOTEURS } = require('../config/promoteurs');
  const vinci = PROMOTEURS.find(p => p.id === 'vinci-immobilier');
  const r = extrairePage(F('vinci-alba-page.html'), 'https://www.vinci-immobilier.com/trouver-son-logement/alba-130686', { promoteur: vinci });
  assert.strictEqual(r.origine, 'lecteur');
  assert.deepStrictEqual(r.lots.slice(0, 1).map(l => [l.ref, l.typologie, l.prixAffiche, l.tvaAffichee]), [['LA102', 'T2', 156700, 0.2]], 'prix TTC à TVA 20 %, pas le hors taxes (130 583 €)');
  const inconnue = extrairePage('<html><body><script type="application/ld+json">{"@type":"Offer","price":"99000","floorSize":40}</script></body></html>', 'https://www.vinci-immobilier.com/trouver-son-logement/x-1', { promoteur: vinci });
  assert.strictEqual(inconnue.lots.length, 0);
});

test('TVA, tous promoteurs : prix à TVA 20 % préféré, prix à TVA réduite recalculé, BRS marqué', () => {
  const cheerio = require('cheerio');
  const { verifierTVA } = require('../src/scraper/extraction');
  const lot = (prixAffiche, tvaAffichee = 0.2) => ({ ref: 'A1', typologie: 'T2', surface: 45, prixAffiche, tvaAffichee, typePrix: 'lot' });
  const page = corps => cheerio.load(`<html><body><nav>Nos offres BRS</nav><main>${corps}</main><footer>Mentions</footer></body></html>`);
  // 1. les deux prix publiés, le prix réduit lu par erreur comme un prix à 20 % : corrigé
  let r = verifierTVA(page('<p>Prix TVA réduite : 161 400 €</p><p>Prix TVA 20 % : 183 583 €</p>'), [lot(161400)]);
  assert.deepStrictEqual([r.lots[0].prixAffiche, r.lots[0].tvaAffichee, r.bilan.paires], [183583, 0.2, 1]);
  // prix à TVA 10 % (LLI) et à 20 % : corrigé aussi ; prix déjà à 20 % : inchangé
  r = verifierTVA(page('<p>Prix TVA 10 % : 143 642 €</p><p>Prix TVA 20 % : 156 700 €</p>'), [lot(143642), lot(156700)]);
  assert.deepStrictEqual(r.lots.map(l => [l.prixAffiche, l.tvaAffichee]), [[156700, 0.2], [156700, 0.2]]);
  // prix lu à TVA réduite (taux connu) alors que la page publie aussi le 20 % : on prend le 20 %
  r = verifierTVA(page('<p>149 500 € TVA 5,5 %</p><p>170 047 € TVA 20 %</p>'), [lot(149500, 0.055)]);
  assert.deepStrictEqual([r.lots[0].prixAffiche, r.lots[0].tvaAffichee], [170047, 0.2]);
  // liste serrée (Icade) : un prix marqué TVA 20 % n'est jamais apparié avec le lot voisin
  const liste = '<li>n°2001 194 000 €TVA 20%</li><li>n°1003 197 000 €TVA 20%</li><li>n°2302 254 800 €TVA 20% 224 000 €TVA 5.5%</li>';
  r = verifierTVA(page(liste), [lot(197000), lot(224000)]);
  assert.deepStrictEqual(r.lots.map(l => [l.prixAffiche, l.tvaAffichee]), [[197000, 0.2], [254800, 0.2]]);
  // mention collée au « € » (Emerige)
  r = verifierTVA(page('<p>2 pièces 41.10 m² 248 341 €TVA 5.5%282 474 €TVA 20%</p>'), [lot(248341)]);
  assert.deepStrictEqual([r.lots[0].prixAffiche, r.lots[0].tvaAffichee], [282474, 0.2]);
  // 2. page qui ne parle que de TVA réduite : prix recalculé depuis le hors taxes
  r = verifierTVA(page('<p>À partir de 111 500 € en TVA 5,5 %*</p>'), [lot(111500)]);
  assert.deepStrictEqual([r.lots[0].prixAffiche, r.lots[0].tvaAffichee, r.bilan.reduits], [111500, 0.055, 1]);
  r = verifierTVA(page('<p>Prix LLI : 143 642 € TVA 10 %</p>'), [lot(143642)]);
  assert.strictEqual(r.lots[0].tvaAffichee, 0.1, 'page à TVA 10 % seulement');
  // phrases commerciales : le prix reste un prix à TVA 20 %
  for (const phrase of ['Si ce logement est destiné à votre résidence principale, vous pouvez bénéficier d’une TVA à 5,5% (au lieu de 20%).',
    'En contrepartie, éligibilité à une TVA au taux réduit de 10%, un crédit d’impôt sur la taxe foncière.',
    'L’investisseur bénéficie d’une TVA réduite à 10% ainsi que d’une créance d’impôt.']) {
    r = verifierTVA(page(`<p>T2 à partir de 215 000 €</p><p>${phrase}</p>`), [lot(215000)]);
    assert.deepStrictEqual([r.lots[0].tvaAffichee, r.bilan.reduits], [0.2, 0], phrase);
  }
  // renvoi vers une note de TVA réduite
  r = verifierTVA(page('<p>T2 45 m² 215 000 €(3)</p><p>T3 62 m² 289 000 €(1)</p><p>(1) Prix TTC. (3) Taux de TVA réduit à 5,5% applicable sous conditions.</p>'), [lot(215000), lot(289000)]);
  assert.deepStrictEqual(r.lots.map(l => l.tvaAffichee), [0.055, 0.2]);
  // colonne « Prix TVA réduite » seule
  r = verifierTVA(page('<table><tr><th>Lot</th><th>Prix TVA réduite</th></tr><tr><td>A12</td><td>176 000 €</td></tr></table>'), [lot(176000)]);
  assert.strictEqual(r.lots[0].tvaAffichee, 0.055);
  // deux prix « à partir de » voisins sans taux écrit (T1 puis T2) : pas pris pour une paire
  r = verifierTVA(page('<p>T1 à partir de 139 417 €</p><p>T2 à partir de 158 667 €</p><p>Profitez de la TVA réduite à 5,5 %*</p>'), [lot(139417), lot(158667)]);
  assert.deepStrictEqual(r.lots.map(l => [l.prixAffiche, l.tvaAffichee]), [[139417, 0.2], [158667, 0.2]]);
  // page sans mention de TVA réduite : rien ne change (et « BRS » du menu ne compte pas)
  r = verifierTVA(page('<p>Prix : 199 000 €</p>'), [lot(199000)]);
  assert.deepStrictEqual([r.lots.length, r.lots[0].tvaAffichee], [1, 0.2]);
  // 3. programme en bail réel solidaire : lot à TVA 5,5 % seule écarté, lot à TVA 20 % gardé
  r = verifierTVA(page('<p>Vendu en Bail Réel Solidaire (BRS), TVA 5,5 %.</p><p>149 500 €</p><p>TVA 20 % : 230 000 €</p>'), [lot(149500, 0.055), lot(230000)]);
  // prix réservé à l'occupant : gardé avec une marque (site résidence principale), écarté de l'offre Jeanbrun à l'export
  assert.deepStrictEqual([r.lots.map(l => l.prixAffiche), r.lots.map(l => !!l.occupant), r.bilan.occupant], [[149500, 230000], [true, false], 1]);
});

test('Pichet et tableaux : la colonne de prix à TVA 20 % est retenue', () => {
  const cheerio = require('cheerio');
  const { LECTEURS } = require('../src/scraper/lecteurs');
  const { extrairePage } = require('../src/scraper/extraction');
  const colonne = (titre, prix, renvoi) => `<div class="lots-details-item"><span class="title-price">${titre}</span><div class="price-column"><span class="lots-text">À partir de</span><span class="lots-price"> ${prix} €${renvoi ? `<span class="index">${renvoi}</span>` : ''}</span></div></div>`;
  const html = `<div class="lots" data-nature="Appartements" data-typology="T2"><div class="header-lots"><div class="lots-prices-container">${colonne('PRIX TVA 5.5%', '128 358', 3)}${colonne('PRIX TVA 10%', '134 834', 2)}${colonne('PRIX TVA 20%', '146 000')}</div></div>
    <div class="item-lots"><span class="value">A101</span><span class="value">42 m²</span><span class="value">1</span></div></div>
    <div class="lots" data-nature="Appartements" data-typology="T3"><div class="header-lots"><div class="lots-prices-container">${colonne('PRIX TVA 5.5%', '160 000', 3)}</div></div>
    <div class="item-lots"><span class="value">A103</span><span class="value">61 m²</span><span class="value">1</span></div></div>`;
  const lots = LECTEURS.pichet({ $: cheerio.load(html), html });
  assert.deepStrictEqual(lots.map(l => [l.typologie, l.prixAffiche, l.tvaAffichee]), [['T2', 146000, 0.2], ['T3', 160000, 0.055]]);
  // tableau générique dont la première colonne de prix est à TVA réduite
  const tableau = '<table><tr><th>N° de lot</th><th>Surface</th><th>Prix TVA 5,5%</th><th>Prix TVA 20%</th></tr><tr><td>A93</td><td>63.16 m²</td><td>294 169 €</td><td>334 600 €</td></tr><tr><td>A94</td><td>45 m²</td><td>210 000 €</td><td></td></tr></table>';
  const r = extrairePage(`<html><body><main><h1>Next Step</h1>${tableau}</main></body></html>`, 'https://exemple.fr/programme', { promoteur: { id: 'generique-test' } });
  assert.deepStrictEqual(r.lots.map(l => [l.ref, l.prixAffiche, l.tvaAffichee]), [['A93', 334600, 0.2], ['A94', 210000, 0.055]]);
});

test('Quartus : lots de la page programme groupés par typologie, prix remisé, parkings écartés, TVA 5,5 % repérée', () => {
  const { extrairePage } = require('../src/scraper/extraction');
  const groupe = (entete, items) => `<div class="content_lot"><div class="header_lot"><p class="pieces">${entete}</p><div class="count_lots">${items.length} lots disponibles</div></div><div class="body_lot">${items.join('')}</div></div>`;
  const item = ({ ref, etage, surface, more = '', prix, barre }) => `<div class="item_lot"><div class="row marges"><div class="col_lot lot"><p>${ref}</p></div><div class="col_lot floor"><p>${etage}</p></div><div class="col_lot size"><p>${surface}m<sup>2</sup></p></div><div class="col_lot parking"><p> PARKING </p></div><div class="col_lot more"><div>${more}</div></div><div class="col_lot price"><div>${barre ? `<p class="not-barred-value">${barre}&nbsp;€</p>` : ''}<p class="value">${prix}&nbsp;€</p>${barre ? '<p class="promo">19 000€ de remise</p>' : ''}</div></div><div class="col_lot actions"><div class="lot-details"><a href="/appartement/caen-123-${ref.toLowerCase()}">Découvrir</a></div></div></div></div>`;
  const page = mention => `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Résidence Exemple","address":{"@type":"PostalAddress","addressLocality":"Caen","postalCode":"14000"},"geo":{"@type":"GeoCoordinates","latitude":49.18,"longitude":-0.37}}</script></head><body><main><p>Livraison : 2 ème trimestre 2028</p>${mention}<div class="content_lots">` +
    groupe('PARKING', [item({ ref: 'PK1', etage: 'Sous-sol', surface: '12', prix: '15 000' })]) +
    groupe('T2', [item({ ref: 'D04', etage: 'Rez-de-chaussée', surface: '47.41', more: '<p>Terrasse <span>26.22m<sup>2</sup></span></p><p>Jardin <span>67.68m<sup>2</sup></span></p>', prix: '341 000', barre: '360 000' })]) +
    groupe('T4', [item({ ref: 'B21', etage: '2e étage', surface: '91.66', more: '<p>Balcon <span>8.5m<sup>2</sup></span></p>', prix: '544 000' })]) + '</div></main></body></html>';
  const url = 'https://quartus-residentiel.fr/programme-immobilier-neuf/caen-123';
  let r = extrairePage(page(''), url, { promoteur: { id: 'quartus' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.deepStrictEqual([r.programme.nom, r.programme.ville, r.programme.codePostal, r.programme.livraison], ['Résidence Exemple', 'Caen', '14000', '2e trimestre 2028']);
  assert.deepStrictEqual(r.lots.map(l => [l.ref, l.typologie, l.surface, l.annexes, l.etage, l.prixAffiche, l.tvaAffichee, l.url]), [
    ['D04', 'T2', 47.41, 26.22, 0, 341000, 0.2, 'https://quartus-residentiel.fr/appartement/caen-123-d04'],
    ['B21', 'T4', 91.66, 8.5, 2, 544000, 0.2, 'https://quartus-residentiel.fr/appartement/caen-123-b21']]);
  r = extrairePage(page('<p>Tous les prix affichés sont en TVA réduite à 5,5 %.</p>'), url, { promoteur: { id: 'quartus' } });
  assert.deepStrictEqual(r.lots.map(l => l.tvaAffichee), [0.055, 0.055], 'prix publiés à TVA réduite');
  // étiquette « TVA 5.5 » du programme, sans phrase sur les prix (Nanterre) : prix affichés à TVA 5,5 %
  r = extrairePage(page('<span class="tag-label-black w-fit">TVA 5.5</span><span class="tag-label-black w-fit">PTZ+</span><p>Profitez de la TVA 5,5 % !</p>'), url, { promoteur: { id: 'quartus' } });
  assert.deepStrictEqual(r.lots.map(l => l.tvaAffichee), [0.055, 0.055]);
  r = extrairePage(page('<span class="tag-label-black w-fit">PTZ+</span><span class="tag-label-black w-fit">JEANBRUN</span>'), url, { promoteur: { id: 'quartus' } });
  assert.deepStrictEqual(r.lots.map(l => l.tvaAffichee), [0.2, 0.2], 'sans étiquette : TVA 20 %');
});

test('MDH : prix à TVA 20 % du lien Jeanbrun, prix affiché gardé comme prix réduit, pages de filtres écartées', () => {
  const r = extrairePage(F('mdh.html'), 'https://www.mdh-promotion.com/nos-programmes-neufs/seine-et-marne-77/melun/les-allees-du-bois-melun-24354.html', { promoteur: { id: 'mdh-promotion', lecteurSeul: true } });
  const [a, b] = r.lots;
  assert.deepStrictEqual([r.programme.nom, r.programme.ville, r.programme.codePostal], ['Les Allées du Bois', 'Melun', '77000']);
  assert.deepStrictEqual([a.ref, a.typologie, a.surface, a.annexes, a.etage, a.prixAffiche, a.tvaAffichee, a.prixReduit, a.tvaReduite], ['B15', 'T2', 45.35, 13.34, 1, 185047, 0.2, 165000, 0.07]);
  assert.deepStrictEqual([b.ref, b.typologie, b.etage, b.prixAffiche], ['A01', 'T3', 0, 193000]); assert.ok(b.tvaAffichee < 0.2);
  const { filtre } = require('../src/scraper/decouverte'), p = require('../config/promoteurs').PROMOTEURS.find(x => x.id === 'mdh-promotion'), B = 'https://www.mdh-promotion.com/nos-programmes-neufs/';
  assert.deepStrictEqual(filtre([B + 'tous-les-departements/toutes-les-villes/2-pieces-3-pieces', B + 'yvelines-78/limay', B + 'yvelines-78/limay/jardin-celestine-limay-17966.html'], { site: p.site, inclure: [p.motifProgramme] }), [B + 'yvelines-78/limay/jardin-celestine-limay-17966.html']);
});
