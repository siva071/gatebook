// Speaking and listening through the browser. Listening uses the browser maker's speech service.
const Rec = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const canListen = () => !!Rec();

export function say(text, lang) {
  const synth = globalThis.speechSynthesis;
  if (!synth) return Promise.resolve();
  return new Promise((done) => {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text), tag = lang === 'te' ? 'te-IN' : 'en-IN';
    const all = synth.getVoices(), norm = (v) => v.lang.replace('_', '-');
    const voice = all.find((v) => norm(v) === tag) || all.find((v) => norm(v).startsWith(lang));
    if (voice) u.voice = voice;
    u.lang = tag; u.rate = 0.95;
    // Some browsers never report the end, so do not wait for ever.
    const t = setTimeout(done, 2500 + text.length * 110);
    u.onend = u.onerror = () => { clearTimeout(t); done(); };
    synth.speak(u);
  });
}
export const hush = () => globalThis.speechSynthesis?.cancel();

// Resolves to the list of guesses; [] if nothing was heard; rejects if the microphone cannot be used.
export function listen(lang, signal) {
  return new Promise((done, fail) => {
    const r = new (Rec())();
    r.lang = lang === 'te' ? 'te-IN' : 'en-IN'; r.maxAlternatives = 5; r.interimResults = false;
    let heard = [];
    const t = setTimeout(() => r.stop(), 12000);
    const end = () => { clearTimeout(t); done(heard); };
    r.onresult = (ev) => { heard = [...ev.results[0]].map((x) => x.transcript); };
    r.onerror = (ev) => { if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported'].includes(ev.error)) { clearTimeout(t); fail(new Error(ev.error)); } };
    r.onend = end;
    signal.addEventListener('abort', () => r.abort());
    r.start();
  });
}
