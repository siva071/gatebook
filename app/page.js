'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Login, useLang, useSession } from '@/lib/ui';

export default function Gate() {
  const lang = useLang(), s = useSession('gate');
  const { t, e, Toggle } = lang;
  const [view, setView] = useState('home'); // home | in | out | waiting | approved | denied | expired | bye
  const [visit, setVisit] = useState(null);
  const home = () => { setView('home'); setVisit(null); };
  // Opened from the admin page: go straight to a new visitor.
  useEffect(() => { if (new URLSearchParams(location.search).get('new')) { setView('in'); history.replaceState(null, '', '/'); } }, []);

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

// Step 1: camera and photo. Step 2: the visitor's details.
function InForm({ t, e, onSent }) {
  const [flats, setFlats] = useState([]), [photo, setPhoto] = useState(null), [step, setStep] = useState(1), [purpose, setPurpose] = useState('guest');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/flats').then(setFlats, (x) => setError(e(x.message))); }, []);
  const submit = async (ev) => {
    ev.preventDefault(); setError(''); setBusy(true);
    const f = Object.fromEntries(new FormData(ev.currentTarget));
    try { onSent((await api('/api/visits', 'POST', { ...f, purpose: purpose === 'other' ? f.reason : purpose, photo })).id); } catch (x) { setError(e(x.message)); setBusy(false); }
  };
  if (step === 1) return <section className="step">
    <h1>{t('photoFirst')}</h1>
    <Camera t={t} photo={photo} setPhoto={setPhoto} onSkip={() => setStep(2)} />
    {photo && <button className="primary" onClick={() => setStep(2)}>{t('next')}</button>}
    <p className="error" role="alert">{error}</p>
  </section>;
  return <form onSubmit={submit} autoComplete="off">
    <h1>{t('details')}</h1>
    {photo && <div className="thumb"><img src={photo} alt="" /><button type="button" onClick={() => { setPhoto(null); setStep(1); }}>{t('retake')}</button></div>}
    <label>{t('room')}<select name="flatId" required defaultValue=""><option value="" disabled>{t('pick')}</option>{flats.map((f) => <option key={f.id} value={f.id}>{f.number}</option>)}</select></label>
    <label>{t('name')}<input name="name" required maxLength={80} /></label>
    <label>{t('phone')}<input name="phone" type="tel" inputMode="numeric" required /></label>
    <fieldset><legend>{t('purpose')}</legend>{['guest', 'delivery', 'service', 'other'].map((p) => <label key={p} className="chip"><input type="radio" name="kind" value={p} checked={purpose === p} onChange={() => setPurpose(p)} /><span>{t(p)}</span></label>)}</fieldset>
    {purpose === 'other' && <label>{t('reason')}<input name="reason" required maxLength={60} autoFocus /></label>}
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

// Shrinks any picture (camera frame or photo file) to a small JPEG.
function toJpeg(src, w, h) {
  const c = document.createElement('canvas');
  c.width = 480; c.height = Math.round(480 * h / w);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

function Camera({ t, photo, setPhoto, onSkip }) {
  const video = useRef(null), [state, setState] = useState('starting'), [turn, setTurn] = useState(0); // starting | on | denied | none
  useEffect(() => {
    let stream, gone = false;
    const stop = () => stream?.getTracks().forEach((x) => x.stop());
    setState('starting');
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
        if (gone) return stop();
        video.current.srcObject = stream;
      } catch (x) { if (!gone) setState(x?.name === 'NotAllowedError' ? 'denied' : 'none'); }
    })();
    return () => { gone = true; stop(); };
  }, [turn]);
  const snap = () => { const v = video.current; if (v.videoWidth) setPhoto(toJpeg(v, v.videoWidth, v.videoHeight)); };
  const fromFile = async (ev) => {
    const file = ev.target.files?.[0]; if (!file) return;
    try { const img = await createImageBitmap(file); setPhoto(toJpeg(img, img.width, img.height)); } catch { setState('none'); }
  };
  if (photo) return <div className="camera"><img src={photo} alt="" /><button type="button" onClick={() => { setPhoto(null); setTurn(turn + 1); }}>{t('retake')}</button></div>;
  if (state === 'denied' || state === 'none') return <div className="camera">
    <p className="note">{t(state === 'denied' ? 'camDenied' : 'noCam')}</p>
    <button type="button" onClick={() => setTurn(turn + 1)}>{t('camRetry')}</button>
    <label className="button">{t('photoFile')}<input type="file" accept="image/*" capture="user" onChange={fromFile} /></label>
    <button type="button" className="link" onClick={onSkip}>{t('noPhoto')}</button>
  </div>;
  return <div className="camera">
    <video ref={video} autoPlay playsInline muted onLoadedData={() => setState('on')} />
    <button type="button" className="primary" disabled={state !== 'on'} onClick={snap}>{t(state === 'on' ? 'photo' : 'camWait')}</button></div>;
}
