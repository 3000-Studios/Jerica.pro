/* JERICA'S CITY — drivable cars (JC-P4-00 Phase A, cars worker).
   Pink Turbo Jeep (renamed JC-P4-02 rebase — T2's Turbo Jeep already
   exists near the plaza; same model) + sedan + pickup + sportscar. Reuses the
   proven arcade physics in /lib/city/city-car.js (stepCar bicycle
   model) — no new car physics written here. Collision reuses the
   base game's axis-separated circle-vs-AABB push-out
   (resolveMove/movePlayer pattern) with the car as a circle,
   substepped so a fast car can never tunnel a thin wall.
   District 1 is untouched: cars only READ the live collider set
   (ctx.G.colliders, which the coordinator merges with the districts
   module) and the WORLD data; nothing in the base game is edited.
   Node-safe: every document/window access is guarded; init() never
   throws; in Node the logic runs with no meshes (scene optional). */
import * as THREE from '/lib/three.module.min.js';
import { carGeometries, carMaterials, makeCar, stepCar } from '/lib/city/city-car.js';
import { impactDamage, vehicleHealthState, vehicleCapSpeed, vehicleRepairStep, applyVehicleDamage } from '/game/jeep.js?v=25'; /* T4: shared vehicle-health math (hosted in jeep.js) */

var TAU = Math.PI * 2;
var CAR_RADIUS = 1.4;          /* collision circle radius (m) */
var PROMPT_RANGE = 3.4;        /* walk-up distance for the E prompt */
var MAX_SUBSTEP = 0.2;         /* m per physics substep — matches movePlayer */

/* ------------------------------------------------------------------ */
/* Roster — spawn spots on the SHARED Phase A grid. District 1 is
   cell (0,0); avenues are 20 m wide on the cell boundaries.
   - Jeep: spawn plaza, District 1 (she finds it immediately).
   - Sedan: Crystal Ave east shoulder, frontage of Crystal Shopping
     cell (-200, 0).
   - Pickup: Rainbow Rd south shoulder, frontage of Rainbow Estates
     cell (-200, 200).
   - Sportscar: Starlight Blvd north shoulder, frontage of Racing & Aviation
     cell (0, -400).
   The three out-of-D1 cars sit ON roads (guaranteed open by the
   shared grid) so no district building can ever spawn on top of
   them. All four need WORLD.half = 500 (Phase A growth); the Jeep
   alone also works in the V6 half = 100 base. */
export var ROSTER = [
  {
    id: 'jeep', name: 'Pink Turbo Jeep', kind: 'jeep', paint: 0xff5da2, /* JC-P4-02 rebase: renamed — the T2 Turbo Jeep already exists near the plaza (14,-18) and both prompts said 'Turbo Jeep'; same model, pink open-top; id/logic untouched */
    blurb: 'Open-top, roll bars, speaker wall, turbo. Jerica\u2019s signature ride.',
    spec: { maxF: 34, maxR: 10, acc: 11, steerK: 1.0, turbo: true, boostMax: 200 },
    spawn: { x: 5, z: 30, heading: Math.PI }, radius: CAR_RADIUS /* JC-P4-00 integration: was (8,30) — 1 m from the plaza lamp collider at (9,30); (5,30) is clear */
  },
  {
    id: 'sedan', name: 'Crystal Sedan', kind: 'sedan', paint: 0x7fd4ff,
    blurb: 'Balanced all-rounder, parked on Crystal Ave by Crystal Shopping.',
    spec: { maxF: 30, maxR: 9, acc: 10, steerK: 1.0 },
    spawn: { x: -106, z: 10, heading: Math.PI }, radius: CAR_RADIUS
  },
  {
    id: 'pickup', name: 'Rainbow Pickup', kind: 'pickup', paint: 0xffb000,
    blurb: 'Slower, tougher work truck, parked on Rainbow Rd by Rainbow Estates.',
    spec: { maxF: 24, maxR: 8, acc: 8, steerK: 0.9 },
    spawn: { x: -200, z: 106, heading: Math.PI / 2 }, radius: 1.5
  },
  {
    id: 'sportscar', name: 'Starlight Sportscar', kind: 'sportscar', paint: 0xb6ff42,
    blurb: 'Fastest, twitchiest — parked on Starlight Blvd by Racing & Aviation.',
    spec: { maxF: 40, maxR: 10, acc: 13, steerK: 1.15 },
    spawn: { x: 30, z: -306, heading: Math.PI / 2 }, radius: CAR_RADIUS
  }
];
export var SPECS = {};
ROSTER.forEach(function (d) { SPECS[d.id] = d.spec; });

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function hasDom() { return typeof document !== 'undefined' && document && document.createElement; }

