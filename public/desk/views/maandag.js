// Maandag: the boxes come in and go out, in five steps.
// 1 the dollar rate of the week. 2 in: per shipment what Jan ordered, what the papers say, and what really came in. The
// desk filled in what the papers say; Jan changes a number with − and + and ticks the shipment off (on the Overzicht it
// turns green); a sheet of what should come in prints for counting in the hall. 3 the hand-out, checked
// and changed in one place: one compact row per customer; every line with its number to change at once (− and +, or
// typed) and a small tag for the supplier it comes from; drag a line to another customer or to the loods (and say how
// many go), where it joins at the end; a click on the plant moves it without dragging, a click on a customer's name
// moves his whole order; a customer and a plant (one Campo had before, or a new one) can be added by hand; what is free
// in the loods folds out below. On top the arrows take Jan's steps back and do them again, and a lock keeps approved
// slips as they are (open, a change reopens them without asking). 4 the packing slips and invoices (in euro, with the
// plant passports): what each comes to, every invoice folds open, print them all, a passport sticker per invoice,
// drafts in Outlook. 5 Exact, the one place where anything goes into Exact: the purchase orders from the shipping papers
// on (Friday), the invoices once the slips are made, every entry as Exact holds it.
// The desk did the groundwork; Jan changes and moves. Nothing leaves the desk without him.
import { api, h, icon, fNum, toast, dialog, copy, field } from '../core.js';
import { spark } from '../charts.js';
import { weekNav, dLong, dayTime, fKoers } from '../wk.js';
import { slipPaper } from '../slip.js';

let last = null, slipsOf = null, exactOf = null, ctxRef = null, draftWeek = null, slipPapers = new Map();
const slipOpen = new Set();                       // step 4: the customers whose invoice Jan folded open
const opened = new Set(), closed = new Set();     // steps (and the loods) Jan opened or closed himself
const STEPS = [['koers', 'Koers'], ['binnen', 'Binnen'], ['verdelen', 'Verdelen'], ['pakbon', 'Pakbon en factuur'], ['exact', 'Exact']];
const ALIAS = { tellen: 'binnen', leggen: 'verdelen', check: 'verdelen', controleren: 'verdelen', vrij: 'verdelen' };
const draft = new Map();                          // counts Jan changed and did not save yet: regel id → { g, u }
const shipOpen = new Set();                       // shipments that are in, opened again to change a count
const saveT = new Map();
// The lock on top of Verdelen, kept by the server (the same on every device): closed, nothing in the hand-out moves, not
// by Jan and not by the desk's own proposal; open, Jan changes everything, and a customer whose slip is approved gets it
// opened again without being asked. Approving slips closes it. A slip that was sent or is in the real Exact never changes.
const softOf = d => new Set((d.akkoord || []).filter(k => !d.vastPakbon?.[k]?.hard));
const hardOf = d => new Set((d.akkoord || []).filter(k => d.vastPakbon?.[k]?.hard));
const isOpen = d => !d.slot?.dicht;
const frozen = d => (isOpen(d) ? hardOf(d) : new Set([...(d.alleKlanten || []).map(x => x.id), ...d.klanten.map(x => x.klant_id)]));
const heropenFor = (d, ks) => isOpen(d) && ks.some(k => k && softOf(d).has(k));

const notInNames = d => d.partijen.filter(p => p.regels.length && !p.binnen_op).map(p => `${h(short(p.leverancier))} (${h(p.nummer)})`).join(', ');
const short = n => String(n || '').replace(/ (S\.A\.|B\.V\.|GmbH|Ltd)$/, '');
const sum = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0);
const lines = d => d.partijen.flatMap(p => p.regels.map(r => ({ ...r, nummer: p.nummer, regio: p.regio, partij_id: p.id, leverancier: p.leverancier })));
const regioName = (d, code) => (d.regios || []).find(g => g.code === code)?.naam || code;
const money = (v, cur = 'EUR') => `${cur === 'USD' ? '$' : '€'} ${Number(v || 0).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const unit = (v, cur = 'EUR') => `${cur === 'USD' ? '$' : '€'} ${Number(v || 0).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
const dmy = s => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '–');

// ---------------------------------------------------------------- which step is done
function state(d, s) {
  const ls = lines(d), withLines = d.partijen.filter(p => p.regels.length);
  const allIn = withLines.length > 0 && withLines.every(p => p.binnen_op);
  const slips = (s?.slips || []).filter(x => x.regels.length);
  const done = slips.filter(x => x.status === 'akkoord');
  const x = forExact(d, s);
  return {
    koers: !!d.koers,
    binnen: allIn,
    // Jan says the hand-out is right (free boxes may stay in the loods; more than there is may not), or the slips are made
    verdelen: allIn && !ls.some(r => r.rest < 0) && (d.nagekeken || done.length > 0),
    pakbon: slips.length > 0 && done.length === slips.length,
    exact: x.all > 0 && done.length === slips.length && x.inn === x.all,
  };
}
// what goes into Exact this week: the approved invoices and the purchase orders whose shipping papers are in
function forExact(d, s) {
  const done = (s?.slips || []).filter(x => x.regels.length && x.status === 'akkoord');
  const buys = d.partijen.filter(p => p.regels.length && p.docsIn);
  return { done, buys, all: done.length + buys.length, inn: done.filter(x => x.pakbon.exact === 'in_exact').length + buys.filter(p => p.exact === 'in_exact').length };
}

// ---------------------------------------------------------------- 1 the rate
function rate(d) {
  const prev = d.koersen[d.koersen.length - 1];
  if (d.koers) return `<div class="koers-set"><div><span class="small muted">1 euro =</span><b>$ ${fKoers(d.koers)}</b></div>
      <p class="small muted">Vastgezet ${h(dayTime(d.koers_op))}</p>
      <button type="button" class="btn btn-sm btn-ghost" data-act="koers-edit">${icon('edit')}Aanpassen</button></div>`;
  return `<form class="koers-f" data-form="koers">
      <label class="f">Hoeveel dollar is 1 euro deze week?<span class="koers-in"><span>1 € = $</span><input type="text" name="koers" inputmode="decimal" required placeholder="${prev ? fKoers(prev.koers) : '1,1600'}" aria-describedby="koers-hint"></span></label>
      <button class="btn btn-leaf" type="submit">${icon('check')}Vastzetten</button>
      ${prev ? `<p class="small muted" id="koers-hint">Vorige week ${fKoers(prev.koers)}</p>` : ''}
      ${d.koersen.length > 2 ? `<div class="koers-sp">${spark(d.koersen.map(k => Math.round((k.koers - Math.min(...d.koersen.map(x => x.koers))) * 10000) + 10), { w: 120, h: 30 })}</div>` : ''}
    </form>`;
}

