// V26 upgrade wave: touch feel, +5 missions, civilians/routines,
// physics (suspension/collision/props/tumble), sky/ambient, moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  joystickFeel, forgivingHit, persistScheme, JOY_SPRINT_AT,
  createSuspension, suspensionStep, suspensionImpact, collisionResponse,
  ragdollLite, createProp, propStep, propPush,
  EXTRA_CIVILIANS, EXTRA_CIVILIAN_COUNT, routinePause,
  skyPalette, ambientFor, vaultCheck, climbCheck, swimState,
  ensureUpgradeSave, VAULT_SPOTS, CLIMB_WALLS
} from '../game/upgrade-wave.js';
import { MISSION_DEFS, GIVERS, missionById, freshProgress, advanceProgress } from '../game/missions.js';
import { joystickVector } from '../lib/jadon/jadon-touch.js';
import { normalizeControls } from '../game/controls.js';
import { SFX_NAMES } from '../game/audio.js';

test('touch: joystick feel curve is lively mid-push, exact at rim', () => {
  assert.equal(joystickFeel(0), 0);
  assert.equal(joystickFeel(1), 1);
  assert.ok(joystickFeel(0.5) > 0.5, 'mid-push responds more');
  assert.ok(joystickFeel(0.2) > 0.2 && joystickFeel(0.2) < 0.35, 'fine control kept');
  // live lib matches: sprint now at 0.88 raw push (was 0.92)
  assert.equal(JOY_SPRINT_AT, 0.88);
  assert.equal(joystickVector(0, -31, 34, 0.09).sprint, true, '0.91 push sprints');
  assert.equal(joystickVector(0, -20, 34, 0.09).sprint, false);
  assert.ok(joystickVector(0, -20, 34, 0.09).y > 0.55, 'curve lifts mid-push');
});

test('touch: forgiving hit halo + scheme persistence', () => {
  const r = { x: 100, y: 100, width: 44, height: 44 };
  assert.equal(forgivingHit(r, 122, 122), true);
  assert.equal(forgivingHit(r, 95, 122), true, 'near-miss left lands');
  assert.equal(forgivingHit(r, 151, 122), true, 'near-miss right lands');
  assert.equal(forgivingHit(r, 80, 122), false, 'far miss still misses');
  const save = {};
  assert.equal(persistScheme(save, 'touch'), 'touch');
  assert.equal(save.controls.scheme, 'touch');
  assert.equal(persistScheme(save, 'bogus'), 'auto');
  // round-trips through the real controls normalizer (save persistence)
  assert.equal(normalizeControls({ scheme: 'gamepad' }).scheme, 'gamepad');
  assert.equal(normalizeControls({ scheme: 'nope' }).scheme, 'auto');
});

test('missions: five new kid-friendly defs with givers, markers, rewards', () => {
  const ids = ['luna-lost-kites', 'benny-book-delivery', 'coco-starfish-sweep',
               'milo-rainbow-parade', 'tara-treat-trail'];
  for (const id of ids) {
    const d = missionById(id);
    assert.ok(d, id + ' exists');
    assert.ok(GIVERS[d.giver], id + ' giver stands in town');
    assert.ok(d.reward >= 35 && d.reward <= 60, id + ' reward in economy');
    assert.ok(d.title && d.text, id + ' has kid-friendly copy');
    const pts = d.items || d.targets || [d.target];
    for (const pt of pts) {
      assert.ok(Math.abs(pt.x) <= 100 && Math.abs(pt.z) <= 100, id + ' marker in playable core');
    }
  }
  // completable through the real engine math
  const collect = missionById('luna-lost-kites');
  let p = freshProgress(collect);
  for (let i = 0; i < collect.items.length; i++) p = advanceProgress(collect, p, 'collect').progress;
  assert.equal(advanceProgress(collect, p, 'collect').done, true);
  const timed = missionById('tara-treat-trail');
  assert.equal(freshProgress(timed).tLeft, timed.seconds);
  assert.equal(MISSION_DEFS.length, 14);
});

test('civilians: 18 extra neighbours with routines beyond the 44', () => {
  assert.equal(EXTRA_CIVILIAN_COUNT, 18);
  const routines = new Set(EXTRA_CIVILIANS.map(c => c.routine));
  for (const r of ['jogger', 'shopper', 'beachcomber', 'picnicker', 'waiter', 'stroller']) {
    assert.ok(routines.has(r), 'routine ' + r);
  }
  const names = new Set(EXTRA_CIVILIANS.map(c => c.name));
  assert.equal(names.size, 18, 'unique names');
  for (const c of EXTRA_CIVILIANS) {
    assert.ok(c.pts.length >= 1);
    for (const pt of c.pts) assert.ok(Math.abs(pt[0]) <= 100 && Math.abs(pt[1]) <= 90);
  }
  assert.equal(routinePause('jogger', 0), 0, 'joggers never pause');
  assert.equal(routinePause('picnicker', 0), Infinity, 'picnickers stay');
  assert.ok(routinePause('shopper', 1) > 0, 'shoppers window-shop');
});

