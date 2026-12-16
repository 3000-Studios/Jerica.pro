/* TURBO JEEP — Jerica's signature ride (JC-BUILD T2), built to the
   jerica/turbo-jeep.md spec: classic open-top Jeep, roll bars, off-road
   tires, speaker wall, turbo. Procedural geometry (no model file),
   following dad.js's truck build pattern (front = +Z here so the Jeep
   heading matches the character heading convention atan2(vx, vz)).

   Player-drivable: walk up + press E / tap USE to hop in, E again to
   hop out (parked position persists in save.jeep). Driving uses the
   game's unified input: W/S or the touch stick = throttle, A/D =
   steer, and the input lib's DRIVE mode is engaged while driving, so
   touch GAS/BRAKE pedals work too (they fold into moveY). Shift =
   TURBO boost (flame + 'car' SFX hook). Space = handbrake in drive
   mode. The follow camera is the game's own orbit camera — it already
   targets the player, and the player rides the Jeep; cam distance
   widens while driving.
   Collision: circle-vs-AABB against G.colliders (the district set),
   substepped — coarse but honest: the Jeep stops at buildings.
   Save: save.jeep = { x, z, heading, raceBest } — additive, key
   unchanged. The Jeep starts parked by Jerica Tower / the plaza.

   THE RACE: one circuit of District 1 — glowing checkpoint rings on
   the street cross, start/finish at the plaza. While driving near the
   start ring, press R / tap the 🏁 button to start; R again (or the
   button) abandons. Timer + next-ring guidance run on the shared
   #objective line (missions.js yields it while a race is active).
   Best time persists (save.jeep.raceBest); finishing pays coins
   (40 first finish, 15 after) via the same save.coins pool. */

export var JEEP_CONFIG = {
  PARK: { x: 14, z: -18, heading: Math.PI }, /* plaza, east of the tower steps, facing the plaza */
  ENTER_RANGE: 3.2,
  RADIUS: 1.15,          /* collision circle */
  MAX_SPEED: 13,         /* m/s */
  BOOST_SPEED: 20,       /* m/s with turbo */
  REVERSE_SPEED: 5,
  ACCEL: 11,             /* m/s^2 */
  BRAKE: 22,
  DRAG: 2.2,             /* 1/s rolling drag when coasting */
  STEER: 1.55,           /* rad/s at full lock (scaled down with speed) */
  RACE_REWARD_FIRST: 40,
  RACE_REWARD: 15
};

/* District 1 circuit: start/finish at the plaza, then out each arm of
   the street cross and back. Rings sit ON the streets (x=0 / z=0). */
export var RACE_CHECKPOINTS = [
  { x: 0, z: -44, r: 4.5, name: 'North arm — Crystal Blvd' },
  { x: -44, z: 0, r: 4.5, name: 'West arm — Diamond Ave' },
  { x: 0, z: 44, r: 4.5, name: 'South arm' },
  { x: 44, z: 0, r: 4.5, name: 'East arm' },
  { x: 0, z: -8, r: 5, name: 'Finish — the plaza!' }
];
export var RACE_START = { x: 10, z: -12, r: 6 };

/* Pure kinematics: one step of Jeep motion. state {speed, heading};
   input {throttle -1..1, steer -1..1, boost, handbrake}. Returns the
   new state plus the distance travelled this step. Unit-tested. */
export function stepJeepKinematics(state, input, dt) {
  var cfg = JEEP_CONFIG;
  var speed = state.speed || 0;
  var heading = state.heading || 0;
  var throttle = Math.max(-1, Math.min(1, input.throttle || 0));
  var steer = Math.max(-1, Math.min(1, input.steer || 0));
  var maxF = input.boost ? cfg.BOOST_SPEED : cfg.MAX_SPEED;
  if (input.handbrake) {
    var hb = cfg.BRAKE * 1.6 * dt;
    speed = Math.abs(speed) <= hb ? 0 : speed - Math.sign(speed) * hb;
  } else if (throttle > 0.02) {
    speed += cfg.ACCEL * throttle * dt * (speed < maxF ? 1 : 0);
    if (speed > maxF) speed = Math.max(maxF, speed - cfg.BRAKE * dt);
  } else if (throttle < -0.02) {
    if (speed > 0.3) speed -= cfg.BRAKE * dt;               /* braking */
    else speed = Math.max(-cfg.REVERSE_SPEED, speed + cfg.ACCEL * 0.7 * throttle * dt);
  } else {
    var drag = cfg.DRAG * dt;
    speed = Math.abs(speed) <= drag ? 0 : speed - Math.sign(speed) * drag;
  }
  /* steering authority fades with speed so full speed stays drivable;
     reversing flips the steer, like a real car. Sign: steer +1 is the
     D key (turn right); with forward = (sin h, cos h), turning right
     DECREASES h (d(forward)/dh is the vehicle's left vector). */
  if (Math.abs(speed) > 0.05) {
    var authority = 1 / (1 + Math.abs(speed) * 0.12);
    heading -= steer * cfg.STEER * authority * dt * (speed >= 0 ? 1 : -1);
  }
  return {
    speed: speed, heading: heading,
    dx: Math.sin(heading) * speed * dt,
    dz: Math.cos(heading) * speed * dt,
    dist: Math.abs(speed) * dt
  };
}

