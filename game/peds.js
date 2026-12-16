/* JERICA'S CITY V12 — PEDESTRIANS (JC-P4-00 Phase A, peds worker).
   Walking people on the streets + a plaza crowd for the full city.
   - ~40 walkers + 4 chatters (44 total): 3 walkers on a sidewalk loop
     around every district block, 3 more on the Diamond Downtown block
     loop, 4 on the plaza loop, 2 chatting pairs standing on the plaza.
   - Built with buildPerson() (the proven jadon-characters rig, same as
     Jerica/DAD) at 'crowd' quality, with deterministic varied looks:
     skin tones, hair styles/colors, eye colors, outfits, heights.
   - Sidewalk loops: rectangular loops around each 180x180 district
     block, exactly 12 m out from the avenue centerlines (roads are
     20 m wide, so 12 m puts the walk line on the sidewalk strip just
     off the road edge, never through a building). Plaza loop hugs the
     Diamond Downtown plaza edge, 2 m clear of the nearest walls
     (ARCADE east face x42, STUDIO west face x-44, HOTEL north face
     z-44, apartment east wall x42).
   - Walkers move 1-1.5 m/s, gentle turn at corners, realistic gait
     from game/gait.js (heel-toe ankle, counter-swing, idle breathing,
     blink, turn-in-place stepping) driven off the buildPerson pivots
     (no poseAvatar import: that lives in jerica-game.js, circular).
   - NO player collision: peds are walk-through by design. Adding a
     collider per ped could trap Jerica between peds; the player walks
     straight through them. (See NOTES.md.)
   - Performance: one shared material cache inside jadon-characters
     (same color = same material); 'crowd' quality geometry; update()
     does no per-frame allocation (precomputed segments, plain numbers).
   - Node-safe: no document/window access at all; init() never throws.
   Integration (see NOTES.md): the coordinator calls init(ctx) once;
   init self-registers update() via ctx.registerUpdate — do NOT register
   it a second time in the hook. $0. */
import { buildPerson } from '/lib/jadon/jadon-characters.js';
import { residentProfile, residentAppearance, dialogueFor, canGreet,
         GREET_RANGE, STEP_ASIDE_RANGE } from './residents.js';
import { idleVariety, applyIdleVariety, cornerPause, shouldPose } from './perfection.js';
import { gaitPose, turnStepPose, speedTo01, phaseRate, blinkAmount, applyGait } from './gait.js';

/* ---------------- shared city grid (Phase A, all workers agree) -------- */
export var ROAD_HALF = 10;        /* roads are 20 m wide */
export var SIDEWALK_OFFSET = 12;  /* ped walk line: 12 m from avenue centreline */
export var BLOCK_HALF = 88;       /* cell centre +/- 88 = the sidewalk loop */

export var DISTRICTS = [
  { name: 'Starlight Beach', cx: -200, cz: -400 },
  { name: 'Racing & Aviation', cx: 0, cz: -400 },
  { name: 'Transport Hub', cx: 200, cz: -400 },
  { name: 'Dreamland Park', cx: -200, cz: -200 },
  { name: 'Adventure Mountain', cx: 0, cz: -200 },
  { name: 'Enchanted Kingdom', cx: 200, cz: -200 },
  { name: 'Crystal Shopping', cx: -200, cz: 0 },
  { name: 'Diamond Downtown', cx: 0, cz: 0 },
  { name: 'Neon Entertainment', cx: 200, cz: 0 },
  { name: 'Rainbow Estates', cx: -200, cz: 200 },
  { name: 'Animal Paradise', cx: 0, cz: 200 },
  { name: 'Creative Arts', cx: 200, cz: 200 }
];

/* One sidewalk loop per district: rectangle around the block, corners in
   walking order (west edge south->north, north edge west->east, east
   edge north->south, south edge east->west). */
