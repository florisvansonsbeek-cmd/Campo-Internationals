// Monday, the hand-out: every change Jan makes in Verdelen is a step. The arrow ← takes the last step back, → does it
// again. A step keeps only the rows it changed (the boxes per customer and line, the plants Jan hands out himself, the
// customers he put in the list, the orders, the lines he added), as they were before and after. Back puts the "before"
// rows in place, again the "after" rows, both only while those rows are still as the step left them. When something
// else changed them in the meantime (a count at Binnen, an order), the steps so far cannot be taken back any more, and
// the history starts again. With the lock closed nothing goes, nor back or again; open, an approved slip opens again
// as with any change.
import { pool, rows, one, q, log } from '../db.js';
import { ensureWeek, syncProposal, reopenFor, lockOf } from './model.js';

const fail = (msg, status = 400, extra = null) => Object.assign(new Error(msg), { status, extra });
const KEEP = 100;     // steps kept per week
// the lock on top of Verdelen: closed, no step goes, nor back or again
async function mustBeOpen(maandag) {
  if ((await lockOf(maandag)).dicht) throw fail('Verdelen staat op slot: er verandert niets. Open het slot bovenaan Verdelen om iets te verplaatsen.', 409, { slot: true });
}

// the rows of the hand-out of one week, by key: v boxes (line, customer), f a plant Jan hands out himself, w a customer
// he put in the list, o an order (customer, plant), r a line he added to a shipment
async function snapshot(maandag, c = pool) {
  const s = new Map();
  const add = async (p, sql, key) => { for (const x of (await c.query(sql, [maandag])).rows) s.set(`${p}:${key(x.j)}`, x.j); };
  await add('v', `SELECT to_jsonb(v) AS j FROM verdeling v JOIN partij_regels r ON r.id = v.regel_id JOIN partijen p ON p.id = r.partij_id WHERE p.maandag = $1`, j => `${j.regel_id}:${j.klant_id}`);
  await add('f', 'SELECT to_jsonb(f) AS j FROM verdeling_vast f WHERE f.maandag = $1', j => j.product_id);
  await add('w', 'SELECT to_jsonb(w) AS j FROM week_klanten w WHERE w.maandag = $1', j => j.klant_id);
  await add('o', 'SELECT to_jsonb(o) AS j FROM weekorders o WHERE o.maandag = $1', j => `${j.klant_id}:${j.product_id}`);
  await add('r', 'SELECT to_jsonb(r) AS j FROM partij_regels r JOIN partijen p ON p.id = r.partij_id WHERE p.maandag = $1 AND r.door IS NOT NULL', j => j.id);
  return s;
}
function diff(a, b) {
  const voor = {}, na = {};
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(k) ?? null, y = b.get(k) ?? null;
    if (JSON.stringify(x) !== JSON.stringify(y)) { voor[k] = x; na[k] = y; }
  }
  return Object.keys(voor).length ? { voor, na } : null;
}
// what counts when checking that a row is still as a step left it: the boxes and who set them, the order, or that it is there
const sig = (k, x) => (x == null ? '-' : k[0] === 'v' ? `${x.dozen}|${x.door}` : k[0] === 'o' ? String(x.dozen) : '+');

// Runs one change of the hand-out and keeps it as a step. "wat" says what Jan did (or makes that from the result).
export async function step(maandag, wat, wie, fn) {
  if (maandag) await mustBeOpen(maandag);
  const voor = maandag ? await snapshot(maandag) : null;
  const out = (await fn()) || {};
  if (!maandag) return out;
  const d = diff(voor, await snapshot(maandag));
  if (!d) return { ...out, stap: null };
  await ensureWeek(maandag);
  // a new step: what was taken back cannot be done again any more
  await q('DELETE FROM verdeel_stappen WHERE maandag = $1 AND terug_op IS NOT NULL', [maandag]);
  const label = String(typeof wat === 'function' ? wat(out) : wat).slice(0, 300);
  const s = await one('INSERT INTO verdeel_stappen (maandag, wat, voor, na, door) VALUES ($1, $2, $3, $4, $5) RETURNING id', [maandag, label, JSON.stringify(d.voor), JSON.stringify(d.na), wie]);
  await q(`DELETE FROM verdeel_stappen WHERE maandag = $1 AND id < (SELECT min(id) FROM (SELECT id FROM verdeel_stappen WHERE maandag = $1 ORDER BY id DESC LIMIT ${KEEP}) x)`, [maandag]);
  return { ...out, stap: s.id };
}

