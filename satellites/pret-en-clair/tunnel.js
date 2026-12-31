/* Prêt en clair : tunnel de demande de rappel. Projet (repris de la simulation), coordonnées et consentements, puis les
   deux codes reçus par e-mail et par SMS. La demande vérifiée est envoyée par e-mail (service /api/demandes). */
(function () {
  'use strict';
  const PC = window.PC, { $, eur, pct, esc } = PC.u;
  const D = $('#tunnel');
  let etape = 1, demande = null, tDebut = 0, verifies = { email: false, sms: false };
  const utm = (() => { const q = new URLSearchParams(location.search), o = {}; for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) if (q.get(k)) o[k] = q.get(k).slice(0, 80); return o; })();

  function aller(e) {
    etape = e;
    for (const el of D.querySelectorAll('[data-etape]')) el.classList.toggle('cache', +el.dataset.etape !== e);
    $('#tunnel-etape').textContent = e <= 3 ? `Étape ${e} sur 3` : 'Demande envoyée';
    $('#tunnel-barre').style.width = `${Math.min(100, e / 3 * 100)}%`;
    const premier = D.querySelector(`[data-etape="${e}"] input:not([type=hidden]):not([tabindex="-1"]), [data-etape="${e}"] select, [data-etape="${e}"] button`);
    if (premier) setTimeout(() => premier.focus(), 30);
  }
  function recap() {
    const s = PC.simulation || {}, l = [['Projet', s.usage], ['Logement', s.etat], ['Prix du logement', s.prix && eur(s.prix)], ['Apport', s.apport != null && eur(s.apport)], ['Mensualité simulée', s.mensualite && eur(s.mensualite)], ['Taux d\'endettement', s.endettement && pct(s.endettement)], ['Budget maximum', s.capacite && eur(s.capacite)]].filter(x => x[1]);
    $('#recap').innerHTML = l.length ? l.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('') : '<dt>Simulation</dt><dd>À compléter avec le conseiller</dd>';
  }
  function ouvrir() {
    if (demande && verifies.email && verifies.sms) { aller(4); D.showModal(); return; }
    recap(); tDebut = Date.now(); aller(demande ? 3 : 1); D.showModal();
  }
  const message = (id, texte, type = 'erreur') => { const el = $(id); el.textContent = texte || ''; el.className = `message ${type}${texte ? '' : ' cache'}`; };

  async function appeler(chemin, corps) {
    if (PC.DEMO_ACTIF || PC.DEMO) {
      // aperçu : aucune donnée envoyée, codes affichés
      await new Promise(r => setTimeout(r, 400));
      if (chemin === '/api/demandes') return { ok: true, data: { demandeId: 'apercu', emailMasque: corps.email.replace(/^(.{2}).*@/, '$1•••@'), telMasque: corps.telephone.replace(/\d(?=\d{2})/g, '•'), codesDemo: { email: '123456', sms: '123456' } } };
      if (chemin.endsWith('/verifier')) return corps.code === '123456' ? { ok: true, data: { [corps.canal]: true, complet: verifies[corps.canal === 'email' ? 'sms' : 'email'] } } : { ok: false, data: { erreur: 'Code incorrect. Dans l\'aperçu, le code est 123456.' } };
      return { ok: true, data: { ok: true } };
    }
    const r = await fetch(PC.API + chemin, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) });
    let data = {}; try { data = await r.json(); } catch (e) { /* réponse vide */ }
    return { ok: r.ok, data };
  }

  async function envoyerCoordonnees(e) {
    e.preventDefault();
    const f = e.target, b = f.querySelector('button[type=submit]');
    for (const el of f.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
    for (const el of f.querySelectorAll('.champ .erreur')) el.remove();
    message('#msg-coord', '');
    const corps = {
      cle: PC.CLE, prenom: f.prenom.value, nom: f.nom.value, email: f.email.value, telephone: f.telephone.value, creneau: f.creneau.value,
      message: f.message.value, consentement: f.consentement.checked, consentPartenaires: f.partenaires.checked, url_site: f.url_site.value, tDebut,
      projet: { ...(PC.simulation || {}), avancement: $('#avancement').value, situation: $('#situation').value }, page: location.pathname, utm
    };
    if (!corps.consentement) { message('#msg-coord', 'Cochez la case d\'accord pour être rappelé(e).'); return; }
    b.disabled = true; b.textContent = 'Envoi des codes…';
    try {
      const r = await appeler('/api/demandes', corps);
      if (!r.ok) {
        for (const [k, v] of Object.entries(r.data.champs || {})) { const el = f.elements[k]; if (el && el.closest) { el.setAttribute('aria-invalid', 'true'); el.closest('.champ, .case').insertAdjacentHTML('beforeend', `<small class="erreur">${esc(v)}</small>`); } }
        message('#msg-coord', r.data.suggestion ? `${r.data.erreur} Vouliez-vous dire ${r.data.suggestion} ?` : r.data.erreur || 'La demande n\'a pas pu être envoyée. Réessayez dans un instant.');
        return;
      }
      demande = r.data; verifies = { email: false, sms: false };
      $('#dest-email').textContent = demande.emailMasque; $('#dest-sms').textContent = demande.telMasque;
      for (const c of ['email', 'sms']) { $(`#code-${c}`).value = ''; $(`#code-${c}`).disabled = false; $(`#ok-${c}`).textContent = ''; }
      message('#msg-codes', PC.DEMO ? 'Aperçu : saisissez 123456 dans les deux champs.' : '', 'info');
      aller(3); minuterie();
    } catch (err) { message('#msg-coord', 'Connexion impossible. Vérifiez votre réseau et réessayez.'); }
    finally { b.disabled = false; b.textContent = 'Recevoir mes codes'; }
  }

  async function verifierCode(canal) {
    const el = $(`#code-${canal}`), code = el.value.replace(/\D/g, '');
    if (code.length !== 6 || verifies[canal]) return;
    el.disabled = true;
    const r = await appeler(`/api/demandes/${encodeURIComponent(demande.demandeId)}/verifier`, { canal, code }).catch(() => ({ ok: false, data: { erreur: 'Connexion impossible.' } }));
    if (!r.ok) { el.disabled = false; el.setAttribute('aria-invalid', 'true'); message('#msg-codes', r.data.erreur || 'Code incorrect.'); el.select(); return; }
    el.removeAttribute('aria-invalid'); verifies[canal] = true; $(`#ok-${canal}`).textContent = '✓'; message('#msg-codes', '');
    if (verifies.email && verifies.sms) { $('#merci-creneau').textContent = $('#t-creneau').selectedOptions[0].text.toLowerCase(); aller(4); }
    else $(`#code-${canal === 'email' ? 'sms' : 'email'}`).focus();
  }
  let attente = 0, chrono = null;
  function minuterie() {
    attente = 60; clearInterval(chrono);
    const maj = () => { for (const b of D.querySelectorAll('[data-renvoyer]')) { b.disabled = attente > 0; b.textContent = attente > 0 ? `Renvoyer dans ${attente} s` : 'Renvoyer le code'; } };
    maj(); chrono = setInterval(() => { attente--; maj(); if (attente <= 0) clearInterval(chrono); }, 1000);
  }
  async function renvoyer(canal) {
    const r = await appeler(`/api/demandes/${encodeURIComponent(demande.demandeId)}/renvoyer`, { canal }).catch(() => ({ ok: false, data: {} }));
    message('#msg-codes', r.ok ? `Nouveau code envoyé par ${canal === 'sms' ? 'SMS' : 'e-mail'}.` : r.data.erreur || 'Envoi impossible pour le moment.', r.ok ? 'info' : 'erreur');
    if (r.ok) minuterie();
  }

  document.addEventListener('click', e => { if (e.target.closest('[data-tunnel]')) ouvrir(); });
  $('#tunnel-fermer').addEventListener('click', () => D.close());
  D.addEventListener('click', e => { if (e.target === D) D.close(); });
  $('#form-projet').addEventListener('submit', e => { e.preventDefault(); aller(2); });
  $('#form-coord').addEventListener('submit', envoyerCoordonnees);
  $('#retour-projet').addEventListener('click', () => aller(1));
  $('#changer-coord').addEventListener('click', () => { demande = null; aller(2); });
  for (const c of ['email', 'sms']) $(`#code-${c}`).addEventListener('input', () => verifierCode(c));
  for (const b of D.querySelectorAll('[data-renvoyer]')) b.addEventListener('click', () => renvoyer(b.dataset.renvoyer));
  $('#merci-fermer').addEventListener('click', () => D.close());
})();
