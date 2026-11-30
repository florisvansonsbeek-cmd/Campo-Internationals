// The website's own door into the desk: a request for this week's price list. It becomes a lead (kans) for Jan under
// Bestellen en relaties → Nieuwe klanten, marked "via de website". Nothing is mailed back automatically: Jan calls or mails.
import { one, log } from './db.js';

const hits = new Map(); // ip -> times of the last requests
let today = '', countToday = 0;
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const LANGS = ['nl', 'en', 'de', 'fr', 'es', 'it', 'pl'];

export async function aanvraag(req, res) {
  const b = req.body || {};
  // a filled-in hidden field is a robot: answer as if it worked, keep nothing
  if (clean(b.website, 200)) return res.json({ ok: true });
  const now = Date.now(), ip = req.ip || '?';
  const mine = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  const day = new Date().toISOString().slice(0, 10);
  if (day !== today) { today = day; countToday = 0; }
  if (mine.length >= 5 || countToday >= 60) return res.status(429).json({ fout: 'Te veel aanvragen. Probeer het later opnieuw of mail ons.' });
  const naam = clean(b.naam, 120), bedrijf = clean(b.bedrijf, 160), email = clean(b.email, 160);
  if (naam.length < 2 || bedrijf.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ fout: 'Vul naam, bedrijf en een geldig e-mailadres in.' });
  const taal = LANGS.includes(b.taal) ? b.taal : null;
  const interesse = (Array.isArray(b.interesse) ? b.interesse : []).map(x => clean(x, 60)).filter(Boolean).slice(0, 12);
  const bericht = String(b.bericht ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 2000);
  mine.push(now); hits.set(ip, mine); countToday++;
  if (hits.size > 5000) hits.clear();
  const r = await one(`INSERT INTO kansen (soort, naam, land, contact, telefoon, email, wat, waarom, notitie, bron, taal)
    VALUES ('klant', $1, $2, $3, $4, $5, $6, $7, $8, 'website', $9) RETURNING id`,
  [bedrijf, clean(b.land, 60) || null, naam, clean(b.telefoon, 40) || null, email,
    interesse.length ? `Prijslijst: ${interesse.join(', ')}` : 'Prijslijst van deze week',
    `Vroeg de prijslijst aan via de website${taal ? ` (in het ${{ nl: 'Nederlands', en: 'Engels', de: 'Duits', fr: 'Frans', es: 'Spaans', it: 'Italiaans', pl: 'Pools' }[taal]})` : ''}.`,
    bericht || null, taal]);
  await log('website', 'prijslijst aangevraagd', 'kans', r.id, { bedrijf, land: clean(b.land, 60) }).catch(() => {});
  res.json({ ok: true });
}