// ---------------------------------------------------------------- every step: the arrows, the lock and its own buttons
const DEEL = { koers: 'de koers', binnen: 'Binnen', verdelen: 'Verdelen', pakbon: 'Pakbon en factuur', exact: 'Exact' };
const shutOf = (d, k) => (k === 'verdelen' ? !isOpen(d) : !!d.delen?.[k]?.dicht);
function bar(k, d, extra = '') {
  const x = d.delen?.[k] || {}, shut = shutOf(d, k), back = !shut && x.terug, again = !shut && x.vooruit;
  return `<div class="st-bar${shut ? ' is-shut' : ''}">
    <span class="vd-hist" role="group" aria-label="${h(`Stappen bij ${DEEL[k]}`)}">
      <button type="button" class="vd-ic" data-act="st-terug" data-deel="${k}"${back ? '' : ' disabled'} title="${h(back ? `Terug: ${back.wat} (${dayTime(back.op)})` : shut ? 'Op slot' : 'Nog niets om terug te zetten')}" aria-label="${h(back ? `Stap terug: ${back.wat}` : 'Stap terug')}">${icon('undo')}</button>
      <button type="button" class="vd-ic" data-act="st-vooruit" data-deel="${k}"${again ? '' : ' disabled'} title="${h(again ? `Opnieuw: ${again.wat}` : shut ? 'Op slot' : 'Niets om opnieuw te doen')}" aria-label="${h(again ? `Opnieuw: ${again.wat}` : 'Opnieuw')}">${icon('redo')}</button>
    </span>
    <button type="button" class="vd-slot${shut ? '' : ' is-open'}" data-act="st-slot" data-deel="${k}" aria-pressed="${shut}" title="${shut ? 'Openen' : 'Op slot doen'}">${icon(shut ? 'lock' : 'unlock')}<b>${shut ? 'Op slot' : 'Open'}</b></button>
    ${extra ? `<span class="st-x">${extra}</span>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- 2 in: what really came in, per shipment and line
const expOf = r => r.verzonden ?? r.bevestigd ?? r.besteld ?? 0;
const cntOf = r => { const x = draft.get(r.id); return { g: x?.g ?? r.geteld ?? expOf(r), u: x?.u ?? r.uitval ?? 0 }; };
function stepper(f, r, v, label, extra = '') {
  return `<span class="stp${f === 'u' ? ' sm' : ''}"><button type="button" class="stp-b" data-act="cnt" data-r="${r.id}" data-f="${f}" data-d="-1" aria-label="${h(label)}: één minder"${v <= 0 ? ' disabled' : ''}>${icon('minus')}</button><input type="number" inputmode="numeric" min="0" max="9999" value="${v}" data-cnt="${f}" data-r="${r.id}" aria-label="${h(label)}"${extra}><button type="button" class="stp-b" data-act="cnt" data-r="${r.id}" data-f="${f}" data-d="1" aria-label="${h(label)}: één meer">${icon('plus')}</button></span>`;
}
function arrivals(d) {
  const ps = d.partijen.filter(p => p.regels.length);
  if (!ps.length) return '<p class="empty">Er zijn deze week geen zendingen.</p>';
  return `<div class="ships">${ps.map(p => ship(d, p)).join('')}</div>`;
}
function shipFacts(p) {
  const rows = p.regels.map(r => ({ r, exp: expOf(r), ...cntOf(r) }));
  return { rows, total: sum(rows, x => x.g), diff: rows.filter(x => x.g !== x.exp || x.u).length, pending: rows.filter(x => draft.has(x.r.id)).length };
}
const shipLine = (f, inn) => (f.diff || inn ? `geteld <b>${fNum(f.total)}</b>${f.diff ? ` · <span class="t-wait">${f.diff} ${f.diff === 1 ? 'regel' : 'regels'} anders dan de papieren</span>` : ''}` : '');
const pendingText = f => (f.pending ? `${f.pending} ${f.pending === 1 ? 'regel' : 'regels'} aangepast. Vink de zending af om het op te slaan.` : '');
// what the papers say against what Jan ordered: −1 means one box less than ordered
const delta = (exp, ordered) => (exp === ordered ? '' : `<span class="dlt t-wait" title="${h(`${Math.abs(exp - ordered)} ${exp < ordered ? 'minder' : 'meer'} dan besteld`)}">${exp < ordered ? '−' : '+'}${fNum(Math.abs(exp - ordered))}</span>`);
function ship(d, p) {
  const inn = !!p.binnen_op, show = !inn || shipOpen.has(p.id), f = shipFacts(p);
  const word = p.docsIn ? 'Papieren' : 'Bevestigd', ordered = sum(p.regels, r => r.besteld), exp = sum(p.regels, expOf);
  return `<section class="ship${inn ? ' is-in' : ''}" id="arr${p.id}">
    <header class="ship-h">
      <button type="button" class="tick" data-act="binnen" data-p="${p.id}" aria-pressed="${inn}" aria-label="${h(`${p.leverancier} ${inn ? 'is binnen; klik om terug te zetten' : 'binnen melden'}`)}">${icon('check')}</button>
      <div class="ship-t"><b>${h(short(p.leverancier))}</b><span>${h(p.nummer)} · ${h(regioName(d, p.regio))} · <a class="lnk" href="#/inkoop?maandag=${d.maandag}&p=${p.id}">Bestelling en papieren</a></span></div>
      <div class="ship-s">${inn ? `<span class="st t-ok"><i aria-hidden="true"></i>Binnen ${h(dayTime(p.binnen_op))}</span>` : ''}
        <small>besteld <b>${fNum(ordered)}</b> · ${word.toLowerCase()} <b>${fNum(exp)}</b> ${delta(exp, ordered)}</small><small class="ship-n">${shipLine(f, inn)}</small></div>
      <span class="ship-a">${show ? `<button type="button" class="btn btn-sm btn-ghost" data-act="plant-in" data-p="${p.id}" title="Deze leverancier bracht een plant die er niet op staat">${icon('plus')}Plant</button>` : ''}${inn ? `<button type="button" class="btn btn-sm btn-ghost" data-act="ship-open" data-p="${p.id}" aria-expanded="${show}">${show ? 'Klaar' : `${icon('edit')}Aanpassen`}</button>` : ''}</span>
    </header>
    ${show ? `<div class="tbwrap"><table class="tb cnt"><colgroup><col><col class="cw-b"><col class="cw-e"><col class="cw-g"><col class="cw-u"></colgroup>
      <thead><tr><th>Plant</th><th class="r">Besteld</th><th class="r">${word}</th><th class="c">Geteld</th><th class="c">Kapot</th></tr></thead><tbody>
      ${f.rows.map(({ r, exp: e, g, u }) => `<tr class="${g !== e || u ? 'is-ch' : ''}" data-row="${r.id}"><td class="cn-p"><b>${h(r.product)} ${h(r.maat)}</b><small>${fNum(r.per_doos)} per doos${r.door ? ' · door jou toegevoegd' : ''}</small><small class="cn-be">besteld <b>${fNum(r.besteld)}</b> · ${word.toLowerCase()} <b>${fNum(e)}</b> ${delta(e, r.besteld)}</small></td>
        <td class="r num cn-b" data-l="Besteld">${fNum(r.besteld)}</td><td class="r num cn-e" data-l="${word}">${fNum(e)} ${delta(e, r.besteld)}</td>
        <td class="c cn-g" data-l="Geteld">${stepper('g', r, g, `Geteld ${r.product} ${r.maat}`)}</td><td class="c cn-u" data-l="Kapot">${stepper('u', r, u, `Kapot ${r.product} ${r.maat}`)}</td></tr>`).join('')}
      </tbody></table></div>
      ${inn ? '' : `<p class="small ship-f t-wait"${f.pending ? '' : ' hidden'}>${pendingText(f)}</p>`}` : ''}
  </section>`;
}
// a count changed: shown at once; for a shipment that is in it is saved after a moment, otherwise with the tick
function changeCount(id, f, v) {
  const p = last.partijen.find(x => x.regels.some(r => r.id === id)), r = p?.regels.find(x => x.id === id);
  if (!r) return;
  const next = { ...cntOf(r), [f]: Math.max(0, Math.min(9999, Math.round(Number(v) || 0))) };
  next.u = Math.min(next.u, next.g);     // never more broken than counted
  draft.set(id, next);
  paintShip(p);
  if (p.binnen_op) { clearTimeout(saveT.get(p.id)); saveT.set(p.id, setTimeout(() => saveCounts(p), 700)); }
}
function paintShip(p) {
  const sec = document.getElementById(`arr${p.id}`);
  if (!sec) return;
  const f = shipFacts(p);
  const n = sec.querySelector('.ship-n');
  if (n) n.innerHTML = shipLine(f, !!p.binnen_op);
  const note = sec.querySelector('.ship-f.t-wait');
  if (note) { note.textContent = pendingText(f); note.hidden = !f.pending; }
  for (const x of f.rows) {
    const tr = sec.querySelector(`tr[data-row="${x.r.id}"]`);
    if (!tr) continue;
    tr.classList.toggle('is-ch', x.g !== x.exp || x.u > 0);
    for (const k of ['g', 'u']) {
      const inp = tr.querySelector(`input[data-cnt="${k}"]`);
      if (inp && document.activeElement !== inp) inp.value = x[k];
      const minus = tr.querySelector(`button[data-f="${k}"][data-d="-1"]`);
      if (minus) minus.disabled = x[k] <= 0;
    }
  }
}
async function saveCounts(p) {
  const regels = p.regels.filter(r => draft.has(r.id)).map(r => ({ id: r.id, geteld: draft.get(r.id).g, uitval: draft.get(r.id).u }));
  if (!regels.length) return;
  try {
    await api(`/week/partijen/${p.id}/binnen`, { method: 'POST', body: { binnen: true, regels } });
    regels.forEach(x => draft.delete(x.id));
    toast(`Telling van ${short(p.leverancier)} aangepast. De verdeling rekent ermee.`);
  } catch (x) { toast(x.message); }
  ctxRef?.refresh();
}
const draftsOf = p => p.regels.filter(r => draft.has(r.id)).map(r => ({ id: r.id, geteld: draft.get(r.id).g, uitval: draft.get(r.id).u }));

// who a plant comes from: every supplier of the week gets a short tag (RC for Finca Río Claro), with the key above the
// rows; only when there is more than one supplier
const CORE = /^(Finca|Fincas|Viveros?|Agroexportadora|Exportadora|Agropecuaria|Hacienda|Plantas|Plantaciones|Inversiones|Kwekerij|Nursery|Nurseries)\s+/i;
const SMALL = new Set(['la', 'las', 'los', 'el', 'de', 'del', 'y', 'the', 'van', 'der', 'den', 'het']);
function supplierTags(d) {
  const names = [...new Set(d.partijen.filter(p => p.regels.length).map(p => p.leverancier))], used = new Set(), out = new Map();
  if (names.length < 2) return out;
  names.forEach((n, i) => {
    const core = short(n).replace(CORE, '') || short(n), words = core.split(/\s+/).filter(Boolean);
    const big = words.filter(w => !SMALL.has(w.toLowerCase()));
    let t = (big.length > 1 ? big : words).map(w => w[0]).join('').slice(0, 3).toUpperCase();
    if (t.length < 2) { const c = core.replace(/\s+/g, ''); t = c[0].toUpperCase() + c.slice(1, 2).toLowerCase(); }
    let x = t, j = 1;
    while (used.has(x)) x = `${t}${++j}`;
    used.add(x);
    out.set(n, { tag: x, naam: short(n), kleur: i % 6 });
  });
  return out;
}
const tagHtml = (tags, lev) => { const t = tags.get(lev); return t ? `<i class="sp sp${t.kleur}" aria-hidden="true">${h(t.tag)}</i>` : ''; };

// ---------------------------------------------------------------- 3 the hand-out: one row per customer, drag to change
// Every customer on one row with what he gets, from every batch together, each line a small block with the tag of its
// supplier, in the order the customer got them: a block Jan drags there joins at the end. A block drags to another
// customer or to the loods (with how many); − and + change it at once. What is free folds out below.
let dragEnd = 0;                      // when the last drag ended (the click that ends a drag does not move the line)
const rowOpen = new Set();            // on a phone every customer is one short row; these Jan opened to see his lines
function board(d) {
  const ls = lines(d);
  if (!ls.length) return '<p class="empty">Nog niets te verdelen.</p>';
  const allIn = d.partijen.filter(p => p.regels.length).every(p => p.binnen_op);
  // the lock closed: nothing moves. Open, a slip that is in Exact or whose invoice was sent stays fixed, and an approved
  // one opens again when Jan changes that customer
  const vp = d.vastPakbon || {}, open = isOpen(d), soft = softOf(d), hard = hardOf(d);
  const locked = { has: k => !open || hard.has(k) }, approved = open ? soft : new Set();
  const lockWhy = k => (vp[k]?.hard === 'exact' ? 'Deze factuur staat al in Exact. Wijzigen kan hier niet meer.' : vp[k]?.hard ? 'Deze factuur is al verstuurd. Wijzigen kan hier niet meer.'
    : 'Verdelen staat op slot. Open het slot bovenaan om iets te verplaatsen.');
  const out = new Set(d.eruit.map(x => x.klant_id));
  const plaats = new Map((d.alleKlanten || []).map(k => [k.id, k.plaats]));
  const over = ls.filter(r => r.rest > 0), too = ls.filter(r => r.rest < 0), free = sum(over, r => r.rest);
  const anyJan = (d.vast || []).length > 0 || ls.some(r => r.verdeling.some(v => v.door === 'jan'));
  const head = too.length ? ['bad', 'warn', `Te veel verdeeld bij ${too.map(r => `${r.product} ${r.maat} (${r.nummer}): ${-r.rest} ${-r.rest === 1 ? 'doos' : 'dozen'}`).join(', ')}. Haal er dozen af of zet ze in de loods.`]
    : free ? ['wait', 'stock', `${fNum(free)} ${free === 1 ? 'doos staat' : 'dozen staan'} nog vrij in de loods: sleep ze naar een klant, of laat ze staan.`]
      : ['ok', 'check', 'Netto nul: elke doos heeft een klant.'];
  const bName = nr => { const r = ls.find(x => x.nummer === nr); return `${nr} ${regioName(d, r.regio)}`; };
  const tags = supplierTags(d);
  // per customer: what he gets (in the order he got it), and what he asked for but does not get; and the customers Jan
  // put in the list himself, with nothing yet
  const ks = new Map(), extra = new Set((d.extra || []).map(x => x.klant_id));
  const of = (id, naam) => { if (!ks.has(id)) ks.set(id, { klant_id: id, klant: naam, items: [], mist: [] }); return ks.get(id); };
  ls.forEach((r, i) => { for (const v of r.verdeling) if (v.dozen > 0 && !out.has(v.klant_id)) of(v.klant_id, v.klant).items.push({ r, v, i }); });
  for (const k of ks.values()) k.items.sort((a, b) => String(a.v.sinds || '').localeCompare(String(b.v.sinds || '')) || a.i - b.i);
  for (const t of d.tekort || []) if (!out.has(t.klant_id) && (ks.has(t.klant_id) || !locked.has(t.klant_id))) of(t.klant_id, t.klant).mist.push(t);
  for (const x of d.extra || []) if (!out.has(x.klant_id)) of(x.klant_id, x.klant);
  // one line: drags by its grip (with a mouse anywhere but the number); − and + and the number change it at once; a
  // click on the plant moves it without dragging (to another customer or the loods, all or some boxes)
  const chip = (r, v, k, lock) => {
    const what = `${r.product} ${r.maat}`, label = `${k.klant}, ${what}`;
    const ask = Number(d.vraag?.[`${k.klant_id}:${r.product_id}`] || 0), split = k.items.filter(i => i.r.product_id === r.product_id).length > 1;
    const where = `${short(r.leverancier)} · ${bName(r.nummer)} · ${ask ? `vroeg ${fNum(ask)}${split ? ' (samen)' : ''}` : 'niet besteld'}${v.door === 'jan' ? ' · door jou aangepast' : ''}${r.door ? ' · door jou toegevoegd' : ''}`;
    const name = `<span class="cl-p">${h(r.product)} <span class="nw">${h(r.maat)}</span></span>${tagHtml(tags, r.leverancier)}`;
    if (lock) return `<li class="cl is-locked" title="${h(where)}"><b class="cl-n">${fNum(v.dozen)}</b>${name}</li>`;
    return `<li class="cl${v.door === 'jan' ? ' is-jan' : ''}" data-chip data-r="${r.id}" data-k="${k.klant_id}" data-n="${v.dozen}" data-what="${h(what)}">
      <span class="grip" aria-hidden="true">${icon('grip')}</span><span class="stp xs"><button type="button" class="stp-b" data-act="sh" data-r="${r.id}" data-k="${k.klant_id}" data-d="-1" aria-label="${h(label)}: één doos minder, naar de loods">${icon('minus')}</button><input type="number" inputmode="numeric" min="0" max="9999" value="${v.dozen}" data-share data-r="${r.id}" data-k="${k.klant_id}" aria-label="${h(label)}: dozen"><button type="button" class="stp-b" data-act="sh" data-r="${r.id}" data-k="${k.klant_id}" data-d="1" aria-label="${h(label)}: één doos meer uit de loods"${r.rest <= 0 ? ' disabled' : ''} title="${r.rest > 0 ? 'Eén doos meer, uit de loods' : 'Niets meer vrij van deze regel'}">${icon('plus')}</button></span><button type="button" class="cl-b" data-act="mv" data-r="${r.id}" data-k="${k.klant_id}" data-n="${v.dozen}" data-what="${h(what)}" title="${h(`${where}. Klik om te verplaatsen.`)}">${name}</button>
    </li>`;
  };
  const row = k => {
    const lock = locked.has(k.klant_id), n = sum(k.items, i => i.v.dozen), asked = Number(d.gevraagd?.[k.klant_id] || 0);
    const jan = k.items.some(i => i.v.door === 'jan');
    // his lines in the order he got them; what he misses comes last; a customer Jan just put in the list has nothing yet
    const li = [...k.items.map(i => chip(i.r, i.v, k, lock)), ...k.mist.map(t => `<li class="cl-m" title="${h(`vroeg ${t.gevraagd}, krijgt ${t.krijgt}`)}">mist <b>${fNum(t.gevraagd - t.krijgt)}</b> ${h(t.product)}</li>`)];
    const blocks = `<ul class="vk-l">${li.join('') || `<li class="cl-e">${lock ? 'Nog niets.' : 'Nog niets. Sleep een plant hierheen, of kies Plant toevoegen bij ⋯.'}</li>`}</ul>`;
    // folded on a phone: what he gets in one or two lines of text
    const gist = [...k.items.map(i => `<span class="nw"><b>${fNum(i.v.dozen)}</b> ${h(`${i.r.product} ${i.r.maat}`)}${tagHtml(tags, i.r.leverancier)}</span>`), ...k.mist.map(t => `<span class="nw t-wait">mist <b>${fNum(t.gevraagd - t.krijgt)}</b> ${h(t.product)}</span>`)].join(' · ') || '<span class="muted">nog niets</span>';
    const fold = !rowOpen.has(k.klant_id);
    const tot = `<span class="vr-t1"><b>${fNum(n)}</b> ${n === 1 ? 'doos' : 'dozen'}${asked !== n ? `, <span class="${n < asked ? 't-wait' : ''}">${asked ? `vroeg ${fNum(asked)}` : 'niet besteld'}</span>` : ''}</span>`;
    const state = lock ? (vp[k.klant_id]?.hard ? `<span class="t-ok">${vp[k.klant_id].hard === 'exact' ? 'in Exact' : 'factuur verstuurd'}</span>` : soft.has(k.klant_id) ? `<span class="t-ok vr-ak" title="${h(lockWhy(k.klant_id))}">${icon('lock')}pakbon akkoord</span>` : jan ? '<span class="vr-j">aangepast</span>' : '')
      : approved.has(k.klant_id) ? '<span class="t-ok" title="Het slot is open: wijzig je hier iets, dan gaat de pakbon weer open.">pakbon akkoord</span>' : jan ? '<span class="vr-j">aangepast</span>' : '';
    const sub = [plaats.get(k.klant_id) ? h(plaats.get(k.klant_id)) : '', tot, state].filter(Boolean).join(' · ');
    const acts = lock ? '' : `${k.items.length ? `<button type="button" data-act="order" data-k="${k.klant_id}">Bestelling verplaatsen…</button>` : ''}<button type="button" data-act="plant-erbij" data-k="${k.klant_id}">Plant toevoegen…</button>${jan && !approved.has(k.klant_id) ? `<button type="button" data-act="reset" data-k="${k.klant_id}">Terug naar het voorstel</button>` : ''}${approved.has(k.klant_id) ? `<a href="#/pakbon/${k.klant_id}?maandag=${d.maandag}">Pakbon bekijken</a>` : ''}${k.items.length ? `<button type="button" class="danger" data-act="eruit" data-k="${k.klant_id}" data-n="${h(k.klant)}">Eruit deze week</button>` : extra.has(k.klant_id) && !k.mist.length ? `<button type="button" class="danger" data-act="klant-weg" data-k="${k.klant_id}">Uit de lijst</button>` : ''}`;
    // his name opens his order: all of it (or some lines) to another customer or the loods in one go
    const nm = lock ? `<a class="vr-nm" href="#/pakbon/${k.klant_id}?maandag=${d.maandag}" title="${h(lockWhy(k.klant_id))}">${h(k.klant)}</a>`
      : k.items.length ? `<button type="button" class="vr-nm" data-act="order" data-k="${k.klant_id}" title="${h(`Bestelling van ${k.klant}: verplaatsen naar een andere klant of de loods`)}">${h(k.klant)}</button>` : `<b>${h(k.klant)}</b>`;
    const menu = lock ? `<a class="vr-lk" href="#/pakbon/${k.klant_id}?maandag=${d.maandag}" title="${h(lockWhy(k.klant_id))}" aria-label="${h(`Pakbon van ${k.klant}`)}">${icon('file')}</a>`
      : acts ? `<details class="vr-m"><summary title="Meer" aria-label="${h(`Meer voor ${k.klant}`)}">${icon('more')}</summary><div class="vr-mm">${acts}</div></details>` : '';
    return `<article class="vr${lock ? ' is-locked' : ''}${approved.has(k.klant_id) ? ' is-akkoord' : ''}${k.items.length ? '' : ' is-empty'}${fold ? ' is-fold' : ''}" data-drop="klant" data-k="${k.klant_id}" data-name="${h(k.klant)}">
      <div class="vr-k">${nm}${sub ? `<small>${sub}</small>` : ''}</div>
      <button type="button" class="vr-t" data-act="row" aria-expanded="${!fold}" aria-label="${h(`${fold ? 'Regels tonen' : 'Regels verbergen'}: ${k.klant}`)}">${icon('back')}</button>
      <div class="vr-l">${blocks}</div><button type="button" class="vr-sum" data-act="row" tabindex="-1">${gist}</button>${menu}
    </article>`;
  };
  const sug = new Map((d.over || []).map(o => [o.regel_id, o.suggesties || []]));
  const freeLine = r => {
    const s = (sug.get(r.id) || []).find(x => !locked.has(x.klant_id)), what = `${r.product} ${r.maat}`;
    if (!open) return `<li class="cl is-free is-shut"><span class="grip" aria-hidden="true"></span><span class="cl-b"><b class="cl-n">${fNum(r.rest)}</b><span class="cl-p">${h(r.product)} <span class="nw">${h(r.maat)}</span></span></span>
      <small class="cl-s">${tagHtml(tags, r.leverancier)}${h(short(r.leverancier))} · ${h(r.nummer)}${r.door ? ' · door jou toegevoegd' : ''}</small></li>`;
    return `<li class="cl is-free" data-chip data-r="${r.id}" data-k="" data-n="${r.rest}" data-what="${h(what)}">
      <span class="grip" aria-hidden="true">${icon('grip')}</span><button type="button" class="cl-b" data-act="mv" data-r="${r.id}" data-k="" data-n="${r.rest}" data-what="${h(what)}" title="Kies zelf naar wie en hoeveel"><b class="cl-n">${fNum(r.rest)}</b><span class="cl-p">${h(r.product)} <span class="nw">${h(r.maat)}</span></span></button>
      <small class="cl-s">${tagHtml(tags, r.leverancier)}${h(short(r.leverancier))} · ${h(r.nummer)}${r.door ? ' · door jou toegevoegd' : ''}</small>
      ${s ? `<span class="cl-x"><button type="button" class="vk-x" data-act="give" data-r="${r.id}" data-k="${s.klant_id}" data-n="${s.dozen || r.rest}">${(s.dozen || r.rest) < r.rest ? `${fNum(s.dozen)} aan` : 'Aan'} ${h(short(s.klant))}</button><small>${h(s.reden)}</small></span>` : ''}
    </li>`;
  };
  const rows = [...ks.values()].sort((a, b) => a.klant.localeCompare(b.klant, 'nl'));
  const loods = `<details class="loods" id="loods" data-drop="loods"${opened.has('loods') ? ' open' : ''}>
      <summary><span class="ld-i">${icon('stock')}</span><b>Vrij in de loods</b><span class="ld-n${free ? ' t-wait' : ''}">${fNum(free)} ${free === 1 ? 'doos' : 'dozen'}</span><small>${free ? 'klap uit om te zien wat er staat' : ''}${open ? `${free ? ' · ' : ''}sleep een regel hierheen om hem vrij te houden` : ''}</small><span class="ld-c" aria-hidden="true">${icon('back')}</span></summary>
      ${free ? `<ul class="ld-l">${over.map(freeLine).join('')}</ul>` : '<p class="small muted ld-e">Niets vrij: elke doos heeft een klant.</p>'}
    </details>`;
  // on top: the arrows and the lock, with what Jan can do here
  const tools = bar('verdelen', d, open ? `<button type="button" class="btn btn-sm btn-line" data-act="plant-erbij">${icon('plus')}Plant toevoegen</button><button type="button" class="btn btn-sm btn-line" data-act="print">${icon('file')}Lijst printen</button>${anyJan ? '<button type="button" class="btn btn-sm btn-ghost" data-act="reset-all">Alles terug naar het voorstel</button>' : ''}`
    : `<button type="button" class="btn btn-sm btn-line" data-act="print">${icon('file')}Lijst printen</button>`);
  return `${tools}<div class="nz ${head[0]}">${icon(head[1])}<div><p><b>${h(head[2])}</b></p>${allIn ? '' : '<p class="nz-sub">Nog niet alles is binnen gemeld.</p>'}</div></div>
    ${tags.size ? `<p class="vd-leg">${[...tags].map(([n, t]) => { const xs = ls.filter(r => r.leverancier === n), nr = [...new Set(xs.map(r => r.nummer))]; return `<span><i class="sp sp${t.kleur}">${h(t.tag)}</i>${h(t.naam)} <small>${h(nr.join(', '))} ${h(regioName(d, xs[0].regio))} · ${fNum(sum(xs, x => x.avail))} dozen</small></span>`; }).join('')}</p>` : ''}
    <div class="vt">${rows.map(row).join('')}
      ${open ? `<div class="vr vr-new" data-drop="ander"><button type="button" class="vr-add" data-act="klant-erbij">${icon('plus')}<b>Klant toevoegen</b></button><small>of sleep een plant hierheen voor een klant die er nog niet staat</small></div>` : ''}</div>
    ${loods}
    ${d.eruit.length ? `<div class="outk"><h3 class="h3s">Eruit deze week</h3>${d.eruit.map(x => `<div class="outk-i"><span><b>${h(x.klant)}</b> <small>vroeg ${fNum(x.gevraagd)} dozen</small></span>
      ${open ? `<button type="button" class="btn btn-sm btn-line" data-act="reset" data-k="${x.klant_id}">Terugzetten</button>` : ''}</div>`).join('')}</div>` : ''}
    <div class="ok-row">${d.nagekeken ? `<span class="chip ok">${icon('check')}Nagekeken ${h(dayTime(d.nagekeken_op))}</span><button type="button" class="lnk small" data-act="nagekeken" data-terug="1">Weer openzetten</button>`
      : `<button type="button" class="btn btn-leaf" data-act="nagekeken"${too.length ? ' disabled' : ''}>${icon('check')}Klopt, naar de pakbonnen</button>
        <span class="small ${too.length || !allIn ? 't-wait' : 'muted'}">${too.length ? `Eerst aanpassen: er is meer verdeeld dan er is (${too.map(r => `${h(r.product)} ${h(r.maat)}`).join(', ')}).`
          : allIn ? ''
            : `Nog niet binnen: ${notInNames(d)}.`}</span>`}</div>`;
}

// what goes on whose pallet, printed for the hall: per batch, then per customer
function batches(d) {
  const by = new Map();
  for (const r of lines(d)) {
    if (!by.has(r.nummer)) by.set(r.nummer, { nummer: r.nummer, regio: r.regio, klanten: new Map() });
    const b = by.get(r.nummer);
    for (const v of r.verdeling.filter(x => x.dozen > 0)) {
      if (!b.klanten.has(v.klant_id)) b.klanten.set(v.klant_id, { klant_id: v.klant_id, klant: v.klant, items: [] });
      b.klanten.get(v.klant_id).items.push({ regel_id: r.id, product: r.product, maat: r.maat, dozen: v.dozen });
    }
  }
  return [...by.values()].sort((a, b) => a.nummer.localeCompare(b.nummer)).map(b => ({ ...b, klanten: [...b.klanten.values()].sort((x, y) => x.klant.localeCompare(y.klant, 'nl')) }));
}
function hallList(d) {
  return `<section class="print-only hall"><h1>Verdeellijst week ${d.week} · ${h(dLong(d.maandag))}</h1>
    ${batches(d).map(b => `<h2>${h(b.nummer)} · ${h(regioName(d, b.regio))}</h2>${b.klanten.map(k => `<div class="hall-k"><h3>${h(k.klant)} <small>${fNum(sum(k.items, i => i.dozen))} dozen</small></h3>
      <table>${k.items.map(i => `<tr><td>${fNum(i.dozen)}</td><td>${h(i.product)} ${h(i.maat)}</td><td class="ht"></td></tr>`).join('')}</table></div>`).join('')}`).join('')}</section>`;
}

// what should come in, printed for counting in the hall: per shipment what was ordered and what the papers say, with
// empty boxes for what is really there and what is broken
function inList(d) {
  const ps = d.partijen.filter(p => p.regels.length);
  if (!ps.length) return '';
  const all = ps.flatMap(p => p.regels);
  const row = r => `<tr><td>${h(r.product)} ${h(r.maat)}</td><td class="r">${fNum(r.per_doos)}</td><td class="r">${fNum(r.besteld)}</td>
    <td class="r"><b>${fNum(expOf(r))}</b>${expOf(r) !== r.besteld ? ` <small>(${expOf(r) < r.besteld ? '−' : '+'}${fNum(Math.abs(expOf(r) - r.besteld))})</small>` : ''}</td><td class="bx"></td><td class="bx"></td><td class="nt"></td></tr>`;
  return `<section class="print-only inl"><h1>Wat er binnen moet zijn · week ${d.week}</h1>
    <p class="inl-s">${h(dLong(d.maandag))} · ${fNum(ps.length)} ${ps.length === 1 ? 'zending' : 'zendingen'} · besteld ${fNum(sum(all, r => r.besteld))} dozen, volgens de papieren ${fNum(sum(all, expOf))}. Tel per regel en schrijf op wat er echt is, en wat kapot is.</p>
    ${ps.map(p => `<div class="inl-p"><h2>${h(p.leverancier)} <small>${h(p.nummer)} · ${h(regioName(d, p.regio))} · ${p.docsIn ? 'volgens het verzendbewijs' : 'volgens de bevestiging'}</small></h2>
      <table><thead><tr><th>Plant</th><th class="r">Per doos</th><th class="r">Besteld</th><th class="r">${p.docsIn ? 'Papieren' : 'Bevestigd'}</th><th class="c">Geteld</th><th class="c">Kapot</th><th>Opmerking</th></tr></thead>
      <tbody>${p.regels.map(row).join('')}</tbody>
      <tfoot><tr><td>Totaal</td><td></td><td class="r">${fNum(sum(p.regels, r => r.besteld))}</td><td class="r"><b>${fNum(sum(p.regels, expOf))}</b></td><td class="bx"></td><td class="bx"></td><td></td></tr></tfoot></table></div>`).join('')}
    <p class="inl-sig"><span>Geteld door</span><span>Datum en tijd</span></p></section>`;
}

// ---------------------------------------------------------------- 4 packing slip and invoice, drafts in Outlook
// The week's slips in one place: make them, what each comes to, print the packing slips (to go with the goods) and the
// invoices, a passport sticker per invoice, put them in Outlook. A click on a customer folds his invoice open; his own page (approve him alone, the pdf, the mail, reopen) is
// one click further.
function slipsStep(d, s, st) {
  if (!s) return '<p class="empty">De pakbonnen laden…</p>';
  const list = s.slips.filter(x => x.regels.length);
  if (!list.length) return '<p class="empty">Nog geen pakbonnen: er is nog niets verdeeld.</p>';
  const ready = list.filter(x => x.status === 'klaar'), done = list.filter(x => x.status === 'akkoord'), wait = list.filter(x => x.status === 'wacht');
  const why = !d.koers ? 'Zet eerst de koers vast (stap 1).' : !st.binnen ? 'Vink eerst alle zendingen af als binnen (stap 2).' : wait[0]?.reden || '';
  const outlook = s.outlook && s.outlook.doel;
  const all = done.length === list.length;
  const toOutlook = done.filter(x => x.concept && x.concept.status === 'concept');
  const how = outlook ? `De facturen staan als concept in Outlook${s.outlook.account ? ` (${h(s.outlook.account)})` : ''}; jij verstuurt ze.`
    : 'Outlook is nog niet gekoppeld: "Open in Outlook" zet elke factuur klaar als nieuwe mail met de pdf. Koppel Outlook bij <a href="#/koppelingen">Koppelingen</a>, dan staan ze allemaal tegelijk bij Concepten.';
  // what the invoice itself still lacks
  const co = s.bedrijf || {};
  const fix = [co.pp_b_voorbeeld ? `Op het plantenpaspoort staat nog een voorbeeldnummer bij B (${h(co.pp_b)}).` : '', !co.iban ? 'Er staat nog geen IBAN op de factuur.' : ''].filter(Boolean);
  const amount = x => (d.koers && x.totaal != null ? money(x.totaal) : '–');
  return `<div class="mk">
      ${all ? `<span class="chip ok">${icon('check')}${done.length === 1 ? 'De pakbon en factuur is gemaakt' : `Alle ${done.length} pakbonnen en facturen zijn gemaakt`}</span>`
        : `<button type="button" class="btn btn-leaf" data-act="maak"${ready.length ? '' : ' disabled'}>${icon('file')}${ready.length ? `Maak ${ready.length} ${ready.length === 1 ? 'pakbon en factuur' : 'pakbonnen en facturen'}` : 'Pakbonnen maken'}</button>`}
      ${ready.length || done.length ? (outlook ? '' : `<p class="small muted">Outlook is niet gekoppeld: gebruik "Open in Outlook" per factuur. <a href="#/koppelingen">Koppelen</a></p>`) : `<p class="small muted">${h(why)}</p>`}
    </div>
    ${fix.length ? `<div class="warnbox wait">${icon('info')}<span>${fix.join(' ')} <a href="#/koppelingen?deel=pakbon">Invullen bij Koppelingen</a></span></div>` : ''}
    <ul class="mslips">${list.map(x => {
      const ok = x.status === 'akkoord', c = x.concept, open = slipOpen.has(x.klant_id), paper = slipPapers.get(x.klant_id);
      return `<li class="${open ? 'is-open' : ''}"><button type="button" class="mslips-k" data-act="slip-open" data-k="${x.klant_id}" aria-expanded="${open}" title="${open ? 'Factuur dichtklappen' : 'Factuur openklappen'}"><span class="mslips-c" aria-hidden="true">${icon('back')}</span><b>${h(x.klant)}</b></button><span class="mslips-a num">${amount(x)}</span>
        <span class="mslips-s">${ok ? `<span class="chip ok">${icon('check')}${h(x.pakbon.nummer)}</span>${c && c.status === 'verstuurd' ? `<span class="chip ok">${icon('mail')}verstuurd</span>` : c && c.status === 'in_outlook' ? `<span class="chip brass">${icon('mail')}in Outlook</span>` : `<a class="chip dash" href="/api/week/pakbonnen/${x.pakbon.id}/eml">${icon('out')}Open in Outlook</a>`}`
          : x.status === 'klaar' ? '<span class="chip info">klaar</span>' : `<span class="chip wait" title="${h(x.reden || '')}">${icon('clock')}wacht</span>`}</span>
        ${open ? `<div class="mslips-x">${paper ? `${slipPaper(paper)}<p class="mslips-f"><a class="btn btn-sm btn-line" href="#/pakbon/${x.klant_id}?maandag=${d.maandag}">${icon('file')}Pakbon openen</a></p>` : '<p class="empty">De factuur laden…</p>'}</div>` : ''}</li>`;
    }).join('')}</ul>
    <div class="mslips-t"><span class="small">Samen <b>${fNum(sum(list, x => x.dozen))}</b> dozen · <b>${d.koers ? money(sum(list, x => x.totaal)) : '–'}</b> excl. btw</span>
      <span class="acts-row">${done.length ? `<a class="btn btn-sm btn-line" href="/api/week/weken/${d.maandag}/pakbonnen.pdf?soort=pakbon" target="_blank" rel="noopener" title="Alle pakbonnen, elk met één plantenpaspoort voor de hele levering, om met de goederen mee te geven">${icon('file')}Pakbonnen printen</a><a class="btn btn-sm btn-line" href="/api/week/weken/${d.maandag}/pakbonnen.pdf?soort=factuur" target="_blank" rel="noopener">${icon('file')}Facturen printen</a><a class="btn btn-sm btn-line" href="/api/week/weken/${d.maandag}/paspoorten.pdf" target="_blank" rel="noopener" title="Eén sticker per factuur (100 × 50 mm) met het plantenpaspoort van alles op die factuur, voor alle pakbonnen die akkoord zijn. Nu als pdf voor de printer; later rechtstreeks naar de stickerprinter.">${icon('tag')}Stickers plantenpaspoort</a>` : ''}${outlook && toOutlook.length ? `<button type="button" class="btn btn-sm btn-line" data-act="outlook-all">${icon('mail')}${toOutlook.length} in Outlook zetten</button>` : ''}</span></div>`;
}

// ---------------------------------------------------------------- 5 Exact: every entry as Exact holds it
const XST = { ok: ['ok', 'Klopt'], verschil: ['bad', 'Verschil'], mist: ['bad', 'Mist in Exact'], open: ['wait', 'Nog niet in Exact'] };
// Entering by hand in Exact: every value is a button that puts it on the clipboard exactly as Exact wants it typed
// (no currency sign, a decimal comma, no thousands dots, dates as 29-11-2026); Enter then takes the next value. What
// was copied stays marked (in this browser), so Jan sees how far he got.
const exNum = v => String(Math.round(Number(v) || 0));
const exDec = (v, max = 4) => Number(v || 0).toLocaleString('nl-NL', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: max });
const COPIED_KEY = 'campo-exact-gekopieerd';
const copyAs = async (text, msg) => {
  try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
  toast(msg);
};
// which entries are open, so a refresh after an action keeps them open
const openEntries = new Set();
document.addEventListener('toggle', e => { const d = e.target; if (d && d.matches && d.matches('details[data-k]')) { if (d.open) openEntries.add(d.dataset.k); else openEntries.delete(d.dataset.k); } }, true);
const copied = (() => { try { return new Set(JSON.parse(localStorage.getItem(COPIED_KEY) || '[]')); } catch { return new Set(); } })();
const keepCopied = () => { try { localStorage.setItem(COPIED_KEY, JSON.stringify([...copied].slice(-3000))); } catch { /* private mode: only for this visit */ } };
const cc = (key, value, show, cls = '') => `<button type="button" class="xc${cls ? ` ${cls}` : ''}${copied.has(key) ? ' is-copied' : ''}" data-act="x-cell" data-k="${h(key)}" data-v="${h(value)}" title="Kopieer ${h(value)}">${show}</button>`;
// one line as Exact's columns, tab-separated (also for Excel)
const lineCells = (l, cur) => [l.artikel || '', exNum(l.stuks), exNum(l.korting || 0), exDec(l.prijs), dmy(l.ontvangst), l.btw_code || '', exDec(l.bedrag, 2), l.kostendrager];
function entry(y, kind, src) {
  const [t, w] = XST[y.status] || ['info', y.status];
  const cur = y.valuta, code = kind === 'verkoop' ? y.debiteur : y.crediteur, who = kind === 'verkoop' ? y.klant : y.leverancier;
  const wrong = y.status === 'verschil' || y.status === 'mist';
  const K = `${kind}-${y.id}-${y.maandag || ''}`, ref = kind === 'verkoop' ? y.nummer : `Batch ${y.nummer}`, datum = y.exact?.datum || y.datum;
  return `<li class="xw-i t-${t}"><details${wrong || openEntries.has(K) ? ' open' : ''} data-k="${h(K)}">
    <summary><span class="xw-n"><b>${h(ref)}</b><small>${h(who)}${code ? ` · ${kind === 'verkoop' ? 'debiteur' : 'crediteur'} ${h(code)}` : ''}</small></span>
      <span class="xw-b num">${money(kind === 'verkoop' ? y.totaal : y.bedrag, cur)}</span><span class="chip ${t}">${w}</span><span class="xw-c" aria-hidden="true">${icon('back')}</span></summary>
    <div class="xb">
      <dl class="xb-h"><div><dt>${kind === 'verkoop' ? 'Verkoopboeking' : 'Inkoopboeking'}</dt><dd>${y.exact?.nummer ? h(y.exact.nummer) : '<span class="faint">nog geen nummer</span>'}</dd></div>
        <div><dt>Dagboek</dt><dd>${y.dagboek ? cc(`${K}-dagboek`, y.dagboek, h(y.dagboek)) : '–'}</dd></div>
        <div><dt>Datum</dt><dd>${datum ? cc(`${K}-datum`, dmy(datum), dmy(datum)) : '–'}</dd></div>
        <div><dt>${kind === 'verkoop' ? 'Debiteur' : 'Crediteur'}</dt><dd>${code ? cc(`${K}-code`, code, h(code)) : '<span class="t-bad">geen nummer</span>'} <small class="xb-w">${h(who)}</small></dd></div>
        <div><dt>Uw referentie</dt><dd>${cc(`${K}-ref`, ref, h(ref))}</dd></div>
        <div><dt>Valuta</dt><dd>${cc(`${K}-valuta`, cur, cur)}${y.koers ? `<small class="xb-k" title="De valuta verwerk je op maandag, met de koers van die maandag">koers maandag ${dmy(y.koersdag)}: 1 € = $ ${cc(`${K}-koers`, exDec(y.koers, 5), fKoers(y.koers))}</small>` : ''}</dd></div></dl>
      <div class="tbwrap"><table class="tb xbt"><thead><tr><th>Artikelnummer</th><th class="r">Aantal</th><th class="r">Korting</th><th class="r">Netto prijs</th><th>Ontvangstdatum</th><th>Btw-code</th><th class="r">Totaalbedrag</th><th>Kostendrager</th><th><span class="sr">Hele regel</span></th></tr></thead><tbody>
        ${y.regels.map((l, i) => { const c = lineCells(l, cur), k = col => `${K}-${i}-${col}`; return `<tr><td>${cc(k('a'), c[0], `<b>${h(l.artikel || '–')}</b>`)}<small>${h(l.omschrijving)}</small></td><td class="r num">${cc(k('n'), c[1], fNum(l.stuks))}</td><td class="r num">${cc(k('k'), c[2], `${fNum(l.korting || 0)}%`)}</td><td class="r num">${cc(k('p'), c[3], unit(l.prijs, cur))}</td>
          <td class="num">${cc(k('d'), c[4], dmy(l.ontvangst))}</td><td>${l.btw_code ? cc(k('b'), c[5], h(l.btw_code)) : '<span class="faint">–</span>'}</td><td class="r num">${cc(k('t'), c[6], money(l.bedrag, cur))}</td><td>${cc(k('c'), c[7], `<span class="kd">${h(l.kostendrager)}</span>`)}</td>
          <td><button type="button" class="btn btn-sm btn-ghost xr" data-act="x-row" data-kind="${kind}" data-id="${y.id}" data-i="${i}" title="Kopieer de hele regel (alle kolommen, gescheiden door tabs)">${icon('copy')}<span class="sr">Hele regel</span></button></td></tr>`; }).join('')}
      </tbody><tfoot>
        <tr><td colspan="6">Totaal${kind === 'verkoop' ? ' excl. btw' : ''}</td><td class="r num">${cc(`${K}-tot`, exDec(y.bedrag, 2), money(y.bedrag, cur))}</td><td colspan="2"></td></tr>
        ${kind === 'verkoop' ? `<tr><td colspan="6">Btw ${y.btw_pct ? `${y.btw_pct}%` : y.btw_soort === 'verlegd' ? 'verlegd (0%)' : '0%, uitvoer'}</td><td class="r num">${cc(`${K}-btw`, exDec(y.btw, 2), money(y.btw))}</td><td colspan="2"></td></tr>
        <tr class="xbt-t"><td colspan="6">Totaal</td><td class="r num">${cc(`${K}-incl`, exDec(y.totaal, 2), money(y.totaal))}</td><td colspan="2"></td></tr>` : ''}
      </tfoot></table></div>
      ${back(y, kind)}${entryActs(y, kind, src)}
    </div></details></li>`;
}
function back(y, kind) {
  if (y.status === 'open') return `<p class="small muted xb-n">${icon('clock')}Nog niet in Exact. Zo zet de desk hem erin, na jouw klik.</p>`;
  if (y.status === 'mist') return `<p class="small xb-n t-bad">${icon('warn')}De desk zegt "in Exact", maar Exact heeft hem niet. Zoek hem op in Exact, of zet hem terug en daarna opnieuw erin.</p>`;
  const kd = (y.exact?.regels || []).filter(r => r.kostendrager).map(r => `${h(r.kostendrager)} ${money(r.bedrag, y.valuta)}`).join(' · ');
  return `<div class="xb-back"><p class="small"><b>Teruggelezen uit Exact:</b> boekstuk ${h(y.exact?.nummer || '–')}, ${money(y.exact?.bedrag, y.valuta)}${kd ? `; per kostendrager ${kd}` : ''}.</p>
    ${y.verschillen.length ? `<ul class="xd">${y.verschillen.map(v => `<li>${h(v)}</li>`).join('')}</ul>` : `<p class="okline small">${icon('check')}Klopt met de desk: bedrag, ${kind === 'verkoop' ? 'debiteur, btw, ' : 'crediteur, '}kostendragers en datum.</p>`}</div>`;
}
// by hand, one entry at a time: copy its lines for Exact, say it is in, or take that back (when Exact does not have it,
// or there is no Exact to read back from)
function entryActs(y, kind, src) {
  const k = `data-kind="${kind}" data-id="${y.id}"`, a = [];
  a.push(`<button type="button" class="btn btn-sm btn-ghost" data-act="x-copy" ${k} title="Alle regels met de kolomnamen erboven, gescheiden door tabs (voor Excel)">${icon('copy')}Kopieer alle regels</button>`);
  if (y.status === 'open') a.push(`<button type="button" class="lnk small" data-act="x-hand" ${k}>Met de hand in Exact gezet</button>`);
  else if (y.status === 'mist' || !src) a.push(`<button type="button" class="lnk small" data-act="x-terug" ${k}>Terugzetten: nog niet in Exact</button>`);
  return a.length ? `<p class="xb-a">${a.join('')}</p>` : '';
}
function exactStep(d, s, x) {
  const { done, buys: shipped } = forExact(d, s);
  if (!done.length && !shipped.length) return '<p class="empty">Nog niets voor Exact. De inkooporders komen met het verzendbewijs, de facturen bij stap 4.</p>';
  const open = done.filter(y => y.pakbon.exact !== 'in_exact');
  const buys = x ? x.inkoop.filter(y => y.status === 'open') : [];
  const ex = s?.exact || { kan: false };
  const where = ex.bron === 'demo' ? 'het demo-Exact' : 'Exact';
  const btns = [open.length ? `<button type="button" class="btn btn-leaf" data-act="exact-zet"${ex.kan ? '' : ' disabled'}>${icon('check')}Zet ${open.length} ${open.length === 1 ? 'factuur' : 'facturen'} in ${where}</button>` : '',
    buys.length ? `<button type="button" class="btn ${open.length ? 'btn-line' : 'btn-leaf'}" data-act="exact-zet-inkoop"${ex.kan ? '' : ' disabled'}>${icon('check')}Zet ${buys.length} ${buys.length === 1 ? 'inkooporder' : 'inkooporders'} in ${where}</button>` : ''].filter(Boolean);
  const later = done.length ? '' : ' De facturen komen erbij zodra de pakbonnen gemaakt zijn (stap 4).';
  const top = btns.length ? `<div class="mk"><div class="acts-row">${done.length && !open.length ? `<span class="chip ok">${icon('check')}De facturen van week ${d.week} staan in Exact</span>` : ''}${btns.join('')}</div>
      ${ex.kan ? '' : `<p class="small muted">${h(ex.waarom || '')}</p>`}</div>`
    : `<p class="xw-all"><span class="chip ok">${icon('check')}${done.length ? `Alles van week ${d.week} staat in Exact` : `De inkooporders van week ${d.week} staan in Exact`}</span> <a class="lnk small" href="#/controle?deel=exact">Het hele jaar bij Controle</a>${later ? `<span class="small muted">${later}</span>` : ''}</p>`;
  if (!x) return `${btns.length ? top : ''}<p class="empty">Het overzicht uit Exact laden…</p>`;
  const src = x.bron === 'demo' ? `${icon('info')}Exact is nog niet gekoppeld. Dit is het demo-Exact: het doet na hoe Exact eruit zou zien. Koppel Exact bij <a href="#/koppelingen">Koppelingen</a>.`
    : x.bron === 'api' ? `${icon('check')}Teruggelezen uit Exact Online${x.gelezen?.op ? `, ${h(dayTime(x.gelezen.op))}` : ''}. Opnieuw lezen kan bij <a href="#/controle?deel=exact">Controle</a>.`
      : x.bron === 'import' ? `${icon('info')}Vergeleken met de export uit Exact die bij <a href="#/controle?deel=exact">Controle</a> is ingelezen.` : `${icon('info')}Nog geen Exact om mee te vergelijken.`;
  const sm = x.samen || {};
  const facts = [['ok', 'klopt', 'kloppen'], ['verschil', 'verschil', 'verschillen'], ['mist', 'mist in Exact', 'missen in Exact'], ['open', 'nog niet in Exact', 'nog niet in Exact']].filter(([k]) => sm[k]).map(([k, one, more]) => `<span class="chip ${XST[k][0]}">${fNum(sm[k])} ${sm[k] === 1 ? one : more}</span>`).join('');
  const sec = (title, list, kind) => (list.length ? `<h3 class="h3s">${title}</h3><ul class="xw">${list.map(y => entry(y, kind, x.bron)).join('')}</ul>` : '');
  return `${top}
    <div class="xw-top"><p class="small muted xw-src">${src}</p>${facts ? `<p class="xw-sum">${facts}</p>` : ''}</div>
    <p class="small xw-how">${icon('copy')}Klik op een waarde en plak hem in Exact; daarna kopieert Enter de volgende. Wat je kopieerde, wordt groen.</p>
    ${sec(`Facturen van week ${d.week}`, x.facturen, 'verkoop')}
    ${sec(`Inkooporders van week ${d.week}`, x.inkoop, 'inkoop')}
    ${done.length || shipped.length ? `<p class="acts-row"><a class="btn btn-line" href="/api/week/weken/${d.maandag}/exact.xlsx">${icon('db')}Excel voor Exact</a>
      ${open.length && !ex.kan ? `<button type="button" class="btn btn-ghost" data-act="exact-all">${icon('check')}Facturen met de hand in Exact gezet</button>` : ''}</p>
` : ''}`;
}

