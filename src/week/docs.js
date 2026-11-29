// The papers of the weekly rhythm as pdf: the packing slip that is also the invoice (with the plant passport on it),
// and, for the demo, a supplier's commercial invoice with packing list as it comes from Costa Rica or Guatemala.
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
  return { text, right, fit, hr, width };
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

// one plant passport label: EU flag, "Plant Passport", then A (species), B (registration), C (batch), D (origin)
function passport(page, k, x, y, p, extra) {
  const w = 156, h = 74;
  page.drawRectangle({ x, y, width: w, height: h, borderColor: INK, borderWidth: 0.9, color: rgb(1, 1, 1) });
  euFlag(page, x + 7, y + h - 22, 21);
  k.text('Plant Passport', x + 34, y + h - 13, { bold: true, size: 9 });
  if (extra) k.text(k.fit(extra, w - 40, { size: 7.5 }), x + 34, y + h - 22, { size: 7.5, color: SOFT });
  const rowsY = [y + h - 35, y + h - 45, y + h - 55, y + h - 65];
  [['A', p.a], ['B', p.b], ['C', p.c], ['D', p.d]].forEach(([l, v], i) => {
    k.text(l, x + 8, rowsY[i], { bold: true, size: 8.5 });
    k.text(k.fit(v, w - 30, { size: 8.5, bold: l === 'C' }), x + 22, rowsY[i], { size: 8.5, bold: l === 'C' });
  });
}

const nf = (loc, d) => new Intl.NumberFormat(loc, { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtDay = (d, loc) => new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${String(d).slice(0, 10)}T12:00:00`));

// doc: see mail.js slipDoc()
export async function slipPdf(d) {
  const L = d.L, loc = d.loc;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${L.title} ${d.nummer}`);
  pdf.setAuthor(d.bedrijf.naam);
  pdf.setProducer('Campo desk');
  const f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595.28, 841.89]);
  const k = kit(pdf, () => page, f, b);
  const money = v => `€ ${nf(loc, 2).format(v)}`;
  const unit = v => `€ ${nf(loc, 4).format(v)}`;
  const num = v => new Intl.NumberFormat(loc).format(v);
  const co = d.bedrijf;

  const head = (first) => {
    page.drawRectangle({ x: 0, y: 812, width: 595.28, height: 30, color: LEAF });
    k.text('CAMPO', 48, 822, { size: 13, bold: true, color: PAPER });
    k.text('International', 98, 822, { size: 11, color: rgb(0.85, 0.9, 0.86) });
    k.right(`${L.title} ${d.nummer}`, 547, 822, { size: 9, color: rgb(0.85, 0.9, 0.86) });
    if (!first) return 780;
    [co.naam, co.straat, `${co.postcode} ${co.plaats}`, co.land].forEach((l, i) => k.text(l, 48, 786 - i * 13, { color: i ? SOFT : INK, bold: !i }));
    k.text([co.telefoon, co.email].filter(Boolean).join(' · '), 48, 734, { color: SOFT, size: 8.5 });
    k.text(L.title, 330, 786, { size: 15, bold: true, color: LEAF });
    let y = 768;
    const meta = [[L.nr, d.nummer, true], [L.date, fmtDay(d.datum, loc)], [L.due, fmtDay(d.vervaldatum, loc)], [L.delivery, `${fmtDay(d.maandag, loc)} (${L.week} ${d.week})`]];
    if (d.klant.exact_code) meta.push([L.cust, d.klant.exact_code]);
    for (const [a, v, bold] of meta) { k.text(a, 330, y, { color: SOFT, size: 9 }); k.right(v, 547, y, { bold, size: 9 }); y -= 13; }
    k.text(L.to, 48, 704, { color: SOFT });
    const to = [d.klant.naam, d.klant.contact, d.klant.adres, [d.klant.postcode, d.klant.plaats].filter(Boolean).join(' '), d.klant.landnaam].filter(Boolean);
    to.forEach((l, i) => k.text(k.fit(l, 250), 48, 690 - i * 13, { bold: i === 0 }));
    let low = 690 - (to.length - 1) * 13;
    if (d.klant.btw_nummer) { low -= 13; k.text(`${L.vatno}: ${d.klant.btw_nummer}`, 48, low, { color: SOFT, size: 8.5 }); }
    // the table starts below the address, however many lines it has (a customer abroad has a country and a VAT
    // number): its top rule stays 12 points under the last line
    return Math.min(612, low - 26);
  };

  // columns: boxes | pieces | description | batch | price | amount
  const cols = { box: 48, pcs: 116, desc: 128, batch: 360, price: 482, amt: 547 };
  const tableHead = y => {
    k.hr(48, 547, y + 14, { t: 0.8, color: INK });
    k.right(L.boxes, 80, y, { bold: true, size: 9 }); k.right(L.qty, cols.pcs + 4, y, { bold: true, size: 9 });
    k.text(L.desc, cols.desc + 10, y, { bold: true, size: 9 }); k.text(L.batch, cols.batch, y, { bold: true, size: 9 });
    k.right(L.price, cols.price, y, { bold: true, size: 9 }); k.right(L.amount, cols.amt, y, { bold: true, size: 9 });
    k.hr(48, 547, y - 7);
    return y - 22;
  };
  let y = tableHead(head(true));
  for (const r of d.regels) {
    if (y < 120) { page = pdf.addPage([595.28, 841.89]); y = tableHead(head(false) - 10); }
    k.right(num(r.dozen), 80, y); k.right(num(r.stuks), cols.pcs + 4, y);
    k.text(k.fit(r.omschrijving, cols.batch - cols.desc - 22), cols.desc + 10, y);
    k.text(r.partij, cols.batch, y, { bold: true });
    k.right(unit(r.prijs_eur), cols.price, y); k.right(money(r.bedrag), cols.amt, y);
    if (r.sub) { k.text(k.fit(r.sub, cols.batch - cols.desc - 22, { size: 7.5 }), cols.desc + 10, y - 9, { size: 7.5, color: SOFT }); y -= 9; }
    y -= 15;
  }
  k.hr(48, 547, y + 6);
  const need = 150 + Math.ceil(d.paspoorten.length / 3) * 84;
  if (y - need < 50) { page = pdf.addPage([595.28, 841.89]); y = head(false) - 10; }
  y -= 12;
  k.text(L.total, 360, y, { color: SOFT }); k.right(money(d.totaal), 547, y, { bold: true });
  if (d.btw_pct > 0) {
    y -= 14; k.text(`${L.vat} ${nf(loc, 0).format(d.btw_pct)}%`, 360, y, { color: SOFT }); k.right(money(d.btw_bedrag), 547, y);
    y -= 14; k.text(L.inc, 360, y, { color: SOFT }); k.right(money(d.totaal_incl), 547, y, { bold: true });
  } else { y -= 14; k.text(k.fit(d.btw_soort === 'export' ? L.export : L.reverse, 330, { size: 8.5 }), 217, y, { size: 8.5, color: SOFT }); }
  k.text(`${L.totalBoxes}: ${num(d.dozen)} · ${L.qty.toLowerCase()}: ${num(d.stuks)}`, 48, y + (d.btw_pct > 0 ? 28 : 14), { color: SOFT, size: 8.5 });
  y -= 26;
  k.text(L.rateLine(d.week, nf(loc, 4).format(d.koers)), 48, y, { color: SOFT, size: 8.5 });
  y -= 13;
  k.text(k.fit(L.payLine(d.betaaltermijn, co.iban, d.nummer), 499, { size: 8.5 }), 48, y, { color: SOFT, size: 8.5 });
  // plant passports, three in a row
  y -= 26;
  k.text(L.pp, 48, y, { bold: true, size: 9 });
  y -= 82;
  d.paspoorten.forEach((p, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    passport(page, k, 48 + col * 172, y - row * 84, p, L.ppLocal);
  });
  const foot = [co.naam, co.kvk ? `KvK ${co.kvk}` : '', co.btw ? `Btw ${co.btw}` : '', co.iban ? `IBAN ${co.iban}` : ''].filter(Boolean).join(' · ');
  for (const p of pdf.getPages()) p.drawText(ascii(foot), { x: 48, y: 30, size: 7.5, font: f, color: SOFT });
  return Buffer.from(await pdf.save());
}

