// The packing slip and invoice for one customer: the document (for the pdf and the preview in the desk)
// and the draft mail in the customer's own language. The desk writes it; Jan reads it and presses send.
import { pool, one, rows } from '../db.js';
import { company } from './model.js';
import { isoWeek, r2 } from './util.js';
import { slipPdf, onePassport } from './docs.js';

const LOC = { nl: 'nl-NL', en: 'en-GB', de: 'de-DE', fr: 'fr-FR', it: 'it-IT', pl: 'pl-PL', sv: 'sv-SE', da: 'da-DK', es: 'es-ES', no: 'nb-NO' };
const COUNTRY = {
  nl: { NL: 'Nederland', BE: 'België', DE: 'Duitsland', FR: 'Frankrijk', GB: 'Verenigd Koninkrijk', AT: 'Oostenrijk', CH: 'Zwitserland', DK: 'Denemarken', SE: 'Zweden', PL: 'Polen', IT: 'Italië', ES: 'Spanje', CZ: 'Tsjechië', NO: 'Noorwegen' },
  de: { NL: 'Niederlande', BE: 'Belgien', DE: 'Deutschland', FR: 'Frankreich', GB: 'Vereinigtes Königreich', AT: 'Österreich', CH: 'Schweiz', DK: 'Dänemark', SE: 'Schweden', PL: 'Polen', IT: 'Italien', ES: 'Spanien', CZ: 'Tschechien', NO: 'Norwegen' },
  fr: { NL: 'Pays-Bas', BE: 'Belgique', DE: 'Allemagne', FR: 'France', GB: 'Royaume-Uni', AT: 'Autriche', CH: 'Suisse', DK: 'Danemark', SE: 'Suède', PL: 'Pologne', IT: 'Italie', ES: 'Espagne', CZ: 'Tchéquie', NO: 'Norvège' },
  en: { NL: 'Netherlands', BE: 'Belgium', DE: 'Germany', FR: 'France', GB: 'United Kingdom', AT: 'Austria', CH: 'Switzerland', DK: 'Denmark', SE: 'Sweden', PL: 'Poland', IT: 'Italy', ES: 'Spain', CZ: 'Czechia', NO: 'Norway' },
};

