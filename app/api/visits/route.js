import { q, STATUS } from '@/lib/db';
import { register } from '@/lib/register';
import { entryMode, err, readJson, session } from '@/lib/auth';

export async function GET(req) {
  if (new URL(req.url).searchParams.get('as') === 'admin') {
    return (await session('admin')) ? Response.json(await register(req.url, 500)) : err(401, 'login');
  }
  const s = await session('owner');
  if (!s) return err(401, 'login');
  return Response.json(await q(`SELECT v.id, v.name, v.phone, v.purpose, ${STATUS} AS status, v.requested_at, v.in_at, v.out_at,
    v.photo IS NOT NULL AS has_photo FROM visits v WHERE v.flat_id=$1 ORDER BY v.requested_at DESC LIMIT 30`, [s.flatId]));
}

export async function POST(req) {
  if (!(await session('gate'))) return err(401, 'login');
  const b = await readJson(req);
  const name = String(b.name ?? '').trim().slice(0, 80);
  const phone = String(b.phone ?? '').replace(/\D/g, '').slice(-10);
  if (!name) return err(400, 'name');
  if (!/^[6-9]\d{9}$/.test(phone)) return err(400, 'phone');
  // guest, delivery, service, or the visitor's own words
  const purpose = String(b.purpose ?? '').trim().slice(0, 60);
  if (!purpose || purpose === 'resident') return err(400, 'missing');
  const photo = b.photo || null;
  if (photo && (typeof photo !== 'string' || photo.length > 300000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo))) return err(400, 'photo');
  const [bad] = await q('SELECT 1 FROM blocked WHERE phone=$1', [phone]);
  const status = bad ? 'denied' : (await entryMode()) === 'auto' ? 'approved' : 'pending';
  const [row] = await q(`INSERT INTO visits (flat_id, name, phone, purpose, photo, status, in_at)
    SELECT id, $2, $3, $4, $5, $6::text, CASE WHEN $6::text='approved' THEN now() END FROM flats WHERE id=$1 AND active RETURNING id, status, in_at`,
    [Number(b.flatId) || 0, name, phone, purpose, photo, status]);
  return row ? Response.json(row, { status: 201 }) : err(400, 'flat');
}
