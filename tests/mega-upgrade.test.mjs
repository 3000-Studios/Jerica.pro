// Headless tests for the MEGA UPGRADE (game/mega.js): sister-city
// handoff/arrival, destructible town + builder state machine, CoD
// ADS hold/toggle spec, and init(ctx) with a stub ctx (no THREE /
// DOM — visuals are guarded off, logic runs).
// Run: node --test tests/mega-upgrade.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXITS, DECK, exitAt, nearExit, handoffUrl, parseArrival,
  arrivalSpawn, arrivalVelocity,
  DAMAGE, BUST_FRAC, MAX_DAMAGED, REPAIR_RATE, CREW_TRAVEL_S,
  PATCH_DELAY_S, STRUCTURE_TARGET, impactDamage,
  selectDestructibles, createDamageSystem, rayHitStructure,
  ensureMegaSave, builderWalkPose,
  ADS_TIME, createAdsState, adsStep, adsFov, adsFovMul, adsSens,
  init
} from '../game/mega.js';

/* ---------------- fixtures ---------------- */
var WORLD_BUILDINGS = [
  { x: 0, z: -34, w: 26, d: 16, h: 58, color: '#ff7fd4', sign: 'JERICA TOWER', style: 'glass' },
  { x: -24, z: -20, w: 16, d: 14, h: 26, color: '#b78cff', sign: 'DIAMOND', style: 'glass' },
  { x: -26, z: 14, w: 14, d: 12, h: 12, color: '#ff9ecf', sign: 'BOUTIQUE', style: 'brick' },
  { x: 28, z: -18, w: 14, d: 14, h: 18, color: '#7fd4ff', sign: 'CRYSTAL', style: 'glass' },
  { x: -28, z: -40, w: 14, d: 12, h: 22, color: '#c9a0ff', sign: 'PLAZA', style: 'stone' },
  { x: -28, z: 26, w: 16, d: 12, h: 14, color: '#ff8fb0', sign: 'BAKERY', style: 'brick' },
  { x: 36, z: 2, w: 12, d: 16, h: 20, color: '#9fd4ff', sign: 'ARCADE', style: 'stucco' },
  { x: -38, z: -4, w: 12, d: 14, h: 16, color: '#ffb3d9', sign: 'STUDIO', style: 'wood' },
  { x: 30, z: -38, w: 14, d: 12, h: 24, color: '#d4a0ff', sign: 'HOTEL', style: 'stone' }
];
function fakeDistricts() {
  var out = [];
  var centres = [[-200, -400], [0, -400], [200, -400], [-200, -200],
                 [0, -200], [200, -200], [-200, 0], [200, 0],
                 [-200, 200], [0, 200], [200, 200]];
  centres.forEach(function (c, di) {
    var buildings = [];
    for (var i = 0; i < 12; i++) {
      buildings.push({ dx: -60 + (i % 4) * 40, dz: -63 + Math.floor(i / 4) * 63,
                       w: 18, d: 14, h: 14, sign: 'SHOP ' + di + '-' + i });
    }
    out.push({ id: 'dist' + di, cx: c[0], cz: c[1], buildings: buildings });
  });
  return out;
}
function stubCtx(over) {
  var updates = [], toasts = [];
  var ctx = {
    THREE: null,
    G: {
      scene: null, camera: null, jerica: null,
      player: { x: 0, z: 24, y: 0, vy: 0, vx: 0, vz: 0, heading: Math.PI },
      cam: { yaw: Math.PI, pitch: 0.32, dist: 6.5 },
      input: { mode: 'walk', state: { aimHeld: false } },
      colliders: [], solidMeshes: [], moduleUpdates: updates
    },
    WORLD: { half: 500, buildings: WORLD_BUILDINGS },
    districts: fakeDistricts(),
    save: {},
    persist: function () { ctx._persisted = (ctx._persisted || 0) + 1; },
    toast: function (m) { toasts.push(m); },
    setObjective: function (t) { ctx._objective = t; },
    registerUpdate: function (fn) { updates.push(fn); },
    modules: {}
  };
  Object.assign(ctx, over || {});
  ctx._updates = updates; ctx._toasts = toasts;
  return ctx;
}

