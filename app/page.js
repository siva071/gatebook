'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Login, useLang, useSession } from '@/lib/ui';

export default function Gate() {
  const lang = useLang(), s = useSession('gate');
  const { t, e, Toggle } = lang;
  const [view, setView] = useState('home'); // home | in | out | waiting | approved | denied | expired | bye
  const [visit, setVisit] = useState(null);
  const home = () => { setView('home'); setVisit(null); };

  useEffect(() => {
    if (view !== 'waiting' || !visit) return;
    const id = setInterval(async () => {
      try { const { status } = await api(`/api/visits/${visit}`); if (status !== 'pending') setView(status === 'cancelled' ? 'home' : status); }
      catch (x) { if (x.message === 'login') s.expired(); }
    }, 2000);
    return () => clearInterval(id);
  }, [view, visit]);

  // Return to the start screen for the next visitor.
  useEffect(() => {
    if (!['approved', 'denied', 'expired', 'bye'].includes(view)) return;
    const id = setTimeout(home, 15000);
    return () => clearTimeout(id);
  }, [view]);

  if (s.me === undefined) return null;
  if (!s.me) return <Login role="gate" onDone={s.refresh} lang={lang} />;
  const cancel = () => { api(`/api/visits/${visit}`, 'PATCH', { decision: 'cancelled' }).catch(() => {}); home(); };
  const result = (tone, title, sub) => <main className={`full ${tone}`} role="status"><h1>{t(title)}</h1><p>{t(sub)}</p><button onClick={home}>{t('done')}</button></main>;

  if (view === 'approved') return result('go', 'approvedT', 'approvedS');
  if (view === 'denied') return result('stop', 'deniedT', 'callS');
  if (view === 'expired') return result('stop', 'expiredT', 'callS');
  if (view === 'bye') return result('go', 'bye', 'byeS');
  if (view === 'waiting') return <main className="full wait" role="status"><h1>{t('waiting')}</h1><p>{t('waitSub')}</p><div className="pulse" /><button onClick={cancel}>{t('cancel')}</button></main>;
  if (view === 'home') return <main className="gate">
    <div className="bar"><b className="brand">GateBook</b>{Toggle}</div>
    <h1>{t('welcome')}</h1>
    <div className="doors">
      <button className="door come" onClick={() => setView('in')}><b>{t('coming')}</b><span>{t('comingSub')}</span></button>
      <button className="door leave" onClick={() => setView('out')}><b>{t('leaving')}</b><span>{t('leavingSub')}</span></button>
    </div></main>;
  return <main className="narrow">
    <div className="bar"><button className="link" onClick={home}>{t('back')}</button>{Toggle}</div>
    {view === 'in' ? <InForm t={t} e={e} onSent={(id) => { setVisit(id); setView('waiting'); }} /> : <OutForm t={t} e={e} onDone={() => setView('bye')} />}
  </main>;
}

function InForm({ t, e, onSent }) {
  const [flats, setFlats] = useState([]), [photo, setPhoto] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/flats').then(setFlats, (x) => setError(e(x.message))); }, []);
  const submit = async (ev) => {
    ev.preventDefault(); setError(''); setBusy(true);
    const f = Object.fromEntries(new FormData(ev.currentTarget));
    try { onSent((await api('/api/visits', 'POST', { ...f, photo })).id); } catch (x) { setError(e(x.message)); setBusy(false); }
  };
  return <form onSubmit={submit} autoComplete="off">
    <h1>{t('coming')}</h1>
    <label>{t('flat')}<select name="flatId" required defaultValue=""><option value="" disabled>{t('pick')}</option>{flats.map((f) => <option key={f.id} value={f.id}>{f.number}</option>)}</select></label>
    <label>{t('name')}<input name="name" required maxLength={80} /></label>
    <label>{t('phone')}<input name="phone" type="tel" inputMode="numeric" required /></label>
    <fieldset><legend>{t('purpose')}</legend>{['guest', 'delivery', 'service', 'other'].map((p, i) => <label key={p} className="chip"><input type="radio" name="purpose" value={p} defaultChecked={!i} /><span>{t(p)}</span></label>)}</fieldset>
    <Camera t={t} photo={photo} setPhoto={setPhoto} />
    <p className="error" role="alert">{error}</p>
    <button className="primary" disabled={busy}>{t('ask')}</button>
  </form>;
}

function OutForm({ t, e, onDone }) {
  const [error, setError] = useState('');
  const submit = async (ev) => {
    ev.preventDefault(); setError('');
    try { await api('/api/visits/exit', 'POST', { phone: new FormData(ev.currentTarget).get('phone') }); onDone(); } catch (x) { setError(e(x.message)); }
  };
  return <form onSubmit={submit} autoComplete="off"><h1>{t('leaving')}</h1>
    <label>{t('phone')}<input name="phone" type="tel" inputMode="numeric" required autoFocus /></label>
    <p className="error" role="alert">{error}</p><button className="primary">{t('markOut')}</button></form>;
}

function Camera({ t, photo, setPhoto }) {
  const video = useRef(null), [ok, setOk] = useState(null);
  useEffect(() => {
    let stream, gone = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } });
        if (gone) return stream.getTracks().forEach((x) => x.stop());
        video.current.srcObject = stream; setOk(true);
      } catch { if (!gone) setOk(false); }
    })();
    return () => { gone = true; stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  const snap = () => {
    const v = video.current, c = document.createElement('canvas');
    if (!v.videoWidth) return;
    c.width = 400; c.height = Math.round(400 * v.videoHeight / v.videoWidth);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    setPhoto(c.toDataURL('image/jpeg', 0.75));
  };
  if (ok === false) return <p className="note">{t('noCam')}</p>;
  return <div className="camera">
    <video ref={video} autoPlay playsInline muted hidden={!!photo} />{photo && <img src={photo} alt="" />}
    <button type="button" onClick={() => photo ? setPhoto(null) : snap()}>{t(photo ? 'retake' : 'photo')}</button></div>;
}
