// Roblox-style camera zoom: scroll wheel + two-finger pinch.
// Pure math exported for tests; attachZoom wires DOM events.
export var ZOOM_MIN = 2.2, ZOOM_MAX = 9, ZOOM_DEFAULT = 4.2;
export function clampZoom(d) {
  if (!isFinite(d)) return ZOOM_DEFAULT;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, d));
}
export function wheelZoom(dist, deltaY) {
  if (!isFinite(deltaY)) return clampZoom(dist);
  return clampZoom(clampZoom(dist) * Math.exp(deltaY * 0.0012));
}
export function pinchZoom(dist, prevGap, gap) {
  if (!(prevGap > 0) || !(gap > 0)) return clampZoom(dist);
  return clampZoom(clampZoom(dist) * (prevGap / gap));
}
// Smooth approach so zoom glides instead of snapping (frame-rate independent).
export function dampZoom(current, target, dt) {
  var c = clampZoom(current), t = clampZoom(target);
  var k = 1 - Math.exp(-8 * Math.max(0, Math.min(0.1, dt || 0.016)));
  return c + (t - c) * k;
}
export function attachZoom(el, cam) {
  if (!el || !cam || !el.addEventListener) return function () {};
  cam.distTarget = clampZoom(cam.dist);
  function onWheel(e) {
    cam.distTarget = wheelZoom(cam.distTarget, e.deltaY);
    if (e.cancelable) e.preventDefault();
  }
  var pointers = new Map(), lastGap = 0;
  function gap() {
    var p = Array.from(pointers.values());
    return p.length === 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
  }
  function down(e) { if (e.pointerType === 'touch') { pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); lastGap = gap(); } }
  function move(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    var g = gap();
    if (g > 0 && lastGap > 0) cam.distTarget = pinchZoom(cam.distTarget, lastGap, g);
    if (g > 0) lastGap = g;
  }
  function up(e) { pointers.delete(e.pointerId); lastGap = gap(); }
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  return function detach() {
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
  };
}