/* ---------------- exits / decks ---------------- */
test('mega exits: east Jadon, west Dad Town, canonical URLs', () => {
  assert.equal(EXITS.length, 2);
  assert.equal(EXITS[0].id, 'jadon');
  assert.equal(EXITS[0].dir, 1);
  assert.equal(EXITS[0].url, 'https://jadon.pro/city/');
  assert.equal(EXITS[1].id, 'dad-town');
  assert.equal(EXITS[1].dir, -1);
  assert.equal(EXITS[1].url, 'https://dad-town.pages.dev/dad-town/');
  assert.equal(DECK.z, 100, 'Rainbow Rd line');
  assert.ok(DECK.trigger < 500, 'trigger before the ±500 core clamp');
  assert.ok(DECK.deckTo <= 498 && DECK.deckFrom >= 420, 'deck at city edge');
});

test('mega exitAt: trigger only past |x|>492 inside the deck z-band', () => {
  assert.equal(exitAt(493, 100).id, 'jadon');
  assert.equal(exitAt(500, 107.5).id, 'jadon', 'band edge inclusive');
  assert.equal(exitAt(492, 100), null, 'not yet past the line');
  assert.equal(exitAt(470, 100), null, 'arrival spawn must not re-trigger');
  assert.equal(exitAt(495, 120), null, 'off the deck band');
  assert.equal(exitAt(495, 80), null);
  assert.equal(exitAt(-493, 100).id, 'dad-town');
  assert.equal(exitAt(-492, 100), null);
  assert.equal(exitAt(NaN, 100), null);
  assert.equal(exitAt(495, NaN), null);
});

test('mega nearExit: approach zone only, correct side', () => {
  assert.equal(nearExit(350, 100).id, 'jadon');
  assert.equal(nearExit(-350, 100).id, 'dad-town');
  assert.equal(nearExit(200, 100), null, 'too far in');
  assert.equal(nearExit(495, 100), null, 'past trigger is exitAt territory');
  assert.equal(nearExit(350, 140), null, 'off band');
});

/* ---------------- handoff / arrival ---------------- */
test('mega handoffUrl: canonical ?from=jerica, vehicle/speed rules', () => {
  assert.equal(handoffUrl('jadon', { inVehicle: true, speed: 24 }),
    'https://jadon.pro/city/?from=jerica&vehicle=truck&speed=24');
  assert.equal(handoffUrl('jadon', { inVehicle: false, speed: 5 }),
    'https://jadon.pro/city/?from=jerica&speed=5', 'no vehicle param on foot');
  assert.equal(handoffUrl('dad-town', { inVehicle: true, speed: 0 }),
    'https://dad-town.pages.dev/dad-town/?from=jerica&vehicle=truck',
    'speed omitted when stopped');
  assert.equal(handoffUrl('jadon', {}), 'https://jadon.pro/city/?from=jerica');
  assert.equal(handoffUrl('jadon', { speed: 999 }),
    'https://jadon.pro/city/?from=jerica&speed=40', 'speed clamped');
  assert.equal(handoffUrl('jadon', { speed: -12 }),
    'https://jadon.pro/city/?from=jerica&speed=12', 'reverse speed is magnitude');
  assert.equal(handoffUrl('nowhere', {}), null);
  assert.equal(handoffUrl(EXITS[0], { inVehicle: true, speed: 10 }),
    'https://jadon.pro/city/?from=jerica&vehicle=truck&speed=10', 'exit object accepted');
});

test('mega parseArrival: canonical, legacy, dadtown spelling, junk', () => {
  assert.deepEqual(parseArrival('?from=jadon&vehicle=truck&speed=24'),
    { from: 'jadon', inVehicle: true, speed: 24, legacy: false });
  assert.deepEqual(parseArrival('?play=1&from=dad-town&speed=7'),
    { from: 'dad-town', inVehicle: false, speed: 7, legacy: false });
  assert.deepEqual(parseArrival('?from=dadtown&vehicle=truck'),
    { from: 'dad-town', inVehicle: true, speed: 0, legacy: false });
  assert.deepEqual(parseArrival('?arrive=jerica&veh=1&speed=18'),
    { from: 'jadon', inVehicle: true, speed: 18, legacy: true },
    'legacy arrive=jerica means in from Jadon (east deck)');
  assert.deepEqual(parseArrival('?arrive=jerica'),
    { from: 'jadon', inVehicle: false, speed: 0, legacy: true });
  assert.equal(parseArrival('?from=jerica&vehicle=truck').from, null, 'self-handoff ignored');
  assert.equal(parseArrival('?play=1').from, null);
  assert.equal(parseArrival('').from, null);
  assert.equal(parseArrival(null).from, null);
  assert.equal(parseArrival('?from=jadon&speed=999').speed, 40, 'speed clamped');
  assert.equal(parseArrival('?from=jadon&veh=0').inVehicle, false);
});

