// Headless tests for JC-BUILD T5 — Districts 4–5 (Dreamland
// Amusement Park + Rainbow Residential Estates), the Arcade
// balloon-pop economy, the T5 expansion missions, and the
// crystal-shard total migration 25 → 35. Pure logic only.
// Run: node --test tests/world2.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISTRICT4, ARCADE, FERRIS, CAROUSEL, FAIR_STALLS, LIGHT_POLES,
  buildDistrict4Colliders, insideArcade, labelAt as labelAt4,
  stringLightIntensity, ensureDreamlandSave, balloonPrize, arcadeRoundResult,
  BALLOON_SPOT
} from '../game/district4.js';
import {
  DISTRICT5, NOVA_HOUSE, HOUSES, PARK,
  buildDistrict5Colliders, insideNovaHouse, labelAt as labelAt5
} from '../game/district5.js';
import { buildDistrict2Colliders } from '../game/district2.js';
import { buildDistrict3Colliders } from '../game/district3.js';
import { MISSION_DEFS, GIVERS, missionById } from '../game/missions.js';
import { SHARD_SPOTS, SHARD_TOTAL, ensureShardSave, allShardsFound } from '../game/shards.js';

function hits(colliders, x, z) {
  return colliders.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ);
}

/* ---------------- District 4 ---------------- */
test('district4: layout adjoins District 1 to the west, midway crosses the z=0 street', () => {
  assert.equal(DISTRICT4.maxX, -52); /* District 1 plaza ends at -48 */
  assert.equal(DISTRICT4.midwayX, -74);
  for (const s of FAIR_STALLS) {
    assert.ok(s.x >= DISTRICT4.minX && s.x <= DISTRICT4.maxX && s.z >= DISTRICT4.minZ && s.z <= DISTRICT4.maxZ, 'stall inside district');
  }
  /* the midway itself is walkable end to end (no collider on the path) */
  const cols = buildDistrict4Colliders();
  for (let z = -46; z <= 46; z += 4) assert.equal(hits(cols, DISTRICT4.midwayX, z), false, 'midway clear at z=' + z);
});

test('district4: arcade door gap is genuinely open, walls solid', () => {
  const cols = buildDistrict4Colliders();
  assert.equal(hits(cols, ARCADE.maxX, ARCADE.doorZ), false, 'arcade doorway is walkable');
  assert.equal(hits(cols, ARCADE.maxX, ARCADE.doorZ - 3), true, 'arcade east wall solid');
  assert.equal(hits(cols, ARCADE.minX, 8), true, 'arcade west wall solid');
  assert.equal(hits(cols, -91, ARCADE.minZ), true, 'arcade north wall solid');
  assert.equal(hits(cols, -91, ARCADE.maxZ), true, 'arcade south wall solid');
  /* the playable cabinet spot stands clear of the cabinet colliders */
  assert.equal(hits(cols, BALLOON_SPOT.x, BALLOON_SPOT.z), false, 'balloon spot reachable');
});

test('district4: ride fences are closed rings — bases sealed, viewing side outside', () => {
  const cols = buildDistrict4Colliders();
  for (const ride of [FERRIS, CAROUSEL]) {
    const f = ride.fence;
    assert.equal(hits(cols, ride.x, ride.z), false, 'ride centre has no collider itself (fence does the work)');
    assert.equal(hits(cols, (f.minX + f.maxX) / 2, f.minZ), true, 'fence south side collides');
    assert.equal(hits(cols, (f.minX + f.maxX) / 2, f.maxZ), true, 'fence north side collides');
    assert.equal(hits(cols, f.minX, (f.minZ + f.maxZ) / 2), true, 'fence west side collides');
    assert.equal(hits(cols, f.maxX, (f.minZ + f.maxZ) / 2), true, 'fence east side collides');
    /* the wheel/carousel footprint sits fully inside its fence */
    assert.ok(ride.x - ride.r > f.minX && ride.x + ride.r < f.maxX, 'ride inside fence x');
    assert.ok(ride.z - ride.r > f.minZ && ride.z + ride.r < f.maxZ, 'ride inside fence z');
  }
});

