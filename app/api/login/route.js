import { q } from '@/lib/db';
import { allowTry, checkPin, cleared, endSession, err, gatePin, readJson, same, session, startSession } from '@/lib/auth';

export async function GET(req) {
  const role = new URL(req.url).searchParams.get('role');
  if (!['gate', 'owner', 'admin'].includes(role)) return err(400, 'bad_role');
  const s = await session(role);
  if (s && role === 'admin') return Response.json({ gatePin: await gatePin() });
  return s ? Response.json({ number: s.number, resident: s.resident }) : err(401, 'login');
}

export async function POST(req) {
  const { role, flat, secret } = await readJson(req);
  if (!['gate', 'owner', 'admin'].includes(role) || !secret) return err(400, 'missing');
  const number = String(flat ?? '').trim().toUpperCase();
  const key = role === 'owner' ? `owner:${number.slice(0, 12)}` : role;
  let row, ok;
  if (role === 'owner') {
    [row] = await q('SELECT * FROM flats WHERE number=$1 AND active', [number]);
    if (!row) return err(401, 'wrong');
    if (!(await allowTry(key))) return err(429, 'locked');
    ok = checkPin(secret, row.pin_hash);
  } else {
    if (!(await allowTry(key))) return err(429, 'locked');
    const want = role === 'gate' ? await gatePin() : process.env.ADMIN_PASSWORD;
    ok = want && await same(secret, want);
  }
  if (!ok) return err(401, 'wrong');
  await cleared(key);
  await startSession(role, row);
  return Response.json({ ok: true });
}

export async function DELETE(req) {
  await endSession(new URL(req.url).searchParams.get('role'));
  return Response.json({ ok: true });
}