test('mega arrivalSpawn: matching deck, right lane, heading into town', () => {
  var e = arrivalSpawn('jadon');
  assert.equal(e.road, 'east');
  assert.ok(e.x > DECK.deckFrom && e.x < DECK.trigger, 'on deck, before trigger');
  assert.equal(e.heading, -Math.PI / 2, 'westbound into town');
  assert.equal(e.camYaw, e.heading);
  assert.ok(Math.abs(e.z - DECK.z) <= DECK.halfWidth, 'inside deck band');
  assert.equal(exitAt(e.x, e.z), null, 'spawn never instantly re-travels');
  var w = arrivalSpawn('dad-town');
  assert.equal(w.road, 'west');
  assert.ok(w.x < -DECK.deckFrom && w.x > -DECK.trigger);
  assert.equal(w.heading, Math.PI / 2, 'eastbound into town');
  assert.equal(exitAt(w.x, w.z), null);
  assert.equal(arrivalSpawn('dadtown').road, 'west');
  assert.equal(arrivalSpawn('jerica'), null);
  assert.equal(arrivalSpawn(null), null);
  /* forward vector from heading really points into town */
  assert.ok(Math.sin(e.heading) < 0, 'east-deck arrival moves -x');
  assert.ok(Math.sin(w.heading) > 0, 'west-deck arrival moves +x');
});

test('mega arrivalVelocity: carry speed, foot cap at sprint', () => {
  var v = arrivalVelocity('jadon', 24, true);
  assert.ok(v.vx < 0 && Math.abs(v.vz) < 1e-9, 'westbound carry');
  assert.equal(v.speed, 24);
  var foot = arrivalVelocity('dad-town', 24, false);
  assert.equal(foot.speed, 8.6, 'foot carry caps at sprint speed');
  assert.ok(foot.vx > 0);
  assert.equal(arrivalVelocity('jadon', 0, true).speed, 0);
  assert.equal(arrivalVelocity('nope', 10, true), null);
});

/* ---------------- ADS spec ---------------- */
test('mega ADS: hold is default — on only while held + allowed', () => {
  var st = createAdsState();
  assert.equal(st.toggle, false, 'hold by default');
  var r = adsStep(st, true, true, 0.1, 1.6);
  r = adsStep(st, true, true, 0.1, 1.6);
  assert.equal(r.on, true);
  assert.equal(r.k, 1, 'full ADS within ADS_TIME of frames');
  assert.equal(r.firstPerson, true);
  r = adsStep(st, false, true, 0.1, 1.6);
  r = adsStep(st, false, true, 0.1, 1.6);
  assert.equal(r.on, false, 'release lowers sights in hold mode');
  assert.equal(r.k, 0);
  r = adsStep(st, true, false, ADS_TIME, 1.6);
  assert.equal(r.on, false, 'not allowed (driving/cutscene) blocks ADS');
});

test('mega ADS: toggle flips on press edge only, persists across release', () => {
  var st = createAdsState({ toggle: true });
  assert.equal(adsStep(st, true, true, 0.016, 1.6).on, true, 'tap on');
  assert.equal(adsStep(st, true, true, 0.016, 1.6).on, true, 'still held: no re-flip');
  assert.equal(adsStep(st, false, true, 0.016, 1.6).on, true, 'released: stays aimed');
  assert.equal(adsStep(st, true, true, 0.016, 1.6).on, false, 'second tap lowers');
  assert.equal(adsStep(st, false, true, 0.016, 1.6).on, false);
  adsStep(st, true, true, 0.016, 1.6);
  assert.equal(st.on, true);
  assert.equal(adsStep(st, false, false, 0.016, 1.6).on, false,
    'entering a vehicle / cutscene force-lowers toggle ADS');
});