// nl, en, de and fr are written out; every other language gets English
export const SLIP = {
  nl: {
    subject: n => `Pakbon en factuur ${n} - Campo International`, hi: n => (n ? `Beste ${n},` : 'Goedendag,'),
    intro: (dag, wk) => `Hierbij de pakbon en factuur van de levering van ${dag} (week ${wk}).`, passport: 'Het plantenpaspoort staat op de pakbon.',
    rate: k => `De dollarprijzen zijn omgerekend met de koers van deze week: 1 euro = ${k} dollar.`,
    pay: (n, iban, nr) => (iban ? `Graag betalen binnen ${n} dagen op ${iban}, onder vermelding van ${nr}.` : `Graag betalen binnen ${n} dagen, onder vermelding van ${nr}.`),
    ask: 'Klopt er iets niet? Laat het me weten, dan lossen we het samen op.', bye: 'Met vriendelijke groet,', file: 'Pakbon en factuur', doos: 'dozen',
    pdf: { slip: 'Pakbon', invoice: 'Factuur', slipNr: 'Pakbonnummer', orderNr: 'Ordernummer', orderDate: 'Orderdatum', deliveryDate: 'Afleverdatum', page: 'Pagina', later: 'volgt bij akkoord',
      nr: 'Factuurnummer', date: 'Factuurdatum', due: 'Vervaldatum', cust: 'Klantnummer', yourVat: 'Uw btw-nummer', week: 'week',
      colOrder: 'Ordernummer', colLine: 'Regel', desc: 'Omschrijving', qtyA: 'Aantal', qtyB: 'geleverd', qty: 'Aantal', price: 'Prijs', amount: 'Bedrag',
      total: 'Totaal excl. btw', vat: 'Btw', inc: 'Totaal incl. btw', reverse: 'Btw verlegd: intracommunautaire levering.', export: 'Uitvoer buiten de EU: 0% btw.',
      pp: 'Plantenpaspoort', ppLocal: 'Plantenpaspoort',
      payLine: (n, iban, nr) => (iban ? `Graag betalen binnen ${n} dagen op ${iban}, onder vermelding van ${nr}.` : `Graag betalen binnen ${n} dagen, onder vermelding van ${nr}.`) } },
  en: {
    subject: n => `Delivery note and invoice ${n} - Campo International`, hi: n => (n ? `Dear ${n},` : 'Hello,'),
    intro: (dag, wk) => `Please find attached the delivery note and invoice for the delivery of ${dag} (week ${wk}).`, passport: 'The plant passport is on the delivery note.',
    rate: k => `Dollar prices are converted at this week's rate: 1 euro = ${k} US dollars.`,
    pay: (n, iban, nr) => (iban ? `Please pay within ${n} days to ${iban}, quoting ${nr}.` : `Please pay within ${n} days, quoting ${nr}.`),
    ask: 'If anything is not right, just let me know and we will sort it out.', bye: 'Kind regards,', file: 'Delivery note and invoice', doos: 'boxes',
    pdf: { slip: 'Delivery note', invoice: 'Invoice', slipNr: 'Delivery note no.', orderNr: 'Order no.', orderDate: 'Order date', deliveryDate: 'Delivery date', page: 'Page', later: 'follows',
      nr: 'Invoice no.', date: 'Invoice date', due: 'Due date', cust: 'Customer no.', yourVat: 'Your VAT no.', week: 'week',
      colOrder: 'Order no.', colLine: 'Line', desc: 'Description', qtyA: 'Quantity', qtyB: 'delivered', qty: 'Quantity', price: 'Price', amount: 'Amount',
      total: 'Total excl. VAT', vat: 'VAT', inc: 'Total incl. VAT', reverse: 'VAT reverse charged: intra-EU supply.', export: 'Export outside the EU: 0% VAT.',
      pp: 'Plant passport', ppLocal: '',
      payLine: (n, iban, nr) => (iban ? `Please pay within ${n} days to ${iban}, quoting ${nr}.` : `Please pay within ${n} days, quoting ${nr}.`) } },
  de: {
    subject: n => `Lieferschein und Rechnung ${n} - Campo International`, hi: n => (n ? `Guten Tag ${n},` : 'Guten Tag,'),
    intro: (dag, wk) => `anbei der Lieferschein und die Rechnung für die Lieferung vom ${dag} (KW ${wk}).`, passport: 'Der Pflanzenpass steht auf dem Lieferschein.',
    rate: k => `Die Dollarpreise sind mit dem Kurs dieser Woche umgerechnet: 1 Euro = ${k} US-Dollar.`,
    pay: (n, iban, nr) => (iban ? `Bitte zahlen Sie innerhalb von ${n} Tagen auf ${iban} mit Angabe von ${nr}.` : `Bitte zahlen Sie innerhalb von ${n} Tagen mit Angabe von ${nr}.`),
    ask: 'Stimmt etwas nicht? Geben Sie mir kurz Bescheid, dann klären wir das.', bye: 'Mit freundlichen Grüßen', file: 'Lieferschein und Rechnung', doos: 'Kartons',
    pdf: { slip: 'Lieferschein', invoice: 'Rechnung', slipNr: 'Lieferscheinnummer', orderNr: 'Auftragsnummer', orderDate: 'Auftragsdatum', deliveryDate: 'Lieferdatum', page: 'Seite', later: 'folgt',
      nr: 'Rechnungsnummer', date: 'Rechnungsdatum', due: 'Fällig am', cust: 'Kundennummer', yourVat: 'Ihre USt-IdNr.', week: 'KW',
      colOrder: 'Auftragsnr.', colLine: 'Pos.', desc: 'Beschreibung', qtyA: 'Menge', qtyB: 'geliefert', qty: 'Menge', price: 'Preis', amount: 'Betrag',
      total: 'Summe netto', vat: 'MwSt.', inc: 'Summe brutto', reverse: 'Steuerschuldnerschaft des Leistungsempfängers (innergemeinschaftliche Lieferung).', export: 'Ausfuhrlieferung außerhalb der EU: 0 % MwSt.',
      pp: 'Pflanzenpass', ppLocal: 'Pflanzenpass',
      payLine: (n, iban, nr) => (iban ? `Zahlbar innerhalb von ${n} Tagen auf ${iban}, mit Angabe von ${nr}.` : `Zahlbar innerhalb von ${n} Tagen, mit Angabe von ${nr}.`) } },
  fr: {
    subject: n => `Bon de livraison et facture ${n} - Campo International`, hi: n => (n ? `Bonjour ${n},` : 'Bonjour,'),
    intro: (dag, wk) => `Veuillez trouver ci-joint le bon de livraison et la facture de la livraison du ${dag} (semaine ${wk}).`, passport: 'Le passeport phytosanitaire figure sur le bon de livraison.',
    rate: k => `Les prix en dollars sont convertis au taux de cette semaine : 1 euro = ${k} dollars US.`,
    pay: (n, iban, nr) => (iban ? `Merci de régler sous ${n} jours sur ${iban}, en mentionnant ${nr}.` : `Merci de régler sous ${n} jours, en mentionnant ${nr}.`),
    ask: 'Si quelque chose ne va pas, dites-le-moi et nous trouverons une solution.', bye: 'Cordialement,', file: 'Bon de livraison et facture', doos: 'cartons',
    pdf: { slip: 'Bon de livraison', invoice: 'Facture', slipNr: 'N° de bon', orderNr: 'N° de commande', orderDate: 'Date de commande', deliveryDate: 'Date de livraison', page: 'Page', later: 'à suivre',
      nr: 'N° de facture', date: 'Date de facture', due: 'Échéance', cust: 'N° client', yourVat: 'Votre n° TVA', week: 'semaine',
      colOrder: 'N° commande', colLine: 'Ligne', desc: 'Description', qtyA: 'Quantité', qtyB: 'livrée', qty: 'Quantité', price: 'Prix', amount: 'Montant',
      total: 'Total HT', vat: 'TVA', inc: 'Total TTC', reverse: 'Autoliquidation de la TVA : livraison intracommunautaire.', export: 'Exportation hors UE : TVA 0 %.',
      pp: 'Passeport phytosanitaire', ppLocal: 'Passeport phytosanitaire',
      payLine: (n, iban, nr) => (iban ? `Paiement sous ${n} jours sur ${iban}, en mentionnant ${nr}.` : `Paiement sous ${n} jours, en mentionnant ${nr}.`) } },
};
export const slipLang = taal => (SLIP[taal] ? taal : 'en');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const firstName = c => (c || '').trim().split(/\s+/)[0] || '';

