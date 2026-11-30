// Bestellen en relaties, in one sheet. On top what has no destination yet this week, per plant over all shipments, with
// behind every plant who to offer it to: who misses it first, then who asked for it this week, then who bought it most
// in ten weeks. "Geef" puts the boxes with that customer in Verdelen at once (and the arrow there takes it back); with
// Verdelen on the lock nothing moves. Below: the best deals on offer, per supplier the risk at arrival this week next to
// his score, and how the plant prices move. Each part links to its own page in the slider for all of it.
import { api, h, icon, fNum, fEur, toast, dialog } from '../core.js';
import { fUsdUnit, regio } from '../wk.js';
import { spark2 } from './relaties.js';

let D = null;
const pct = v => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v * 100).toFixed(1).replace('.', ',')}%`);
const pts = v => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v * 100).toFixed(1).replace('.', ',')} punt`);
const tone = v => (v == null || Math.abs(v) < 0.005 ? '' : v > 0 ? 'up' : 'down');
const doos = n => `${fNum(n)} ${n === 1 ? 'doos' : 'dozen'}`;
const tel = t => String(t || '').replace(/[^\d+]/g, '');

// ---------------------------------------------------------------- what has no destination, and for whom
function freeRow(x, shut) {
  const v = x.voorstel[0];
  const many = x.zendingen.length > 1;
  const where = x.zendingen.map(z => `<span class="nw">${h(z.nummer)} ${h(z.leverancier.replace(/\s+(S\.A\.|S\.R\.L\.|Ltda\.?)$/i, ''))}${many ? ` · <b>${fNum(z.rest)}</b>` : ''} · <small class="${z.binnen ? 't-ok' : 't-wait'}">${z.binnen ? 'in de loods' : 'komt nog'}</small></span>`).join('');
  const opts = x.voorstel.map((c, i) => `<option value="${c.klant_id}" data-n="${Math.min(c.dozen || x.dozen, x.dozen)}" data-naam="${h(c.klant)}" data-tel="${h(tel(c.telefoon))}" data-ak="${c.akkoord ? 1 : ''}"${i ? '' : ' selected'}>${h(c.klant)} · ${h(c.reden)}${c.akkoord ? ' · pakbon akkoord' : ''}</option>`).join('');
  const off = shut ? ' disabled' : '';
  const who = `<select id="bl-k${x.product_id}" data-blad-k data-p="${x.product_id}"${off} aria-label="${h(`Aan wie: ${x.plant}`)}">${opts}<option value="ander" data-n="${x.dozen}">Andere klant…</option></select>`;
  return `<tr data-row data-p="${x.product_id}" data-plant="${h(x.plant)}" data-max="${x.dozen}">
    <th scope="row"><b>${h(x.plant)}</b>${x.soort ? `<small>${h(x.soort)}</small>` : ''}</th>
    <td class="bl-n"><b>${fNum(x.dozen)}</b><small>${x.dozen === 1 ? 'doos' : 'dozen'}${x.waarde_eur ? ` · ${fEur(x.waarde_eur)}` : ''}</small></td>
    <td class="bl-w">${where}</td>
    <td class="bl-v">${v ? `<span class="bl-vk">${who}<a class="bl-tel" href="tel:${h(tel(v.telefoon))}"${v.telefoon ? '' : ' hidden'} title="${h(`Bel ${v.klant}`)}" aria-label="${h(`Bel ${v.klant}`)}">${icon('phone')}</a></span>`
      : `<span class="small muted">Niemand vroeg of kocht dit de laatste tien weken.</span> <span class="bl-vk">${who}</span>`}</td>
    <td class="bl-g"><input type="number" inputmode="numeric" min="1" max="${x.dozen}" value="${v ? Math.min(v.dozen || x.dozen, x.dozen) : x.dozen}" data-blad-n aria-label="${h(`Dozen ${x.plant}`)}"${off}><button type="button" class="btn btn-sm btn-leaf" data-act="blad-geef" data-p="${x.product_id}"${off}>Geef</button></td>
  </tr>`;
}
function freePart(d) {
  const shut = d.slot?.dicht, n = d.vrij.reduce((t, x) => t + x.dozen, 0), eur = d.vrij.reduce((t, x) => t + (x.waarde_eur || 0), 0);
  if (!d.vrij.length) return `<section class="bl-s"><h3 class="part-s">Zonder bestemming</h3><div class="nz ok">${icon('check')}<div><p><b>Week ${d.week}: elke doos heeft een klant.</b></p></div></div></section>`;
  return `<section class="bl-s" id="bl-vrij">
    <div class="bl-h"><h3 class="part-s">Zonder bestemming</h3><p class="small muted">Week ${d.week}: ${doos(n)}${eur ? `, samen ${fEur(eur)} op de lijstprijs` : ''}. Achter elke plant aan wie je hem geeft; "Geef" zet hem meteen bij die klant in Verdelen.</p></div>
    ${shut ? `<p class="bl-lock">${icon('lock')}<span>Verdelen staat op slot, dus hier gaat niets weg. <a href="#/maandag?deel=verdelen">Open het slot bij Verdelen</a> om dozen te geven.</span></p>` : ''}
    <table class="bl-t bl-free"><thead><tr><th scope="col">Plant</th><th scope="col">Vrij</th><th scope="col">Waar</th><th scope="col">Voorstel</th><th scope="col"><span class="sr">Geven</span></th></tr></thead>
      <tbody>${d.vrij.map(x => freeRow(x, shut)).join('')}</tbody></table>
    <p class="small faint">Eerst wie de plant mist, dan wie hem deze week vroeg, dan wie hem de laatste tien weken het meest kocht. Spijt? De pijl ← bovenaan <a href="#/maandag?deel=verdelen">Verdelen</a> zet het terug.</p>
  </section>`;
}