test('mega ADS: ease, FOV and sensitivity math', () => {
  var st = createAdsState();
  var r = adsStep(st, true, true, ADS_TIME / 2, 2);
  assert.ok(Math.abs(r.k - 0.5) < 1e-9, 'half time = half ease');
  assert.equal(adsFov(64, 1.6, 0), 64, 'hip FOV untouched');
  assert.equal(adsFov(64, 1.6, 1), 40, 'full ADS FOV = base/zoom (weapons.js math)');
  assert.ok(adsFov(64, 4, 1) < adsFov(64, 1.3, 1), 'sniper zooms deepest');
  assert.equal(adsFovMul(1, 1), 1, 'zoom 1 = no change');
  assert.equal(adsSens(1.6, 0), 1, 'hip sensitivity untouched');
  assert.ok(Math.abs(adsSens(1.6, 1) - 0.55 / 1.6) < 1e-9, 'ADS sens = 0.55/zoom');
  assert.ok(adsSens(4, 1) < adsSens(1.3, 1), 'more zoom = slower look');
  assert.equal(adsFov(NaN, NaN, NaN), 64, 'junk input is safe');
});

/* ---------------- destructible selection ---------------- */
test('mega selectDestructibles: 36 structures, stable unique ids', () => {
  var list = selectDestructibles(WORLD_BUILDINGS, fakeDistricts(), STRUCTURE_TARGET);
  assert.equal(list.length, 36);
  var ids = new Set(list.map((s) => s.id));
  assert.equal(ids.size, 36, 'ids unique');
  assert.ok(list.some((s) => s.id.startsWith('downtown:jerica-tower@')),
    'downtown WORLD.buildings included');
  assert.equal(list.filter((s) => s.id.startsWith('downtown:')).length, 9,
    'all 9 downtown solids included');
  var again = selectDestructibles(WORLD_BUILDINGS, fakeDistricts(), STRUCTURE_TARGET);
  assert.deepEqual(again.map((s) => s.id), list.map((s) => s.id),
    'selection deterministic (save ids stable)');
  for (const s of list) {
    assert.equal(s.maxHp, 100);
    assert.ok(s.hw > 0 && s.hd > 0 && s.h >= 3);
    assert.ok(Math.abs(s.x) <= 500 && Math.abs(s.z) <= 500);
  }
});

test('mega selectDestructibles: degrades without districts / junk', () => {
  assert.equal(selectDestructibles(WORLD_BUILDINGS, [], 36).length, 9);
  assert.equal(selectDestructibles([], [], 36).length, 0);
  assert.equal(selectDestructibles(null, null).length, 0);
  assert.equal(selectDestructibles(WORLD_BUILDINGS, fakeDistricts(), 5).length, 9,
    'downtown always included even past a small target');
});

/* ---------------- damage state machine ---------------- */
function freshSystem(n) {
  var structs = [];
  for (var i = 0; i < (n || 20); i++) {
    structs.push({ id: 's' + i, x: i * 40, z: 0, hw: 5, hd: 5, h: 12,
                   name: 'Shop ' + i, maxHp: 100 });
  }
  return createDamageSystem(structs);
}

function tickFor(sys, secs) { for (var t = 0; t < secs; t += 0.25) sys.tick(0.25); }

test('mega damage: thresholds — damaged, busted at <=40%, never below 0', () => {
  var sys = freshSystem();
  var s = sys.damageBuilding('s0', 10, 'paint');
  assert.equal(s.hp, 90);
  assert.equal(s.state, 'damaged');
  s = sys.damageBuilding('s0', 49, 'grenade');
  assert.equal(s.hp, 41);
  assert.equal(s.state, 'damaged', '41% is not busted yet');
  s = sys.damageBuilding('s0', 1, 'paint');
  assert.equal(s.hp, 40);
  assert.equal(s.state, 'busted', 'dispatch at exactly 40%');
  var evs = sys.drainEvents().map((e) => e.type);
  assert.deepEqual(evs, ['damaged', 'busted']);
  s = sys.damageBuilding('s0', 999, 'grenade');
  assert.equal(s.hp, 0, 'hp floors at 0 — never collapse');
  assert.equal(sys.damageBuilding('nope', 10), null);
  assert.equal(sys.damageBuilding('s1', 0), null, 'zero damage is a no-op');
  assert.equal(sys.byId('s1').state, 'ok');
});

