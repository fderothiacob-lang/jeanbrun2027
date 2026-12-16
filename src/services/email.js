'use strict';
/* Envoi d'e-mails : Brevo (API transactionnelle), SMTP quelconque, ou console en développement */
const FOURNISSEUR = () => (process.env.EMAIL_PROVIDER || 'console').toLowerCase();
const EXPEDITEUR = () => ({ name: process.env.EMAIL_FROM_NAME || 'Jeanbrun Relance', email: process.env.EMAIL_FROM || 'contact@jeanbrun2027.com' });

let transporteur = null;

async function envoyerEmail({ a, nom, sujet, html, texte, repondreA }) {
  const f = FOURNISSEUR();
  if (f === 'brevo') {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: EXPEDITEUR(), to: [{ email: a, name: nom || a }], subject: sujet, htmlContent: html, textContent: texte, ...(repondreA ? { replyTo: { email: repondreA } } : {}) }),
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok) throw new Error(`Brevo e-mail : HTTP ${r.status} ${await r.text()}`);
    return r.json();
  }
  if (f === 'smtp') {
    if (!transporteur) transporteur = require('nodemailer').createTransport(process.env.SMTP_URL);
    const e = EXPEDITEUR();
    return transporteur.sendMail({ from: `"${e.name}" <${e.email}>`, to: nom ? `"${nom}" <${a}>` : a, subject: sujet, html, text: texte, replyTo: repondreA });
  }
  console.log(`\n[e-mail → ${a}] ${sujet}\n${texte || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')}\n`);
  return { console: true };
}

module.exports = { envoyerEmail };
