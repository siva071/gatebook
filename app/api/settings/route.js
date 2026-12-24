import { q } from '@/lib/db';
import { cleared, entryMode, err, gatePin, newPin, readJson, session } from '@/lib/auth';

export async function GET() {
  if (!(await session('admin'))) return err(401, 'login');
  return Response.json({ entry: await entryMode(), gatePin: await gatePin(), gatePinFixed: !!process.env.GATE_PIN });
}

export async function PATCH(req) {
  if (!(await session('admin'))) return err(401, 'login');
  const { entry } = await readJson(req);
  if (!['auto', 'ask'].includes(entry)) return err(400, 'missing');
  await q(`INSERT INTO settings (key, value) VALUES ('entry', $1) ON CONFLICT (key) DO UPDATE SET value = $1`, [entry]);
  return Response.json({ entry });
}

// New gate PIN. Every gate tablet has to enter it again.
export async function POST() {
  if (!(await session('admin'))) return err(401, 'login');
  if (process.env.GATE_PIN) return err(409, 'closed');
  const pin = newPin();
  await q(`INSERT INTO settings (key, value) VALUES ('gate_pin4', $1) ON CONFLICT (key) DO UPDATE SET value = $1`, [pin]);
  await cleared('gate');
  return Response.json({ gatePin: pin });
}