test('mega damage: kind defaults + impact scaling', () => {
  var sys = freshSystem();
  assert.equal(sys.damageBuilding('s0', null, 'paint').hp, 100 - DAMAGE.paint);
  assert.equal(sys.damageBuilding('s1', null, 'melee').hp, 100 - DAMAGE.melee);
  assert.equal(sys.damageBuilding('s2', null, 'grenade').hp, 100 - DAMAGE.grenade);
  assert.equal(impactDamage(0), 0);
  assert.equal(impactDamage(4.9), 0, 'nudge speed does nothing');
  assert.ok(impactDamage(10) > impactDamage(6), 'faster = more damage');
  assert.equal(impactDamage(100), 45, 'capped: one crash cannot bust from full');
  assert.ok(100 - impactDamage(100) > 100 * BUST_FRAC);
  assert.equal(impactDamage(NaN), 0);
});

test('mega damage: cap of 14 simultaneously damaged', () => {
  var sys = freshSystem(20);
  for (var i = 0; i < MAX_DAMAGED; i++) sys.damageBuilding('s' + i, 5, 'paint');
  assert.equal(sys.damagedCount(), MAX_DAMAGED);
  assert.equal(sys.damageBuilding('s14', 5, 'paint'), null, '15th fresh structure refused');
  assert.equal(sys.byId('s14').hp, 100);
  assert.ok(sys.drainEvents().some((e) => e.type === 'cap'));
  assert.ok(sys.damageBuilding('s0', 5, 'paint'), 'already-damaged can take more');
  /* repair one fully -> a slot frees up */
  sys.damageBuilding('s1', 80, 'grenade');
  for (var t = 0; t < 90; t += 0.5) sys.tick(0.5);
  assert.ok(sys.damagedCount() < MAX_DAMAGED, 'crew cleared the backlog');
  assert.ok(sys.damageBuilding('s14', 5, 'paint'), 'fresh damage allowed again');
});

test('mega builders: busted -> crew travel -> repair -> repaired event', () => {
  var sys = freshSystem();
  sys.damageBuilding('s0', 60, 'grenade'); /* hp 40, busted */
  sys.drainEvents();
  tickFor(sys, CREW_TRAVEL_S - 0.25);
  assert.equal(sys.byId('s0').state, 'busted', 'crew still travelling');
  assert.equal(sys.byId('s0').hp, 40, 'no repair before crew arrives');
  sys.tick(0.5);
  assert.equal(sys.byId('s0').state, 'repairing');
  assert.deepEqual(sys.drainEvents().map((e) => e.type), ['crewArrived']);
  var hpBefore = sys.byId('s0').hp;
  sys.tick(1);
  assert.ok(Math.abs(sys.byId('s0').hp - (hpBefore + REPAIR_RATE)) < 1e-9,
    'repair rate hp/s');
  /* 40 -> 100 at REPAIR_RATE must land in the 20-40 s window */
  var secs = 60 / REPAIR_RATE;
  assert.ok(secs >= 20 && secs <= 40, 'full repair ' + secs + 's in spec window');
  for (var t = 0; t < 40; t += 0.5) sys.tick(0.5);
  var s = sys.byId('s0');
  assert.equal(s.hp, 100);
  assert.equal(s.state, 'ok');
  assert.equal(s.splats.length, 0, 'splats cleaned');
  assert.deepEqual(sys.drainEvents().map((e) => e.type), ['repaired']);
});

test('mega builders: light damage patched after the patch delay', () => {
  var sys = freshSystem();
  sys.damageBuilding('s0', 12, 'paint');
  sys.drainEvents();
  tickFor(sys, PATCH_DELAY_S - 1);
  assert.equal(sys.byId('s0').state, 'damaged', 'no crew yet for light damage');
  tickFor(sys, 1.25);
  assert.equal(sys.byId('s0').state, 'repairing');
  for (var t = 0; t < 20; t += 0.5) sys.tick(0.5);
  assert.equal(sys.byId('s0').hp, 100);
  assert.equal(sys.byId('s0').state, 'ok');
});

test('mega damage: hitAt / vehicleHit / meleeHit proximity', () => {
  var sys = freshSystem();
  var s = sys.hitAt(0, 1.4, 6, 'paint'); /* 1 m off s0's south face */
  assert.equal(s.id, 's0');
  assert.equal(sys.hitAt(20, 1.4, 30, 'paint'), null, 'open street hits nothing');
  assert.equal(sys.vehicleHit(40, 6, 3), null, 'slow nudge: no vehicle damage');
  var v = sys.vehicleHit(40, 6, 14);
  assert.equal(v.id, 's1');
  assert.ok(v.hp < 100 - 15, 'fast impact dents hard, hp=' + v.hp);
  var m = sys.meleeHit(80, 7.5, Math.PI); /* facing -z toward s2 face */
  assert.equal(m.id, 's2');
  assert.equal(m.hp, 100 - DAMAGE.melee);
  assert.equal(sys.meleeHit(80, 20, Math.PI), null, 'too far to punch a building');
});

