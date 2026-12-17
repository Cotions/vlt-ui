// One pointer feed for every effect frame on the page. Effect frames never
// take events (pointer-events: none, so banners and backgrounds don't swallow
// the app's clicks), so the host watches the cursor for them: a single passive
// pointermove listener, at most one pass per animation frame, one rect read
// per registered frame in that pass, and a pfx-pointer message only to a frame
// the cursor is in or has just left.
import { pointerMessage } from "./effectFrame.js";

const frames = new Set();
let point = null;
let raf = 0;

function flush() {
  raf = 0;
  if (typeof document !== "undefined" && document.hidden) return;
  const view = { w: window.innerWidth, h: window.innerHeight };
  for (const f of frames) {
    const el = f.frame();
    if (!el || !f.ready()) continue;
    const msg = pointerMessage(f.last, point ? el.getBoundingClientRect() : null, point, view, f.token);
    if (!msg) continue;
    f.last = { x: msg.x, y: msg.y, inside: msg.inside };
    f.post(msg);
  }
}

function schedule() {
  if (!raf) raf = window.requestAnimationFrame(flush);
}

function onMove(e) {
  point = { x: e.clientX, y: e.clientY };
  schedule();
}

// The cursor left the window (or the window lost focus): every frame that has
// it gets one inside:false, right away.
function onGone() {
  point = null;
  if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
  flush();
}

function onOut(e) {
  if (!e.relatedTarget) onGone();
}

function listen(on) {
  const method = on ? "addEventListener" : "removeEventListener";
  window[method]("pointermove", onMove, { passive: true });
  document[method]("pointerout", onOut, { passive: true });
  window[method]("blur", onGone);
}

// entry: { token, frame: () => HTMLIFrameElement | null, ready: () => boolean,
// post: msg => void }. The hub keeps entry.last (what the frame was told);
// set it to null and call refreshFramePointer() when the frame reloads.
// Returns the unregister function.
export function registerFramePointer(entry) {
  if (typeof window === "undefined") return () => {};
  entry.last = null;
  frames.add(entry);
  if (frames.size === 1) listen(true);
  return () => {
    if (!frames.delete(entry)) return;
    if (frames.size) return;
    listen(false);
    if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
    point = null;
  };
}

// Re-send the cursor position on the next frame (a frame just became ready).
export function refreshFramePointer() {
  if (point && frames.size) schedule();
}
