// Campo · Bestellingen: Jan's orders of the week on his phone. The same orders as the desk (Bestellen en relaties →
// Bestellen), the same sign-in. A customer opens with big − and + per plant; a change is saved by itself after a moment.
// Add a plant, take one away (with undo), "same as last time", another week. Nothing is sent to anyone from here.

const $app = document.getElementById('app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = n => Number(n || 0).toLocaleString('nl-NL');
const dz = n => `${num(n)} ${Number(n) === 1 ? 'doos' : 'dozen'}`;
const DAY = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayOf = s => DAY.format(new Date(`${s}T12:00:00Z`));
const addDays = (s, n) => { const d = new Date(`${s}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

let D = null;               // the week as the desk gives it
let week = null;            // the Monday shown
let tab = 'klanten';        // klanten | product
let query = '';
let openK = null;           // the customer open now
let sheet = null;           // 'plant' | 'klant' | null: the list to pick from
let pickQ = '';
const timers = new Map();   // klant:product → pending save
const openProd = new Set();

// ---------------------------------------------------------------- talking to the desk
async function api(path, body) {
  const r = await fetch(`/api${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Campo': '1' }, body: JSON.stringify(body), credentials: 'same-origin' } : { credentials: 'same-origin' });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { loginView(); throw new Error('Log opnieuw in.'); }
  if (!r.ok) throw new Error(data.fout || 'Dat lukte niet. Probeer het opnieuw.');
  return data;
}
let toastT = 0;
function toast(msg, undo) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button" class="t-undo">Ongedaan</button>' : ''}`;
  t.hidden = false;
  if (undo) t.querySelector('.t-undo').onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, undo ? 6000 : 3200);
}

// ---------------------------------------------------------------- sign in
function loginView(msg) {
  $app.innerHTML = `<main class="login">
    <div class="brand"><img src="/favicon.svg" alt="" width="56" height="56"><div><b>CAMPO</b><small>Bestellingen</small></div></div>
    <form id="lf" autocomplete="on">
      <label>Wachtwoord van de desk<input type="password" name="wachtwoord" autocomplete="current-password" required></label>
      <p class="err" ${msg ? '' : 'hidden'}>${esc(msg || '')}</p>
      <button class="big" type="submit">Inloggen</button>
      <p class="hint">Je blijft dertig dagen ingelogd op deze telefoon.</p>
    </form></main>`;
  const f = document.getElementById('lf');
  f.wachtwoord.focus();
  f.onsubmit = async e => {
    e.preventDefault();
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ wachtwoord: f.wachtwoord.value, naam: 'Jan' }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const p = f.querySelector('.err'); p.textContent = d.fout || 'Inloggen lukte niet.'; p.hidden = false; return; }
    load();
  };
}

// ---------------------------------------------------------------- the week
async function load(m = week) {
  try {
    D = await api(`/week/bestellen${m ? `?maandag=${m}` : ''}`);
    week = D.maandag;
    render();
  } catch (e) { if (e.message !== 'Log opnieuw in.') $app.innerHTML = `<main class="pad"><p class="err">${esc(e.message)}</p><button class="big" data-a="retry">Opnieuw proberen</button></main>`; }
}
const linesOf = k => D.klanten.find(x => x.klant_id === k)?.regels || [];
const klantOf = k => D.alleKlanten.find(x => x.id === k) || { id: k, naam: D.klanten.find(x => x.klant_id === k)?.klant || '?' };
const productOf = p => D.producten.find(x => x.id === p);
const totalOf = k => linesOf(k).reduce((t, r) => t + r.dozen, 0);

