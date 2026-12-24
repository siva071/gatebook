import { cookies } from 'next/headers';
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { q } from './db';

const NAME = { gate: 'gb_gate', owner: 'gb_owner', admin: 'gb_admin' };
const DAYS = { gate: 90, owner: 30, admin: 1 };

// Made once and kept in the database, unless given in the environment.
async function setting(key, make) {
  await q('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING', [key, make()]);
  return (await q('SELECT value FROM settings WHERE key=$1', [key]))[0].value;
}
const secret = async () => process.env.SESSION_SECRET || (globalThis.__secret ??= await setting('session_secret', () => randomBytes(32).toString('hex')));
export const gatePin = async () => process.env.GATE_PIN || setting('gate_pin', newPin);

const sign = async (s) => createHmac('sha256', await secret()).update(s).digest('base64url');
export async function same(a, b) {
  const key = await secret();
  const h = (x) => createHmac('sha256', key).update(String(x)).digest();
  return timingSafeEqual(h(a), h(b));
}

export const newPin = () => String(randomInt(100000, 1000000));
export function hashPin(pin) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pin, salt, 32).toString('hex')}`;
}
export function checkPin(pin, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(String(pin), salt, 32), Buffer.from(hash, 'hex'));
}

// Changing a password or PIN changes this value, which logs old sessions out.
const stamp = async (role, pinHash) => (await sign(role === 'owner' ? pinHash : role === 'gate' ? await gatePin() : process.env.ADMIN_PASSWORD)).slice(0, 12);

export async function startSession(role, flat) {
  const body = Buffer.from(JSON.stringify({ role, flatId: flat?.id, v: await stamp(role, flat?.pin_hash), exp: Date.now() + DAYS[role] * 864e5 })).toString('base64url');
  (await cookies()).set(NAME[role], `${body}.${await sign(body)}`, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: DAYS[role] * 86400,
    secure: process.env.COOKIE_SECURE === '1' || !!process.env.VERCEL,
  });
}
export async function endSession(role) { if (NAME[role]) (await cookies()).delete(NAME[role]); }

export async function session(role) {
  const raw = (await cookies()).get(NAME[role])?.value;
  if (!raw) return null;
  const [body, mac] = raw.split('.');
  if (!mac || !(await same(mac, await sign(body)))) return null;
  const s = JSON.parse(Buffer.from(body, 'base64url'));
  if (s.role !== role || s.exp < Date.now()) return null;
  if (role !== 'owner') return s.v === (await stamp(role)) ? s : null;
  const [flat] = await q('SELECT id, number, resident, pin_hash FROM flats WHERE id=$1 AND active', [s.flatId]);
  return flat && s.v === (await stamp(role, flat.pin_hash)) ? { role, flatId: flat.id, number: flat.number, resident: flat.resident } : null;
}

// 5 wrong tries lock that login for 15 minutes. Each try is counted before the
// password is checked, so many tries sent at once cannot slip through.
export async function allowTry(key) {
  const [t] = await q(`INSERT INTO login_tries AS l (key, n, until) VALUES ($1, 1, now() + interval '15 minutes')
    ON CONFLICT (key) DO UPDATE SET n = CASE WHEN l.until < now() THEN 1 ELSE l.n + 1 END,
      until = CASE WHEN l.until < now() THEN now() + interval '15 minutes' ELSE l.until END RETURNING n`, [key]);
  return t.n <= 5;
}
export const cleared = (key) => q('DELETE FROM login_tries WHERE key=$1', [key]);

export const err = (status, error) => Response.json({ error }, { status });
export const readJson = async (req) => { const b = await req.json().catch(() => null); return b && typeof b === 'object' ? b : {}; };