function summary(key, d, s) {
  const ps = d.partijen.filter(p => p.regels.length), inn = ps.filter(p => p.binnen_op).length;
  const done = (s?.slips || []).filter(x => x.status === 'akkoord'), list = (s?.slips || []).filter(x => x.regels.length);
  const ls = lines(d), free = sum(ls.filter(r => r.rest > 0), r => r.rest);
  return {
    koers: d.koers ? `1 € = $ ${fKoers(d.koers)}` : 'nog invullen',
    binnen: ps.length ? `${inn} van ${ps.length} binnen` : 'geen zendingen',
    verdelen: [`${batches(d).length} ${batches(d).length === 1 ? 'batch' : 'batches'}`, d.eruit.length ? `${d.eruit.length} eruit` : '', ls.some(r => r.rest < 0) ? 'te veel verdeeld' : free ? `${fNum(free)} vrij in de loods` : 'netto nul'].filter(Boolean).join(' · '),
    pakbon: list.length ? `${done.length} van ${list.length} gemaakt` : '–',
    exact: (x => (x.all ? `${x.inn} van ${x.all} in Exact` : '–'))(forExact(d, s)),
  }[key];
}

export async function render(params, query) {
  const m = query.get('maandag');
  const d = await api(`/week/maandag${m ? `?maandag=${m}` : ''}`);
  const s = await api(`/week/pakbonnen?maandag=${d.maandag}`).catch(() => null);
  if (draftWeek !== d.maandag) { draft.clear(); shipOpen.clear(); draftWeek = d.maandag; }
  last = d; slipsOf = s;
  const st = state(d, s);
  const up = STEPS.find(([k]) => !st[k])?.[0] || null;
  const want = query.get('deel');
  const openKey = k => !closed.has(k) && (k === up || opened.has(k) || (want && (ALIAS[want] || want) === k));
  // the overview from Exact only when that step is open: it reads the whole year
  exactOf = openKey('exact') && forExact(d, s).all ? await api(`/week/maandag/exact?maandag=${d.maandag}`).catch(() => null) : null;
  // the invoices Jan folded open in step 4
  const fold = openKey('pakbon') && s ? [...slipOpen].filter(k => s.slips.some(x => x.klant_id === k && x.regels.length)) : [];
  slipPapers = new Map(await Promise.all(fold.map(k => api(`/week/pakbonnen/klant/${k}?maandag=${d.maandag}`).then(x => [k, x]).catch(() => [k, null]))));
  const notIn = d.partijen.filter(p => p.regels.length && !p.binnen_op);
  const wrapIn = (k, html) => (shutOf(d, k) ? `<fieldset class="st-body" disabled>${html}</fieldset>` : html);
  const body = {
    koers: () => `${bar('koers', d)}${wrapIn('koers', rate(d))}`,
    binnen: () => `${bar('binnen', d, `<button type="button" class="btn btn-sm btn-line" data-act="levering">${icon('plus')}Levering</button><button type="button" class="btn btn-sm btn-line" data-act="print" data-what="binnen">${icon('file')}Lijst printen</button>${notIn.length > 1 ? `<button type="button" class="btn btn-sm btn-line" data-act="alles-binnen">${icon('check')}Alle ${notIn.length} binnen</button>` : ''}`)}${wrapIn('binnen', arrivals(d))}`,
    verdelen: () => board(d),
    pakbon: () => `${bar('pakbon', d)}<div class="${shutOf(d, 'pakbon') ? 'st-shut' : ''}">${slipsStep(d, s, st)}</div>`,
    exact: () => `${bar('exact', d)}<div class="${shutOf(d, 'exact') ? 'st-shut' : ''}">${exactStep(d, s, exactOf)}</div>`,
  };
  const early = d.vandaag < d.maandag;
  return `<div class="page wk monday">
    <div class="mon-top"><div><h1>Maandag</h1><p class="small muted">${early ? `Week ${d.week}: de dozen komen ${h(dLong(d.maandag))}. Je kunt alvast kijken.` : `Week ${d.week}, ${h(dLong(d.maandag))}.`}</p></div>
      <div class="acts">${st.binnen || st.verdelen || st.pakbon || d.nagekeken || (d.akkoord || []).length ? `<button type="button" class="btn btn-line" data-act="opnieuw">${icon('undo')}Opnieuw doen</button>` : ''}${weekNav('maandag', d.maandag)}</div></div>
    <ol class="stepper" aria-label="Stappen">${STEPS.map(([k, l], i) => `<li class="${st[k] ? 'is-done' : k === up ? 'is-up' : ''}"><a href="#mon-${k}" data-act="step" data-k="${k}"><span class="n">${st[k] ? icon('check') : i + 1}</span>${l}</a></li>`).join('')}</ol>
    <div class="mon2">${STEPS.map(([k, l], i) => {
      const isOpen = openKey(k);
      return `<section class="panel mstep${isOpen ? ' is-open' : ''}${st[k] ? ' is-done' : ''}" id="mon-${k}">
        <header><button type="button" class="mstep-h" data-act="step" data-k="${k}" aria-expanded="${isOpen}"><span class="n">${st[k] ? icon('check') : i + 1}</span><b>${l}</b><span class="mstep-s">${h(summary(k, d, s))}</span></button></header>
        ${isOpen ? `<div class="body">${body[k]()}</div>` : ''}
      </section>`;
    }).join('')}</div>
    ${hallList(d)}${inList(d)}
  </div>`;
}

