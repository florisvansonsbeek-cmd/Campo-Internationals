// One customer's packing slip and invoice (one number), with one plant passport for the whole delivery on the packing slip: the papers as the customer sees them, what Jan
// does next (approve, the pdf, the mail, reopen) and the buttons for that. It is shown on one page only, the slip itself
// (#/pakbon/klant, under Maandag step 4). Whether it is in Exact shows here too; putting it in is Maandag step 5.
import { api, h, icon, fNum, toast, dialog } from './core.js';
import { dayTime, fKoers, fEur2, fUsdUnit, passportHtml } from './wk.js';

export const VAT = { nl: 'Btw 9%', verlegd: 'Btw verlegd', export: 'Export' };

// the state of a slip in chips: waiting, ready, or approved with the mail (whether it is in Exact has its own line)
export function slipStatus(s) {
  if (s.status === 'wacht') return `<span class="chip wait" title="${h(s.reden || '')}">${icon('clock')}Wacht</span>`;
  if (s.status === 'klaar') return '<span class="chip info">Klaar voor akkoord</span>';
  const c = s.concept, out = [`<span class="chip ok">${icon('check')}${h(s.pakbon.nummer)}</span>`];
  if (s.gewijzigd) out.push('<span class="chip bad">Verdeling gewijzigd</span>');
  out.push(c && c.status === 'verstuurd' ? `<span class="chip ok">${icon('mail')}Verstuurd</span>` : c && c.status === 'in_outlook' ? `<span class="chip brass">${icon('mail')}In Outlook</span>` : `<span class="chip dash">${icon('mail')}Concept</span>`);
  return out.join('');
}

