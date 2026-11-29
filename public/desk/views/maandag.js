// Maandag: the boxes come in and go out, in five steps.
// 1 the dollar rate of the week. 2 in: per shipment what Jan ordered, what the papers say, and what really came in. The
// desk filled in what the papers say; Jan changes a number with − and + and ticks the shipment off (on the Overzicht it
// turns green); a sheet of what should come in prints for counting in the hall. 3 the hand-out, checked
// and changed in one place: one compact row per customer; every line with its number to change at once (− and +, or
// typed); drag a line to the customer it belongs to, or to the loods; a click on the plant moves it without dragging,
// a click on a customer's name moves his whole order; what is free in the loods folds out below. 4 the packing
// slips and invoices (in euro, with the plant passports): what each comes to, print them all, drafts in Outlook; one slip
// opens on its own page. 5 Exact, the one place where anything goes into Exact: the purchase orders from the shipping
// papers on (Friday), the invoices once the slips are made, every entry as Exact holds it.
// The desk did the groundwork; Jan changes and moves. Nothing leaves the desk without him.
import { api, h, icon, fNum, toast, dialog, copy, field } from '../core.js';
import { spark } from '../charts.js';
import { weekNav, dLong, dayTime, fKoers } from '../wk.js';

let last = null, slipsOf = null, exactOf = null, ctxRef = null, draftWeek = null;
const opened = new Set(), closed = new Set();     // steps (and the loods) Jan opened or closed himself
const STEPS = [['koers', 'Koers'], ['binnen', 'Binnen'], ['verdelen', 'Verdelen'], ['pakbon', 'Pakbon en factuur'], ['exact', 'Exact']];
const ALIAS = { tellen: 'binnen', leggen: 'verdelen', check: 'verdelen', controleren: 'verdelen', vrij: 'verdelen' };
const draft = new Map();                          // counts Jan changed and did not save yet: regel id → { g, u }
const shipOpen = new Set();                       // shipments that are in, opened again to change a count
const saveT = new Map();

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
      <p class="small muted">Vastgezet ${h(dayTime(d.koers_op))}. Alle pakbonnen en facturen van week ${d.week} rekenen hiermee.</p>
      <button type="button" class="btn btn-sm btn-ghost" data-act="koers-edit">${icon('edit')}Aanpassen</button></div>`;
  return `<form class="koers-f" data-form="koers">
      <label class="f">Hoeveel dollar is 1 euro deze week?<span class="koers-in"><span>1 € = $</span><input type="text" name="koers" inputmode="decimal" required placeholder="${prev ? fKoers(prev.koers) : '1,1600'}" aria-describedby="koers-hint"></span></label>
      <button class="btn btn-leaf" type="submit">${icon('check')}Vastzetten</button>
      <p class="small muted" id="koers-hint">${prev ? `Vorige week ${fKoers(prev.koers)}. ` : ''}De facturen zijn in euro; de desk rekent elke dollarprijs om met deze koers.</p>
      ${d.koersen.length > 2 ? `<div class="koers-sp">${spark(d.koersen.map(k => Math.round((k.koers - Math.min(...d.koersen.map(x => x.koers))) * 10000) + 10), { w: 120, h: 30 })}</div>` : ''}
    </form>`;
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
  const notIn = ps.filter(p => !p.binnen_op);
  return `<div class="in-top"><p class="small muted">Per regel wat je bestelde en wat de papieren zeggen. De desk vulde de papieren in bij geteld: pas met − en + aan wat er echt binnen is en vink de zending af. Kapot telt mee bij geteld, maar gaat naar niemand.</p>
      <span class="in-a"><button type="button" class="btn btn-sm btn-line" data-act="print" data-what="binnen">${icon('file')}Lijst printen voor het tellen</button>
      ${notIn.length > 1 ? `<button type="button" class="btn btn-sm btn-line" data-act="alles-binnen">${icon('check')}Alle ${notIn.length} zendingen binnen</button>` : ''}</span></div>
    <div class="ships">${ps.map(p => ship(d, p)).join('')}</div>`;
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
      ${inn ? `<button type="button" class="btn btn-sm btn-ghost" data-act="ship-open" data-p="${p.id}" aria-expanded="${show}">${show ? 'Klaar' : `${icon('edit')}Aanpassen`}</button>` : ''}
    </header>
    ${show ? `<div class="tbwrap"><table class="tb cnt"><colgroup><col><col class="cw-b"><col class="cw-e"><col class="cw-g"><col class="cw-u"></colgroup>
      <thead><tr><th>Plant</th><th class="r">Besteld</th><th class="r">${word}</th><th class="c">Geteld</th><th class="c">Kapot</th></tr></thead><tbody>
      ${f.rows.map(({ r, exp: e, g, u }) => `<tr class="${g !== e || u ? 'is-ch' : ''}" data-row="${r.id}"><td class="cn-p"><b>${h(r.product)} ${h(r.maat)}</b><small>${fNum(r.per_doos)} per doos</small><small class="cn-be">besteld <b>${fNum(r.besteld)}</b> · ${word.toLowerCase()} <b>${fNum(e)}</b> ${delta(e, r.besteld)}</small></td>
        <td class="r num cn-b" data-l="Besteld">${fNum(r.besteld)}</td><td class="r num cn-e" data-l="${word}">${fNum(e)} ${delta(e, r.besteld)}</td>
        <td class="c cn-g" data-l="Geteld">${stepper('g', r, g, `Geteld ${r.product} ${r.maat}`)}</td><td class="c cn-u" data-l="Kapot">${stepper('u', r, u, `Kapot ${r.product} ${r.maat}`)}</td></tr>`).join('')}
      </tbody></table></div>
      ${inn ? '<p class="small faint ship-f">Een ander getal slaat de desk meteen op; de verdeling rekent ermee.</p>' : `<p class="small ship-f t-wait"${f.pending ? '' : ' hidden'}>${pendingText(f)}</p>`}` : ''}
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

// ---------------------------------------------------------------- 3 the hand-out: one row per customer, drag to change
// Every customer on one row with what he gets, from every batch together, each line a small block. A block drags to
// another customer or to the loods; a click on it shows − and + and the arrow. What is free folds out below.
let dragEnd = 0;                      // when the last drag ended (the click that ends a drag does not move the line)
const rowOpen = new Set();            // on a phone every customer is one short row; these Jan opened to see his lines
function board(d) {
  const ls = lines(d);
  if (!ls.length) return '<p class="empty">Nog niets te verdelen.</p>';
  const allIn = d.partijen.filter(p => p.regels.length).every(p => p.binnen_op);
  // only a slip that is in Exact or whose invoice was sent stays fixed; an approved one opens again when Jan changes it
  const vp = d.vastPakbon || {};
  const locked = new Set(d.akkoord.filter(k => vp[k]?.hard)), approved = new Set(d.akkoord.filter(k => !vp[k]?.hard));
  const out = new Set(d.eruit.map(x => x.klant_id));
  const plaats = new Map((d.alleKlanten || []).map(k => [k.id, k.plaats]));
  const over = ls.filter(r => r.rest > 0), too = ls.filter(r => r.rest < 0), free = sum(over, r => r.rest);
  const anyJan = (d.vast || []).length > 0 || ls.some(r => r.verdeling.some(v => v.door === 'jan'));
  const head = too.length ? ['bad', 'warn', `Te veel verdeeld bij ${too.map(r => `${r.product} ${r.maat} (${r.nummer}): ${-r.rest} ${-r.rest === 1 ? 'doos' : 'dozen'}`).join(', ')}. Haal er dozen af of zet ze in de loods.`]
    : free ? ['wait', 'stock', `${fNum(free)} ${free === 1 ? 'doos staat' : 'dozen staan'} nog vrij in de loods: sleep ze naar een klant, of laat ze staan.`]
      : ['ok', 'check', 'Netto nul: elke doos heeft een klant.'];
  // the batches of the week; with more than one, a customer's lines are grouped by the batch they come from
  const nrs = [...new Set(ls.map(r => r.nummer))].sort();
  const multi = nrs.length > 1;
  const bName = nr => { const r = ls.find(x => x.nummer === nr); return `${nr} ${regioName(d, r.regio)}`; };
  // per customer: what he gets, and what he asked for but does not get
  const ks = new Map();
  const of = (id, naam) => { if (!ks.has(id)) ks.set(id, { klant_id: id, klant: naam, items: [], mist: [] }); return ks.get(id); };
  for (const r of [...ls].sort((a, b) => a.nummer.localeCompare(b.nummer))) {
    for (const v of r.verdeling) if (v.dozen > 0 && !out.has(v.klant_id)) of(v.klant_id, v.klant).items.push({ r, v });
  }
  for (const t of d.tekort || []) if (!out.has(t.klant_id) && (ks.has(t.klant_id) || !locked.has(t.klant_id))) of(t.klant_id, t.klant).mist.push(t);
  // one line: drags by its grip (with a mouse anywhere but the number); − and + and the number change it at once; a
  // click on the plant moves it without dragging (to another customer or the loods, all or some boxes)
  const chip = (r, v, k, lock) => {
    const what = `${r.product} ${r.maat}`, label = `${k.klant}, ${what}`;
    const ask = Number(d.vraag?.[`${k.klant_id}:${r.product_id}`] || 0), split = k.items.filter(i => i.r.product_id === r.product_id).length > 1;
    const where = `${ask ? `vroeg ${fNum(ask)}${split ? ' (samen)' : ''}` : 'niet besteld'} · ${bName(r.nummer)} · ${short(r.leverancier)}${v.door === 'jan' ? ' · door jou aangepast' : ''}`;
    const name = `<span class="cl-p">${h(r.product)} <span class="nw">${h(r.maat)}</span></span>`;
    if (lock) return `<li class="cl is-locked" title="${h(where)}"><b class="cl-n">${fNum(v.dozen)}</b>${name}</li>`;
    return `<li class="cl${v.door === 'jan' ? ' is-jan' : ''}" data-chip data-r="${r.id}" data-k="${k.klant_id}" data-n="${v.dozen}" data-what="${h(what)}">
      <span class="grip" aria-hidden="true">${icon('grip')}</span><span class="stp xs"><button type="button" class="stp-b" data-act="sh" data-r="${r.id}" data-k="${k.klant_id}" data-d="-1" aria-label="${h(label)}: één doos minder, naar de loods">${icon('minus')}</button><input type="number" inputmode="numeric" min="0" max="9999" value="${v.dozen}" data-share data-r="${r.id}" data-k="${k.klant_id}" aria-label="${h(label)}: dozen"><button type="button" class="stp-b" data-act="sh" data-r="${r.id}" data-k="${k.klant_id}" data-d="1" aria-label="${h(label)}: één doos meer uit de loods"${r.rest <= 0 ? ' disabled' : ''} title="${r.rest > 0 ? 'Eén doos meer, uit de loods' : 'Niets meer vrij van deze regel'}">${icon('plus')}</button></span><button type="button" class="cl-b" data-act="mv" data-r="${r.id}" data-k="${k.klant_id}" data-n="${v.dozen}" data-what="${h(what)}" title="${h(`${where}. Klik om te verplaatsen.`)}">${name}</button>
    </li>`;
  };
  const row = k => {
    const lock = locked.has(k.klant_id), n = sum(k.items, i => i.v.dozen), asked = Number(d.gevraagd?.[k.klant_id] || 0);
    const jan = k.items.some(i => i.v.door === 'jan');
    // per batch a line behind its region (with one batch this week, just the lines); what he misses comes last
    const groups = new Map();
    const group = r => { if (!groups.has(r.nummer)) groups.set(r.nummer, { nr: r.nummer, regio: r.regio, li: [] }); return groups.get(r.nummer).li; };
    for (const i of k.items) group(i.r).push(chip(i.r, i.v, k, lock));
    // what he misses goes with the batch the plant comes in
    for (const t of k.mist) group(ls.find(r => r.product_id === t.product_id) || ls[0]).push(`<li class="cl-m" title="${h(`vroeg ${t.gevraagd}, krijgt ${t.krijgt}`)}">mist <b>${fNum(t.gevraagd - t.krijgt)}</b> ${h(t.product)}</li>`);
    const blocks = [...groups.values()].sort((a, b) => a.nr.localeCompare(b.nr)).map(g => (multi ? `<div class="cl-grp"><span class="cl-g" title="${h(bName(g.nr))}">${h(g.regio)}</span><ul class="vk-l">${g.li.join('')}</ul></div>` : `<ul class="vk-l">${g.li.join('')}</ul>`)).join('');
    // folded on a phone: what he gets in one or two lines of text
    const gist = [...k.items.map(i => `<span class="nw"><b>${fNum(i.v.dozen)}</b> ${h(`${i.r.product} ${i.r.maat}`)}</span>`), ...k.mist.map(t => `<span class="nw t-wait">mist <b>${fNum(t.gevraagd - t.krijgt)}</b> ${h(t.product)}</span>`)].join(' · ');
    const fold = !rowOpen.has(k.klant_id);
    const tot = `<span class="vr-t1"><b>${fNum(n)}</b> ${n === 1 ? 'doos' : 'dozen'}${asked !== n ? `, <span class="${n < asked ? 't-wait' : ''}">${asked ? `vroeg ${fNum(asked)}` : 'niet besteld'}</span>` : ''}</span>`;
    const state = lock ? `<span class="t-ok">${vp[k.klant_id].hard === 'exact' ? 'in Exact' : 'factuur verstuurd'}</span>`
      : approved.has(k.klant_id) ? '<span class="t-ok" title="Wijzig je hier iets, dan gaat de pakbon weer open.">pakbon akkoord</span>' : jan ? '<span class="vr-j">aangepast</span>' : '';
    const sub = [plaats.get(k.klant_id) ? h(plaats.get(k.klant_id)) : '', tot, state].filter(Boolean).join(' · ');
    const acts = lock ? '' : `${k.items.length ? `<button type="button" data-act="order" data-k="${k.klant_id}">Bestelling verplaatsen…</button>` : ''}${jan && !approved.has(k.klant_id) ? `<button type="button" data-act="reset" data-k="${k.klant_id}">Terug naar het voorstel</button>` : ''}${approved.has(k.klant_id) ? `<a href="#/pakbon/${k.klant_id}?maandag=${d.maandag}">Pakbon bekijken</a>` : ''}${k.items.length ? `<button type="button" class="danger" data-act="eruit" data-k="${k.klant_id}" data-n="${h(k.klant)}">Eruit deze week</button>` : ''}`;
    // his name opens his order: all of it (or some lines) to another customer or the loods in one go
    const nm = lock ? `<a class="vr-nm" href="#/pakbon/${k.klant_id}?maandag=${d.maandag}" title="${vp[k.klant_id].hard === 'exact' ? 'Deze factuur staat al in Exact.' : 'Deze factuur is al verstuurd.'} Wijzigen kan hier niet meer.">${h(k.klant)}</a>`
      : k.items.length ? `<button type="button" class="vr-nm" data-act="order" data-k="${k.klant_id}" title="${h(`Bestelling van ${k.klant}: verplaatsen naar een andere klant of de loods`)}">${h(k.klant)}</button>` : `<b>${h(k.klant)}</b>`;
    const menu = lock ? `<a class="vr-lk" href="#/pakbon/${k.klant_id}?maandag=${d.maandag}" title="${vp[k.klant_id].hard === 'exact' ? 'Deze factuur staat al in Exact.' : 'Deze factuur is al verstuurd.'}" aria-label="${h(`Pakbon van ${k.klant}`)}">${icon('file')}</a>`
      : acts ? `<details class="vr-m"><summary title="Meer" aria-label="${h(`Meer voor ${k.klant}`)}">${icon('more')}</summary><div class="vr-mm">${acts}</div></details>` : '';
    return `<article class="vr${lock ? ' is-locked' : ''}${approved.has(k.klant_id) ? ' is-akkoord' : ''}${k.items.length ? '' : ' is-empty'}${fold ? ' is-fold' : ''}" data-drop="klant" data-k="${k.klant_id}" data-name="${h(k.klant)}">
      <div class="vr-k">${nm}${sub ? `<small>${sub}</small>` : ''}</div>
      <button type="button" class="vr-t" data-act="row" aria-expanded="${!fold}" aria-label="${h(`${fold ? 'Regels tonen' : 'Regels verbergen'}: ${k.klant}`)}">${icon('back')}</button>
      <div class="vr-l">${blocks}</div><button type="button" class="vr-sum" data-act="row" tabindex="-1">${gist}</button>${menu}
    </article>`;
  };
  const sug = new Map((d.over || []).map(o => [o.regel_id, o.suggesties || []]));
  const freeLine = r => {
    const s = (sug.get(r.id) || [])[0], what = `${r.product} ${r.maat}`;
    return `<li class="cl is-free" data-chip data-r="${r.id}" data-k="" data-n="${r.rest}" data-what="${h(what)}">
      <span class="grip" aria-hidden="true">${icon('grip')}</span><button type="button" class="cl-b" data-act="mv" data-r="${r.id}" data-k="" data-n="${r.rest}" data-what="${h(what)}" title="Kies zelf naar wie en hoeveel"><b class="cl-n">${fNum(r.rest)}</b><span class="cl-p">${h(r.product)} <span class="nw">${h(r.maat)}</span></span></button>
      <small class="cl-s">${multi ? `${h(r.regio)} · ` : ''}${h(short(r.leverancier))}</small>
      ${s ? `<span class="cl-x"><button type="button" class="vk-x" data-act="give" data-r="${r.id}" data-k="${s.klant_id}" data-n="${s.dozen || r.rest}">${(s.dozen || r.rest) < r.rest ? `${fNum(s.dozen)} aan` : 'Aan'} ${h(short(s.klant))}</button><small>${h(s.reden)}</small></span>` : ''}
    </li>`;
  };
  const rows = [...ks.values()].sort((a, b) => a.klant.localeCompare(b.klant, 'nl'));
  const loods = `<details class="loods" id="loods" data-drop="loods"${opened.has('loods') ? ' open' : ''}>
      <summary><span class="ld-i">${icon('stock')}</span><b>Vrij in de loods</b><span class="ld-n${free ? ' t-wait' : ''}">${fNum(free)} ${free === 1 ? 'doos' : 'dozen'}</span><small>${free ? 'klap uit om te zien wat er staat · ' : ''}sleep een regel hierheen om hem vrij te houden</small><span class="ld-c" aria-hidden="true">${icon('back')}</span></summary>
      ${free ? `<ul class="ld-l">${over.map(freeLine).join('')}</ul>` : '<p class="small muted ld-e">Niets vrij: elke doos heeft een klant.</p>'}
    </details>`;
  return `<div class="nz ${head[0]}">${icon(head[1])}<div><p><b>${h(head[2])}</b></p>${allIn ? '' : '<p class="nz-sub">Nog niet alles is binnen: dit is volgens de papieren, tot alle zendingen zijn afgevinkt.</p>'}</div></div>
    <div class="vd-bar"><p class="small muted"><span class="vd-g">${icon('grip')}</span><span class="vd-h1">Pas een aantal meteen aan met − en +, of typ het. Sleep een plant naar een andere klant of naar de loods, of klik op de plant om hem te verplaatsen. Klik op de naam van een klant voor zijn hele bestelling.</span><span class="vd-h2">Tik op een klant voor zijn regels: − en + voor het aantal, sleep aan ${icon('grip')} naar een andere klant of de loods, of tik op de plant om hem te verplaatsen.</span></p>
      <span class="vd-a"><button type="button" class="btn btn-sm btn-line" data-act="print">${icon('file')}Lijst printen voor de hal</button>${anyJan ? '<button type="button" class="btn btn-sm btn-ghost" data-act="reset-all">Alles terug naar het voorstel</button>' : ''}</span></div>
    ${multi ? `<p class="vd-leg">${nrs.map(nr => { const r = ls.find(x => x.nummer === nr); return `<span><i class="cl-g">${h(r.regio)}</i>${h(bName(nr))} · ${fNum(sum(ls.filter(x => x.nummer === nr), x => x.avail))} dozen</span>`; }).join('')}</p>` : ''}
    <div class="vt">${rows.map(row).join('')}
      <div class="vr vr-new" data-drop="ander" role="note">${icon('plus')}<span><b>Andere klant</b> <small>sleep een regel hierheen voor een klant die hier niet staat</small></span></div></div>
    ${loods}
    ${d.eruit.length ? `<div class="outk"><h3 class="h3s">Eruit deze week</h3>${d.eruit.map(x => `<div class="outk-i"><span><b>${h(x.klant)}</b> <small>vroeg ${fNum(x.gevraagd)} dozen</small></span>
      <button type="button" class="btn btn-sm btn-line" data-act="reset" data-k="${x.klant_id}">Terugzetten</button></div>`).join('')}</div>` : ''}
    <div class="ok-row">${d.nagekeken ? `<span class="chip ok">${icon('check')}Nagekeken ${h(dayTime(d.nagekeken_op))}</span><button type="button" class="lnk small" data-act="nagekeken" data-terug="1">Weer openzetten</button>`
      : `<button type="button" class="btn btn-leaf" data-act="nagekeken"${too.length || !allIn ? ' disabled' : ''}>${icon('check')}Klopt, naar de pakbonnen</button>
        <span class="small muted">${too.length ? 'Eerst wat te veel verdeeld is aanpassen.' : allIn ? 'Daarna maak je de pakbonnen en facturen.' : 'Kan als alle zendingen binnen zijn.'}</span>`}</div>`;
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
// The week's slips in one place: make them, what each comes to, print them all, put them in Outlook. A click on a
// customer opens his slip on its own page (approve, the pdf, the mail, reopen).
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
      <p class="small muted">${ready.length || done.length ? `In euro${d.koers ? ` (1 € = $ ${fKoers(d.koers)})` : ''}, met het plantenpaspoort per soort en batch. ${how}` : h(why)}</p>
    </div>
    ${fix.length ? `<div class="warnbox wait">${icon('info')}<span>${fix.join(' ')} <a href="#/koppelingen?deel=pakbon">Invullen bij Koppelingen</a></span></div>` : ''}
    <ul class="mslips">${list.map(x => {
      const ok = x.status === 'akkoord', c = x.concept;
      return `<li><a href="#/pakbon/${x.klant_id}?maandag=${d.maandag}"><b>${h(x.klant)}</b></a><span class="mslips-a num">${amount(x)}</span>
        <span class="mslips-s">${ok ? `<span class="chip ok">${icon('check')}${h(x.pakbon.nummer)}</span>${c && c.status === 'verstuurd' ? `<span class="chip ok">${icon('mail')}verstuurd</span>` : c && c.status === 'in_outlook' ? `<span class="chip brass">${icon('mail')}in Outlook</span>` : `<a class="chip dash" href="/api/week/pakbonnen/${x.pakbon.id}/eml">${icon('out')}Open in Outlook</a>`}`
          : x.status === 'klaar' ? '<span class="chip info">klaar</span>' : `<span class="chip wait" title="${h(x.reden || '')}">${icon('clock')}wacht</span>`}</span></li>`;
    }).join('')}</ul>
    <div class="mslips-t"><span class="small">Samen <b>${fNum(sum(list, x => x.dozen))}</b> dozen · <b>${d.koers ? money(sum(list, x => x.totaal)) : '–'}</b> excl. btw</span>
      <span class="acts-row">${done.length ? `<a class="btn btn-sm btn-line" href="/api/week/weken/${d.maandag}/pakbonnen.pdf" target="_blank" rel="noopener">${icon('file')}Alles printen</a>` : ''}${outlook && toOutlook.length ? `<button type="button" class="btn btn-sm btn-line" data-act="outlook-all">${icon('mail')}${toOutlook.length} in Outlook zetten</button>` : ''}</span></div>`;
}

