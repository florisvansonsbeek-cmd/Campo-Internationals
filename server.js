// Campo International: the website, and the Campo desk behind a password.
import './src/tz.js';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate, pool } from './src/db.js';
import { api } from './src/api.js';
import { login, logout, requireAuth, session, loginEnabled } from './src/auth.js';
import { ensureWeekDemo, keepWeekDemoCurrent } from './src/week/demo.js';
import { syncSent } from './src/outlook.js';
import { verify as waVerify, receive as waReceive } from './src/ingest/whatsapp.js';
import { startMailPolling } from './src/ingest/mail.js';
import { aiCheck } from './src/ingest/ai.js';
import { aanvraag } from './src/website.js';
import { readFileSync } from 'node:fs';

const root = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(root, 'public');
// pdf.js (bundled in unpdf, which also reads the shipping papers) draws the originals inside the desk
const pdfjs = fileURLToPath(import.meta.resolve('unpdf/pdfjs'));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

let dbReady = false, dbError = null;

app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // nothing from the API or the health check may be kept by the browser or Railway's edge cache
  if (req.path.startsWith('/api') || req.path === '/healthz') res.set('Cache-Control', 'no-store');
  if (req.path.startsWith('/desk') || req.path.startsWith('/api') || req.path.startsWith('/app')) {
    res.set('X-Frame-Options', 'SAMEORIGIN');
    res.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'");
  }
  next();
});

app.get('/healthz', (req, res) => res.json({ ok: true, database: dbReady, fout: dbError }));

// WhatsApp needs the raw body to check its signature, so it comes before the JSON parser
app.get('/api/whatsapp/webhook', waVerify);
app.post('/api/whatsapp/webhook', express.raw({ type: '*/*', limit: '2mb' }), waReceive);

app.use('/api', express.json({ limit: '40mb' }));
app.post('/api/login', login);
app.post('/api/logout', logout);
app.get('/api/status', (req, res) => res.json({ ingelogd: !!session(req), inloggen: loginEnabled(), database: dbReady }));
app.use('/api', (req, res, next) => (dbReady ? next() : res.status(503).json({ fout: dbError ? `De database is niet bereikbaar: ${dbError}` : 'De database start nog op. Probeer het zo opnieuw.' })));
// the website's price-list request: public, small, and only ever adds a lead for Jan
app.post('/api/website/aanvraag', (req, res) => aanvraag(req, res).catch(e => { console.error('[website]', e.message); res.status(500).json({ fout: 'Er ging iets mis.' }); }));
app.use('/api', requireAuth, api);