// The packing slip and the invoice as the customer gets them, on Jan's own paper (the same as the pdf): the letterhead,
// the customer in the window, Campo's details on the right, the fields, the lines, one plant passport for the whole
// delivery on the packing slip and the foot. Never the number of boxes, never the dollar rate.
const dmy = s => (s ? String(s).slice(0, 10).split('-').reverse().join('-') : '');
const unitEur = v => (v == null ? '–' : `€ ${new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(v))}`);
function janPaper(x, soort) {
  const co = x.bedrijf || {}, slip = soort === 'pakbon', later = 'volgt bij akkoord';
  const meta = slip
    ? [['Pakbonnummer', x.nummer || later], ['Ordernummer', x.ordernummer || later], ['Orderdatum', dmy(x.orderdatum)], ['Afleverdatum', dmy(x.afleverdatum || x.datum)], ['Pagina', '1 / 1']]
    : [['Factuurnummer', x.nummer || later], ['Factuurdatum', dmy(x.datum)], ['Vervaldatum', dmy(x.vervaldatum)], ['Ordernummer', x.ordernummer || later],
      ...(x.klant.exact_code ? [['Klantnummer', x.klant.exact_code]] : []), ...(x.klant.btw_nummer && x.btw_soort === 'verlegd' ? [['Uw btw-nummer', x.klant.btw_nummer]] : []), ['Pagina', '1 / 1']];
  const nrs = [['Tel', co.telefoon], ['Fax', co.fax], ['E-mail', co.email], ['Website', co.website], ['Bank', co.bank], ['IBAN', co.iban], ['BIC', co.bic], ['KvK', co.kvk], ['BTW nr.', co.btw]].filter(([, v]) => v);
  const to = [x.klant.adres, [x.klant.postcode, x.klant.plaats].filter(Boolean).join(' '), x.klant.landnaam].filter(Boolean);
  const order = h(x.ordernummer || '');
  const rows = x.regels.map((r, i) => `<tr><td>${order}</td><td class="c">${r.regelnr || i + 1}</td><td title="${h(r.omschrijving)}">${h(r.omschrijving)}</td>${slip ? `<td class="r">${fNum(r.stuks)}</td>`
    : `<td class="r">${fNum(r.stuks)}</td><td class="r" title="${fUsdUnit(r.prijs_usd)} / ${fKoers(x.koers)}">${unitEur(r.prijs_eur)}</td><td class="r">${r.bedrag == null ? '–' : fEur2(r.bedrag)}</td>`}</tr>`).join('');
  const sums = slip ? '' : `<dl class="jp-sum"><dt${x.btw_pct > 0 ? '' : ' class="b"'}>Totaal excl. btw</dt><dd${x.btw_pct > 0 ? '' : ' class="b"'}>${x.koers ? fEur2(x.totaal) : '–'}</dd>
      ${x.btw_pct > 0 ? `<dt>Btw ${fNum(x.btw_pct)}%</dt><dd>${x.koers ? fEur2(x.btw_bedrag) : '–'}</dd><dt class="b">Totaal incl. btw</dt><dd class="b">${x.koers ? fEur2(x.totaal_incl) : '–'}</dd>`
        : `<dd class="n">${x.btw_soort === 'export' ? 'Uitvoer buiten de EU: 0% btw.' : 'Btw verlegd: intracommunautaire levering.'}</dd>`}</dl>
    <p class="jp-pay">Graag betalen binnen ${x.betaaltermijn || 14} dagen${co.iban ? ` op ${h(co.iban)}` : ''}, onder vermelding van ${h(x.nummer || 'het factuurnummer')}.</p>`;
  return `<article class="paper jp" aria-label="${slip ? 'Pakbon' : 'Factuur'}">
    <div class="jp-kop"><img src="/desk/img/campo-kop.jpg" alt="Campo International B.V." width="1241" height="237"></div>
    <div class="jp-top">
      <p class="jp-to"><b>${h(x.klant.naam)}</b>${to.map(l => `<br>${h(l)}`).join('')}</p>
      <div class="jp-co"><p>${h(co.straat || '')}<br>${h(co.postcode || '')}&nbsp; ${h(co.plaats || '')}<br>${h(co.land || '')}</p>
        <dl>${nrs.map(([l, v]) => `<dt>${l}</dt><dd>${h(v)}</dd>`).join('')}</dl></div>
    </div>
    <div class="jp-head"><dl>${meta.map(([l, v]) => `<dt>${l}</dt><dd>${h(v)}</dd>`).join('')}</dl><h3>${slip ? 'Pakbon' : 'Factuur'}</h3></div>
    <div class="tbwrap"><table class="jp-t ${slip ? 'is-slip' : 'is-inv'}"><thead><tr><th>Ordernummer</th><th class="c">Regel</th><th>Omschrijving</th>${slip ? '<th class="r">Aantal<br>geleverd</th>' : '<th class="r">Aantal</th><th class="r">Prijs</th><th class="r">Bedrag</th>'}</tr></thead>
      <tbody>${rows}</tbody></table></div>
    ${sums}
    ${slip && x.paspoort && x.paspoorten.length ? `<div class="jp-pp">${passportHtml(x.paspoort, x.ppLocal ?? 'Plantenpaspoort')}</div>` : ''}
    <footer class="jp-foot"><span>GOEDEREN GELEVERD ONDER ONZE ALGEMENE VOORWAARDEN</span><b>EU Kwaliteit - NL</b>${co.naktuinbouw ? `<b>Naktuinbouw ${h(co.naktuinbouw)}</b>` : ''}</footer>
  </article>`;
}
export function slipPaper(x) {
  return `<div class="jp-two">${janPaper(x, 'pakbon')}${janPaper(x, 'factuur')}</div>`;
}