/* ---------------- pure collision (Node-testable) ------------------ */
/* Same axis-separated circle-vs-AABB push-out as the base game's
   resolveMove, but with the world half passed in (Phase A grows it
   100 -> 500) instead of reading the module's WORLD. */
export function resolveCarMove(x, z, nx, nz, r, colliders, half) {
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
  px = Math.max(-half, Math.min(half, px));
  pz = Math.max(-half, Math.min(half, pz));
  return { x: px, z: pz };
}

/* True when a point (with player radius) sits inside any solid
   footprint: building AABBs + the cafe interior. Used for exit
   placement — Jerica must never be put inside a building. */
export function pointBlocked(x, z, r, colliders, world) {
  var i, c;
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) return true;
  }
  if (world && world.buildings) {
    for (i = 0; i < world.buildings.length; i++) {
      var b = world.buildings[i];
      if (x > b.x - b.w / 2 - r && x < b.x + b.w / 2 + r &&
          z > b.z - b.d / 2 - r && z < b.z + b.d / 2 + r) return true;
    }
  }
  if (world && world.cafe) {
    var cf = world.cafe;
    if (x > cf.minX - r && x < cf.maxX + r && z > cf.minZ - r && z < cf.maxZ + r) return true;
  }
  return false;
}

/* Exit candidates, in order: right side, left side, front, rear of
   the car, then the car's own spot. First spot that is open ground
   (not inside any collider / building / cafe, inside the world)
   wins; null when there is no room — the caller must refuse the
   exit then, never place Jerica inside a building. */
export function findExitSpot(car, colliders, world, half) {
  var fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  var rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
  var cands = [
    { x: car.x + rx * 2.3, z: car.z + rz * 2.3 },
    { x: car.x - rx * 2.3, z: car.z - rz * 2.3 },
    { x: car.x + fx * 3.6, z: car.z + fz * 3.6 },
    { x: car.x - fx * 3.6, z: car.z - fz * 3.6 },
    { x: car.x, z: car.z }
  ];
  for (var i = 0; i < cands.length; i++) {
    var p = cands[i];
    if (Math.abs(p.x) > half - 0.4 || Math.abs(p.z) > half - 0.4) continue;
    if (!pointBlocked(p.x, p.z, 0.35, colliders, world)) return p;
  }
  return null;
}

/* One substepped drive step: stepCar physics in <=0.2 m slices, each
   slice collision-resolved against the building AABBs. A hit just
   stops/slides the car (resolveCarMove pushes it out along the free
   axis); speed is never bounced and there is no damage model.
   `others` = parked cars to push out of (circle vs circle). */
export function moveCar(c, inp, dt, spec, colliders, half, others) {
  if (!dt || dt <= 0) dt = 0.016;
  if (dt > 0.05) dt = 0.05;
  var dist = Math.abs(c.speed || 0) * dt + 0.2;
  var steps = Math.max(1, Math.ceil(dist / MAX_SUBSTEP));
  var h = dt / steps, i, j, f, o, dx, dz, d, minD;
  for (i = 0; i < steps; i++) {
    var ox = c.x, oz = c.z;
    stepCar(c, inp, h, spec);
    f = resolveCarMove(ox, oz, c.x, c.z, CAR_RADIUS, colliders, half);
    c.x = f.x; c.z = f.z;
    if (others) {
      for (j = 0; j < others.length; j++) {
        o = others[j];
        if (o === c) continue;
        dx = c.x - o.x; dz = c.z - o.z;
        d = Math.sqrt(dx * dx + dz * dz);
        minD = CAR_RADIUS + (o.radius || CAR_RADIUS);
        if (d < minD && d > 0.0001) {
          c.x = o.x + dx / d * minD;
          c.z = o.z + dz / d * minD;
        } else if (d <= 0.0001) {
          c.x = o.x + minD; /* exactly on top: nudge east */
        }
      }
    }
  }
  return c;
}