const entryOf = el => ((el.dataset.kind === 'verkoop' ? exactOf?.facturen : exactOf?.inkoop) || []).find(y => y.id === Number(el.dataset.id));

// ---------------------------------------------------------------- moving boxes: dragging, the move dialog, − and +
const move = body => api('/week/verdeling/verplaats', { method: 'POST', body });
const nameOf = k => (last.alleKlanten || []).find(x => x.id === k)?.naam || last.klanten.find(x => x.klant_id === k)?.klant || 'de klant';
// what a change did to approved slips, for the message: with the lock open they opened again (and came out of the
// demo-Exact)
function reopenedText(ks) {
  const vp = last.vastPakbon || {}, xs = [...new Set(ks.filter(k => k && vp[k] && !vp[k].hard))];
  if (!xs.length) return '';
  const one_ = xs.length === 1, demo = xs.some(k => vp[k].demoExact);
  return ` De pakbon van ${xs.map(nameOf).join(' en ')} staat weer open: maak ${one_ ? 'hem' : 'ze'} opnieuw bij stap 4${demo ? ` (${one_ ? 'hij is' : 'ze zijn'} ook uit het demo-Exact gehaald)` : ''}.`;
}
// "Ongedaan maken" in a message takes that step back, as the arrow ← does
const undoOf = out => (out?.stap ? { label: 'Ongedaan maken', run: () => stepGo('terug', { stap: out.stap }) } : null);
async function moved(out, { van, naar, what, heropen = false }) {
  const n = out.verplaatst;
  toast(`${fNum(n)} ${n === 1 ? 'doos' : 'dozen'} ${what} naar ${naar ? nameOf(naar) : 'de loods'}.${heropen ? reopenedText([van, naar]) : ''}`, undoOf(out));
  opened.add('verdelen');
  await ctxRef.refresh();
}
// The arrows: the last step back, or again. With the lock closed a step that would change an approved slip says so
// (and the lock nods); with it open that slip opens again, as with any change.
async function stepGo(dir, { stap = null, focus = false, deel = 'verdelen' } = {}) {
  const d = last;
  let nudge = false;
  try {
    const r = await api(`/week/weken/${d.maandag}/delen/${deel}/${dir}`, { method: 'POST', body: stap ? { stap } : {} });
    const again = r.heropend?.length ? ` De pakbon van ${r.heropend.map(x => x.klant).join(' en ')} staat weer open: maak ${r.heropend.length === 1 ? 'hem' : 'ze'} opnieuw bij stap 4.` : '';
    toast(`${dir === 'terug' ? 'Teruggezet' : 'Opnieuw gedaan'}: ${r.wat}.${again}`);
  } catch (x) {
    toast(x.message);
    nudge = !!x.data?.slot;
  }
  opened.add(deel); closed.delete(deel);
  await ctxRef.refresh();
  if (nudge) { const s = document.querySelector(`#mon-${deel} .vd-slot`); s?.classList.add('is-nudge'); setTimeout(() => s?.classList.remove('is-nudge'), 1700); }
  if (focus) document.querySelector(`#mon-${deel} [data-act="st-${dir}"]:not(:disabled)`)?.focus({ preventScroll: true });
}
// customers whose slip changes: in the lists only when the lock allows it, and then marked
const reopenNote = d => (isOpen(d) && softOf(d).size
  ? '<p class="small faint" style="margin-top:8px">Kies je een klant waarvan de pakbon akkoord is, dan gaat die pakbon weer open. Maak hem daarna opnieuw bij stap 4; het factuurnummer blijft.</p>' : '');
