// Headless tests for the V33 graphics wave (game/graphics.js).
// Pure logic: quality presets + Auto detection, golden-hour factor,
// procedural detail painters, detail-kind classification, caustics.
// Run: node --test tests/graphics.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUALITY_LEVELS, QUALITY_PRESETS, DETAIL_KINDS,
  normalizeQuality, detectAutoQuality, presetFor,
  goldenHourFactor, dayCycleState,
  paintDetailTexture, detailKindFor, paintCaustics,
  setQuality, getQuality
} from '../game/graphics.js';

function stubCtx() {
  const calls = [];
  return {
    calls, fillStyle: '',
    fillRect(x, y, w, h) { calls.push([x, y, w, h, this.fillStyle]); }
  };
}

test('quality: six presets Low..Auto, old saves still valid', () => {
  assert.deepEqual(QUALITY_LEVELS, ['low', 'medium', 'high', 'ultra', 'cinematic', 'auto']);
  for (const l of ['low', 'medium', 'high']) assert.equal(normalizeQuality(l), l);
  assert.equal(normalizeQuality('Med'), 'medium');
  assert.equal(normalizeQuality('CINE'), 'cinematic');
  assert.equal(normalizeQuality('ultra'), 'ultra');
  assert.equal(normalizeQuality('auto'), 'auto');
  assert.equal(normalizeQuality('potato'), null);
  assert.equal(normalizeQuality(undefined), null);
  assert.equal(normalizeQuality(42), null);
});

test('quality: presets scale monotonically, low is the floor', () => {
  const order = ['low', 'medium', 'high', 'ultra', 'cinematic'];
  for (let i = 1; i < order.length; i++) {
    const a = QUALITY_PRESETS[order[i - 1]], b = QUALITY_PRESETS[order[i]];
    assert.ok(b.pixelCap >= a.pixelCap, order[i] + ' pixelCap');
    assert.ok(b.shadowMap >= a.shadowMap, order[i] + ' shadowMap');
    assert.ok(b.anisotropy >= a.anisotropy, order[i] + ' anisotropy');
    assert.ok(b.golden >= a.golden, order[i] + ' golden');
  }
  assert.equal(QUALITY_PRESETS.low.shadowMap, 0);
  assert.equal(QUALITY_PRESETS.low.env, 'none');
  assert.equal(QUALITY_PRESETS.low.detail, false);
  assert.equal(QUALITY_PRESETS.low.caustics, false);
  assert.equal(QUALITY_PRESETS.medium.env, 'tower');
  for (const l of ['high', 'ultra', 'cinematic']) assert.equal(QUALITY_PRESETS[l].env, 'all');
  assert.equal(QUALITY_PRESETS.cinematic.pixelCap, 2);
});

test('auto: hardware heuristic tiers', () => {
  assert.equal(detectAutoQuality({ cores: 16, memoryGB: 16, mobile: false, dpr: 1 }), 'ultra');
  assert.equal(detectAutoQuality({ cores: 8, memoryGB: 8, mobile: false, dpr: 2 }), 'ultra');
  assert.equal(detectAutoQuality({ cores: 6, memoryGB: 4, mobile: false, dpr: 1 }), 'high');
  assert.equal(detectAutoQuality({ cores: 8, memoryGB: 8, mobile: true, dpr: 3 }), 'medium');
  assert.equal(detectAutoQuality({ cores: 4, memoryGB: 4, mobile: true, dpr: 2 }), 'medium');
  assert.equal(detectAutoQuality({ cores: 2, memoryGB: 2, mobile: true, dpr: 3 }), 'low');
  assert.equal(detectAutoQuality({}), 'medium');
  assert.equal(detectAutoQuality(null), 'medium');
  // cinematic is a deliberate choice, never auto
  for (const env of [{ cores: 64, memoryGB: 64 }, { cores: 1, memoryGB: 1, mobile: true }]) {
    assert.notEqual(detectAutoQuality(env), 'cinematic');
  }
});

test('presetFor: resolves auto, passes concrete tiers through', () => {
  const auto = presetFor('auto', { cores: 16, memoryGB: 16, mobile: false, dpr: 1 });
  assert.equal(auto.selected, 'auto');
  assert.equal(auto.effective, 'ultra');
  assert.equal(auto.preset, QUALITY_PRESETS.ultra);
  const cine = presetFor('cinematic');
  assert.equal(cine.effective, 'cinematic');
  assert.equal(presetFor('garbage').effective, 'medium');
});

