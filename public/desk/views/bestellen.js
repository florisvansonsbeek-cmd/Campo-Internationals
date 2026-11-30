// Three parts of Bestellen en relaties. Bestellen (Tuesday): what customers asked on the phone, added up per product, and
// the order per supplier; Jan sends the order himself, and one click makes the shipments with their batch numbers.
// Deals: an offer from a supplier or boxes without a buyer, each matched one to one with regular buyers. Nieuwe klanten:
// where the numbers say to look, and the people Jan could approach.
import { api, h, icon, fNum, fEur, toast, copy, dialog, field, waLink } from '../core.js';
import { weekNav, dLong, dayTime, zn, regio, stageChip, spanishLine, fUsdUnit, fUsd } from '../wk.js';

let last = null, D = null, KN = null;
const pct = v => (v == null ? '–' : `${Math.round(v * 100)}%`);

// ---------------------------------------------------------------- good deals: every box already has a buyer
function buyer(k, act, data) {
  return `<li><span class="by"><a href="#/klant/${k.klant_id}"><b>${h(k.klant)}</b></a><small>${h(k.plaats || '')}${k.land ? `, ${h(k.land)}` : ''}${k.gewoon ? ` · neemt meestal ${fNum(k.gewoon)}` : ''}${k.weken ? ` · ${fNum(k.weken)} van 13 weken` : ''}${k.al ? ` · heeft nu ${fNum(k.al)}` : ''}${k.betaaltLaat ? ' · <b class="late">betaalt laat</b>' : ''}</small></span>
    ${k.genoteerd ? `<span class="chip ok">${icon('check')}${fNum(k.dozen)} genoteerd</span><button type="button" class="lnk small" data-act="deal-undo" ${data}>terug</button>`
      : `<span class="bn"><input type="number" min="1" max="999" value="${k.dozen}" ${data.replace(/data-/g, 'data-n-')} aria-label="Dozen voor ${h(k.klant)}"><small>dz</small></span>
        ${k.telefoon ? `<a class="btn btn-sm btn-ghost" href="tel:${h(String(k.telefoon).replace(/\s/g, ''))}" title="${h(k.telefoon)}">${icon('phone')}<span class="sr">Bel ${h(k.klant)}</span></a>` : ''}
        <button type="button" class="btn btn-sm btn-leaf" data-act="${act}" ${data}>${icon('check')}Deal rond</button>`}</li>`;
}
function acceptText(x) {
  const first = (x.lev_contact || '').split(' ')[0], n = x.genoteerd || x.dozen - x.rest || x.dozen;
  return `Hola${first ? ` ${first}` : ''},\n\nTomamos ${n} cajas de ${spanishLine({ soort: x.soort_plant, naam: x.product, maat: x.maat })} a US$ ${String(x.prijs_usd).replace('.', ',')} para la semana ${D.week}. Por favor inclúyanlas en el envío.\n\nSaludos,\nJan\nCampo International`;
}
function offerCard(x) {
  const data = k => `data-id="${x.id}" data-k="${k.klant_id}"`;
  const take = x.status === 'open' ? `<button type="button" class="btn btn-sm btn-leaf" data-act="deal-take" data-id="${x.id}">${icon('check')}Aanbod aangenomen</button><button type="button" class="btn btn-sm btn-ghost" data-act="deal-skip" data-id="${x.id}">Niet nu</button>`
    : x.status === 'genomen' ? `<span class="chip ok">${icon('check')}Aangenomen${x.genomen_dozen ? `: ${fNum(x.genomen_dozen)} dozen` : ''}</span><button type="button" class="lnk small" data-act="deal-open" data-id="${x.id}">terug</button>`
      : `<span class="chip">Niet genomen</span><button type="button" class="lnk small" data-act="deal-open" data-id="${x.id}">terug</button>`;
  return `<article class="deal${x.goed ? ' is-goed' : ''} st-${h(x.status)}" id="deal${x.id}">
    <header><div><b>${fNum(x.dozen)} dozen ${h(x.product)} ${h(x.maat)}</b><small>aanbod van <a href="#/leverancier/${x.leverancier_id}">${h(x.leverancier)}</a> ${regio(x.regio)} · ${h(dayTime(x.ontvangen))}</small></div>
      <div class="deal-m">${x.kopers.length ? `<b>${fEur(x.marge_eur)}</b><small>marge${x.marge_pct != null ? ` · ${pct(x.marge_pct)}` : ''}</small>` : '<b>–</b><small>geen koper</small>'}</div></header>
    <p class="deal-p">${fUsdUnit(x.prijs_usd)} per stuk${x.normaal_usd > x.prijs_usd ? ` <s title="Normale inkoopprijs">${fUsdUnit(x.normaal_usd)}</s>` : ''} · ${fNum(x.dozen * x.per_doos)} stuks${x.voordeel_usd ? ` · ${fUsd(x.voordeel_usd, 0)} goedkoper dan normaal` : ''}</p>
    <ul class="checks">${x.checks.map(c => `<li class="${c.ok ? 'ok' : 'no'}">${icon(c.ok ? 'check' : 'warn')}${h(c.tekst)}</li>`).join('')}</ul>
    ${x.kopers.length ? `<p class="small muted">Wie het neemt, uit wat ze de laatste 13 weken kochten:</p><ol class="buyers">${x.kopers.map(k => buyer(k, 'deal-yes', data(k))).join('')}</ol>` : '<p class="small faint">Geen vaste koper voor dit product gevonden.</p>'}
    ${x.rest && x.rest < x.dozen ? `<p class="small rest">${icon('info')}Nog ${fNum(x.rest)} ${x.rest === 1 ? 'doos' : 'dozen'} zonder koper. Neem er ${fNum(x.dozen - x.rest)} in plaats van ${fNum(x.dozen)}, dan blijft er niets over.</p>`
      : x.rest ? `<p class="small rest">${icon('info')}Niemand neemt dit product meestal. Laat dit aanbod liever lopen, tenzij je zelf een koper weet.</p>` : ''}
    ${x.notitie ? `<blockquote class="lev-q" lang="es">${h(x.notitie)}</blockquote>` : ''}
    <footer>${take}${x.lev_email ? `<a class="btn btn-sm btn-ghost" href="mailto:${h(x.lev_email)}?subject=${encodeURIComponent(`Oferta semana ${D.week} - Campo International`)}&body=${encodeURIComponent(acceptText(x))}">${icon('mail')}Mail</a>` : ''}${x.lev_whatsapp ? `<a class="btn btn-sm btn-ghost" target="_blank" rel="noopener" href="${h(waLink(x.lev_whatsapp, acceptText(x)))}">${icon('chat')}WhatsApp</a>` : ''}</footer>
  </article>`;
}
function wayCard(x) {
  const data = k => `data-p="${x.product_id}" data-k="${k.klant_id}"`;
  return `<article class="deal way">
    <header><div><b>${fNum(x.dozen)} ${x.dozen === 1 ? 'doos' : 'dozen'} ${h(x.product)} ${h(x.maat)}</b><small>komt maandag binnen (${x.partijen.map(p => h(p.nummer)).join(', ')}), heeft nog geen koper</small></div>
      <div class="deal-m"><b>${fEur(x.omzet_eur)}</b><small>omzet</small></div></header>
    ${x.kopers.length ? `<ol class="buyers">${x.kopers.map(k => buyer(k, 'way-yes', data(k))).join('')}</ol>` : '<p class="small faint">Geen vaste koper die er nog ruimte voor heeft.</p>'}
    ${x.rest ? `<p class="small rest">${icon('info')}${fNum(x.rest)} blijven anders in de loods.</p>` : ''}
  </article>`;
}
function dealsPart() {
  if (!D) return '';
  const open = D.deals.filter(x => x.status !== 'afgewezen'), way = D.onderweg.lijst;
  const total = open.filter(x => x.status === 'open' || x.status === 'genomen').reduce((t, x) => t + (x.marge_eur || 0), 0);
  const free = way.reduce((t, x) => t + x.dozen, 0);
  return `<div class="part-h"><div><h2>Deals om te verzegelen</h2>
      <p>Eén op één: elk aanbod en elke doos zonder koper staat naast de vaste kopers die het meestal nemen. Bel, zet het op "Deal rond", en laat de leverancier weten dat je het neemt.</p></div>
      <div class="acts">${weekNav('handel', D.maandag || last.maandag, '&deel=deals')}<button type="button" class="btn btn-line" data-act="aanbod-new">${icon('plus')}Aanbod noteren</button></div></div>
    <dl class="facts mini3">
      <div><dt>Aanbod week ${D.week}</dt><dd>${fNum(open.filter(x => x.status === 'open').length)}<small>${open.length ? `samen ${fEur(total)} marge` : 'nog niets binnen'}</small></dd></div>
      <div><dt>Zonder koper</dt><dd>${fNum(free)}<small>${free ? `dozen, komt maandag ${D.onderweg.week ? `(week ${D.onderweg.week})` : ''}` : 'elke doos heeft een koper'}</small></dd></div>
      <div><dt>Rond</dt><dd>${fNum(open.filter(x => x.status === 'genomen').length)}<small>aanbod aangenomen</small></dd></div>
    </dl>
    ${open.length ? `<h3 class="part-s">Aanbod van leveranciers</h3><div class="deal-g">${open.map(offerCard).join('')}</div>`
      : `<p class="empty">Geen aanbod van leveranciers voor week ${D.week}. Kreeg je er een via mail of WhatsApp? Noteer het, dan zoekt de desk de kopers erbij.</p>`}
    ${way.length ? `<h3 class="part-s">Komt maandag binnen, nog zonder koper</h3><p class="small muted">Er vliegt iets meer dan er verkocht is. Deze klanten nemen het meestal: één telefoontje en het is weg.</p><div class="deal-g">${way.map(wayCard).join('')}</div>` : ''}
    ${D.deals.some(x => x.status === 'afgewezen') ? `<p class="small faint">Niet genomen: ${D.deals.filter(x => x.status === 'afgewezen').map(x => `${h(x.product)} ${h(x.maat)} van ${h(x.leverancier)} <button type="button" class="lnk small" data-act="deal-open" data-id="${x.id}">terug</button>`).join(', ')}</p>` : ''}`;
}