// what Jan does with it: approve; then the pdf, the mail, Exact; or reopen
export function slipNext(x) {
  const s = x.pakbon, c = x.concept, ok = x.status === 'akkoord', k = x.klant_id, m = x.maandag;
  if (!ok) {
    return `<button type="button" class="btn btn-leaf" data-act="slip-approve" data-k="${k}" data-m="${m}"${x.status === 'klaar' ? '' : ' disabled'}>${icon('check')}Akkoord</button>
      <p class="small faint">${x.status === 'wacht' && x.reden ? `${h(x.reden)} ` : ''}Bij akkoord krijgt hij een factuurnummer en staat de mail met de pdf klaar${x.email ? ` voor ${h(x.email)}` : ''}.</p>
      <p><a class="lnk small" href="#/maandag?maandag=${m}&deel=verdelen">Verdeling aanpassen</a></p>`;
  }
  const outlook = x.outlook && x.outlook.doel;
  return `<p class="st-chips">${slipStatus({ status: 'akkoord', pakbon: s, concept: c, gewijzigd: x.gewijzigd })}</p>
    ${x.gewijzigd ? `<p class="small" style="color:var(--warn)">De verdeling is gewijzigd na het akkoord. Heropen de pakbon en geef opnieuw akkoord.</p>` : ''}
    <p><a class="btn btn-line" href="/api/week/pakbonnen/${s.id}/pdf" target="_blank" rel="noopener">${icon('file')}Pdf openen of printen</a></p>
    <h3 class="mini-h">Mail aan ${h(x.email || 'onbekend')}</h3>
    ${!x.email ? '<p class="small" style="color:var(--warn)">Er staat geen mailadres bij deze klant. Vul het in bij de klant.</p>' : ''}
    <p class="acts-row">${c && c.status !== 'verstuurd' ? `${outlook ? `<button type="button" class="btn btn-sm btn-leaf" data-act="slip-outlook" data-id="${s.id}"${x.email ? '' : ' disabled'}>${icon('mail')}${c.status === 'in_outlook' ? 'Opnieuw in Outlook' : 'In Outlook zetten'}</button>` : ''}
      <a class="btn btn-sm ${outlook ? 'btn-line' : 'btn-leaf'}" href="/api/week/pakbonnen/${s.id}/eml">${icon('out')}Open in Outlook</a>
      <button type="button" class="btn btn-sm btn-ghost" data-act="slip-paper" data-id="${s.id}">Met de goederen meegegeven</button>` : c && c.status === 'verstuurd' ? `<span class="chip ok">${icon('check')}Verstuurd ${h(dayTime(c.verstuurd_op))}</span>` : ''}</p>
    ${c && c.status !== 'verstuurd' && !outlook ? '<p class="small faint">Open in Outlook geeft een nieuwe mail met de pdf erbij; jij drukt op verzenden. Met Outlook gekoppeld (Koppelingen) staan ze allemaal tegelijk bij Concepten.</p>' : ''}
    <h3 class="mini-h">Exact</h3>
    <p class="acts-row">${s.exact === 'in_exact' ? `<span class="chip ok">${icon('check')}Staat in Exact</span>` : '<span class="chip dash">Nog niet in Exact</span>'}
      <a class="lnk small" href="#/maandag?maandag=${m}&deel=exact">${s.exact === 'in_exact' ? 'De boeking bij Maandag, stap 5' : 'In Exact zetten bij Maandag, stap 5'}</a></p>
    <p><button type="button" class="lnk small" data-act="slip-reopen" data-id="${s.id}">Pakbon heropenen</button></p>`;
}

// the buttons above
export function slipActions() {
  return {
    'slip-approve': async (el, ctx) => {
      el.disabled = true;
      const r = await api('/week/pakbonnen/akkoord', { method: 'POST', body: { maandag: el.dataset.m, klant_ids: [Number(el.dataset.k)] } }).catch(e => { el.disabled = false; throw e; });
      toast(`Pakbon ${r.nummers[0]} akkoord.${r.outlook ? ' Staat in Outlook.' : ''}`);
      ctx.refresh();
    },
    'slip-outlook': async (el, ctx) => {
      el.disabled = true;
      const r = await api('/week/pakbonnen/outlook', { method: 'POST', body: { ids: [Number(el.dataset.id)] } }).catch(x => { toast(x.message); el.disabled = false; throw x; });
      toast(r.gezet ? 'Staat in Outlook bij Concepten.' : r.fouten[0] || 'Niet gelukt.');
      ctx.refresh();
    },
    'slip-paper': async (el, ctx) => { await api(`/week/pakbonnen/${el.dataset.id}/papier`, { method: 'POST', body: {} }); toast('Genoteerd: met de goederen meegegeven.'); ctx.refresh(); },
    'slip-reopen': (el, ctx) => dialog({
      title: 'Pakbon heropenen', ok: 'Heropenen', danger: true,
      body: '<p>Het factuurnummer blijft. Het concept in Outlook gaat weg; na een nieuw akkoord komt er een nieuw concept.</p>',
      onOk: async () => { await api(`/week/pakbonnen/${el.dataset.id}/heropen`, { method: 'POST', body: {} }); toast('Heropend.'); ctx.refresh(); },
    }),
  };
}
