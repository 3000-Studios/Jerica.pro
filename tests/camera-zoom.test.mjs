import test from 'node:test';
import assert from 'node:assert/strict';
import { clampZoom, wheelZoom, pinchZoom, dampZoom, ZOOM_MIN, ZOOM_MAX } from '../game/camera-zoom.js';
test('clampZoom bounds + garbage', () => {
  assert.equal(clampZoom(0), ZOOM_MIN); assert.equal(clampZoom(99), ZOOM_MAX);
  assert.equal(clampZoom(NaN), 4.2); assert.equal(clampZoom(5), 5);
});
test('wheel: scroll down zooms out, up zooms in', () => {
  assert.ok(wheelZoom(4.2, 100) > 4.2); assert.ok(wheelZoom(4.2, -100) < 4.2);
  assert.equal(wheelZoom(ZOOM_MAX, 10000), ZOOM_MAX);
});
test('pinch: fingers apart zooms in, together zooms out', () => {
  assert.ok(pinchZoom(4.2, 100, 200) < 4.2); assert.ok(pinchZoom(4.2, 200, 100) > 4.2);
  assert.equal(pinchZoom(4.2, 0, 100), 4.2);
});
test('dampZoom glides toward target without overshoot', () => {
  var v = dampZoom(4.2, 9, 0.016); assert.ok(v > 4.2 && v < 9);
  assert.ok(Math.abs(dampZoom(9, 9, 0.016) - 9) < 1e-9);
});
