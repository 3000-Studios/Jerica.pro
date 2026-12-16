// Headless tests for JC-BUILD T2 fun systems — pure logic only.
// Run: node --test tests/fun-systems.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MISSION_DEFS, GIVERS, missionById, freshProgress, targetFor,
  advanceProgress, ensureMissionSave, nextMission
} from '../game/missions.js';
import {
  JEEP_CONFIG, stepJeepKinematics, resolveCircle, moveJeep,
  raceAdvance, formatRaceTime, ensureJeepSave, RACE_CHECKPOINTS
} from '../game/jeep.js';
import { SHARD_SPOTS, SHARD_TOTAL, ensureShardSave, allShardsFound } from '../game/shards.js';
import { boardBonus, ensureBoardSave, BOARD_BONUS } from '../game/skateboard.js';
import { eventReady, cooldownLeftSec, ensureEventSave, EVENT_COOLDOWN_MS } from '../game/lightup.js';

/* ---------------- missions ---------------- */
test('missions: 14 defs, every giver exists, all five patterns covered', () => {
  assert.equal(MISSION_DEFS.length, 14);
  const patterns = new Set();
  for (const d of MISSION_DEFS) {
    assert.ok(GIVERS[d.giver], 'giver ' + d.giver + ' exists');
    assert.ok(d.reward > 0);
    patterns.add(d.pattern);
  }
  assert.deepEqual([...patterns].sort(), ['collect', 'deliver', 'escort', 'goto', 'timed']);
});
test('missions: goto completes on one reach; collect needs all items', () => {
  const g = missionById('pippa-tower-steps');
  assert.equal(advanceProgress(g, freshProgress(g), 'reach').done, true);
  const c = missionById('grumble-lost-stars');
  let p = freshProgress(c);
  for (let i = 0; i < c.items.length - 1; i++) {
    const r = advanceProgress(c, p, 'collect');
    assert.equal(r.done, false);
    p = r.progress;
  }
  assert.equal(advanceProgress(c, p, 'collect').done, true);
});
test('missions: deliver is two stages, timed walks its targets in order', () => {
  const d = missionById('chunk-bubble-tea');
  assert.equal(targetFor(d, freshProgress(d)).x, 24); /* café counter first */
  const mid = advanceProgress(d, freshProgress(d), 'reach');
  assert.equal(mid.done, false);
  assert.equal(targetFor(d, mid.progress).x, 10); /* then Chunk */
  assert.equal(advanceProgress(d, mid.progress, 'reach').done, true);
  const z = missionById('zip-lightning-tour');
  assert.equal(freshProgress(z).tLeft, z.seconds);
  assert.equal(targetFor(z, freshProgress(z)).z, -44);
});
test('missions: save defaults + nextMission skips completed', () => {
  const s = {};
  const ms = ensureMissionSave(s);
  assert.equal(ms.active, null);
  assert.equal(nextMission(ms).id, 'pippa-tower-steps');
  ms.completed.push('pippa-tower-steps');
  assert.equal(nextMission(ms).id, 'grumble-lost-stars');
  ms.active = 'bogus-mission';
  ensureMissionSave(s);
  assert.equal(s.missions.active, null); /* unknown active id is cleared, not crashed on */
});

/* ---------------- jeep kinematics ---------------- */
test('jeep: throttle accelerates, caps at max, boost raises the cap', () => {
  let st = { speed: 0, heading: 0 };
  for (let i = 0; i < 120; i++) st = stepJeepKinematics(st, { throttle: 1, steer: 0 }, 1 / 60);
  assert.ok(st.speed > 10 && st.speed <= JEEP_CONFIG.MAX_SPEED + 0.001);
  let sb = { speed: 0, heading: 0 };
  for (let i = 0; i < 180; i++) sb = stepJeepKinematics(sb, { throttle: 1, steer: 0, boost: true }, 1 / 60);
  assert.ok(sb.speed > JEEP_CONFIG.MAX_SPEED, 'boost exceeds normal max');
  assert.ok(sb.speed <= JEEP_CONFIG.BOOST_SPEED + 0.001);
});
test('jeep: D (steer +1) turns right = heading decreases; reverse flips it', () => {
  const fwd = stepJeepKinematics({ speed: 6, heading: 0 }, { throttle: 0, steer: 1 }, 0.1);
  assert.ok(fwd.heading < 0, 'right turn decreases heading, got ' + fwd.heading);
  const rev = stepJeepKinematics({ speed: -3, heading: 0 }, { throttle: 0, steer: 1 }, 0.1);
  assert.ok(rev.heading > 0, 'reversing flips the steer');
  const still = stepJeepKinematics({ speed: 0, heading: 1 }, { throttle: 0, steer: 1 }, 0.1);
  assert.equal(still.heading, 1); /* no speed, no turn */
});
test('jeep: forward motion is along (sin h, cos h); handbrake stops fast', () => {
  const m = stepJeepKinematics({ speed: 10, heading: Math.PI / 2 }, { throttle: 0, steer: 0 }, 0.1);
  assert.ok(m.dx > 0.9 && Math.abs(m.dz) < 0.05, 'heading +X at h=pi/2');
  let st = { speed: 12, heading: 0 };
  for (let i = 0; i < 30; i++) st = stepJeepKinematics(st, { throttle: 0, steer: 0, handbrake: true }, 1 / 60);
  assert.equal(st.speed, 0);
});
test('jeep: circle collision slides out of a building AABB, world clamps', () => {
  const cols = [{ minX: -13, maxX: 13, minZ: -42, maxZ: -26 }]; /* Jerica Tower */
  const hit = moveJeep(0, -20, 0, -10, 1.15, cols);
  assert.ok(hit.z >= -26 + 1.15 - 0.001, 'stopped at the tower face, got z=' + hit.z);
  const free = moveJeep(0, 0, 3, 4, 1.15, cols);
  assert.ok(Math.abs(free.x - 3) < 1e-9 && Math.abs(free.z - 4) < 1e-9, 'free move lands on target');
  const clamped = moveJeep(0, 0, 500, 0, 1.15, []);
  assert.equal(clamped.x, 100);
  const r = resolveCircle(0, -20, 0, -30, 1.15, cols);
  assert.ok(r.z > -27.2);
});
test('jeep: save defaults park the Jeep at the plaza spot', () => {
  const s = {};
  const j = ensureJeepSave(s);
  assert.equal(j.x, JEEP_CONFIG.PARK.x);
  assert.equal(j.z, JEEP_CONFIG.PARK.z);
  assert.equal(j.raceBest, null);
  assert.equal(j.unlocked, true);
});