test('district4: labels + arcade interior', () => {
  assert.equal(labelAt4(-91, 8), 'Inside the Dreamland Arcade');
  assert.equal(labelAt4(-74, 0), 'Dreamland Amusement Park');
  assert.equal(labelAt4(0, 0), null);
  assert.equal(insideArcade(-91, 8), true);
  assert.equal(insideArcade(-74, 0), false);
});

test('district4: string lights follow the day cycle (bright at night)', () => {
  assert.equal(stringLightIntensity(0), 1.7);      /* deep night */
  assert.equal(stringLightIntensity(0.05), 1.7);
  assert.equal(stringLightIntensity(0.5), 0.55);   /* midday */
  assert.equal(stringLightIntensity(0.95), 1.7);   /* late night */
  assert.equal(stringLightIntensity(NaN), 0.9);    /* unknown phase = gentle */
});

test('district4: balloon-pop economy — prize, best-score latch, save repair', () => {
  assert.equal(balloonPrize(17), 17);
  assert.equal(balloonPrize(0), 0);
  assert.equal(balloonPrize(-3), 0);
  assert.equal(balloonPrize(NaN), 0);
  assert.deepEqual(arcadeRoundResult(12, 20), { prize: 12, best: 20, isRecord: false });
  assert.deepEqual(arcadeRoundResult(25, 20), { prize: 25, best: 25, isRecord: true });
  assert.deepEqual(arcadeRoundResult(9, undefined), { prize: 9, best: 9, isRecord: true });
  const save = {};
  ensureDreamlandSave(save);
  assert.equal(save.dreamland.arcadeBest, 0);
  save.dreamland.arcadeBest = 'junk';
  ensureDreamlandSave(save);
  assert.equal(save.dreamland.arcadeBest, 0, 'bogus best repaired');
});

/* ---------------- District 5 ---------------- */
test('district5: layout adjoins District 1 to the north, Rainbow Row crosses the x=0 street', () => {
  assert.equal(DISTRICT5.maxZ, -52); /* District 1 plaza ends at -48 */
  assert.equal(HOUSES.length, 7);    /* + Nova's enterable house = 8 homes */
  for (const hse of HOUSES) {
    assert.ok(hse.x - 5 >= DISTRICT5.minX && hse.x + 5 <= DISTRICT5.maxX, hse.name + ' inside district x');
    assert.ok(hse.z - 4.5 >= DISTRICT5.minZ && hse.z + 4.5 <= DISTRICT5.maxZ, hse.name + ' inside district z');
  }
  const cols = buildDistrict5Colliders();
  /* Rainbow Row asphalt is walkable along its length */
  for (let x = -44; x <= 44; x += 4) assert.equal(hits(cols, x, -76), false, 'row clear at x=' + x);
});

test('district5: nova house door gap open, walls + furniture solid', () => {
  const cols = buildDistrict5Colliders();
  assert.equal(hits(cols, NOVA_HOUSE.doorX, NOVA_HOUSE.maxZ), false, 'nova doorway is walkable');
  assert.equal(hits(cols, NOVA_HOUSE.doorX + 3, NOVA_HOUSE.maxZ), true, 'south wall solid');
  assert.equal(hits(cols, -12, NOVA_HOUSE.minZ), true, 'north wall solid');
  assert.equal(hits(cols, NOVA_HOUSE.minX, -88), true, 'west wall solid');
  assert.equal(hits(cols, NOVA_HOUSE.maxX, -88), true, 'east wall solid');
  /* Nova stands on open floor inside her own house */
  assert.equal(hits(cols, GIVERS.nova.x, GIVERS.nova.z), false, 'nova spot clear of furniture colliders');
  assert.equal(insideNovaHouse(GIVERS.nova.x, GIVERS.nova.z), true, 'nova is inside her house');
});

test('district5: labels + park', () => {
  assert.equal(labelAt5(-12, -88), "Inside Nova's House");
  assert.equal(labelAt5(38, -64), 'Rainbow Park');
  assert.equal(labelAt5(-30, -76), 'Rainbow Residential Estates');
  assert.equal(labelAt5(0, 0), null);
  assert.ok(PARK.maxX <= DISTRICT5.maxX && PARK.minZ >= DISTRICT5.minZ);
});

