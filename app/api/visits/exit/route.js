import { q } from '@/lib/db';
import { err, readJson, session } from '@/lib/auth';

export async function POST(req) {
  if (!(await session('gate'))) return err(401, 'login');
  const phone = String((await readJson(req)).phone ?? '').replace(/\D/g, '').slice(-10);
  const rows = await q('UPDATE visits SET out_at=now() WHERE phone=$1 AND in_at IS NOT NULL AND out_at IS NULL RETURNING name, out_at', [phone]);
  return rows.length ? Response.json(rows[0]) : err(404, 'not_inside');
}