// ---------------------------------------------------------------- the best deals on offer
function dealsPart(d) {
  const x = d.deals;
  const row = o => `<li class="bl-d${o.goed ? ' is-goed' : ''}">
      <div class="bl-dw"><b>${fNum(o.dozen)} dz ${h(o.product)}</b><small><a href="#/leverancier/${o.leverancier_id}">${h(o.leverancier)}</a> ${regio(o.regio)} · ${fUsdUnit(o.prijs_usd)}${o.normaal_usd > o.prijs_usd ? ` <s title="Normale inkoopprijs">${fUsdUnit(o.normaal_usd)}</s>` : ''}</small></div>
      <div class="bl-dm">${o.kopers ? `<b>${fEur(o.marge_eur)}</b><small>marge${o.marge_pct != null ? ` · ${Math.round(o.marge_pct * 100)}%` : ''}</small>` : '<b>–</b><small>geen koper</small>'}</div>
      <small class="bl-dk">${o.status === 'genomen' ? `<span class="t-ok">${icon('check')}aangenomen</span> · ` : ''}${o.kopers ? `${fNum(o.kopers)} ${o.kopers === 1 ? 'vaste koper' : 'vaste kopers'}` : 'nog geen vaste koper'}${o.rest ? ` · ${doos(o.rest)} zonder koper` : ''}</small>
    </li>`;
  return `<section class="bl-s" id="bl-deals">
    <div class="bl-h"><h3 class="part-s">Beste deals</h3><p class="small muted">Aanbod van leveranciers voor week ${x.week}, de meeste marge eerst${x.open ? `: ${fNum(x.open)} open, samen ${fEur(x.marge)} marge` : ''}.</p></div>
    ${x.lijst.length ? `<ol class="bl-deals">${x.lijst.map(row).join('')}</ol>` : `<p class="small muted">Nog geen aanbod voor week ${x.week}. Kreeg je er een via mail of WhatsApp? Noteer het bij Deals.</p>`}
    <p class="bl-more"><a href="#/handel?deel=deals">Alle deals, met de kopers en "Deal rond"</a></p>
  </section>`;
}