test('setQuality: accepts all six, rejects garbage (no scene needed)', () => {
  for (const l of QUALITY_LEVELS) {
    assert.equal(setQuality(l), true, l);
    assert.equal(getQuality(), l);
  }
  assert.equal(setQuality('potato'), false);
  assert.equal(getQuality(), 'auto', 'rejected level leaves quality untouched');
});

test('golden hour: peaks at sunrise/sunset, zero midday/night', () => {
  assert.equal(goldenHourFactor(0.25), 1);
  assert.equal(goldenHourFactor(0.78), 1);
  assert.equal(goldenHourFactor(0.5), 0);
  assert.equal(goldenHourFactor(0.0), 0);
  assert.ok(goldenHourFactor(0.29) > 0.4 && goldenHourFactor(0.29) < 0.7);
  assert.ok(goldenHourFactor(0.74) > 0.4);
  assert.equal(goldenHourFactor(1.25), 1, 'wraps');
  assert.equal(dayCycleState(0.25).golden, 1);
  assert.equal(dayCycleState(0.5).golden, 0);
  // sunset sun is warmer (less blue) than midday sun
  const sunset = dayCycleState(0.78), midday = dayCycleState(0.5);
  assert.ok((sunset.sunColor & 255) < (midday.sunColor & 255));
});

test('detail painters: every kind paints a full tile, deterministically', () => {
  assert.deepEqual(DETAIL_KINDS, ['asphalt', 'grass', 'glass', 'brick', 'storefront']);
  for (const kind of DETAIL_KINDS) {
    const a = stubCtx(), b = stubCtx();
    assert.equal(paintDetailTexture(a, kind, 256), kind);
    paintDetailTexture(b, kind, 256);
    assert.ok(a.calls.length > 30, kind + ' paints detail, got ' + a.calls.length);
    assert.deepEqual(a.calls[0].slice(0, 4), [0, 0, 256, 256], kind + ' covers tile');
    assert.deepEqual(a.calls, b.calls, kind + ' deterministic (seeded)');
    for (const c of a.calls) assert.ok(c.every(v => typeof v !== 'number' || Number.isFinite(v)));
  }
});

test('detailKindFor: buildings, storefronts, ground, glass', () => {
  assert.equal(detailKindFor('building-boutique', 'BoxGeometry', 14, 12, 0), 'brick');
  assert.equal(detailKindFor('building-bakery', 'BoxGeometry', 16, 14, 0), 'brick');
  assert.equal(detailKindFor('building-jerica-tower', 'BoxGeometry', 26, 58, 0), 'glass');
  assert.equal(detailKindFor('building-crystal', 'BoxGeometry', 14, 18, 0), 'glass');
  assert.equal(detailKindFor('building-arcade', 'BoxGeometry', 12, 20, 0), 'storefront');
  assert.equal(detailKindFor('storefront-bakery', 'PlaneGeometry', 13, 3, 0), 'storefront');
  assert.equal(detailKindFor('', 'PlaneGeometry', 480, 480, 0), 'grass');
  assert.equal(detailKindFor('', 'PlaneGeometry', 96, 96, 0), 'brick');
  assert.equal(detailKindFor('', 'PlaneGeometry', 12, 220, 0), 'asphalt');
  assert.equal(detailKindFor('', 'PlaneGeometry', 220, 12, 0), 'asphalt');
  assert.equal(detailKindFor('', 'PlaneGeometry', 16, 220, 0), 'brick');
  assert.equal(detailKindFor('', 'BoxGeometry', 1, 1, 0xaee2ff), 'glass');
  assert.equal(detailKindFor('', 'BoxGeometry', 1, 1, 0x2a2a38), 'glass');
  assert.equal(detailKindFor('jerica', 'BoxGeometry', 1, 1, 0xff5da2), null);
  assert.equal(detailKindFor(null, null, undefined, undefined, 0), null);
});

test('caustics painter: light web, deterministic', () => {
  const a = stubCtx(), b = stubCtx();
  assert.equal(paintCaustics(a, 256), 'caustics');
  paintCaustics(b, 256);
  assert.ok(a.calls.length > 100);
  assert.deepEqual(a.calls, b.calls);
});