// the customer's country written out in his own language, as Jan's slip has it (also Nederland)
export const countryName = (land, taal) => (COUNTRY[taal] || COUNTRY.en)[land] || land || '';
const ymd = v => (v ? (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : String(v).slice(0, 10)) : null);
// the order date: the day the customer first called in his order for that week (never after the delivery)
export async function orderDate(maandag, klantId, datum) {
  const r = await one('SELECT min(aangemaakt)::date AS d FROM weekorders WHERE maandag = $1 AND klant_id = $2', [maandag, klantId]);
  const o = ymd(r?.d), dd = ymd(datum);
  return o && (!dd || o <= dd) ? o : dd;
}

// everything the pdf and the preview need, built fresh from the database (so a changed IBAN shows up at once)
export async function slipDoc(pakbonId) {
  const s = await one('SELECT * FROM pakbonnen WHERE id = $1', [pakbonId]);
  if (!s) return null;
  const k = await one('SELECT * FROM klanten WHERE id = $1', [s.klant_id]);
  const regels = await rows(`SELECT r.*, d.naam, d.soort, d.maat, d.code, d.exact_code, g.land AS herkomst
      FROM pakbon_regels r JOIN producten d ON d.id = r.product_id
      LEFT JOIN LATERAL (SELECT x.regio FROM partijen x LEFT JOIN partij_regels pr ON pr.partij_id = x.id AND pr.id = r.regel_id
        WHERE x.nummer = r.partij ORDER BY (pr.id IS NULL), x.id LIMIT 1) p ON true
      LEFT JOIN regios g ON g.code = p.regio
      WHERE r.pakbon_id = $1 ORDER BY r.regelnr`, [pakbonId]);
  const co = await company();
  const taal = slipLang(k.taal), T = SLIP[taal], loc = LOC[taal];
  const pass = new Map();
  for (const r of regels) { const key = `${r.soort}|${r.partij}`; if (!pass.has(key)) pass.set(key, { a: r.soort, b: co.pp_b, c: r.partij, d: r.herkomst || '' }); }
  const totaal = Number(s.totaal), pct = Number(s.btw_pct), btw = r2(totaal * pct / 100);
  return {
    soort: 'factuur', id: s.id, nummer: s.nummer, ordernummer: s.ordernummer, orderdatum: await orderDate(s.maandag, k.id, s.datum), afleverdatum: ymd(s.datum),
    datum: s.datum, vervaldatum: s.vervaldatum, maandag: s.maandag, week: isoWeek(s.maandag).week,
    koers: Number(s.koers), taal, loc, L: T.pdf, bedrijf: co, betaaltermijn: k.betaaltermijn || co.betaaltermijn || 14,
    klant: { id: k.id, naam: k.naam, contact: k.contact, adres: k.adres, postcode: k.postcode, plaats: k.plaats, land: k.land, landnaam: countryName(k.land, taal), btw_nummer: k.btw_nummer, exact_code: k.exact_code, email: k.factuur_email || k.email },
    regels: regels.map(r => ({ regelnr: r.regelnr, dozen: r.dozen, stuks: r.stuks, omschrijving: `${r.naam} ${r.maat}`, sub: r.soort, partij: r.partij, product_code: r.code, product_exact: r.exact_code,
      prijs_usd: Number(r.prijs_usd), prijs_eur: Number(r.prijs_eur), bedrag: Number(r.bedrag), soort: r.soort, herkomst: r.herkomst })),
    dozen: regels.reduce((a, r) => a + r.dozen, 0), stuks: regels.reduce((a, r) => a + r.stuks, 0),
    totaal, btw_pct: pct, btw_bedrag: btw, totaal_incl: r2(totaal + btw), btw_soort: pct > 0 ? 'nl' : k.land && ['NL', 'BE', 'DE', 'FR', 'IT', 'PL', 'SE', 'DK', 'ES', 'AT', 'IE', 'LU', 'PT', 'FI', 'CZ', 'SK', 'SI', 'HU', 'RO', 'BG', 'HR', 'GR', 'CY', 'MT', 'EE', 'LV', 'LT'].includes(k.land) ? 'verlegd' : 'export',
    paspoorten: [...pass.values()], paspoort: onePassport([...pass.values()], co.pp_b),
  };
}