/* ---------------- save ------------------ */
export function applyCarSaveDefaults(save, half) {
  if (!save || typeof save !== 'object') save = {};
  var h = (typeof half === 'number' && half > 0) ? half : 500;
  if (!save.cars || typeof save.cars !== 'object') save.cars = {};
  ROSTER.forEach(function (d) {
    var s = save.cars[d.id];
    var ok = s && typeof s === 'object' &&
      typeof s.x === 'number' && isFinite(s.x) &&
      typeof s.z === 'number' && isFinite(s.z) &&
      typeof s.heading === 'number' && isFinite(s.heading) &&
      Math.abs(s.x) <= h && Math.abs(s.z) <= h;
    if (!ok) save.cars[d.id] = { x: d.spawn.x, z: d.spawn.z, heading: d.spawn.heading };
    if (typeof save.cars[d.id].health !== 'number' || !isFinite(save.cars[d.id].health)) save.cars[d.id].health = 100; /* T4 */
  });
  return save;
}

/* ---------------- Jeep / variant meshes ------------------ */
/* "JERICA" lettering in the game's sign style (canvas fillText only
   — the same calls the Node harness stubs). Falls back to a plain
   panel when there is no canvas (Node without a stub). */
function jericaLettering(THREE, color) {
  try {
    if (!hasDom()) return null;
    var cv = document.createElement('canvas');
    cv.width = 512; cv.height = 96;
    var g = cv.getContext('2d');
    if (!g || typeof g.fillText !== 'function') return null;
    g.clearRect(0, 0, 512, 96);
    g.font = '900 56px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = color; g.shadowBlur = 22;
    g.fillStyle = color;
    g.fillText('JERICA', 256, 50);
    g.shadowBlur = 0; g.fillStyle = '#ffffff';
    g.fillText('JERICA', 256, 50);
    var tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  } catch (e) { return null; }
}