/* ---------------- vehicle health (JC-OVERHAUL T4) ----------------
   Shared damage math for every drivable (the Jeep here, the P4 cars
   in cars.js — they import these from this module). Pure, unit-tested
   (tests/vehicle-health.test.mjs). Rules: gentle scrubs are free; a
   real wall hit costs in proportion to the speed it ate, capped per
   hit; a wreck still crawls (2.2 m/s) so it can always limp home to
   its parking spot, where the pit crew repairs it over time. */
export function impactDamage(speedBefore, speedAfter) {
  var b = Math.abs(typeof speedBefore === 'number' && isFinite(speedBefore) ? speedBefore : 0);
  var a = Math.abs(typeof speedAfter === 'number' && isFinite(speedAfter) ? speedAfter : 0);
  var drop = b - a;
  if (drop <= 3) return 0;
  return Math.min(25, Math.round((drop - 3) * 2.2));
}
export function vehicleHealthState(h) {
  var v = (typeof h === 'number' && isFinite(h)) ? h : 100;
  if (v <= 0) return 'wrecked';
  if (v <= 30) return 'smoking';
  if (v <= 60) return 'dented';
  return 'ok';
}
export function vehicleCapSpeed(h, baseMax) {
  var st = vehicleHealthState(h);
  var base = (typeof baseMax === 'number' && baseMax > 0) ? baseMax : 13;
  if (st === 'wrecked') return 2.2;
  if (st === 'smoking') return base * 0.55;
  if (st === 'dented') return base * 0.85;
  return base;
}
export function applyVehicleDamage(h, dmg) {
  var v = (typeof h === 'number' && isFinite(h)) ? h : 100;
  var d = (typeof dmg === 'number' && isFinite(dmg) && dmg > 0) ? dmg : 0;
  return Math.max(0, Math.min(100, v - d));
}
export function vehicleRepairStep(h, dt) {
  var v = (typeof h === 'number' && isFinite(h)) ? h : 100;
  var t = (typeof dt === 'number' && isFinite(dt) && dt > 0) ? dt : 0;
  return Math.min(100, v + 6 * t);
}

/* Circle vs AABB colliders, axis-separated (jerica-game resolveMove
   pattern, generalised radius). Pure — unit-tested. */
export function resolveCircle(x, z, nx, nz, r, colliders) {
  var px = nx, pz = nz, i, c;
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (pz + r > c.minZ && pz - r < c.maxZ && px + r > c.minX && px - r < c.maxX) {
      if (nx + r > c.minX && nx - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        px = (nx > (c.minX + c.maxX) / 2) ? c.maxX + r : c.minX - r;
      }
    }
  }
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (px + r > c.minX && px - r < c.maxX && pz + r > c.minZ && pz - r < c.maxZ) {
      if (nz + r > c.minZ && nz - r < c.maxZ && x + r > c.minX && x - r < c.maxX) {
        pz = (nz > (c.minZ + c.maxZ) / 2) ? c.maxZ + r : c.minZ - r;
      }
    }
  }
  return { x: px, z: pz };
}

export function moveJeep(x, z, dx, dz, r, colliders) {
  var dist = Math.sqrt(dx * dx + dz * dz);
  var steps = Math.max(1, Math.ceil(dist / 0.25));
  var cx = x, cz = z, i, f;
  for (i = 0; i < steps; i++) {
    f = resolveCircle(cx, cz, cx + dx / steps, cz + dz / steps, r, colliders || []);
    cx = f.x; cz = f.z;
  }
  cx = Math.max(-100, Math.min(100, cx));
  cz = Math.max(-100, Math.min(100, cz));
  return { x: cx, z: cz };
}

/* Race progression, pure: given the race state and the Jeep position,
   returns { race, event } where event is null | 'checkpoint' |
   'finish'. The start ring itself is checkpoint -1: crossing it with
   next=0 arms the first checkpoint. Unit-tested. */
export function raceAdvance(race, x, z) {
  if (!race || !race.active) return { race: race, event: null };
  var cp = RACE_CHECKPOINTS[race.next];
  if (!cp) return { race: race, event: null };
  var dx = x - cp.x, dz = z - cp.z;
  if (dx * dx + dz * dz > cp.r * cp.r) return { race: race, event: null };
  var next = { active: true, next: race.next + 1, t: race.t, laps: race.laps || 0 };
  if (next.next >= RACE_CHECKPOINTS.length) {
    next.active = false; next.finished = true; next.finalT = race.t;
    return { race: next, event: 'finish' };
  }
  return { race: next, event: 'checkpoint' };
}