// ---------------------------------------------------------------- 5 Exact: every entry as Exact holds it
const XST = { ok: ['ok', 'Klopt'], verschil: ['bad', 'Verschil'], mist: ['bad', 'Mist in Exact'], open: ['wait', 'Nog niet in Exact'] };
function entry(y, kind, src) {
  const [t, w] = XST[y.status] || ['info', y.status];
  const cur = y.valuta, code = kind === 'verkoop' ? y.debiteur : y.crediteur, who = kind === 'verkoop' ? y.klant : y.leverancier;
  const wrong = y.status === 'verschil' || y.status === 'mist';
  return `<li class="xw-i t-${t}"><details${wrong ? ' open' : ''}>
    <summary><span class="xw-n"><b>${h(kind === 'verkoop' ? y.nummer : `Batch ${y.nummer}`)}</b><small>${h(who)}${code ? ` · ${kind === 'verkoop' ? 'debiteur' : 'crediteur'} ${h(code)}` : ''}</small></span>
      <span class="xw-b num">${money(kind === 'verkoop' ? y.totaal : y.bedrag, cur)}</span><span class="chip ${t}">${w}</span><span class="xw-c" aria-hidden="true">${icon('back')}</span></summary>
    <div class="xb">
      <dl class="xb-h"><div><dt>${kind === 'verkoop' ? 'Verkoopboeking' : 'Inkoopboeking'}</dt><dd>${y.exact?.nummer ? h(y.exact.nummer) : '<span class="faint">nog geen nummer</span>'}</dd></div>
        <div><dt>Dagboek</dt><dd>${h(y.dagboek || '–')}</dd></div>
        <div><dt>Datum</dt><dd>${dmy(y.exact?.datum || y.datum)}</dd></div>
        <div><dt>${kind === 'verkoop' ? 'Debiteur' : 'Crediteur'}</dt><dd>${code ? h(code) : '<span class="t-bad">geen nummer</span>'} ${h(who)}</dd></div>
        <div><dt>Uw referentie</dt><dd>${h(kind === 'verkoop' ? y.nummer : `Batch ${y.nummer}`)}</dd></div>
        <div><dt>Valuta</dt><dd>${cur}</dd></div></dl>
      <div class="tbwrap"><table class="tb xbt"><thead><tr><th>Grootboek</th><th>Omschrijving</th><th class="r">Aantal</th><th class="r">Prijs</th><th class="r">Bedrag</th><th>Btw-code</th><th>Kostendrager</th></tr></thead><tbody>
        ${y.regels.map(l => `<tr><td>${h(y.grootboek || '–')}</td><td>${h(l.omschrijving)}</td><td class="r num">${fNum(l.stuks)}</td><td class="r num">${unit(l.prijs, cur)}</td><td class="r num">${money(l.bedrag, cur)}</td><td>${y.btw_code ? h(y.btw_code) : '<span class="faint">–</span>'}</td><td><span class="kd">${h(l.kostendrager)}</span></td></tr>`).join('')}
      </tbody><tfoot>
        <tr><td colspan="4">Totaal${kind === 'verkoop' ? ' excl. btw' : ''}</td><td class="r num">${money(y.bedrag, cur)}</td><td colspan="2"></td></tr>
        ${kind === 'verkoop' ? `<tr><td colspan="4">Btw ${y.btw_pct ? `${y.btw_pct}%` : y.btw_soort === 'verlegd' ? 'verlegd (0%)' : '0%, uitvoer'}</td><td class="r num">${money(y.btw)}</td><td colspan="2"></td></tr>
        <tr class="xbt-t"><td colspan="4">Totaal</td><td class="r num">${money(y.totaal)}</td><td colspan="2"></td></tr>` : ''}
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
  if (y.status === 'open' || y.status === 'mist') a.push(`<button type="button" class="btn btn-sm btn-ghost" data-act="x-copy" ${k}>${icon('copy')}Kopieer regels</button>`);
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
      <p class="small muted">${ex.kan ? `Elke regel met het batchnummer als kostendrager. Hieronder zie je per boeking hoe hij in Exact komt, en daarna wat Exact teruggeeft.${later}` : `${h(ex.waarom || '')}${later}`}</p></div>`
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
    ${sec(`Facturen van week ${d.week}`, x.facturen, 'verkoop')}
    ${sec(`Inkooporders van week ${d.week}`, x.inkoop, 'inkoop')}
    ${done.length ? `<p class="acts-row"><a class="btn btn-line" href="/api/week/weken/${d.maandag}/exact.xlsx">${icon('db')}Excel voor Exact</a>
      ${open.length && !ex.kan ? `<button type="button" class="btn btn-ghost" data-act="exact-all">${icon('check')}Facturen met de hand in Exact gezet</button>` : ''}</p>
    <p class="small faint">De Excel heeft één regel per factuurregel, in euro: plantensoort, grootte, hoeveelheid, prijs per eenheid, plantenpaspoortnummer, klant en nog eens het plantenpaspoortnummer als kostendrager.</p>` : ''}`;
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
  const body = { koers: () => rate(d), binnen: () => arrivals(d), verdelen: () => board(d), pakbon: () => slipsStep(d, s, st), exact: () => exactStep(d, s, exactOf) };
  const early = d.vandaag < d.maandag;
  return `<div class="page wk monday">
    <div class="mon-top"><div><h1>Maandag</h1><p class="small muted">${early ? `Week ${d.week}: de dozen komen ${h(dLong(d.maandag))}. Je kunt alvast kijken.` : `Week ${d.week}, ${h(dLong(d.maandag))}.`}</p></div>
      <div class="acts">${weekNav('maandag', d.maandag)}</div></div>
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
async function moved(out, { r, van, naar, what, heropen = false }) {
  const n = out.verplaatst;
  toast(`${fNum(n)} ${n === 1 ? 'doos' : 'dozen'} ${what} naar ${naar ? nameOf(naar) : 'de loods'}.${heropen ? ' De pakbon is weer open: maak hem opnieuw bij stap 4.' : ''}`, {
    label: 'Ongedaan maken',
    run: () => move({ regel_id: r, van: naar, naar: van, dozen: n }).then(() => { toast('Teruggezet.'); opened.add('verdelen'); ctxRef.refresh(); }).catch(x => toast(x.message)),
  });
  opened.add('verdelen');
  await ctxRef.refresh();
}
// an approved slip opens again when Jan changes that customer; one in Exact or sent never (the server refuses those too)
const fixed = d => new Set((d.akkoord || []).filter(k => d.vastPakbon?.[k]?.hard));
const approvedIn = (d, ks) => [...new Set(ks.filter(Boolean))].filter(k => d.vastPakbon?.[k] && !d.vastPakbon[k].hard);
const reopenNote = d => (Object.values(d.vastPakbon || {}).some(x => !x.hard)
  ? '<p class="small faint" style="margin-top:8px">Kies je een klant waarvan de pakbon al akkoord is, dan gaat die pakbon weer open. Maak hem daarna opnieuw bij stap 4; het factuurnummer blijft.</p>' : '');
const optName = (d, x) => `${h(x.naam)}${x.plaats ? ` · ${h(x.plaats)}` : ''}${d.vastPakbon?.[x.id] ? ' · pakbon akkoord' : ''}`;
// asks once before a change reopens approved slips: true to go on (with "heropen"), false when Jan says no
const demoNote = (n, demo) => (demo ? `<p class="small muted">${n === 1 ? 'De factuur staat' : 'Ze staan'} ook in het demo-Exact; de desk haalt ${n === 1 ? 'hem' : 'ze'} daar weer uit. Zet ${n === 1 ? 'hem' : 'ze'} na stap 4 opnieuw in Exact (stap 5).</p>` : '');
function confirmReopen(ks) {
  const vp = last.vastPakbon || {}, list = ks.map(k => `${nameOf(k)} (${vp[k].nummer})`).join(' en ');
  return new Promise(resolve => {
    dialog({
      title: ks.length === 1 ? 'Deze pakbon is al gemaakt' : 'Deze pakbonnen zijn al gemaakt', ok: 'Heropenen en wijzigen',
      body: `<p>De pakbon en factuur van ${h(list)} ${ks.length === 1 ? 'is' : 'zijn'} al akkoord. Wijzig je dit, dan ${ks.length === 1 ? 'gaat hij' : 'gaan ze'} weer open en maak je ${ks.length === 1 ? 'hem' : 'ze'} daarna opnieuw bij stap 4. Het factuurnummer blijft hetzelfde.</p>${demoNote(ks.length, ks.some(k => vp[k].demoExact))}`,
      onOk: async () => resolve(true),
    });
    document.getElementById('dlg').addEventListener('close', () => resolve(false), { once: true });
  });
}
// before a change from the board: ask about approved slips; null means Jan said no (the board is drawn again)
async function reopenFirst(ks) {
  const soft = approvedIn(last, ks);
  if (!soft.length) return false;
  if (await confirmReopen(soft)) return true;
  opened.add('verdelen'); ctxRef.refresh();
  return null;
}
function moveDialog({ r, van, n, what }) {
  const d = last, locked = fixed(d);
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
      const heropen = approvedIn(d, [van, naar]).length > 0;
      const out = await move({ regel_id: r, van, naar, dozen: dz, heropen });
      await moved(out, { r, van, naar, what, heropen });
    },
  });
}