// ---------------------------------------------------------------- new customers and suppliers
const KST = [['nieuw', 'Nieuw'], ['benaderd', 'Benaderd'], ['in_gesprek', 'In gesprek'], ['klant', 'Klant geworden'], ['afgewezen', 'Geen interesse']];
function lead(x) {
  return `<li class="lead st-${h(x.status)}"><div class="lead-b"><b>${h(x.naam)}${x.bron === 'demo' ? ' <span class="chip">voorbeeld</span>' : x.bron === 'website' ? ` <span class="chip ok" title="Aangevraagd op ${h(dayTime(x.aangemaakt))}">via de website${x.taal ? ` · ${h(x.taal.toUpperCase())}` : ''}</span>` : ''}</b>
      <small>${h([x.plaats, x.land].filter(Boolean).join(', '))}${x.segment ? ` · ${h(x.segment)}` : ''}${x.contact ? ` · ${h(x.contact)}` : ''}</small>
      ${x.wat ? `<p>${h(x.wat)}</p>` : ''}${x.waarom ? `<p class="small muted">${h(x.waarom)}</p>` : ''}${x.notitie ? `<p class="small note">${icon('edit')}${h(x.notitie)}</p>` : ''}</div>
    <div class="lead-a"><select data-lead="${x.id}" aria-label="Stand van ${h(x.naam)}">${KST.map(([k, l]) => `<option value="${k}"${x.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <button type="button" class="btn btn-sm btn-ghost" data-act="lead-note" data-id="${x.id}">${icon('edit')}<span class="sr">Notitie</span></button>
      ${x.email ? `<a class="btn btn-sm btn-ghost" href="mailto:${h(x.email)}">${icon('mail')}<span class="sr">Mail</span></a>` : ''}${x.telefoon ? `<a class="btn btn-sm btn-ghost" href="tel:${h(String(x.telefoon).replace(/\s/g, ''))}">${icon('phone')}<span class="sr">Bel</span></a>` : ''}</div></li>`;
}
function leadsPart() {
  if (!KN) return '';
  const side = (soort, title, ins) => `<section class="panel"><header><h2>${title}</h2><span class="sub">${fNum(KN.kansen.filter(k => k.soort === soort && ['nieuw', 'benaderd', 'in_gesprek'].includes(k.status)).length)} open</span></header><div class="body stack">
    ${ins.length ? `<ul class="ins">${ins.map(x => `<li><b>${h(x.titel)}</b><span>${h(x.tekst)}</span></li>`).join('')}</ul>` : ''}
    <ul class="leads">${KN.kansen.filter(k => k.soort === soort).map(lead).join('') || '<li class="empty">Nog niemand genoteerd.</li>'}</ul></div></section>`;
  return `<div class="part-h"><div><h2>Nieuwe klanten</h2><p>Waar de cijfers zeggen dat je moet kijken, en wie je kunt benaderen. De desk stelt voor; jij belt en beslist.</p></div>
      <div class="acts"><button type="button" class="btn btn-line" data-act="lead-new">${icon('plus')}Kans toevoegen</button></div></div>
    <div class="grid2 even">${side('klant', 'Mogelijke klanten', KN.inzichten.klanten)}${side('leverancier', 'Mogelijke leveranciers', KN.inzichten.leveranciers)}</div>
    <p class="small faint">Voorbeelden met het label voorbeeld zijn verzonnen voor de demo.</p>`;
}

// ---------------------------------------------------------------- Bestellen: three steps, in the order of Jan's week
// 1 the phone (all week): what each customer asked; 2 who usually calls and has not yet; 3 Tuesday: the order per supplier.
const levKeuze = new Map();   // product -> another supplier Jan picked for this week (before ordering)
const planEdits = new Map();  // product -> boxes Jan typed in the order, so a refresh keeps them
let editWeek = null;
const dozen = n => `${fNum(n)} ${n === 1 ? 'doos' : 'dozen'}`;

function entry(d) {
  const opts = d.producten.map(p => `<option value="${p.id}">${h(p.naam)} ${h(p.maat)}</option>`).join('');
  return `<form class="phone" data-form="order" autocomplete="off">
    <label class="f">Klant<input type="text" name="klant" list="klantlijst" placeholder="Typ een naam" required></label>
    <label class="f">Product<select name="product_id">${opts}</select></label>
    <label class="f">Dozen<input type="number" name="dozen" min="1" max="9999" step="1" inputmode="numeric" required></label>
    <button class="btn btn-leaf" type="submit">${icon('plus')}Noteren</button>
    <datalist id="klantlijst">${d.alleKlanten.map(k => `<option value="${h(k.naam)}">${h(k.plaats)}, ${h(k.land)}</option>`).join('')}</datalist>
  </form>`;
}

function customers(d) {
  if (!d.klanten.length) return '<p class="bs-empty">Nog niemand heeft gebeld voor deze week. Noteer hierboven wat een klant vraagt.</p>';
  return `<ul class="bs-calls">${d.klanten.map(k => {
    const n = k.regels.reduce((s, r) => s + r.dozen, 0);
    return `<li>
      <div class="bs-k"><a href="#/klant/${k.klant_id}"><b>${h(k.klant)}</b></a><small>${h(k.land)} · ${dozen(n)}</small>
        <button type="button" class="lnk small" data-act="order-for" data-naam="${h(k.klant)}">${icon('plus')}regel</button></div>
      <div class="bs-lines">${k.regels.map(r => `<span class="bs-l">
          <span class="bs-p">${h(r.product)} <small>${h(r.maat)}</small></span>
          <input type="number" min="0" max="9999" value="${r.dozen}" inputmode="numeric" aria-label="Dozen ${h(r.product)} ${h(r.maat)} voor ${h(k.klant)}" data-act="order-set" data-k="${k.klant_id}" data-p="${r.product_id}">
          <button type="button" class="x" data-act="order-del" data-k="${k.klant_id}" data-p="${r.product_id}" aria-label="${h(r.product)} ${h(r.maat)} weghalen bij ${h(k.klant)}">×</button>
        </span>`).join('')}</div>
    </li>`;
  }).join('')}</ul>`;
}

function regulars(d) {
  if (!d.nogNiet.length) return `<p class="bs-empty ok">${icon('check')}Alle vaste klanten hebben gebeld.</p>`;
  return `<ul class="bs-reg">${d.nogNiet.slice(0, 12).map(k => `<li>
      <div><a href="#/klant/${k.id}"><b>${h(k.naam)}</b></a><small>${h(k.plaats)}, ${h(k.land)} · ${k.weken} van 8 weken</small>
        ${k.vorige.length ? `<small class="faint">Vorige keer: ${k.vorige.map(v => `${v.dozen} × ${h(v.product?.naam || '')} ${h(v.product?.maat || '')}`).join(', ')}</small>` : ''}</div>
      <div class="bs-reg-a">${k.telefoon ? `<a class="btn btn-sm btn-ghost" href="tel:${h(String(k.telefoon).replace(/\s/g, ''))}" title="Bel ${h(k.naam)}">${icon('phone')}${h(k.telefoon)}</a>` : ''}
        ${k.vorige.length ? `<button type="button" class="btn btn-sm btn-line" data-act="order-again" data-k="${k.id}">Zelfde als vorige keer</button>` : ''}</div>
    </li>`).join('')}</ul>`;
}

// what goes to which supplier: what was placed, else Jan's pick for this week, else the usual supplier
function bySupplier(d) {
  const bySup = new Map();
  for (const p of d.producten.filter(x => x.gevraagd > 0 || x.besteld.length)) {
    const placed = p.besteld[0];
    const lid = placed ? placed.leverancier_id : (levKeuze.get(p.id) ?? p.leverancier_id);
    const te = placed ? p.besteld.reduce((s, b) => s + (b.besteld || 0), 0) : (planEdits.get(p.id) ?? p.gevraagd);
    if (!bySup.has(lid)) bySup.set(lid, []);
    bySup.get(lid).push({ ...p, te, gekozen: lid });
  }
  return bySup;
}
const diffTag = (te, ask) => (te === ask ? '' : `<span class="bs-d ${te > ask ? 'up' : 'down'}" title="${te > ask ? 'Meer' : 'Minder'} dan klanten vroegen">${te > ask ? '+' : '−'}${fNum(Math.abs(te - ask))}</span>`);

function supplierCards(d) {
  const groups = [...bySupplier(d).entries()];
  if (!groups.length) return '<p class="bs-empty">Er is nog niets te bestellen. Zodra klanten bellen, telt de desk hier op per leverancier.</p>';
  return `<div class="bs-sups">${groups.map(([lid, ps]) => {
    const l = d.leveranciers.find(x => x.id === lid) || { naam: '?', regio: '' };
    const partij = d.partijen.find(x => x.leverancier_id === lid);
    const ask = ps.reduce((s, p) => s + p.gevraagd, 0), te = ps.reduce((s, p) => s + p.te, 0);
    return `<section class="bs-sup" data-lev="${lid}">
      <header><div><b>${h(l.naam)}</b><small>${regio(l.regio)} ${partij ? `${zn(partij.nummer)} ${stageChip(partij.stage)}` : `batch wordt ${h(d.volgendNummer[l.regio] || '…')}`}</small></div></header>
      <table class="bs-t"><thead><tr><th>Product</th><th class="r">Gevraagd</th><th class="r">Bestellen</th></tr></thead><tbody>
        ${ps.map(p => `<tr><td><span class="bs-p">${h(p.naam)} <small>${h(p.maat)}</small></span><small class="bs-kl">${fNum(p.klanten)} ${p.klanten === 1 ? 'klant' : 'klanten'}</small>${p.leveranciers.length > 1 && !partij ? `<label class="bs-other">bij <select data-act="order-lev" data-p="${p.id}" aria-label="Leverancier voor ${h(p.naam)} ${h(p.maat)}">${p.leveranciers.map(x => `<option value="${x}"${x === lid ? ' selected' : ''}>${h(d.leveranciers.find(y => y.id === x)?.naam || x)}</option>`).join('')}</select></label>` : ''}</td>
          <td class="r num">${fNum(p.gevraagd)}</td>
          <td class="r"><span class="bs-in"><span class="bs-dw">${diffTag(p.te, p.gevraagd)}</span><input class="num-in" type="number" min="0" max="9999" inputmode="numeric" value="${p.te}" data-plan="${p.id}" data-lev="${lid}" data-ask="${p.gevraagd}"${partij ? ' readonly' : ''} aria-label="Te bestellen ${h(p.naam)} ${h(p.maat)} bij ${h(l.naam)}"></span></td></tr>`).join('')}
      </tbody><tfoot><tr><th>Totaal</th><td class="r num">${fNum(ask)}</td><td class="r num"><b data-sum="${lid}">${fNum(te)}</b> dz</td></tr></tfoot></table>
      <footer><button type="button" class="btn btn-sm btn-line" data-act="order-copy" data-lev="${lid}">${icon('copy')}Kopieer bestelling (Spaans)</button>${l.email ? `<a class="btn btn-sm btn-ghost" data-mail="${lid}" href="mailto:${h(l.email)}?subject=${encodeURIComponent(`Pedido semana ${d.week} - Campo International`)}&body=${encodeURIComponent(orderText(d, l, ps))}">${icon('mail')}Mail</a>` : ''}</footer>
    </section>`;
  }).join('')}</div>`;
}

function orderPart(d) {
  if (editWeek !== d.maandag) { levKeuze.clear(); planEdits.clear(); editWeek = d.maandag; }
  const placed = d.partijen.filter(p => p.besteld_op);
  const groups = bySupplier(d), totTe = [...groups.values()].flat().reduce((s, p) => s + p.te, 0);
  const late = d.vandaag > d.bestellen, today = d.vandaag === d.bestellen;
  const when = placed.length ? `besteld ${dayTime(placed[0].besteld_op)}` : today ? 'vandaag bestellen' : late ? `was ${dLong(d.bestellen)}` : dLong(d.bestellen);
  const step = (n, id, title, sub, st) => `<li class="is-${st}"><a href="#${id}"><span class="n">${st === 'done' ? icon('check') : n}</span><span><b>${title}</b><small>${sub}</small></span></a></li>`;
  const s3 = placed.length ? 'done' : (today || late) ? 'now' : 'todo';
  return `<div class="part-h"><div><h2>Bestellen voor week ${d.week}</h2><p>Binnen in Nootdorp op ${h(dLong(d.maandag))}. Klanten bellen de hele week; op ${h(dLong(d.bestellen))} bestel je bij de leveranciers.</p></div>
      <div class="acts"><a class="btn btn-line" href="/app/" target="_blank" rel="noopener" title="Bestellingen wijzigen op je telefoon; zet hem op je beginscherm">${icon('phone')}Bestel-app</a>${weekNav('handel', d.maandag, '&deel=bestellen')}</div></div>
    <ol class="bs-steps">
      ${step(1, 'bs-tel', 'Telefoon', d.totaal.klanten ? `${fNum(d.totaal.klanten)} klanten · ${dozen(d.totaal.dozen)}` : 'nog niemand gebeld', placed.length ? 'done' : 'now')}
      ${step(2, 'bs-bel', 'Nog bellen', d.nogNiet.length ? `${fNum(d.nogNiet.length)} vaste ${d.nogNiet.length === 1 ? 'klant' : 'klanten'} nog niet gehoord` : 'iedereen gehoord', d.nogNiet.length ? (placed.length ? 'todo' : 'warn') : 'done')}
      ${step(3, 'bs-lev', 'Bestellen bij leveranciers', `${fNum(groups.size)} ${groups.size === 1 ? 'leverancier' : 'leveranciers'} · ${when}`, s3)}
    </ol>
    <div class="bs-top">
      <section class="panel" id="bs-tel"><header><h2><span class="bs-no">1</span>Telefoon</h2><span class="sub">${fNum(d.totaal.klanten)} klanten · ${dozen(d.totaal.dozen)}</span></header>
        <div class="body">${entry(d)}</div>${customers(d)}</section>
      <section class="panel bs-side" id="bs-bel"><header><h2><span class="bs-no">2</span>Nog bellen</h2><span class="sub">bestelt meestal, nog niet gehoord</span></header>${regulars(d)}</section>
    </div>
    <section class="panel bs-lev" id="bs-lev"><header><h2><span class="bs-no">3</span>Bestellen bij leveranciers</h2><span class="sub">${placed.length ? `besteld ${h(dayTime(placed[0].besteld_op))}` : `op ${h(dLong(d.bestellen))}`} · opgeteld uit de telefoon</span></header>
      <div class="body">${supplierCards(d)}
        <div class="next bs-go"><div><b>${placed.length ? `Besteld: ${[...new Set(placed.map(p => p.nummer))].map(h).join(' en ')}` : `Klaar om te bestellen: <span data-sum="all">${fNum(totTe)}</span> dozen bij ${fNum(groups.size)} ${groups.size === 1 ? 'leverancier' : 'leveranciers'}`}</b>
          <p>${placed.length ? `${fNum(placed.length)} ${placed.length === 1 ? 'zending' : 'zendingen'}; volg ze op het <a href="#/inkoop?maandag=${d.maandag}">Overzicht</a>. Bestelling aangepast? Zet de nieuwe aantallen in de zendingen.` : 'Mail of app de bestelling zelf. Daarna maakt "Ik heb besteld" per leverancier een zending met het batchnummer (jaar, week, regio), dat meegaat tot op het plantenpaspoort en in Exact.'}</p></div>
          <button type="button" class="btn btn-leaf" data-act="order-place">${icon('check')}${placed.length ? 'Aantallen bijwerken' : 'Ik heb besteld'}</button></div>
      </div></section>`;
}

function orderText(d, l, ps) {
  const first = (l.contact || '').split(' ')[0];
  const dag = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d.maandag}T12:00:00`));
  return `Hola${first ? ` ${first}` : ''},\n\nPara la semana ${d.week} (llegada ${dag}) quisiera pedir:\n\n${ps.filter(p => p.te > 0).map(p => `${String(p.te).padStart(4)} cajas  ${spanishLine(p)}`).join('\n')}\n\nPor favor confirmen cantidades y vuelo.\n\nSaludos,\nJan\nCampo International`;
}