function head() {
  const ordered = D.besteld, late = D.vandaag > D.bestellen, today = D.vandaag === D.bestellen;
  const st = ordered ? 'Besteld bij de leveranciers. Een wijziging telt nu mee in de verdeling op maandag.'
    : today ? 'Vandaag bestel je bij de leveranciers.' : late ? `Bestellen was ${dayOf(D.bestellen)}.` : `Bestellen bij de leveranciers: ${dayOf(D.bestellen)}.`;
  return `<header class="top">
    <div class="top-r"><div class="brand sm"><img src="/favicon.svg" alt="" width="30" height="30"><b>Bestellingen</b></div>
      <a class="desk" href="/desk/#/handel?deel=bestellen">Desk</a></div>
    <div class="wk"><button type="button" data-a="wk" data-d="-7" aria-label="Vorige week">‹</button>
      <div><b>Week ${D.week}</b><small>binnen ${dayOf(D.maandag)}</small></div>
      <button type="button" data-a="wk" data-d="7" aria-label="Volgende week">›</button></div>
    <p class="st${ordered ? ' is-done' : today || late ? ' is-now' : ''}">${esc(st)}</p>
    <div class="sum"><span><b>${num(D.totaal.klanten)}</b> klanten</span><span><b>${num(D.totaal.dozen)}</b> dozen</span>${D.nogNiet.length ? `<span class="warn"><b>${num(D.nogNiet.length)}</b> nog niet gebeld</span>` : ''}</div>
    <div class="tabs" role="tablist"><button role="tab" type="button" data-a="tab" data-t="klanten" aria-selected="${tab === 'klanten'}">Per klant</button><button role="tab" type="button" data-a="tab" data-t="product" aria-selected="${tab === 'product'}">Per plant</button></div>
  </header>`;
}

function klantenList() {
  const t = query.trim().toLowerCase(), hit = s => !t || String(s).toLowerCase().includes(t);
  const ks = D.klanten.filter(k => hit(`${k.klant} ${klantOf(k.klant_id).plaats || ''}`));
  const nog = D.nogNiet.filter(k => hit(`${k.naam} ${k.plaats}`));
  return `<div class="search"><input type="search" placeholder="Zoek een klant" value="${esc(query)}" data-i="q" aria-label="Zoek een klant"></div>
    ${ks.length ? `<ul class="cards">${ks.map(k => `<li><button type="button" class="card" data-a="open" data-k="${k.klant_id}">
        <span class="c-h"><b>${esc(k.klant)}</b><span class="c-n">${dz(k.regels.reduce((s, r) => s + r.dozen, 0))}</span></span>
        <span class="c-l">${k.regels.map(r => `${num(r.dozen)}× ${esc(r.product)} ${esc(r.maat)}`).join(' · ')}</span></button></li>`).join('')}</ul>`
      : `<p class="empty">${t ? 'Geen klant met die naam deze week.' : 'Nog niemand heeft besteld voor deze week.'}</p>`}
    ${nog.length ? `<h2 class="sec">Belt meestal, nog niet gehoord</h2><ul class="cards">${nog.map(k => `<li class="card nog">
        <span class="c-h"><b>${esc(k.naam)}</b><span class="c-n faint">${esc(k.plaats || '')}</span></span>
        ${k.vorige?.length ? `<span class="c-l">Vorige keer: ${k.vorige.map(v => `${num(v.dozen)}× ${esc(v.product?.naam || '')} ${esc(v.product?.maat || '')}`).join(' · ')}</span>` : ''}
        <span class="c-a">${k.telefoon ? `<a class="btn" href="tel:${esc(String(k.telefoon).replace(/\s/g, ''))}">Bellen</a>` : ''}${k.vorige?.length ? `<button type="button" class="btn" data-a="again" data-k="${k.id}">Zelfde als vorige keer</button>` : ''}<button type="button" class="btn" data-a="open" data-k="${k.id}">Openen</button></span></li>`).join('')}</ul>` : ''}
    <button type="button" class="fab" data-a="pick-klant">+ Klant</button>`;
}