test('mega damage: save round-trip (serialize/restore), junk safe', () => {
  var sys = freshSystem();
  sys.damageBuilding('s0', 65, 'grenade');
  sys.damageBuilding('s3', 10, 'paint');
  var saved = sys.serialize();
  assert.deepEqual(Object.keys(saved).sort(), ['s0', 's3'],
    'only damaged structures serialize');
  assert.equal(saved.s0, 35);
  var sys2 = freshSystem();
  assert.equal(sys2.restore(saved), 2);
  assert.equal(sys2.byId('s0').hp, 35);
  assert.equal(sys2.byId('s0').state, 'busted', 'restored busted re-dispatches crew');
  assert.equal(sys2.byId('s3').state, 'damaged');
  assert.equal(sys2.byId('s1').state, 'ok');
  assert.deepEqual(sys2.serialize(), saved, 'round-trip stable');
  var sys3 = freshSystem();
  sys3.restore({ s0: 'junk', ghost: 10, s1: 9999, s2: -50 });
  assert.equal(sys3.byId('s0').hp, 100, 'junk hp ignored to full');
  assert.equal(sys3.byId('s1').hp, 100, 'over-max clamped');
  assert.equal(sys3.byId('s2').hp, 0, 'negative clamped to 0');
  assert.equal(sys3.restore(null), 0);
});

test('mega rayHitStructure: aim-line AABB raycast', () => {
  var structs = selectDestructibles(WORLD_BUILDINGS, [], 36);
  var hit = rayHitStructure(0, 24, 0, -1, structs, 90); /* plaza -> tower */
  assert.ok(hit && hit.structure.name === 'JERICA TOWER', 'north ray hits tower');
  assert.ok(hit.dist > 40 && hit.dist < 60, 'dist to tower face ~50, got ' + hit.dist);
  assert.equal(rayHitStructure(0, 24, 0, -1, structs, 20), null, 'range respected');
  assert.equal(rayHitStructure(0, 24, 0, 1, structs, 15), null, 'south is open plaza');
  assert.equal(rayHitStructure(0, 24, 0, 0, structs, 90), null, 'zero dir safe');
  assert.equal(rayHitStructure(NaN, 0, 0, -1, structs, 90), null);
});

test('mega ensureMegaSave: additive, repairs junk, keeps other fields', () => {
  var save = { coins: 42, x: 1 };
  var m = ensureMegaSave(save);
  assert.deepEqual(m, { damage: {}, adsToggle: false });
  assert.equal(save.coins, 42, 'other fields untouched');
  save.mega = { damage: { a: 50 }, adsToggle: true, extra: 1 };
  assert.equal(ensureMegaSave(save).adsToggle, true, 'existing values kept');
  assert.equal(ensureMegaSave(save).extra, 1);
  save.mega = 'junk';
  assert.deepEqual(ensureMegaSave(save), { damage: {}, adsToggle: false });
  assert.deepEqual(ensureMegaSave(null), { damage: {}, adsToggle: false });
});

test('mega builderWalkPose: swing opposes, idle is still', () => {
  var p = builderWalkPose(Math.PI / 2, 0.55);
  assert.ok(p.thighL > 0 && p.thighR < 0, 'legs oppose');
  assert.ok(p.shoulderL < 0 && p.shoulderR > 0, 'arms counter-swing');
  var idle = builderWalkPose(1.2, 0);
  assert.equal(idle.thighL, 0);
  assert.equal(idle.bob, 0);
});

/* ---------------- init(ctx) headless ---------------- */
test('mega init: api surface, ctx.mega + modules.mega, update registered', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '?play=1' });
  assert.equal(ctx.mega, api);
  assert.equal(ctx.modules.mega, api);
  assert.equal(ctx._updates.length, 1);
  assert.equal(api.structures().length, 36);
  assert.equal(api.damagedCount(), 0);
  assert.equal(api.adsToggle, false, 'hold default');
  assert.equal(api.arrived, null);
  assert.deepEqual(ctx.save.mega, { damage: {}, adsToggle: false },
    'additive save created');
  api.update(0.016); /* must not throw headless */
});

