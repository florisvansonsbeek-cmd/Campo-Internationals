// The papers of the weekly rhythm as pdf: the packing slip and the invoice on Jan's own paper (the plant passports on
// the packing slip),
// and, for the demo, a supplier's commercial invoice with packing list as it comes from Costa Rica or Guatemala.
import { readFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// the standard PDF fonts only know Western European letters
const ascii = s => String(s ?? '')
  .replace(/[łŁ]/g, m => (m === 'ł' ? 'l' : 'L')).replace(/[śŚ]/g, 's').replace(/[żźŻŹ]/g, 'z').replace(/[ąĄ]/g, 'a').replace(/[ęĘ]/g, 'e')
  .replace(/[ćĆ]/g, 'c').replace(/[ńŃ]/g, 'n').replace(/[ůŮ]/g, 'u').replace(/[řŘ]/g, 'r').replace(/[čČ]/g, 'c').replace(/[ěĚ]/g, 'e').replace(/[šŠ]/g, 's').replace(/[žŽ]/g, 'z')
  .replace(/[’‘]/g, "'").replace(/[“”„]/g, '"').replace(/[–—]/g, '-').replace(/[   ]/g, ' ').replace(/[^\x20-\x7E¡-ÿ€×]/g, '');

const INK = rgb(0.08, 0.13, 0.1), SOFT = rgb(0.36, 0.4, 0.38), LINE = rgb(0.8, 0.83, 0.79), LEAF = rgb(0.12, 0.32, 0.22), PAPER = rgb(0.96, 0.96, 0.94);
const EU_BLUE = rgb(0, 0.2, 0.6), EU_GOLD = rgb(1, 0.8, 0);

function kit(doc, page, f, b) {
  const text = (s, x, y, o = {}) => page().drawText(ascii(s), { x, y, size: o.size || 9.5, font: o.bold ? b : f, color: o.color || INK });
  const width = (s, o = {}) => (o.bold ? b : f).widthOfTextAtSize(ascii(s), o.size || 9.5);
  const right = (s, x, y, o = {}) => text(s, x - width(s, o), y, o);
  const fit = (s, max, o = {}) => { let t = ascii(s); while (t.length > 3 && width(t, o) > max) t = t.slice(0, -2); return t === ascii(s) ? t : `${t}…`; };
  const hr = (x1, x2, y, o = {}) => page().drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness: o.t || 0.5, color: o.color || LINE });
  // a text over as many lines as it needs
  const wrap = (s, max, o = {}) => {
    const words = ascii(s).split(/\s+/).filter(Boolean), out = [];
    let cur = '';
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (width(t, o) <= max || !cur) cur = t; else { out.push(cur); cur = w; } }
    if (cur) out.push(cur);
    return out.map(l => fit(l, max, o));
  };
  return { text, right, fit, hr, width, wrap };
}

function euFlag(page, x, y, w = 24) {
  const h = w * 2 / 3;
  page.drawRectangle({ x, y, width: w, height: h, color: EU_BLUE });
  const cx = x + w / 2, cy = y + h / 2, r = h * 0.33;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    page.drawCircle({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), size: w / 30, color: EU_GOLD });
  }
}

// One plant passport for everything in one delivery: all species at A, Campo's registration at B, all batches at C and
// all countries of origin at D. The EU format (2017/2313) allows several names and countries on one passport; it may be
// on the packing slip when the delivery counts as one trade unit (all in one vehicle at once, the slip with the goods).
export function onePassport(list, b) {
  const uniq = xs => [...new Set(xs.map(x => String(x || '').trim()).filter(Boolean))].join(', ');
  return { a: uniq(list.map(p => p.a)), b: b || list.find(p => p.b)?.b || '', c: uniq(list.map(p => p.c)), d: uniq(list.map(p => p.d)) };
}