export function formatRaceTime(t) {
  if (typeof t !== 'number' || isNaN(t) || t < 0) return '--:--';
  var m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

/* ---------------- Jeep customization (JC-BUILD T3) ----------------
   Paint, rims and speaker-wall light colour, bought/changed through
   the Dress-Up "Ride" tab (customize.js) with the shop's one
   purchase path — coins only. The choice persists as
   save.jeep.custom = { paint, rims, speaker } (item ids), and
   buildJeep is fed the resolved colours on every build, so a saved
   custom is what you see when you hop in. */
export var JEEP_PAINTS = [
  { id: 'jeep-paint-pink', name: 'Bubblegum Pink', color: '#ff5da2', price: 0, emoji: '🩷' },
  { id: 'jeep-paint-blue', name: 'Ocean Blue', color: '#3d8bff', price: 40, emoji: '💙' },
  { id: 'jeep-paint-sunny', name: 'Sunny Yellow', color: '#ffd21f', price: 40, emoji: '💛' },
  { id: 'jeep-paint-mint', name: 'Mint Green', color: '#7fe3b0', price: 45, emoji: '💚' },
  { id: 'jeep-paint-purple', name: 'Grape Purple', color: '#7b2fbe', price: 50, emoji: '💜' },
  { id: 'jeep-paint-red', name: 'Cherry Red', color: '#e83a3a', price: 50, emoji: '❤️' }
];
export var JEEP_RIMS = [
  { id: 'jeep-rim-chrome', name: 'Chrome Rims', color: '#C0C6CE', metalness: 0.8, price: 0, emoji: '⚪' },
  { id: 'jeep-rim-gold', name: 'Gold Rims', color: '#FFD21F', metalness: 0.7, price: 60, emoji: '⭐' },
  { id: 'jeep-rim-pink', name: 'Pink Rims', color: '#FF5DA2', metalness: 0.3, price: 45, emoji: '🩷' },
  { id: 'jeep-rim-crystal', name: 'Crystal Rims', color: '#AEE2FF', metalness: 0.5, price: 55, emoji: '💎' }
];
export var JEEP_SPEAKERS = [
  { id: 'jeep-spk-cyan', name: 'Cyan Speaker Lights', color: '#00f5ff', price: 0, emoji: '💠' },
  { id: 'jeep-spk-pink', name: 'Pink Speaker Lights', color: '#ff2bd1', price: 35, emoji: '🩷' },
  { id: 'jeep-spk-gold', name: 'Gold Speaker Lights', color: '#ffd21f', price: 35, emoji: '💛' },
  { id: 'jeep-spk-lime', name: 'Lime Speaker Lights', color: '#b6ff42', price: 35, emoji: '💚' }
];
export var JEEP_CUSTOM_DEFAULTS = { paint: 'jeep-paint-pink', rims: 'jeep-rim-chrome', speaker: 'jeep-spk-cyan' };

function findPart(list, id) {
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

/* Resolve a saved custom (ids) into the concrete build options
   buildJeep consumes. Pure — unit-tested. Unknown ids fall back to
   the defaults, never to a broken build. */
export function jeepCustomColors(custom) {
  var c = custom || {};
  var paint = findPart(JEEP_PAINTS, c.paint) || JEEP_PAINTS[0];
  var rims = findPart(JEEP_RIMS, c.rims) || JEEP_RIMS[0];
  var speaker = findPart(JEEP_SPEAKERS, c.speaker) || JEEP_SPEAKERS[0];
  return {
    color: paint.color,
    rimColor: rims.color, rimMetalness: rims.metalness,
    speakerColor: speaker.color
  };
}

export function ensureJeepSave(save) {
  if (!save.jeep || typeof save.jeep !== 'object') save.jeep = {};
  var j = save.jeep;
  if (typeof j.x !== 'number') j.x = JEEP_CONFIG.PARK.x;
  if (typeof j.z !== 'number') j.z = JEEP_CONFIG.PARK.z;
  if (typeof j.heading !== 'number') j.heading = JEEP_CONFIG.PARK.heading;
  if (typeof j.health !== 'number' || !isFinite(j.health)) j.health = 100; /* T4: vehicle damage */
  if (typeof j.raceBest !== 'number' && j.raceBest !== null) j.raceBest = null;
  if (typeof j.raceWins !== 'number') j.raceWins = 0;
  j.unlocked = true; /* the Jeep is Jerica's — parked and ready */
  if (!j.custom || typeof j.custom !== 'object') j.custom = {};
  if (!findPart(JEEP_PAINTS, j.custom.paint)) j.custom.paint = JEEP_CUSTOM_DEFAULTS.paint;
  if (!findPart(JEEP_RIMS, j.custom.rims)) j.custom.rims = JEEP_CUSTOM_DEFAULTS.rims;
  if (!findPart(JEEP_SPEAKERS, j.custom.speaker)) j.custom.speaker = JEEP_CUSTOM_DEFAULTS.speaker;
  return j;
}

/* ---------------- the Jeep build (turbo-jeep.md spec) -------------
   Exported so the Tower Light-Up convoy (lightup.js) reuses the exact
   same vehicle. opts.color paints the body; opts.speakers=false drops
   the speaker wall for convoy copies. Front = +Z. */
export function buildJeep(T, opts) {
  opts = opts || {};
  var paint = opts.color || '#ff5da2';
  function mat(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.55 : rough, metalness: 0.1 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function mesh(geo, material, x, y, z, parent, name) {
    var o = new T.Mesh(geo, material);
    o.position.set(x, y, z);
    if (name) o.name = name;
    o.castShadow = true;
    parent.add(o);
    return o;
  }
  var g = new T.Group(); g.name = opts.name || 'turbo-jeep';
  var body = mat(paint, 0.35, { metalness: 0.35 });
  var dark = mat('#181820', 0.8);
  var chrome = mat('#C0C6CE', 0.3, { metalness: 0.8 });
  /* tub + hood + fenders (open top: no roof, ever) */
  mesh(new T.BoxGeometry(1.8, 0.55, 3.4), body, 0, 0.62, 0, g, 'tub');
  mesh(new T.BoxGeometry(1.7, 0.34, 1.1), body, 0, 0.95, 1.35, g, 'hood');
  mesh(new T.BoxGeometry(1.84, 0.18, 3.44), dark, 0, 0.36, 0, g, 'skirt');
  [-0.95, 0.95].forEach(function (sx) {
    mesh(new T.BoxGeometry(0.22, 0.16, 1.05), body, sx, 0.78, 1.15, g, 'fenderF');
    mesh(new T.BoxGeometry(0.22, 0.16, 1.05), body, sx, 0.78, -1.15, g, 'fenderR');
  });
  /* windshield frame (folded-up glass, open-air feel) */
  var shield = mesh(new T.BoxGeometry(1.6, 0.62, 0.06), mat('#aee2ff', 0.12, { metalness: 0.5 }), 0, 1.32, 0.82, g, 'windshield');
  shield.rotation.x = -0.16;
  mesh(new T.BoxGeometry(1.7, 0.07, 0.09), dark, 0, 1.66, 0.77, g, 'shieldBar');
  /* roll bars: two hoops + a cross bar (cylinders, dad-truck style) */
  var barMat = mat('#2B2F3A', 0.4, { metalness: 0.6 });
  function hoop(z) {
    [-0.78, 0.78].forEach(function (sx) {
      mesh(new T.CylinderGeometry(0.05, 0.05, 0.95, 8), barMat, sx, 1.35, z, g, 'rollPost');
    });
    mesh(new T.CylinderGeometry(0.05, 0.05, 1.6, 8), barMat, 0, 1.83, z, g, 'rollTop').rotation.z = Math.PI / 2;
  }
  hoop(0.25); hoop(-0.95);
  [-0.8, 0.8].forEach(function (sx) {
    var spine = mesh(new T.CylinderGeometry(0.045, 0.045, 1.25, 8), barMat, sx, 1.6, -0.35, g, 'rollSpine');
    spine.rotation.x = Math.PI / 2 - 0.35;
  });
  /* seats + wheel + dash */
  [-0.45, 0.45].forEach(function (sx) {
    mesh(new T.BoxGeometry(0.55, 0.14, 0.55), mat('#7b2fbe', 0.85), sx, 0.78, -0.1, g, 'seat');
    mesh(new T.BoxGeometry(0.55, 0.6, 0.13), mat('#7b2fbe', 0.85), sx, 1.05, -0.42, g, 'seatBack');
  });
  mesh(new T.BoxGeometry(1.5, 0.3, 0.5), mat('#3a2a4a', 0.7), 0, 0.95, -1.35, g, 'rearBench');
  var wheel = mesh(new T.TorusGeometry(0.21, 0.03, 8, 18), dark, -0.45, 1.12, 0.62, g, 'steeringWheel');
  wheel.rotation.x = -0.5;
  mesh(new T.BoxGeometry(1.66, 0.22, 0.1), dark, 0, 1.02, 0.78, g, 'dash');
  /* speaker wall behind the bench: box + 4 speaker cones
     (cone light colour is customizable — opts.speakerColor, T3) */
  if (opts.speakers !== false) {
    var spk = opts.speakerColor || '#00f5ff';
    mesh(new T.BoxGeometry(1.6, 0.85, 0.18), mat('#241432', 0.6), 0, 1.05, -1.62, g, 'speakerWall');
    [-0.4, 0.4].forEach(function (sx) {
      [0.82, 1.28].forEach(function (sy) {
        var cone = mesh(new T.CylinderGeometry(0.16, 0.07, 0.08, 12), mat(spk, 0.3, { emissive: spk, emissiveIntensity: 0.35 }), sx, sy, -1.5, g, 'speaker');
        cone.rotation.x = Math.PI / 2;
      });
    });
  }
  /* turbo: side exhaust + boost flame (hidden until boost) */
  mesh(new T.CylinderGeometry(0.055, 0.055, 0.7, 8), chrome, 0.92, 0.5, -1.5, g, 'exhaust').rotation.x = Math.PI / 2;
  var flame = mesh(new T.ConeGeometry(0.16, 0.85, 10),
    new T.MeshBasicMaterial({ color: 0x66d9ff, transparent: true, opacity: 0.85, fog: false }), 0, 0.5, -2.15, g, 'turboFlame');
  flame.rotation.x = -Math.PI / 2;
  flame.visible = false;
  /* lights + bumper + spare tire on the back */
  var headMat = new T.MeshStandardMaterial({ color: '#FFF6C8', emissive: '#FFE9A0', emissiveIntensity: 1.3, roughness: 0.3 });
  [-0.6, 0.6].forEach(function (sx) {
    mesh(new T.SphereGeometry(0.09, 10, 8), headMat, sx, 0.92, 1.93, g, 'headlight');
    mesh(new T.SphereGeometry(0.06, 8, 6), new T.MeshStandardMaterial({ color: '#FF3B30', emissive: '#FF3B30', emissiveIntensity: 0.8, roughness: 0.4 }), sx, 0.85, -1.78, g, 'taillight');
  });
  mesh(new T.BoxGeometry(1.9, 0.18, 0.14), chrome, 0, 0.42, 1.95, g, 'bumperF');
  mesh(new T.BoxGeometry(1.9, 0.18, 0.14), chrome, 0, 0.42, -1.82, g, 'bumperR');
  /* off-road wheels: big knobbly tires on steer/spin pivots.
     Hub/rim style is customizable (opts.rimColor / rimMetalness). */
  var rimMat = opts.rimColor
    ? mat(opts.rimColor, 0.3, { metalness: opts.rimMetalness == null ? 0.8 : opts.rimMetalness })
    : chrome;
  var wheels = { fl: null, fr: null, rl: null, rr: null, all: [] };
  function makeWheel(x, z, key) {
    var steerPivot = new T.Group(); steerPivot.position.set(x, 0.48, z); g.add(steerPivot);
    var spin = new T.Group(); steerPivot.add(spin);
    var tyre = new T.Mesh(new T.CylinderGeometry(0.48, 0.48, 0.34, 14), mat('#141414', 0.95));
    tyre.rotation.z = Math.PI / 2; tyre.castShadow = true; spin.add(tyre);
    var hub = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.36, 10), rimMat);
    hub.rotation.z = Math.PI / 2; spin.add(hub);
    for (var i = 0; i < 6; i++) {
      var knob = new T.Mesh(new T.BoxGeometry(0.36, 0.1, 0.14), mat('#1d1d24', 0.95));
      var a = (i / 6) * Math.PI * 2;
      knob.position.set(0, Math.sin(a) * 0.47, Math.cos(a) * 0.47);
      knob.rotation.x = -a;
      spin.add(knob);
    }
    wheels[key] = { steer: steerPivot, spin: spin };
    wheels.all.push(wheels[key]);
    return wheels[key];
  }
  makeWheel(-0.95, 1.18, 'fl'); makeWheel(0.95, 1.18, 'fr');
  makeWheel(-0.95, -1.18, 'rl'); makeWheel(0.95, -1.18, 'rr');
  var spare = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.24, 14), mat('#141414', 0.95));
  spare.rotation.x = Math.PI / 2; spare.position.set(0, 1.0, -1.86); spare.castShadow = true; g.add(spare);
  g.userData.wheels = wheels;
  g.userData.flame = flame;
  g.userData.headMat = headMat;
  return g;
}

