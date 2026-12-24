'use client';
import { useEffect, useRef, useState } from 'react';
import { api, Login, noteOf, notify, statusOf, time, useLang, useSession } from '@/lib/ui';

export default function Admin() {
  const lang = useLang(), s = useSession('admin');
  const { t, e, why, Toggle } = lang;
  const [tab, setTab] = useState('register'), [flats, setFlats] = useState([]), [visits, setVisits] = useState([]);
  const [f, setF] = useState({ from: '', to: '', flat: '', inside: '' }), [error, setError] = useState(''), [pin, setPin] = useState(null), [ask, setAsk] = useState(null);
  const [entry, setEntry] = useState('auto'), [latest, setLatest] = useState(null), newest = useRef(null), [perm, setPerm] = useState('granted');
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const bad = (x) => x.message === 'login' ? s.expired() : setError(e(x.message));
  const loadFlats = () => api('/api/flats').then(setFlats, bad);

  useEffect(() => { if (s.me) { loadFlats(); api('/api/settings').then((r) => setEntry(r.entry), bad); } }, [s.me]);
  useEffect(() => { setPerm('Notification' in window ? Notification.permission : 'unsupported'); }, []);
  // The newest visit, whatever the filters show.
  useEffect(() => {
    if (!s.me) return;
    const go = () => api('/api/visits?as=admin').then(([v]) => {
      if (v && newest.current !== null && v.id > newest.current) notify(v.name, noteOf(v, v.flat, lang.lang, why));
      newest.current = v?.id ?? 0; setLatest(v ?? null);
    }, () => {});
    go(); const id = setInterval(go, 5000);
    return () => clearInterval(id);
  }, [s.me, lang.lang]);
  const saveEntry = async (ev) => { const next = ev.target.checked ? 'ask' : 'auto'; try { setEntry((await api('/api/settings', 'PATCH', { entry: next })).entry); } catch (x) { bad(x); } };
  useEffect(() => {
    if (!s.me) return;
    let live = true;
    const go = () => api(`/api/visits?as=admin&${query}`).then((r) => { if (live) { setVisits(r); setError((x) => x === e('net') ? '' : x); } }, (x) => live && bad(x));
    go(); const id = setInterval(go, 5000);
    return () => { live = false; clearInterval(id); };
  }, [s.me, query]);

  if (s.me === undefined) return null;
  if (!s.me) return <Login role="admin" onDone={s.refresh} lang={lang} />;
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.type === 'checkbox' ? (ev.target.checked ? '1' : '') : ev.target.value });
  const act = async (fn) => { setError(''); try { const r = await fn(); if (r.pin) setPin(r); await loadFlats(); return true; } catch (x) { bad(x); } };
  const add = async (ev) => { ev.preventDefault(); const form = ev.currentTarget; if (await act(() => api('/api/flats', 'POST', Object.fromEntries(new FormData(form))))) form.reset(); };
  const openGate = async () => { if (!flats.length) { setTab('flats'); return setError(t('noFlats')); } try { await api('/api/login', 'POST', { role: 'gate' }); location.href = '/?new=1'; } catch (x) { bad(x); } };
  const showVisits = (number) => { setF({ from: '', to: '', flat: number, inside: '' }); setTab('register'); };
  const remove = (id) => { if (ask !== id) return setAsk(id); setAsk(null); act(() => api(`/api/flats?id=${id}`, 'DELETE')); };

  return <main className="wide">
    <div className="bar"><b className="brand">GateBook</b><span>{Toggle} <button className="link" onClick={s.logout}>{t('logout')}</button></span></div>
    <nav>{['register', 'flats'].map((k) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{t(k)}</button>)}<button className="primary" onClick={openGate}>{t('addVisitor')}</button></nav>
    <p className="error" role="alert">{error}</p>
    {tab === 'register' ? <>
      {latest && <section className="latest" role="status">{latest.has_photo && <img src={`/api/visits/${latest.id}/photo`} alt="" />}<div><small>{t('latest')}</small><p>{noteOf(latest, latest.flat, lang.lang, why)}</p></div></section>}
      {perm === 'default' && <button className="alerts" onClick={async () => setPerm(await Notification.requestPermission())}>{t('alerts')}</button>}
      <div className="filters">
        <label>{t('from')}<input type="date" value={f.from} onChange={set('from')} /></label><label>{t('to')}<input type="date" value={f.to} onChange={set('to')} /></label>
        <label>{t('flat')}<select value={f.flat} onChange={set('flat')}><option value="">{t('all')}</option>{flats.map((x) => <option key={x.id}>{x.number}</option>)}</select></label>
        <a className="button" href={`/api/visits/export?${query}`}>{t('csv')}</a>
        <label className="check"><input type="checkbox" checked={!!f.inside} onChange={set('inside')} />{t('insideOnly')}</label>
      </div>
      <div className="scroll"><table><thead><tr><th>{t('flat')}</th><th>{t('visitor')}</th><th>{t('purpose')}</th><th>{t('phone')}</th><th>{t('in')}</th><th>{t('out')}</th><th>{t('status')}</th></tr></thead>
        <tbody>{visits.map((v) => <tr key={v.id}><td><b>{v.flat}</b></td><td><div className="who">{v.has_photo ? <img src={`/api/visits/${v.id}/photo`} alt="" loading="lazy" /> : <i />}<div>{v.name}</div></div></td><td>{why(v.purpose)}</td><td>{v.phone}</td><td>{time(v.in_at)}</td><td>{time(v.out_at)}</td><td><span className={`tag ${statusOf(v)}`}>{t(statusOf(v))}</span></td></tr>)}</tbody></table>
        {!visits.length && <p className="note">{t(flats.length ? 'none' : 'noFlats')}</p>}</div>
    </> : <>
      {pin && <section className="pin" role="status"><p>{t('flat')} {pin.number}</p><strong>{pin.pin}</strong><p>{t('pinOnce')}</p><button onClick={() => setPin(null)}>{t('done')}</button></section>}
      <p>{t('gatePin')}: <b>{s.me.gatePin}</b></p>
      <label className="check setting"><input type="checkbox" checked={entry === 'ask'} onChange={saveEntry} />{t('entryAsk')}</label>
      <form className="filters" onSubmit={add}><label>{t('flat')}<input name="number" required maxLength={12} /></label><label>{t('resident')}<input name="resident" required maxLength={80} /></label><button className="primary">{t('addFlat')}</button></form>
      {flats.length ? <ul className="log">{flats.map((x) => <li key={x.id}><div><b>{x.number}</b><small>{x.resident}</small></div><span className="acts"><button onClick={() => showVisits(x.number)}>{t('visitors')}</button><button onClick={() => act(() => api('/api/flats', 'PATCH', { id: x.id }))}>{t('reset')}</button><button className="danger" onClick={() => remove(x.id)}>{t(ask === x.id ? 'sure' : 'remove')}</button></span></li>)}</ul> : <p className="note">{t('noFlats')}</p>}
    </>}
  </main>;
}
