/* JERICA'S CITY V26 — UPGRADE WAVE (Boss blanket pre-approval
   2026-12-16). Kid-friendly PG, $0, procedural assets only.
   One additive module (init(ctx), self-registers one update) covering:
     1. Touch polish hooks (joystick feel curve lives in jadon-touch;
        forgiving hit halo in game.css; scheme persists in save.controls)
     2. (missions: five new defs live in missions.js data)
     3. +18 civilians with routines beyond the 44 residents
     4. Physics: vehicle suspension (spring pitch/roll/heave + impact
        shake), collision response math, ragdoll-lite cartoon tumble,
        knockable physics props (crates / beach balls / cones)
     5. Sky/scenery/sound: gradient sky dome, drifting clouds, birds,
        flower beds + benches, procedural ambient SFX (mutable via the
        existing SFX mute — audio.play already honours it)
     6. Moves: vault over benches/crates, ivy-wall climb, shoreline
        paddle-swim (deep water stays blocked — kid safety), slide
        already existed (abilities.js) and is untouched.
   Save: additive only under save.upgrade={ambient:true,vaults:0,
   climbs:0,swims:0} in jericas-city-save-v1. Pure helpers first
   (Node-testable); THREE/DOM only inside init, all guarded. */
import { gaitPose, applyGait, speedTo01, phaseRate, blinkAmount } from './gait.js';
import { residentAppearance } from './residents.js';
import { idleVariety, applyIdleVariety, routineSchedule, shouldPose } from './perfection.js';

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

/* ================= 1. TOUCH FEEL (pure) ================= */
/* Joystick magnitude curve: gentle near centre, lively mid-push,
   full at the rim. jadon-touch applies the same exponent live. */
export var JOY_CURVE = 0.82;
export var JOY_SPRINT_AT = 0.88; /* was 0.92 — forgiving sprint push */
export function joystickFeel(mag) {
  var m = clamp(num(mag, 0), 0, 1);
  return Math.pow(m, JOY_CURVE);
}
/* Forgiving button hit test: a tap within `pad` px of the rect counts
   (the live halo is the .tbtn::after inset in game.css). */
export function forgivingHit(rect, x, y, pad) {
  if (!rect) return false;
  var p = Math.max(0, num(pad, 7));
  return x >= rect.x - p && x <= rect.x + rect.width + p &&
         y >= rect.y - p && y <= rect.y + rect.height + p;
}
export var SCHEMES = ['auto', 'touch', 'gamepad', 'keyboard'];
export function persistScheme(save, scheme) {
  if (!save || typeof save !== 'object') return 'auto';
  if (!save.controls || typeof save.controls !== 'object') save.controls = {};
  save.controls.scheme = SCHEMES.indexOf(scheme) >= 0 ? scheme : 'auto';
  return save.controls.scheme;
}

/* ================= 4. PHYSICS (pure) ================= */
/* Spring-damper suspension: state {pitch,roll,heave,pv,rv,hv};
   input {accel (m/s^2 fwd), steer (-1..1), speed, bump (m)}.
   Acceleration squats the rear (pitch), steering rolls the body,
   bumps heave it. All outputs clamped cartoon-safe. */
export function createSuspension() {
  return { pitch: 0, roll: 0, heave: 0, pv: 0, rv: 0, hv: 0, shake: 0 };
}
export function suspensionStep(s, inp, dt) {
  s = s || createSuspension(); inp = inp || {};
  var h = clamp(num(dt, 0.016), 0.001, 0.05);
  var accel = clamp(num(inp.accel, 0), -14, 14);
  var steer = clamp(num(inp.steer, 0), -1, 1);
  var speed = clamp(Math.abs(num(inp.speed, 0)), 0, 45);
  var bump = clamp(num(inp.bump, 0), -0.3, 0.3);
  var pitchT = clamp(-accel * 0.006, -0.07, 0.07);       /* squat / dive */
  var rollT = clamp(steer * Math.min(1, speed / 18) * 0.09, -0.1, 0.1);
  var heaveT = bump;
  function spring(cur, vel, target, k, c) {
    var a = (target - cur) * k - vel * c;
    vel += a * h; cur += vel * h;
    return [cur, vel];
  }
  var r;
  r = spring(s.pitch, s.pv, pitchT, 90, 11); s.pitch = clamp(r[0], -0.12, 0.12); s.pv = r[1];
  r = spring(s.roll, s.rv, rollT, 90, 11); s.roll = clamp(r[0], -0.14, 0.14); s.rv = r[1];
  r = spring(s.heave, s.hv, heaveT, 140, 13); s.heave = clamp(r[0], -0.22, 0.22); s.hv = r[1];
  s.shake = Math.max(0, num(s.shake, 0) - h * 2.4);
  return s;
}
export function suspensionImpact(s, impactSpeed) {
  s = s || createSuspension();
  var v = clamp(Math.abs(num(impactSpeed, 0)), 0, 40);
  s.shake = clamp(v / 22, 0, 1);
  s.hv += clamp(v * 0.05, 0, 1.2);   /* body hops on a real bump */
  s.pv += clamp(v * 0.02, 0, 0.6);
  return s;
}
/* Collision response: split velocity into normal/tangent vs a wall
   normal; normal part bounces with restitution, tangent slides with
   friction. Returns new velocity + impact speed into the wall. */
