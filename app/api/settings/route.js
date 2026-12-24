import { q } from '@/lib/db';
import { entryMode, err, readJson, session } from '@/lib/auth';

export async function GET() {
  if (!(await session('admin'))) return err(401, 'login');
  return Response.json({ entry: await entryMode() });
}

export async function PATCH(req) {
  if (!(await session('admin'))) return err(401, 'login');
  const { entry } = await readJson(req);
  if (!['auto', 'ask'].includes(entry)) return err(400, 'missing');
  await q(`INSERT INTO settings (key, value) VALUES ('entry', $1) ON CONFLICT (key) DO UPDATE SET value = $1`, [entry]);
  return Response.json({ entry });
}
