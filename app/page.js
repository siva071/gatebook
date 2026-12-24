'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Login, time, useLang, useSession } from '@/lib/ui';
import { watchFace } from '@/lib/face';
import { canListen, hush, listen, say } from '@/lib/voice';
import * as parse from '@/lib/parse';

export default function Gate() {
  const lang = useLang(), s = useSession('gate');
  const { t, e, Toggle } = lang;
  const [view, setView] = useState('home'); // home | in | out | waiting | approved | denied | expired | bye
  const [visit, setVisit] = useState(null), [slip, setSlip] = useState(null);
  const home = () => { setView('home'); setVisit(null); };
  // Opened from the admin page: go straight to a new visitor.
  useEffect(() => { if (new URLSearchParams(location.search).get('new')) { setView('in'); history.replaceState(null, '', '/'); } }, []);

  useEffect(() => {
    if (view !== 'waiting' || !visit) return;
    const id = setInterval(async () => {
      try { const { status, in_at } = await api(`/api/visits/${visit}`); if (in_at) setSlip((x) => ({ ...x, in_at })); if (status !== 'pending') setView(status === 'cancelled' ? 'home' : status); }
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

  if (view === 'approved') return <main className="full go" role="status"><h1>{t('approvedT')}</h1><p className="slip"><b>{slip?.line}</b>{t('in')}: {time(slip?.in_at)}</p><p>{t('approvedS')}</p><button onClick={home}>{t('done')}</button></main>;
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
    {view === 'in' ? <InForm t={t} e={e} lang={lang.lang} onSent={(r) => { setVisit(r.id); setSlip(r); setView(r.status === 'approved' ? 'approved' : 'waiting'); }} /> : <OutForm t={t} e={e} onDone={() => setView('bye')} />}
  </main>;
}

// Step 1: camera and photo. Step 2: the visitor's details, asked aloud and filled in by voice or by hand.
function InForm({ t, e, lang, onSent }) {
  const [flats, setFlats] = useState(null), [photo, setPhoto] = useState(null), [step, setStep] = useState(1);
  const [v, setV] = useState({ flatId: '', name: '', phone: '', purpose: '', reason: '' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [asking, setAsking] = useState(null), [heard, setHeard] = useState(''), [note, setNote] = useState('');
  const run = useRef(null), [left, setLeft] = useState(0);
  const now = useRef(v); now.current = v;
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
    // Every answer is required: the same question comes again until it is understood.
    const ask = async (field, question, read) => {
      for (let i = 0; i < 5; i++) {
        setAsking({ field, on: false });
        await say(i ? `${t('sayAgain')} ${question}` : question, lang);
        if (off()) return;
        setAsking({ field, on: true }); setHeard('');
        const guesses = await listen(lang, ctl.signal, { enough: field === 'room' || field === 'phone' ? read : null, onHeard: setHeard, quiet: field === 'phone' ? 3000 : 1500 });
        if (off()) return;
        for (const g of guesses) { const r = read(g); if (r) return r; }
      }
      // Still nothing: stop here and let the visitor type this one.
      quiet(); setNote(t('typeThis'));
      form.current?.querySelector(`[data-f=${field}] :is(input, select)`)?.focus();
      say(t('typeThis'), lang);
    };
    try {
      const old = now.current;
      // With a single flat there is nothing to ask. Answers already given are kept.
      const room = flats.find((f) => String(f.id) === old.flatId) ?? (flats.length === 1 ? flats[0] : await ask('room', t('askRoom'), (g) => parse.room(g, flats)));
      if (!room || off()) return; put({ flatId: String(room.id) });
      const name = old.name.trim() || await ask('name', t('askName'), parse.name);
      if (!name || off()) return; put({ name });
      const phone = parse.phone(old.phone) || await ask('phone', t('askPhone'), parse.phone);
      if (!phone || off()) return; put({ phone });
      const why = old.purpose && (old.purpose !== 'other' || old.reason.trim()) ? { purpose: old.purpose, reason: old.reason } : await ask('purpose', t('askWhy'), parse.purpose);
      if (!why || off()) return; put(why);
      setAsking(null);
      await say(`${t('room')} ${[...room.number].join(' ')}. ${t('name')}, ${name}. ${t('phone')}, ${[...phone].join(' ')}. ${t('purpose')}, ${why.reason || t(why.purpose)}. ${t('sayConfirm')}`, lang);
      // Saved by itself after a few seconds, unless the visitor touches the screen.
      for (let n = 5; n > 0; n--) {
        if (off()) return;
        setLeft(n); await new Promise((r) => setTimeout(r, 1000));
      }
      if (off()) return;
      run.current = null; setLeft(0);
      form.current?.requestSubmit();
    } catch { if (!off()) { quiet(); setNote(t('micBlocked')); } }
  }

  const form = useRef(null);
  const submit = async (ev) => {
    ev.preventDefault(); quiet(); setError(''); setBusy(true);
    try { const r = await api('/api/visits', 'POST', { flatId: v.flatId, name: v.name, phone: v.phone, purpose: v.purpose === 'other' ? v.reason : v.purpose, photo }); onSent({ ...r, line: `${v.name.trim()}, ${t('flat')} ${flats.find((f) => String(f.id) === v.flatId)?.number}` }); } catch (x) { setError(e(x.message)); setBusy(false); }
  };
  if (step === 1) return <section className="step">
    <h1>{t('photoFirst')}</h1>
    <Camera t={t} lang={lang} onPhoto={(p) => { setPhoto(p); setStep(2); }} onSkip={() => setStep(2)} />
    <p className="error" role="alert">{error}</p>
  </section>;
  const lit = (f) => (asking?.field === f ? 'asking' : undefined);
  return <form ref={form} onSubmit={submit} onPointerDown={() => { if (left) quiet(); }} autoComplete="off">
    <h1>{t('details')}</h1>
    <p className="note"><em>*</em> {t('allRequired')}</p>
    {photo && <div className="thumb"><img src={photo} alt="" /><button type="button" onClick={() => { quiet(); setPhoto(null); setStep(1); }}>{t('retake')}</button></div>}
    {asking ? <div className="mic" role="status"><div><b>{t(asking.on ? 'listening' : 'speaking')}</b>{heard && <small>{t('heard')}: {heard}</small>}</div><button type="button" onClick={quiet}>{t('typeInstead')}</button></div>
      : <><p className="note" role="status">{note}</p>{canListen() && <button type="button" onClick={talk}>{t('voiceStart')}</button>}</>}
    <label data-f="room" className={lit('room')}><span>{t('room')} <em>*</em></span><select name="flatId" required value={v.flatId} onChange={(ev) => byHand({ flatId: ev.target.value })}><option value="" disabled>{t('pick')}</option>{(flats ?? []).map((f) => <option key={f.id} value={f.id}>{f.number}</option>)}</select></label>
    <label data-f="name" className={lit('name')}><span>{t('name')} <em>*</em></span><input name="name" required maxLength={80} value={v.name} onChange={(ev) => byHand({ name: ev.target.value })} /></label>
    <label data-f="phone" className={lit('phone')}><span>{t('phone')} <em>*</em></span><input name="phone" type="tel" inputMode="numeric" required value={v.phone} onChange={(ev) => byHand({ phone: ev.target.value })} /></label>
    <fieldset data-f="purpose" className={lit('purpose')}><legend>{t('purpose')} <em>*</em></legend>{['guest', 'delivery', 'service', 'other'].map((p) => <label key={p} className="chip"><input type="radio" name="kind" required value={p} checked={v.purpose === p} onChange={() => byHand({ purpose: p })} /><span>{t(p)}</span></label>)}</fieldset>
    {v.purpose === 'other' && <label><span>{t('reason')} <em>*</em></span><input name="reason" required maxLength={60} value={v.reason} onChange={(ev) => byHand({ reason: ev.target.value })} /></label>}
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