function buildCarMesh(THREE, def) {
  var geo = carGeometries();
  var mats = carMaterials(def.paint, true);
  var group = makeCar(geo, mats);
  var body = group.userData.body;
  /* find the glass cabin mesh (its geometry is the cabin geometry) */
  var cabin = null;
  if (body) {
    for (var i = 0; i < body.children.length; i++) {
      if (body.children[i].geometry === geo.cabin) { cabin = body.children[i]; break; }
    }
  }
  if (def.kind === 'jeep') {
    /* open-top: no cabin roof; roll bars + rear speaker wall + JERICA lettering */
    if (cabin) body.remove(cabin);
    var barMat = new THREE.MeshStandardMaterial({ color: 0x1a1b1f, metalness: 0.8, roughness: 0.35 });
    var barR = 0.06;
    function rollBar(x, z, tiltZ) {
      var bar = new THREE.Mesh(new THREE.CylinderGeometry(barR, barR, 1.5, 8), barMat);
      bar.position.set(x, 1.35, z);
      if (tiltZ) bar.rotation.x = tiltZ;
      bar.castShadow = true;
      body.add(bar);
      return bar;
    }
    rollBar(0.72, 0.9, -0.25); rollBar(-0.72, 0.9, -0.25);
    rollBar(0.72, -0.9, 0.25); rollBar(-0.72, -0.9, 0.25);
    /* cross bars over the cabin (front + rear hoops) */
    [[0.9], [-0.9]].forEach(function (p) {
      var cross = new THREE.Mesh(new THREE.CylinderGeometry(barR, barR, 1.5, 8), barMat);
      cross.rotation.z = Math.PI / 2;
      cross.position.set(0, 2.05, p[0]);
      cross.castShadow = true;
      body.add(cross);
    });
    /* rear speaker wall: two stacked boxes + visible speaker cones */
    var wallMat = new THREE.MeshStandardMaterial({ color: 0x14141a, roughness: 0.85 });
    var coneMat = new THREE.MeshStandardMaterial({ color: 0x22222c, metalness: 0.6, roughness: 0.4 });
    var wall = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 0.28), wallMat);
    wall.position.set(0, 1.15, -1.95);
    wall.castShadow = true;
    body.add(wall);
    [[-0.42, 1.38], [0.42, 1.38], [-0.42, 0.92], [0.42, 0.92]].forEach(function (p) {
      var cone = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 16), coneMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(p[0], p[1], -2.1);
      body.add(cone);
    });
    /* JERICA lettering on both flanks */
    var tex = jericaLettering(THREE, '#ff5da2');
    if (tex) {
      var lm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false });
      [1, -1].forEach(function (side) {
        var plate = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.32), lm);
        plate.position.set(side * 0.96, 0.62, 0.1);
        plate.rotation.y = side * Math.PI / 2;
        body.add(plate);
      });
    }
  } else if (def.kind === 'pickup') {
    /* open bed: no cabin, bed walls + toolbox */
    if (cabin) body.remove(cabin);
    var bedMat = new THREE.MeshStandardMaterial({ color: def.paint, metalness: 0.45, roughness: 0.35 });
    [[0.78, -1.2, 0.08, 1.9], [-0.78, -1.2, 0.08, 1.9]].forEach(function (p) {
      var wall2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 1.9), bedMat);
      wall2.position.set(p[0], 1.1, p[1]);
      wall2.castShadow = true;
      body.add(wall2);
    });
    var tail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 0.08), bedMat);
    tail.position.set(0, 1.1, -2.14);
    tail.castShadow = true;
    body.add(tail);
    var box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x2a2c33, metalness: 0.7, roughness: 0.4 }));
    box.position.set(0, 1.15, -0.6);
    box.castShadow = true;
    body.add(box);
  } else if (def.kind === 'sportscar') {
    /* low, sleek: squash the body group a touch */
    body.scale.y = 0.86;
    body.position.y = 0.05;
  }
  group.userData.headMat = mats.head;
  group.traverse(function (o) { if (o.isMesh) o.receiveShadow = false; });
  return group;
}

/* ---------------- module state ------------------ */
var CTX = null;
var S = null; /* reset in init */

function defaultState() {
  return {
    cars: [],            /* {def, group, state:{x,z,heading,speed,steer,wheelRot,boost}} */
    driving: null,       /* runtime car record while driving */
    nearest: null,       /* car in prompt range while on foot */
    promptEl: null, hintEl: null, styleEl: null,
    wasBoosting: false, persistT: 0, lightsOn: true,
    chase: null,         /* smoothed chase-camera position */
    jericaHidden: false
  };
}

function collidersNow() {
  try {
    if (CTX && CTX.G && CTX.G.colliders && CTX.G.colliders.length) return CTX.G.colliders;
  } catch (e) { /* fall through */ }
  return [];
}
function worldNow() {
  try { if (CTX && CTX.WORLD) return CTX.WORLD; } catch (e) { /* ignore */ }
  return { half: 100, buildings: [], cafe: null };
}
function halfNow() {
  var w = worldNow();
  return (typeof w.half === 'number' && w.half > 0) ? w.half : 100;
}
function toast(msg) {
  try { if (CTX && typeof CTX.toast === 'function') CTX.toast(msg); } catch (e) { /* ignore */ }
}
function persist() {
  try {
    if (!CTX || !CTX.save) return;
    CTX.save.cars = {};
    S.cars.forEach(function (c) {
      CTX.save.cars[c.def.id] = { x: c.state.x, z: c.state.z, heading: c.state.heading, health: c.state.health };
    });
    if (typeof CTX.persist === 'function') CTX.persist();
  } catch (e) { /* saving must never break driving */ }
}
function playSfx(name) {
  try {
    if (CTX && CTX.audio && typeof CTX.audio.play === 'function') CTX.audio.play(name);
  } catch (e) { /* silent without audio */ }
}

