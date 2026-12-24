'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Login, useLang, useSession } from '@/lib/ui';
import { watchFace } from '@/lib/face';
import { canListen, hush, listen, say } from '@/lib/voice';
import * as parse from '@/lib/parse';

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
    {view === 'in' ? <InForm t={t} e={e} lang={lang.lang} onSent={(r) => { setVisit(r.id); setView(r.status === 'approved' ? 'approved' : 'waiting'); }} /> : <OutForm t={t} e={e} onDone={() => setView('bye')} />}
  </main>;
}

// Step 1: camera and photo. Step 2: the visitor's details, asked aloud and filled in by voice or by hand.
function InForm({ t, e, lang, onSent }) {
  const [flats, setFlats] = useState(null), [photo, setPhoto] = useState(null), [step, setStep] = useState(1);
  const [v, setV] = useState({ flatId: '', name: '', phone: '', purpose: 'guest', reason: '' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [asking, setAsking] = useState(null), [heard, setHeard] = useState(''), [note, setNote] = useState('');
  const run = useRef(null), [left, setLeft] = useState(0);
  const put = (x) => setV((old) => ({ ...old, ...x }));
  const quiet = () => { run.current?.abort(); run.current = null; hush(); setAsking(null); setLeft(0); };
  const byHand = (x) => { if (run.current) quiet(); put(x); };

  useEffect(() => { api('/api/flats').then(setFlats, (x) => setError(e(x.message))); return () => { run.current?.abort(); hush(); }; }, []);
  useEffect(() => { if (step === 2 && flats) talk(); }, [step, !!flats]);

  // Asks each question aloud, listens, fills the box, then reads everything back.
  async function talk() {
    quiet(); setNote('');
    if (!canListen()) { setNote(t('noVoice')); say(t('sayType'), lang); return; }
    const ctl = (run.current = new AbortController()), off = () => ctl.signal.aborted;
    const got = {};
    const ask = async (field, question, read) => {
      for (let i = 0; i < 2; i++) {
        setAsking({ field, on: false });
        await say(i ? `${t('sayAgain')} ${question}` : question, lang);
        if (off()) return;
        setAsking({ field, on: true }); setHeard('');
        const guesses = await listen(lang, ctl.signal, { enough: field === 'room' || field === 'phone' ? read : null, onHeard: setHeard, quiet: field === 'phone' ? 3000 : 1500 });
        if (off()) return;
        for (const g of guesses) { const r = read(g); if (r) return r; }
      }
    };
    try {
      // With a single flat there is nothing to ask.
      const room = flats.length === 1 ? flats[0] : await ask('room', t('askRoom'), (g) => parse.room(g, flats));
      if (off()) return; if (room) { got.room = room.number; put({ flatId: String(room.id) }); }
      const name = await ask('name', t('askName'), parse.name);
      if (off()) return; if (name) { got.name = name; put({ name }); }
      const phone = await ask('phone', t('askPhone'), parse.phone);
      if (off()) return; if (phone) { got.phone = phone; put({ phone }); }
      const why = await ask('purpose', t('askWhy'), parse.purpose);
      if (off()) return; if (why) { got.why = why.reason || t(why.purpose); put(why); }
      setAsking(null);
      const all = got.room && got.name && got.phone && got.why;
      await say(all ? `${t('room')} ${[...got.room].join(' ')}. ${t('name')}, ${got.name}. ${t('phone')}, ${[...got.phone].join(' ')}. ${t('purpose')}, ${got.why}. ${t('sayConfirm')}` : t('sayMissing'), lang);
      // Saved by itself after a few seconds, unless the visitor touches the screen.
      for (let n = 5; all && n > 0; n--) {
        if (off()) return;
        setLeft(n); await new Promise((r) => setTimeout(r, 1000));
      }
      if (off()) return;
      run.current = null; setLeft(0);
      if (all) form.current?.requestSubmit();
    } catch { if (!off()) { quiet(); setNote(t('micBlocked')); } }
  }

  const form = useRef(null);
  const submit = async (ev) => {
    ev.preventDefault(); quiet(); setError(''); setBusy(true);
    try { onSent(await api('/api/visits', 'POST', { flatId: v.flatId, name: v.name, phone: v.phone, purpose: v.purpose === 'other' ? v.reason : v.purpose, photo })); } catch (x) { setError(e(x.message)); setBusy(false); }
  };
  if (step === 1) return <section className="step">
    <h1>{t('photoFirst')}</h1>
    <Camera t={t} lang={lang} onPhoto={(p) => { setPhoto(p); setStep(2); }} onSkip={() => setStep(2)} />
    <p className="error" role="alert">{error}</p>
  </section>;
  const lit = (f) => (asking?.field === f ? 'asking' : undefined);
  return <form ref={form} onSubmit={submit} onPointerDown={() => { if (left) quiet(); }} autoComplete="off">
    <h1>{t('details')}</h1>
    {photo && <div className="thumb"><img src={photo} alt="" /><button type="button" onClick={() => { quiet(); setPhoto(null); setStep(1); }}>{t('retake')}</button></div>}
    {asking ? <div className="mic" role="status"><div><b>{t(asking.on ? 'listening' : 'speaking')}</b>{heard && <small>{t('heard')}: {heard}</small>}</div><button type="button" onClick={quiet}>{t('typeInstead')}</button></div>
      : <><p className="note" role="status">{note}</p>{canListen() && <button type="button" onClick={talk}>{t('voiceStart')}</button>}</>}
    <label className={lit('room')}>{t('room')}<select name="flatId" required value={v.flatId} onChange={(ev) => byHand({ flatId: ev.target.value })}><option value="" disabled>{t('pick')}</option>{(flats ?? []).map((f) => <option key={f.id} value={f.id}>{f.number}</option>)}</select></label>
    <label className={lit('name')}>{t('name')}<input name="name" required maxLength={80} value={v.name} onChange={(ev) => byHand({ name: ev.target.value })} /></label>
    <label className={lit('phone')}>{t('phone')}<input name="phone" type="tel" inputMode="numeric" required value={v.phone} onChange={(ev) => byHand({ phone: ev.target.value })} /></label>
    <fieldset className={lit('purpose')}><legend>{t('purpose')}</legend>{['guest', 'delivery', 'service', 'other'].map((p) => <label key={p} className="chip"><input type="radio" name="kind" value={p} checked={v.purpose === p} onChange={() => byHand({ purpose: p })} /><span>{t(p)}</span></label>)}</fieldset>
    {v.purpose === 'other' && <label>{t('reason')}<input name="reason" required maxLength={60} value={v.reason} onChange={(ev) => byHand({ reason: ev.target.value })} /></label>}
    {left > 0 && <p className="hint" role="status">{t('saving')}</p>}
    <p className="error" role="alert">{error}</p>
    <button className="primary" disabled={busy}>{t('send')}{left > 0 && ` (${left})`}</button>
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

// Takes the photo by itself once a whole face is in view and still. The button stays as a fallback.
function Camera({ t, lang, onPhoto, onSkip }) {
  const video = useRef(null), [state, setState] = useState('starting'), [turn, setTurn] = useState(0), [hint, setHint] = useState('look'); // starting | on | denied | none
  const sent = useRef(false);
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
  const snap = () => { const v = video.current; if (sent.current || !v?.videoWidth) return; sent.current = true; hush(); onPhoto(toJpeg(v, v.videoWidth, v.videoHeight)); };
  useEffect(() => {
    if (state !== 'on') return;
    say(t('sayLook'), lang);
    return watchFace(video.current, setHint, snap);
  }, [state]);
  const fromFile = async (ev) => {
    const file = ev.target.files?.[0]; if (!file) return;
    try { const img = await createImageBitmap(file); onPhoto(toJpeg(img, img.width, img.height)); } catch { setState('none'); }
  };
  if (state === 'denied' || state === 'none') return <div className="camera">
    <p className="note">{t(state === 'denied' ? 'camDenied' : 'noCam')}</p>
    <button type="button" onClick={() => setTurn(turn + 1)}>{t('camRetry')}</button>
    <label className="button">{t('photoFile')}<input type="file" accept="image/*" capture="user" onChange={fromFile} /></label>
    <button type="button" className="link" onClick={onSkip}>{t('noPhoto')}</button>
  </div>;
  return <div className="camera">
    <div className={`view ${state === 'on' ? hint : ''}`}><video ref={video} autoPlay playsInline muted onLoadedData={() => setState('on')} /></div>
    <p className="hint" role="status">{t(state === 'on' ? `h_${hint}` : 'camWait')}</p>
    <button type="button" className="shoot" disabled={state !== 'on'} onClick={snap}>{t('photo')}</button></div>;
}