function productList() {
  const ps = D.producten.filter(p => p.gevraagd > 0).sort((a, b) => b.gevraagd - a.gevraagd);
  if (!ps.length) return '<p class="empty">Nog niets besteld voor deze week.</p>';
  return `<ul class="cards">${ps.map(p => {
    const who = D.klanten.map(k => ({ k, r: k.regels.find(r => r.product_id === p.id) })).filter(x => x.r);
    const open = openProd.has(p.id);
    return `<li class="card prod${open ? ' is-open' : ''}"><button type="button" class="p-h" data-a="prod" data-p="${p.id}" aria-expanded="${open}"><b>${esc(p.naam)} <small>${esc(p.maat)}</small></b><span class="c-n">${dz(p.gevraagd)}</span></button>
      ${open ? `<ul class="who">${who.map(({ k, r }) => `<li><button type="button" data-a="open" data-k="${k.klant_id}"><span>${esc(k.klant)}</span><b>${num(r.dozen)}</b></button></li>`).join('')}</ul>` : `<span class="c-l">${who.length} ${who.length === 1 ? 'klant' : 'klanten'}</span>`}</li>`;
  }).join('')}</ul>`;
}

// one customer: his plants with big − and +, saved by themselves
function klantView() {
  const k = klantOf(openK), ls = linesOf(openK), nog = D.nogNiet.find(x => x.id === openK);
  return `<div class="detail" role="dialog" aria-label="${esc(k.naam)}">
    <header class="d-h"><button type="button" class="back" data-a="close" aria-label="Terug">‹</button><div><b>${esc(k.naam)}</b><small>${esc([k.plaats, k.land].filter(Boolean).join(', '))} · week ${D.week}</small></div><span class="d-n">${dz(totalOf(openK))}</span></header>
    <div class="d-b">
      ${ls.length ? `<ul class="lines">${ls.map(r => `<li data-p="${r.product_id}">
          <div class="l-t"><b>${esc(r.product)}</b><small>${esc(r.maat)}</small></div>
          <div class="step"><button type="button" class="s-b" data-a="d" data-p="${r.product_id}" data-d="-1" aria-label="Eén doos minder">−</button>
            <input type="number" inputmode="numeric" min="0" max="9999" value="${r.dozen}" data-i="n" data-p="${r.product_id}" aria-label="Dozen ${esc(r.product)} ${esc(r.maat)}">
            <button type="button" class="s-b" data-a="d" data-p="${r.product_id}" data-d="1" aria-label="Eén doos meer">+</button></div>
          <button type="button" class="x" data-a="del" data-p="${r.product_id}" aria-label="${esc(r.product)} ${esc(r.maat)} weghalen">Weg</button>
        </li>`).join('')}</ul>`
        : `<p class="empty">Nog niets voor week ${D.week}.</p>`}
      <div class="d-a"><button type="button" class="big" data-a="pick-plant">+ Plant toevoegen</button>
        ${!ls.length && nog?.vorige?.length ? `<button type="button" class="big line" data-a="again" data-k="${openK}">Zelfde als vorige keer</button>` : ''}
        ${!ls.length && !nog && openK ? `<button type="button" class="big line" data-a="again" data-k="${openK}">Zelfde als vorige keer</button>` : ''}
        ${k.telefoon || nog?.telefoon ? `<a class="big line" href="tel:${esc(String(k.telefoon || nog.telefoon).replace(/\s/g, ''))}">Bellen</a>` : ''}</div>
      <p class="saved" id="saved" aria-live="polite"></p>
    </div>
  </div>`;
}