/* ---------------- touch / prompt DOM ------------------ */
function ensureDom() {
  if (!hasDom() || S.promptEl) return;
  try {
    /* (style injection removed — JC-P4-02 rebase: the #carsPrompt/#carsHint
       rules now live in linked game.css. The live CSP style-src 'self'
       refused the injected <style>, so the drive prompt rendered unstyled.) */
    S.styleEl = null;
    var p = document.createElement('button');
    p.id = 'carsPrompt';
    p.type = 'button';
    p.addEventListener('click', function () { tryMount(S.nearest); });
    document.body.appendChild(p);
    S.promptEl = p;
    var h = document.createElement('div');
    h.id = 'carsHint';
    h.textContent = 'W/S drive \u00b7 A/D steer \u00b7 Shift turbo \u00b7 Space handbrake \u00b7 F get out';
    document.body.appendChild(h);
    S.hintEl = h;
  } catch (e) { /* DOM is optional */ }
}
function showPrompt(car) {
  if (!S.promptEl) return;
  var touch = false;
  try { touch = typeof window !== 'undefined' && window && ('ontouchstart' in window); } catch (e) { /* ignore */ }
  S.promptEl.textContent = touch
    ? '\uD83D\uDE97 Tap DRIVE \u2014 ' + car.def.name
    : 'Press E to drive \u2014 ' + car.def.name;
  S.promptEl.classList.add('show');
}
function hidePrompt() {
  if (S.promptEl) S.promptEl.classList.remove('show');
}
function setBodyDriving(on) {
  try {
    if (typeof document !== 'undefined' && document && document.body && document.body.classList) {
      if (on) document.body.classList.add('driving');
      else document.body.classList.remove('driving');
    }
  } catch (e) { /* ignore */ }
}

/* ---------------- mount / exit ------------------ */
function tryMount(car) {
  if (!car || S.driving) return false;
  try {
    var G = CTX.G;
    S.driving = car;
    car.state.speed = 0; car.state.steer = 0;
    if (G && G.input && typeof G.input.setMode === 'function') G.input.setMode('drive');
    setBodyDriving(true);
    hidePrompt();
    if (G && G.jerica) { G.jerica.visible = false; S.jericaHidden = true; }
    if (G && G.player) { G.player.vx = 0; G.player.vz = 0; G.player.vy = 0; G.player.y = 0; G.player.grounded = true; }
    S.chase = null;
    S.persistT = 0;
    playSfx('car');
    if (car.state.health <= 0) toast('\uD83D\uDD27 This car is WRECKED \u2014 it can only crawl. Take it back to where it parks and leave it there for the pit crew!');
    else toast('\uD83D\uDE97 Driving the ' + car.def.name + ' \u2014 W/S gas, A/D steer, Shift turbo, Space handbrake, F to get out');
    if (S.hintEl) {
      S.hintEl.classList.add('show');
      setTimeout(function () { try { if (S.hintEl) S.hintEl.classList.remove('show'); } catch (e) { /* ignore */ } }, 6000);
    }
    try { if (CTX && typeof CTX.setObjective === 'function') CTX.setObjective('Cruising in the ' + car.def.name + ' \u2014 explore every district!'); } catch (e) { /* ignore */ }
    return true;
  } catch (e) { S.driving = null; return false; }
}

