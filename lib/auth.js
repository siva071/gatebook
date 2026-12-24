import { cookies } from 'next/headers';
import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { q } from './db';

const NAME = { gate: 'gb_gate', owner: 'gb_owner', admin: 'gb_admin' };
const DAYS = { gate: 90, owner: 30, admin: 1 };

function secret() {
  if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is missing. Run: npm run setup');
  return process.env.SESSION_SECRET;
}
const sign = (s) => createHmac('sha256', secret()).update(s).digest('base64url');
export function same(a, b) {
  const h = (x) => createHmac('sha256', secret()).update(String(x)).digest();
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
const stamp = (role, pinHash) => sign(role === 'owner' ? pinHash : role === 'gate' ? process.env.GATE_PIN : process.env.ADMIN_PASSWORD).slice(0, 12);

export async function startSession(role, flat) {
  const body = Buffer.from(JSON.stringify({ role, flatId: flat?.id, v: stamp(role, flat?.pin_hash), exp: Date.now() + DAYS[role] * 864e5 })).toString('base64url');
  (await cookies()).set(NAME[role], `${body}.${sign(body)}`, {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge: DAYS[role] * 86400,
    secure: process.env.COOKIE_SECURE === '1',
  });
}
export async function endSession(role) { if (NAME[role]) (await cookies()).delete(NAME[role]); }

export async function session(role) {
  const raw = (await cookies()).get(NAME[role])?.value;
  if (!raw) return null;
  const [body, mac] = raw.split('.');
  if (!mac || !same(mac, sign(body))) return null;
  const s = JSON.parse(Buffer.from(body, 'base64url'));
  if (s.role !== role || s.exp < Date.now()) return null;
  if (role !== 'owner') return s.v === stamp(role) ? s : null;
  const [flat] = await q('SELECT id, number, resident, pin_hash FROM flats WHERE id=$1 AND active', [s.flatId]);
  return flat && s.v === stamp(role, flat.pin_hash) ? { role, flatId: flat.id, number: flat.number, resident: flat.resident } : null;
}

// 5 wrong tries locks that login for 15 minutes (per server process).
const tries = (globalThis.__tries ??= new Map());
export function locked(key) {
  const t = tries.get(key);
  if (t && t.until < Date.now()) tries.delete(key);
  return (tries.get(key)?.n ?? 0) >= 5;
}
export function failed(key) { tries.set(key, { n: (tries.get(key)?.n ?? 0) + 1, until: Date.now() + 9e5 }); }
export function cleared(key) { tries.delete(key); }

export const err = (status, error) => Response.json({ error }, { status });
export const readJson = async (req) => { const b = await req.json().catch(() => null); return b && typeof b === 'object' ? b : {}; };
