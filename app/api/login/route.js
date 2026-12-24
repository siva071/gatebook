import { q } from '@/lib/db';
import { checkPin, cleared, endSession, err, failed, locked, readJson, same, session, startSession } from '@/lib/auth';

export async function GET(req) {
  const role = new URL(req.url).searchParams.get('role');
  if (!['gate', 'owner', 'admin'].includes(role)) return err(400, 'bad_role');
  const s = await session(role);
  return s ? Response.json({ number: s.number, resident: s.resident }) : err(401, 'login');
}

export async function POST(req) {
  const { role, flat, secret } = await readJson(req);
  if (!['gate', 'owner', 'admin'].includes(role) || !secret) return err(400, 'missing');
  const number = String(flat ?? '').trim().toUpperCase();
  const key = `${role}:${number}`;
  if (locked(key)) return err(429, 'locked');
  let row, ok;
  if (role === 'owner') {
    [row] = await q('SELECT * FROM flats WHERE number=$1 AND active', [number]);
    ok = row && checkPin(secret, row.pin_hash);
  } else {
    const want = role === 'gate' ? process.env.GATE_PIN : process.env.ADMIN_PASSWORD;
    ok = want && same(secret, want);
  }
  if (!ok) { failed(key); return err(401, 'wrong'); }
  cleared(key);
  await startSession(role, row);
  return Response.json({ ok: true });
}

export async function DELETE(req) {
  await endSession(new URL(req.url).searchParams.get('role'));
  return Response.json({ ok: true });
}