const optName = (d, x) => `${h(x.naam)}${x.plaats ? ` · ${h(x.plaats)}` : ''}${d.vastPakbon?.[x.id] ? ' · pakbon akkoord' : ''}`;
const demoNote = (n, demo) => (demo ? `<p class="small muted">${n === 1 ? 'De factuur staat' : 'Ze staan'} ook in het demo-Exact; de desk haalt ${n === 1 ? 'hem' : 'ze'} daar weer uit. Zet ${n === 1 ? 'hem' : 'ze'} na stap 4 opnieuw in Exact (stap 5).</p>` : '');
function moveDialog({ r, van, n, what }) {
  const d = last, locked = frozen(d);
  const thisWeek = new Set([...d.klanten.map(k => k.klant_id), ...Object.keys(d.gevraagd || {}).map(Number)]);
  const opt = k => `<option value="${k.id}">${optName(d, k)}</option>`;
  const all = (d.alleKlanten || []).filter(k => k.id !== van && !locked.has(k.id));
  const week = all.filter(k => thisWeek.has(k.id)), rest = all.filter(k => !thisWeek.has(k.id));
  dialog({
    title: `${what} verplaatsen`, ok: 'Verplaatsen',
    body: `<p class="small muted" style="margin-bottom:10px">${van ? `${h(nameOf(van))} heeft ${fNum(n)} ${n === 1 ? 'doos' : 'dozen'} van deze regel.` : `${fNum(n)} ${n === 1 ? 'doos staat' : 'dozen staan'} vrij in de loods.`}</p>
      <label class="f">Naar<select name="naar">${van ? '<option value="loods">De loods (vrij houden)</option>' : ''}${week.length ? `<optgroup label="Klanten van deze week">${week.map(opt).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="Andere klanten">${rest.map(opt).join('')}</optgroup>` : ''}</select></label>
      <label class="f">Hoeveel dozen<input type="number" name="dozen" inputmode="numeric" min="1" max="${n}" value="${n}" required></label>${reopenNote(d)}`,
    onOk: async v => {
      const naar = v.naar === 'loods' ? null : Number(v.naar), dz = Math.round(Number(v.dozen));
      if (!(dz >= 1 && dz <= n)) throw new Error(`Kies 1 tot ${n} dozen.`);
      const heropen = heropenFor(d, [van, naar]);
      const out = await move({ regel_id: r, van, naar, dozen: dz, heropen });
      await moved(out, { van, naar, what, heropen });
    },
  });
}

// A customer's order in one go: all his lines (or the ones Jan leaves ticked) to another customer or the loods. When he
// does not want them any more they also come off his order, so he does not show as short. Undo puts all of it back.
function orderDialog(k) {
  const d = last, locked = frozen(d), name = nameOf(k);
  const mine = lines(d).flatMap(r => r.verdeling.filter(v => v.klant_id === k && v.dozen > 0).map(v => ({ r, n: v.dozen })));
  if (!mine.length) { toast(`${name} krijgt deze week niets van wat er binnen is.`); return; }
  const total = sum(mine, x => x.n), multi = supplierTags(d).size > 0;
  const thisWeek = new Set([...d.klanten.map(x => x.klant_id), ...Object.keys(d.gevraagd || {}).map(Number)]);
  const opt = x => `<option value="${x.id}">${optName(d, x)}</option>`;
  const all = (d.alleKlanten || []).filter(x => x.id !== k && !locked.has(x.id));
  const week = all.filter(x => thisWeek.has(x.id)), rest = all.filter(x => !thisWeek.has(x.id));
  dialog({
    title: `Bestelling van ${name}`, ok: 'Verplaatsen',
    body: `<p class="small muted" style="margin-bottom:10px">Hij krijgt ${fNum(total)} ${total === 1 ? 'doos' : 'dozen'}. Wil hij ze niet meer, of moeten ze naar een ander? Kies waarheen, en vink uit wat hij wel houdt.</p>
      <label class="f">Naar<select name="naar"><option value="loods">De loods (vrij houden)</option>${week.length ? `<optgroup label="Klanten van deze week">${week.map(opt).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="Andere klanten">${rest.map(opt).join('')}</optgroup>` : ''}</select></label>
      <fieldset class="od"><legend>Wat gaat er weg</legend>${mine.map(({ r, n }) => `<label class="od-i"><input type="checkbox" name="r" value="${r.id}" checked><span><b>${fNum(n)}</b> ${h(r.product)} ${h(r.maat)}${multi ? ` <small>${h(short(r.leverancier))} · ${h(r.nummer)}</small>` : ''}</span></label>`).join('')}</fieldset>
      <label class="od-i od-af"><input type="checkbox" name="af" value="1" checked><span>Hij wil ze niet meer: ook van zijn bestelling af <small>Anders staat hij als tekort.</small></span></label>${reopenNote(d)}`,
    onOk: async (v, dlg) => {
      const ids = [...dlg.querySelectorAll('input[name="r"]:checked')].map(x => Number(x.value));
      if (!ids.length) throw new Error('Vink aan wat er weg moet.');
      const naar = v.naar === 'loods' ? null : Number(v.naar), af = !!dlg.querySelector('input[name="af"]:checked');
      const heropen = heropenFor(d, [k, naar]);
      const out = await api('/week/verdeling/verplaats-veel', { method: 'POST', body: { van: k, naar, regels: ids.map(id => ({ regel_id: id })), afbestellen: af, heropen } });
      await movedMany(out, { van: k, naar, af, heropen });
    },
  });
}
async function movedMany(out, { van, naar, af, heropen = false }) {
  const n = out.verplaatst;
  toast(`${fNum(n)} ${n === 1 ? 'doos' : 'dozen'} van ${nameOf(van)} naar ${naar ? nameOf(naar) : 'de loods'}${af && out.bestelling.length ? ', en van zijn bestelling af' : ''}.${heropen ? reopenedText([van, naar]) : ''}`, undoOf(out));
  opened.add('verdelen');
  await ctxRef.refresh();
}

// Dragging works with a mouse anywhere on a line, and on a phone or tablet with the grip (so the page still scrolls).
// While dragging, a strip at the bottom of the screen takes the boxes back to the loods, wherever Jan is on the page.
let dnd = null, bound = false;
function bindDnd() {
  if (bound) return;
  bound = true;
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !document.querySelector('.monday')) return;
    const chip = e.target.closest('[data-chip]');
    if (!chip || chip.classList.contains('is-locked')) return;
    const ctl = e.target.closest('input,button,a,select');
    if (ctl && !ctl.classList.contains('cl-b')) return;     // the block itself drags; its − + and arrow do not
    if (e.pointerType !== 'mouse' && !e.target.closest('.grip')) return;
    if (e.pointerType === 'mouse') e.preventDefault();
    dnd = { chip, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, on: false, mouse: e.pointerType === 'mouse' };
  });
  document.addEventListener('pointermove', e => {
    if (!dnd || e.pointerId !== dnd.id) return;
    dnd.x = e.clientX; dnd.y = e.clientY;
    if (!dnd.on) { if (Math.hypot(dnd.x - dnd.x0, dnd.y - dnd.y0) < 6) return; startDrag(); }
    e.preventDefault();
    placeGhost(); findTarget();
  }, { passive: false });
  document.addEventListener('pointerup', e => { if (dnd && e.pointerId === dnd.id) endDrag(true); });
  document.addEventListener('pointercancel', e => { if (dnd && e.pointerId === dnd.id) endDrag(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && dnd?.on) endDrag(false); });
  // Ctrl+Z (⌘Z) takes a step back in Verdelen, Ctrl+Shift+Z or Ctrl+Y does it again; not while typing in a field
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    if (!document.querySelector('.monday #mon-verdelen.is-open') || document.querySelector('dialog[open], .qpop') || dnd?.on) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const dir = key === 'y' || e.shiftKey ? 'vooruit' : 'terug';
    const b = document.querySelector(`#mon-verdelen [data-act="${dir}"]`);
    if (!b || b.disabled) return;
    e.preventDefault();
    stepGo(dir);
  });
  // a touch drag must not scroll the page
  document.addEventListener('touchmove', e => { if (dnd?.on) e.preventDefault(); }, { passive: false });
  // a click elsewhere closes a customer's menu
  document.addEventListener('click', e => {
    if (!document.querySelector('.monday')) return;
    document.querySelectorAll('.vr-m[open]').forEach(m => { if (!m.contains(e.target)) m.open = false; });
  });
}
const justDragged = () => performance.now() - dragEnd < 400;
function startDrag() {
  dnd.on = true;
  const r = dnd.chip.getBoundingClientRect();
  dnd.dx = dnd.x0 - r.left; dnd.dy = dnd.y0 - r.top;
  const g = dnd.chip.cloneNode(true);
  g.classList.add('dnd-ghost');
  g.removeAttribute('data-chip');
  document.body.append(g); dnd.ghost = g;
  // a wide line from the loods travels as a small block, under the pointer
  dnd.dx = Math.max(8, Math.min(dnd.dx, g.offsetWidth - 12)); dnd.dy = Math.max(6, Math.min(dnd.dy, g.offsetHeight - 6));
  dnd.chip.classList.add('is-dragging'); document.body.classList.add('dnd-on');
  if (dnd.chip.dataset.k) {
    const bar = document.createElement('div');
    bar.className = 'dnd-loods'; bar.dataset.drop = 'loods';
    bar.innerHTML = `${icon('stock')}<span>Laat hier los: terug in de loods</span>`;
    document.body.append(bar); dnd.bar = bar;
  }
  placeGhost();
  // near the top or the bottom of the screen the page scrolls along, so a customer far away can be reached
  const edgeTop = () => (document.querySelector('.top')?.getBoundingClientRect().bottom || 0) + 70;
  const edgeLow = () => {
    const tabs = document.querySelector('.tabs-m'), shown = tabs && getComputedStyle(tabs).display !== 'none';
    const floor = Math.min(shown ? tabs.getBoundingClientRect().top : window.innerHeight, dnd.bar ? dnd.bar.getBoundingClientRect().top : window.innerHeight);
    return [floor - 70, floor];
  };
  const tick = () => {
    if (!dnd?.on) return;
    const top = edgeTop(), [low, floor] = edgeLow();
    let v = 0;
    if (dnd.y < top) v = -Math.min(28, Math.ceil((top - dnd.y) / 4));
    else if (dnd.y > low && dnd.y < floor) v = Math.min(28, Math.ceil((dnd.y - low) / 4));
    if (v) { window.scrollBy(0, v); findTarget(); }
    dnd.raf = requestAnimationFrame(tick);
  };
  dnd.raf = requestAnimationFrame(tick);
}
function placeGhost() { if (dnd?.ghost) dnd.ghost.style.transform = `translate(${dnd.x - dnd.dx}px, ${dnd.y - dnd.dy}px) rotate(1.2deg)`; }
function findTarget() {
  const el = document.elementFromPoint(dnd.x, dnd.y)?.closest('[data-drop]') || null;
  const from = dnd.chip.dataset.k;
  const ok = el && !el.classList.contains('is-locked') && !(el.dataset.drop === 'klant' && el.dataset.k === from) && !(el.dataset.drop === 'loods' && !from);
  const t = ok ? el : null;
  if (dnd.over !== t) { dnd.over?.classList.remove('is-over'); dnd.over = t; t?.classList.add('is-over'); }
}
function endDrag(drop) {
  const x = dnd;
  dnd = null;
  cancelAnimationFrame(x.raf);
  x.ghost?.remove(); x.bar?.remove(); x.over?.classList.remove('is-over');
  x.chip.classList.remove('is-dragging'); document.body.classList.remove('dnd-on');
  if (x.on) dragEnd = performance.now();     // the click that ends a drag does not open the line
  if (drop && x.on && x.over) dropOn(x.chip, x.over, { x: x.x, y: x.y, mouse: x.mouse }).catch(e => { toast(e.message); ctxRef.refresh(); });
}
async function dropOn(chip, zone, at) {
  const r = Number(chip.dataset.r), van = Number(chip.dataset.k) || null, n = Number(chip.dataset.n), what = chip.dataset.what;
  if (zone.dataset.drop === 'ander') return moveDialog({ r, van, n, what });
  const naar = zone.dataset.drop === 'klant' ? Number(zone.dataset.k) : null;
  if (van === naar) return;
  // more than one box: how many go (all of them, unless Jan says fewer)
  const dz = n > 1 ? await askCount({ n, what, naar, r, ...at }) : n;
  if (!dz) return;
  // all of it moves at once, to the end of the customer's row; the desk saves it and draws the hand-out again
  const list = naar ? zone.querySelector('.vk-l') : null;
  if (dz === n) { if (list) list.append(chip); else chip.remove(); }
  const heropen = heropenFor(last, [van, naar]);
  const out = await move({ regel_id: r, van, naar, dozen: dz, heropen });
  await moved(out, { van, naar, what, heropen });
}
// A small box where the boxes were let go: how many of them go. All of them, or what the customer misses of this plant;
// Enter moves, Escape or a click elsewhere leaves everything where it was.
function askCount({ n, what, naar, r, x, y, mouse }) {
  return new Promise(resolve => {
    document.querySelector('.qpop')?.remove();
    const line = lines(last).find(l => l.id === r);
    const t = naar && line ? (last.tekort || []).find(m => m.klant_id === naar && m.product_id === line.product_id) : null;
    const miss = t ? t.gevraagd - t.krijgt : 0, def = miss > 0 && miss < n ? miss : n;
    const pop = document.createElement('div');
    pop.className = 'qpop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', `Hoeveel dozen ${what}`);
    pop.innerHTML = `<p><b>${h(what)}</b> naar ${naar ? h(nameOf(naar)) : 'de loods'}</p>
      <div class="qpop-r"><span class="stp"><button type="button" class="stp-b" data-q="-1" aria-label="Eén doos minder">${icon('minus')}</button><input type="number" inputmode="numeric" min="1" max="${n}" value="${def}" aria-label="Hoeveel dozen"><button type="button" class="stp-b" data-q="1" aria-label="Eén doos meer">${icon('plus')}</button></span>
        <span class="small muted">van de ${fNum(n)}${miss > 0 ? `; hij mist er ${fNum(miss)}` : ''}</span></div>
      <div class="qpop-a"><button type="button" class="btn btn-sm btn-leaf" data-q="ok">Verplaats</button>${def < n ? `<button type="button" class="btn btn-sm btn-line" data-q="all">Alle ${fNum(n)}</button>` : ''}<button type="button" class="lnk small" data-q="no">Annuleer</button></div>`;
    document.body.append(pop);
    const w = pop.offsetWidth, ht = pop.offsetHeight;
    pop.style.left = `${Math.max(8, Math.min(x - w / 2, innerWidth - w - 8))}px`;
    pop.style.top = `${y + 16 + ht < innerHeight - 8 ? y + 16 : Math.max(8, y - ht - 16)}px`;
    const inp = pop.querySelector('input');
    const val = () => { const v = Math.round(Number(inp.value)); return v >= 1 && v <= n ? v : null; };
    const done = v => { pop.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key, true); resolve(v); };
    const away = e => { if (!pop.contains(e.target)) done(null); };
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
      else if (e.key === 'Enter') { e.preventDefault(); const v = val(); if (v) done(v); else inp.focus(); }
    };
    pop.addEventListener('click', e => {
      const b = e.target.closest('[data-q]');
      if (!b) return;
      const q = b.dataset.q;
      if (q === 'no') done(null);
      else if (q === 'all') done(n);
      else if (q === 'ok') { const v = val(); if (v) done(v); else { inp.setAttribute('aria-invalid', 'true'); inp.focus(); } }
      else inp.value = Math.max(1, Math.min(n, (val() || def) + Number(q)));
    });
    setTimeout(() => { document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', key, true); }, 0);
    if (mouse) { inp.focus(); inp.select(); } else pop.querySelector('[data-q="ok"]').focus();
  });
}