// static files: images and fonts may be cached long; pages, scripts and styles are checked every time,
// so after a deploy the desk never mixes old and new modules
const longCache = (res, file) => {
  if (/\.(woff2|webp|avif|png|jpg|svg)$/.test(file)) res.set('Cache-Control', 'public, max-age=2592000');
  else res.set('Cache-Control', 'no-cache');
};
app.get('/desk/vendor/pdf.mjs', (req, res) => {
  res.set('Cache-Control', 'public, max-age=604800');
  res.type('text/javascript').sendFile(pdfjs);
});
app.use('/desk', express.static(path.join(pub, 'desk'), { index: 'index.html', setHeaders: longCache }));
app.get(/^\/desk(\/.*)?$/, (req, res) => res.sendFile(path.join(pub, 'desk', 'index.html')));
// Campo · Bestellingen: Jan's order app for his phone (installable), on the desk's own sign-in and API
app.get(/^\/app$/, (req, res) => res.redirect(301, '/app/'));
app.get('/app/sw.js', (req, res) => { res.set('Cache-Control', 'no-cache').set('Service-Worker-Allowed', '/app/'); res.type('text/javascript').sendFile(path.join(pub, 'app', 'sw.js')); });
app.use('/app', express.static(path.join(pub, 'app'), { index: 'index.html', setHeaders: (res, file) => { if (file.endsWith('.webmanifest')) res.type('application/manifest+json'); longCache(res, file); } }));
// the front page: the head is filled in per request, so search engines and link previews get the right address.
// Indexing stays off until INDEXEREN=ja (for the real domain); SITE_URL fixes the address (e.g. https://www.campointernational.nl).
const SITE_LANGS = ['nl', 'en', 'de', 'fr', 'es', 'it', 'pl'];
const homeHtml = readFileSync(path.join(pub, 'index.html'), 'utf8');
function frontPage(req, res, status = 200) {
  const base = (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const index = process.env.INDEXEREN === 'ja' && status === 200;
  const esc = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const head = [
    `<meta name="robots" content="${index ? 'index, follow' : 'noindex, nofollow'}">`,
    `<link rel="canonical" href="${esc(base)}/">`,
    ...SITE_LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${esc(base)}/?lang=${l}">`),
    `<link rel="alternate" hreflang="x-default" href="${esc(base)}/">`,
    `<meta property="og:url" content="${esc(base)}/">`,
    `<meta property="og:image" content="${esc(base)}/img/delen.png">`,
  ].join('\n');
  res.status(status).set('Cache-Control', 'no-cache').type('html').send(homeHtml.replace('<meta name="robots" content="noindex, nofollow">', head));
}
app.get(['/', '/index.html'], (req, res) => frontPage(req, res));
app.get('/robots.txt', (req, res) => {
  const base = (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  res.type('text/plain').send(process.env.INDEXEREN === 'ja' ? `User-agent: *\nDisallow: /desk/\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
});
app.get('/sitemap.xml', (req, res) => {
  const base = (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const alt = SITE_LANGS.map(l => `<xhtml:link rel="alternate" hreflang="${l}" href="${base}/?lang=${l}"/>`).join('');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${base}/</loc>${alt}</url></urlset>\n`);
});
app.use(express.static(pub, { index: false, setHeaders: longCache }));
app.use((req, res) => frontPage(req, res, 404));

const port = Number(process.env.PORT || 8080);
app.listen(port, () => console.log(`[web] Campo luistert op poort ${port}`));

async function boot() {
  if (!process.env.DATABASE_URL) { dbError = 'DATABASE_URL ontbreekt'; console.error('[db] DATABASE_URL ontbreekt; de desk blijft uit'); return; }
  for (let i = 0; i < 10; i++) {
    try { await migrate(); dbReady = true; dbError = null; break; } catch (e) { dbError = e.message; console.error('[db]', e.message); await new Promise(r => setTimeout(r, 3000 * (i + 1))); }
  }
  if (!dbReady) return;
  try {
    if (!/^(uit|off|nee|false|0)$/i.test(process.env.DEMO_DATA || '')) {
      const out = await ensureWeekDemo();
      if (out) console.log(out.opnieuw ? '[demo] opnieuw gemaakt' : '[demo] aangemaakt', JSON.stringify(out));
    }
    const moved = await keepWeekDemoCurrent();
    if (moved) console.log('[demo] nieuwe week', JSON.stringify(moved));
  } catch (e) { console.error('[demo]', e.message); }
  // when Friday brings new shipping papers, the demo week moves along (only while everything is demo data)
  setInterval(() => keepWeekDemoCurrent().then(d => d && console.log('[demo] nieuwe week', JSON.stringify(d))).catch(e => console.error('[demo]', e.message)), 10 * 60000).unref();
  startMailPolling();
  // drafts Jan sent from Outlook himself are noticed every two minutes (only with the Microsoft link)
  setInterval(() => syncSent().catch(e => console.error('[outlook]', e.message)), 120000).unref();
  if (process.env.XAI_API_KEY) aiCheck().then(r => console.log(r.ok ? `[ai] xAI bereikbaar, model ${r.model} (${r.aantal} modellen)` : `[ai] xAI niet bereikbaar: ${r.reden}`));
  else console.log('[ai] geen XAI_API_KEY: facturen worden met vaste regels gelezen');
  if (!loginEnabled()) console.warn('[desk] DESK_PASSWORD ontbreekt: inloggen staat uit');
}
boot();

const shutdown = () => { pool.end().finally(() => process.exit(0)); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