// A customer's order in one go: all his lines (or the ones Jan leaves ticked) to another customer or the loods. When he
// does not want them any more they also come off his order, so he does not show as short. Undo puts all of it back.
function orderDialog(k) {
  const d = last, locked = fixed(d), name = nameOf(k);
  const mine = lines(d).flatMap(r => r.verdeling.filter(v => v.klant_id === k && v.dozen > 0).map(v => ({ r, n: v.dozen })));
  if (!mine.length) { toast(`${name} krijgt deze week niets van wat er binnen is.`); return; }
  const total = sum(mine, x => x.n), multi = new Set(lines(d).map(r => r.nummer)).size > 1;
  const thisWeek = new Set([...d.klanten.map(x => x.klant_id), ...Object.keys(d.gevraagd || {}).map(Number)]);
  const opt = x => `<option value="${x.id}">${optName(d, x)}</option>`;
  const all = (d.alleKlanten || []).filter(x => x.id !== k && !locked.has(x.id));
  const week = all.filter(x => thisWeek.has(x.id)), rest = all.filter(x => !thisWeek.has(x.id));
  dialog({
    title: `Bestelling van ${name}`, ok: 'Verplaatsen',
    body: `<p class="small muted" style="margin-bottom:10px">Hij krijgt ${fNum(total)} ${total === 1 ? 'doos' : 'dozen'}. Wil hij ze niet meer, of moeten ze naar een ander? Kies waarheen, en vink uit wat hij wel houdt.</p>
      <label class="f">Naar<select name="naar"><option value="loods">De loods (vrij houden)</option>${week.length ? `<optgroup label="Klanten van deze week">${week.map(opt).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="Andere klanten">${rest.map(opt).join('')}</optgroup>` : ''}</select></label>
      <fieldset class="od"><legend>Wat gaat er weg</legend>${mine.map(({ r, n }) => `<label class="od-i"><input type="checkbox" name="r" value="${r.id}" checked><span><b>${fNum(n)}</b> ${h(r.product)} ${h(r.maat)}${multi ? ` <small>${h(r.regio)} · ${h(r.nummer)}</small>` : ''}</span></label>`).join('')}</fieldset>
      <label class="od-i od-af"><input type="checkbox" name="af" value="1" checked><span>Hij wil ze niet meer: ook van zijn bestelling af <small>Anders staat hij als tekort.</small></span></label>${reopenNote(d)}`,
    onOk: async (v, dlg) => {
      const ids = [...dlg.querySelectorAll('input[name="r"]:checked')].map(x => Number(x.value));
      if (!ids.length) throw new Error('Vink aan wat er weg moet.');
      const naar = v.naar === 'loods' ? null : Number(v.naar), af = !!dlg.querySelector('input[name="af"]:checked');
      const heropen = approvedIn(d, [k, naar]).length > 0;
      const out = await api('/week/verdeling/verplaats-veel', { method: 'POST', body: { van: k, naar, regels: ids.map(id => ({ regel_id: id })), afbestellen: af, heropen } });
      await movedMany(out, { van: k, naar, af, heropen });
    },
  });
}
async function movedMany(out, { van, naar, af, heropen = false }) {
  const n = out.verplaatst;
  toast(`${fNum(n)} ${n === 1 ? 'doos' : 'dozen'} van ${nameOf(van)} naar ${naar ? nameOf(naar) : 'de loods'}${af && out.bestelling.length ? ', en van zijn bestelling af' : ''}.${heropen ? ' De pakbon is weer open: maak hem opnieuw bij stap 4.' : ''}`, {
    label: 'Ongedaan maken',
    run: () => api('/week/verdeling/verplaats-veel', { method: 'POST', body: { van: naar, naar: van, regels: out.regels, herstel: out.bestelling } })
      .then(() => { toast('Teruggezet.'); opened.add('verdelen'); ctxRef.refresh(); }).catch(x => toast(x.message)),
  });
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
    dnd = { chip, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, on: false };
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
  if (drop && x.on && x.over) dropOn(x.chip, x.over).catch(e => { toast(e.message); ctxRef.refresh(); });
}
async function dropOn(chip, zone) {
  const r = Number(chip.dataset.r), van = Number(chip.dataset.k) || null, n = Number(chip.dataset.n), what = chip.dataset.what;
  if (zone.dataset.drop === 'ander') return moveDialog({ r, van, n, what });
  const naar = zone.dataset.drop === 'klant' ? Number(zone.dataset.k) : null;
  if (van === naar) return;
  // the line moves at once; the desk saves it and draws the hand-out again
  const list = naar ? zone.querySelector('.vk-l') : null;
  if (list) list.append(chip); else chip.remove();
  const heropen = await reopenFirst([van, naar]);
  if (heropen === null) return;
  const out = await move({ regel_id: r, van, naar, heropen });
  await moved(out, { r, van, naar, what, heropen });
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
  const n = Math.max(0, Math.round(Number(el.value) || 0));
  const heropen = await reopenFirst([Number(el.dataset.k)]);
  if (heropen === null) return;
  await api('/week/verdeling/aantal', { method: 'PUT', body: { regel_id: Number(el.dataset.r), klant_id: Number(el.dataset.k), dozen: n, heropen } }).then(() => toast(heropen ? 'Aangepast; de pakbon is weer open.' : 'Aangepast.')).catch(x => toast(x.message));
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
    toast(`${short(p.leverancier)} is binnen${regels.length ? `, ${regels.length} ${regels.length === 1 ? 'regel' : 'regels'} anders geteld` : ''}. Op het Overzicht staat hij op groen.`);
    ctx.refresh();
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
    const heropen = await reopenFirst([k]);
    if (heropen === null) return;
    el.disabled = true;
    await api('/week/verdeling/aantal', { method: 'PUT', body: { regel_id: r.id, klant_id: k, dozen: n, heropen } });
    if (heropen) toast(`De pakbon van ${nameOf(k)} is weer open. Maak hem opnieuw bij stap 4.`);
    opened.add('verdelen');
    await ctx.refresh();
    document.querySelector(`.cl[data-r="${r.id}"][data-k="${k}"] [data-act="sh"][data-d="${dir}"]:not(:disabled)`)?.focus({ preventScroll: true });
  },
  order: el => orderDialog(Number(el.dataset.k)),
  mv: el => { if (!justDragged()) moveDialog({ r: Number(el.dataset.r), van: Number(el.dataset.k) || null, n: Number(el.dataset.n), what: el.dataset.what }); },
  give: async (el, ctx) => {
    const r = Number(el.dataset.r), naar = Number(el.dataset.k), what = lines(last).find(x => x.id === r);
    const heropen = await reopenFirst([naar]);
    if (heropen === null) return;
    const out = await move({ regel_id: r, van: null, naar, dozen: Number(el.dataset.n), heropen });
    opened.add('loods');
    await moved(out, { r, van: null, naar, what: what ? `${what.product} ${what.maat}` : '', heropen });
  },
  reset: async (el, ctx) => {
    await api(`/week/weken/${last.maandag}/voorstel`, { method: 'POST', body: { klant_id: Number(el.dataset.k) } });
    opened.add('verdelen'); toast('Terug naar het voorstel van de desk.'); ctx.refresh();
  },
  'reset-all': (el, ctx) => dialog({
    title: 'Alles terug naar het voorstel?', ok: 'Terug naar het voorstel',
    body: '<p>Wat je deze week hebt versleept en aangepast, gaat terug naar het voorstel van de desk: wat elke klant vroeg, met de dozen die er zijn. Klanten met een pakbon die al akkoord is, blijven zoals ze zijn.</p>',
    onOk: async () => { await api(`/week/weken/${last.maandag}/voorstel`, { method: 'POST', body: {} }); opened.add('verdelen'); toast('Alles staat weer zoals de desk het voorstelde.'); ctx.refresh(); },
  }),
  nagekeken: async (el, ctx) => {
    await api(`/week/weken/${last.maandag}/nagekeken`, { method: 'POST', body: { terug: !!el.dataset.terug } });
    if (el.dataset.terug) opened.add('verdelen'); else { opened.delete('verdelen'); closed.delete('pakbon'); }
    toast(el.dataset.terug ? 'De verdeling staat weer open.' : 'Nagekeken. Nu de pakbonnen en facturen.');
    await ctx.refresh();
    if (!el.dataset.terug) document.getElementById('mon-pakbon')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  eruit: (el, ctx) => {
    const k = Number(el.dataset.k), again = approvedIn(last, [k]).length > 0;
    dialog({
      title: `${el.dataset.n} eruit deze week?`, ok: 'Eruit', danger: true,
      body: `<p>Hij krijgt deze week niets en er komt geen pakbon. Zijn dozen gaan naar wie meer vroeg, of blijven vrij in de loods. Je kunt hem terugzetten zolang de pakbonnen nog niet gemaakt zijn.</p>${again ? `<p>Zijn pakbon (${h(last.vastPakbon[k].nummer)}) was al akkoord; die gaat weer open.</p>` : ''}`,
      onOk: async () => { await api(`/week/weken/${last.maandag}/klant-eruit`, { method: 'POST', body: { klant_id: k, heropen: again } }); opened.add('verdelen'); toast(`${el.dataset.n} staat eruit.`); ctx.refresh(); },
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
  'outlook-all': async (el, ctx) => {
    el.disabled = true;
    const r = await api('/week/pakbonnen/outlook', { method: 'POST', body: { maandag: last.maandag } }).catch(x => { el.disabled = false; throw x; });
    opened.add('pakbon');
    toast(`${r.gezet} in Outlook gezet.${r.fouten.length ? ` ${r.fouten[0]}` : ''}`);
    ctx.refresh();
  },
  'x-copy': el => {
    const y = entryOf(el), verkoop = el.dataset.kind === 'verkoop';
    if (!y) return;
    const cur = verkoop ? 'EUR' : 'USD', nl = v => String(v ?? '').replace('.', ',');
    return copy([verkoop ? `Klant\t${y.klant}\t${y.debiteur || ''}` : `Leverancier\t${y.leverancier}\t${y.crediteur || ''}`, `${verkoop ? 'Factuur' : 'Batch'}\t${y.nummer}\t${y.datum || ''}`,
      `Omschrijving\tAantal\tPrijs ${cur}\tBedrag ${cur}\tKostendrager`, ...y.regels.map(l => [l.omschrijving, l.stuks, nl(l.prijs), nl(l.bedrag), l.kostendrager].join('\t'))].join('\n'));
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