// ---------------------------------------------------------------- a customer or a plant by hand
// A customer in the list before he gets anything: then Jan drags plants to him, or adds one.
function klantDialog() {
  const d = last;
  const shown = new Set([...lines(d).flatMap(r => r.verdeling.filter(v => v.dozen > 0).map(v => v.klant_id)), ...(d.tekort || []).map(t => t.klant_id), ...(d.extra || []).map(x => x.klant_id)]);
  const out = new Set(d.eruit.map(x => x.klant_id));
  const free = (d.alleKlanten || []).filter(k => !shown.has(k.id) && !out.has(k.id));
  if (!free.length) { toast('Alle klanten staan er al bij.'); return; }
  dialog({
    title: 'Klant toevoegen', ok: 'Toevoegen',
    body: `<p class="small muted" style="margin-bottom:10px">Hij komt in de lijst, nog zonder planten. Sleep er daarna een plant naartoe, of kies Plant toevoegen bij ⋯ achter zijn naam.</p>
      <label class="f">Klant<select name="klant">${free.map(k => `<option value="${k.id}">${h(k.naam)}${k.plaats ? ` · ${h(k.plaats)}` : ''}</option>`).join('')}</select></label>
      ${d.eruit.length ? '<p class="small faint">Staat hij bij Eruit deze week? Zet hem daar terug.</p>' : ''}
      <p class="small faint">Een nieuwe klant maak je eerst aan bij <a href="#/handel?deel=klanten">Bestellen en relaties, Klanten</a>.</p>`,
    onOk: async v => {
      const k = Number(v.klant);
      const out = await api(`/week/weken/${d.maandag}/klanten`, { method: 'POST', body: { klant_id: k } });
      opened.add('verdelen');
      toast(`${nameOf(k)} staat erbij. Sleep er een plant naartoe.`, undoOf(out));
      await ctxRef.refresh();
    },
  });
}
// A plant the papers did not show (the desk read them wrong, or something extra came along): on a shipment as counted,
// free in the loods (the desk then gives it to who asked for it) or straight to a customer. The plant comes from what
// Campo had before: first what this supplier sent before (when, and for how much), then the other plants, then the
// ones no longer in the range (they come back into it). Or Jan makes a new one here: its name, size, botanical name
// for the plant passport, pieces per box and prices. Undo (or the arrow ←) takes it away again.
const usd = v => (v == null ? '' : `$ ${Number(v).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`);
function plantDialog(k = null, { partij = null, deel = 'verdelen' } = {}) {
  const atIn = deel === 'binnen';
  const d = last, ps = partij ? [...d.partijen.filter(p => p.id === partij), ...d.partijen.filter(p => p.id !== partij)] : d.partijen, prods = d.producten || [], locked = frozen(d);
  if (!ps.length) { toast('Er is deze week nog geen zending om een plant aan toe te voegen.'); return; }
  const thisWeek = new Set([...d.klanten.map(x => x.klant_id), ...Object.keys(d.gevraagd || {}).map(Number), ...(d.extra || []).map(x => x.klant_id)]);
  const opt = x => `<option value="${x.id}"${x.id === k ? ' selected' : ''}>${optName(d, x)}</option>`;
  const all = (d.alleKlanten || []).filter(x => !locked.has(x.id));
  const week = all.filter(x => thisWeek.has(x.id)), rest = all.filter(x => !thisWeek.has(x.id));
  const when = e => `week ${e.week}${e.jaar !== d.jaar ? ` (${e.jaar})` : ''}`;
  // the plants for one shipment: what its supplier sent before first; what is on it already cannot be chosen
  const plantOpts = pid => {
    const p = ps.find(x => x.id === pid) || ps[0], on = new Set(p.regels.map(r => r.product_id));
    const fromLev = x => (x.eerder || []).find(e => e.leverancier_id === p.leverancier_id);
    const label = (x, mine) => {
      const name = `${x.naam} ${x.maat}`, e = mine ? fromLev(x) : (x.eerder || [])[0];
      if (on.has(x.id)) return `${name} · staat al op deze zending`;
      if (!e) return `${name} · nog niet eerder gekocht`;
      return mine ? `${name} · laatst ${when(e)}, ${usd(e.prijs_usd)}` : `${name} · laatst ${when(e)} bij ${short(e.leverancier)}`;
    };
    const o = (x, mine = false) => `<option value="${x.id}"${on.has(x.id) ? ' disabled' : ''}>${h(label(x, mine))}</option>`;
    const act = prods.filter(x => x.actief), gone = prods.filter(x => !x.actief);
    const mine = act.filter(x => fromLev(x)), other = act.filter(x => !fromLev(x));
    return `<option value="">Kies een plant</option><option value="nieuw">+ Nieuwe plant maken…</option>
      ${mine.length ? `<optgroup label="${h(`Eerder van ${short(p.leverancier)}`)}">${mine.map(x => o(x, true)).join('')}</optgroup>` : ''}
      ${other.length ? `<optgroup label="${mine.length ? 'Andere planten' : 'Planten'}">${other.map(x => o(x)).join('')}</optgroup>` : ''}
      ${gone.length ? `<optgroup label="Niet meer in het assortiment">${gone.map(x => o(x)).join('')}</optgroup>` : ''}`;
  };
  const uniq = xs => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nl'));
  dialog({
    title: k ? `Plant toevoegen voor ${nameOf(k)}` : 'Plant toevoegen', ok: 'Toevoegen',
    body: `<label class="f">Zending<select name="partij">${ps.map(p => `<option value="${p.id}">${h(short(p.leverancier))} · ${h(p.nummer)} ${h(regioName(d, p.regio))}</option>`).join('')}</select></label>
      <label class="f">Plant<select name="product">${plantOpts(ps[0].id)}</select></label>
      <div class="np" hidden>
        <p class="small muted">Een plant die de desk nog niet kent. Hij komt in het assortiment met wat je hier invult.</p>
        <div class="f2"><label class="f">Naam<input type="text" name="np_naam" list="np-namen" autocomplete="off" placeholder="bijvoorbeeld Hockeystick"></label>
          <label class="f">Maat<input type="text" name="np_maat" autocomplete="off" placeholder="bijvoorbeeld 75 cm"></label></div>
        <label class="f">Botanische naam (A op het plantenpaspoort)<input type="text" name="np_soort" list="np-soorten" autocomplete="off" placeholder="bijvoorbeeld Dracaena fragrans"></label>
        <label class="f">Verkoop per stuk ($)<input type="text" name="np_verkoop" inputmode="decimal" autocomplete="off" placeholder="de gewone prijs"><span class="faint small">Een prijsafspraak met een klant gaat voor.</span></label>
        <datalist id="np-namen">${uniq(prods.map(x => x.naam)).map(x => `<option value="${h(x)}">`).join('')}</datalist>
        <datalist id="np-soorten">${uniq(prods.map(x => x.soort)).map(x => `<option value="${h(x)}">`).join('')}</datalist>
      </div>
      <div class="f3"><label class="f">Dozen<input type="number" name="dozen" inputmode="numeric" min="1" max="9999" required></label>
        <label class="f">Stuks per doos<input type="number" name="per_doos" inputmode="numeric" min="1" placeholder="zoals altijd"></label>
        <label class="f">Inkoop per stuk ($)<input type="text" name="prijs_usd" inputmode="decimal" placeholder="zoals altijd"></label></div>
      ${atIn ? '' : `<label class="f">Naar<select name="naar"><option value="loods">De loods: vrij, de desk geeft hem aan wie erom vroeg</option>${week.length ? `<optgroup label="Klanten van deze week">${week.map(opt).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="Andere klanten">${rest.map(opt).join('')}</optgroup>` : ''}</select></label>${reopenNote(d)}`}`,
    onOk: async v => {
      if (!v.product) throw new Error('Kies een plant, of maak een nieuwe.');
      const isNew = v.product === 'nieuw';
      if (isNew && (!v.per_doos || !String(v.prijs_usd || '').trim())) throw new Error('Vul bij een nieuwe plant ook de stuks per doos en de inkoopprijs in.');
      const naar = atIn || v.naar === 'loods' ? null : Number(v.naar);
      const heropen = naar ? heropenFor(d, [naar]) : false;
      const body = { deel, dozen: v.dozen, per_doos: v.per_doos, prijs_usd: v.prijs_usd, klant_id: naar, heropen,
        ...(isNew ? { nieuw: { naam: v.np_naam, maat: v.np_maat, soort: v.np_soort, verkoop_usd: v.np_verkoop } } : { product_id: Number(v.product) }) };
      const out = await api(`/week/partijen/${v.partij}/regels`, { method: 'POST', body });
      opened.add(deel);
      const first = out.nieuw ? `Nieuwe plant ${out.product} gemaakt. ` : out.terugInAssortiment ? `${out.product} staat weer in het assortiment. ` : '';
      toast(`${first}${fNum(out.dozen)} ${out.dozen === 1 ? 'doos' : 'dozen'} ${out.product} op ${out.nummer} (${short(out.leverancier)})${naar ? `, naar ${nameOf(naar)}` : ', in de loods'}.${heropen ? reopenedText([naar]) : ''}`, atIn ? null : undoOf(out));
      await ctxRef.refresh();
    },
  });
  // the shipment picks which plants come first; a new plant shows its own fields; the usual pieces per box and purchase
  // price of a known plant show as a hint
  const dlg = document.getElementById('dlg'), zsel = dlg.querySelector('select[name="partij"]'), sel = dlg.querySelector('select[name="product"]'), np = dlg.querySelector('.np');
  const pd = dlg.querySelector('input[name="per_doos"]'), pr = dlg.querySelector('input[name="prijs_usd"]');
  const hint = () => {
    const isNew = sel.value === 'nieuw', x = prods.find(p => p.id === Number(sel.value));
    np.hidden = !isNew;
    pd.placeholder = isNew ? 'nodig' : x ? `${x.per_doos}, zoals altijd` : 'zoals altijd';
    pr.placeholder = isNew ? 'nodig' : x && x.inkoop_usd != null ? `${String(x.inkoop_usd).replace('.', ',')}, zoals altijd` : 'zoals altijd';
  };
  sel.addEventListener('change', () => { hint(); if (sel.value === 'nieuw') dlg.querySelector('input[name="np_naam"]').focus(); });
  zsel.addEventListener('change', () => {
    const was = sel.value;
    sel.innerHTML = plantOpts(Number(zsel.value));
    const keep = [...sel.options].find(o => o.value === was && !o.disabled);
    sel.value = keep ? was : '';
    hint();
  });
}

