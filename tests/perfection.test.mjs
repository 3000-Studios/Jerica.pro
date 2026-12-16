// V27 perfection wave: a11y settings/contrast/markers, reward
// feedback, civilian routine depth, perf helpers, touch tuning.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ensureA11ySave, contrastRatio, compositeOver, HUD_CONTRAST_PAIRS,
  MARKER_STYLES, markerStyle, rewardFeedback, progressFeedback,
  IDLE_ACTIONS, idleVariety, applyIdleVariety, routineSchedule,
  cornerPause, POSE_CULL_DIST, shouldPose, TOUCH_TUNING
} from '../game/perfection.js';
import { MISSION_DEFS } from '../game/missions.js';
import { SFX_NAMES } from '../game/audio.js';
import { JOY_CURVE, JOY_SPRINT_AT, EXTRA_CIVILIANS } from '../game/upgrade-wave.js';

test('a11y save: additive defaults, OS preference seeds first run only', () => {
  const save = { coins: 5 };
  const a = ensureA11ySave(save, true);
  assert.equal(a.reduceMotion, true, 'prefers-reduced-motion honoured first run');
  assert.equal(a.markerShapes, true);
  assert.equal(a.bigText, false);
  assert.equal(save.coins, 5, 'existing save untouched');
  // player choice wins over OS preference afterwards
  a.reduceMotion = false;
  assert.equal(ensureA11ySave(save, true).reduceMotion, false);
  // garbage repaired
  const bad = { a11y: { reduceMotion: 'yes', markerShapes: 1 } };
  const fixed = ensureA11ySave(bad, false);
  assert.equal(fixed.reduceMotion, false);
  assert.equal(fixed.markerShapes, true);
});

test('contrast: every HUD text pair clears WCAG 4.5:1 over a white wall', () => {
  assert.ok(HUD_CONTRAST_PAIRS.length >= 8);
  for (const pair of HUD_CONTRAST_PAIRS) {
    const ratio = contrastRatio(pair.fg, pair.bg);
    assert.ok(ratio >= 4.5, `${pair.name} ${pair.fg} on ${pair.bg} = ${ratio.toFixed(2)}`);
  }
  // sanity: black/white is 21, identical colours are 1
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.1);
  assert.ok(Math.abs(contrastRatio('#123456', '#123456') - 1) < 0.001);
  assert.equal(compositeOver(0, 0, 0, 1, '#ffffff'), '#000000');
  assert.equal(compositeOver(0, 0, 0, 0, '#ffffff'), '#ffffff');
});

test('css: 44px minimum targets, focus rings, reduce-motion, big text', () => {
  const css = fs.readFileSync(new URL('../game/game.css', import.meta.url), 'utf8');
  assert.match(css, /\.hbtn \{[^}]*min-height: 44px/);
  assert.match(css, /\.hbtn \{[^}]*min-width: 44px/);
  assert.match(css, /button:focus-visible/);
  assert.match(css, /body\.reduce-motion/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /body\.big-text \.objective/);
  assert.match(css, /\.objective \{ background: rgba\(8, 11, 22, \.88\)/);
});

test('markers: every mission pattern has a unique colour, shape and glyph', () => {
  const patterns = [...new Set(MISSION_DEFS.map(d => d.pattern))];
  assert.ok(patterns.length >= 4, 'patterns in use: ' + patterns.join(','));
  const shapes = new Set(), glyphs = new Set(), colors = new Set();
  for (const pat of patterns) {
    const st = markerStyle(pat);
    assert.ok(st.shape && st.glyph && st.css, pat + ' fully styled');
    shapes.add(st.shape); glyphs.add(st.glyph); colors.add(st.color);
  }
  assert.equal(shapes.size, patterns.length, 'shapes unique per pattern');
  assert.equal(glyphs.size, patterns.length, 'glyphs unique per pattern');
  assert.equal(colors.size, patterns.length, 'colours unique per pattern');
  assert.equal(markerStyle('bogus'), MARKER_STYLES.goto, 'unknown falls back');
  // all 14 missions resolve to a styled marker
  assert.equal(MISSION_DEFS.length, 14);
  for (const d of MISSION_DEFS) assert.ok(markerStyle(d.pattern).glyph);
});

test('reward feedback: earned, balance, progress and next step for all 14', () => {
  for (const def of MISSION_DEFS) {
    const fb = rewardFeedback(def, {
      balance: 123, completed: 7, total: 14, nextGiver: 'Pippa'
    });
    assert.ok(fb.headline.includes(def.title), def.id + ' headline names mission');
    assert.ok(fb.headline.includes('+' + def.reward + ' coins'), def.id + ' reward shown');
    assert.ok(fb.detail.includes('123 coins'), def.id + ' balance shown');
    assert.ok(fb.detail.includes('7/14'), def.id + ' progress shown');
    assert.ok(fb.detail.includes('talk to Pippa'), def.id + ' next step shown');
  }
  const last = rewardFeedback(MISSION_DEFS[0], { balance: 999, completed: 14, total: 14 });
  assert.ok(last.detail.includes('Every mission'), 'completion of the book celebrated');
  assert.equal(progressFeedback('🪁', 'Kite', 2, 5), '🪁 Kite 2/5!');
  assert.ok(progressFeedback('🪁', 'Kite', 3, 5).includes('Halfway'));
  assert.ok(progressFeedback('🪁', 'Kite', 5, 5).includes('all of them'));
});

test('sfx: fanfare/sparkle/pop registered for reward feedback', () => {
  for (const n of ['fanfare', 'sparkle', 'pop']) assert.ok(SFX_NAMES.includes(n), n);
});

test('idle variety: deterministic, varied across seeds, envelope bounded', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 44; seed++) {
    for (let t = 0; t < 120; t += 6) {
      const idle = idleVariety(seed, t + 3);
      assert.ok(IDLE_ACTIONS.includes(idle.action));
      assert.ok(idle.envelope >= 0 && idle.envelope <= 1);
      seen.add(idle.action);
      // deterministic
      assert.deepEqual(idleVariety(seed, t + 3), idle);
    }
  }
  assert.ok(seen.size >= 4, 'at least 4 distinct idle actions, got ' + [...seen].join(','));
  // scratch reuse (no per-frame allocation path)
  const scratch = {};
  assert.equal(idleVariety(3, 10, scratch), scratch);
});