// what the arrows say: the step ← takes back and the one → does again
export async function stepsOf(maandag) {
  const back = await one('SELECT id, wat, op FROM verdeel_stappen WHERE maandag = $1 AND terug_op IS NULL ORDER BY id DESC LIMIT 1', [maandag]);
  const again = await one('SELECT id, wat, op FROM verdeel_stappen WHERE maandag = $1 AND terug_op IS NOT NULL ORDER BY id ASC LIMIT 1', [maandag]);
  const n = await one('SELECT count(*) FILTER (WHERE terug_op IS NULL) AS terug, count(*) FILTER (WHERE terug_op IS NOT NULL) AS vooruit FROM verdeel_stappen WHERE maandag = $1', [maandag]);
  return { terug: back, vooruit: again, aantal: { terug: n.terug, vooruit: n.vooruit } };
}

export async function stepBack(maandag, { stap = null } = {}, wie) {
  await mustBeOpen(maandag);
  const s = await one('SELECT * FROM verdeel_stappen WHERE maandag = $1 AND terug_op IS NULL ORDER BY id DESC LIMIT 1', [maandag]);
  if (!s) throw fail('Er is niets meer om terug te zetten.', 409);
  if (stap && s.id !== Number(stap)) throw fail('Dit was niet je laatste stap meer. Zet het terug met de pijl ← bovenaan Verdelen.', 409);
  const r = await apply(maandag, s, s.na, s.voor, { terug: true }, wie);
  await q('UPDATE verdeel_stappen SET terug_op = now() WHERE id = $1', [s.id]);
  await log(wie, `Terug: ${s.wat}`, 'week', null, { maandag });
  return { wat: s.wat, ...r };
}
export async function stepAgain(maandag, wie) {
  await mustBeOpen(maandag);
  const s = await one('SELECT * FROM verdeel_stappen WHERE maandag = $1 AND terug_op IS NOT NULL ORDER BY id ASC LIMIT 1', [maandag]);
  if (!s) throw fail('Er is niets om opnieuw te doen.', 409);
  const r = await apply(maandag, s, s.voor, s.na, { terug: false }, wie);
  await q('UPDATE verdeel_stappen SET terug_op = NULL WHERE id = $1', [s.id]);
  await log(wie, `Opnieuw: ${s.wat}`, 'week', null, { maandag });
  return { wat: s.wat, ...r };
}

// the approved slips among these customers: soft ones open again with the lock open, hard ones (sent, or in the real
// Exact) never
async function approvedOf(maandag, ks) {
  if (!ks.length) return { soft: [], hard: [] };
  const list = await rows(`SELECT s.id, s.klant_id, s.nummer, s.exact, k.naam AS klant,
      (SELECT c.status FROM concepten c WHERE c.pakbon_id = s.id AND c.status <> 'vervallen' LIMIT 1) AS concept
    FROM pakbonnen s JOIN klanten k ON k.id = s.klant_id WHERE s.maandag = $1 AND s.klant_id = ANY($2) AND s.status = 'akkoord'`, [maandag, ks]);
  const demo = list.some(s => s.exact === 'in_exact') ? (await (await import('../exact.js')).exactCan()).bron === 'demo' : false;
  const hardOf = s => (s.concept === 'verstuurd' ? 'verstuurd' : s.exact === 'in_exact' && !demo ? 'in Exact gezet' : null);
  return { soft: list.filter(s => !hardOf(s)), hard: list.filter(hardOf).map(s => ({ ...s, why: hardOf(s) })) };
}