export function collisionResponse(vx, vz, nx, nz, restitution, friction) {
  var nl = Math.sqrt(nx * nx + nz * nz) || 1;
  nx /= nl; nz /= nl;
  var vn = vx * nx + vz * nz;
  var tx = vx - vn * nx, tz = vz - vn * nz;
  var rest = clamp(num(restitution, 0.25), 0, 0.9);
  var fric = clamp(num(friction, 0.85), 0, 1);
  var bounce = vn < 0 ? -vn * rest : vn;
  return {
    vx: tx * fric + bounce * nx,
    vz: tz * fric + bounce * nz,
    impact: vn < 0 ? -vn : 0
  };
}
/* Ragdoll-lite: a cartoon tumble after a hard fall / big knock.
   Pure params; the live side rotates the avatar group. Never adds
   damage (fall damage stays abilities.js, capped, kid-safe). */
export function ragdollLite(impactSpeed) {
  var v = Math.abs(num(impactSpeed, 0));
  if (v < 11) return { tumble: false, time: 0, turns: 0, bounce: 0 };
  return {
    tumble: true,
    time: clamp(0.45 + (v - 11) * 0.03, 0.45, 0.9),
    turns: v > 18 ? 1 : 0.5,
    bounce: clamp((v - 11) * 0.06, 0.1, 0.55)
  };
}
/* Physics prop: gravity, ground bounce, rolling friction, spin. */
export function createProp(x, z, kind) {
  return { x: x, y: 0, z: z, vx: 0, vy: 0, vz: 0, rot: 0, spin: 0,
           kind: kind || 'crate', r: kind === 'ball' ? 0.42 : 0.45, rest: true };
}
export function propStep(p, dt) {
  var h = clamp(num(dt, 0.016), 0.001, 0.05);
  var floor = p.r;
  p.vy -= 22 * h;
  p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
  if (p.y <= floor) {
    p.y = floor;
    if (p.vy < -1.2) { p.vy = -p.vy * (p.kind === 'ball' ? 0.62 : 0.32); }
    else p.vy = 0;
    var f = Math.max(0, 1 - (p.kind === 'ball' ? 1.1 : 3.2) * h);
    p.vx *= f; p.vz *= f;
    if (Math.abs(p.vx) < 0.03) p.vx = 0;
    if (Math.abs(p.vz) < 0.03) p.vz = 0;
  }
  p.spin = Math.sqrt(p.vx * p.vx + p.vz * p.vz) / Math.max(0.2, p.r);
  p.rot += p.spin * h;
  p.rest = p.vy === 0 && p.vx === 0 && p.vz === 0;
  return p;
}
export function propPush(p, fromX, fromZ, power) {
  var dx = p.x - fromX, dz = p.z - fromZ;
  var d = Math.sqrt(dx * dx + dz * dz) || 1;
  var pw = clamp(num(power, 3), 0, 14);
  p.vx += (dx / d) * pw; p.vz += (dz / d) * pw;
  p.vy = Math.max(p.vy, pw * 0.28);
  p.rest = false;
  return p;
}

/* ================= 3. CIVILIANS + ROUTINES (pure) ================= */
/* 18 extra neighbours beyond the 44 residents, each with a routine:
   jogger / shopper / beachcomber / picnicker / waiter / stroller.
   Waypoints are open ground (plaza, boardwalk, beach, Dreamland
   midway, Rainbow Row) — walk-through like the residents. */