test('physics: suspension squats, rolls, heaves and settles', () => {
  const s = createSuspension();
  for (let i = 0; i < 90; i++) suspensionStep(s, { accel: 10, steer: 0, speed: 20, bump: 0 }, 1 / 60);
  assert.ok(s.pitch < -0.02, 'acceleration squats the rear, pitch=' + s.pitch);
  const s2 = createSuspension();
  for (let i = 0; i < 90; i++) suspensionStep(s2, { accel: 0, steer: 1, speed: 24, bump: 0 }, 1 / 60);
  assert.ok(s2.roll > 0.03, 'steering rolls the body, roll=' + s2.roll);
  const s3 = createSuspension();
  suspensionImpact(s3, 18);
  assert.ok(s3.shake > 0.5, 'hard impact shakes');
  for (let i = 0; i < 300; i++) suspensionStep(s3, { accel: 0, steer: 0, speed: 0, bump: 0 }, 1 / 60);
  assert.ok(Math.abs(s3.pitch) < 0.01 && Math.abs(s3.heave) < 0.02, 'settles back to rest');
  assert.equal(s3.shake, 0);
});

test('physics: collision response bounces normal, slides tangent', () => {
  // driving +x into a wall facing -x: bounce back, keep sideways slide
  const r = collisionResponse(10, 3, -1, 0, 0.25, 0.85);
  assert.equal(r.impact, 10);
  assert.ok(r.vx < 0 && Math.abs(r.vx) < 3, 'restitution bounce, vx=' + r.vx);
  assert.ok(Math.abs(r.vz - 2.55) < 0.01, 'tangent slides with friction');
  const away = collisionResponse(-5, 0, -1, 0);
  assert.equal(away.impact, 0, 'moving away is no impact');
});

test('physics: ragdoll-lite tumble only on hard falls, never damage', () => {
  assert.equal(ragdollLite(6).tumble, false, 'hop landing is fine');
  const hard = ragdollLite(16);
  assert.equal(hard.tumble, true);
  assert.ok(hard.time >= 0.45 && hard.time <= 0.9);
  assert.ok(ragdollLite(24).turns >= hard.turns);
});

test('physics: props fall, bounce, roll out and rest', () => {
  const ball = createProp(0, 0, 'ball');
  ball.y = 3;
  let bounced = false;
  for (let i = 0; i < 600; i++) {
    const vyBefore = ball.vy;
    propStep(ball, 1 / 60);
    if (vyBefore < -2 && ball.vy > 0) bounced = true;
  }
  assert.equal(bounced, true, 'ball bounces off the ground');
  assert.equal(ball.rest, true);
  assert.ok(Math.abs(ball.y - ball.r) < 0.001);
  const crate = createProp(5, 5, 'crate');
  propPush(crate, 4, 5, 6);
  assert.ok(crate.vx > 0 && crate.vy > 0, 'push knocks it away + up');
  for (let i = 0; i < 600; i++) propStep(crate, 1 / 60);
  assert.equal(crate.rest, true, 'crate friction brings it to rest');
  assert.ok(crate.x > 5.5, 'crate travelled');
});

test('sky/ambient: palette follows day, ambient fits place + time', () => {
  const noon = skyPalette(0.5), night = skyPalette(0.0);
  assert.ok(noon.day > 0.9 && night.day < 0.1);
  assert.notEqual(noon.top, night.top);
  assert.ok(night.stars > noon.stars);
  assert.equal(ambientFor(0, 74, 0.5), 'wave', 'beach waves');
  assert.equal(ambientFor(-70, 0, 0.5), 'chime', 'Dreamland chimes');
  assert.equal(ambientFor(0, 0, 0.0), 'cricket', 'night crickets');
  assert.equal(ambientFor(0, 0, 0.5), 'bird', 'day birds');
  for (const n of ['bird', 'cricket', 'breeze', 'wave', 'splash', 'bounce', 'whoosh', 'thud', 'chime']) {
    assert.ok(SFX_NAMES.includes(n), 'procedural SFX ' + n + ' registered (mutable via sfx mute)');
  }
});

test('moves: vault needs sprint, climb walls, shoreline swim only', () => {
  const spot = VAULT_SPOTS[0];
  assert.equal(vaultCheck(spot.x, spot.z, 8, true), spot, 'sprint at bench vaults');
  assert.equal(vaultCheck(spot.x, spot.z, 2, true), null, 'walking does not vault');
  assert.equal(vaultCheck(spot.x, spot.z, 8, false), null, 'airborne does not re-vault');
  assert.equal(vaultCheck(0, 0, 8, true), null, 'open plaza no vault');
  const wall = CLIMB_WALLS[0];
  assert.equal(climbCheck(wall.x, wall.z, 0), wall);
  assert.equal(climbCheck(wall.x, wall.z, wall.top + 1), null, 'above the top, done');
  assert.equal(swimState(0, 85).swimming, true, 'shallows paddle');
  assert.equal(swimState(0, 70).swimming, false, 'dry sand');
  assert.ok(swimState(0, 87).depth > swimState(0, 83).depth, 'deeper toward waterline');
  assert.ok(swimState(0, 85).speedMult < 1, 'wading is slower');
});

test('save: upgrade fields additive + repaired, key untouched', () => {
  const save = { coins: 77, missions: { active: null, progress: null, completed: ['pippa-tower-steps'] } };
  const u = ensureUpgradeSave(save);
  assert.deepEqual(u, { ambient: true, vaults: 0, climbs: 0, swims: 0 });
  assert.equal(save.coins, 77, 'existing fields preserved');
  assert.equal(save.missions.completed.length, 1);
  const bad = { upgrade: { ambient: 'yes', vaults: -3, climbs: 'x' } };
  const u2 = ensureUpgradeSave(bad);
  assert.equal(u2.ambient, true);
  assert.equal(u2.vaults, 0);
  assert.equal(u2.climbs, 0);
});