// the part of Bestellen en relaties that lives here: bestellen, deals or kansen
export async function renderPart(part, query) {
  const m = query.get('maandag');
  const qs = m ? `?maandag=${m}` : '';
  if (part === 'kansen') { KN = await api('/week/kansen'); return leadsPart(); }
  const [d, deals] = await Promise.all([api(`/week/bestellen${qs}`), part === 'deals' ? api(`/week/deals${qs}`) : null]);
  last = d;
  if (part === 'deals') { D = deals; return dealsPart(); }
  return orderPart(d);
}

const klantId = naam => { const n = String(naam || '').trim().toLowerCase(); const k = last.alleKlanten.find(x => x.naam.toLowerCase() === n) || last.alleKlanten.filter(x => x.naam.toLowerCase().includes(n)); return Array.isArray(k) ? (k.length === 1 ? k[0].id : null) : k.id; };
function plan() {
  return [...document.querySelectorAll('[data-plan]')].map(i => ({ product_id: Number(i.dataset.plan), leverancier_id: Number(i.dataset.lev), dozen: Math.max(0, Math.round(Number(i.value) || 0)) }));
}
// keep the totals, the difference with what customers asked and the mail text up to date while Jan types
function sums() {
  let all = 0;
  for (const card of document.querySelectorAll('.bs-sup')) {
    const lid = Number(card.dataset.lev); let t = 0;
    for (const i of card.querySelectorAll('[data-plan]')) {
      const v = Math.max(0, Math.round(Number(i.value) || 0)); t += v;
      const w = i.parentElement.querySelector('.bs-dw'); if (w) w.innerHTML = diffTag(v, Number(i.dataset.ask));
    }
    all += t;
    const s = card.querySelector(`[data-sum="${lid}"]`); if (s) s.textContent = fNum(t);
    const m = card.querySelector(`[data-mail="${lid}"]`), l = last.leveranciers.find(x => x.id === lid);
    if (m && l) m.href = `mailto:${l.email}?subject=${encodeURIComponent(`Pedido semana ${last.week} - Campo International`)}&body=${encodeURIComponent(orderText(last, l, planFor(lid)))}`;
  }
  const a = document.querySelector('[data-sum="all"]'); if (a) a.textContent = fNum(all);
}
const planFor = lid => plan().filter(x => x.leverancier_id === lid && x.dozen > 0).map(x => ({ ...last.producten.find(p => p.id === x.product_id), te: x.dozen }));