export var EXTRA_CIVILIANS = [
  { name: 'Juno', routine: 'jogger', speed: 3.1, pts: [[-30, 30], [30, 30], [30, -30], [-30, -30]] },
  { name: 'Felix', routine: 'jogger', speed: 2.8, pts: [[34, -20], [34, 34], [-34, 34], [-34, -20]] },
  { name: 'Priya', routine: 'shopper', speed: 1.2, pts: [[16, 6], [16, 30], [24, 30]] },
  { name: 'Omar', routine: 'shopper', speed: 1.1, pts: [[-18, 8], [-26, 28], [-10, 38]] },
  { name: 'Wren', routine: 'stroller', speed: 1.3, pts: [[-38, 12], [38, 12]] },
  { name: 'Hugo', routine: 'stroller', speed: 1.0, pts: [[8, -38], [8, 40]] },
  { name: 'Ivy', routine: 'beachcomber', speed: 1.2, pts: [[-44, 76], [44, 76]] },
  { name: 'Sol', routine: 'beachcomber', speed: 1.4, pts: [[40, 68], [-40, 68]] },
  { name: 'Maya', routine: 'picnicker', speed: 0, pts: [[-26, 40]] },
  { name: 'Leo', routine: 'picnicker', speed: 0, pts: [[-24.4, 41.2]] },
  { name: 'Nina', routine: 'waiter', speed: 0, pts: [[12, 48]] },
  { name: 'Ezra', routine: 'waiter', speed: 0, pts: [[14.2, 48]] },
  { name: 'Cleo', routine: 'stroller', speed: 1.25, pts: [[-62, 18], [-62, -30], [-80, -30]] },
  { name: 'Ravi', routine: 'jogger', speed: 3.0, pts: [[-84, 24], [-56, 24], [-56, -40], [-84, -40]] },
  { name: 'Tess', routine: 'shopper', speed: 1.15, pts: [[-30, -76], [30, -76]] },
  { name: 'Amos', routine: 'stroller', speed: 1.05, pts: [[26, -64], [-26, -64]] },
  { name: 'Lila', routine: 'beachcomber', speed: 1.3, pts: [[-16, 60], [30, 60]] },
  { name: 'Kian', routine: 'stroller', speed: 1.35, pts: [[-40, -38], [40, -38]] }
];
export var EXTRA_CIVILIAN_COUNT = EXTRA_CIVILIANS.length;
/* Routine state at time t: which leg, pausing at waypoints for
   shoppers/strollers (window-shop), picnickers/waiters stay put. */
export function routinePause(routine, legIndex) {
  if (routine === 'picnicker' || routine === 'waiter') return Infinity;
  if (routine === 'jogger') return 0;
  return 2.5 + (legIndex % 3); /* browse / chat pause, seconds */
}