// The plant passport in the EU format, in its own frame: the flag top left; top right "Plant Passport" in English and the
// local word after a slash; then A, B, C (bold) and D. Several species, batches or countries wrap; the frame grows.
function passportBox(k, p, local, w = 300) {
  const pad = 8, size = 8.5, lh = 10.5, vx = pad + 16, vw = w - vx - pad;
  const title = local ? `Plant Passport / ${local}` : 'Plant Passport';
  const head = k.width(title, { bold: true, size: 9.5 }) <= w - 36 - pad ? [title] : ['Plant Passport /', local];
  const rows = [['A', p.a, false], ['B', p.b, false], ['C', p.c, true], ['D', p.d, false]].map(([l, v, bold]) => [l, k.wrap(v || '', vw, { size, bold }), bold]);
  const headH = head.length > 1 ? 22 : 14;
  const h = pad + headH + 5 + rows.reduce((t, [, ls]) => t + Math.max(1, ls.length) * lh, 0) + 6;
  return {
    h,
    draw(page, x, y) {
      const top = y + h;
      page.drawRectangle({ x, y, width: w, height: h, borderColor: INK, borderWidth: 0.9, color: rgb(1, 1, 1) });
      euFlag(page, x + pad, top - pad - 14, 21);
      head.forEach((t, i) => k.text(t, x + 36, top - pad - (head.length > 1 ? 8.5 : 10.4) - i * 11, { bold: true, size: 9.5 }));
      let line = top - pad - headH - 5;
      for (const [l, ls, bold] of rows) {
        k.text(l, x + pad + 1, line - 8, { bold: true, size });
        (ls.length ? ls : ['']).forEach(t => { k.text(t, x + vx, line - 8, { size, bold }); line -= lh; });
      }
    },
  };
}

const nf = (loc, d) => new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
// dates as on Jan's own slip: 04-12-2026
export const dmy = d => (d ? String(d).slice(0, 10).split('-').reverse().join('-') : '');

// Jan's letterhead: the green bands with the globe, exactly where his own packing slip has them
const KOP = readFileSync(new URL('./assets/campo-kop.jpg', import.meta.url));
const BLACK = rgb(0, 0, 0), BRIGHT = rgb(0, 0.8, 0);
const A4 = [595.28, 841.89];
// what Jan's slip says at the foot and in the company block, per language (nl, en, de, fr)
const HOUSE = {
  nl: { voorwaarden: 'GOEDEREN GELEVERD ONDER ONZE ALGEMENE VOORWAARDEN', kwaliteit: 'EU Kwaliteit - NL', tel: 'Tel', fax: 'Fax', email: 'E-mail', web: 'Website', bank: 'Bank', iban: 'IBAN', bic: 'BIC', kvk: 'KvK', btw: 'BTW nr.' },
  en: { voorwaarden: 'GOODS DELIVERED UNDER OUR GENERAL TERMS AND CONDITIONS', kwaliteit: 'EU Quality - NL', tel: 'Phone', fax: 'Fax', email: 'E-mail', web: 'Website', bank: 'Bank', iban: 'IBAN', bic: 'BIC', kvk: 'CoC', btw: 'VAT no.' },
  de: { voorwaarden: 'WARE GELIEFERT ZU UNSEREN ALLGEMEINEN GESCHÄFTSBEDINGUNGEN', kwaliteit: 'EU-Qualität - NL', tel: 'Tel.', fax: 'Fax', email: 'E-Mail', web: 'Website', bank: 'Bank', iban: 'IBAN', bic: 'BIC', kvk: 'KvK', btw: 'USt-IdNr.' },
  fr: { voorwaarden: 'MARCHANDISES LIVRÉES SELON NOS CONDITIONS GÉNÉRALES', kwaliteit: 'Qualité UE - NL', tel: 'Tél.', fax: 'Fax', email: 'E-mail', web: 'Site web', bank: 'Banque', iban: 'IBAN', bic: 'BIC', kvk: 'KvK', btw: 'N° TVA' },
};