/* ---------------- race ---------------- */
test('race: checkpoints advance in order, last one finishes', () => {
  let race = { active: true, next: 0, t: 12.5 };
  const miss = raceAdvance(race, 90, 90);
  assert.equal(miss.event, null);
  for (let i = 0; i < RACE_CHECKPOINTS.length; i++) {
    const cp = RACE_CHECKPOINTS[i];
    const r = raceAdvance(race, cp.x, cp.z);
    if (i < RACE_CHECKPOINTS.length - 1) {
      assert.equal(r.event, 'checkpoint');
      race = r.race;
      assert.equal(race.next, i + 1);
    } else {
      assert.equal(r.event, 'finish');
      assert.equal(r.race.active, false);
      assert.equal(r.race.finalT, 12.5);
    }
  }
});
test('race: inactive race never advances; time formats m:ss.s', () => {
  assert.equal(raceAdvance({ active: false, next: 0, t: 0 }, 0, -44).event, null);
  assert.equal(formatRaceTime(65.25), '1:05.3');
  assert.equal(formatRaceTime(9.04), '0:09.0');
  assert.equal(formatRaceTime(null), '--:--');
});

/* ---------------- shards ---------------- */
test('shards: 35 unique spots, none inside a building footprint', () => {
  assert.equal(SHARD_SPOTS.length, SHARD_TOTAL);
  const seen = new Set(SHARD_SPOTS.map(s => s.x + ',' + s.z));
  assert.equal(seen.size, SHARD_TOTAL);
  const buildings = [
    { minX: -13, maxX: 13, minZ: -42, maxZ: -26 }, { minX: -32, maxX: -16, minZ: -27, maxZ: -13 },
    { minX: -33, maxX: -19, minZ: 8, maxZ: 20 }, { minX: 21, maxX: 35, minZ: -25, maxZ: -11 },
    { minX: -35, maxX: -21, minZ: -46, maxZ: -34 }, { minX: -36, maxX: -20, minZ: 20, maxZ: 32 },
    { minX: 30, maxX: 42, minZ: -6, maxZ: 10 }, { minX: -44, maxX: -32, minZ: -11, maxZ: 3 },
    { minX: 23, maxX: 37, minZ: -44, maxZ: -32 }, { minX: 12, maxX: 28, minZ: 14, maxZ: 26 }
  ];
  for (const s of SHARD_SPOTS) {
    for (const b of buildings) {
      assert.ok(!(s.x > b.minX && s.x < b.maxX && s.z > b.minZ && s.z < b.maxZ),
        'shard at ' + s.x + ',' + s.z + ' is inside a building');
    }
    assert.ok(Math.abs(s.x) <= 100 && Math.abs(s.z) <= 100);
  }
});
test('shards: save sanitises found ids and derives the counter', () => {
  const s = { shardsFound: [0, 0, 3, 999, -1, 'x', 24] };
  ensureShardSave(s);
  assert.deepEqual(s.shardsFound, [0, 3, 24]);
  assert.equal(s.shards, 3);
  assert.equal(allShardsFound(s), false);
  s.shardsFound = Array.from({ length: 35 }, (_, i) => i);
  ensureShardSave(s);
  assert.equal(allShardsFound(s), true);
  assert.equal(s.shardsRewarded, false); /* payment itself happens in init, once */
});

/* ---------------- skateboard ---------------- */
test('board: bonus only when equipped, grounded and actually moving', () => {
  assert.equal(boardBonus(false, true, 5), 0);
  assert.equal(boardBonus(true, false, 5), 0);
  assert.equal(boardBonus(true, true, 0.5), 0);
  assert.equal(boardBonus(true, true, 4.2), BOARD_BONUS);
  assert.ok(boardBonus(true, true, 2.1) > 0 && boardBonus(true, true, 2.1) < BOARD_BONUS);
});
test('board: save defaults — board stowed, crystal deck locked', () => {
  const s = {};
  ensureBoardSave(s);
  assert.equal(s.board.equipped, false);
  assert.equal(s.decks.crystalBoard, false);
});

/* ---------------- tower light-up ---------------- */
test('lightup: cooldown gate — first party free, then 10 minutes', () => {
  const s = {};
  ensureEventSave(s);
  assert.equal(eventReady(s.towerEvent.lastAt, 1000000), true);
  s.towerEvent.lastAt = 1000000;
  assert.equal(eventReady(s.towerEvent.lastAt, 1000000 + EVENT_COOLDOWN_MS - 1), false);
  assert.equal(eventReady(s.towerEvent.lastAt, 1000000 + EVENT_COOLDOWN_MS), true);
  assert.equal(cooldownLeftSec(1000000, 1000000), 600);
  assert.equal(cooldownLeftSec(0, 1000000), 0);
});