test('mega init: damage persists to save.mega.damage + toast on bust', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '' });
  var id = api.structures()[0].id;
  var r = api.damageBuilding(id, 65, 'grenade');
  assert.equal(r.hp, 35);
  assert.equal(r.state, 'busted');
  assert.equal(ctx.save.mega.damage[id], 35, 'persisted hp map');
  assert.ok(ctx._persisted >= 1);
  assert.ok(ctx._toasts.some((t) => t.includes('builder crew')),
    'dispatch toast: ' + ctx._toasts.join(' | '));
  /* a fresh init on the same save restores the damage */
  var ctx2 = stubCtx({ save: ctx.save });
  var api2 = init(ctx2, { search: '' });
  assert.equal(api2.damagedCount(), 1);
  assert.equal(api2.structures().find((s) => s.id === id).state, 'busted');
});

test('mega init: ADS toggle setting persists + settings row flips it', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '' });
  var rows = api.settingsRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].value, 'Hold');
  assert.equal(rows[0].onToggle(), 'Toggle (tap)');
  assert.equal(api.adsToggle, true);
  assert.equal(ctx.save.mega.adsToggle, true, 'persisted');
  assert.equal(api.settingsRows()[0].value, 'Toggle (tap)');
  api.setAdsToggle(false);
  assert.equal(ctx.save.mega.adsToggle, false);
  /* restored on next boot */
  ctx.save.mega.adsToggle = true;
  var api2 = init(stubCtx({ save: ctx.save }), { search: '' });
  assert.equal(api2.adsToggle, true);
});

test('mega init: ADS live state follows aimHeld (hold + toggle)', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '' });
  ctx.G.input.state.aimHeld = true;
  api.update(0.016);
  assert.equal(api.adsOn(), true, 'hold: aimed while held');
  ctx.G.input.state.aimHeld = false;
  api.update(0.016);
  assert.equal(api.adsOn(), false, 'hold: released');
  api.setAdsToggle(true);
  ctx.G.input.state.aimHeld = true;
  api.update(0.016);
  ctx.G.input.state.aimHeld = false;
  api.update(0.016);
  assert.equal(api.adsOn(), true, 'toggle: stays aimed after release');
  ctx.G.input.mode = 'drive';
  api.update(0.016);
  assert.equal(api.adsOn(), false, 'driving force-lowers ADS');
});

test('mega init: arrival from Jadon spawns on east deck carrying speed', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '?from=jadon&vehicle=truck&speed=24' });
  var p = ctx.G.player;
  assert.equal(api.arrived.from, 'jadon');
  assert.equal(api.arrived.inVehicle, true);
  assert.equal(p.x, 470);
  assert.equal(p.heading, -Math.PI / 2);
  assert.equal(ctx.G.cam.yaw, -Math.PI / 2);
  assert.ok(p.vx < -20, 'carrying driving speed westbound, vx=' + p.vx);
  assert.ok(ctx._toasts.some((t) => t.includes('Welcome to Jerica')),
    'welcome toast');
  api.update(0.016);
  assert.equal(api.isTravelling(), false, 'arrival does not bounce back out');
});

test('mega init: legacy arrival + Dad Town arrival on foot', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '?arrive=jerica&veh=1&speed=18' });
  assert.equal(api.arrived.from, 'jadon');
  assert.equal(ctx.G.player.x, 470);
  var ctx2 = stubCtx();
  var api2 = init(ctx2, { search: '?from=dad-town&speed=30' });
  assert.equal(ctx2.G.player.x, -470);
  assert.equal(ctx2.G.player.heading, Math.PI / 2);
  assert.ok(ctx2.G.player.vx <= 8.6, 'foot carry capped, vx=' + ctx2.G.player.vx);
  assert.equal(api2.arrived.inVehicle, false);
});

test('mega init: driving past trigger fades + navigates canonical URL', () => {
  var ctx = stubCtx();
  var nav = [], timers = [];
  var api = init(ctx, {
    search: '?play=1',
    navigate: function (u) { nav.push(u); },
    setTimeout: function (fn, ms) { timers.push([fn, ms]); return timers.length; }
  });
  var p = ctx.G.player;
  ctx.G.input.mode = 'drive';
  p.x = 488; p.z = 100; p.vx = 20;
  api.update(0.016);
  assert.equal(api.isTravelling(), false, 'not yet at the line');
  p.x = 494;
  api.update(0.016);
  assert.equal(api.isTravelling(), true);
  assert.ok(api.travelUrl().startsWith('https://jadon.pro/city/?from=jerica&vehicle=truck'),
    'canonical driving handoff: ' + api.travelUrl());
  timers.forEach(function (t) { t[0](); });
  assert.deepEqual(nav, [api.travelUrl()], 'navigated once after fade');
  api.update(0.016);
  assert.equal(nav.length, 1, 'no double travel');
});