// ---------------------------------------------------------------- the suppliers: risk at arrival and their score
const LIGHT = { rood: ['bad', 'In gevaar'], oranje: ['wait', 'Let op'], groen: ['ok', 'Op schema'], binnen: ['ok', 'Binnen'] };
function supplierPart(d) {
  const row = s => {
    const z = s.zending, l = z && LIGHT[z.licht];
    const risk = !z ? '<span class="small muted">Deze week geen zending.</span>'
      : !l ? `<span class="bl-r"><i class="dot"></i><span><b>Nog niet besteld</b></span></span>`
        : `<span class="bl-r t-${l[0]}"><i class="dot"></i><span><b>${l[1]}</b><small>${h(z.kop)}</small>${z.redenen.filter(t => t !== z.kop).map(t => `<small>${h(t)}</small>`).join('')}</span></span>`;
    const tn = s.score == null ? '' : s.score >= 80 ? 'ok' : s.score >= 55 ? 'wait' : 'bad';
    return `<tr>
      <th scope="row"><a href="#/leverancier/${s.id}"><b>${h(s.naam)}</b></a><small>${regio(s.regio)}${s.optijd ? ` ${h(s.optijd)}` : ''}</small></th>
      <td>${z ? `<b>${h(z.nummer)}</b> · ${doos(z.dozen)}${z.aankomst ? `<small>in de loods ${h(z.aankomst)}</small>` : ''}` : '–'}</td>
      <td>${risk}</td>
      <td class="bl-sc">${s.score != null ? `<b class="scn t-${tn}">${s.score}</b><small>${h(s.label)}${s.zwakst ? ` · zwakst: ${h(s.zwakst.naam.toLowerCase())} (${s.zwakst.score})` : ''}</small>` : `<small class="muted">${h(s.label || 'nog te weinig gegevens')}</small>`}</td>
    </tr>`;
  };
  return `<section class="bl-s" id="bl-lev">
    <div class="bl-h"><h3 class="part-s">Leveranciers: risico bij ontvangst en score</h3><p class="small muted">Per leverancier zijn zending van week ${d.week} en wat de aankomst bedreigt (weer, stormen, meldingen, papieren), naast zijn score over een half jaar.</p></div>
    ${d.leveranciers.length ? `<table class="bl-t bl-lev"><thead><tr><th scope="col">Leverancier</th><th scope="col">Deze week</th><th scope="col">Risico bij ontvangst</th><th scope="col">Score</th></tr></thead>
      <tbody>${d.leveranciers.map(row).join('')}</tbody></table>` : '<p class="small muted">Nog geen leveranciers.</p>'}
    <p class="bl-more"><a href="#/handel?deel=vervoer">Vervoer en meldingen</a><a href="#/handel?deel=leveranciers">Leveranciers onder de loep</a></p>
  </section>`;
}

// ---------------------------------------------------------------- the plant prices
function pricePart(d) {
  const p = d.planten;
  if (!p) return '';
  const row = x => `<tr>
      <th scope="row"><b>${h(x.plant)}</b>${x.tip ? `<small>${h(x.tip)}</small>` : ''}</th>
      <td class="bl-p">${fUsdUnit(x.inkoop)}<small class="${tone(x.d_inkoop) === 'up' ? 't-wait' : tone(x.d_inkoop) === 'down' ? 't-ok' : 'muted'}">${pct(x.d_inkoop)}</small></td>
      <td class="bl-p">${fUsdUnit(x.verkoop)}<small class="${tone(x.d_verkoop) === 'up' ? 't-ok' : tone(x.d_verkoop) === 'down' ? 't-wait' : 'muted'}">${pct(x.d_verkoop)}</small></td>
      <td class="bl-p">${x.marge == null ? '–' : `${Math.round(x.marge * 100)}%`}<small class="${x.d_marge == null || Math.abs(x.d_marge) < 0.005 ? 'muted' : x.d_marge > 0 ? 't-ok' : 't-wait'}">${pts(x.d_marge)}</small></td>
      <td class="bl-sp">${spark2(x.reeks.inkoop, x.reeks.verkoop)}</td>
    </tr>`;
  return `<section class="bl-s" id="bl-prijs">
    <div class="bl-h"><h3 class="part-s">Prijsschommelingen</h3><p class="small muted">Dezelfde mand planten over een jaar: inkoop <b class="${tone(p.inkoop) === 'up' ? 't-wait' : ''}">${pct(p.inkoop)}</b>, verkoop <b>${pct(p.verkoop)}</b>. Hieronder de planten die het meest bewogen: per stuk nu (laatste 4 weken) en het verschil met 13 weken eerder.</p></div>
    ${p.lijst.length ? `<table class="bl-t bl-pr"><thead><tr><th scope="col">Plant</th><th scope="col">Inkoop</th><th scope="col">Verkoop</th><th scope="col">Marge</th><th scope="col">Half jaar <span class="bl-key"><i class="k-v"></i>verkoop <i class="k-i"></i>inkoop</span></th></tr></thead>
      <tbody>${p.lijst.map(row).join('')}</tbody></table>` : '<p class="small muted">Nog te weinig weken om te vergelijken.</p>'}
    <p class="bl-more"><a href="#/handel?deel=planten">Alle planten en hun prijzen</a></p>
  </section>`;
}