function tryExit() {
  if (!S.driving) return false;
  try {
    var G = CTX.G;
    var car = S.driving;
    var spot = findExitSpot(car.state, collidersNow(), worldNow(), halfNow());
    if (!spot) {
      toast('No room to get out here \u2014 drive somewhere open first');
      return false;
    }
    S.driving = null;
    if (G && G.input && typeof G.input.setMode === 'function') G.input.setMode('walk');
    setBodyDriving(false);
    if (G && G.player) {
      G.player.x = spot.x; G.player.z = spot.z;
      G.player.y = 0; G.player.vy = 0; G.player.vx = 0; G.player.vz = 0;
      G.player.grounded = true; G.player.heading = car.state.heading;
    }
    if (G && G.jerica) {
      G.jerica.visible = true; S.jericaHidden = false;
      G.jerica.position.set(spot.x, 0, spot.z);
      G.jerica.rotation.y = car.state.heading;
    }
    if (G && G.cam) G.cam.yaw = car.state.heading;
    if (S.hintEl) S.hintEl.classList.remove('show');
    persist();
    toast('Parked the ' + car.def.name + ' \u2014 it stays right here');
    return true;
  } catch (e) { return false; }
}

/* ---------------- per-frame update ------------------ */
function syncMeshes() {
  if (!S) return;
  S.cars.forEach(function (c) {
    if (!c.group) return;
    c.group.position.set(c.state.x, 0, c.state.z);
    c.group.rotation.y = c.state.heading;
    /* T4: smoke follows the damage state */
    if (c.smoke) {
      try {
        var stt = vehicleHealthState(c.state.health);
        var on = stt === 'smoking' || stt === 'wrecked';
        c.smoke.visible = on;
        if (on) {
          var sc = (stt === 'wrecked' ? 1.5 : 1.05) + Math.sin(performance.now() / 140) * 0.15;
          c.smoke.scale.set(sc, sc, 1);
          c.smoke.material.opacity = stt === 'wrecked' ? 0.65 : 0.42;
        }
      } catch (e) { /* smoke is cosmetic */ }
    }
  });
}

function inputState() {
  try {
    if (CTX && CTX.G && CTX.G.input && CTX.G.input.state) return CTX.G.input.state;
  } catch (e) { /* ignore */ }
  return {};
}