test('applyIdleVariety: offsets pivots, guards missing joints', () => {
  const pivots = {
    shoulderL: { rotation: { x: 0, y: 0, z: -0.07 } },
    shoulderR: { rotation: { x: 0, y: 0, z: 0.07 } },
    elbowR: { rotation: { x: 0 } },
    head: { rotation: { x: 0, y: 0 } },
    hips: { position: { y: 0.9 } }
  };
  applyIdleVariety(pivots, { action: 'stretch', envelope: 1 }, 0, 1);
  assert.ok(pivots.shoulderL.rotation.z < -1, 'stretch raises left arm');
  assert.ok(pivots.shoulderR.rotation.z > 1, 'stretch raises right arm');
  applyIdleVariety({}, { action: 'wave', envelope: 1 }, 0, 1); // no throw
  applyIdleVariety(null, null, 0, 1); // no throw
  const before = pivots.head.rotation.x;
  applyIdleVariety(pivots, { action: 'phone', envelope: 0 }, 0, 1);
  assert.equal(pivots.head.rotation.x, before, 'zero envelope = no offset');
});

test('routine schedule: time-of-day depth for wave civilians', () => {
  // dayT: 0.3 morning, 0.5 midday, 0.0 night
  const jogMorning = routineSchedule('jogger', 0.3);
  const jogNight = routineSchedule('jogger', 0.0);
  assert.ok(jogMorning.speedMult > jogNight.speedMult, 'joggers hurry in the morning');
  const beachMidday = routineSchedule('beachcomber', 0.5);
  const beachMorning = routineSchedule('beachcomber', 0.3);
  assert.ok(beachMidday.pauseMult > beachMorning.pauseMult, 'beachcombers linger midday');
  for (const c of EXTRA_CIVILIANS) {
    for (const dayT of [0, 0.25, 0.5, 0.75]) {
      const s = routineSchedule(c.routine, dayT);
      assert.ok(s.speedMult > 0.5 && s.speedMult < 1.6, c.name + ' speed sane');
      assert.ok(s.pauseMult > 0.5 && s.pauseMult < 3.5, c.name + ' pause sane');
    }
  }
  const scratch = {};
  assert.equal(routineSchedule('jogger', 0.3, scratch), scratch, 'scratch reuse');
});

test('corner pauses: sometimes, deterministic, bounded', () => {
  let pauses = 0, total = 0;
  for (let seed = 1; seed <= 44; seed++) {
    for (let lap = 0; lap < 6; lap++) {
      for (let corner = 0; corner < 4; corner++) {
        const cp = cornerPause(seed, lap, corner);
        total++;
        assert.ok(cp === 0 || (cp >= 2 && cp <= 4.5), 'pause bounded');
        assert.equal(cornerPause(seed, lap, corner), cp, 'deterministic');
        if (cp > 0) pauses++;
      }
    }
  }
  const frac = pauses / total;
  assert.ok(frac > 0.15 && frac < 0.55, 'roughly 1 in 3 corners, got ' + frac.toFixed(2));
});

test('perf helpers: pose culling threshold', () => {
  assert.equal(shouldPose(0), true);
  assert.equal(shouldPose(POSE_CULL_DIST * POSE_CULL_DIST), true);
  assert.equal(shouldPose((POSE_CULL_DIST + 1) ** 2), false);
  assert.equal(shouldPose(500 * 500), false, 'far districts culled');
});

test('touch tuning: documented constants match the live V26 feel', () => {
  assert.equal(TOUCH_TUNING.joyCurve, JOY_CURVE);
  assert.equal(TOUCH_TUNING.sprintAt, JOY_SPRINT_AT);
  assert.equal(TOUCH_TUNING.stickDeadzone, 0.09);
  assert.equal(TOUCH_TUNING.hitHaloPx, 7);
  const css = fs.readFileSync(new URL('../game/game.css', import.meta.url), 'utf8');
  assert.match(css, /#touch \.tbtn::after \{[^}]*inset: -7px/, 'halo matches tuning table');
});