export async function render() {
  D = await api('/week/blad');
  return `<div class="part-h"><div><h2>In één blad</h2><p>Wat zonder bestemming staat en aan wie je het geeft, de beste deals, je leveranciers met hun risico en score, en hoe de prijzen bewegen.</p></div></div>
    ${freePart(D)}${dealsPart(D)}${supplierPart(D)}${pricePart(D)}`;
}

// ---------------------------------------------------------------- giving the boxes
async function give(pid, k, n, name, ak, ctx) {
  const x = D.vrij.find(v => v.product_id === pid);
  try {
    const out = await api('/week/verdeling/geef', { method: 'POST', body: { maandag: D.maandag, product_id: pid, klant_id: k, dozen: n } });
    const undo = out.stap ? { label: 'Ongedaan maken', run: () => api(`/week/weken/${D.maandag}/terug`, { method: 'POST', body: { stap: out.stap } }).then(() => { toast('Teruggezet.'); ctx.refresh(); }).catch(e => toast(e.message)) } : null;
    toast(`${doos(out.verplaatst)} ${x?.plant || ''} naar ${name}; dat staat nu ook in Verdelen.${ak ? ` De pakbon van ${name} staat weer open: maak hem opnieuw bij stap 4.` : ''}`, undo);
  } catch (e) { toast(e.message); }
  await ctx.refresh();
}
export const actions = {
  'blad-geef': async (el, ctx) => {
    const row = el.closest('[data-row]'), pid = Number(el.dataset.p), sel = row.querySelector('select[data-blad-k]');
    const n = Math.round(Number(row.querySelector('input[data-blad-n]').value)), max = Number(row.dataset.max);
    if (!(n >= 1 && n <= max)) { toast(`Kies 1 tot ${max} dozen.`); return; }
    if (sel.value === 'ander') return other(row, ctx);
    const o = sel.selectedOptions[0];
    el.disabled = true;
    await give(pid, Number(sel.value), n, o.dataset.naam, !!o.dataset.ak, ctx);
  },
};
// a customer who is not among the proposals
function other(row, ctx) {
  const pid = Number(row.dataset.p), max = Number(row.dataset.max);
  dialog({
    title: `${row.dataset.plant}: aan wie?`, ok: 'Geven',
    body: `<label class="f">Klant<select name="k" required><option value="">Kies een klant</option>${D.klanten.map(k => `<option value="${k.id}">${h(k.naam)}${k.plaats ? ` · ${h(k.plaats)}` : ''}</option>`).join('')}</select></label>
      <label class="f">Dozen<input type="number" name="n" inputmode="numeric" min="1" max="${max}" value="${max}" required></label>`,
    onOk: async v => {
      const k = Number(v.k), n = Math.round(Number(v.n));
      if (!k) throw new Error('Kies een klant.');
      if (!(n >= 1 && n <= max)) throw new Error(`Kies 1 tot ${max} dozen.`);
      const name = D.klanten.find(x => x.id === k)?.naam || 'de klant';
      await give(pid, k, n, name, (D.akkoord || []).includes(k), ctx);
    },
  });
}
// another customer chosen: his number of boxes and his phone
export function onChange(e) {
  const sel = e.target.closest?.('select[data-blad-k]');
  if (!sel) return false;
  const row = sel.closest('[data-row]'), o = sel.selectedOptions[0], inp = row.querySelector('input[data-blad-n]'), a = row.querySelector('.bl-tel');
  if (o?.dataset.n) inp.value = Math.min(Number(o.dataset.n), Number(row.dataset.max));
  if (a) { a.hidden = !o?.dataset.tel; if (o?.dataset.tel) { a.href = `tel:${o.dataset.tel}`; a.title = `Bel ${o.dataset.naam}`; a.setAttribute('aria-label', `Bel ${o.dataset.naam}`); } }
  return true;
}
