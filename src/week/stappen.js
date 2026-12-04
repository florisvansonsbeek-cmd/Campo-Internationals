// Monday, the hand-out: every change Jan makes in Verdelen is a step. The arrow ← takes the last step back, → does it
// again. A step keeps only the rows it changed (the boxes per customer and line, the plants Jan hands out himself, the
// customers he put in the list, the orders, the lines he added), as they were before and after. Back puts the "before"
// rows in place, again the "after" rows, both only while those rows are still as the step left them. When something
// else changed them in the meantime (a count at Binnen, an order), the steps so far cannot be taken back any more, and
// the history starts again. With the lock closed nothing goes, nor back or again; open, an approved slip opens again
// as with any change.
import { pool, rows, one, q, log } from '../db.js';
import { ensureWeek, syncProposal, reopenFor, lockOf, setLock, approveSlips } from './model.js';
// Since December the same arrows and lock are on every part of Monday: koers, binnen, verdelen, pakbon and exact. Each
// part has its own steps (verdeel_stappen.deel) and its own lock (Verdelen weken.slot_op, the others weken.sloten).
export const DELEN = ['koers', 'binnen', 'verdelen', 'pakbon', 'exact'];
const NAAM = { koers: 'De koers', binnen: 'Binnen', verdelen: 'Verdelen', pakbon: 'Pakbon en factuur', exact: 'Exact' };

const fail = (msg, status = 400, extra = null) => Object.assign(new Error(msg), { status, extra });
const KEEP = 100;     // steps kept per week
// the locks of one week: closed, nothing in that part changes, nor back or again
export async function locksOf(maandag) {
  const w = await one('SELECT slot_op, sloten FROM weken WHERE maandag = $1', [maandag]);
  const x = w?.sloten || {};
  return Object.fromEntries(DELEN.map(d => [d, d === 'verdelen' ? !!w?.slot_op : !!x[d]]));
}
export async function setPartLock(maandag, deel, dicht, wie) {
  if (!DELEN.includes(deel)) throw fail('Onbekend deel van maandag.');
  if (deel === 'verdelen') return setLock(maandag, dicht, wie);
  await ensureWeek(maandag);
  await q(`UPDATE weken SET sloten = CASE WHEN $3 THEN coalesce(sloten, '{}'::jsonb) || jsonb_build_object($2::text, jsonb_build_object('op', now(), 'door', $4::text))
    ELSE coalesce(sloten, '{}'::jsonb) - $2::text END WHERE maandag = $1`, [maandag, deel, !!dicht, wie]);
  await log(wie, `${NAAM[deel]} ${dicht ? 'op slot' : 'van het slot'}`, 'week', null, { maandag });
}
export async function mustBeOpen(maandag, deel = 'verdelen') {
  if (deel === 'verdelen') {
    if ((await lockOf(maandag)).dicht) throw fail('Verdelen staat op slot: er verandert niets. Open het slot bovenaan Verdelen om iets te verplaatsen.', 409, { slot: true });
    return;
  }
  if ((await locksOf(maandag))[deel]) throw fail(`${NAAM[deel]} staat op slot: er verandert niets. Open het slot bovenaan ${NAAM[deel]}.`, 409, { slot: true });
}