export function update(dt, t) {
  if (!S || !CTX || !CTX.G) return;
  try {
    dt = clamp(dt || 0.016, 0, 0.05);
    var G = CTX.G;
    var st = inputState();
    var i, car;

    if (S.driving) {
      car = S.driving;
      /* E (interact edge) gets out — consume it so DAD/phone never double-fire */
      if (st.interact) { st.interact = false; tryExit(); return; }
      if (st.lights) { /* GTA D-pad Down / L: headlights */
        st.lights = false; S.lightsOn = !S.lightsOn;
        if (car.group && car.group.userData.headMat) car.group.userData.headMat.emissiveIntensity = S.lightsOn ? 0.6 : 0.03;
        toast(S.lightsOn ? '💡 Headlights on' : '💡 Headlights off');
      }
      /* drive input: W/S throttle, A/D steer (D = turn right — steer
         sign is negated; see derivation in the code comments below),
         Shift turbo (Jeep), Space brake. Touch GAS/BRAKE already fold
         into moveY and TURBO into state.boost via jadon-input drive
         mode; the joystick feeds moveX/moveY the same way. */
      var inp = {
        throttle: clamp(st.moveY || 0, -1, 1),
        steer: clamp(-(st.moveX || 0), -1, 1),
        brake: false, /* LT/S/BRAKE already fold into throttle (brake/reverse) */
        turbo: !!st.boost,
        handbrake: !!st.handbrakeHeld /* GTA A/Space/HANDBRAKE: hard stop + drift steering */
      };
      var others = [];
      for (i = 0; i < S.cars.length; i++) if (S.cars[i] !== car) others.push(S.cars[i].state);
      var spdBefore = car.state.speed || 0;
      var pxBefore = car.state.x, pzBefore = car.state.z;
      moveCar(car.state, inp, dt, car.def.spec, collidersNow(), halfNow(), others);
      /* T4: vehicle damage — stepCar keeps its speed into a wall, so
         compare wanted vs actual travel: a wall that eats the travel
         also eats the speed (Jeep rule) and costs health. The damage
         state then caps the top speed (wrecked = 2.2 m/s crawl). */
      var wantedD = Math.abs(spdBefore) * dt;
      var movedX = car.state.x - pxBefore, movedZ = car.state.z - pzBefore;
      var gotD = Math.sqrt(movedX * movedX + movedZ * movedZ);
      if (car.state.dmgCd > 0) car.state.dmgCd -= dt;
      if (wantedD > 0.05 && gotD < wantedD * 0.4) {
        car.state.speed *= 0.25;
        var dmg = impactDamage(Math.abs(spdBefore), Math.abs(car.state.speed));
        if (dmg > 0 && car.state.dmgCd <= 0) {
          car.state.health = applyVehicleDamage(car.state.health, dmg);
          car.state.dmgCd = 0.35; car.state.repairDone = false;
          playSfx('splat');
          toast('💥 Bump! The ' + car.def.name + ' took ' + dmg + ' damage — 🚗 ' + Math.round(car.state.health) + '%');
          persist();
        }
      }
      var cap = vehicleCapSpeed(car.state.health, (car.def.spec && car.def.spec.maxF) || 31);
      if (Math.abs(car.state.speed) > cap) car.state.speed = Math.sign(car.state.speed) * cap;
      if (inp.turbo && !S.wasBoosting) playSfx('car');
      S.wasBoosting = inp.turbo;
      /* keep Jerica seated + hidden: the base step() still walks her
         from the same poll, so re-seat her every frame after it. */
      if (G.player) {
        G.player.x = car.state.x; G.player.z = car.state.z;
        G.player.y = 0; G.player.vy = 0; G.player.vx = 0; G.player.vz = 0;
        G.player.grounded = true; G.player.heading = car.state.heading;
      }
      if (G.jerica) {
        G.jerica.visible = false;
        G.jerica.position.set(car.state.x, 0, car.state.z);
        G.jerica.rotation.y = car.state.heading;
      }
      /* chase camera: behind the car, smoothed; overrides the base
         orbit camera for this frame (module updates run after it). */
      if (G.camera) {
        var fx = Math.sin(car.state.heading), fz = Math.cos(car.state.heading);
        var dx = car.state.x - fx * 9, dz = car.state.z - fz * 9, dy = 3.4;
        if (!S.chase) S.chase = { x: dx, y: dy, z: dz };
        var k = 1 - Math.exp(-6 * dt);
        S.chase.x += (dx - S.chase.x) * k;
        S.chase.y += (dy - S.chase.y) * k;
        S.chase.z += (dz - S.chase.z) * k;
        G.camera.position.set(S.chase.x, S.chase.y, S.chase.z);
        try { G.camera.lookAt(car.state.x + fx * 5, 1.2, car.state.z + fz * 5); } catch (e) { /* ignore */ }
        if (G.cam) G.cam.yaw = car.state.heading;
      }
      /* wheels: spin + front steer */
      if (car.group && car.group.userData && car.group.userData.wheels) {
        car.group.userData.wheels.forEach(function (w) {
          if (w.userData && w.userData.spin) w.userData.spin.rotation.x = car.state.wheelRot || 0;
          if (w.userData && w.userData.front) w.rotation.y = (car.state.steer || 0) * 0.55;
        });
      }
      syncMeshes();
      /* persist where she leaves it, every ~5 s while driving */
      S.persistT += dt;
      if (S.persistT >= 5) { S.persistT = 0; persist(); }
      return;
    }

    /* on foot: nearest car + prompt + mount */
    var p = G.player;
    S.nearest = null;
    if (p) {
      var best = null, bestD = PROMPT_RANGE;
      for (i = 0; i < S.cars.length; i++) {
        car = S.cars[i];
        var ddx = p.x - car.state.x, ddz = p.z - car.state.z;
        var d = Math.sqrt(ddx * ddx + ddz * ddz);
        if (d < bestD) { bestD = d; best = car; }
      }
      S.nearest = best;
    }
    /* T4: a car parked back at its own spawn spot gets repaired by
       the pit crew over time (get out and leave it home). */
    for (i = 0; i < S.cars.length; i++) {
      car = S.cars[i];
      if (car.state.health < 100) {
        var rdx = car.state.x - car.def.spawn.x, rdz = car.state.z - car.def.spawn.z;
        if (Math.sqrt(rdx * rdx + rdz * rdz) <= 3) {
          car.state.health = vehicleRepairStep(car.state.health, dt);
          if (car.state.health >= 100 && !car.state.repairDone) {
            car.state.repairDone = true;
            toast('🔧 The pit crew patched the ' + car.def.name + ' back to 100%!');
            persist();
          }
        }
      }
    }
    if (S.nearest) {
      showPrompt(S.nearest);
      if (st.interact) { st.interact = false; tryMount(S.nearest); }
    } else {
      hidePrompt();
    }
  } catch (e) {
    try { console.warn('[cars] update failed:', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
  }
}

/* ---------------- init ------------------ */
export function init(ctx) {
  try {
    CTX = ctx || null;
    S = defaultState();
    if (!CTX) return false;
    var THREE = (CTX && CTX.THREE) || null;
    /* save: additive defaults, old saves load fine */
    try { applyCarSaveDefaults(CTX.save, halfNow()); } catch (e) { /* ignore */ }
    var saved = (CTX.save && CTX.save.cars) || {};
    /* build the roster (meshes only when a scene exists — Node runs
       the logic with no meshes at all) */
    var scene = null;
    try { scene = CTX.G && CTX.G.scene ? CTX.G.scene : null; } catch (e) { scene = null; }
    ROSTER.forEach(function (def) {
      var s = saved[def.id] || def.spawn;
      var state = {
        x: s.x, z: s.z, heading: s.heading,
        speed: 0, steer: 0, wheelRot: 0, boost: def.spec.boostMax || 0,
        radius: def.radius,
        health: (typeof s.health === 'number' && isFinite(s.health)) ? s.health : 100, /* T4 */
        dmgCd: 0, repairDone: false
      };
      var group = null;
      if (scene && THREE) {
        try {
          group = buildCarMesh(THREE, def);
          group.position.set(state.x, 0, state.z);
          group.rotation.y = state.heading;
          group.name = 'car-' + def.id;
          scene.add(group);
        } catch (e) {
          try { console.warn('[cars] mesh build failed for ' + def.id + ':', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
          group = null;
        }
      }
      /* T4: damage smoke sprite (same canvas-gradient recipe as the
         Jeep's), parked over the hood, shown when smoking/wrecked. */
      var smoke = null;
      if (group && THREE) {
        try {
          var _cv = document.createElement('canvas'); _cv.width = 64; _cv.height = 64;
          var _cx = _cv.getContext('2d');
          var _gr = _cx.createRadialGradient(32, 32, 4, 32, 32, 30);
          _gr.addColorStop(0, 'rgba(72,72,80,0.85)');
          _gr.addColorStop(1, 'rgba(72,72,80,0)');
          _cx.fillStyle = _gr; _cx.fillRect(0, 0, 64, 64);
          smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(_cv), transparent: true, depthWrite: false }));
          smoke.position.set(0, 1.1, 0.85);
          smoke.visible = false;
          group.add(smoke);
        } catch (e) { smoke = null; }
      }
      S.cars.push({ def: def, group: group, state: state, smoke: smoke });
    });
    ensureDom();
    try {
      if (CTX && typeof CTX.registerUpdate === 'function') CTX.registerUpdate(update);
    } catch (e) { /* frame updates are optional */ }
    return true;
  } catch (e) {
    try { console.warn('[cars] init failed (game still playable):', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export function isDriving() { return !!(S && S.driving); }
export function currentCar() {
  if (!S || !S.driving) return null;
  var c = S.driving;
  return { id: c.def.id, name: c.def.name, x: c.state.x, z: c.state.z, heading: c.state.heading, speed: c.state.speed };
}
export function getCars() {
  if (!S) return [];
  return S.cars.map(function (c) {
    return { id: c.def.id, name: c.def.name, x: c.state.x, z: c.state.z, heading: c.state.heading, speed: c.state.speed };
  });
}