export var PED_LOOPS = DISTRICTS.map(function (d) {
  var h = BLOCK_HALF;
  return {
    district: d.name, cx: d.cx, cz: d.cz,
    corners: [
      [d.cx - h, d.cz + h], [d.cx - h, d.cz - h],
      [d.cx + h, d.cz - h], [d.cx + h, d.cz + h]
    ]
  };
});

/* Diamond Downtown plaza loop: hugs the 96x96 plaza edge, 2 m clear of
   the nearest walls (see header). Corners in walking order. */
export var PLAZA_LOOP = {
  district: 'Diamond Downtown plaza',
  corners: [[-46, 44], [-46, -46], [44, -46], [44, 44]]
};

/* Chatting pairs standing on the south plaza (open ground, clear of the
   cafe, bakery, spawn lane and both streets). a/b face each other. */
export var CHAT_SPOTS = [
  { a: [-14, 40], b: [-12.6, 41] },
  { a: [10, 42], b: [11.4, 43] }
];

export var PEDS_PER_BLOCK_LOOP = 3;
export var PEDS_PLAZA_LOOP = 4;
export var PED_CHAT_COUNT = 4;   /* 2 pairs */
export var PED_WALK_COUNT = 40;  /* 12 block loops x3 + plaza loop x4 */
export var PED_COUNT = 44;       /* walkers + chatters */

/* ---------------- deterministic variety (same seed, same person) -------- */
/* Look comes from residents.residentAppearance(seed): the named
   resident and their body always match, visit after visit. */
