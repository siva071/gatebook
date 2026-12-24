// The chosen camera is remembered on this device, by id and by name because some browsers change the ids.
const saved = () => { try { return JSON.parse(localStorage.getItem('gatebook_camera')); } catch { return null; } };
const size = { width: { ideal: 640 }, height: { ideal: 480 } };
export const cameras = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');

const VIRTUAL = /virtual|obs|manycam|snap camera|droidcam|iriun|xsplit/i;

// Fails after 10 seconds instead of waiting for ever: a stuck camera never answers.
function ask(video) {
  return new Promise((done, fail) => {
    let late = false;
    const t = setTimeout(() => { late = true; fail(new DOMException('No answer from the camera', 'TimeoutError')); }, 10000);
    navigator.mediaDevices.getUserMedia({ video: { ...video, ...size } }).then(
      (s) => { clearTimeout(t); if (late) s.getTracks().forEach((x) => x.stop()); else done(s); },
      (e) => { clearTimeout(t); fail(e); });
  });
}

export async function openCamera() {
  const all = await cameras(), want = saved();
  // The chosen one; otherwise, on a computer with virtual cameras too, the real one.
  const pick = (want && (all.find((d) => d.deviceId && d.deviceId === want.id) ?? all.find((d) => d.label && d.label === want.label)))
    || (all.some((d) => VIRTUAL.test(d.label)) ? all.find((d) => d.deviceId && !VIRTUAL.test(d.label)) : null);
  if (pick) try { return await ask({ deviceId: { exact: pick.deviceId } }); } catch (x) { if (['NotAllowedError', 'TimeoutError'].includes(x?.name)) throw x; }
  return ask({ facingMode: 'user' });
}

export async function nextCamera(stream) {
  const all = await cameras(), track = stream?.getVideoTracks()[0], last = saved();
  // If the current camera did not open, move on from the one that was tried.
  const at = all.findIndex((d) => (track ? d.deviceId === track.getSettings().deviceId : d.label === last?.label));
  const next = all[(at + 1) % all.length];
  if (next) try { localStorage.setItem('gatebook_camera', JSON.stringify({ id: next.deviceId, label: next.label })); } catch {}
}
