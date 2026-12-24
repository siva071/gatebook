// The chosen camera is remembered on this device, by id and by name because some browsers change the ids.
const saved = () => { try { return JSON.parse(localStorage.getItem('gatebook_camera')); } catch { return null; } };
const size = { width: { ideal: 640 }, height: { ideal: 480 } };
export const cameras = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');

export async function openCamera() {
  const want = saved();
  if (want) {
    const all = await cameras();
    const pick = all.find((d) => d.deviceId && d.deviceId === want.id) ?? all.find((d) => d.label && d.label === want.label);
    if (pick) try { return await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: pick.deviceId }, ...size } }); } catch (x) { if (x?.name === 'NotAllowedError') throw x; }
  }
  return navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', ...size } });
}

export async function nextCamera(stream) {
  const all = await cameras(), track = stream?.getVideoTracks()[0], last = saved();
  // If the current camera did not open, move on from the one that was tried.
  const at = all.findIndex((d) => (track ? d.deviceId === track.getSettings().deviceId : d.label === last?.label));
  const next = all[(at + 1) % all.length];
  if (next) try { localStorage.setItem('gatebook_camera', JSON.stringify({ id: next.deviceId, label: next.label })); } catch {}
}