// the rows of the hand-out of one week, by key: v boxes (line, customer), f a plant Jan hands out himself, w a customer
// he put in the list, o an order (customer, plant), r a line he added to a shipment
async function snapVerdelen(maandag, c = pool) {
  const s = new Map();
  const add = async (p, sql, key) => { for (const x of (await c.query(sql, [maandag])).rows) s.set(`${p}:${key(x.j)}`, x.j); };
  await add('v', `SELECT to_jsonb(v) AS j FROM verdeling v JOIN partij_regels r ON r.id = v.regel_id JOIN partijen p ON p.id = r.partij_id WHERE p.maandag = $1`, j => `${j.regel_id}:${j.klant_id}`);
  await add('f', 'SELECT to_jsonb(f) AS j FROM verdeling_vast f WHERE f.maandag = $1', j => j.product_id);
  await add('w', 'SELECT to_jsonb(w) AS j FROM week_klanten w WHERE w.maandag = $1', j => j.klant_id);
  await add('o', 'SELECT to_jsonb(o) AS j FROM weekorders o WHERE o.maandag = $1', j => `${j.klant_id}:${j.product_id}`);
  await add('r', 'SELECT to_jsonb(r) AS j FROM partij_regels r JOIN partijen p ON p.id = r.partij_id WHERE p.maandag = $1 AND r.door IS NOT NULL', j => j.id);
  return s;
}
// the other parts: k the rate; p a shipment (in or not), q a line (counted, broken), g when the week was counted;
// s an approved slip per customer; e and i whether an invoice or purchase order is in Exact
async function snapshot(maandag, deel = 'verdelen', c = pool) {
  if (deel === 'verdelen') return snapVerdelen(maandag, c);
  const s = new Map();
  const add = async (p, sql, key) => { for (const x of (await c.query(sql, [maandag])).rows) s.set(`${p}:${key(x.j)}`, x.j); };
  if (deel === 'koers') await add('k', 'SELECT jsonb_build_object(\'koers\', koers) AS j FROM weken WHERE maandag = $1', () => 0);
  if (deel === 'binnen') {
    await add('p', 'SELECT to_jsonb(p) AS j FROM partijen p WHERE p.maandag = $1', j => j.id);
    await add('q', 'SELECT to_jsonb(r) AS j FROM partij_regels r JOIN partijen p ON p.id = r.partij_id WHERE p.maandag = $1', j => j.id);
    await add('g', 'SELECT jsonb_build_object(\'geteld_op\', geteld_op, \'geteld_door\', geteld_door) AS j FROM weken WHERE maandag = $1', () => 0);
  }
  if (deel === 'pakbon') await add('s', `SELECT jsonb_build_object('id', id, 'klant_id', klant_id, 'nummer', nummer) AS j FROM pakbonnen WHERE maandag = $1 AND status = 'akkoord'`, j => j.klant_id);
  if (deel === 'exact') {
    await add('e', `SELECT jsonb_build_object('id', id, 'exact', exact, 'exact_nummer', exact_nummer, 'exact_op', exact_op, 'exact_door', exact_door) AS j FROM pakbonnen WHERE maandag = $1 AND status = 'akkoord'`, j => j.id);
    await add('i', `SELECT jsonb_build_object('id', id, 'exact', exact, 'exact_nummer', exact_nummer, 'exact_op', exact_op, 'exact_door', exact_door) AS j FROM partijen WHERE maandag = $1`, j => j.id);
  }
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
const sig = (k, x) => {
  if (x == null) return '-';
  switch (k[0]) {
    case 'v': return `${x.dozen}|${x.door}`;
    case 'o': return String(x.dozen);
    case 'k': return String(x.koers);
    case 'p': return String(x.binnen_op || '');
    case 'q': return `${x.geteld}|${x.uitval}`;
    case 'g': return String(x.geteld_op || '');
    case 'e': case 'i': return String(x.exact);
    default: return '+';
  }
};

// Runs one change of the hand-out and keeps it as a step. "wat" says what Jan did (or makes that from the result).
export async function step(maandag, wat, wie, fn, deel = 'verdelen') {
  if (maandag) await mustBeOpen(maandag, deel);
  const voor = maandag ? await snapshot(maandag, deel) : null;
  const out = (await fn()) || {};
  if (!maandag) return out;
  const d = diff(voor, await snapshot(maandag, deel));
  if (!d) return { ...out, stap: null };
  await ensureWeek(maandag);
  // a new step: what was taken back cannot be done again any more
  await q('DELETE FROM verdeel_stappen WHERE maandag = $1 AND deel = $2 AND terug_op IS NOT NULL', [maandag, deel]);
  const label = String(typeof wat === 'function' ? wat(out) : wat).slice(0, 300);
  const s = await one('INSERT INTO verdeel_stappen (maandag, deel, wat, voor, na, door) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', [maandag, deel, label, JSON.stringify(d.voor), JSON.stringify(d.na), wie]);
  await q(`DELETE FROM verdeel_stappen WHERE maandag = $1 AND deel = $2 AND id < (SELECT min(id) FROM (SELECT id FROM verdeel_stappen WHERE maandag = $1 AND deel = $2 ORDER BY id DESC LIMIT ${KEEP}) x)`, [maandag, deel]);
  return { ...out, stap: s.id };
}

// what the arrows say: the step ← takes back and the one → does again
export async function stepsOf(maandag, deel = 'verdelen') {
  const back = await one('SELECT id, wat, op FROM verdeel_stappen WHERE maandag = $1 AND deel = $2 AND terug_op IS NULL ORDER BY id DESC LIMIT 1', [maandag, deel]);
  const again = await one('SELECT id, wat, op FROM verdeel_stappen WHERE maandag = $1 AND deel = $2 AND terug_op IS NOT NULL ORDER BY id ASC LIMIT 1', [maandag, deel]);
  const n = await one('SELECT count(*) FILTER (WHERE terug_op IS NULL) AS terug, count(*) FILTER (WHERE terug_op IS NOT NULL) AS vooruit FROM verdeel_stappen WHERE maandag = $1 AND deel = $2', [maandag, deel]);
  return { terug: back, vooruit: again, aantal: { terug: n.terug, vooruit: n.vooruit } };
}
// every part at once, with its lock: for the page
export async function partsOf(maandag) {
  const locks = await locksOf(maandag);
  return Object.fromEntries(await Promise.all(DELEN.map(async d => [d, { ...(await stepsOf(maandag, d)), dicht: locks[d] }])));
}
// a part done again from scratch (Opnieuw doen): its history goes and its lock opens
export async function clearParts(maandag, delen, wie) {
  await q('DELETE FROM verdeel_stappen WHERE maandag = $1 AND deel = ANY($2)', [maandag, delen]);
  for (const d of delen) if ((await locksOf(maandag))[d]) await setPartLock(maandag, d, false, wie);
}

export async function stepBack(maandag, { stap = null } = {}, wie, deel = 'verdelen') {
  await mustBeOpen(maandag, deel);
  const s = await one('SELECT * FROM verdeel_stappen WHERE maandag = $1 AND deel = $2 AND terug_op IS NULL ORDER BY id DESC LIMIT 1', [maandag, deel]);
  if (!s) throw fail('Er is niets meer om terug te zetten.', 409);
  if (stap && s.id !== Number(stap)) throw fail(`Dit was niet je laatste stap meer. Zet het terug met de pijl ← bovenaan ${NAAM[deel]}.`, 409);
  const r = await apply(maandag, s, s.na, s.voor, { terug: true }, wie);
  await q('UPDATE verdeel_stappen SET terug_op = now() WHERE id = $1', [s.id]);
  await log(wie, `Terug: ${s.wat}`, 'week', null, { maandag, deel });
  return { wat: s.wat, ...r };
}
export async function stepAgain(maandag, wie, deel = 'verdelen') {
  await mustBeOpen(maandag, deel);
  const s = await one('SELECT * FROM verdeel_stappen WHERE maandag = $1 AND deel = $2 AND terug_op IS NOT NULL ORDER BY id ASC LIMIT 1', [maandag, deel]);
  if (!s) throw fail('Er is niets om opnieuw te doen.', 409);
  const r = await apply(maandag, s, s.voor, s.na, { terug: false }, wie);
  await q('UPDATE verdeel_stappen SET terug_op = NULL WHERE id = $1', [s.id]);
  await log(wie, `Opnieuw: ${s.wat}`, 'week', null, { maandag, deel });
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
  const deel = s.deel || 'verdelen';
  const cur = await snapshot(maandag, deel);
  // still as the step left it? If not, something else changed these rows: the history starts again from here
  if (Object.keys(target).some(k => sig(k, cur.get(k)) !== sig(k, expect[k]))) {
    await q('DELETE FROM verdeel_stappen WHERE maandag = $1 AND deel = $2', [maandag, deel]);
    throw fail(`Dit kan niet meer ${terug ? 'terug' : 'opnieuw'}: ${NAAM[deel] === 'Verdelen' ? 'de verdeling' : NAAM[deel].toLowerCase()} is intussen ook op een andere manier veranderd. De pijltjes beginnen vanaf hier opnieuw.`, 409);
  }
  if (deel !== 'verdelen') return applyPart(maandag, deel, cur, target, { terug }, wie);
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
    await q('DELETE FROM verdeel_stappen WHERE maandag = $1 AND deel = $2', [maandag, deel]);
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

// the other parts: what a step back or again does there
async function applyPart(maandag, deel, cur, target, { terug }, wie) {
  const keys = Object.keys(target), of = p => keys.filter(k => k[0] === p), idOf = k => Number(k.split(':')[1]);
  const again = terug ? 'terug' : 'opnieuw';
  if (deel === 'koers') {
    await q('UPDATE weken SET koers = $2, koers_op = now(), koers_door = $3 WHERE maandag = $1', [maandag, target['k:0']?.koers ?? null, wie]);
    return {};
  }
  if (deel === 'binnen') {
    // boxes on an approved slip stay as they are: first Opnieuw doen (or reopen the slip)
    const ps = of('p').filter(k => sig(k, target[k]) !== sig(k, cur.get(k))).map(idOf);
    const qs = of('q').filter(k => sig(k, target[k]) !== sig(k, cur.get(k))).map(idOf);
    const used = ps.length || qs.length ? await one(`SELECT s.nummer, k.naam AS klant FROM pakbon_regels x JOIN pakbonnen s ON s.id = x.pakbon_id JOIN klanten k ON k.id = s.klant_id
      JOIN partij_regels r ON r.id = x.regel_id WHERE s.status = 'akkoord' AND (r.partij_id = ANY($1) OR r.id = ANY($2)) LIMIT 1`, [ps, qs]) : null;
    if (used) throw fail(`Dit kan niet ${again}: pakbon ${used.nummer} van ${used.klant} heeft dozen hiervan en is akkoord. Kies Opnieuw doen vanaf Binnen bovenaan Maandag.`, 409);
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const insert = async (table, row) => {
        const names = Object.keys(row).filter(n => /^[a-z_][a-z0-9_]*$/.test(n)), qt = n => `"${n}"`;
        await c.query(`INSERT INTO ${table} (${names.map(qt).join(', ')}) SELECT ${names.map(qt).join(', ')} FROM jsonb_populate_record(NULL::${table}, $1::jsonb) ON CONFLICT (id) DO NOTHING`, [JSON.stringify(row)]);
      };
      for (const k of of('p')) { const t = target[k]; if (t && cur.get(k)) await c.query('UPDATE partijen SET binnen_op = $2 WHERE id = $1', [idOf(k), t.binnen_op]); else if (t) await insert('partijen', t); }
      for (const k of of('q')) { const t = target[k]; if (t && cur.get(k)) await c.query('UPDATE partij_regels SET geteld = $2, uitval = $3 WHERE id = $1', [idOf(k), t.geteld, t.uitval]); else if (t) await insert('partij_regels', t); }
      // what was not there: only what Jan added himself goes
      for (const k of of('q')) if (!target[k] && cur.get(k)?.door) await c.query('DELETE FROM partij_regels WHERE id = $1', [idOf(k)]);
      for (const k of of('p')) if (!target[k] && cur.get(k)?.door) await c.query('DELETE FROM partijen WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM partij_regels WHERE partij_id = $1)', [idOf(k)]);
      if (target['g:0'] !== undefined) await c.query('UPDATE weken SET geteld_op = $2, geteld_door = $3 WHERE maandag = $1', [maandag, target['g:0']?.geteld_op ?? null, target['g:0']?.geteld_door ?? null]);
      // the sequences stay ahead of ids that came back
      await c.query(`SELECT setval(pg_get_serial_sequence('partijen', 'id'), greatest((SELECT max(id) FROM partijen), 1))`);
      await c.query(`SELECT setval(pg_get_serial_sequence('partij_regels', 'id'), greatest((SELECT max(id) FROM partij_regels), 1))`);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    await syncProposal(maandag);
    return {};
  }
  if (deel === 'pakbon') {
    const back = of('s').filter(k => !target[k] && cur.get(k)).map(idOf), make = of('s').filter(k => target[k] && !cur.get(k)).map(idOf);
    if (back.length) {
      const { hard } = await approvedOf(maandag, back);
      if (hard.length) throw fail(`De factuur ${hard[0].nummer} van ${hard[0].klant} is al ${hard[0].why}; die zet de desk niet meer terug.`, 409);
      await reopenFor(maandag, back, wie);
    }
    const made = make.length ? await approveSlips(maandag, make, wie) : [];
    return { akkoord: made.map(x => x.id) };
  }
  if (deel === 'exact') {
    const ex = await (await import('../exact.js')).exactCan();
    const all = of('e').concat(of('i'));
    const out = all.filter(k => target[k]?.exact === 'open' && cur.get(k)?.exact === 'in_exact');
    const put = all.filter(k => target[k]?.exact === 'in_exact' && cur.get(k)?.exact === 'open');
    if (out.length && ex.bron === 'api') throw fail('Wat in het echte Exact staat, zet de desk niet terug. Haal het in Exact weg; zet het daarna hier terug bij de boeking.', 409);
    // back: out of the desk, and out of the demo-Exact
    for (const k of out) {
      const isSlip = k[0] === 'e';
      const x = await one(isSlip ? 'SELECT nummer FROM pakbonnen WHERE id = $1' : 'SELECT p.nummer, l.naam FROM partijen p JOIN leveranciers l ON l.id = p.leverancier_id WHERE p.id = $1', [idOf(k)]);
      if (ex.bron === 'demo' && x) await q(`DELETE FROM exact_boekingen WHERE bron = 'demo' AND soort = $1 AND referentie = $2${isSlip ? '' : ' AND relatie = $3'}`, isSlip ? ['verkoop', x.nummer] : ['inkoop', x.nummer, x.naam]);
      await q(`UPDATE ${isSlip ? 'pakbonnen' : 'partijen'} SET exact = 'open', exact_nummer = NULL, exact_op = NULL, exact_door = NULL WHERE id = $1`, [idOf(k)]);
    }
    // again: into Exact the way it went the first time (with the connection or the demo; by hand stays by hand)
    if (put.length) {
      if (ex.kan) {
        await (await import('../exact.js')).exactPush({ pakbonnen: put.filter(k => k[0] === 'e').map(idOf), partijen: put.filter(k => k[0] === 'i').map(idOf) }, wie);
      } else {
        for (const k of put) await q(`UPDATE ${k[0] === 'e' ? 'pakbonnen' : 'partijen'} SET exact = 'in_exact', exact_nummer = $2, exact_op = now(), exact_door = $3 WHERE id = $1`, [idOf(k), target[k].exact_nummer, wie]);
      }
    }
    return {};
  }
  return {};
}