// opts: { pakbon, factuur } to make only one of the two (both by default)
export async function slipPdfById(pakbonId, opts) {
  const d = await slipDoc(pakbonId);
  return d ? { doc: d, pdf: await slipPdf(d, opts) } : null;
}

function mailFor(d) {
  const T = SLIP[d.taal], loc = d.loc;
  const dag = new Intl.DateTimeFormat(loc, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d.afleverdatum || d.maandag}T12:00:00`));
  const money = v => new Intl.NumberFormat(loc, { style: 'currency', currency: 'EUR' }).format(v);
  // what the customer needs and nothing more: no boxes, no dollar rate
  const lines = [T.intro(dag, d.week), T.passport, T.pay(d.betaaltermijn, d.bedrijf.iban, d.nummer), T.ask];
  const sum = `${d.nummer}: ${money(d.btw_pct > 0 ? d.totaal_incl : d.totaal)}`;
  const tekst = [T.hi(firstName(d.klant.contact)), '', lines[0], sum, '', ...lines.slice(1), '', T.bye, 'Jan', d.bedrijf.naam].join('\n');
  const p = t => `<p style="margin:0 0 12px">${esc(t)}</p>`;
  const html = `<div style="font:14px/1.5 Arial,Helvetica,sans-serif;color:#15201a">${p(T.hi(firstName(d.klant.contact)))}${p(lines[0])}<p style="margin:0 0 12px;font-weight:bold">${esc(sum)}</p>${lines.slice(1).map(p).join('')}<p style="margin:0">${esc(T.bye)}<br>Jan<br>${esc(d.bedrijf.naam)}</p></div>`;
  return { onderwerp: T.subject(d.nummer), tekst, html, bijlage_naam: `${T.file} ${d.nummer}.pdf` };
}

// make (or refresh) the draft mail of one packing slip; Outlook gets it when it is linked
export async function slipConcept(pakbonId, { push = true } = {}) {
  const d = await slipDoc(pakbonId);
  if (!d) return null;
  const m = mailFor(d);
  const inhoud = { soort: 'factuur', taal: d.taal, nummer: d.nummer, datum: d.datum, pakbon_id: d.id, totaal: d.totaal };
  const old = await one(`SELECT * FROM concepten WHERE pakbon_id = $1 AND status <> 'vervallen'`, [pakbonId]);
  let id;
  if (old) {
    id = old.id;
    await pool.query(`UPDATE concepten SET aan = $2, taal = $3, onderwerp = $4, tekst = $5, html = $6, inhoud = $7, bijlage_naam = $8, nummer = $9,
        status = CASE WHEN status = 'verstuurd' THEN status ELSE 'concept' END, bijgewerkt = now() WHERE id = $1`,
      [id, d.klant.email || null, d.taal, m.onderwerp, m.tekst, m.html, JSON.stringify(inhoud), m.bijlage_naam, d.nummer]);
  } else {
    id = (await one(`INSERT INTO concepten (soort, klant_id, pakbon_id, nummer, aan, taal, onderwerp, tekst, html, inhoud, bijlage_naam)
        VALUES ('factuur', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [d.klant.id, d.id, d.nummer, d.klant.email || null, d.taal, m.onderwerp, m.tekst, m.html, JSON.stringify(inhoud), m.bijlage_naam])).id;
  }
  if (push && d.klant.email) {
    const { target, pushConcept } = await import('../outlook.js');
    if (await target()) await pushConcept(id);
  }
  return id;
}