// a list to pick from: a plant for this customer, or a customer for this week
function pickView() {
  const t = pickQ.trim().toLowerCase();
  if (sheet === 'plant') {
    const have = new Set(linesOf(openK).map(r => r.product_id));
    const ps = D.producten.filter(p => !have.has(p.id) && (!t || `${p.naam} ${p.maat}`.toLowerCase().includes(t)));
    return `<div class="sheet" role="dialog" aria-label="Plant toevoegen"><header class="d-h"><button type="button" class="back" data-a="unpick" aria-label="Terug">‹</button><div><b>Plant toevoegen</b><small>voor ${esc(klantOf(openK).naam)}</small></div></header>
      <div class="search"><input type="search" placeholder="Zoek een plant" value="${esc(pickQ)}" data-i="pq" aria-label="Zoek een plant"></div>
      <ul class="pick">${ps.map(p => `<li><button type="button" data-a="add" data-p="${p.id}"><b>${esc(p.naam)} <small>${esc(p.maat)}</small></b><span>+</span></button></li>`).join('') || '<li class="empty">Geen plant gevonden.</li>'}</ul></div>`;
  }
  const inWeek = new Set(D.klanten.map(k => k.klant_id));
  const ks = D.alleKlanten.filter(k => !inWeek.has(k.id) && (!t || `${k.naam} ${k.plaats}`.toLowerCase().includes(t)));
  return `<div class="sheet" role="dialog" aria-label="Klant kiezen"><header class="d-h"><button type="button" class="back" data-a="unpick" aria-label="Terug">‹</button><div><b>Klant kiezen</b><small>die nog niet besteld heeft voor week ${D.week}</small></div></header>
    <div class="search"><input type="search" placeholder="Zoek een klant" value="${esc(pickQ)}" data-i="pq" aria-label="Zoek een klant"></div>
    <ul class="pick">${ks.map(k => `<li><button type="button" data-a="pick-k" data-k="${k.id}"><b>${esc(k.naam)} <small>${esc([k.plaats, k.land].filter(Boolean).join(', '))}</small></b><span>›</span></button></li>`).join('') || '<li class="empty">Geen klant gevonden.</li>'}</ul></div>`;
}

function render() {
  const keep = document.activeElement?.dataset?.i, pos = document.activeElement?.selectionStart;
  $app.innerHTML = sheet ? pickView() : openK ? klantView() : `${head()}<main class="list">${tab === 'klanten' ? klantenList() : productList()}</main>`;
  if (keep) { const el = $app.querySelector(`[data-i="${keep}"]`); if (el && el.type !== 'number') { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* fine */ } } }
}

// ---------------------------------------------------------------- changing a line: at once on screen, saved after a moment
function setLocal(k, p, n) {
  let c = D.klanten.find(x => x.klant_id === k);
  if (!c) { const kk = klantOf(k); c = { klant_id: k, klant: kk.naam, land: kk.land, regels: [] }; D.klanten.push(c); D.klanten.sort((a, b) => a.klant.localeCompare(b.klant, 'nl')); }
  const pr = productOf(p), r = c.regels.find(x => x.product_id === p), was = r ? r.dozen : 0;
  if (n > 0) { if (r) r.dozen = n; else c.regels.push({ product_id: p, product: pr?.naam, maat: pr?.maat, dozen: n }); } else c.regels = c.regels.filter(x => x.product_id !== p);
  if (!c.regels.length) D.klanten = D.klanten.filter(x => x !== c);
  if (pr) pr.gevraagd = Math.max(0, (pr.gevraagd || 0) + n - was);
  D.totaal.dozen += n - was;
  D.totaal.klanten = D.klanten.length;
  return was;
}
function save(k, p, n, { now = false } = {}) {
  const key = `${k}:${p}`;
  clearTimeout(timers.get(key));
  const go = async () => {
    timers.delete(key);
    const s = document.getElementById('saved'); if (s) s.textContent = 'Opslaan…';
    try {
      await api('/week/bestellen/regel', { maandag: week, klant_id: k, product_id: p, dozen: n });
      const s2 = document.getElementById('saved'); if (s2) s2.textContent = 'Opgeslagen in de desk';
    } catch (e) { toast(e.message); await load(); }
  };
  if (now) return go();
  timers.set(key, setTimeout(go, 600));
}
const flush = () => Promise.all([...timers.keys()].map(key => { const [k, p] = key.split(':').map(Number); const n = linesOf(k).find(r => r.product_id === p)?.dozen || 0; return save(k, p, n, { now: true }); }));
function update(p, n) {
  n = Math.max(0, Math.min(9999, Math.round(n) || 0));
  setLocal(openK, p, n);
  save(openK, p, n);
  const li = $app.querySelector(`.lines li[data-p="${p}"] input`);
  if (li && n > 0) { li.value = n; $app.querySelector('.d-n').textContent = dz(totalOf(openK)); } else render();
}