const nOf = (sel) => Math.max(0, Math.round(Number(document.querySelector(sel)?.value) || 0));
export const actions = {
  'order-for': el => {
    const f = document.querySelector('[data-form="order"]'); if (!f) return;
    f.klant.value = el.dataset.naam; f.scrollIntoView({ behavior: 'smooth', block: 'center' }); f.product_id.focus();
  },
  'deal-yes': async (el, ctx) => {
    const n = nOf(`input[data-n-id="${el.dataset.id}"][data-n-k="${el.dataset.k}"]`);
    if (!n) { toast('Vul het aantal dozen in.'); return; }
    el.disabled = true;
    await api(`/week/aanbod/${el.dataset.id}/verkoop`, { method: 'POST', body: { klant_id: Number(el.dataset.k), dozen: n } });
    toast(`Genoteerd: ${n} dozen. Ze staan bij de telefoonbestellingen.`); ctx.refresh();
  },
  'deal-undo': async (el, ctx) => { await api(`/week/aanbod/${el.dataset.id}/verkoop`, { method: 'POST', body: { klant_id: Number(el.dataset.k), dozen: 0 } }); toast('Teruggezet.'); ctx.refresh(); },
  'deal-take': async (el, ctx) => { await api(`/week/aanbod/${el.dataset.id}/status`, { method: 'POST', body: { status: 'genomen' } }); toast('Aangenomen. De prijs van het aanbod gaat mee in de bestelling.'); ctx.refresh(); },
  'deal-skip': async (el, ctx) => { await api(`/week/aanbod/${el.dataset.id}/status`, { method: 'POST', body: { status: 'afgewezen' } }); toast('Niet genomen.'); ctx.refresh(); },
  'deal-open': async (el, ctx) => { await api(`/week/aanbod/${el.dataset.id}/status`, { method: 'POST', body: { status: 'open' } }); ctx.refresh(); },
  'way-yes': async (el, ctx) => {
    const n = nOf(`input[data-n-p="${el.dataset.p}"][data-n-k="${el.dataset.k}"]`);
    if (!n) { toast('Vul het aantal dozen in.'); return; }
    el.disabled = true;
    await api('/week/deals/onderweg', { method: 'POST', body: { klant_id: Number(el.dataset.k), product_id: Number(el.dataset.p), dozen: n } });
    toast(`Genoteerd voor maandag: ${n} ${n === 1 ? 'doos' : 'dozen'} erbij.`); ctx.refresh();
  },
  'aanbod-new': (el, ctx) => dialog({
    title: `Aanbod voor week ${last.week}`, ok: 'Noteren',
    body: `<div class="form">${field('leverancier_id', 'Leverancier', last.leveranciers[0]?.id, { opts: last.leveranciers.map(l => [l.id, l.naam]) })}
      ${field('product_id', 'Product', last.producten[0]?.id, { opts: last.producten.map(p => [p.id, `${p.naam} ${p.maat}`]) })}
      ${field('dozen', 'Dozen', '', { type: 'number', required: true })}${field('prijs_usd', 'Prijs in dollar per stuk', '', { required: true })}
      ${field('notitie', 'Wat hij schreef (mag leeg)', '', { type: 'textarea', wide: true })}</div>
      <p class="small faint">De desk zoekt de vaste kopers erbij en rekent de marge uit. Jij belt.</p>`,
    onOk: async v => { await api('/week/aanbod', { method: 'POST', body: { ...v, maandag: last.maandag } }); toast('Aanbod genoteerd.'); ctx.refresh(); },
  }),
  'lead-new': (el, ctx) => dialog({
    title: 'Kans toevoegen', ok: 'Toevoegen',
    body: `<div class="form">${field('soort', 'Wat is het', 'klant', { opts: [['klant', 'Een mogelijke klant'], ['leverancier', 'Een mogelijke leverancier']] })}${field('naam', 'Naam', '', { required: true })}
      ${field('plaats', 'Plaats')}${field('land', 'Land (2 letters)', 'NL')}${field('segment', 'Soort bedrijf of wat hij kweekt')}${field('contact', 'Contactpersoon')}${field('telefoon', 'Telefoon')}${field('email', 'E-mail', '', { type: 'email' })}
      ${field('wat', 'Wat zou hij kopen of leveren', '', { wide: true })}${field('waarom', 'Waarom past het', '', { type: 'textarea', wide: true })}</div>`,
    onOk: async v => { await api('/week/kansen', { method: 'POST', body: v }); toast('Toegevoegd.'); ctx.refresh(); },
  }),
  'lead-note': (el, ctx) => {
    const x = KN.kansen.find(k => k.id === Number(el.dataset.id));
    dialog({ title: x.naam, ok: 'Opslaan', body: field('notitie', 'Notitie', x.notitie || '', { type: 'textarea', wide: true }), onOk: async v => { await api(`/week/kansen/${x.id}`, { method: 'PATCH', body: { notitie: v.notitie } }); toast('Opgeslagen.'); ctx.refresh(); } });
  },
  'order-del': async (el, ctx) => { await api('/week/bestellen/regel', { method: 'POST', body: { maandag: last.maandag, klant_id: Number(el.dataset.k), product_id: Number(el.dataset.p), dozen: 0 } }); toast('Weggehaald.'); ctx.refresh(); },
  'order-again': async (el, ctx) => { el.disabled = true; const r = await api('/week/bestellen/vorige', { method: 'POST', body: { maandag: last.maandag, klant_id: Number(el.dataset.k) } }); toast(`${r.regels} ${r.regels === 1 ? 'regel' : 'regels'} genoteerd, zoals vorige keer.`); ctx.refresh(); },
  'order-copy': async el => {
    const lid = Number(el.dataset.lev), l = last.leveranciers.find(x => x.id === lid);
    await copy(orderText(last, l, planFor(lid)));
  },
  'order-place': async (el, ctx) => {
    const items = plan().filter(x => x.dozen > 0);
    if (!items.length) { toast('Er staat nog niets om te bestellen.'); return; }
    el.disabled = true;
    const r = await api('/week/bestellen/plaatsen', { method: 'POST', body: { maandag: last.maandag, regels: items } });
    planEdits.clear(); levKeuze.clear();
    toast(`Besteld: ${r.partijen.map(p => `${p.leverancier} (batch ${p.nummer})`).join(', ')}.`);
    ctx.refresh();
  },
};