// a delivery that came in without being on the list, or more from a supplier: per plant the boxes that came
function deliveryDialog() {
  const d = last, prods = (d.producten || []).filter(x => x.actief), levs = d.leveranciers || [];
  if (!levs.length) { toast('Er zijn nog geen leveranciers.'); return; }
  const row = () => `<div class="lv-r"><select name="lv_p" aria-label="Plant"><option value="">Kies een plant</option>${prods.map(x => `<option value="${x.id}">${h(x.naam)} ${h(x.maat)}</option>`).join('')}</select>
    <input type="number" name="lv_n" inputmode="numeric" min="1" max="9999" placeholder="dozen" aria-label="Dozen"></div>`;
  dialog({
    title: `Levering toevoegen, week ${d.week}`, ok: 'Toevoegen',
    body: `<label class="f">Leverancier<select name="leverancier">${levs.map(l => `<option value="${l.id}">${h(l.naam)}</option>`).join('')}</select></label>
      <div class="f"><span>Wat er binnenkwam</span><div class="lv-rows">${row()}${row()}</div><button type="button" class="lnk small lv-add">${icon('plus')}Nog een plant</button></div>`,
    onOk: async v => {
      const dlg = document.getElementById('dlg');
      const regels = [...dlg.querySelectorAll('.lv-r')].map(r => ({ product_id: Number(r.querySelector('select').value), dozen: Number(r.querySelector('input').value) })).filter(x => x.product_id && x.dozen > 0);
      if (!regels.length) throw new Error('Kies een plant en het aantal dozen.');
      const out = await api(`/week/weken/${d.maandag}/levering`, { method: 'POST', body: { leverancier_id: Number(v.leverancier), regels } });
      opened.add('binnen'); closed.delete('binnen');
      toast(`${fNum(out.dozen)} ${out.dozen === 1 ? 'doos' : 'dozen'} van ${short(out.leverancier)} binnen (${out.nummer}).`);
      await ctxRef.refresh();
    },
  });
  const dlg = document.getElementById('dlg');
  dlg.querySelector('.lv-add').addEventListener('click', e => { e.preventDefault(); dlg.querySelector('.lv-rows').insertAdjacentHTML('beforeend', row()); dlg.querySelector('.lv-r:last-child select').focus(); });
}

export function mount(ctx) {
  ctxRef = ctx;
  bindDnd();
  const f = document.querySelector('[data-form="koers"]');
  if (f) f.addEventListener('submit', async e => {
    e.preventDefault();
    const v = f.koers.value.trim();
    const prev = last.koersen[last.koersen.length - 1];
    const k = Number(v.replace(',', '.'));
    const go = async () => { await api(`/week/weken/${last.maandag}/koers`, { method: 'POST', body: { koers: v } }); toast(`Koers vastgezet: 1 € = $ ${fKoers(k)}.`); ctx.refresh(); };
    // a typo in the rate would end up on every invoice of the week: a big jump is asked once more
    if (prev && Number.isFinite(k) && Math.abs(k - prev.koers) / prev.koers > 0.05) {
      dialog({ title: 'Klopt deze koers?', ok: `Ja, ${v}`, body: `<p>1 € = $ ${h(v)} is meer dan 5% anders dan vorige week (${fKoers(prev.koers)}). Alle facturen van deze week rekenen ermee.</p>`, onOk: go });
      return;
    }
    await go().catch(x => toast(x.message));
  });
  document.getElementById('loods')?.addEventListener('toggle', e => { if (e.target.open) opened.add('loods'); else opened.delete('loods'); });
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const want = q.get('deel');
  if (want) { const el = document.getElementById(want === 'vrij' ? 'loods' : `mon-${ALIAS[want] || want}`); if (el) { if (want === 'vrij') el.open = true; setTimeout(() => el.scrollIntoView({ block: 'start' }), 30); } }
}

export async function onChange(e, ctx) {
  const el = e.target;
  if (el.dataset.cnt) { changeCount(Number(el.dataset.r), el.dataset.cnt, el.value); return; }
  if (el.dataset.share == null) return;
  const n = Math.max(0, Math.round(Number(el.value) || 0)), k = Number(el.dataset.k);
  const heropen = heropenFor(last, [k]), note = heropen ? reopenedText([k]) : '';
  await api('/week/verdeling/aantal', { method: 'PUT', body: { regel_id: Number(el.dataset.r), klant_id: k, dozen: n, heropen } }).then(out => toast(`Aangepast.${note}`, undoOf(out))).catch(x => toast(x.message));
  opened.add('verdelen');
  ctx.refresh();
}

