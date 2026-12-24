import { q } from '@/lib/db';
import { err, session } from '@/lib/auth';

export async function GET(_req, { params }) {
  const admin = await session('admin');
  const owner = admin ? null : await session('owner');
  if (!admin && !owner) return err(401, 'login');
  const [v] = await q('SELECT flat_id, photo FROM visits WHERE id=$1', [Number((await params).id) || 0]);
  if (!v?.photo || (owner && v.flat_id !== owner.flatId)) return err(404, 'not_found');
  return new Response(Buffer.from(v.photo.split(',')[1], 'base64'), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } });
}