function noopApi() {
  return {
    update: function () {},
    get state() { return { driving: false, race: { active: false }, parked: null }; },
    enter: function () { return false; },
    exit: function () { return false; },
    dispose: function () {}
  };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE || !ctx.G) return noopApi();
    var T = ctx.THREE, G = ctx.G, save = ctx.save || {};
    var js = ensureJeepSave(save);
    var scene = G.scene || null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function say(msg, ms) { try { if (ctx.toast) ctx.toast(msg, ms); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    function dist(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

    /* T3: the saved custom (paint / rims / speaker lights) is read
       on EVERY build — boot and applyCustom alike. */
    function customOpts() {
      var c = jeepCustomColors(js.custom);
      return { color: c.color, rimColor: c.rimColor, rimMetalness: c.rimMetalness, speakerColor: c.speakerColor };
    }
    var jeep = buildJeep(T, customOpts());
    jeep.position.set(js.x, 0, js.z);
    jeep.rotation.y = js.heading;
    if (scene) scene.add(jeep);
    var wheels = jeep.userData.wheels;
    var flame = jeep.userData.flame;

    /* race rings */
    var ringGroup = null, ringMeshes = [];
    try {
      if (scene) {
        ringGroup = new T.Group(); ringGroup.name = 'race-rings';
        RACE_CHECKPOINTS.forEach(function (cp, i) {
          var m = new T.Mesh(new T.TorusGeometry(cp.r * 0.55, 0.22, 8, 26),
            new T.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.8, fog: false }));
          m.rotation.x = Math.PI / 2;
          m.position.set(cp.x, 2.2, cp.z);
          m.name = 'race-ring-' + i;
          m.visible = false;
          ringGroup.add(m); ringMeshes.push(m);
          var beam = new T.Mesh(new T.CylinderGeometry(cp.r * 0.55, cp.r * 0.55, 12, 16, 1, true),
            new T.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.13, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
          beam.position.set(cp.x, 6, cp.z);
          beam.visible = false;
          beam.name = 'race-beam-' + i;
          ringGroup.add(beam); ringMeshes.push(beam);
        });
        scene.add(ringGroup);
      }
    } catch (e) { ringGroup = null; }

    /* prompt + race button */
    var promptEl = null, raceBtn = null;
    if (hasDom) {
      try {
        promptEl = document.createElement('div');
        promptEl.id = 'jeepPrompt';
        promptEl.style.cssText = 'position:fixed;left:50%;bottom:196px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #7fd4ff;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
        document.body.appendChild(promptEl);
        raceBtn = document.createElement('button');
        raceBtn.id = 'jeepRaceBtn';
        raceBtn.type = 'button';
        raceBtn.textContent = '🏁 Start the plaza race';
        raceBtn.style.cssText = 'position:fixed;right:14px;bottom:150px;z-index:21;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #ffd21f;border-radius:999px;padding:10px 16px;font:700 15px/1.2 system-ui,sans-serif;cursor:pointer';
        raceBtn.addEventListener('click', function () { toggleRace(); });
        document.body.appendChild(raceBtn);
      } catch (e) { promptEl = null; raceBtn = null; }
    }

    /* T4: damage smoke (canvas-gradient sprite over the hood, shown
       when the Jeep is smoking/wrecked) + a health chip while driving. */
    var smoke = null, healthEl = null;
    try {
      var _cv = document.createElement('canvas'); _cv.width = 64; _cv.height = 64;
      var _cx = _cv.getContext('2d');
      var _gr = _cx.createRadialGradient(32, 32, 4, 32, 32, 30);
      _gr.addColorStop(0, 'rgba(72,72,80,0.85)');
      _gr.addColorStop(1, 'rgba(72,72,80,0)');
      _cx.fillStyle = _gr; _cx.fillRect(0, 0, 64, 64);
      smoke = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(_cv), transparent: true, depthWrite: false }));
      smoke.position.set(0, 1.3, 0.7);
      smoke.visible = false;
      jeep.add(smoke);
    } catch (e) { smoke = null; }
    if (hasDom) {
      try {
        healthEl = document.createElement('div');
        healthEl.id = 'jeepHealth';
        healthEl.style.cssText = 'position:fixed;left:14px;bottom:150px;z-index:20;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #ff9d5c;border-radius:999px;padding:7px 14px;font:700 14px/1.3 system-ui,sans-serif;pointer-events:none';
        document.body.appendChild(healthEl);
      } catch (e) { healthEl = null; }
    }
    function tickSmoke() {
      if (!smoke) return;
      try {
        if (smoke.parent !== jeep) jeep.add(smoke); /* applyCustom rebuilds the mesh */
        var stt = vehicleHealthState(js.health);
        var on = stt === 'smoking' || stt === 'wrecked';
        smoke.visible = on;
        if (on) {
          var sc = (stt === 'wrecked' ? 1.6 : 1.15) + Math.sin(S.age * 7) * 0.18;
          smoke.scale.set(sc, sc, 1);
          smoke.material.opacity = stt === 'wrecked' ? 0.65 : 0.42;
        }
      } catch (e) { /* smoke is cosmetic */ }
    }
    function tickHealthChip(show) {
      if (!healthEl) return;
      healthEl.style.display = show ? 'block' : 'none';
      if (show) {
        var stt = vehicleHealthState(js.health);
        var txt = '🚙 Jeep ' + Math.round(js.health) + '%' +
          (stt === 'wrecked' ? ' — WRECKED! Crawl to the plaza park spot 🔧' : stt === 'smoking' ? ' — smoking! 🔥' : stt === 'dented' ? ' — dented' : '');
        if (healthEl._last !== txt) { healthEl._last = txt; healthEl.textContent = txt; }
      }
    }
    function tickRepair(dt) {
      if (js.health >= 100) return;
      js.health = vehicleRepairStep(js.health, dt);
      if (js.health >= 100 && !S.repairDone) {
        S.repairDone = true;
        say('🔧 The plaza pit crew patched the Jeep back to 100%!', 3000);
        persist();
      }
    }

    var S = {
      driving: false,
      speed: 0, heading: js.heading,
      x: js.x, z: js.z,
      boostSfxT: 0, persistT: 0, age: 0,
      dmgCd: 0, repairDone: js.health >= 100, /* T4: vehicle damage */
      race: { active: false, next: 0, t: 0, finished: false },
      camDistWas: null, lightsOn: true
    };

    /* Rebuild the Jeep mesh in place with the current saved custom
       (called by customize.js after a paint/rim/speaker change).
       Position/heading/speed live in S, so the swap is seamless —
       the per-frame step re-seats the mesh anyway. */
    function applyCustom() {
      try {
        var fresh = buildJeep(T, customOpts());
        fresh.position.set(S.x, jeep.position.y || 0, S.z);
        fresh.rotation.y = S.heading;
        if (scene) { scene.remove(jeep); scene.add(fresh); }
        jeep = fresh;
        wheels = jeep.userData.wheels;
        flame = jeep.userData.flame;
        if (flame) flame.visible = false;
        return true;
      } catch (e) { return false; }
    }

    function setMode(m) {
      try { if (G.input && typeof G.input.setMode === 'function') G.input.setMode(m); } catch (e) {}
    }
    function enter() {
      if (S.driving) return false;
      S.driving = true;
      S.speed = 0;
      S.heading = js.heading;
      S.x = js.x; S.z = js.z;
      setMode('drive');
      if (G.cam) { S.camDistWas = G.cam.dist; G.cam.dist = 9.5; }
      play('car');
      if (js.health <= 0) say('🔧 The Jeep is WRECKED — it can only crawl. Take it back to its plaza park spot and stop there to get it fixed!', 6000);
      else say('🚙 Turbo Jeep! W/S drive · A/D steer · SHIFT = TURBO · SPACE handbrake · F to hop out', 5000);
      return true;
    }
    function exit() {
      if (!S.driving) return false;
      if (S.race.active) abandonRace(true);
      S.driving = false;
      S.speed = 0;
      js.x = S.x; js.z = S.z; js.heading = S.heading;
      setMode('walk');
      if (G.cam && S.camDistWas != null) G.cam.dist = S.camDistWas;
      /* step out beside the Jeep */
      if (G.player) {
        var sx = S.x + Math.cos(S.heading) * -1.6, sz = S.z + Math.sin(S.heading) * 1.6;
        var spot = moveJeep(sx, sz, 0, 0, 0.35, G.colliders);
        G.player.x = spot.x; G.player.z = spot.z;
        G.player.vx = 0; G.player.vz = 0; G.player.vy = 0; G.player.y = 0;
      }
      if (flame) flame.visible = false;
      play('door');
      persist();
      return true;
    }

    function showRings() {
      ringMeshes.forEach(function (m, i) {
        var cpIdx = Math.floor(i / 2);
        m.visible = S.race.active && cpIdx === S.race.next;
      });
    }
    function startRace() {
      S.race = { active: true, next: 0, t: 0, finished: false };
      showRings();
      play('jingle');
      say('🏁 Race on! Hit every golden ring — finish back at the plaza!', 4500);
      if (raceBtn) raceBtn.textContent = '🏁 Abandon race';
    }
    function abandonRace(silent) {
      S.race = { active: false, next: 0, t: 0, finished: false };
      showRings();
      if (raceBtn) raceBtn.textContent = '🏁 Start the plaza race';
      if (!silent) say('Race abandoned — the rings will wait.');
    }
    function toggleRace() {
      if (!S.driving) return;
      if (S.race.active) { abandonRace(false); return; }
      if (dist(S.x, S.z, RACE_START.x, RACE_START.z) <= RACE_START.r + 4) startRace();
      else say('Drive to the plaza start (by the Jeep park spot) to start the race!');
    }
    function finishRace(t) {
      var first = js.raceWins === 0;
      var reward = first ? JEEP_CONFIG.RACE_REWARD_FIRST : JEEP_CONFIG.RACE_REWARD;
      js.raceWins += 1;
      var best = false;
      if (js.raceBest == null || t < js.raceBest) { js.raceBest = t; best = true; }
      save.coins = (typeof save.coins === 'number' ? save.coins : 0) + reward;
      S.race = { active: false, next: 0, t: 0, finished: true };
      showRings();
      if (raceBtn) raceBtn.textContent = '🏁 Start the plaza race';
      play('coin'); play('jingle');
      try {
        if (ctx.setObjective) ctx.setObjective('Race finished in ' + formatRaceTime(t) + (best ? ' — NEW BEST!' : ' · best ' + formatRaceTime(js.raceBest)) + ' · +' + reward + ' coins', true);
      } catch (e) {}
      say('🏁 ' + formatRaceTime(t) + (best ? ' — NEW BEST TIME!' : '! Best: ' + formatRaceTime(js.raceBest)) + ' +' + reward + ' coins', 6000);
      persist();
    }

    function step(dt, t) {
      S.age += dt;
      var st = (G.input && G.input.state) || null;
      var pp = G.player;

      if (!S.driving) {
        /* parked: gentle speaker pulse + enter prompt */
        jeep.position.y = 0;
        var near = pp && dist(pp.x, pp.z, S.x, S.z) <= JEEP_CONFIG.ENTER_RANGE;
        if (promptEl) {
          promptEl.style.display = near ? 'block' : 'none';
          if (near) promptEl.textContent = '🚙 Hop in the Turbo Jeep — press E / tap USE';
        }
        if (raceBtn) raceBtn.style.display = 'none';
        /* T4: parked at its plaza spot = the pit crew repairs it */
        if (dist(S.x, S.z, JEEP_CONFIG.PARK.x, JEEP_CONFIG.PARK.z) <= 4.5) tickRepair(dt);
        tickSmoke();
        tickHealthChip(!!near && js.health < 100);
        if (near && st && st.interact) { st.interact = false; enter(); }
        return;
      }

      /* --- driving --- */
      if (promptEl) promptEl.style.display = 'none';
      var nearStart = dist(S.x, S.z, RACE_START.x, RACE_START.z) <= RACE_START.r + 4;
      if (raceBtn) {
        raceBtn.style.display = (S.race.active || nearStart) ? 'block' : 'none';
        if (!S.race.active) raceBtn.textContent = '🏁 Start the plaza race';
      }
      if (st && st.interact) { st.interact = false; exit(); return; }
      if (st && st.lights) { /* GTA D-pad Down / L: headlights */
        st.lights = false; S.lightsOn = !S.lightsOn;
        if (jeep.userData.headMat) jeep.userData.headMat.emissiveIntensity = S.lightsOn ? 1.3 : 0.05;
        say(S.lightsOn ? '💡 Headlights on' : '💡 Headlights off', 1400);
      }
      if (st && st.reload) { st.reload = false; toggleRace(); }

      var input = {
        throttle: st ? (st.moveY || 0) : 0, /* moveY is +1 forward (W / GAS pedal / stick up) */
        steer: st ? (st.moveX || 0) : 0,     /* moveX is +1 right (D) */
        boost: !!(st && (st.boost || st.sprint)),
        handbrake: !!(st && st.handbrakeHeld)
      };
      var kin = stepJeepKinematics({ speed: S.speed, heading: S.heading }, input, dt);
      var beforeX = S.x, beforeZ = S.z;
      var moved = moveJeep(S.x, S.z, kin.dx, kin.dz, JEEP_CONFIG.RADIUS, G.colliders);
      S.x = moved.x; S.z = moved.z;
      /* a wall eats the speed (coarse collision honesty) */
      var wanted = Math.sqrt(kin.dx * kin.dx + kin.dz * kin.dz);
      var got = Math.sqrt((S.x - beforeX) * (S.x - beforeX) + (S.z - beforeZ) * (S.z - beforeZ));
      S.speed = (wanted > 0.001 && got < wanted * 0.4) ? kin.speed * 0.25 : kin.speed;
      S.heading = kin.heading;

      /* T4: vehicle damage — a wall hit that eats the speed costs
         health (0.35 s between damage ticks), and the damage state
         caps the top speed: dented 85%, smoking 55%, wrecked = a
         2.2 m/s crawl so it can always limp home for repairs. */
      if (S.dmgCd > 0) S.dmgCd -= dt;
      if (wanted > 0.001 && got < wanted * 0.4) {
        var dmg = impactDamage(Math.abs(kin.speed), Math.abs(kin.speed) * 0.25);
        if (dmg > 0 && S.dmgCd <= 0) {
          js.health = applyVehicleDamage(js.health, dmg);
          S.dmgCd = 0.35; S.repairDone = false;
          play('splat');
          say('💥 Bump! The Jeep took ' + dmg + ' damage — 🚙 ' + Math.round(js.health) + '%', 2600);
          persist();
        }
      }
      var cap = vehicleCapSpeed(js.health, input.boost ? JEEP_CONFIG.BOOST_SPEED : JEEP_CONFIG.MAX_SPEED);
      if (Math.abs(S.speed) > cap) S.speed = Math.sign(S.speed) * cap;
      /* stopped at the park spot = pit repair, even while seated */
      if (Math.abs(S.speed) < 0.5 && dist(S.x, S.z, JEEP_CONFIG.PARK.x, JEEP_CONFIG.PARK.z) <= 4.5) tickRepair(dt);
      tickSmoke();
      tickHealthChip(true);

      jeep.position.set(S.x, Math.abs(Math.sin(S.age * 11)) * (Math.abs(S.speed) > 1 ? 0.02 : 0), S.z);
      jeep.rotation.y = S.heading;
      if (wheels) {
        var spin = (S.speed * dt) / 0.48;
        wheels.all.forEach(function (w) { w.spin.rotation.x += spin; });
        var steerVis = input.steer * 0.42;
        if (wheels.fl) wheels.fl.steer.rotation.y = steerVis;
        if (wheels.fr) wheels.fr.steer.rotation.y = steerVis;
      }
      if (flame) flame.visible = input.boost && S.speed > 4;
      if (input.boost && S.speed > 4) {
        S.boostSfxT -= dt;
        if (S.boostSfxT <= 0) { S.boostSfxT = 0.9; play('car'); }
      }

      /* the player rides: pin Jerica to the driver seat */
      if (pp) {
        pp.x = S.x; pp.z = S.z; pp.y = 0;
        pp.vx = 0; pp.vz = 0; pp.vy = 0; pp.grounded = true;
        pp.heading = S.heading;
      }
      if (G.jerica) {
        G.jerica.position.set(
          S.x - Math.sin(S.heading) * 0.1 - Math.cos(S.heading) * 0.45,
          0.92,
          S.z - Math.cos(S.heading) * 0.1 + Math.sin(S.heading) * 0.45
        );
        G.jerica.rotation.y = S.heading;
      }
      js.x = S.x; js.z = S.z; js.heading = S.heading;
      S.persistT += dt;
      if (S.persistT > 4) { S.persistT = 0; persist(); }

      /* race progression */
      if (S.race.active) {
        S.race.t += dt;
        var adv = raceAdvance(S.race, S.x, S.z);
        if (adv.event === 'checkpoint') {
          S.race = adv.race;
          showRings();
          play('checkpoint');
          say('🏁 Ring ' + S.race.next + '/' + RACE_CHECKPOINTS.length + ' — next: ' + RACE_CHECKPOINTS[S.race.next].name);
        } else if (adv.event === 'finish') {
          var ft = S.race.t;
          finishRace(ft);
        }
        if (S.race.active) {
          try {
            if (ctx.setObjective) {
              var cp = RACE_CHECKPOINTS[S.race.next];
              ctx.setObjective('Race · ring ' + (S.race.next + 1) + '/' + RACE_CHECKPOINTS.length + ' — ' + (cp ? cp.name : '') + ' · ' + formatRaceTime(S.race.t) + (js.raceBest != null ? ' · best ' + formatRaceTime(js.raceBest) : ''), false);
            }
          } catch (e) {}
          ringMeshes.forEach(function (m) {
            if (m.visible) m.rotation.z += dt * 0.8;
          });
        }
      }
    }

    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      buildJeep: buildJeep,
      applyCustom: applyCustom,
      get state() {
        return {
          driving: S.driving,
          speed: S.speed,
          parked: { x: S.x, z: S.z, heading: S.heading },
          race: { active: S.race.active, next: S.race.next, t: S.race.t, best: js.raceBest, wins: js.raceWins }
        };
      },
      enter: enter,
      exit: exit,
      startRace: startRace,
      abandonRace: function () { abandonRace(false); },
      dispose: function () {
        try {
          if (S.driving) exit();
          if (scene) { scene.remove(jeep); if (ringGroup) scene.remove(ringGroup); }
          if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl);
          if (raceBtn && raceBtn.parentNode) raceBtn.parentNode.removeChild(raceBtn);
        } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[jeep] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