export function mount(ctx) {
  const f = document.querySelector('[data-form="order"]');
  if (f) f.addEventListener('submit', async e => {
    e.preventDefault();
    const k = klantId(f.klant.value);
    if (!k) { toast('Kies een klant uit de lijst.'); f.klant.focus(); return; }
    await api('/week/bestellen/regel', { method: 'POST', body: { maandag: last.maandag, klant_id: k, product_id: Number(f.product_id.value), dozen: Number(f.dozen.value) } }).catch(x => { toast(x.message); throw x; });
    toast(`Genoteerd: ${f.dozen.value} dozen voor ${f.klant.value}.`);
    await ctx.refresh();
    const again = document.querySelector('[data-form="order"] input[name="klant"]'); if (again) again.focus();
  });
}
export function onInput(e) {
  const el = e.target;
  if (!el.matches('[data-plan]')) return;
  planEdits.set(Number(el.dataset.plan), Math.max(0, Math.round(Number(el.value) || 0)));
  sums();
  return true;
}
export async function onChange(e, ctx) {
  const el = e.target;
  if (el.matches('select[data-act="order-lev"]')) {
    for (const i of document.querySelectorAll('[data-plan]')) planEdits.set(Number(i.dataset.plan), Math.max(0, Math.round(Number(i.value) || 0)));
    levKeuze.set(Number(el.dataset.p), Number(el.value)); ctx.refresh(); return;
  }
  if (el.matches('select[data-lead]')) { await api(`/week/kansen/${el.dataset.lead}`, { method: 'PATCH', body: { status: el.value } }).catch(x => toast(x.message)); toast('Bijgewerkt.'); ctx.refresh(); return; }
  if (el.matches('[data-act="order-set"]')) {
    await api('/week/bestellen/regel', { method: 'POST', body: { maandag: last.maandag, klant_id: Number(el.dataset.k), product_id: Number(el.dataset.p), dozen: Math.max(0, Number(el.value) || 0) } }).catch(x => toast(x.message));
    ctx.refresh();
  }
}