function pedSpec(seed) {
  var spec = residentAppearance(seed);
  spec.quality = 'crowd';
  return spec;
}

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- loop math (precomputed, no per-frame allocation) ------ */
function buildLoop(corners) {
  var segs = [];
  var total = 0;
  var i, x1, z1, x2, z2, dx, dz, len;
  for (i = 0; i < corners.length; i++) {
    x1 = corners[i][0]; z1 = corners[i][1];
    x2 = corners[(i + 1) % corners.length][0]; z2 = corners[(i + 1) % corners.length][1];
    dx = x2 - x1; dz = z2 - z1;
    len = Math.sqrt(dx * dx + dz * dz);
    segs.push({ x1: x1, z1: z1, dx: dx / len, dz: dz / len, len: len, start: total, heading: Math.atan2(dx, dz) });
    total += len;
  }
  return { corners: corners, segs: segs, total: total };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/* ---------------- live state -------------------------------------------- */
var state = null;

function makeWalker(scene, loop, seed, stagger) {
  var spec = pedSpec(seed);
  var group = buildPerson(spec);
  var pivots = group.userData.pivots || {};
  var hipY = pivots.hips ? pivots.hips.position.y : 0;
  /* deterministic stagger: spread walkers around the loop */
  var s = (stagger * loop.total) % loop.total;
  var seg = 0;
  while (seg < loop.segs.length - 1 && s >= loop.segs[seg].start + loop.segs[seg].len) seg++;
  var segS = s - loop.segs[seg].start;
  group.position.set(
    loop.segs[seg].x1 + loop.segs[seg].dx * segS,
    0,
    loop.segs[seg].z1 + loop.segs[seg].dz * segS
  );
  group.rotation.y = loop.segs[seg].heading;
  scene.add(group);
  var rng = mulberry32(seed * 31 + 7);
  return {
    group: group, pivots: pivots, hipY: hipY, loop: loop,
    seg: seg, segS: segS,
    speed: 1.0 + rng() * 0.5,          /* 1-1.5 m/s */
    phase: rng() * Math.PI * 2,
    heading: loop.segs[seg].heading,
    standing: false, seed: seed, profile: residentProfile(seed),
    pauseT: 0, lastGreetMs: 0, talkTurn: 0, dodgeX: 0, dodgeZ: 0,
    lap: 0, idleKind: 'corner'
  };
}

function makeChatter(scene, spot, seed, which) {
  var spec = pedSpec(seed);
  var group = buildPerson(spec);
  var pivots = group.userData.pivots || {};
  var p = which === 0 ? spot.a : spot.b;
  var q = which === 0 ? spot.b : spot.a;
  group.position.set(p[0], 0, p[1]);
  group.rotation.y = Math.atan2(q[0] - p[0], q[1] - p[1]);
  scene.add(group);
  return {
    group: group, pivots: pivots, hipY: pivots.hips ? pivots.hips.position.y : 0,
    loop: null, seg: 0, segS: 0, speed: 0, phase: 0,
    heading: group.rotation.y, standing: true, seed: seed, profile: residentProfile(seed),
    pauseT: 0, lastGreetMs: 0, talkTurn: 0, dodgeX: 0, dodgeZ: 0,
    lap: 0, idleKind: 'chat'
  };
}
/* V27 perf: greet range is a pure function of the cached profile, so
   compute it once per ped instead of rebuilding the profile (RNG +
   object) for all 44 residents every frame via reactionFor(). */
function cacheGreetRange(ped) {
  ped.greetRange = GREET_RANGE * (0.75 + ped.profile.friendliness * 0.5);
  return ped;
}

/* Realistic gait (mega 2026-12-16): shared game/gait.js math —
   heel-toe ankle roll, knee lift, counter arm swing with elbow
   pump, torso/hips counter-rotation, flight bob. Phase advances
   by ground speed (phaseRate) so feet plant instead of skating.
   Scratch poses are module-level: update() allocates nothing. */
var GAIT_SCRATCH = {};
var IDLE_SCRATCH = {}; /* V27 idle-variety scratch */
var TURN_SCRATCH = {};

function blink(ped, t) {
  var piv = ped.pivots;
  if (!piv.eyelidL && !piv.eyelidR) return;
  var k = 1 + blinkAmount(t, ped.seed) * 1.5;
  if (piv.eyelidL) piv.eyelidL.scale.y = (piv.eyelidL.userData.restScaleY || 0.78) * k;
  if (piv.eyelidR) piv.eyelidR.scale.y = (piv.eyelidR.userData.restScaleY || 0.78) * k;
}

function poseWalk(ped, dt, t) {
  ped.phase += phaseRate(ped.speed) * dt;
  var pose = gaitPose(ped.phase, speedTo01(ped.speed), t + ped.seed, GAIT_SCRATCH);
  applyGait(ped.pivots, pose, {
    hipY: ped.hipY, hipX: 0,
    headYawExtra: Math.sin(t * 0.3 + ped.seed * 1.7) * 0.08
  });
  blink(ped, t);
}

/* Idle: breathing + weight shift + look-around + blink. If the ped
   is turning in place (greet turn), feet shuffle via turnStepPose
   instead of statue-rotating. turnRate: rad/s of heading change. */
function poseIdle(ped, t, turnRate, variety) {
  var pose = gaitPose(0, 0, t + ped.seed, GAIT_SCRATCH);
  applyGait(ped.pivots, pose, {
    hipY: ped.hipY, hipX: 0,
    headYawExtra: Math.sin(t * 0.45 + ped.seed * 1.7) * 0.2
  });
  /* V27 idle variety: stretch / phone-check / wave / bounce / look,
     deterministic per seed so neighbours never sync up. */
  if (variety) applyIdleVariety(ped.pivots, idleVariety(ped.seed, t, IDLE_SCRATCH), t, ped.seed);
  if (turnRate) {
    var ts = turnStepPose(turnRate, t + ped.seed, TURN_SCRATCH);
    if (ts.active) {
      var piv = ped.pivots;
      if (piv.thighL) piv.thighL.rotation.x = ts.thighL;
      if (piv.thighR) piv.thighR.rotation.x = ts.thighR;
      if (piv.kneeL) piv.kneeL.rotation.x = ts.kneeL;
      if (piv.kneeR) piv.kneeR.rotation.x = ts.kneeR;
      if (piv.ankleL) piv.ankleL.rotation.x = ts.ankleL;
      if (piv.ankleR) piv.ankleR.rotation.x = ts.ankleR;
    }
  }
  blink(ped, t);
}

export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.G.scene) {
      try { console.warn('[peds] no scene in ctx, peds off'); } catch (e) { /* ignore */ }
      return null;
    }
    if (ctx.WORLD && typeof ctx.WORLD.half === 'number' && ctx.WORLD.half < 500) {
      try { console.warn('[peds] WORLD.half is ' + ctx.WORLD.half + ' (Phase A grid expects 500); loops still built on the shared grid'); } catch (e) { /* ignore */ }
    }
    var scene = ctx.G.scene;
    var loops = PED_LOOPS.map(function (l) { return buildLoop(l.corners); });
    var plaza = buildLoop(PLAZA_LOOP.corners);
    var peds = [];
    var seed = 1;
    var i, j;
    /* 3 walkers on every district block loop */
    for (i = 0; i < loops.length; i++) {
      for (j = 0; j < PEDS_PER_BLOCK_LOOP; j++) {
        peds.push(cacheGreetRange(makeWalker(scene, loops[i], seed++, (j + 0.5) / PEDS_PER_BLOCK_LOOP)));
      }
    }
    /* 4 walkers on the plaza loop */
    for (j = 0; j < PEDS_PLAZA_LOOP; j++) {
      peds.push(cacheGreetRange(makeWalker(scene, plaza, seed++, (j + 0.5) / PEDS_PLAZA_LOOP)));
    }
    /* 2 chatting pairs standing on the plaza */
    for (i = 0; i < CHAT_SPOTS.length; i++) {
      peds.push(cacheGreetRange(makeChatter(scene, CHAT_SPOTS[i], seed++, 0)));
      peds.push(cacheGreetRange(makeChatter(scene, CHAT_SPOTS[i], seed++, 1)));
    }
    state = { peds: peds, loops: loops, plaza: plaza, ctx: ctx, lastGlobalGreetMs: 0 };
    if (typeof ctx.registerUpdate === 'function') {
      try { ctx.registerUpdate(update); } catch (e) { /* hook registers instead */ }
    }
    return { update: update, getPeds: getPeds, count: peds.length };
  } catch (err) {
    try { console.warn('[peds] init failed (peds off, game plays on):', err && err.message ? err.message : err); } catch (e) { /* ignore */ }
    return null;
  }
}