// ---------------------------------------------------------------- what a tap does
const acts = {
  retry: () => load(),
  wk: async el => { await flush(); openProd.clear(); load(addDays(week, Number(el.dataset.d))); },
  tab: el => { tab = el.dataset.t; render(); },
  open: el => { openK = Number(el.dataset.k); history.pushState({ k: openK }, '', `#k${openK}`); render(); window.scrollTo(0, 0); },
  close: () => history.back(),
  prod: el => { const p = Number(el.dataset.p); if (openProd.has(p)) openProd.delete(p); else openProd.add(p); render(); },
  d: el => { const p = Number(el.dataset.p), r = linesOf(openK).find(x => x.product_id === p); update(p, (r?.dozen || 0) + Number(el.dataset.d)); },
  del: el => {
    const p = Number(el.dataset.p), k = openK, pr = productOf(p), was = setLocal(k, p, 0);
    save(k, p, 0, { now: true }); render();
    toast(`${pr?.naam || 'Plant'} ${pr?.maat || ''} weggehaald.`, async () => { setLocal(k, p, was); render(); await save(k, p, was, { now: true }); });
  },
  again: async el => {
    const k = Number(el.dataset.k);
    try { const r = await api('/week/bestellen/vorige', { maandag: week, klant_id: k }); toast(`${r.regels} ${r.regels === 1 ? 'plant' : 'planten'} zoals vorige keer.`); await load(); }
    catch (e) { toast(e.message); }
  },
  'pick-plant': () => { sheet = 'plant'; pickQ = ''; history.pushState({ k: openK, s: 1 }, '', `#k${openK}-plant`); render(); },
  'pick-klant': () => { sheet = 'klant'; pickQ = ''; history.pushState({ s: 1 }, '', '#klant'); render(); },
  unpick: () => history.back(),
  add: el => {
    const p = Number(el.dataset.p), prev = D.nogNiet.find(x => x.id === openK)?.vorige?.find(v => v.product_id === p);
    const n = prev?.dozen || 1;
    setLocal(openK, p, n); save(openK, p, n, { now: true });
    history.back();
    setTimeout(() => { const i = $app.querySelector(`.lines li[data-p="${p}"] input`); if (i) { i.focus(); i.select(); } }, 60);
  },
  'pick-k': el => { const k = Number(el.dataset.k); sheet = null; openK = k; history.replaceState({ k }, '', `#k${k}`); render(); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || !acts[el.dataset.a]) return;
  e.preventDefault();
  acts[el.dataset.a](el);
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.i === 'q') { query = el.value; render(); }
  else if (el.dataset.i === 'pq') { pickQ = el.value; render(); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.i === 'n') update(Number(el.dataset.p), Number(el.value));
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.i === 'n') e.target.blur(); });
// the phone's back button closes a customer or a list, like in any app
window.addEventListener('popstate', e => {
  const st = e.state || {};
  sheet = st.s ? sheet : null;
  openK = st.k || null;
  if (D) render();
});
// changes still waiting are saved when the app goes to the background
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); else if (D && !openK && !sheet && !timers.size) load(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});
history.replaceState({}, '', location.pathname);
fetch('/api/status').then(r => r.json()).then(s => (s.ingelogd ? load() : loginView())).catch(() => loginView('De desk is niet bereikbaar. Probeer het zo opnieuw.'));