/* ================= 5. SKY + AMBIENT (pure) ================= */
/* Sky palette by day-cycle t (0 night, 0.5 midday — graphics.js). */
export function skyPalette(t) {
  var x = ((num(t, 0.32) % 1) + 1) % 1;
  var day = clamp(Math.sin(x * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5, 0, 1);
  function mix(a, b) {
    var ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    var br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return (Math.round(ar + (br - ar) * day) << 16) |
           (Math.round(ag + (bg - ag) * day) << 8) |
           Math.round(ab + (bb - ab) * day);
  }
  return {
    day: day,
    top: mix(0x141a3a, 0x3a9be0),
    horizon: mix(0x3a2a5e, 0xffd9ec),
    cloud: mix(0x2a3358, 0xffffff),
    stars: clamp(1 - day * 1.6, 0, 1)
  };
}
/* Which ambient layer fits where/when. Mute is honoured downstream
   by audio.play (sfxMuted / audioMuted) and save.upgrade.ambient. */
export function ambientFor(x, z, dayT) {
  var day = skyPalette(dayT).day;
  if (z > 56 && Math.abs(x) < 85) return 'wave';            /* beach */
  if (x < -48 && x > -100 && Math.abs(z) < 55) return 'chime'; /* Dreamland */
  if (day < 0.25) return 'cricket';
  if (day > 0.55) return 'bird';
  return 'breeze';
}

/* ================= 6. MOVES (pure) ================= */
export var VAULT_SPOTS = [
  { x: -12, z: 26, ry: 0 }, { x: 22, z: 24, ry: Math.PI / 2 },
  { x: -28, z: -14, ry: 0 }, { x: 6, z: 54, ry: 0 },
  { x: -60, z: 6, ry: Math.PI / 2 }, { x: 18, z: -70, ry: 0 }
];
export function vaultCheck(px, pz, speed, grounded, spots) {
  if (!grounded || speed < 4.5) return null;
  var list = spots || VAULT_SPOTS;
  for (var i = 0; i < list.length; i++) {
    var dx = px - list[i].x, dz = pz - list[i].z;
    if (dx * dx + dz * dz <= 2.1 * 2.1) return list[i];
  }
  return null;
}
export var CLIMB_WALLS = [
  { x: -44, z: -20, top: 4.2, name: 'plaza ivy wall' },
  { x: 44, z: 34, top: 4.2, name: 'café ivy wall' }
];
export function climbCheck(px, pz, py, walls) {
  var list = walls || CLIMB_WALLS;
  for (var i = 0; i < list.length; i++) {
    var dx = px - list[i].x, dz = pz - list[i].z;
    if (dx * dx + dz * dz <= 2.4 * 2.4 && py < list[i].top) return list[i];
  }
  return null;
}
/* Shoreline paddle-swim: z 82..88 shallows at the beach. Deep water
   past z=88 stays collider-blocked (district3) for kid safety. */
export function swimState(x, z) {
  var inShallows = z >= 82 && z <= 88.4 && Math.abs(x) < 80;
  return { swimming: inShallows, depth: inShallows ? clamp((z - 82) / 6.4, 0, 1) : 0,
           speedMult: inShallows ? 0.55 : 1 };
}

export function ensureUpgradeSave(save) {
  if (!save || typeof save !== 'object') save = {};
  if (!save.upgrade || typeof save.upgrade !== 'object') save.upgrade = {};
  var u = save.upgrade;
  if (typeof u.ambient !== 'boolean') u.ambient = true;
  ['vaults', 'climbs', 'swims'].forEach(function (k) {
    if (typeof u[k] !== 'number' || !isFinite(u[k]) || u[k] < 0) u[k] = 0;
  });
  return u;
}

/* ================= LIVE INIT ================= */
var GAIT = {};
var SCHED_SCRATCH = {}; /* V27: reused per civilian, no per-frame alloc */
var IDLE_SCRATCH = {};
export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.THREE) return null;
    var T = ctx.THREE, G = ctx.G, scene = G.scene;
    if (!scene) return null;
    var save = ctx.save || {};
    var up = ensureUpgradeSave(save);
    /* touch feel: smaller deadzone = thumb rests still, push responds */
    try {
      if (G.input && G.input.config) G.input.config.stickDeadzone = 0.09;
    } catch (e) { /* input optional */ }
    function play(n) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(n); } catch (e) {} }
    function toast(m) { try { if (ctx.toast) ctx.toast(m); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    function mat(c, r) {
      return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.85 : r, metalness: 0 });
    }
    function box(w, h, d, c, x, y, z, parent, ry) {
      var m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); if (ry) m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true;
      (parent || scene).add(m); return m;
    }

    /* ---- sky dome + clouds + birds + stars ---- */
    var skyMat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new T.Color(0x3a9be0) }, horizon: { value: new T.Color(0xffd9ec) } },
      vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 vP;' +
        'void main(){ float h=clamp(normalize(vP).y*1.6+0.12,0.0,1.0);' +
        ' gl_FragColor=vec4(mix(horizon,top,pow(h,0.75)),1.0); }'
    });
    var sky = new T.Mesh(new T.SphereGeometry(760, 24, 14), skyMat);
    sky.name = 'upgrade-sky'; scene.add(sky);
    var cloudMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92, fog: false });
    var clouds = [];
    for (var ci = 0; ci < 10; ci++) {
      var cg = new T.Group(); cg.name = 'upgrade-cloud';
      var puffs = 3 + (ci % 3);
      for (var pi = 0; pi < puffs; pi++) {
        var puff = new T.Mesh(new T.SphereGeometry(6 + ((ci + pi) % 4) * 2.2, 10, 8), cloudMat);
        puff.position.set(pi * 7 - puffs * 3, (pi % 2) * 1.6, (ci % 3) * 2);
        puff.scale.y = 0.45; cg.add(puff);
      }
      cg.position.set(-420 + ci * 92, 118 + (ci % 4) * 16, -300 + (ci % 5) * 130);
      scene.add(cg); clouds.push(cg);
    }
    var birdMat = new T.MeshBasicMaterial({ color: 0x2a3358, fog: false });
    var birds = [];
    for (var bi = 0; bi < 6; bi++) {
      var bg = new T.Group(); bg.name = 'upgrade-bird';
      [-1, 1].forEach(function (s) {
        var wing = new T.Mesh(new T.BoxGeometry(1.5, 0.06, 0.42), birdMat);
        wing.position.x = s * 0.75; wing.name = s < 0 ? 'wingL' : 'wingR';
        bg.add(wing);
      });
      bg.position.set(-120 + bi * 38, 52 + bi * 3, -90 + bi * 22);
      scene.add(bg); birds.push(bg);
    }

    /* ---- scenery: flower beds + vault benches + ivy climb walls ---- */
    var flowerCols = [0xff5da2, 0xffd21f, 0xb78cff, 0xff8fb0, 0x7fd4ff];
    VAULT_SPOTS.forEach(function (v, vi) {
      var bench = new T.Group(); bench.name = 'upgrade-bench';
      bench.position.set(v.x, 0, v.z); bench.rotation.y = v.ry;
      box(2.4, 0.14, 0.62, 0xb5651d, 0, 0.52, 0, bench);
      box(2.4, 0.5, 0.1, 0xb5651d, 0, 0.85, -0.28, bench);
      [-1, 1].forEach(function (s) { box(0.14, 0.52, 0.55, 0x5a5a6a, s * 1.0, 0.26, 0, bench); });
      scene.add(bench);
      for (var fi = 0; fi < 7; fi++) {
        var fl = new T.Mesh(new T.SphereGeometry(0.16, 8, 6), mat(flowerCols[(vi + fi) % 5], 0.6));
        fl.position.set(v.x - 1.8 + fi * 0.6, 0.28, v.z + 1.1);
        fl.castShadow = true; scene.add(fl);
        box(0.05, 0.3, 0.05, 0x2a8a4a, fl.position.x, 0.12, fl.position.z, scene);
      }
    });
    CLIMB_WALLS.forEach(function (w) {
      var wall = new T.Group(); wall.name = 'upgrade-climb-wall';
      wall.position.set(w.x, 0, w.z);
      box(3.2, w.top, 0.5, 0xc9a0b8, 0, w.top / 2, 0, wall);
      for (var iv = 0; iv < 9; iv++) {
        var leaf = new T.Mesh(new T.SphereGeometry(0.42, 8, 6), mat(iv % 2 ? 0x2a8a4a : 0x3ab05a, 0.9));
        leaf.position.set(-1.3 + (iv % 3) * 1.3, 0.6 + Math.floor(iv / 3) * 1.4, 0.32);
        leaf.scale.z = 0.4; wall.add(leaf);
      }
      box(3.4, 0.18, 0.9, 0xff5da2, 0, w.top + 0.09, 0, wall);
      scene.add(wall);
    });

    /* ---- physics props ---- */
    var propDefs = [
      [-16, 20, 'crate'], [26, 16, 'ball'], [-32, 34, 'cone'], [12, 42, 'crate'],
      [-8, 72, 'ball'], [24, 78, 'ball'], [-46, 64, 'cone'], [36, -24, 'crate'],
      [-58, 26, 'ball'], [-72, -14, 'crate'], [8, -62, 'ball'], [-20, -44, 'cone'],
      [42, 8, 'ball'], [-38, -28, 'crate']
    ];
    var props = propDefs.map(function (d, i) {
      var p = createProp(d[0], d[1], d[2]);
      var mesh;
      if (d[2] === 'ball') {
        mesh = new T.Mesh(new T.SphereGeometry(0.42, 14, 10),
          mat([0xff5da2, 0x7fd4ff, 0xffd21f][i % 3], 0.45));
      } else if (d[2] === 'cone') {
        mesh = new T.Mesh(new T.ConeGeometry(0.42, 0.9, 12), mat(0xff7a1a, 0.7));
        p.r = 0.45;
      } else {
        mesh = new T.Mesh(new T.BoxGeometry(0.85, 0.85, 0.85), mat(0xd9a05a, 0.9));
      }
      mesh.name = 'upgrade-prop-' + d[2];
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.position.set(p.x, p.r, p.z);
      scene.add(mesh); p.mesh = mesh;
      return p;
    });

    /* ---- extra civilians ---- */
    var civs = [];
    EXTRA_CIVILIANS.forEach(function (def, i) {
      var group = null, pivots = {};
      try {
        if (typeof ctx.buildPerson === 'function') {
          var spec = residentAppearance(100 + i);
          spec.quality = 'crowd';
          group = ctx.buildPerson(spec);
          pivots = (group.userData && group.userData.pivots) || {};
        }
      } catch (e) { group = null; }
      if (!group) {
        group = new T.Group();
        var bodyM = new T.Mesh(new T.CylinderGeometry(0.24, 0.32, 0.85, 10),
          mat([0xff8fb0, 0x7fd4ff, 0xb6ff42, 0xffd21f][i % 4]));
        bodyM.position.y = 0.75; bodyM.castShadow = true; group.add(bodyM);
        var headM = new T.Mesh(new T.SphereGeometry(0.21, 12, 10), mat(0xf1c27d, 0.6));
        headM.position.y = 1.42; headM.castShadow = true; group.add(headM);
      }
      group.name = 'upgrade-civilian-' + def.name.toLowerCase();
      group.position.set(def.pts[0][0], 0, def.pts[0][1]);
      scene.add(group);
      civs.push({
        def: def, group: group, pivots: pivots,
        hipY: pivots.hips ? pivots.hips.position.y : 0,
        leg: 0, pauseT: 0, phase: i * 1.3, heading: 0, seed: 100 + i,
        x: def.pts[0][0], z: def.pts[0][1], waved: 0
      });
    });

    /* ---- live state ---- */
    var S = {
      t: 0, ambientT: 3, vaultCd: 0, climbToastT: 0, swimToastT: 0, skyAcc: 1,
      tumbleT: 0, tumbleDur: 0, tumbleTurns: 0, prevVy: 0, prevGrounded: true,
      susp: {}, lastCarSpeed: {}, greetCd: 0
    };
    var api = {
      civilians: civs.length, props: props.length,
      get state() {
        return { civilians: civs.length, props: props.length,
                 vaults: up.vaults, climbs: up.climbs, swims: up.swims };
      },
      dispose: function () {}
    };

    var carGroupCache = {}; /* getObjectByName walks the whole scene — cache it */
    function carGroup(id) {
      if (carGroupCache[id]) return carGroupCache[id];
      try {
        var g = scene.getObjectByName('car-' + id) || null;
        if (g) carGroupCache[id] = g;
        return g;
      } catch (e) { return null; }
    }

    function step(dt, t) {
      S.t += dt;
      var p = G.player || { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, grounded: true };
      var st = (G.input && G.input.state) || {};
      var speed = Math.sqrt((p.vx || 0) * (p.vx || 0) + (p.vz || 0) * (p.vz || 0));
      var driving = false;
      try {
        driving = !!(ctx.modules && ctx.modules.cars && ctx.modules.cars.currentCar &&
                     ctx.modules.cars.currentCar()) ||
                  !!(ctx.modules && ctx.modules.jeep && ctx.modules.jeep.state &&
                     ctx.modules.jeep.state.driving);
      } catch (e) { driving = false; }

      /* sky / clouds / birds follow the day cycle */
      var dayT = 0.32;
      try {
        if (ctx.graphics && ctx.graphics.getDayTime) dayT = ctx.graphics.getDayTime();
      } catch (e) { /* default */ }
      /* V27 perf: the day cycle moves slowly — refresh the palette at
         ~4 Hz instead of allocating a palette object every frame.
         The dome still follows the camera every frame. */
      S.skyAcc += dt;
      if (S.skyAcc >= 0.25) {
        S.skyAcc = 0;
        var pal = skyPalette(dayT);
        try {
          skyMat.uniforms.top.value.setHex(pal.top);
          skyMat.uniforms.horizon.value.setHex(pal.horizon);
          cloudMat.color.setHex(pal.cloud);
        } catch (e) { /* sky is cosmetic */ }
      }
      try { if (G.camera) sky.position.copy(G.camera.position); } catch (e) {}
      var reduceMotion = false;
      try {
        reduceMotion = !!(ctx.a11y && ctx.a11y.get && ctx.a11y.get().reduceMotion);
      } catch (e) { reduceMotion = false; }
      var drift = reduceMotion ? 0.25 : 1; /* calm sky in reduce-motion */
      clouds.forEach(function (c, i) {
        c.position.x += dt * drift * (1.1 + (i % 3) * 0.4);
        if (c.position.x > 520) c.position.x = -520;
      });
      birds.forEach(function (b, i) {
        b.position.x += dt * 7 * drift;
        if (!reduceMotion) b.position.y += Math.sin(S.t * 2 + i) * dt * 1.4;
        if (b.position.x > 320) b.position.x = -320;
        var flap = Math.sin(S.t * 9 + i * 1.7) * (reduceMotion ? 0.2 : 0.55);
        b.children.forEach(function (w) {
          w.rotation.z = (w.name === 'wingL' ? -flap : flap);
        });
      });

      /* ambient SFX scheduler (mutable: audio.play + save flag) */
      S.ambientT -= dt;
      if (S.ambientT <= 0) {
        S.ambientT = 4 + (Math.sin(S.t * 12.9898) * 0.5 + 0.5) * 5;
        if (up.ambient) play(ambientFor(p.x, p.z, dayT));
      }

      /* civilians: waypoint routines with pauses + gait */
      S.greetCd -= dt;
      civs.forEach(function (c) {
        var def = c.def, moving = 0;
        /* V27 routine depth: pace/pauses follow the time of day
           (morning joggers hurry, midday beachcombers linger). */
        var sched = routineSchedule(def.routine, dayT, SCHED_SCRATCH);
        if (def.speed > 0 && c.pauseT <= 0) {
          var tgt = def.pts[(c.leg + 1) % def.pts.length];
          var dx = tgt[0] - c.x, dz = tgt[1] - c.z;
          var d = Math.sqrt(dx * dx + dz * dz);
          if (d < 0.6) {
            c.leg = (c.leg + 1) % def.pts.length;
            var pause = routinePause(def.routine, c.leg);
            c.pauseT = pause === Infinity ? 0 : pause * sched.pauseMult;
          } else {
            var spd = def.speed * sched.speedMult;
            var stepLen = Math.min(d, spd * dt);
            c.x += dx / d * stepLen; c.z += dz / d * stepLen;
            c.heading = Math.atan2(dx, dz);
            moving = spd;
          }
        } else if (c.pauseT > 0) c.pauseT -= dt;
        /* friendly wave when Jerica is close (cooldown-gated toast) */
        var pdx = p.x - c.x, pdz = p.z - c.z;
        var pd = Math.sqrt(pdx * pdx + pdz * pdz);
        if (pd < 3.4 && !driving) {
          c.heading = Math.atan2(pdx, pdz);
          if (S.greetCd <= 0 && S.t - c.waved > 60) {
            c.waved = S.t; S.greetCd = 14;
            toast('👋 ' + def.name + ' the ' + def.routine + ' waves hello!');
          }
        }
        c.group.position.set(c.x, 0, c.z);
        var diff = c.heading - c.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        c.group.rotation.y += diff * Math.min(1, 5 * dt);
        if (c.pivots && c.pivots.hips) {
          c.phase += phaseRate(moving) * dt;
          /* V27 perf: skip gait/blink posing beyond cull distance */
          if (shouldPose(pdx * pdx + pdz * pdz)) {
            var pose = gaitPose(c.phase, speedTo01(moving), t + c.seed, GAIT);
            applyGait(c.pivots, pose, { hipY: c.hipY, hipX: 0,
              headYawExtra: Math.sin(t * 0.4 + c.seed) * 0.12 });
            /* idle variety while paused / picnicking / waiting */
            if (moving === 0 && !reduceMotion) {
              applyIdleVariety(c.pivots, idleVariety(c.seed, t, IDLE_SCRATCH), t, c.seed);
            }
            var bl = 1 + blinkAmount(t, c.seed) * 1.5;
            if (c.pivots.eyelidL) c.pivots.eyelidL.scale.y = (c.pivots.eyelidL.userData.restScaleY || 0.78) * bl;
            if (c.pivots.eyelidR) c.pivots.eyelidR.scale.y = (c.pivots.eyelidR.userData.restScaleY || 0.78) * bl;
          }
        } else {
          c.group.position.y = moving > 0 ? Math.abs(Math.sin(S.t * 7 + c.seed)) * 0.05 : 0;
        }
      });

      /* physics props: player + car knock them, gravity does the rest */
      var carPos = null;
      try {
        if (ctx.modules && ctx.modules.cars && ctx.modules.cars.currentCar) {
          carPos = ctx.modules.cars.currentCar();
        }
      } catch (e) { carPos = null; }
      props.forEach(function (pr) {
        var dx = pr.x - p.x, dz = pr.z - p.z;
        var d2 = dx * dx + dz * dz;
        if (!driving && d2 < 1.1 * 1.1 && speed > 1.2 && pr.rest) {
          propPush(pr, p.x, p.z, clamp(speed * 0.85, 2, 9));
          play(pr.kind === 'ball' ? 'bounce' : 'thud');
        }
        if (carPos) {
          var cdx = pr.x - carPos.x, cdz = pr.z - carPos.z;
          if (cdx * cdx + cdz * cdz < 2.0 * 2.0 && Math.abs(carPos.speed || 0) > 2 && pr.rest) {
            propPush(pr, carPos.x, carPos.z, clamp(Math.abs(carPos.speed) * 0.7, 3, 13));
            play('bounce');
          }
        }
        /* V27 perf: a settled prop needs no integration or mesh write
           until something knocks it again (propPush clears rest). */
        if (pr.rest && pr.y <= pr.r) return;
        propStep(pr, dt);
        /* keep props in the world + out of the deep water */
        pr.x = clamp(pr.x, -490, 490); pr.z = clamp(pr.z, -490, 87);
        if (pr.mesh) {
          pr.mesh.position.set(pr.x, pr.y, pr.z);
          if (pr.kind === 'ball') { pr.mesh.rotation.x = pr.rot; pr.mesh.rotation.z = pr.rot * 0.6; }
          else if (!pr.rest) pr.mesh.rotation.y = pr.rot * 0.4;
        }
      });

      /* vehicle suspension + impact shake on every roster car */
      try {
        var carsApi = ctx.modules && ctx.modules.cars;
        var list = (carsApi && carsApi.getCars) ? carsApi.getCars() : [];
        list.forEach(function (car) {
          var grp = carGroup(car.id);
          if (!grp) return;
          var body = (grp.userData && grp.userData.body) || grp;
          if (!S.susp[car.id]) { S.susp[car.id] = createSuspension(); S.lastCarSpeed[car.id] = 0; }
          var susp = S.susp[car.id];
          var prev = S.lastCarSpeed[car.id] || 0;
          var accel = dt > 0 ? (car.speed - prev) / dt : 0;
          S.lastCarSpeed[car.id] = car.speed;
          if (Math.abs(prev) > 6 && Math.abs(car.speed) < Math.abs(prev) * 0.45) {
            suspensionImpact(susp, Math.abs(prev - car.speed));
            play('thud');
          }
          var steerIn = (carPos && carPos.id === car.id) ? clamp(-(st.moveX || 0), -1, 1) : 0;
          var dist = Math.abs(car.speed) > 0.5
            ? Math.sin((car.x + car.z) * 0.55) * clamp(Math.abs(car.speed) / 60, 0, 0.09) : 0;
          suspensionStep(susp, { accel: clamp(accel, -14, 14), steer: steerIn,
                                 speed: car.speed, bump: dist }, dt);
          var shakeY = susp.shake > 0 ? Math.sin(S.t * 55) * 0.03 * susp.shake : 0;
          body.position.y = susp.heave + shakeY;
          body.rotation.x = susp.pitch;
          body.rotation.z = susp.roll + (susp.shake > 0 ? Math.sin(S.t * 47) * 0.02 * susp.shake : 0);
        });
      } catch (e) { /* suspension is cosmetic */ }

      if (!driving && !G.cutsceneLock) {
        /* vault: sprint at a bench + jump = hop clean over it */
        S.vaultCd -= dt;
        if (st.jump && S.vaultCd <= 0) {
          var spot = vaultCheck(p.x, p.z, speed, true, VAULT_SPOTS);
          if (spot && (p.grounded || (p.y || 0) < 0.6)) {
            p.vy = Math.max(p.vy || 0, 6.4);
            p.grounded = false;
            var vl = speed || 1;
            p.vx += (p.vx / vl) * 2.2; p.vz += (p.vz / vl) * 2.2;
            S.vaultCd = 0.9; up.vaults += 1;
            play('whoosh');
            if (up.vaults === 1) toast('🤸 Vault! Sprint + jump hops benches and crates.');
            persist();
          }
        }
        /* ivy climb: hold USE/E at a climb wall to scramble up */
        var wall = climbCheck(p.x, p.z, p.y || 0, CLIMB_WALLS);
        if (wall && (st.interactHeld || st.interact)) {
          p.y = Math.min(wall.top + 0.05, (p.y || 0) + dt * 2.3);
          p.vy = 0; p.grounded = p.y >= wall.top;
          if (G.jerica) G.jerica.position.y = p.y;
          if (p.y >= wall.top && S.climbToastT <= 0) {
            S.climbToastT = 20; up.climbs += 1; play('checkpoint');
            toast('🧗 You climbed the ' + wall.name + '!');
            persist();
          }
        }
        S.climbToastT -= dt;
        /* shoreline paddle-swim: bob + splash in the shallows */
        var sw = swimState(p.x, p.z);
        if (sw.swimming && p.grounded) {
          var bob = Math.sin(S.t * 3.2) * 0.09 * (0.4 + sw.depth);
          if (G.jerica) G.jerica.position.y = bob - sw.depth * 0.32;
          if (speed > 1 && Math.sin(S.t * 6) > 0.92) play('splash');
          if (S.swimToastT <= 0) {
            S.swimToastT = 45; up.swims += 1;
            toast('🏊 Paddle time! The shallows are safe — deep water is for looking.');
            persist();
          }
        }
        S.swimToastT -= dt;
        /* ragdoll-lite cartoon tumble after a hard landing */
        if (!S.prevGrounded && p.grounded && S.prevVy < -11 && S.tumbleT <= 0) {
          var rag = ragdollLite(-S.prevVy);
          if (rag.tumble) {
            S.tumbleT = rag.time; S.tumbleDur = rag.time; S.tumbleTurns = rag.turns;
            play('bounce');
            toast('🤪 Whoa — cartoon tumble! Shake it off, Jerica.');
          }
        }
        if (S.tumbleT > 0 && G.jerica) {
          S.tumbleT -= dt;
          if (reduceMotion) {
            /* no spin for motion-sensitive players — just settle */
            G.jerica.rotation.x = 0;
            if (S.tumbleT <= 0) G.jerica.position.y = p.y || 0;
          } else {
            var k = clamp(1 - S.tumbleT / Math.max(0.01, S.tumbleDur), 0, 1);
            G.jerica.rotation.x = Math.sin(k * Math.PI * 2 * S.tumbleTurns) * (1 - k) * 0.9;
            G.jerica.position.y = Math.sin(k * Math.PI) * 0.35;
            if (S.tumbleT <= 0) { G.jerica.rotation.x = 0; G.jerica.position.y = p.y || 0; }
          }
        }
      }
      S.prevVy = p.vy || 0;
      S.prevGrounded = !!p.grounded;
    }

    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
    api.update = step;
    return api;
  } catch (err) {
    try { console.warn('[upgrade-wave] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return null;
  }
}
export default { init: init };
