// Headless tests for realistic humans (mega 2026-12-16, crew C):
// game/gait.js math + residents appearance + pivot contract.
// Run: node --test tests/humans.test.mjs
// buildPerson itself imports three via an absolute site path, so the
// rig contract is asserted against source text + PIVOT_NAMES here;
// geometry is verified headless against the real three module in
// the crew receipt (all 16 pivots present, Jerica ~11.8k tris).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  gaitPose, turnStepPose, speedTo01, phaseRate, blinkAmount,
  applyGait, PIVOT_NAMES
} from '../game/gait.js';
import { residentAppearance } from '../game/residents.js';

const TAU = Math.PI * 2;
function sweep(speed01, t = 0) {
  const poses = [];
  for (let i = 0; i < 128; i++) poses.push(gaitPose((i / 128) * TAU, speed01, t));
  return poses;
}
const maxOf = (ps, k) => Math.max(...ps.map(p => p[k]));
const minOf = (ps, k) => Math.min(...ps.map(p => p[k]));

test('foot roll: heel strike toes-up, toe-off push, flat mid-stance', () => {
  // phase -PI/2: left leg fully forward = heel strike -> toes up
  assert.ok(gaitPose(-Math.PI / 2, 0.35, 0).ankleL < -0.1, 'heel strike dorsiflexion');
  // phase +PI/2: left leg fully back = toe-off -> toe down push
  assert.ok(gaitPose(Math.PI / 2, 0.35, 0).ankleL > 0.1, 'toe-off plantarflexion');
  // feet are anti-phase: one pushes while the other strikes
  const p = gaitPose(Math.PI / 2, 0.35, 0);
  assert.ok(p.ankleL > 0 && p.ankleR < 0);
  // ankle actually rolls through a range, not a fixed tilt
  const ps = sweep(0.35);
  assert.ok(maxOf(ps, 'ankleL') - minOf(ps, 'ankleL') > 0.4);
});

test('arm/leg counter-phase and torso counter-rotation', () => {
  for (const ph of [0.4, 1.2, 2.6, 4.0, 5.5]) {
    const p = gaitPose(ph, 0.35, 0);
    assert.ok(Math.sign(p.shoulderL) === -Math.sign(p.thighL) || Math.abs(p.thighL) < 0.05,
      `left arm opposes left leg at ${ph}`);
    assert.ok(Math.sign(p.shoulderR) === -Math.sign(p.thighR) || Math.abs(p.thighR) < 0.05);
    assert.ok(Math.sign(p.spineYaw) === -Math.sign(p.hipsYaw) || p.spineYaw === 0,
      'spine counter-rotates vs hips');
    assert.ok(Math.abs(p.thighL + p.thighR) < 1e-9, 'legs anti-phase');
  }
});

test('knee lift in swing, near-straight at strike, never hyperextends', () => {
  const ps = sweep(0.35);
  assert.ok(maxOf(ps, 'kneeL') > 0.5, 'swing knee lift');
  assert.ok(minOf(ps, 'kneeL') >= 0, 'knee never bends backwards');
  assert.ok(minOf(ps, 'kneeL') < 0.12, 'near-straight at heel strike');
});

test('run vs walk: bigger amplitude, high knees, lean, arm pump, flight bob', () => {
  const walk = sweep(0.35), run = sweep(1);
  assert.ok(maxOf(run, 'thighL') > maxOf(walk, 'thighL') * 1.4, 'stride amplitude');
  assert.ok(maxOf(run, 'kneeL') > 1.3 && maxOf(run, 'kneeL') > maxOf(walk, 'kneeL') * 1.5, 'high knees');
  assert.ok(gaitPose(0, 1, 0).lean > gaitPose(0, 0.35, 0).lean * 3, 'forward lean');
  assert.ok(gaitPose(0, 1, 0).spinePitch > 0.18, 'run spine pitch');
  assert.ok(minOf(run, 'elbowL') < -1.0, 'elbows pump bent at run');
  assert.ok(minOf(walk, 'elbowL') > -0.6, 'elbows soft at walk');
  assert.ok(maxOf(run, 'bob') > maxOf(walk, 'bob') * 2, 'flight bob');
  assert.equal(gaitPose(0, 1, 0).run, 1);
  assert.equal(gaitPose(0, 0.35, 0).run, 0);
});

test('idle: breathing + weight shift, legs still, soft elbows', () => {
  const a = gaitPose(0, 0, (Math.PI / 2) / 1.35), b = gaitPose(0, 0, (3 * Math.PI / 2) / 1.35);
  assert.equal(a.idle, true);
  assert.equal(a.thighL, 0); assert.equal(a.kneeL, 0); assert.equal(a.ankleL, 0);
  assert.ok(Math.abs(a.breath - b.breath) > 1.5, 'breath oscillates');
  assert.ok(a.spinePitch !== b.spinePitch, 'chest rises/falls');
  assert.ok(Math.abs(gaitPose(0, 0, 3).swayX) > 0.005, 'weight shift sway');
  assert.ok(a.elbowL < -0.1 && a.elbowL > -0.3, 'natural elbow rest bend');
});