async function apply(maandag, s, expect, target, { terug }, wie) {
  const cur = await snapshot(maandag);
  // still as the step left it? If not, something else changed these rows: the history starts again from here
  if (Object.keys(target).some(k => sig(k, cur.get(k)) !== sig(k, expect[k]))) {
    await q('DELETE FROM verdeel_stappen WHERE maandag = $1', [maandag]);
    throw fail(`Dit kan niet meer ${terug ? 'terug' : 'opnieuw'}: de verdeling is intussen ook op een andere manier veranderd (bijvoorbeeld een telling bij Binnen of een bestelling). De pijltjes beginnen vanaf hier opnieuw.`, 409);
  }
  // whose invoice changes: the customers whose number of boxes is different afterwards
  const ks = [...new Set(Object.keys(target).filter(k => k[0] === 'v' && (cur.get(k)?.dozen || 0) !== (target[k]?.dozen || 0)).map(k => Number(k.split(':')[2])))];
  const { soft, hard } = await approvedOf(maandag, ks);
  if (hard.length) throw fail(`De factuur ${hard[0].nummer} van ${hard[0].klant} is al ${hard[0].why}; die verandert de desk niet meer.`, 409);
  // the lock is open (or this step would not get here): an approved slip opens again, as with any change
  if (soft.length) await reopenFor(maandag, soft.map(x => x.klant_id), wie);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await put(c, maandag, target);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if (e.status) throw e;
    console.error('[stappen]', e.message);
    await q('DELETE FROM verdeel_stappen WHERE maandag = $1', [maandag]);
    throw fail(`Dit kan niet meer ${terug ? 'terug' : 'opnieuw'}: een deel ervan bestaat niet meer. De pijltjes beginnen vanaf hier opnieuw.`, 409);
  } finally { c.release(); }
  await syncProposal(maandag);
  return { heropend: soft.map(x => ({ klant_id: x.klant_id, klant: x.klant, nummer: x.nummer })) };
}

// puts rows back as given: a row is written whole (as it was), or removed when it was not there
async function put(c, maandag, target) {
  const keys = Object.keys(target), of = p => keys.filter(k => k[0] === p);
  // the columns come from the table itself (to_jsonb of its rows); an existing row keeps its id
  const upsert = async (table, conflict, row) => {
    const names = Object.keys(row).filter(n => /^[a-z_][a-z0-9_]*$/.test(n)), qt = n => `"${n}"`;
    const set = names.filter(n => !conflict.includes(n) && n !== 'id').map(n => `${qt(n)} = EXCLUDED.${qt(n)}`);
    await c.query(`INSERT INTO ${table} (${names.map(qt).join(', ')}) SELECT ${names.map(qt).join(', ')} FROM jsonb_populate_record(NULL::${table}, $1::jsonb)
      ON CONFLICT (${conflict.join(', ')}) DO ${set.length ? `UPDATE SET ${set.join(', ')}` : 'NOTHING'}`, [JSON.stringify(row)]);
  };
  const part = k => k.split(':').slice(1).map(Number);
  // lines Jan added that must be there, before their boxes
  for (const k of of('r')) if (target[k]) await upsert('partij_regels', ['id'], target[k]);
  for (const k of of('v')) {
    const [r, kl] = part(k);
    if (target[k]) await upsert('verdeling', ['regel_id', 'klant_id'], target[k]);
    else await c.query('DELETE FROM verdeling WHERE regel_id = $1 AND klant_id = $2', [r, kl]);
  }
  // lines that must not be there (their boxes went just now)
  for (const k of of('r')) if (!target[k]) await c.query('DELETE FROM partij_regels WHERE id = $1 AND door IS NOT NULL', [part(k)[0]]);
  for (const k of of('f')) {
    if (target[k]) await upsert('verdeling_vast', ['maandag', 'product_id'], target[k]);
    else await c.query('DELETE FROM verdeling_vast WHERE maandag = $1 AND product_id = $2', [maandag, part(k)[0]]);
  }
  for (const k of of('w')) {
    if (target[k]) await upsert('week_klanten', ['maandag', 'klant_id'], target[k]);
    else await c.query('DELETE FROM week_klanten WHERE maandag = $1 AND klant_id = $2', [maandag, part(k)[0]]);
  }
  for (const k of of('o')) {
    const [kl, pid] = part(k);
    if (target[k]) await upsert('weekorders', ['maandag', 'klant_id', 'product_id'], target[k]);
    else await c.query('DELETE FROM weekorders WHERE maandag = $1 AND klant_id = $2 AND product_id = $3', [maandag, kl, pid]);
  }
}