// The packing slip and the invoice of one customer, both on Jan's own paper: first the packing slip (as on Jan's
// example: packing slip number, order number, order date, delivery date, page; per line the order, the line, what it
// is and how many; under it one plant passport for the whole delivery), then the invoice in the same layout with the prices. Never the
// number of boxes, never the dollar rate. d: see mail.js slipDoc(). With { pakbon: false } or { factuur: false } only
// the other one (the packing slips to go with the goods, the invoices for the records).
export async function slipPdf(d, { pakbon = true, factuur = true } = {}) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${pakbon && factuur ? `${d.L.slip} / ${d.L.invoice}` : pakbon ? d.L.slip : d.L.invoice} ${d.nummer}`);
  pdf.setAuthor(d.bedrijf.naam);
  pdf.setProducer('Campo desk');
  const f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const kop = await pdf.embedJpg(KOP);
  const fonts = { f, b, kop };
  if (pakbon) drawDoc(pdf, fonts, d, 'pakbon');
  if (factuur) drawDoc(pdf, fonts, d, 'factuur');
  return Buffer.from(await pdf.save());
}

function drawDoc(pdf, { f, b, kop }, d, soort) {
  const L = d.L, loc = d.loc, co = d.bedrijf, H = HOUSE[d.taal] || HOUSE.en;
  let page = null;
  const k = kit(pdf, () => page, f, b);
  const T = (s, x, y, o = {}) => k.text(s, x, y, { color: BLACK, ...o });
  const R = (s, x, y, o = {}) => k.right(s, x, y, { color: BLACK, ...o });
  const C = (s, x, y, o = {}) => T(s, x - k.width(s, o) / 2, y, o);
  const num = v => new Intl.NumberFormat(loc).format(v);
  const money = v => `€ ${nf(loc, 2).format(v)}`;
  const unit = v => `€ ${new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(v)}`;
  const isSlip = soort === 'pakbon';

  // the fields under the address, as on Jan's slip (the invoice adds its own; the customer's VAT number only where the
  // VAT is reverse charged, where it has to be on the invoice)
  const meta = isSlip
    ? [[L.slipNr, d.nummer], [L.orderNr, d.ordernummer || L.later], [L.orderDate, dmy(d.orderdatum)], [L.deliveryDate, dmy(d.afleverdatum)]]
    : [[L.nr, d.nummer], [L.date, dmy(d.datum)], [L.due, dmy(d.vervaldatum)], [L.orderNr, d.ordernummer || L.later], ...(d.klant.exact_code ? [[L.cust, d.klant.exact_code]] : []), ...(d.klant.btw_nummer && d.btw_soort === 'verlegd' ? [[L.yourVat, d.klant.btw_nummer]] : [])];
  const labelW = Math.max(...[...meta.map(m => m[0]), L.page].map(s => k.width(s, { bold: true, size: 9 })));
  const colon = Math.max(127.876, 53.25 + labelW + 6), val = colon + 7.874;
  const metaBottom = 559.995 - meta.length * 14.25;              // the line "Pagina"
  const tableTop = Math.min(476.745, metaBottom - 26.25);
  const firstRow = tableTop - 30;
  const BOTTOM = 80;                                              // above the green bar

  const letterhead = (n, of, withHead = true) => {
    page = pdf.addPage(A4);
    page.drawImage(kop, { x: -98.25, y: 734.64, width: 694.5, height: 108.75 });
    // Campo, top right: address, then the numbers with their label in front
    [co.straat, `${co.postcode}  ${co.plaats}`, co.land].forEach((l, i) => l && T(l, 451.5, 718.555 - i * 9.75, { size: 7 }));
    const nrs = [[H.tel, co.telefoon], [H.fax, co.fax], [H.email, co.email], [H.web, co.website], [H.bank, co.bank], [H.iban, co.iban], [H.bic, co.bic], [H.kvk, co.kvk], [H.btw, co.btw]].filter(([, v]) => v);
    nrs.forEach(([l, v], i) => { R(l, 444.5, 683.305 - i * 9.75, { size: 7 }); T(v, 451.5, 683.305 - i * 9.75, { size: 7 }); });
    // the customer, in the window
    const to = [d.klant.adres, [d.klant.postcode, d.klant.plaats].filter(Boolean).join(' '), d.klant.landnaam].filter(Boolean);
    T(k.fit(d.klant.naam, 300, { bold: true, size: 10 }), 83.25, 689.59, { bold: true, size: 10 });
    to.forEach((l, i) => T(k.fit(l, 300, { size: 10 }), 83.25, 676.09 - i * 13.5, { size: 10 }));
    // the fields, and the title on the right
    [...meta, [L.page, `${n} / ${of}`]].forEach(([l, v], i) => {
      const y = 559.995 - i * 14.25;
      T(l, 53.25, y, { bold: true, size: 9 }); T(':', colon, y, { bold: true, size: 9 }); T(k.fit(v, 250, { size: 9 }), val, y, { size: 9 });
    });
    R(isSlip ? L.slip : L.invoice, 560.5, 555.91, { bold: true, size: 16 });
    // the foot: the green bar with the terms, the quality mark and the Naktuinbouw number
    page.drawRectangle({ x: 65.25, y: 49.252, width: 490.5, height: 15.638, color: BRIGHT });
    let fs = 14;
    while (fs > 8 && k.width(H.voorwaarden, { bold: true, size: fs }) > 480) fs -= 0.5;
    C(H.voorwaarden, 310.5, 52.22 + (14 - fs) / 3, { bold: true, size: fs });
    C(H.kwaliteit, 310.5, 39.495, { bold: true, size: 9 });
    if (co.naktuinbouw) C(`Naktuinbouw ${co.naktuinbouw}`, 310.5, 29.442, { bold: true, size: 9 });
    // the table head (not on a page with only the passports or the totals)
    if (!withHead) return;
    T(L.colOrder, 52.5, tableTop, { bold: true, size: 9 });
    C(L.colLine, 133.9, tableTop, { bold: true, size: 9 });
    T(L.desc, 179.25, tableTop, { bold: true, size: 9 });
    if (isSlip) { R(L.qtyA, 558.75, tableTop - 1.5, { bold: true, size: 9 }); R(L.qtyB, 558.75, tableTop - 12.75, { bold: true, size: 9 }); }
    else { R(L.qty, 415, tableTop, { bold: true, size: 9 }); R(L.price, 487, tableTop, { bold: true, size: 9 }); R(L.amount, 558.75, tableTop, { bold: true, size: 9 }); }
  };

  // first lay everything out (so every page knows how many there are), then draw page by page
  const items = [];
  let pg = 0, y = firstRow;
  const put = (h, draw, row = false) => { if (y - h < BOTTOM && y !== firstRow) { pg++; y = firstRow; } items.push({ pg, y, draw, row }); y -= h; };
  for (const r of d.regels) {
    put(15.75, yy => {
      T(d.ordernummer || '', 54, yy, { size: 9 });
      C(String(r.regelnr), 133.9, yy, { size: 9 });
      T(k.fit(r.omschrijving, isSlip ? 300 : 225, { size: 9 }), 179.25, yy, { size: 9 });
      if (isSlip) R(num(r.stuks), 558.75, yy, { size: 9 });
      else { R(num(r.stuks), 415, yy, { size: 9 }); R(r.prijs_eur == null ? '–' : unit(r.prijs_eur), 487, yy, { size: 9 }); R(r.bedrag == null ? '–' : money(r.bedrag), 558.75, yy, { size: 9 }); }
    }, true);
  }
  if (!isSlip) {
    // the totals under the amounts (kept together), then how to pay
    const sums = [[L.total, money(d.totaal), !(d.btw_pct > 0)]];
    if (d.btw_pct > 0) sums.push([`${L.vat} ${nf(loc, 0).format(d.btw_pct)}%`, money(d.btw_bedrag), false], [L.inc, money(d.totaal_incl), true]);
    const note = d.btw_pct > 0 ? null : (d.btw_soort === 'export' ? L.export : L.reverse);
    put(12 + sums.length * 14.25 + (note ? 14.25 : 0) + 14 + 14.25, yy => {
      let t = yy - 12;
      for (const [l, v, bold] of sums) { T(l, 380, t, { size: 9, bold }); R(v, 558.75, t, { size: 9, bold }); t -= 14.25; }
      if (note) { R(k.fit(note, 380, { size: 8.5 }), 558.75, t, { size: 8.5 }); t -= 14.25; }
      t -= 14;
      T(k.fit(L.payLine(d.betaaltermijn, co.iban, d.nummer), 505, { size: 9 }), 53.25, t, { size: 9 });
    });
  } else if (d.paspoorten.length) {
    // one plant passport for the whole delivery, under the lines
    const box = passportBox(k, d.paspoort || onePassport(d.paspoorten, co.pp_b), L.ppLocal);
    put(16 + box.h + 4, yy => box.draw(page, 53.25, yy - 16 - box.h));
  }
  const pages = pg + 1;
  for (let n = 0; n < pages; n++) {
    const mine = items.filter(x => x.pg === n);
    letterhead(n + 1, pages, mine.some(x => x.row) || n === 0);
    // a page without lines starts its passports or totals where the table would have started
    const lift = mine.some(x => x.row) || n === 0 ? 0 : tableTop - firstRow + 12;
    for (const it of mine) it.draw(it.y + lift);
  }
}

// ---------------------------------------------------------------- the plant passport as a sticker, one per invoice
// 100 × 50 mm, the size of most label printers. Left the passport of everything on the invoice, in its own frame as the
// rules ask: EU flag, "Plant Passport", A the species, B Campo's registration, C the batch numbers, D the countries of
// origin. As large as it fits: one species and one batch big, more of them smaller. Right, apart from it, for whom:
// the customer, the invoice number and the week (never how many boxes).
const MM = 72 / 25.4;
export async function stickersPdf(docs, { week }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Plantenpaspoorten week ${week}`);
  pdf.setAuthor(docs[0]?.bedrijf?.naam || 'Campo International');
  pdf.setProducer('Campo desk');
  const f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 100 * MM, H = 50 * MM, M = 2.5 * MM;
  let page = null;
  const k = kit(pdf, () => page, f, b);
  const lines = k.wrap;
  // a name over at most two lines
  const two = (s, max, o) => { const ls = lines(s, max, o); return ls.length > 2 ? [ls[0], k.fit(ls.slice(1).join(' '), max, o)] : ls; };
  const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  for (const d of docs) {
    const co = d.bedrijf, L = d.L || {};
    page = pdf.addPage([W, H]);
    // the passport, in its own frame: "Plant Passport", a slash and the local word, as the EU format asks
    const bw = 60 * MM, top = H - M, local = L.ppLocal ?? 'Plantenpaspoort';
    page.drawRectangle({ x: M, y: M, width: bw, height: H - 2 * M, borderColor: INK, borderWidth: 1 });
    euFlag(page, M + 2 * MM, top - 2 * MM - 18.7, 28);
    k.text(local ? 'Plant Passport /' : 'Plant Passport', M + 2 * MM + 34, top - 13, { bold: true, size: 11 });
    if (local) k.text(k.fit(local, bw - 2 * MM - 38, { bold: true, size: 8 }), M + 2 * MM + 34, top - 22.5, { bold: true, size: 8 });
    const P = d.paspoort || onePassport(d.paspoorten?.length ? d.paspoorten : d.regels.map(r => ({ a: r.soort || r.omschrijving, c: r.partij, d: r.herkomst })), co.pp_b);
    const A = P.a, C = P.c, D = P.d;
    const val = M + 8 * MM, lbl = M + 2.5 * MM, wv = bw - 9.5 * MM;
    const yTop = top - 2 * MM - 22, yLow = M + 2.5, room = yTop - yLow;
    // the four rows, at the largest size that fits (C, the batch, a little larger and bold)
    const rowsAt = s => [['A', lines(A, wv, { size: s }), s, false], ['B', [ascii(P.b || '')], s, false], ['C', lines(C, wv, { size: s + 3, bold: true }), s + 3, true], ['D', lines(D, wv, { size: s }), s, false]];
    const tall = rs => rs.reduce((t, [, ls, s]) => t + ls.length * s * 1.12, 0);
    let size = 10, rs = rowsAt(size);
    while (size > 6 && tall(rs) + 5 * 2 > room) { size -= 0.5; rs = rowsAt(size); }
    // still too much (very many species): A keeps what fits
    while (tall(rs) + 10 > room && rs[0][1].length > 1) { const a = rs[0][1]; a.splice(-2, 2, k.fit(`${a[a.length - 2]} ${a[a.length - 1]}`, wv, { size })); }
    // the space left over goes between the rows (five gaps: above, between and below)
    const gap = Math.max(0, Math.min(size * 1.1, (room - tall(rs)) / 5));
    let y = yTop - gap;
    for (const [l, ls, s, bold] of rs) {
      ls.forEach((t, i) => {
        y -= s * (i ? 1.12 : 0.86);
        if (!i) k.text(l, lbl, y, { bold: true, size: Math.min(10, s) });
        k.text(t, val, y, { size: s, bold });
      });
      y -= gap + s * 0.26;
    }
    // for whom, apart from the passport
    const x = M + bw + 3 * MM, wr = W - x - M;
    let yr = top - 10;
    for (const l of two(d.klant.naam, wr, { bold: true, size: 10 })) { k.text(l, x, yr, { bold: true, size: 10 }); yr -= 12; }
    yr -= 4;
    k.text(k.fit(L.nr || 'Factuurnummer', wr, { size: 7 }), x, yr, { size: 7, color: SOFT }); yr -= 11;
    k.text(k.fit(d.nummer, wr, { bold: true, size: 10 }), x, yr, { bold: true, size: 10 }); yr -= 12;
    k.text(k.fit(`${cap(L.week || 'week')} ${d.week}`, wr, { size: 8 }), x, yr, { size: 8, color: SOFT });
    // never the number of boxes: only for whom it is
    k.text(k.fit(co.naam, wr, { size: 6.5 }), x, M + 2.5, { size: 6.5, color: SOFT });
  }
  if (!pdf.getPageCount()) pdf.addPage([W, H]);
  return Buffer.from(await pdf.save());
}

