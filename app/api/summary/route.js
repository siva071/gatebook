import { q } from '@/lib/db';
import { err, session } from '@/lib/auth';

const TODAY = `(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`;

export async function GET() {
  if (!(await session('admin'))) return err(401, 'login');
  const [counts] = await q(`SELECT
      count(*) FILTER (WHERE in_at IS NOT NULL AND out_at IS NULL)::int AS inside,
      count(*) FILTER (WHERE in_at >= ${TODAY})::int AS came,
      count(*) FILTER (WHERE out_at >= ${TODAY})::int AS left_today,
      count(*) FILTER (WHERE status='pending' AND requested_at >= now() - interval '5 minutes')::int AS waiting
    FROM visits WHERE purpose <> 'resident'`);
  return Response.json(counts);
}