// ---------------------------------------------------------------- the plant passport as a sticker, one per invoice
// 100 × 50 mm, the size of most label printers. Left the passport of everything on the invoice, in its own frame as the
// rules ask: EU flag, "Plant Passport", A the species, B Campo's registration, C the batch numbers, D the countries of
// origin. As large as it fits: one species and one batch big, more of them smaller. Right, apart from it, for whom:
// the customer, the invoice number, the week and how many boxes.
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
  // a text over as many lines as it needs
  const lines = (s, max, o) => {
    const words = ascii(s).split(/\s+/).filter(Boolean), out = [];
    let cur = '';
    for (const w of words) { const t = cur ? `${cur} ${w}` : w; if (k.width(t, o) <= max || !cur) cur = t; else { out.push(cur); cur = w; } }
    if (cur) out.push(cur);
    return out.map(l => k.fit(l, max, o));
  };
  // a name over at most two lines
  const two = (s, max, o) => { const ls = lines(s, max, o); return ls.length > 2 ? [ls[0], k.fit(ls.slice(1).join(' '), max, o)] : ls; };
  const uniq = xs => [...new Set(xs.map(x => String(x || '').trim()).filter(Boolean))];
  const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  for (const d of docs) {
    const co = d.bedrijf, L = d.L || {};
    page = pdf.addPage([W, H]);
    // the passport, in its own frame
    const bw = 60 * MM, top = H - M;
    page.drawRectangle({ x: M, y: M, width: bw, height: H - 2 * M, borderColor: INK, borderWidth: 1 });
    euFlag(page, M + 2 * MM, top - 2 * MM - 18.7, 28);
    k.text('Plant Passport', M + 2 * MM + 34, top - 13, { bold: true, size: 11 });
    k.text('Plantenpaspoort', M + 2 * MM + 34, top - 22.5, { size: 7.5, color: SOFT });
    const pp = d.paspoorten || [];
    const A = uniq(pp.map(p => p.a)).join(', ') || uniq(d.regels.map(r => r.soort || r.omschrijving)).join(', ');
    const C = uniq(pp.map(p => p.c)).join(', ') || uniq(d.regels.map(r => r.partij)).join(', ');
    const D = uniq(pp.map(p => p.d)).join(', ') || uniq(d.regels.map(r => r.herkomst)).join(', ');
    const val = M + 8 * MM, lbl = M + 2.5 * MM, wv = bw - 9.5 * MM;
    const yTop = top - 2 * MM - 22, yLow = M + 2.5, room = yTop - yLow;
    // the four rows, at the largest size that fits (C, the batch, a little larger and bold)
    const rowsAt = s => [['A', lines(A, wv, { size: s }), s, false], ['B', [ascii(co.pp_b || '')], s, false], ['C', lines(C, wv, { size: s + 3, bold: true }), s + 3, true], ['D', lines(D, wv, { size: s }), s, false]];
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
    k.text(k.fit(`${d.dozen} ${String(L.boxes || 'dozen').toLowerCase()}`, wr, { bold: true, size: 13 }), x, M + 13, { bold: true, size: 13 });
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