test('mega init: walking the west deck travels on foot (no vehicle param)', () => {
  var ctx = stubCtx();
  var nav = [], timers = [];
  var api = init(ctx, {
    search: '',
    navigate: function (u) { nav.push(u); },
    setTimeout: function (fn) { timers.push(fn); return 1; }
  });
  var p = ctx.G.player;
  p.x = -494; p.z = 100; p.vx = -4;
  api.update(0.016);
  assert.equal(api.isTravelling(), true);
  assert.ok(api.travelUrl().startsWith('https://dad-town.pages.dev/dad-town/?from=jerica'),
    api.travelUrl());
  assert.ok(!api.travelUrl().includes('vehicle'), 'on foot: no vehicle param');
});

test('mega init: paint hook wraps tryShot and damages the aimed building', () => {
  var ctx = stubCtx();
  var shots = 0;
  ctx.weapons = {
    tryShot: function () {
      shots++;
      return { id: 'marker', pellets: 1, range: 90, spread: 0.01 };
    }
  };
  ctx.modules.weapons = ctx.weapons;
  var api = init(ctx, { search: '' });
  ctx.G.player.x = 0; ctx.G.player.z = 24; ctx.G.cam.yaw = Math.PI; /* aim -z at tower */
  var shot = ctx.weapons.tryShot();
  assert.equal(shots, 1, 'original tryShot still runs');
  assert.equal(shot.id, 'marker', 'shot params pass through untouched');
  var tower = api.structures().find((s) => s.name === 'JERICA TOWER');
  assert.equal(tower.hp, 100 - DAMAGE.paint, 'paint splat damaged the tower');
  /* vetoed shot (null) does no damage */
  ctx.weapons.tryShot = ctx.weapons.tryShot; /* wrapped fn kept */
  var api2ctx = stubCtx();
  api2ctx.weapons = { tryShot: function () { return null; } };
  var api2 = init(api2ctx, { search: '' });
  assert.equal(api2ctx.weapons.tryShot(), null);
  assert.equal(api2.damagedCount(), 0);
});

test('mega init: melee edge next to a facade dents it', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '' });
  var p = ctx.G.player;
  /* BOUTIQUE at (-26,14) w14 d12: south face z=20; stand south, face -z */
  p.x = -26; p.z = 21.6; p.heading = Math.PI;
  ctx.G.input.state.punch = true;
  api.update(0.016);
  var b = api.structures().find((s) => s.name === 'BOUTIQUE');
  assert.equal(b.hp, 100 - DAMAGE.melee);
});

test('mega init: vehicle impact — speed collapse beside a building', () => {
  var ctx = stubCtx();
  var api = init(ctx, { search: '' });
  var p = ctx.G.player;
  ctx.G.input.mode = 'drive';
  /* ARCADE at (36,2) w12 d16: south face z=10. Drive north into it:
     frames move the pinned player, then the wall eats the speed. */
  p.x = 36; p.z = 20;
  api.update(0.016);
  for (var i = 0; i < 16; i++) { p.z -= 0.45; api.update(0.016); } /* ~28 m/s approach */
  var before = api.structures().find((s) => s.name === 'ARCADE').hp;
  p.z -= 0.02; api.update(0.016);          /* wall: displacement collapses */
  api.update(0.016);
  var after = api.structures().find((s) => s.name === 'ARCADE').hp;
  assert.ok(after < before, 'impact damaged ARCADE ' + before + ' -> ' + after);
});

test('mega init: junk ctx never throws', () => {
  assert.ok(init({}, { search: '' }));
  assert.ok(init(null, { search: '?from=jadon&vehicle=truck&speed=9' }));
  var api = init({ G: {}, save: null, modules: null }, { search: '' });
  api.update(0.016);
  assert.equal(api.structures().length, 0);
  assert.equal(api.damageBuilding('x', 5), null);
});