/* ---------------- T5 expansion missions ---------------- */
test('missions T5: fifi collect + nova cupcake rounds are well-formed and reachable', () => {
  assert.equal(MISSION_DEFS.length, 14);
  const cols4 = buildDistrict4Colliders();
  const fifi = missionById('fifi-lost-balloons');
  assert.equal(fifi.pattern, 'collect');
  assert.equal(fifi.giver, 'fifi');
  assert.ok(GIVERS.fifi);
  assert.equal(fifi.items.length, 6);
  for (const it of fifi.items) {
    assert.ok(it.x >= DISTRICT4.minX && it.x <= DISTRICT4.maxX, 'balloon inside Dreamland');
    assert.equal(hits(cols4, it.x, it.z), false, 'balloon reachable at ' + it.x + ',' + it.z);
  }
  assert.ok(fifi.reward >= 35 && fifi.reward <= 50, 'reward in line with the city economy');
  assert.equal(hits(cols4, GIVERS.fifi.x, GIVERS.fifi.z), false, 'fifi stands clear of colliders');

  const cols5 = buildDistrict5Colliders();
  const nova = missionById('nova-cupcake-rounds');
  assert.equal(nova.pattern, 'collect');
  assert.equal(nova.giver, 'nova');
  assert.equal(nova.items.length, 3);
  for (const it of nova.items) {
    assert.ok(it.z >= DISTRICT5.minZ && it.z <= DISTRICT5.maxZ, 'porch inside the Estates');
    assert.equal(hits(cols5, it.x, it.z), false, 'porch reachable at ' + it.x + ',' + it.z);
  }
  assert.ok(nova.reward >= 35 && nova.reward <= 50, 'reward in line with the city economy');
});

/* ---------------- shards: the 25 → 35 migration ---------------- */
test('shards T5: 35 spots, the 10 new ones appended and clear of every district collider set', () => {
  assert.equal(SHARD_SPOTS.length, 35);
  assert.equal(SHARD_TOTAL, 35);
  const seen = new Set(SHARD_SPOTS.map((s) => s.x + ',' + s.z));
  assert.equal(seen.size, 35, 'all spots unique');
  /* indices 0–24 are the original Train 2 spots, untouched */
  assert.deepEqual(SHARD_SPOTS[0], { x: 3, z: 18 });
  assert.deepEqual(SHARD_SPOTS[24], { x: 44, z: 44 });
  const allCols = buildDistrict2Colliders().concat(buildDistrict3Colliders(), buildDistrict4Colliders(), buildDistrict5Colliders());
  for (let i = 25; i < SHARD_SPOTS.length; i++) {
    const s = SHARD_SPOTS[i];
    assert.equal(hits(allCols, s.x, s.z), false, 'new shard ' + i + ' at ' + s.x + ',' + s.z + ' is not inside a collider');
    assert.ok(Math.abs(s.x) <= 100 && Math.abs(s.z) <= 100, 'new shard inside the world clamp');
  }
  /* new spots really live in the new districts */
  const inD4 = SHARD_SPOTS.slice(25, 30).every((s) => s.x >= DISTRICT4.minX && s.x <= DISTRICT4.maxX && s.z >= DISTRICT4.minZ && s.z <= DISTRICT4.maxZ);
  const inD5 = SHARD_SPOTS.slice(30).every((s) => s.x >= DISTRICT5.minX && s.x <= DISTRICT5.maxX && s.z >= DISTRICT5.minZ && s.z <= DISTRICT5.maxZ);
  assert.ok(inD4 && inD5, 'five new spots per new district');
});

test('shards T5: a save that completed the old 25 keeps its latched reward at the new total', () => {
  const old = { shardsFound: Array.from({ length: 25 }, (_, i) => i), shardsRewarded: true };
  ensureShardSave(old);
  assert.equal(old.shards, 25);
  assert.equal(old.shardsRewarded, true, 'the latch is never reset by the new total');
  assert.equal(allShardsFound(old), false, 'completion follows the new total of 35');
  const done = { shardsFound: Array.from({ length: 35 }, (_, i) => i), shardsRewarded: false };
  ensureShardSave(done);
  assert.equal(allShardsFound(done), true, 'all 35 found completes at the new total');
  /* indices from the new districts survive sanitising */
  const mixed = { shardsFound: [0, 25, 30, 34, 35, 999] };
  ensureShardSave(mixed);
  assert.deepEqual(mixed.shardsFound, [0, 25, 30, 34]);
});