// ---------------------------------------------------------------- demo: a supplier's commercial invoice with packing list
// d: { leverancier: {naam, plaats, land, email}, factuur, datum, awb, vlucht, fyto, regels: [{ omschrijving, cajas, por_caja, precio }], scan: bool }
export async function supplierPdf(d) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Factura ${d.factuur}`);
  pdf.setProducer(d.leverancier.naam);
  const f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]);
  const k = kit(pdf, () => page, f, b);
  const usd = v => `$ ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(v)}`;
  const tot = v => `$ ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}`;
  const ink = d.scan ? rgb(0.2, 0.22, 0.24) : INK;
  if (d.scan) page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 841.89, color: rgb(0.975, 0.97, 0.955) });
  k.text(d.leverancier.naam, 48, 784, { size: 16, bold: true, color: ink });
  k.text(`${d.leverancier.plaats}, ${d.leverancier.landnaam}`, 48, 766, { color: SOFT });
  k.text(d.leverancier.email || '', 48, 753, { color: SOFT });
  k.text('FACTURA COMERCIAL / COMMERCIAL INVOICE', 300, 784, { size: 10.5, bold: true, color: ink });
  k.text('LISTA DE EMPAQUE / PACKING LIST', 300, 770, { size: 9, bold: true, color: SOFT });
  let y = 750;
  for (const [a, v] of [['No.', d.factuur], ['Fecha / Date', d.datum], ['AWB', d.awb], ['Vuelo / Flight', String(d.vlucht || '').replace(/→/g, '-')], ['Fitosanitario', d.fyto]]) { k.text(a, 300, y, { color: SOFT, size: 9 }); k.right(v || '-', 547, y, { size: 9, bold: a === 'AWB' }); y -= 13; }
  k.text('Consignatario / Consignee', 48, 712, { color: SOFT, size: 9 });
  ['Campo International B.V.', 'Stoomweg 10', '2631 RR Nootdorp', 'Netherlands'].forEach((l, i) => k.text(l, 48, 698 - i * 12, { bold: i === 0, size: 9.5 }));
  y = 620;
  k.hr(48, 547, y + 14, { t: 0.8, color: ink });
  k.text('Descripción / Description', 48, y, { bold: true, size: 9 }); k.right('Cajas', 318, y, { bold: true, size: 9 }); k.right('Und/caja', 368, y, { bold: true, size: 9 });
  k.right('Unidades', 422, y, { bold: true, size: 9 }); k.right('Precio', 476, y, { bold: true, size: 9 }); k.right('Total', 547, y, { bold: true, size: 9 });
  k.hr(48, 547, y - 7);
  y -= 22;
  let cajas = 0, total = 0, und = 0;
  for (const r of d.regels) {
    const u = r.cajas * r.por_caja, t = Math.round(u * r.precio * 100) / 100;
    cajas += r.cajas; und += u; total += t;
    k.text(k.fit(r.omschrijving, 235), 48, y, { color: ink });
    k.right(String(r.cajas), 318, y, { color: ink }); k.right(String(r.por_caja), 368, y, { color: ink });
    k.right(new Intl.NumberFormat('en-US').format(u), 422, y, { color: ink }); k.right(usd(r.precio), 476, y, { color: ink }); k.right(tot(t), 547, y, { color: ink });
    y -= 16;
  }
  k.hr(48, 547, y + 6);
  y -= 12;
  k.text('Total cajas / boxes', 300, y, { color: SOFT }); k.right(String(cajas), 547, y, { bold: true });
  y -= 14; k.text('Total unidades / pieces', 300, y, { color: SOFT }); k.right(new Intl.NumberFormat('en-US').format(und), 547, y);
  y -= 14; k.text('Total FOB USD', 300, y, { color: SOFT }); k.right(tot(total), 547, y, { bold: true });
  y -= 40;
  k.text('Plantas vivas para plantar. Origen: ' + d.leverancier.landnaam + '. Incoterm FOB ' + (d.leverancier.land === 'GT' ? 'Guatemala City' : 'San José') + '.', 48, y, { color: SOFT, size: 8.5 });
  if (d.nota) { y -= 14; k.text(d.nota, 48, y, { color: SOFT, size: 8.5 }); }
  return Buffer.from(await pdf.save());
}
