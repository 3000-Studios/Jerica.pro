/* V34 EYES-ON-PHONE 2026-12-19: guards for screenshot-found defects. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('downtown has trees and districts lost the sphere lollipops', () => {
  assert.ok(src('game/jerica-game.js').includes('createTreeKit'));
  const d = src('game/districts.js');
  assert.ok(d.includes('createTreeKit'));
  assert.ok(!d.includes("propMesh(C.sphereGeo(1.9, 10), leaf"));
  assert.ok(!src('game/district5.js').includes('SphereGeometry(1.7, 12, 10)'));
});
test('the cafe route is a light strip, not a magenta carpet', () => {
  const j = src('game/jerica-game.js');
  assert.ok(!j.includes('new THREE.BoxGeometry(1.3, 0.05, 2.1)'));
  assert.ok(j.includes('cafe-path-halo'));
  assert.ok(!j.includes("opacity: 0.95, side: THREE.DoubleSide, fog: false })"));
});
test('roofs carry membrane/HVAC and houses carry shingles', () => {
  assert.ok(src('game/jerica-game.js').includes('roofMatFor'));
  assert.ok(src('game/districts.js').includes('membraneMat'));
  assert.ok(src('game/district5.js').includes('shingleMaterial'));
});
test('GFX presets collapse to one button; game.css braces balance', () => {
  assert.ok(src('game/graphics.js').includes('gfxToggle'));
  const css = src('game/game.css').replace(/\/\*.*?\*\//gs, '');
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
});
test('build label and cache busters agree on V34', () => {
  assert.ok(src('game/index.html').includes('BUILD V34'));
  assert.ok(src('game/game-page.js').includes('jerica-game.js?v=34'));
});
