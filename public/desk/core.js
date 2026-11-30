// Shared bits of the desk: talking to the server, formatting, icons, dialog and toast.
export const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const attr = h;

export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }
export async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api' + path, {
    method, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Campo': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch { /* empty */ }
  if (r.status === 401 && path !== '/login') { window.dispatchEvent(new CustomEvent('campo:logout')); throw new ApiError('Log opnieuw in.', 401, data); }
  if (!r.ok) throw new ApiError((data && data.fout) || `Er ging iets mis (${r.status}).`, r.status, data);
  return data;
}

// ---------- time and numbers, Dutch style
const TZ = 'Europe/Amsterdam';
const fmt = (o) => new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, ...o });
const F = { time: fmt({ hour: '2-digit', minute: '2-digit' }), day: fmt({ weekday: 'short', day: 'numeric', month: 'short' }), long: fmt({ weekday: 'long', day: 'numeric', month: 'long' }), date: fmt({ day: 'numeric', month: 'short', year: 'numeric' }), ymd: fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }) };
const dkey = d => F.ymd.format(d);
export const fTime = v => (v ? F.time.format(new Date(v)) : '–');
export const fDay = v => (v ? F.day.format(new Date(String(v).length === 10 ? v + 'T12:00:00' : v)) : '–');
export const fLong = v => (v ? F.long.format(new Date(v)) : '');
export const fDate = v => (v ? F.date.format(new Date(String(v).length === 10 ? v + 'T12:00:00' : v)) : '–');
export function dayWord(v) {
  if (!v) return '';
  const d = new Date(String(v).length === 10 ? v + 'T12:00:00' : v), now = new Date();
  const k = dkey(d), t = dkey(now), y = dkey(new Date(now - 864e5)), m = dkey(new Date(+now + 864e5)), mm = dkey(new Date(+now + 2 * 864e5));
  return k === t ? 'vandaag' : k === m ? 'morgen' : k === y ? 'gisteren' : k === mm ? 'overmorgen' : F.day.format(d);
}
export function rel(v) {
  if (!v) return '';
  const diff = Math.round((new Date(v) - new Date()) / 6e4);
  const a = Math.abs(diff);
  const s = a < 1 ? 'nu' : a < 60 ? `${a} min` : a < 60 * 24 ? `${Math.floor(a / 60)} u${a % 60 ? ` ${a % 60} min` : ''}` : `${Math.round(a / 1440)} ${Math.round(a / 1440) === 1 ? 'dag' : 'dagen'}`;
  return a < 1 ? 'nu' : diff > 0 ? `over ${s}` : `${s} geleden`;
}
export const isToday = v => v && dkey(new Date(v)) === dkey(new Date());
const NF = new Intl.NumberFormat('nl-NL');
export const fNum = v => (v == null ? '–' : NF.format(Math.round(Number(v))));
export const fEur = (v, d = 0) => (v == null ? '–' : '€ ' + new Intl.NumberFormat('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v)));
export const fPrice = v => (v == null ? '–' : '€ ' + new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(Number(v)));
// an average price: cents for anything from a euro up, a tenth of a cent below that (cut flowers are priced per stem)
export const fAvg = v => (v == null ? '–' : '€ ' + new Intl.NumberFormat('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(Number(v)) < 1 ? 3 : 2 }).format(Number(v)));
export const fPct = v => (v == null ? '–' : `${String(Math.round(Number(v) * 10) / 10).replace('.', ',')}%`);
export const plural = (n, one, many) => `${fNum(n)} ${Number(n) === 1 ? one : many}`;
export const COUNTRY = { NL: 'Nederland', BE: 'België', DE: 'Duitsland', FR: 'Frankrijk', GB: 'Verenigd Koninkrijk', SE: 'Zweden', NO: 'Noorwegen', DK: 'Denemarken', PL: 'Polen', IT: 'Italië', AT: 'Oostenrijk', CH: 'Zwitserland', ES: 'Spanje', KE: 'Kenia' };
export const LANG = { nl: 'Nederlands', en: 'Engels', de: 'Duits', fr: 'Frans', it: 'Italiaans', pl: 'Pools', sv: 'Zweeds', da: 'Deens', es: 'Spaans', no: 'Noors' };
export const DOW = ['', 'ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];

// ---------- icons (simple line drawings, no brand marks)
const P = {
  today: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  flow: '<rect x="3" y="5" width="5" height="14" rx="1"/><rect x="10" y="5" width="5" height="9" rx="1"/><rect x="17" y="5" width="4" height="6" rx="1"/>',
  inbox: '<path d="M3 13l2.5-7h13L21 13v6H3z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
  in: '<path d="M12 3.5v10"/><path d="M8 9.5l4 4 4-4"/><path d="M4 14.5v5h16v-5"/>',
  uit: '<path d="M12 13.5v-10"/><path d="M8 7.5l4-4 4 4"/><path d="M4 14.5v5h16v-5"/>',
  grower: '<path d="M12 21V11"/><path d="M12 11c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5z"/><path d="M12 14c0-3-2.4-5-5.5-5 0 3 2.4 5 5.5 5z"/><path d="M6 21h12"/>',
  rel: '<circle cx="8.5" cy="8.5" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M3 19.5c.6-3.2 2.8-5.2 5.5-5.2s4.9 2 5.5 5.2"/><path d="M14.6 14.6c.6-.2 1.2-.3 1.9-.3 2.3 0 4 1.6 4.4 4.4"/>',
  customer: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.6-3.6 3.4-6 7-6s6.4 2.4 7 6"/>',
  plant: '<path d="M8 21h8l1-6H7z"/><path d="M12 15V9"/><path d="M12 9c0-3 2-5 5-5 0 3-2 5-5 5z"/><path d="M12 11c0-2.5-1.8-4-4.2-4 0 2.4 1.8 4 4.2 4z"/>',
  plug: '<path d="M9 7V3M15 7V3"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>',
  truck: '<path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="1.5"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>',
  chat: '<path d="M4.5 19.5l1.2-3.6A7.5 7.5 0 1 1 8.4 18.5z"/><path d="M9 10.5h6M9 13.5h4"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  paste: '<rect x="6" y="4" width="12" height="17" rx="1.5"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h3"/>',
  warn: '<path d="M12 3.5L2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  check: '<path d="M4.5 12.5l4.5 4.5 10.5-10.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  phone: '<path d="M5 4h4l1.5 4-2.5 1.5a11 11 0 0 0 6.5 6.5L16 13.5l4 1.5v4a1.5 1.5 0 0 1-1.6 1.5C10.6 20 4 13.4 3.5 5.6A1.5 1.5 0 0 1 5 4z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  out: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V4H4v12h4"/>',
  leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l7-7"/>',
  stock: '<path d="M4 8l8-4 8 4v10l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  logout: '<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  move: '<path d="M4 12h15"/><path d="M14 7l5 5-5 5"/>',
  more: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  grip: '<circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  db: '<ellipse cx="12" cy="6" rx="7" ry="2.8"/><path d="M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6"/><path d="M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8"/>',
  basket: '<path d="M3.5 9.5h17l-1.8 9.2a1.5 1.5 0 0 1-1.5 1.3H6.8a1.5 1.5 0 0 1-1.5-1.3z"/><path d="M8 9.5l3-5M16 9.5l-3-5"/><path d="M9.5 13v3.5M14.5 13v3.5"/>',
  shed: '<path d="M3 20V9.5L12 4l9 5.5V20"/><path d="M7 20v-7h10v7"/><path d="M7 16.5h10"/>',
  send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  book: '<path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M17 7.5h2V20h-2"/><path d="M8.5 8.5h5M8.5 12h5"/>',
  shield: '<path d="M12 3.5l7 2.8v5.4c0 4.3-3 7.6-7 8.8-4-1.2-7-4.5-7-8.8V6.3z"/>',
  plane: '<path d="M21 12c0-.8-.7-1.3-1.5-1.3H14L9.8 4H8l2.4 6.7H6L4.3 8.5H3l1 3.5-1 3.5h1.3L6 13.3h4.4L8 20h1.8l4.2-6.7h5.5c.8 0 1.5-.5 1.5-1.3z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.5 3.5 5.3 3.5 8.5s-1.1 6-3.5 8.5c-2.4-2.5-3.5-5.3-3.5-8.5s1.1-6 3.5-8.5z"/>',
  tag: '<path d="M3.5 12.5V4h8.5l8.5 8.5-8.5 8.5z"/><circle cx="8" cy="8.5" r="1.3"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.8"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="1.8"/><path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5"/><path d="M12 14.5v2"/>',
  undo: '<path d="M9 13.5L4.5 9 9 4.5"/><path d="M4.5 9h10a5 5 0 0 1 0 10H11"/>',
  redo: '<path d="M15 13.5L19.5 9 15 4.5"/><path d="M19.5 9h-10a5 5 0 0 0 0 10H13"/>',
};
export const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
// Jan's logo, the same globe with the leafy branch as on the website (public/index.html)
export const MARK = '<svg class="mark" viewBox="8.5 -1.8 92.4 93.9" aria-hidden="true" focusable="false"><path d="M43.60 86.00Q61.88 78.19 81.75 77.89C77.37 87.32 52.55 90.58 43.60 86.00ZM64.00 74.00Q71.90 62.92 84.87 58.84C87.49 69.46 72.75 77.27 64.00 74.00ZM77.20 50.60Q89.28 51.95 98.90 59.37C91.03 68.84 78.04 61.01 77.20 50.60ZM73.60 45.20Q73.09 31.32 80.88 19.82C89.46 26.68 82.54 42.27 73.60 45.20ZM68.50 27.80Q66.66 13.16 73.40 0.03C83.09 6.32 77.56 23.67 68.50 27.80ZM59.80 24.80Q52.50 13.29 51.64 -0.31C62.82 0.50 65.94 17.25 59.80 24.80Z" fill="#3fa93c"/><path d="M43.60 86.00C49.75 77.43 73.78 70.42 81.75 77.89Q61.88 78.19 43.60 86.00ZM64.00 74.00C63.27 64.22 75.30 52.69 84.87 58.84Q71.90 62.92 64.00 74.00ZM77.20 50.60C84.59 44.81 99.44 48.02 98.90 59.37Q89.28 51.95 77.20 50.60ZM73.60 45.20C67.04 37.83 69.52 20.96 80.88 19.82Q73.09 31.32 73.60 45.20ZM68.50 27.80C61.02 20.75 61.82 2.57 73.40 0.03Q66.66 13.16 68.50 27.80ZM59.80 24.80C50.92 22.13 43.51 6.78 51.64 -0.31Q52.50 13.29 59.80 24.80Z" fill="#a3d65a"/><circle cx="40" cy="50" r="30" fill="#ffffff"/><path d="M50.8 22.0L50.5 22.0L50.2 22.0L50.0 22.1L49.6 22.2L49.3 22.4L49.0 22.6L48.6 22.9L48.2 23.3L47.8 23.6L47.4 24.1M45.7 20.6L45.9 20.7L46.1 20.8L46.4 21.0L46.5 21.3L46.7 21.6L46.9 22.0L47.0 22.5L47.2 23.0L47.3 23.5L47.4 24.1M40.1 20.0L40.8 20.1L41.5 20.3L42.2 20.5L42.9 20.7L43.6 21.1L44.2 21.4L44.9 21.9L45.5 22.3L46.2 22.9L46.8 23.4L47.4 24.1M30.8 21.5L31.8 21.2L32.8 21.0L33.8 20.9L34.9 20.8L35.9 20.8L36.9 20.8L38.0 20.9L39.1 21.0L40.1 21.2L41.2 21.5L42.2 21.8L43.3 22.1L44.3 22.5L45.4 23.0L46.4 23.5L47.4 24.1M14.6 34.1L15.2 33.1L15.9 32.2L16.7 31.3L17.5 30.4L18.3 29.6L19.2 28.8L20.1 28.0L21.1 27.3L22.1 26.6L23.1 26.0L24.2 25.5L25.2 24.9L26.4 24.4L27.5 24.0L28.7 23.6L29.9 23.3L31.1 23.0L32.3 22.8L33.5 22.6L34.8 22.5L36.0 22.4L37.3 22.4L38.6 22.4L39.9 22.5L41.1 22.6L42.4 22.8L43.7 23.1L44.9 23.3L46.2 23.7L47.4 24.1M11.6 59.5L11.2 58.5L11.0 57.4L10.8 56.3L10.6 55.1L10.5 54.0L10.5 52.9L10.5 51.7L10.6 50.6L10.7 49.5L10.9 48.3L11.2 47.2L11.5 46.0L11.8 44.9L12.2 43.8L12.7 42.7L13.2 41.6L13.7 40.5L14.3 39.5L15.0 38.4L15.7 37.4L16.5 36.4L17.3 35.5L18.1 34.5L19.0 33.6L19.9 32.7L20.9 31.9L21.9 31.1L22.9 30.3L24.0 29.6L25.1 28.9L26.2 28.2L27.3 27.6L28.5 27.0L29.7 26.5L30.9 26.0L32.2 25.6L33.4 25.2L34.7 24.8L35.9 24.5L37.2 24.3L38.5 24.1L39.8 23.9L41.1 23.8L42.4 23.8L43.6 23.8L44.9 23.8L46.2 23.9L47.4 24.1M19.0 71.3L18.4 70.7L17.9 70.0L17.4 69.2L16.9 68.4L16.5 67.6L16.2 66.8L15.9 65.9L15.6 65.0L15.4 64.0L15.2 63.1L15.1 62.1L15.0 61.0L15.0 60.0L15.0 58.9L15.1 57.9L15.2 56.8L15.4 55.7L15.6 54.6L15.8 53.4L16.1 52.3L16.5 51.2L16.9 50.0L17.3 48.9L17.8 47.8L18.3 46.6L18.9 45.5L19.5 44.4L20.1 43.3L20.8 42.2L21.5 41.1L22.3 40.1L23.1 39.0L23.9 38.0L24.7 37.0L25.6 36.1L26.5 35.1L27.4 34.2L28.4 33.3L29.4 32.5L30.4 31.6L31.4 30.8L32.4 30.1L33.5 29.4L34.5 28.7L35.6 28.1L36.7 27.5L37.7 26.9L38.8 26.4L39.9 26.0L41.0 25.6L42.1 25.2L43.2 24.9L44.3 24.6L45.3 24.4L46.4 24.2L47.4 24.1M26.0 76.5L25.7 76.3L25.3 75.9L24.9 75.5L24.6 75.1L24.4 74.6L24.1 74.1L23.9 73.5L23.7 72.9L23.5 72.3L23.4 71.6L23.3 70.8L23.3 70.0L23.2 69.2L23.2 68.4L23.3 67.5L23.3 66.6L23.4 65.6L23.5 64.6L23.7 63.6L23.9 62.6L24.1 61.5L24.4 60.4L24.6 59.3L25.0 58.2L25.3 57.0L25.7 55.9L26.1 54.7L26.5 53.6L26.9 52.4L27.4 51.2L27.9 50.0L28.4 48.8L28.9 47.6L29.5 46.5L30.1 45.3L30.7 44.1L31.3 43.0L31.9 41.8L32.6 40.7L33.3 39.6L33.9 38.5L34.6 37.5L35.3 36.4L36.0 35.4L36.7 34.4L37.5 33.5L38.2 32.5L38.9 31.6L39.6 30.8L40.4 30.0L41.1 29.2L41.8 28.4L42.6 27.7L43.3 27.1L44.0 26.5L44.7 25.9L45.4 25.4L46.1 24.9L46.8 24.5L47.4 24.1M31.7 78.8L31.8 78.8L31.8 78.7L31.8 78.5L31.9 78.3L32.0 78.0L32.1 77.7L32.2 77.3L32.3 76.8L32.4 76.3L32.6 75.8L32.8 75.2L32.9 74.6L33.1 73.9L33.4 73.2L33.6 72.4L33.8 71.6L34.1 70.7L34.3 69.9L34.6 68.9L34.9 68.0L35.1 67.0L35.4 65.9L35.7 64.9L36.1 63.8L36.4 62.6L36.7 61.5L37.0 60.3L37.4 59.2L37.7 57.9L38.1 56.7L38.4 55.5L38.8 54.3L39.1 53.0L39.5 51.8L39.9 50.5L40.2 49.2L40.6 48.0L40.9 46.7L41.3 45.5L41.6 44.3L42.0 43.0L42.3 41.8L42.7 40.6L43.0 39.4L43.4 38.3L43.7 37.1L44.0 36.0L44.3 34.9L44.6 33.9L44.9 32.8L45.2 31.9L45.5 30.9L45.7 30.0L46.0 29.1L46.2 28.2L46.5 27.4L46.7 26.7L46.9 26.0L47.1 25.3L47.3 24.7L47.4 24.1M37.8 79.9L38.3 79.9L38.7 79.8L39.2 79.6L39.7 79.4L40.2 79.2L40.7 78.9L41.2 78.5L41.7 78.1L42.2 77.6L42.6 77.1L43.1 76.5L43.6 75.9L44.0 75.2L44.5 74.5L44.9 73.7L45.4 72.9L45.8 72.0L46.2 71.1L46.6 70.2L47.0 69.2L47.4 68.2L47.7 67.1L48.1 66.0L48.4 64.9L48.7 63.8L49.0 62.6L49.3 61.4L49.6 60.2L49.8 58.9L50.1 57.7L50.3 56.4L50.5 55.1L50.6 53.9L50.8 52.6L50.9 51.3L51.0 50.0L51.1 48.7L51.2 47.3L51.2 46.1L51.2 44.8L51.2 43.5L51.2 42.2L51.2 41.0L51.1 39.7L51.0 38.5L50.9 37.3L50.8 36.2L50.6 35.0L50.5 33.9L50.3 32.8L50.1 31.8L49.9 30.7L49.6 29.8L49.4 28.8L49.1 27.9L48.8 27.1L48.5 26.2L48.1 25.5L47.8 24.8L47.4 24.1M46.5 79.2L47.4 79.0L48.2 78.7L49.0 78.3L49.8 77.8L50.6 77.4L51.3 76.8L52.0 76.2L52.7 75.6L53.4 74.9L54.1 74.2L54.7 73.4L55.3 72.6L55.9 71.7L56.4 70.8L56.9 69.9L57.4 68.9L57.9 67.9L58.3 66.8L58.7 65.7L59.0 64.6L59.3 63.5L59.6 62.3L59.8 61.1L60.0 59.9L60.2 58.6L60.3 57.4L60.4 56.1L60.4 54.9L60.4 53.6L60.4 52.3L60.3 51.0L60.2 49.7L60.0 48.4L59.8 47.1L59.6 45.8L59.3 44.5L59.0 43.3L58.7 42.0L58.3 40.8L57.9 39.5L57.5 38.3L57.0 37.1L56.5 36.0L55.9 34.9L55.4 33.8L54.8 32.7L54.1 31.6L53.5 30.6L52.8 29.7L52.1 28.7L51.4 27.9L50.6 27.0L49.8 26.2L49.1 25.5L48.3 24.7L47.4 24.1M59.1 73.2L59.9 72.4L60.7 71.6L61.5 70.8L62.2 69.9L62.9 69.0L63.5 68.1L64.1 67.1L64.6 66.1L65.1 65.1L65.6 64.0L66.0 62.9L66.3 61.8L66.6 60.6L66.9 59.5L67.1 58.3L67.2 57.1L67.3 55.9L67.3 54.7L67.3 53.4L67.3 52.2L67.1 51.0L67.0 49.7L66.8 48.5L66.5 47.2L66.2 46.0L65.8 44.8L65.4 43.6L64.9 42.4L64.4 41.2L63.9 40.0L63.3 38.8L62.6 37.7L61.9 36.6L61.2 35.5L60.4 34.5L59.6 33.4L58.7 32.4L57.9 31.5L56.9 30.6L56.0 29.7L55.0 28.8L54.0 28.0L52.9 27.2L51.9 26.5L50.8 25.8L49.7 25.2L48.6 24.6L47.4 24.1M70.0 50.0L69.9 48.8L69.8 47.6L69.7 46.5L69.5 45.3L69.2 44.2L68.9 43.0L68.5 41.9L68.1 40.8L67.6 39.7L67.0 38.6L66.4 37.6L65.8 36.6L65.1 35.6L64.4 34.6L63.6 33.6L62.8 32.7L61.9 31.8L61.0 31.0L60.0 30.2L59.0 29.4L58.0 28.7L56.9 28.0L55.8 27.4L54.7 26.8L53.5 26.2L52.4 25.7L51.2 25.2L49.9 24.8L48.7 24.4L47.4 24.1M62.9 30.7L62.2 29.9L61.5 29.3L60.7 28.6L59.8 28.0L59.0 27.4L58.1 26.9L57.1 26.4L56.1 25.9L55.1 25.5L54.1 25.2L53.1 24.9L52.0 24.6L50.9 24.4L49.7 24.3L48.6 24.1L47.4 24.1M55.8 24.5L55.1 24.2L54.5 24.0L53.8 23.8L53.1 23.7L52.3 23.6L51.6 23.5L50.8 23.5L50.0 23.6L49.1 23.7L48.3 23.9L47.4 24.1M17.8 70.1L18.7 71.0L19.8 71.8L20.9 72.7L22.2 73.5L23.6 74.3L25.0 75.0L26.5 75.7L28.1 76.4L29.7 77.0L31.4 77.5L33.1 78.0L34.8 78.4L36.5 78.7L38.1 79.0L39.8 79.2L41.4 79.3L43.0 79.4L44.4 79.3L45.9 79.2L47.2 79.0L48.4 78.8M10.9 56.9L11.4 58.1L12.2 59.3L13.1 60.5L14.2 61.7L15.5 62.9L16.9 64.1L18.5 65.2L20.2 66.3L22.1 67.4L24.0 68.4L26.1 69.4L28.3 70.3L30.5 71.1L32.7 71.8L35.0 72.5L37.4 73.0L39.7 73.5L42.0 73.9L44.2 74.1L46.4 74.3L48.5 74.3L50.6 74.3L52.5 74.1L54.3 73.9L56.0 73.5L57.6 73.1L58.9 72.5L60.2 71.9L61.2 71.1M11.0 42.4L10.9 43.6L11.1 44.8L11.5 46.0L12.0 47.3L12.8 48.6L13.8 50.0L15.0 51.3L16.4 52.6L18.0 53.9L19.7 55.1L21.6 56.3L23.7 57.5L25.8 58.6L28.1 59.7L30.5 60.6L32.9 61.5L35.4 62.3L37.9 63.1L40.4 63.7L43.0 64.2L45.5 64.6L47.9 64.9L50.3 65.0L52.7 65.1L54.9 65.1L57.0 64.9L59.0 64.6L60.8 64.2L62.5 63.7L64.0 63.1L65.4 62.4L66.5 61.6L67.5 60.7L68.2 59.7L68.7 58.7M17.3 30.6L16.8 31.5L16.5 32.5L16.5 33.6L16.6 34.7L16.9 35.8L17.5 37.0L18.2 38.2L19.1 39.4L20.2 40.6L21.5 41.8L22.9 43.0L24.5 44.1L26.3 45.2L28.1 46.3L30.1 47.3L32.2 48.3L34.3 49.2L36.5 50.0L38.8 50.7L41.1 51.4L43.4 51.9L45.7 52.4L48.0 52.8L50.3 53.0L52.5 53.2L54.6 53.3L56.6 53.2L58.6 53.1L60.4 52.8L62.1 52.4L63.6 52.0L65.0 51.4L66.2 50.8L67.2 50.1L68.1 49.2L68.8 48.4L69.2 47.4L69.5 46.4L69.6 45.3M29.4 22.0L28.5 22.4L27.8 23.0L27.2 23.6L26.7 24.2L26.3 24.9L26.1 25.7L26.1 26.4L26.2 27.2L26.4 28.1L26.8 29.0L27.3 29.8L28.0 30.7L28.8 31.6L29.8 32.5L30.8 33.3L32.0 34.2L33.2 35.0L34.6 35.8L36.0 36.5L37.6 37.2L39.1 37.9L40.8 38.5L42.4 39.0L44.1 39.5L45.8 39.9L47.5 40.2L49.2 40.5L50.8 40.7L52.4 40.8L54.0 40.8L55.5 40.8L56.9 40.7L58.2 40.5L59.5 40.2L60.6 39.9L61.6 39.5L62.5 39.0L63.3 38.5L63.9 37.9L64.4 37.3L64.7 36.6L64.9 35.8L65.0 35.0L64.9 34.2L64.6 33.4L64.2 32.5L63.7 31.7M50.0 22.1L49.3 21.8L48.5 21.5L47.7 21.3L46.9 21.1L46.2 21.0L45.4 20.8L44.6 20.8L43.9 20.7L43.2 20.7L42.5 20.7L41.8 20.7L41.2 20.8L40.6 21.0L40.1 21.1L39.6 21.3L39.2 21.5L38.9 21.8L38.6 22.0L38.4 22.3L38.2 22.7L38.1 23.0L38.1 23.4L38.1 23.7L38.2 24.1L38.4 24.5L38.7 24.9L39.0 25.3L39.4 25.7L39.8 26.1L40.3 26.5L40.8 26.9L41.4 27.3L42.0 27.7L42.7 28.0L43.4 28.3L44.1 28.6L44.9 28.9L45.6 29.2L46.4 29.4L47.2 29.6L48.0 29.7L48.8 29.9L49.5 29.9L50.3 30.0L51.0 30.0L51.7 30.0L52.3 29.9L52.9 29.9L53.5 29.7L54.0 29.6L54.5 29.4L54.9 29.2L55.3 28.9L55.6 28.7L55.8 28.4L55.9 28.0L56.0 27.7L56.0 27.3L56.0 27.0L55.9 26.6L55.7 26.2L55.5 25.8L55.2 25.4L54.8 25.0L54.3 24.6L53.9 24.2L53.3 23.8L52.7 23.4L52.1 23.0L51.4 22.7L50.7 22.4L50.0 22.1" fill="none" stroke="#1e7a34" stroke-width="1.55" stroke-linecap="round"/><circle cx="40" cy="50" r="29.3" fill="none" stroke="#1e7a34" stroke-width="2.4"/></svg>';

// ---------- status words, always icon + word
export const STAP = {
  binnen: { naam: 'Binnen', uitleg: 'Via mail, WhatsApp of upload; nog niet gelezen', toon: 'info' },
  nakijken: { naam: 'Nakijken', uitleg: 'De desk twijfelt over een regel', toon: 'wait' },
  koppelen: { naam: 'Koppelen', uitleg: 'Planten staan al bij klanten; bevestigen', toon: 'info' },
  rest: { naam: 'Vrij in de loods', uitleg: 'Wat over is: aanbieden vanuit de loods', toon: 'brass' },
  informeren: { naam: 'Klanten informeren', uitleg: 'Bericht per klant klaarzetten en sturen', toon: 'ok' },
  klaar: { naam: 'Klaar', uitleg: 'Alles heeft een plek en is gemeld', toon: 'ok' },
};
// the chain from a grower's offer to the loods; numbered, because it is a real sequence
export const KETEN = {
  aanbod: { nr: 1, naam: 'Aanbod', uitleg: 'Gelezen, gekoppeld aan klanten, risico gewogen', toon: 'info' },
  bellen: { nr: 2, naam: 'Bellen', uitleg: 'Klanten akkoord vragen, offerte versturen', toon: 'wait' },
  besteld: { nr: 3, naam: 'Besteld', uitleg: 'Bij de kweker besteld; de wagen komt eraan', toon: 'brass' },
  loods: { nr: 4, naam: 'In de loods', uitleg: 'Binnen; klaar voor de wagens naar de klanten', toon: 'ok' },
};
export const RISICO = { laag: { naam: 'Laag risico', toon: 'ok' }, middel: { naam: 'Let op', toon: 'wait' }, hoog: { naam: 'Hoog risico', toon: 'bad' } };
export const risicoChip = r => { const x = r && RISICO[r.niveau || r]; return x ? `<span class="risk ${x.toon}"><i aria-hidden="true"></i>${h(x.naam)}</span>` : ''; };
export const stapChip = s => { const x = STAP[s] || { naam: s, toon: '' }; return `<span class="chip ${x.toon}">${x.toon === 'ok' && s === 'klaar' ? icon('check') : ''}${h(x.naam)}</span>`; };
export const kanaalIcon = k => (k === 'whatsapp' ? icon('chat') : k === 'mail' ? icon('mail') : k === 'upload' ? icon('upload') : k === 'plakken' ? icon('paste') : icon('file'));
export const kanaalNaam = k => ({ whatsapp: 'WhatsApp', mail: 'Mail', upload: 'Upload', plakken: 'Geplakt', telefoon: 'Telefoon', demo: 'Demo' }[k] || k);

// ---------- toast and dialog
let toastT = null;
export function toast(msg, act = null) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  if (act) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-act'; b.textContent = act.label;
    b.addEventListener('click', () => { el.hidden = true; act.run(); }, { once: true });
    el.append(' ', b);
  }
  el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, act ? 8000 : 4200);
}
export function dialog({ title, body, ok = 'Opslaan', cancel = 'Annuleren', danger = false, onOk }) {
  const d = document.getElementById('dlg');
  d.innerHTML = `<form method="dialog"><header><h2>${h(title)}</h2></header><div class="body">${body}</div><p class="err" style="color:var(--warn);font-weight:600;padding:0 20px" hidden></p>
    <footer><button class="btn btn-ghost" value="cancel" type="submit" formnovalidate>${h(cancel)}</button><button class="btn ${danger ? 'btn-bad' : 'btn-leaf'}" value="ok" type="submit">${h(ok)}</button></footer></form>`;
  const form = d.querySelector('form');
  form.addEventListener('submit', async e => {
    if (e.submitter && e.submitter.value === 'cancel') return;
    e.preventDefault();
    const err = d.querySelector('.err');
    try {
      e.submitter && (e.submitter.disabled = true);
      const fd = Object.fromEntries(new FormData(form).entries());
      await onOk(fd, d);
      d.close();
    } catch (x) {
      err.hidden = false; err.textContent = x.message;
      if (x.data && x.data.velden) for (const [k, v] of Object.entries(x.data.velden)) { const f = form.querySelector(`[name="${k}"]`); if (f) { f.setAttribute('aria-invalid', 'true'); const l = f.closest('label'); if (l && !l.querySelector('.err')) l.insertAdjacentHTML('beforeend', `<span class="err">${h(v)}</span>`); } }
    } finally { e.submitter && (e.submitter.disabled = false); }
  });
  d.showModal();
  const first = d.querySelector('input,select,textarea'); if (first) first.focus();
}
export const field = (name, label, value = '', { type = 'text', wide = false, opts = null, hint = '', required = false } = {}) => {
  const v = value == null ? '' : value;
  const input = opts
    ? `<select name="${name}">${opts.map(([val, lab]) => `<option value="${h(val)}"${String(val) === String(v) ? ' selected' : ''}>${h(lab)}</option>`).join('')}</select>`
    : type === 'textarea' ? `<textarea name="${name}">${h(v)}</textarea>` : `<input type="${type}" name="${name}" value="${h(v)}"${required ? ' required' : ''}>`;
  return `<label class="f${wide ? ' wide' : ''}">${h(label)}${input}${hint ? `<span class="faint small">${h(hint)}</span>` : ''}</label>`;
};

export function waLink(number, text) { const n = String(number || '').replace(/\D/g, ''); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text || '')}` : null; }
export function mailLink(email, subject, text) { return email ? `mailto:${email}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(text || '')}` : null; }
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Gekopieerd.'); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast('Gekopieerd.'); }
}
export const sum = (a, f = x => x) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