test('turn-in-place stepping scales with turn rate, off when still', () => {
  assert.equal(turnStepPose(0, 1).active, false);
  const slow = turnStepPose(0.8, 0.3), fast = turnStepPose(2.2, 0.3);
  assert.equal(fast.active, true);
  assert.ok(Math.abs(fast.thighL) >= Math.abs(slow.thighL));
  assert.ok(fast.kneeL >= 0 && fast.kneeR >= 0);
});

test('speed mapping + phase rate plant the feet', () => {
  assert.equal(speedTo01(0), 0);
  assert.ok(speedTo01(1.25) > 0.25 && speedTo01(1.25) < 0.45, 'walk band');
  assert.equal(speedTo01(6), 1);
  assert.equal(phaseRate(0), 0);
  // phase advance per metre = 2PI / cycle length; cycle grows with speed
  const walkCycle = TAU / (phaseRate(1.25) / 1.25);
  const runCycle = TAU / (phaseRate(5.5) / 5.5);
  assert.ok(walkCycle > 1.2 && walkCycle < 1.9, `walk cycle ${walkCycle.toFixed(2)}m`);
  assert.ok(runCycle > walkCycle * 1.5, 'stride lengthens at run');
});

test('blink clock: mostly open, brief close, seeds desync', () => {
  let shut = 0, total = 0;
  for (let t = 0; t < 37; t += 0.02) { total++; if (blinkAmount(t, 3) > 0.5) shut++; }
  assert.ok(shut / total > 0.005 && shut / total < 0.08, 'blinks are brief');
  const vec = seed => Array.from({length: 37}, (_, i) => blinkAmount(i * 0.1, seed).toFixed(1)).join(',');
  const phases = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(vec));
  assert.ok(phases.size > 3, 'crowd does not blink in unison');
});

test('applyGait drives every pivot incl. ankle/neck, skips missing', () => {
  const mk = () => ({ rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } });
  const pivots = {};
  for (const n of PIVOT_NAMES) pivots[n] = mk();
  const pose = gaitPose(1.1, 0.8, 2);
  applyGait(pivots, pose, { hipY: 0.85, hipX: 0 });
  assert.equal(pivots.thighL.rotation.x, pose.thighL);
  assert.equal(pivots.ankleR.rotation.x, pose.ankleR);
  assert.equal(pivots.handL.rotation.x, pose.wristL);
  assert.equal(pivots.spine.rotation.y, pose.spineYaw);
  assert.ok(Math.abs(pivots.hips.position.y - (0.85 + pose.bob)) < 1e-9);
  assert.ok(pivots.neck.rotation.y !== 0 && pivots.head.rotation.y !== 0);
  // old rig without ankle/neck must not throw
  const old = { thighL: mk(), spine: mk(), hips: mk() };
  applyGait(old, pose, { hipY: 0.8 });
  applyGait(null, pose, {}); applyGait(pivots, null, {});
});

test('pivot completeness: contract names exist in buildPerson source', () => {
  const src = readFileSync(new URL('../lib/jadon/jadon-characters.js', import.meta.url), 'utf8');
  for (const n of PIVOT_NAMES) {
    assert.ok(src.includes(`'${n}'`), `pivot ${n} named in jadon-characters.js`);
  }
  // original 13-pivot contract still collected (backward compatible)
  for (const n of ['hips', 'spine', 'head', 'shoulderL', 'elbowL', 'handL',
    'shoulderR', 'elbowR', 'handR', 'thighL', 'kneeL', 'thighR', 'kneeR']) {
    assert.ok(PIVOT_NAMES.includes(n), `original pivot ${n} kept`);
  }
  assert.ok(src.includes("p.wristL = p.handL"), 'wrist alias');
  assert.ok(src.includes('export function buildPerson(spec)'), 'buildPerson API kept');
  assert.ok(src.includes('export function collectPivots(root)'), 'collectPivots API kept');
  // face/hair detail markers
  for (const m of ['pupilL', 'eyelidL', 'lipUpper', 'lipLower', 'nostrilWing',
    'innerEar', "'long'", "'bob'", "'mohawk'", "'buzz'", "'braids'", 'knuckle', 'calf']) {
    assert.ok(src.includes(m), `detail ${m} present`);
  }
});

test('residentAppearance: stable per seed, varied across the 44', () => {
  assert.deepEqual(residentAppearance(7), residentAppearance(7));
  const looks = new Set(), styles = new Set(), skins = new Set();
  let kids = 0, adults = 0;
  for (let seed = 1; seed <= 44; seed++) {
    const a = residentAppearance(seed);
    looks.add([a.skin, a.hairStyle, a.hairColor, a.top.color, a.bottom.type].join('/'));
    styles.add(a.hairStyle); skins.add(a.skin);
    if (a.adult) { adults++; assert.ok(a.height >= 1.56 && a.height <= 1.9); assert.notEqual(a.build, 'kid'); }
    else { kids++; assert.equal(a.build, 'kid'); assert.ok(a.height < 1.4); }
    assert.ok(a.top && a.bottom && a.shoes && a.eyeColor);
  }
  assert.ok(looks.size >= 40, `distinct looks ${looks.size}/44`);
  assert.ok(styles.size >= 8, `hair styles ${styles.size}`);
  assert.ok(skins.size >= 5, `skin tones ${skins.size}`);
  assert.ok(adults > kids && kids >= 1, `adults ${adults} kids ${kids}`);
  assert.ok(residentAppearance(0).height > 0, 'garbage seed safe');
});
