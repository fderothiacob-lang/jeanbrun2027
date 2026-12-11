'use strict';
/* Envoi de SMS : Brevo (SMS transactionnels), Twilio, ou console en développement */
const FOURNISSEUR = () => (process.env.SMS_PROVIDER || 'console').toLowerCase();

async function envoyerSMS(e164, contenu) {
  const f = FOURNISSEUR();
  if (f === 'brevo') {
    const r = await fetch('https://api.brevo.com/v3/transactionalSMS/sms', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      // Brevo attend le numéro au format international sans « + » ; expéditeur alphanumérique de 11 caractères maximum
      body: JSON.stringify({ sender: (process.env.SMS_SENDER || 'Jeanbrun27').slice(0, 11), recipient: e164.replace(/^\+/, ''), content: contenu, type: 'transactional' }),
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok) throw new Error(`Brevo SMS : HTTP ${r.status} ${await r.text()}`);
    return r.json();
  }
  if (f === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID, jeton = process.env.TWILIO_AUTH_TOKEN;
    const corps = new URLSearchParams({ To: e164, Body: contenu, ...(process.env.TWILIO_MESSAGING_SERVICE_SID ? { MessagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID } : { From: process.env.TWILIO_FROM }) });
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST', body: corps, signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${jeton}`).toString('base64') }
    });
    if (!r.ok) throw new Error(`Twilio : HTTP ${r.status} ${await r.text()}`);
    return r.json();
  }
  console.log(`\n[SMS → ${e164}] ${contenu}\n`);
  return { console: true };
}

module.exports = { envoyerSMS };
