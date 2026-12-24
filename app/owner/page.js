'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, Login, statusOf, time, useLang, useSession } from '@/lib/ui';

export default function Owner() {
  const lang = useLang(), s = useSession('owner');
  const { t, e, why, Toggle } = lang;
  const [visits, setVisits] = useState([]), [error, setError] = useState(''), [perm, setPerm] = useState('granted');
  const seen = useRef(new Set());
  useEffect(() => { setPerm('Notification' in window ? Notification.permission : 'unsupported'); }, []);

  const load = useCallback(async () => {
    try {
      const rows = await api('/api/visits');
      for (const v of rows) if (v.status === 'pending' && !seen.current.has(v.id)) {
        seen.current.add(v.id);
        navigator.vibrate?.([200, 100, 200]);
        // Android Chrome does not allow this constructor; the page itself still updates.
        try { if (Notification.permission === 'granted') new Notification(`${v.name}: ${t('atGate')}`, { body: why(v.purpose) }); } catch {}
      }
      setVisits(rows); setError('');
    } catch (x) { x.message === 'login' ? s.expired() : setError(e(x.message)); }
  }, [t]);
  const latest = useRef(load); latest.current = load;
  useEffect(() => {
    if (!s.me) return;
    latest.current(); const id = setInterval(() => latest.current(), 3000);
    return () => clearInterval(id);
  }, [s.me]);

  if (s.me === undefined) return null;
  if (!s.me) return <Login role="owner" onDone={s.refresh} lang={lang} />;
  const decide = async (id, decision) => { try { await api(`/api/visits/${id}`, 'PATCH', { decision }); await load(); } catch (x) { await load(); setError(e(x.message)); } };
  const waiting = visits.filter((v) => v.status === 'pending'), old = visits.filter((v) => v.status !== 'pending');
  return <main className="narrow">
    <div className="bar"><b className="brand">{t('flat')} {s.me.number}</b><span>{Toggle} <button className="link" onClick={s.logout}>{t('logout')}</button></span></div>
    <p className="error" role="alert">{error}</p>
    <div aria-live="assertive">{waiting.length === 0 ? <section className="empty"><h1>{t('nobody')}</h1><p>{t('nobodyS')}</p></section>
      : waiting.map((v) => <section key={v.id} className="request">
        {v.has_photo && <img src={`/api/visits/${v.id}/photo`} alt="" />}
        <p>{t('atGate')}</p><h1>{v.name}</h1>
        <p>{why(v.purpose)}, <a href={`tel:+91${v.phone}`}>{v.phone}</a></p>
        <div className="pair"><button className="primary" onClick={() => decide(v.id, 'approved')}>{t('approve')}</button><button className="danger" onClick={() => decide(v.id, 'denied')}>{t('deny')}</button></div>
      </section>)}</div>
    {perm === 'default' && <button onClick={async () => setPerm(await Notification.requestPermission())}>{t('alerts')}</button>}
    {old.length > 0 && <><h2>{t('history')}</h2><ul className="log">{old.map((v) => <li key={v.id}><div><b>{v.name}</b><small>{why(v.purpose)}</small></div>
      <div><span className={`tag ${statusOf(v)}`}>{t(statusOf(v))}</span><small>{v.in_at ? `${time(v.in_at)} → ${time(v.out_at)}` : time(v.requested_at)}</small></div></li>)}</ul></>}
  </main>;
}