export function getPeds() {
  return state ? state.peds : [];
}

export function update(dt, t) {
  if (!state) return;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  var peds = state.peds;
  var i, ped, loop, seg;
  var player = (state.ctx && state.ctx.G) ? state.ctx.G.player : null;
  var nowMs = Date.now();
  var pSpeed = player ? Math.sqrt((player.vx || 0) * (player.vx || 0) +
                                 (player.vz || 0) * (player.vz || 0)) : 0;
  var reduceMotion = false;
  try {
    reduceMotion = !!(state.ctx.a11y && state.ctx.a11y.get &&
                      state.ctx.a11y.get().reduceMotion);
  } catch (e) { reduceMotion = false; }
  for (i = 0; i < peds.length; i++) {
    ped = peds[i];
    /* Residents react to Jerica: greet (pause + face + line) in friendly
       range, step aside when she is about to walk through them. */
    var distSq = 0; /* no player known -> pose everyone (old behaviour) */
    if (player && isFinite(player.x) && isFinite(player.z)) {
      var dx = ped.group.position.x - player.x;
      var dz = ped.group.position.z - player.z;
      distSq = dx * dx + dz * dz;
      var dist = Math.sqrt(distSq);
      /* same rules as residents.reactionFor, on the cached greetRange */
      var dodgeRange = STEP_ASIDE_RANGE + Math.min(1.2, pSpeed * 0.18);
      var react = dist <= dodgeRange ? 'step-aside'
                : dist <= (ped.greetRange || GREET_RANGE) ? 'greet' : 'ignore';
      if (react === 'step-aside' && dist > 0.01) {
        ped.dodgeX = (dx / dist) * 0.9;
        ped.dodgeZ = (dz / dist) * 0.9;
        if (canGreet(nowMs, ped.lastGreetMs, state.lastGlobalGreetMs) && state.ctx.toast) {
          state.ctx.toast('💬 ' + ped.profile.name + ': "' + dialogueFor(ped.seed, 'startled', ped.talkTurn++) + '"', 2600);
          ped.lastGreetMs = nowMs; state.lastGlobalGreetMs = nowMs;
        }
      } else if (react === 'greet' && canGreet(nowMs, ped.lastGreetMs, state.lastGlobalGreetMs)) {
        ped.pauseT = 2.4; ped.idleKind = 'greet';
        ped.heading = Math.atan2(player.x - ped.group.position.x, player.z - ped.group.position.z);
        /* rotation eases in the pause branch (turn-in-place stepping) */
        if (state.ctx.toast) {
          var situation = (ped.talkTurn % 3 === 2) ? 'hint' : 'greet';
          state.ctx.toast('💬 ' + ped.profile.name + ' (' + ped.profile.role + '): "' + dialogueFor(ped.seed, situation, ped.talkTurn++) + '"', 3600);
        }
        ped.lastGreetMs = nowMs; state.lastGlobalGreetMs = nowMs;
      }
    }
    ped.dodgeX *= Math.max(0, 1 - 2.2 * dt);
    ped.dodgeZ *= Math.max(0, 1 - 2.2 * dt);
    /* V27 perf: gait posing is invisible beyond POSE_CULL_DIST, so far
       residents keep moving but skip pose/blink work entirely. */
    var pose = shouldPose(distSq);
    if (ped.pauseT > 0) {
      ped.pauseT -= dt;
      ped.group.position.x += ped.dodgeX * dt * 2;
      ped.group.position.z += ped.dodgeZ * dt * 2;
      var turnDiff = wrapAngle(ped.heading - ped.group.rotation.y);
      var turnStep = turnDiff * Math.min(1, 5 * dt);
      ped.group.rotation.y += turnStep;
      if (pose) poseIdle(ped, t || 0, dt > 0 ? turnStep / dt : 0,
                         !reduceMotion && ped.idleKind !== 'greet');
      continue;
    }
    if (ped.standing) {
      ped.group.position.x += ped.dodgeX * dt * 2;
      ped.group.position.z += ped.dodgeZ * dt * 2;
      if (pose) poseIdle(ped, t || 0, 0, !reduceMotion);
      continue;
    }
    loop = ped.loop;
    ped.segS += ped.speed * dt;
    while (ped.segS >= loop.segs[ped.seg].len) {
      ped.segS -= loop.segs[ped.seg].len;
      ped.seg = (ped.seg + 1) % loop.segs.length;
      if (ped.seg === 0) ped.lap++;
      /* V27 routine depth: sometimes stop at the corner to look
         around / stretch / check a phone instead of marching on. */
      if (!reduceMotion && ped.pauseT <= 0) {
        var cp = cornerPause(ped.seed, ped.lap, ped.seg);
        if (cp > 0) {
          ped.pauseT = cp; ped.idleKind = 'corner';
          ped.heading = loop.segs[ped.seg].heading;
        }
      }
    }
    seg = loop.segs[ped.seg];
    ped.group.position.set(
      seg.x1 + seg.dx * ped.segS + ped.dodgeX,
      0,
      seg.z1 + seg.dz * ped.segS + ped.dodgeZ
    );
    /* gentle turn toward the segment heading */
    var diff = wrapAngle(seg.heading - ped.heading);
    ped.heading += diff * Math.min(1, 4 * dt);
    ped.group.rotation.y = ped.heading;
    if (pose) poseWalk(ped, dt, t || 0);
    else ped.phase += phaseRate(ped.speed) * dt; /* keep feet in sync on return */
  }
}