export const actions = {
  // two sheets print from here: the hand-out for the hall (default) and what should come in, for counting
  print: el => {
    document.body.dataset.print = el.dataset.what || 'hal';
    window.addEventListener('afterprint', () => { delete document.body.dataset.print; }, { once: true });
    window.print();
  },
  step: async (el, ctx) => {
    const k = el.dataset.k, sec = document.getElementById(`mon-${k}`), fromHead = el.classList.contains('mstep-h');
    const close = fromHead && sec && sec.classList.contains('is-open');
    if (close) { opened.delete(k); closed.add(k); } else { closed.delete(k); opened.add(k); }
    await ctx.refresh();
    if (!close) document.getElementById(`mon-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  'koers-edit': (el, ctx) => dialog({
    title: `Koers week ${last.week}`, ok: 'Opslaan',
    body: `<label class="f">1 euro = hoeveel dollar<input name="koers" value="${fKoers(last.koers)}" inputmode="decimal"></label><p class="small faint" style="margin-top:8px">Pakbonnen die al gemaakt zijn houden hun koers. Heropen ze als die mee moeten.</p>`,
    onOk: async v => { await api(`/week/weken/${last.maandag}/koers`, { method: 'POST', body: { koers: v.koers } }); toast('Koers aangepast.'); ctx.refresh(); },
  }),
  // − and + on a count
  cnt: el => {
    const id = Number(el.dataset.r), p = last.partijen.find(x => x.regels.some(r => r.id === id)), r = p?.regels.find(x => x.id === id);
    if (!r) return;
    changeCount(id, el.dataset.f, cntOf(r)[el.dataset.f] + Number(el.dataset.d));
  },
  'ship-open': (el, ctx) => {
    const id = Number(el.dataset.p);
    if (shipOpen.has(id)) shipOpen.delete(id); else shipOpen.add(id);
    opened.add('binnen');
    return ctx.refresh();
  },
  // a shipment in (or back): with the numbers Jan changed
  binnen: async (el, ctx) => {
    const id = Number(el.dataset.p), p = last.partijen.find(x => x.id === id), inn = !!p.binnen_op;
    if (inn) {
      // approved slips with boxes from this shipment open again first (not when they are in the real Exact or sent)
      const used = p.akkoord || [], hard = used.filter(x => x.hard), soft = used.filter(x => !x.hard);
      const names = xs => xs.map(x => `${x.klant} (${x.nummer})`).join(', ');
      if (hard.length) {
        return dialog({ title: `${short(p.leverancier)} kan niet terug`, ok: 'Sluiten', cancel: 'Annuleren', onOk: async () => {},
          body: `<p>Dozen uit deze zending staan op een factuur die al ${hard[0].hard === 'exact' ? 'in Exact staat' : 'verstuurd is'}: ${h(names(hard))}. Die kan de desk niet meer veranderen; pas een telling aan met "Aanpassen", of maak een creditnota.</p>` });
      }
      return dialog({ title: `${short(p.leverancier)} niet binnen?`, ok: soft.length ? 'Heropenen en terugzetten' : 'Terugzetten',
        body: `<p>De telling van deze zending gaat terug naar wat de papieren zeggen, en op het Overzicht staat hij weer onderweg.</p>${soft.length ? `<p>Dozen uit deze zending staan op pakbonnen die al akkoord zijn: ${h(names(soft))}. Die gaan weer open; maak ze daarna opnieuw bij stap 4 (zelfde factuurnummer).</p>${demoNote(soft.length, soft.some(x => x.demoExact))}` : ''}<p class="small muted">Wil je alleen een getal aanpassen? Gebruik dan "Aanpassen" bij de zending.</p>`,
        onOk: async () => { await api(`/week/partijen/${id}/binnen`, { method: 'POST', body: { binnen: false, heropen: soft.length > 0 } }); p.regels.forEach(r => draft.delete(r.id)); shipOpen.delete(id); toast(soft.length ? 'Teruggezet; de pakbonnen zijn weer open.' : 'Teruggezet.'); ctx.refresh(); } });
    }
    const regels = draftsOf(p);
    el.disabled = true;
    await api(`/week/partijen/${id}/binnen`, { method: 'POST', body: { binnen: true, regels } }).catch(x => { el.disabled = false; throw x; });
    regels.forEach(x => draft.delete(x.id));
    toast(`${short(p.leverancier)} is binnen${regels.length ? `, ${regels.length} ${regels.length === 1 ? 'regel' : 'regels'} anders geteld` : ''}. Op het Overzicht staat hij op groen.${regels.length && !isOpen(last) ? ' Verdelen staat op slot: de verdeling verandert niet mee.' : ''}`);
    ctx.refresh();
  },
  // a Monday that is (partly) done, again from one step on
  opnieuw: (el, ctx) => {
    const st = state(last, slipsOf), vp = Object.values(last.vastPakbon || {}), hard = vp.filter(x => x.hard), soft = vp.filter(x => !x.hard);
    const opt = (v, t, p, on) => `<label class="redo-o"><input type="radio" name="vanaf" value="${v}"${on ? ' checked' : ''}><span><b>${t}</b><small>${p}</small></span></label>`;
    const slipsTxt = soft.length ? ` De ${soft.length === 1 ? 'pakbon die akkoord is, gaat' : `${soft.length} pakbonnen die akkoord zijn, gaan`} weer open (zelfde factuurnummer${soft.some(x => x.demoExact) ? ', en uit het demo-Exact' : ''}).` : '';
    dialog({
      title: `Maandag week ${last.week} opnieuw doen`, ok: 'Opnieuw doen',
      body: `<p>Kies vanaf welke stap. Alles daarna gaat weer open; wat je al ingevuld had, blijft staan.</p>
        <div class="redo">${opt('binnen', 'Vanaf Binnen', 'Alle zendingen staan weer op "nog niet binnen"; je tellingen blijven ingevuld. Daarna ook Verdelen en de pakbonnen opnieuw.', false)}
          ${opt('verdelen', 'Vanaf Verdelen', `De verdeling is weer niet nagekeken en het slot gaat open: je verplaatst weer alles.${slipsTxt}`, st.verdelen || !st.pakbon)}
          ${opt('pakbon', 'Alleen Pakbon en factuur', `De verdeling blijft zoals hij is.${slipsTxt || ' Er zijn nog geen pakbonnen akkoord.'}`, false)}</div>
        ${hard.length ? `<p class="small t-wait">Blijft vast: ${hard.map(x => `${h(x.nummer)} (${x.hard === 'verstuurd' ? 'al verstuurd' : 'staat in Exact'})`).join(', ')}. Daarvoor maak je een creditnota.</p>` : ''}
        <p class="small muted">De koers verander je bij stap 1 met Aanpassen; wat in Exact staat, zet je terug bij stap 5.</p>`,
      onOk: async v => {
        const r = await api(`/week/weken/${last.maandag}/opnieuw`, { method: 'POST', body: { vanaf: v.vanaf } });
        const k = v.vanaf === 'pakbon' ? 'pakbon' : v.vanaf;
        ['binnen', 'verdelen', 'pakbon', 'exact'].forEach(x => opened.delete(x)); closed.delete(k); opened.add(k);
        toast(`Opnieuw vanaf ${({ binnen: 'Binnen', verdelen: 'Verdelen', pakbon: 'Pakbon en factuur' })[v.vanaf]}.${r.heropend ? ` ${r.heropend} ${r.heropend === 1 ? 'pakbon staat' : 'pakbonnen staan'} weer open.` : ''}${r.zendingen ? ` ${r.zendingen} ${r.zendingen === 1 ? 'zending' : 'zendingen'} weer op nog niet binnen.` : ''}${r.vast.length ? ` Vast gebleven: ${r.vast.map(x => x.nummer).join(', ')}.` : ''}`);
        await ctx.refresh();
        document.getElementById(`mon-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    });
  },
  'alles-binnen': async (el, ctx) => {
    const todo = last.partijen.filter(p => p.regels.length && !p.binnen_op);
    el.disabled = true;
    try {
      for (const p of todo) { const regels = draftsOf(p); await api(`/week/partijen/${p.id}/binnen`, { method: 'POST', body: { binnen: true, regels } }); regels.forEach(x => draft.delete(x.id)); }
      toast(`${todo.length} zendingen binnen. Op het Overzicht staan ze op groen.`);
    } finally { ctx.refresh(); }
  },
  // on a phone: a customer's row opens to show his lines, and folds back
  row: el => {
    const art = el.closest('.vr'), fold = art.classList.toggle('is-fold'), t = art.querySelector('.vr-t');
    if (fold) rowOpen.delete(Number(art.dataset.k)); else rowOpen.add(Number(art.dataset.k));
    t.setAttribute('aria-expanded', String(!fold));
    t.setAttribute('aria-label', `${fold ? 'Regels tonen' : 'Regels verbergen'}: ${art.dataset.name}`);
  },
  // − and + on a line of the hand-out: the box goes to the loods, or comes from it
  sh: async (el, ctx) => {
    const r = lines(last).find(x => x.id === Number(el.dataset.r)), k = Number(el.dataset.k), dir = el.dataset.d;
    const cur = r?.verdeling.find(v => v.klant_id === k)?.dozen || 0, n = Math.max(0, cur + Number(dir));
    const heropen = heropenFor(last, [k]), note = heropen ? reopenedText([k]) : '';
    el.disabled = true;
    await api('/week/verdeling/aantal', { method: 'PUT', body: { regel_id: r.id, klant_id: k, dozen: n, heropen } });
    if (note) toast(note.trim());
    opened.add('verdelen');
    await ctx.refresh();
    document.querySelector(`.cl[data-r="${r.id}"][data-k="${k}"] [data-act="sh"][data-d="${dir}"]:not(:disabled)`)?.focus({ preventScroll: true });
  },
  order: el => orderDialog(Number(el.dataset.k)),
  mv: el => { if (!justDragged()) moveDialog({ r: Number(el.dataset.r), van: Number(el.dataset.k) || null, n: Number(el.dataset.n), what: el.dataset.what }); },
  give: async (el, ctx) => {
    const r = Number(el.dataset.r), naar = Number(el.dataset.k), what = lines(last).find(x => x.id === r);
    const heropen = heropenFor(last, [naar]);
    const out = await move({ regel_id: r, van: null, naar, dozen: Number(el.dataset.n), heropen });
    opened.add('loods');
    await moved(out, { van: null, naar, what: what ? `${what.product} ${what.maat}` : '', heropen });
  },
  reset: async (el, ctx) => {
    const out = await api(`/week/weken/${last.maandag}/voorstel`, { method: 'POST', body: { klant_id: Number(el.dataset.k) } });
    opened.add('verdelen'); toast('Terug naar het voorstel van de desk.', undoOf(out)); ctx.refresh();
  },
  'reset-all': (el, ctx) => dialog({
    title: 'Alles terug naar het voorstel?', ok: 'Terug naar het voorstel',
    body: '<p>Wat je deze week hebt versleept en aangepast, gaat terug naar het voorstel van de desk: wat elke klant vroeg, met de dozen die er zijn. Klanten met een pakbon die al akkoord is, blijven zoals ze zijn.</p><p class="small muted">Spijt? Met de pijl ← bovenaan zet je het weer terug.</p>',
    onOk: async () => { const out = await api(`/week/weken/${last.maandag}/voorstel`, { method: 'POST', body: {} }); opened.add('verdelen'); toast('Alles staat weer zoals de desk het voorstelde.', undoOf(out)); ctx.refresh(); },
  }),
  // the lock on top of Verdelen: closed, nothing moves; open, everything (approved slips open again when changed)
  // every step: its lock and its arrows
  'st-slot': async (el, ctx) => {
    const k = el.dataset.deel, dicht = !shutOf(last, k);
    el.disabled = true;
    await api(`/week/weken/${last.maandag}/delen/${k}/slot`, { method: 'POST', body: { dicht } });
    toast(`${DEEL[k][0].toUpperCase()}${DEEL[k].slice(1)} ${dicht ? 'staat op slot.' : 'is open.'}`);
    opened.add(k); closed.delete(k);
    await ctx.refresh();
    document.querySelector(`#mon-${k} [data-act="st-slot"]`)?.focus({ preventScroll: true });
  },
  'st-terug': el => stepGo('terug', { focus: true, deel: el.dataset.deel }),
  'st-vooruit': el => stepGo('vooruit', { focus: true, deel: el.dataset.deel }),
  // the keys (Ctrl+Z) and older links: Verdelen
  terug: () => stepGo('terug', { focus: true }),
  vooruit: () => stepGo('vooruit', { focus: true }),
  levering: () => deliveryDialog(),
  'plant-in': el => plantDialog(null, { partij: Number(el.dataset.p), deel: 'binnen' }),
  nagekeken: async (el, ctx) => {
    const todo = el.dataset.terug ? [] : last.partijen.filter(p => p.regels.length && !p.binnen_op);
    if (todo.length) {
      // not everything is reported in yet: say which, and offer to tick them in as the papers say, then go on
      dialog({
        title: 'Nog niet alles is binnen gemeld', ok: 'Op binnen zetten en door',
        body: `<p>Deze ${todo.length === 1 ? 'zending staat' : 'zendingen staan'} nog niet op binnen bij stap 2:</p>
          <ul class="dl-list">${todo.map(p => `<li><b>${h(short(p.leverancier))}</b> · ${h(p.nummer)} · ${fNum(sum(p.regels, r => cntOf(r).g))} dozen</li>`).join('')}</ul>
          <p>De verdeling rekent nu met wat de papieren zeggen${draft.size ? ' en met wat je al aanpaste bij Binnen' : ''}. Klopt dat met wat er staat? Dan zet de desk ${todo.length === 1 ? 'hem' : 'ze'} op binnen en ga je door naar de pakbonnen. Wil je eerst tellen, kies dan Annuleren en open stap 2.</p>`,
        onOk: async () => {
          for (const p of todo) { const regels = draftsOf(p); await api(`/week/partijen/${p.id}/binnen`, { method: 'POST', body: { binnen: true, regels } }); regels.forEach(x => draft.delete(x.id)); }
          await api(`/week/weken/${last.maandag}/nagekeken`, { method: 'POST', body: { terug: false } });
          opened.delete('verdelen'); closed.delete('pakbon');
          toast(`${todo.length === 1 ? 'Zending' : `${todo.length} zendingen`} binnen en de verdeling nagekeken. Nu de pakbonnen en facturen.`);
          await ctx.refresh();
          document.getElementById('mon-pakbon')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
      });
      return;
    }
    await api(`/week/weken/${last.maandag}/nagekeken`, { method: 'POST', body: { terug: !!el.dataset.terug } });
    if (el.dataset.terug) opened.add('verdelen'); else { opened.delete('verdelen'); closed.delete('pakbon'); }
    toast(el.dataset.terug ? 'De verdeling staat weer open.' : 'Nagekeken. Nu de pakbonnen en facturen.');
    await ctx.refresh();
    if (!el.dataset.terug) document.getElementById('mon-pakbon')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  eruit: (el, ctx) => {
    const k = Number(el.dataset.k), again = heropenFor(last, [k]);
    dialog({
      title: `${el.dataset.n} eruit deze week?`, ok: 'Eruit', danger: true,
      body: `<p>Hij krijgt deze week niets en er komt geen pakbon. Zijn dozen gaan naar wie meer vroeg, of blijven vrij in de loods. Je kunt hem terugzetten zolang de pakbonnen nog niet gemaakt zijn.</p>${again ? `<p>Zijn pakbon (${h(last.vastPakbon[k].nummer)}) was al akkoord; die gaat weer open.</p>` : ''}`,
      onOk: async () => { const out = await api(`/week/weken/${last.maandag}/klant-eruit`, { method: 'POST', body: { klant_id: k, heropen: again } }); opened.add('verdelen'); toast(`${el.dataset.n} staat eruit.`, undoOf(out)); ctx.refresh(); },
    });
  },
  maak: (el, ctx) => {
    const ready = slipsOf.slips.filter(x => x.status === 'klaar');
    dialog({
      title: `${ready.length} ${ready.length === 1 ? 'pakbon en factuur' : 'pakbonnen en facturen'} maken`, ok: 'Maken',
      body: `<p>Elke klant krijgt een factuurnummer en een pakbon in euro (1 € = $ ${fKoers(last.koers)}) met het plantenpaspoort. ${slipsOf.outlook?.doel ? 'De facturen komen als concept in Outlook.' : 'Per factuur staat de mail klaar met "Open in Outlook".'} Er gaat niets vanzelf de deur uit.</p>`,
      onOk: async () => {
        const r = await api('/week/pakbonnen/akkoord', { method: 'POST', body: { maandag: last.maandag } });
        opened.add('pakbon'); opened.add('exact');     // the list stays in view, and the next step shows the entries
        toast(`${r.nummers.length} ${r.nummers.length === 1 ? 'pakbon' : 'pakbonnen'} gemaakt${r.inOutlook ? `, ${r.inOutlook} als concept in Outlook` : ''}.`);
        ctx.refresh();
      },
    });
  },
  'exact-zet': (el, ctx) => {
    const n = slipsOf.slips.filter(x => x.status === 'akkoord' && x.pakbon.exact !== 'in_exact').length;
    const where = slipsOf.exact?.bron === 'demo' ? 'het demo-Exact' : 'Exact';
    dialog({
      title: 'In Exact zetten', ok: 'Zet in Exact',
      body: `<p>${n} ${n === 1 ? 'factuur gaat' : 'facturen gaan'} naar ${where}, elke regel met het batchnummer als kostendrager.</p><p class="small faint">Ze zijn al door jou goedgekeurd. Daarna leest de desk terug wat er in Exact staat, en zie je hier per factuur of het klopt.</p>`,
      onOk: async () => {
        const r = await api('/week/exact/zet', { method: 'POST', body: { maandag: last.maandag, soort: 'verkoop' } });
        opened.add('exact');
        toast(`${r.gezet} in Exact gezet${r.fouten.length ? `; niet gelukt: ${r.fouten[0].ref}: ${r.fouten[0].fout}` : ''}.`);
        ctx.refresh();
      },
    });
  },
  'exact-zet-inkoop': (el, ctx) => {
    const n = (exactOf?.inkoop || []).filter(y => y.status === 'open').length;
    const where = slipsOf.exact?.bron === 'demo' ? 'het demo-Exact' : 'Exact';
    dialog({
      title: 'Inkooporders in Exact zetten', ok: 'Zet in Exact',
      body: `<p>${n} ${n === 1 ? 'inkooporder gaat' : 'inkooporders gaan'} naar ${where}: wat het verzendbewijs zegt, in dollars, met het batchnummer als kostendrager.</p>`,
      onOk: async () => {
        const r = await api('/week/exact/zet', { method: 'POST', body: { maandag: last.maandag, soort: 'inkoop' } });
        opened.add('exact');
        toast(`${r.gezet} in Exact gezet${r.fouten.length ? `; niet gelukt: ${r.fouten[0].ref}: ${r.fouten[0].fout}` : ''}.`);
        ctx.refresh();
      },
    });
  },
  'slip-open': (el, ctx) => {
    const k = Number(el.dataset.k);
    if (slipOpen.has(k)) slipOpen.delete(k); else slipOpen.add(k);
    opened.add('pakbon');
    return ctx.refresh();
  },
  'klant-erbij': () => klantDialog(),
  'klant-weg': async (el, ctx) => {
    const k = Number(el.dataset.k);
    const out = await api(`/week/weken/${last.maandag}/klanten/${k}`, { method: 'DELETE' });
    opened.add('verdelen'); toast(`${nameOf(k)} staat niet meer in de lijst.`, undoOf(out));
    ctx.refresh();
  },
  'plant-erbij': el => plantDialog(Number(el.dataset.k) || null),
  'outlook-all': async (el, ctx) => {
    el.disabled = true;
    const r = await api('/week/pakbonnen/outlook', { method: 'POST', body: { maandag: last.maandag } }).catch(x => { el.disabled = false; throw x; });
    opened.add('pakbon');
    toast(`${r.gezet} in Outlook gezet.${r.fouten.length ? ` ${r.fouten[0]}` : ''}`);
    ctx.refresh();
  },
  'x-copy': el => {
    const y = entryOf(el);
    if (!y) return;
    // the lines as Exact's columns with their names above them, tab-separated: pastes straight into Excel
    const head = ['Artikelnummer', 'Aantal', 'Korting', 'Netto prijs', 'Ontvangstdatum', 'Btw-code', 'Totaalbedrag', 'Kostendrager'];
    return copyAs([head, ...y.regels.map(l => lineCells(l, y.valuta))].map(r => r.join('\t')).join('\n'), `${y.regels.length} ${y.regels.length === 1 ? 'regel' : 'regels'} gekopieerd.`);
  },
  'x-row': el => {
    const y = entryOf(el), l = y?.regels.at(Number(el.dataset.i));
    if (!l) return;
    return copyAs(lineCells(l, y.valuta).join('\t'), `Regel ${Number(el.dataset.i) + 1} gekopieerd.`);
  },
  // one value: on the clipboard, marked green, and the next value gets the focus so Enter copies that one
  'x-cell': async el => {
    await copyAs(el.dataset.v, `Gekopieerd: ${el.dataset.v}`);
    copied.add(el.dataset.k); keepCopied();
    el.classList.add('is-copied');
    const all = [...(el.closest('.xb') || document).querySelectorAll('button.xc')];
    const next = all.at(all.indexOf(el) + 1);
    if (next) next.focus({ preventScroll: false });
  },
  'x-hand': (el, ctx) => {
    const y = entryOf(el), verkoop = el.dataset.kind === 'verkoop';
    if (!y) return;
    dialog({
      title: `${verkoop ? y.nummer : `Batch ${y.nummer}`} staat in Exact`, ok: 'Staat in Exact',
      body: field('nummer', `Nummer van de ${verkoop ? 'factuur' : 'inkooporder'} in Exact (mag leeg)`, ''),
      onOk: async v => {
        if (verkoop) await api('/week/pakbonnen/exact', { method: 'POST', body: { ids: [y.id], nummer: v.nummer || null } });
        else await api(`/week/partijen/${y.id}/exact`, { method: 'POST', body: { nummer: v.nummer || null } });
        opened.add('exact'); toast('Genoteerd: staat in Exact.'); ctx.refresh();
      },
    });
  },
  'x-terug': async (el, ctx) => {
    const y = entryOf(el);
    if (!y) return;
    if (el.dataset.kind === 'verkoop') await api('/week/pakbonnen/exact', { method: 'POST', body: { ids: [y.id], terug: true } });
    else await api(`/week/partijen/${y.id}/exact`, { method: 'POST', body: { terug: true } });
    opened.add('exact'); toast('Teruggezet: staat weer als nog niet in Exact.'); ctx.refresh();
  },
  'exact-all': (el, ctx) => {
    const ids = slipsOf.slips.filter(x => x.status === 'akkoord' && x.pakbon.exact !== 'in_exact').map(x => x.pakbon.id);
    dialog({
      title: 'Staat in Exact', ok: 'Ja, staat erin',
      body: `<p>${ids.length} ${ids.length === 1 ? 'factuur staat' : 'facturen staan'} met de Excel in Exact. Zo houdt de desk bij wat er nog moet.</p>`,
      onOk: async () => { await api('/week/pakbonnen/exact', { method: 'POST', body: { ids } }); toast('Genoteerd: staat in Exact.'); ctx.refresh(); },
    });
  },
};
