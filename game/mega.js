/* JERICA'S CITY — MEGA UPGRADE (Boss proceed ruling 2026-12-16 on
   dc65cb4): drivable sister-city connections, destructible town +
   builder crew, CoD ADS hold/toggle spec. Mirrors the proven-live
   Jadon implementation (jadon-mega.js) adapted to Jerica's module
   contract: init(ctx) with ctx={THREE,G,WORLD,save,persist,toast,
   setObjective,registerUpdate,modules,...}; pure helpers first
   (Node-testable, no DOM/THREE at import), THREE builders inside
   init. PG cartoon damage only: paint splats, cracks, wobbly signs,
   debris — builders fix everything, buildings NEVER collapse.
   Save: additive only under save.mega={damage:{},adsToggle:false}
   in the existing jericas-city-save-v1 object. $0. */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
function lerp(a, b, k) { return a + (b - a) * k; }
function slug(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'building';
}
/* deterministic 0..1 hash so overlay pieces sit in the same place
   every session for a given structure id + piece index */
function hash01(str, i) {
  var h = 2166136261, s = String(str) + ':' + i;
  for (var k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 10000) / 10000;
}

/* ================= DRIVABLE SISTER-CITY CONNECTIONS =================
   East bridge -> Jadon's City; West bridge -> Dad Town (its own gate
   still applies on arrival). Decks ride the Rainbow Rd line (the
   existing E-W road at z=100 runs x -310..310): a flat approach
   apron joins the road end to the raised deck at |x| 428..498.
   The core clamps the player to WORLD.half=500 (resolveMove), so
   the travel trigger sits at |x|>492, safely before the clamp. */
export var DECK = {
  z: 100,            /* Rainbow Rd centre line */
  halfWidth: 7.5,    /* deck z-band: |z-100| <= 7.5 */
  approachFrom: 305, /* apron starts where Rainbow Rd ends (~310) */
  deckFrom: 428,     /* raised bridge deck starts */
  deckTo: 498,       /* deck end, inside the 500 clamp */
  trigger: 492,      /* travel line, before the clamp */
  lane: 3.2          /* right-hand lane offset from centre */
};
export var EXITS = [
  { id: 'jadon', name: "Jadon's City", dir: 1, roadZ: DECK.z,
    url: 'https://jadon.pro/city/', sign: "JADON'S CITY →", color: '#ffd21f' },
  { id: 'dad-town', name: 'Dad Town', dir: -1, roadZ: DECK.z,
    url: 'https://dad-town.pages.dev/dad-town/', sign: '← DAD TOWN', color: '#7fd4ff' }
];
export function exitById(id) {
  for (var i = 0; i < EXITS.length; i++) if (EXITS[i].id === id) return EXITS[i];
  return null;
}
/* On the deck past the trigger line? Returns the exit or null. */
export function exitAt(x, z) {
  if (!isFinite(x) || !isFinite(z)) return null;
  if (Math.abs(z - DECK.z) > DECK.halfWidth) return null;
  for (var i = 0; i < EXITS.length; i++) {
    var e = EXITS[i];
    if (e.dir > 0 && x > DECK.trigger) return e;
    if (e.dir < 0 && x < -DECK.trigger) return e;
  }
  return null;
}
/* Approaching a deck (for the one-shot signage toast). */
export function nearExit(x, z) {
  if (!isFinite(x) || !isFinite(z)) return null;
  if (Math.abs(z - DECK.z) > DECK.halfWidth + 6) return null;
  for (var i = 0; i < EXITS.length; i++) {
    var e = EXITS[i];
    if (Math.sign(x) === e.dir && Math.abs(x) > DECK.approachFrom - 25 &&
        Math.abs(x) <= DECK.trigger) return e;
  }
  return null;
}
/* CANONICAL sister-city handoff (all three cities, 2026-12-13):
   ?from=jerica[&vehicle=truck][&speed=N]
   vehicle=truck present only when driving; omit it on foot. Send
   canonical only; receivers also accept the legacy style below. */
export function handoffUrl(dest, opts) {
  var e = (dest && typeof dest === 'object') ? dest : exitById(dest);
  if (!e) return null;
  opts = opts || {};
  var speed = Math.round(clamp(Math.abs(num(opts.speed, 0)), 0, 40));
  var q = '?from=jerica'
    + (opts.inVehicle ? '&vehicle=truck' : '')
    + (speed >= 1 ? '&speed=' + speed : '');
  return e.url + q;
}
/* Arrival parse. Canonical: ?from=jadon|dad-town[&vehicle=truck]
   [&speed=N]. Legacy Jadon style: ?arrive=jerica&veh=1[&speed=N]
   (arriving INTO Jerica, so the sender was Jadon's City — east
   deck). The 'dadtown' spelling is accepted too. */
export function parseArrival(search) {
  var out = { from: null, inVehicle: false, speed: 0, legacy: false };
  if (!search || typeof search !== 'string') return out;
  var m = /[?&]from=([a-z-]+)/.exec(search);
  if (m) {
    var f = m[1] === 'dadtown' ? 'dad-town' : m[1];
    if (f === 'jadon' || f === 'dad-town') out.from = f;
  }
  if (!out.from) {
    var a = /[?&]arrive=([a-z-]+)/.exec(search);
    if (a && a[1] === 'jerica') { out.from = 'jadon'; out.legacy = true; }
  }
  out.inVehicle = /[?&]vehicle=truck\b/.test(search) || /[?&]veh=1\b/.test(search);
  var sp = /[?&]speed=([0-9]+(?:\.[0-9]+)?)/.exec(search);
  if (sp) out.speed = clamp(parseFloat(sp[1]) || 0, 0, 40);
  return out;
}
/* Arrival spawn: on the matching deck, right-hand lane, heading
   INTO town. Heading convention (core): forward=(sin h, cos h),
   so eastbound h=+PI/2, westbound h=-PI/2; cam.yaw uses the same
   convention (weapons.js ADS forward), so camYaw === heading. */
export function arrivalSpawn(from) {
  if (from === 'jadon') {
    return { x: 470, z: DECK.z - DECK.lane, heading: -Math.PI / 2,
             camYaw: -Math.PI / 2, road: 'east', from: 'jadon' };
  }
  if (from === 'dad-town' || from === 'dadtown') {
    return { x: -470, z: DECK.z + DECK.lane, heading: Math.PI / 2,
             camYaw: Math.PI / 2, road: 'west', from: 'dad-town' };
  }
  return null;
}
/* Velocity carried across the handoff. On foot the core tops out
   at sprint 8.6 m/s, so foot carry caps there; driving carry is
   reported in full (the receiving vehicle mount, when available,
   consumes it — see init). */
export function arrivalVelocity(from, speed, inVehicle) {
  var s = arrivalSpawn(from);
  if (!s) return null;
  var v = clamp(Math.abs(num(speed, 0)), 0, inVehicle ? 40 : 8.6);
  return { vx: Math.sin(s.heading) * v, vz: Math.cos(s.heading) * v, speed: v };
}

/* ================= CoD ADS SPEC =================
   Hold-to-ADS by default; toggle option flips on each aim press
   edge and persists as save.mega.adsToggle. k eases 0..1 in
   ~0.16 s (CoD snap); FOV zooms by the weapon's zoom (weapons.js
   already divides baseFov by zoom — adsFov is the same math with
   the ease applied); look sensitivity scales 0.55/zoom at full
   ADS; first-person past k>0.6. */
export var ADS_TIME = 0.16, ADS_SENS = 0.55, ADS_FP_K = 0.6;
export function createAdsState(opts) {
  opts = opts || {};
  return { k: 0, on: false, toggle: !!opts.toggle, prevHeld: false };
}
/* One frame of ADS state. held: aim input held; allowed: on foot,
   not driving, no cutscene. Pure: mutates and returns state plus
   the derived spec values. Idempotent-ish per frame — call once
   per frame from the module update. */
export function adsStep(st, held, allowed, dt, zoom) {
  st = st || createAdsState();
  dt = clamp(num(dt, 0), 0, 0.1);
  if (st.toggle) {
    if (held && !st.prevHeld && allowed) st.on = !st.on;
    if (!allowed) st.on = false;
  } else {
    st.on = !!held && !!allowed;
  }
  st.prevHeld = !!held;
  var target = st.on ? 1 : 0;
  var rate = dt / ADS_TIME;
  st.k = clamp(st.k + clamp(target - st.k, -rate, rate), 0, 1);
  return {
    on: st.on, k: st.k, toggle: st.toggle,
    firstPerson: st.k > ADS_FP_K,
    fovMul: adsFovMul(zoom, st.k),
    sensMul: adsSens(zoom, st.k)
  };
}
export function adsFovMul(zoom, k) {
  var z = clamp(num(zoom, 1), 1, 8);
  return lerp(1, 1 / z, clamp(num(k, 0), 0, 1));
}
export function adsFov(baseFov, zoom, k) {
  return num(baseFov, 64) * adsFovMul(zoom, k);
}
export function adsSens(zoom, k) {
  var z = clamp(num(zoom, 1), 1, 8);
  return lerp(1, ADS_SENS / z, clamp(num(k, 0), 0, 1));
}

/* ================= DESTRUCTIBLE TOWN + BUILDERS =================
   Structures: {id,x,z,hw,hd,h,name,maxHp}. HP 100. Damage kinds:
   paint (splat, small), melee (dent), vehicle (impact, scaled by
   speed), grenade (burst, API-only until a grenade hook exists).
   hp <= 40% -> 'busted', builder crew dispatched (travel delay,
   then repair ~2.4 hp/s: 40->100 in 25 s). Light damage is
   patched after a longer delay. Cap 14 simultaneously damaged
   structures (perf): damage to a 15th fresh structure is refused.
   Buildings never collapse — hp floors at 0, visuals are overlay
   splats/cracks/sign/debris only. Save = hp map for damaged ids. */
export var DAMAGE = { paint: 3, melee: 6, grenade: 26, vehicleBase: 8 };
export var BUST_FRAC = 0.4, MAX_DAMAGED = 14;
export var REPAIR_RATE = 2.4;       /* hp/s once the crew is on site */
export var CREW_TRAVEL_S = 4;       /* dispatch -> crew on site (busted) */
export var PATCH_DELAY_S = 18;      /* light damage -> patch crew */
export var STRUCTURE_TARGET = 36;

/* Vehicle impact damage from impact speed (m/s). Below 5 m/s a
   nudge, no damage; scales up, capped so one crash never busts a
   fresh building outright from full (max 45 < 60 needed). */
export function impactDamage(speed) {
  var s = Math.abs(num(speed, 0));
  if (s < 5) return 0;
  return Math.min(45, DAMAGE.vehicleBase + (s - 5) * 1.6);
}

/* Pick the destructible set: every WORLD.buildings entry (the 9
   downtown solids) plus an even stride sample of district
   buildings (ctx.districts shape: [{id,cx,cz,buildings:[{dx,dz,
   w,d,h,sign}]}]) up to `target`. Stable ids from district +
   sign + world coords, so save.mega.damage survives reordering. */
export function selectDestructibles(worldBuildings, districts, target) {
  target = Math.max(1, Math.floor(num(target, STRUCTURE_TARGET)));
  var out = [], seen = {};
  function add(id, x, z, w, d, h, name) {
    if (seen[id] || !isFinite(x) || !isFinite(z)) return;
    seen[id] = true;
    out.push({ id: id, x: x, z: z, hw: Math.max(1, num(w, 10) / 2),
               hd: Math.max(1, num(d, 10) / 2), h: Math.max(3, num(h, 10)),
               name: name || 'Building', maxHp: 100 });
  }
  (worldBuildings || []).forEach(function (b) {
    if (!b) return;
    add('downtown:' + slug(b.sign) + '@' + Math.round(b.x) + ',' + Math.round(b.z),
        b.x, b.z, b.w, b.d, b.h, b.sign);
  });
  var pool = [];
  (districts || []).forEach(function (dist) {
    if (!dist || !Array.isArray(dist.buildings)) return;
    dist.buildings.forEach(function (b) {
      if (!b) return;
      pool.push({ dist: dist, b: b,
                  x: num(dist.cx, 0) + num(b.dx, 0),
                  z: num(dist.cz, 0) + num(b.dz, 0) });
    });
  });
  var want = Math.min(pool.length, Math.max(0, target - out.length));
  if (want > 0) {
    var stride = pool.length / want;
    for (var i = 0; i < want; i++) {
      var p = pool[Math.floor(i * stride)];
      add(slug(p.dist.id) + ':' + slug(p.b.sign) + '@' +
          Math.round(p.x) + ',' + Math.round(p.z),
          p.x, p.z, p.b.w, p.b.d, p.b.h, p.b.sign);
    }
  }
  return out;
}

export function createDamageSystem(structures, opts) {
  opts = opts || {};
  var maxDamaged = Math.max(1, Math.floor(num(opts.maxDamaged, MAX_DAMAGED)));
  var list = (structures || []).map(function (s) {
    return { id: s.id, x: s.x, z: s.z, hw: s.hw || 3, hd: s.hd || 3,
             h: s.h || 8, name: s.name || 'Building',
             maxHp: s.maxHp || 100, hp: s.maxHp || 100,
             splats: [], state: 'ok', crewAt: 0, repairT: 0 };
  });
  var byId = {};
  list.forEach(function (s) { byId[s.id] = s; });
  var events = [];
  function damagedCount() {
    var n = 0;
    list.forEach(function (s) { if (s.hp < s.maxHp) n++; });
    return n;
  }
  /* distance from a point to a structure's AABB footprint (0 inside) */
  function edgeDist(s, x, z) {
    var dx = Math.max(0, Math.abs(x - s.x) - s.hw);
    var dz = Math.max(0, Math.abs(z - s.z) - s.hd);
    return Math.sqrt(dx * dx + dz * dz);
  }
  function nearest(x, z, maxD) {
    var best = null, bd = maxD == null ? 6 : maxD;
    for (var i = 0; i < list.length; i++) {
      var d = edgeDist(list[i], x, z);
      if (d < bd) { bd = d; best = list[i]; }
    }
    return best;
  }
  function applyTo(s, amount, kind, point) {
    amount = num(amount, 0);
    if (!s || amount <= 0) return null;
    if (s.hp >= s.maxHp && damagedCount() >= maxDamaged) {
      events.push({ type: 'cap', id: s.id });
      return null;
    }
    s.hp = clamp(s.hp - amount, 0, s.maxHp); /* never below 0, never collapse */
    if (point && s.splats.length < 10) {
      s.splats.push({ x: point.x, y: num(point.y, 1.5), z: point.z, kind: kind });
    }
    if (s.hp <= s.maxHp * BUST_FRAC) {
      if (s.state !== 'busted' && s.state !== 'repairing') {
        s.state = 'busted'; s.crewAt = 0;
        events.push({ type: 'busted', id: s.id, name: s.name });
      }
    } else if (s.state === 'ok') {
      s.state = 'damaged'; s.crewAt = 0;
      events.push({ type: 'damaged', id: s.id, name: s.name });
    }
    return s;
  }
  return {
    structures: list,
    byId: function (id) { return byId[id] || null; },
    damagedCount: damagedCount,
    edgeDist: edgeDist,
    nearest: nearest,
    /* explicit API (ctx.mega.damageBuilding) */
    damageBuilding: function (id, amount, kind) {
      var s = byId[id];
      if (!s) return null;
      var amt = amount != null ? amount : (DAMAGE[kind] || DAMAGE.paint);
      return applyTo(s, amt, kind || 'paint',
                     { x: s.x, y: 1.6, z: s.z + s.hd });
    },
    /* weapon/paint hit at a world point */
    hitAt: function (x, y, z, kind, amount) {
      var s = nearest(x, z, kind === 'grenade' ? 7 : 3.5);
      if (!s) return null;
      return applyTo(s, amount != null ? amount : (DAMAGE[kind] || DAMAGE.paint),
                     kind || 'paint', { x: x, y: y, z: z });
    },
    /* vehicle impact at (x,z) travelling `speed` m/s */
    vehicleHit: function (x, z, speed) {
      var amt = impactDamage(speed);
      if (amt <= 0) return null;
      var s = nearest(x, z, 3.2);
      if (!s) return null;
      return applyTo(s, amt, 'vehicle', { x: x, y: 1, z: z });
    },
    /* melee swing from (x,z) facing `heading` */
    meleeHit: function (x, z, heading) {
      var fx = Math.sin(num(heading, 0)), fz = Math.cos(num(heading, 0));
      var s = nearest(x + fx * 1.6, z + fz * 1.6, 1.6);
      if (!s) return null;
      return applyTo(s, DAMAGE.melee, 'melee',
                     { x: x + fx * 1.6, y: 1.3, z: z + fz * 1.6 });
    },
    /* advance crews; dt seconds */
    tick: function (dt) {
      dt = clamp(num(dt, 0), 0, 1);
      if (dt <= 0) return;
      list.forEach(function (s) {
        if (s.state === 'busted') {
          s.crewAt += dt;
          if (s.crewAt >= CREW_TRAVEL_S) {
            s.state = 'repairing'; s.repairT = 0;
            events.push({ type: 'crewArrived', id: s.id, name: s.name });
          }
        } else if (s.state === 'damaged') {
          s.crewAt += dt;
          if (s.crewAt >= PATCH_DELAY_S) {
            s.state = 'repairing'; s.repairT = 0;
            events.push({ type: 'crewArrived', id: s.id, name: s.name });
          }
        } else if (s.state === 'repairing') {
          s.hp = clamp(s.hp + REPAIR_RATE * dt, 0, s.maxHp);
          s.repairT += dt;
          if (s.splats.length && s.hp > s.maxHp * 0.7) {
            s.splats.length = Math.max(0, s.splats.length - 1);
          }
          if (s.hp >= s.maxHp) {
            s.hp = s.maxHp; s.state = 'ok'; s.splats.length = 0;
            s.crewAt = 0; s.repairT = 0;
            events.push({ type: 'repaired', id: s.id, name: s.name });
          }
        }
      });
    },
    drainEvents: function () { var e = events; events = []; return e; },
    /* save shape: {id: hp} for damaged structures only */
    serialize: function () {
      var out = {};
      list.forEach(function (s) {
        if (s.hp < s.maxHp) out[s.id] = Math.round(s.hp * 10) / 10;
      });
      return out;
    },
    restore: function (map) {
      if (!map || typeof map !== 'object') return 0;
      var n = 0;
      Object.keys(map).forEach(function (id) {
        var s = byId[id];
        if (!s) return;
        s.hp = clamp(num(map[id], s.maxHp), 0, s.maxHp);
        s.state = s.hp <= s.maxHp * BUST_FRAC ? 'busted'
          : (s.hp < s.maxHp ? 'damaged' : 'ok');
        s.crewAt = 0;
        if (s.state !== 'ok') n++;
      });
      return n;
    }
  };
}

/* 2D ray vs structure AABBs (paint-shot approximation: the real
   projectile arcs in dad.js with no hit callback, so the module
   raycasts the aim line at fire time). Returns {structure, dist,
   x, z} for the nearest hit within maxDist, else null. */
export function rayHitStructure(ox, oz, dx, dz, structures, maxDist) {
  var len = Math.sqrt(dx * dx + dz * dz);
  if (!(len > 0) || !isFinite(ox) || !isFinite(oz)) return null;
  dx /= len; dz /= len;
  var limit = num(maxDist, 40), best = null;
  (structures || []).forEach(function (s) {
    var tmin = 0, tmax = limit, ok = true;
    var axes = [
      [ox, dx, s.x - s.hw, s.x + s.hw],
      [oz, dz, s.z - s.hd, s.z + s.hd]
    ];
    for (var i = 0; i < 2 && ok; i++) {
      var o = axes[i][0], d = axes[i][1], lo = axes[i][2], hi = axes[i][3];
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) ok = false;
      } else {
        var t1 = (lo - o) / d, t2 = (hi - o) / d;
        if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) ok = false;
      }
    }
    if (ok && tmin <= limit && (!best || tmin < best.dist)) {
      best = { structure: s, dist: tmin, x: ox + dx * tmin, z: oz + dz * tmin };
    }
  });
  return best;
}

/* Additive save defaults — never touches other save fields. */
export function ensureMegaSave(save) {
  if (!save || typeof save !== 'object') return { damage: {}, adsToggle: false };
  if (!save.mega || typeof save.mega !== 'object') save.mega = {};
  if (!save.mega.damage || typeof save.mega.damage !== 'object') save.mega.damage = {};
  if (typeof save.mega.adsToggle !== 'boolean') save.mega.adsToggle = false;
  return save.mega;
}

/* Simple articulated-builder gait (pure): leg/arm swing angles for
   a walk phase; hammering pose handled in the visual update. */
export function builderWalkPose(phase, speed01) {
  var s = clamp(num(speed01, 0), 0, 1);
  var amp = 0.55 * s, sin = Math.sin(num(phase, 0));
  return {
    thighL: sin * amp, thighR: -sin * amp,
    kneeL: Math.max(0, Math.cos(phase)) * 0.7 * s,
    kneeR: Math.max(0, -Math.cos(phase)) * 0.7 * s,
    shoulderL: -sin * amp * 0.8, shoulderR: sin * amp * 0.8,
    bob: Math.abs(Math.cos(phase)) * 0.04 * s
  };
}

/* ================= init(ctx) =================
   env (optional, tests): {search, navigate(url), setTimeout}. */
export function init(ctx, env) {
  ctx = ctx || {};
  env = env || {};
  var G = ctx.G || {};
  var save = ctx.save || G.save || {};
  var megaSave = ensureMegaSave(save);
  function persist() {
    try { if (typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* best-effort */ }
  }
  function toast(msg, ms) {
    try { if (typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* ignore */ }
  }
  var search = typeof env.search === 'string' ? env.search
    : (typeof window !== 'undefined' && window.location ? window.location.search : '');
  var navigate = typeof env.navigate === 'function' ? env.navigate
    : function (url) { try { window.location.href = url; } catch (e) { /* ignore */ } };
  var later = typeof env.setTimeout === 'function' ? env.setTimeout
    : function (fn, ms) { return setTimeout(fn, ms); };

  /* ---- destructible set ---- */
  var worldBuildings = (ctx.WORLD && ctx.WORLD.buildings) || [];
  var districts = Array.isArray(ctx.districts) ? ctx.districts : [];
  var structures = selectDestructibles(worldBuildings, districts, STRUCTURE_TARGET);
  var damage = createDamageSystem(structures);
  damage.restore(megaSave.damage);

  /* ---- ADS state ---- */
  var ads = createAdsState({ toggle: megaSave.adsToggle });
  var adsNow = adsStep(ads, false, false, 0, 1);

  /* ---- runtime state ---- */
  var travelling = false, travelUrl = null;
  var prevPos = null, speedNow = 0, prevSpeed = 0;
  var nearToastAt = {}, impactCd = 0, persistT = 0, elapsed = 0;
  var arrival = parseArrival(search);

  function player() { return G.player || null; }
  function driving() {
    try { if (G.input && G.input.mode === 'drive') return true; } catch (e) { /* ignore */ }
    try {
      var jeep = ctx.modules && ctx.modules.jeep;
      if (jeep && jeep.state && jeep.state.driving) return true;
    } catch (e) { /* ignore */ }
    try {
      var cars = ctx.modules && ctx.modules.cars;
      if (cars && typeof cars.isDriving === 'function' && cars.isDriving()) return true;
      if (cars && typeof cars.currentCar === 'function' && cars.currentCar()) return true;
    } catch (e) { /* ignore */ }
    /* documented fallback: sprint tops out at 8.6 m/s on foot, so
       sustained displacement speed above that means a vehicle even
       when no module exposes its driving flag (cars.js init
       returns true, so ctx.modules.cars carries no accessor). */
    return speedNow > 9.5;
  }
  function vehicleSpeed() {
    try {
      var jeep = ctx.modules && ctx.modules.jeep;
      if (jeep && jeep.state && jeep.state.driving) return Math.abs(num(jeep.state.speed, 0));
    } catch (e) { /* ignore */ }
    try {
      var cars = ctx.modules && ctx.modules.cars;
      if (cars && typeof cars.currentCar === 'function') {
        var c = cars.currentCar();
        if (c) return Math.abs(num(c.speed, 0));
      }
    } catch (e) { /* ignore */ }
    return speedNow; /* displacement speed: player is pinned to the vehicle */
  }

  /* ---- arrival: spawn on the matching deck heading into town ---- */
  var arrived = null;
  (function applyArrival() {
    if (!arrival.from) return;
    var spawn = arrivalSpawn(arrival.from);
    var p = player();
    if (!spawn || !p) return;
    var vel = arrivalVelocity(arrival.from, arrival.speed, arrival.inVehicle);
    p.x = spawn.x; p.z = spawn.z; p.y = 0; p.vy = 0;
    p.heading = spawn.heading;
    p.vx = vel ? vel.vx : 0; p.vz = vel ? vel.vz : 0;
    if (G.cam) { G.cam.yaw = spawn.camYaw; G.cam.pitch = 0.32; }
    if (G.jerica && G.jerica.position) {
      try {
        G.jerica.position.set(spawn.x, 0, spawn.z);
        G.jerica.rotation.y = spawn.heading;
      } catch (e) { /* cosmetic */ }
    }
    arrived = { from: arrival.from, inVehicle: arrival.inVehicle,
                speed: arrival.speed, spawn: spawn };
    /* Optional vehicle mount: no current module exposes one on ctx
       (cars.js exports isDriving/currentCar at module level only,
       jeep enter() needs the parked Jeep nearby), so this is a
       guarded best-effort; otherwise she arrives on foot carrying
       speed. Parent wiring note in the delivery report. */
    if (arrival.inVehicle) {
      try {
        var cars = ctx.modules && ctx.modules.cars;
        if (cars && typeof cars.mountNearest === 'function') {
          cars.mountNearest(spawn.x, spawn.z, spawn.heading, arrival.speed);
        }
      } catch (e) { /* on foot is fine */ }
    }
    var fromName = arrival.from === 'jadon' ? "Jadon's City" : 'Dad Town';
    toast('💖 Welcome to Jerica\'s City! Drove in from ' + fromName + ' — keep going, the plaza is straight ahead!', 5200);
    try {
      if (typeof ctx.setObjective === 'function') {
        ctx.setObjective('Welcome home! Follow Rainbow Rd west into Diamond Downtown.', false);
      }
    } catch (e) { /* ignore */ }
    /* strip the handoff params so a reload doesn't re-arrive */
    try {
      if (typeof window !== 'undefined' && window.history &&
          typeof window.history.replaceState === 'function' && !env.search) {
        window.history.replaceState(null, '', window.location.pathname + '?play=1');
      }
    } catch (e) { /* ignore */ }
  })();

  /* ---- paint hook: wrap weapons.tryShot (dad.js consults it once
     per trigger pull; fps-weapons wraps it too — either order, the
     call still passes through here exactly once per shot). The
     projectile itself arcs inside dad.js with no hit callback, so
     damage uses an aim-line AABB raycast at fire time. ---- */
  (function hookWeapons() {
    var w = ctx.weapons || (ctx.modules && ctx.modules.weapons);
    if (!w || typeof w.tryShot !== 'function' || w.__megaWrapped) return;
    var orig = w.tryShot;
    w.tryShot = function () {
      var shot = orig.apply(this, arguments);
      try {
        if (shot) {
          var p = player();
          if (p) {
            var yaw = (G.cam && isFinite(G.cam.yaw)) ? G.cam.yaw : num(p.heading, 0);
            var hit = rayHitStructure(p.x, p.z, Math.sin(yaw), Math.cos(yaw),
                                      damage.structures, num(shot.range, 38));
            if (hit && hit.dist > 1.2) {
              damage.hitAt(hit.x, 1.4, hit.z, 'paint',
                           DAMAGE.paint * clamp(num(shot.pellets, 1), 1, 4));
            }
          }
        }
      } catch (e) { /* paint damage is a bonus, never break firing */ }
      return shot;
    };
    try { w.__megaWrapped = true; } catch (e) { /* ignore */ }
  })();

  /* ================= visuals (guarded; logic runs headless) ================= */
  var T = ctx.THREE || null;
  var scene = G.scene || null;
  var visuals = null;
  if (T && scene) {
    try { visuals = buildVisuals(T, scene, damage); }
    catch (e) {
      try { console.warn('[mega] visuals failed soft:', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
      visuals = null;
    }
  }

  function fadeAndTravel(exit) {
    if (travelling) return;
    travelling = true;
    var inVeh = driving();
    travelUrl = handoffUrl(exit, { inVehicle: inVeh, speed: vehicleSpeed() });
    toast('🌉 ' + exit.name + ' — here we come!', 1600);
    try { persist(); } catch (e) { /* ignore */ }
    if (typeof document !== 'undefined' && document.createElement && document.body) {
      try {
        var fade = document.createElement('div');
        fade.id = 'megaTravelFade';
        fade.style.cssText = 'position:fixed;inset:0;background:#2a0a2e;opacity:0;' +
          'transition:opacity .45s ease;z-index:9999;pointer-events:none;' +
          'display:flex;align-items:center;justify-content:center;color:#ffd7ef;' +
          'font:700 28px system-ui,sans-serif;text-align:center';
        fade.textContent = '💖 → ' + exit.name + ' …';
        document.body.appendChild(fade);
        later(function () { try { fade.style.opacity = '1'; } catch (e) { /* ignore */ } }, 20);
      } catch (e) { /* fade is cosmetic */ }
    }
    later(function () { if (travelUrl) navigate(travelUrl); }, 520);
  }

  function handleEvents() {
    var evs = damage.drainEvents();
    var dirty = false;
    evs.forEach(function (ev) {
      if (ev.type === 'busted') {
        dirty = true;
        toast('🏗️ Oh no — ' + (ev.name || 'a building') + ' is all splatted up! The builder crew is on its way!', 4600);
      } else if (ev.type === 'crewArrived') {
        toast('🔨 Builders are fixing ' + (ev.name || 'the building') + ' — cones out, hammers up!', 3600);
      } else if (ev.type === 'repaired') {
        dirty = true;
        toast('✨ ' + (ev.name || 'Building') + ' is good as new! Great work, builders! 🎉', 4600);
      } else if (ev.type === 'damaged') {
        dirty = true;
      } else if (ev.type === 'cap') {
        toast('🎨 Whoa — that\'s enough splat for one day! Let the builders catch up first.', 3200);
      }
    });
    if (dirty) {
      megaSave.damage = damage.serialize();
      persist();
    }
  }

  function update(dt) {
    dt = clamp(num(dt, 0.016), 0, 0.05);
    if (dt <= 0) dt = 0.016;
    elapsed += dt;
    var p = player();

    /* displacement speed (works on foot and pinned-in-vehicle) */
    prevSpeed = speedNow;
    if (p && prevPos) {
      var dx = p.x - prevPos.x, dz = p.z - prevPos.z;
      var inst = Math.sqrt(dx * dx + dz * dz) / dt;
      if (inst < 60) speedNow = speedNow * 0.6 + inst * 0.4; /* ignore teleports */
    }
    if (p) prevPos = { x: p.x, z: p.z };

    /* ADS spec state (consumed by weapons wiring — see report) */
    var st = (G.input && G.input.state) || null;
    var aimHeld = !!(st && st.aimHeld);
    var zoom = 1;
    try {
      if (G.adsWeapon && ctx.modules && ctx.modules.weapons &&
          typeof ctx.modules.weapons.state === 'function') zoom = 1.6;
    } catch (e) { /* zoom only scales the reported sens */ }
    adsNow = adsStep(ads, aimHeld, !driving() && !G.cutsceneLock, dt, zoom);

    if (p && !travelling) {
      /* sister-city travel trigger (before the ±500 core clamp) */
      var exit = exitAt(p.x, p.z);
      if (exit) {
        var outward = exit.dir > 0 ? (p.vx || 0) : -(p.vx || 0);
        if (driving() || outward > -0.5 || Math.abs(p.x) > 496) fadeAndTravel(exit);
      } else {
        var near = nearExit(p.x, p.z);
        if (near && elapsed - (nearToastAt[near.id] || -999) > 45) {
          nearToastAt[near.id] = elapsed;
          toast('🌉 ' + near.sign + ' — keep driving on Rainbow Rd to visit ' + near.name + '!', 4200);
        }
      }

      /* vehicle impact: speed collapses next to a destructible */
      if (impactCd > 0) impactCd -= dt;
      if (driving() && impactCd <= 0 && prevSpeed >= 6 &&
          speedNow < prevSpeed * 0.62) {
        var hitS = damage.nearest(p.x, p.z, 3.2);
        if (hitS) {
          damage.vehicleHit(p.x, p.z, prevSpeed);
          impactCd = 0.9;
        }
      }

      /* melee: punch/kick/slap edges (read-only; street-combat
         owns consumption) next to a destructible facade */
      if (st && (st.punch || st.kick || st.slap) && !driving() && !G.adsActive) {
        damage.meleeHit(p.x, p.z, p.heading);
      }
    }

    damage.tick(dt);
    handleEvents();

    /* periodic damage persist while repairing (hp moves) */
    persistT += dt;
    if (persistT > 6) {
      persistT = 0;
      var ser = damage.serialize();
      if (JSON.stringify(ser) !== JSON.stringify(megaSave.damage)) {
        megaSave.damage = ser;
        persist();
      }
    }

    if (visuals) {
      try { visuals.update(dt, elapsed); } catch (e) { /* visuals never break play */ }
    }
  }
  if (typeof ctx.registerUpdate === 'function') {
    try { ctx.registerUpdate(update); } catch (e) { /* hook optional */ }
  }
  handleEvents();

  var api = {
    /* constants for parent docs / HUD */
    EXITS: EXITS, DECK: DECK, STRUCTURE_TARGET: STRUCTURE_TARGET,
    /* damage surface */
    damageBuilding: function (id, amount, kind) {
      var s = damage.damageBuilding(id, amount, kind);
      handleEvents();
      return s ? { id: s.id, hp: s.hp, state: s.state } : null;
    },
    structures: function () {
      return damage.structures.map(function (s) {
        return { id: s.id, name: s.name, x: s.x, z: s.z, hp: s.hp,
                 maxHp: s.maxHp, state: s.state };
      });
    },
    damagedCount: function () { return damage.damagedCount(); },
    /* travel surface */
    exitAt: exitAt, nearExit: nearExit, handoffUrl: handoffUrl,
    parseArrival: parseArrival, arrivalSpawn: arrivalSpawn,
    arrived: arrived,
    isTravelling: function () { return travelling; },
    travelUrl: function () { return travelUrl; },
    driving: driving, speed: function () { return speedNow; },
    /* ADS surface: adsToggle is the persisted setting; adsOn() is
       the live spec state weapons.js should consult (1-frame lag
       is fine — module updates run after weapons each frame). */
    get adsToggle() { return ads.toggle; },
    setAdsToggle: function (v) {
      ads.toggle = !!v;
      if (!ads.toggle) ads.on = false;
      megaSave.adsToggle = ads.toggle;
      persist();
      toast(ads.toggle ? '🎯 ADS: Toggle — tap aim to aim, tap again to lower'
                       : '🎯 ADS: Hold — hold aim to aim down sights', 3200);
      return ads.toggle;
    },
    adsOn: function () { return ads.on; },
    adsState: function () { return adsNow; },
    /* Settings hook for phone.js Settings tab: render one row per
       entry; onToggle flips and returns the new label value. */
    settingsRows: function () {
      return [{
        id: 'mega-ads-toggle',
        label: '🎯 Aim (ADS) mode',
        value: ads.toggle ? 'Toggle (tap)' : 'Hold',
        hint: 'CoD style: Hold = keep aim pressed. Toggle = tap aim on/off.',
        onToggle: function () {
          api.setAdsToggle(!ads.toggle);
          return ads.toggle ? 'Toggle (tap)' : 'Hold';
        }
      }];
    },
    update: update,
    _damage: damage /* test/debug handle */
  };
  ctx.mega = api;
  if (ctx.modules && typeof ctx.modules === 'object') ctx.modules.mega = api;
  return api;
}

/* ================= visuals =================
   Pink/purple Jerica palette. Shared geometries/materials; overlay
   groups are built lazily per damaged structure (cap 14) and
   hidden when repaired. Builders: own articulated primitives
   (hard hat, tool belt, hammer) — no characters-module dependency. */
function buildVisuals(T, scene, damage) {
  var group = new T.Group(); group.name = 'megaUpgrade';
  scene.add(group);

  var asphalt = new T.MeshStandardMaterial({ color: 0x3a3340, roughness: 0.95 });
  var deckM = new T.MeshStandardMaterial({ color: 0x4a3a56, roughness: 0.9 });
  var lineM = new T.MeshBasicMaterial({ color: 0xfff2fa });
  var pinkM = new T.MeshBasicMaterial({ color: 0xff5da2 });
  var purpleM = new T.MeshStandardMaterial({ color: 0x9d4dff, roughness: 0.5, metalness: 0.3 });
  var railM = new T.MeshStandardMaterial({ color: 0xd9c7e8, roughness: 0.4, metalness: 0.6 });
  var postM = new T.MeshStandardMaterial({ color: 0x5a4a6a, roughness: 0.6, metalness: 0.4 });
  var lampM = new T.MeshBasicMaterial({ color: 0xffd7ef });

  function canvasSign(lines, bg, fg, w, h) {
    var tex = null;
    try {
      var c = document.createElement('canvas'); c.width = 512; c.height = 160;
      var g = c.getContext('2d');
      g.fillStyle = bg; g.fillRect(0, 0, 512, 160);
      g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(8, 8, 496, 144);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach(function (ln, i) {
        g.font = 'bold ' + (ln.size || 52) + 'px system-ui, sans-serif';
        g.fillText(ln.text, 256, lines.length === 1 ? 80 : 48 + i * 64);
      });
      tex = new T.CanvasTexture(c);
    } catch (e) { tex = null; }
    var mat = tex ? new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide })
      : new T.MeshBasicMaterial({ color: 0x7b2d8b, side: T.DoubleSide });
    return new T.Mesh(new T.PlaneGeometry(w || 11, h || 3.4), mat);
  }

  /* ---- decks east + west ---- */
  var portalRings = [];
  EXITS.forEach(function (e) {
    var dir = e.dir;
    /* approach apron: Rainbow Rd end -> deck start (flat) */
    var a0 = dir * DECK.approachFrom, a1 = dir * DECK.deckFrom;
    var apron = new T.Mesh(new T.BoxGeometry(Math.abs(a1 - a0), 0.18, DECK.halfWidth * 2), asphalt);
    apron.position.set((a0 + a1) / 2, -0.07, DECK.z);
    apron.receiveShadow = true; group.add(apron);
    /* raised bridge deck */
    var d0 = dir * DECK.deckFrom, d1 = dir * DECK.deckTo;
    var dLen = Math.abs(d1 - d0), dCx = (d0 + d1) / 2;
    var deck = new T.Mesh(new T.BoxGeometry(dLen, 0.5, DECK.halfWidth * 2 + 1.6), deckM);
    deck.position.set(dCx, -0.23, DECK.z);
    deck.receiveShadow = true; group.add(deck);
    var deckTop = new T.Mesh(new T.BoxGeometry(dLen, 0.06, DECK.halfWidth * 2), asphalt);
    deckTop.position.set(dCx, 0.05, DECK.z); group.add(deckTop);
    /* pink edge glow strips */
    [-1, 1].forEach(function (side) {
      var strip = new T.Mesh(new T.BoxGeometry(dLen, 0.08, 0.35), pinkM);
      strip.position.set(dCx, 0.1, DECK.z + side * (DECK.halfWidth + 0.4));
      group.add(strip);
    });
    /* lane dashes + edge lines (apron + deck) */
    var x;
    for (x = DECK.approachFrom + 3; x < DECK.deckTo - 2; x += 6) {
      var dash = new T.Mesh(new T.BoxGeometry(3, 0.03, 0.28), lineM);
      dash.position.set(dir * x, 0.1, DECK.z); group.add(dash);
    }
    [-1, 1].forEach(function (side) {
      var edge = new T.Mesh(new T.BoxGeometry(DECK.deckTo - DECK.approachFrom, 0.03, 0.3), lineM);
      edge.position.set(dir * (DECK.approachFrom + DECK.deckTo) / 2, 0.1,
                        DECK.z + side * (DECK.halfWidth - 0.7));
      group.add(edge);
      /* guardrails on the deck */
      var rail = new T.Mesh(new T.BoxGeometry(dLen, 0.5, 0.16), railM);
      rail.position.set(dCx, 0.78, DECK.z + side * (DECK.halfWidth + 0.55));
      rail.castShadow = true; group.add(rail);
      var rail2 = new T.Mesh(new T.BoxGeometry(dLen, 0.18, 0.12), purpleM);
      rail2.position.set(dCx, 1.12, DECK.z + side * (DECK.halfWidth + 0.55));
      group.add(rail2);
      for (var px = DECK.deckFrom; px <= DECK.deckTo; px += 8.75) {
        var post = new T.Mesh(new T.BoxGeometry(0.22, 0.85, 0.22), postM);
        post.position.set(dir * px, 0.42, DECK.z + side * (DECK.halfWidth + 0.55));
        group.add(post);
      }
    });
    /* support pillars under the deck */
    for (var sx = DECK.deckFrom + 10; sx < DECK.deckTo; sx += 18) {
      [-4.5, 4.5].forEach(function (zo) {
        var pillar = new T.Mesh(new T.CylinderGeometry(0.9, 1.2, 7, 10), postM);
        pillar.position.set(dir * sx, -3.4, DECK.z + zo);
        group.add(pillar);
      });
    }
    /* gantries: destination sign outbound, welcome inbound */
    [dir * 440, dir * 484].forEach(function (gx, gi) {
      [-1, 1].forEach(function (side) {
        var leg = new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 7.6, 8), purpleM);
        leg.position.set(gx, 3.8, DECK.z + side * (DECK.halfWidth + 1.1));
        leg.castShadow = true; group.add(leg);
      });
      var beam = new T.Mesh(new T.BoxGeometry(0.4, 0.4, DECK.halfWidth * 2 + 2.6), purpleM);
      beam.position.set(gx, 7.5, DECK.z); group.add(beam);
      var sign = canvasSign(gi === 0
        ? [{ text: e.sign, size: 56 }, { text: 'KEEP DRIVING!', size: 38 }]
        : [{ text: e.name.toUpperCase(), size: 58 }, { text: 'NEXT EXIT: THE WHOLE TOWN', size: 32 }],
        '#5b1a6e', '#ffd7ef');
      sign.position.set(gx, 5.6, DECK.z);
      sign.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      group.add(sign);
      var welcome = canvasSign([{ text: "JERICA'S CITY", size: 58 },
        { text: 'WELCOME HOME! 💖', size: 36 }], '#a4136e', '#ffffff');
      welcome.position.set(gx + dir * 0.45, 5.6, DECK.z);
      welcome.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(welcome);
    });
    /* light poles */
    for (var lp = 0; lp < 5; lp++) {
      var lx = dir * (DECK.deckFrom + 8 + lp * 16);
      [-1, 1].forEach(function (side) {
        var pole = new T.Mesh(new T.CylinderGeometry(0.13, 0.17, 6.2, 7), postM);
        pole.position.set(lx, 3.1, DECK.z + side * (DECK.halfWidth + 1.3));
        group.add(pole);
        var lamp = new T.Mesh(new T.SphereGeometry(0.34, 10, 8), lampM);
        lamp.position.set(lx, 6.3, DECK.z + side * (DECK.halfWidth + 0.9));
        group.add(lamp);
      });
    }
    /* chevrons pointing out of town */
    for (var ch = 0; ch < 4; ch++) {
      var arrow = new T.Mesh(new T.ConeGeometry(1.1, 2.6, 4),
        new T.MeshBasicMaterial({ color: new T.Color(e.color).getHex() }));
      arrow.rotation.x = -Math.PI / 2;
      arrow.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      arrow.position.set(dir * (448 + ch * 13), 0.12, DECK.z + (dir > 0 ? DECK.lane : -DECK.lane));
      group.add(arrow);
    }
    /* portal ring at the travel line */
    var ring = new T.Mesh(new T.TorusGeometry(5.6, 0.32, 10, 36),
      new T.MeshBasicMaterial({ color: 0xff5da2, transparent: true, opacity: 0.85 }));
    ring.position.set(dir * (DECK.trigger - 2), 5.2, DECK.z);
    ring.rotation.y = Math.PI / 2;
    group.add(ring);
    portalRings.push(ring);
    var ring2 = new T.Mesh(new T.TorusGeometry(4.6, 0.2, 10, 32),
      new T.MeshBasicMaterial({ color: 0x9d4dff, transparent: true, opacity: 0.8 }));
    ring2.position.copy(ring.position);
    ring2.rotation.y = Math.PI / 2;
    group.add(ring2);
    portalRings.push(ring2);
  });

  /* ---- damage overlays (lazy, shared geo/mat) ---- */
  var splatGeo = new T.CircleGeometry(0.7, 10);
  var splatMats = [0xff2d78, 0x9d4dff, 0x2d9bff, 0xffd21f].map(function (c) {
    return new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.88 });
  });
  var crackGeo = new T.BoxGeometry(0.1, 1.9, 0.05);
  var crackM = new T.MeshBasicMaterial({ color: 0x2a2130 });
  var debrisGeo = new T.DodecahedronGeometry(0.38);
  var debrisM = new T.MeshStandardMaterial({ color: 0x9a8aa8, roughness: 1 });
  var coneGeo = new T.ConeGeometry(0.34, 0.85, 10);
  var coneM = new T.MeshStandardMaterial({ color: 0xff6b1a, roughness: 0.7 });
  var scaffoldM = new T.MeshStandardMaterial({ color: 0xc7a23a, roughness: 0.6, metalness: 0.3 });
  var overlays = {};

  function overlayFor(s) {
    if (overlays[s.id]) return overlays[s.id];
    var g = new T.Group(); g.name = 'mega-damage-' + s.id;
    g.position.set(s.x, 0, s.z);
    var pieces = { splats: [], cracks: [], debris: [] };
    var i, m;
    for (i = 0; i < 8; i++) {
      m = new T.Mesh(splatGeo, splatMats[i % 4]);
      var sc = 0.7 + hash01(s.id, i + 40) * 0.9;
      m.scale.set(sc, sc, 1);
      m.position.set((hash01(s.id, i) * 2 - 1) * s.hw * 0.8,
                     0.9 + hash01(s.id, i + 20) * Math.min(s.h - 1.4, 6),
                     s.hd + 0.07);
      g.add(m); pieces.splats.push(m);
    }
    for (i = 0; i < 5; i++) {
      m = new T.Mesh(crackGeo, crackM);
      m.position.set(-s.hw * 0.7 + i * s.hw * 0.35, 1.7 + i * 0.55, s.hd + 0.06);
      m.rotation.z = (i % 2 ? -1 : 1) * 0.38;
      g.add(m); pieces.cracks.push(m);
    }
    /* tilted sign board */
    var sign = canvasSign([{ text: '⚠ ' + String(s.name || 'SHOP').slice(0, 14), size: 44 }],
                          '#ffd21f', '#5b1a6e', 3.4, 1.05);
    sign.position.set(0, Math.min(s.h - 0.8, 5.4), s.hd + 0.4);
    sign.name = 'brokenSign';
    g.add(sign); pieces.sign = sign;
    for (i = 0; i < 7; i++) {
      m = new T.Mesh(debrisGeo, debrisM);
      m.position.set(-s.hw + i * (s.hw * 2 / 6), 0.3, s.hd + 1 + (i % 2) * 0.7);
      m.rotation.set(i * 1.3, i * 2.1, i * 0.7);
      m.castShadow = true;
      g.add(m); pieces.debris.push(m);
    }
    /* crew gear: cones + scaffold */
    var crew = new T.Group(); crew.name = 'crewGear'; crew.visible = false;
    [-1, 0, 1].forEach(function (k) {
      var cone = new T.Mesh(coneGeo, coneM);
      cone.position.set(k * s.hw * 0.8, 0.43, s.hd + 2.4);
      cone.castShadow = true; crew.add(cone);
    });
    [-s.hw * 0.7, s.hw * 0.7].forEach(function (xx) {
      var up = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 5.4, 6), scaffoldM);
      up.position.set(xx, 2.7, s.hd + 1.2); crew.add(up);
    });
    [0.6, 2.8, 5.0].forEach(function (yy) {
      var bar = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, s.hw * 1.5, 6), scaffoldM);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, yy, s.hd + 1.2); crew.add(bar);
    });
    var plank = new T.Mesh(new T.BoxGeometry(s.hw * 1.5, 0.1, 0.7),
      new T.MeshStandardMaterial({ color: 0xb07b45, roughness: 0.9 }));
    plank.position.set(0, 2.9, s.hd + 1.2); crew.add(plank);
    g.add(crew); pieces.crew = crew;
    g.visible = false;
    group.add(g);
    overlays[s.id] = { group: g, pieces: pieces };
    return overlays[s.id];
  }

  /* ---- builders: own articulated figures ---- */
  function makeBuilder(i) {
    var skins = [0x8d5524, 0xc68642, 0xf1c27d];
    var vests = [0xff8c1a, 0xffd21f, 0xff5da2];
    var root = new T.Group(); root.name = 'mega-builder-' + i;
    function mat(c, r) {
      return new T.MeshStandardMaterial({ color: c, roughness: r == null ? 0.8 : r });
    }
    function box(parent, w, h, d, c, x, y, z) {
      var m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
    }
    /* legs on hip pivots */
    function leg(side) {
      var hip = new T.Group(); hip.position.set(side * 0.11, 0.92, 0); root.add(hip);
      box(hip, 0.17, 0.8, 0.19, 0x3a4a63, 0, -0.42, 0);
      box(hip, 0.18, 0.1, 0.3, 0x4a3520, 0, -0.87, 0.05); /* boot */
      return hip;
    }
    var thighL = leg(-1), thighR = leg(1);
    /* torso: hi-vis vest + tool belt */
    var spine = new T.Group(); spine.position.y = 0.92; root.add(spine);
    box(spine, 0.46, 0.58, 0.27, vests[i % 3], 0, 0.3, 0);
    box(spine, 0.48, 0.09, 0.29, 0xf5f2e8, 0, 0.34, 0); /* reflective stripe */
    var belt = new T.Mesh(new T.TorusGeometry(0.24, 0.05, 6, 14), mat(0x6b4a2a));
    belt.rotation.x = Math.PI / 2; belt.position.y = 0.04; spine.add(belt);
    box(spine, 0.16, 0.2, 0.08, 0x8a5a2a, -0.26, -0.02, 0.08); /* tool pouch */
    box(spine, 0.14, 0.18, 0.08, 0x5a3a1a, 0.26, -0.02, 0.08);
    /* arms on shoulder pivots */
    function arm(side) {
      var sh = new T.Group(); sh.position.set(side * 0.3, 0.52, 0); spine.add(sh);
      box(sh, 0.14, 0.42, 0.15, vests[i % 3], 0, -0.2, 0);
      var el = new T.Group(); el.position.y = -0.42; sh.add(el);
      box(el, 0.12, 0.38, 0.13, skins[i % 3], 0, -0.17, 0);
      return { sh: sh, el: el };
    }
    var armL = arm(-1), armR = arm(1);
    /* hammer in right hand */
    var hammer = new T.Group(); hammer.position.y = -0.38; armR.el.add(hammer);
    var handle = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 0.44, 7), mat(0xb07b45));
    handle.position.y = -0.14; hammer.add(handle);
    box(hammer, 0.1, 0.1, 0.26, 0x9aa3ad, 0, -0.38, 0);
    /* head + hard hat */
    var head = new T.Group(); head.position.y = 0.68; spine.add(head);
    var skull = new T.Mesh(new T.SphereGeometry(0.17, 14, 12), mat(skins[i % 3], 0.65));
    skull.position.y = 0.14; skull.castShadow = true; head.add(skull);
    var hat = new T.Mesh(new T.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      mat(0xffd21f, 0.45));
    hat.position.y = 0.19; head.add(hat);
    var brim = new T.Mesh(new T.CylinderGeometry(0.26, 0.26, 0.03, 16), mat(0xffd21f, 0.45));
    brim.position.y = 0.19; head.add(brim);
    root.visible = false;
    group.add(root);
    return { group: root, thighL: thighL, thighR: thighR, spine: spine,
             head: head, armL: armL, armR: armR,
             x: 0, z: 0, phase: i * 2.1, siteId: null, mode: 'idle', slot: i };
  }
  var builders = [makeBuilder(0), makeBuilder(1), makeBuilder(2)];

  function update(dt, t) {
    portalRings.forEach(function (r, i) {
      r.rotation.z = t * (i % 2 ? -0.7 : 0.7);
      var s = 1 + Math.sin(t * 2.4 + i) * 0.04;
      r.scale.set(s, s, 1);
    });
    /* overlays follow damage state; piece counts scale with hp loss */
    damage.structures.forEach(function (s) {
      if (s.state === 'ok') {
        if (overlays[s.id]) overlays[s.id].group.visible = false;
        return;
      }
      var ov = overlayFor(s);
      ov.group.visible = true;
      var frac = s.hp / s.maxHp, lost = 1 - frac;
      var nSplat = Math.max(1, Math.round(lost * 8));
      ov.pieces.splats.forEach(function (m, i) { m.visible = i < nSplat; });
      var nCrack = frac <= BUST_FRAC ? 5 : Math.round(lost * 5);
      ov.pieces.cracks.forEach(function (m, i) { m.visible = i < nCrack; });
      var nDeb = frac <= BUST_FRAC ? 7 : Math.round(lost * 7);
      ov.pieces.debris.forEach(function (m, i) { m.visible = i < nDeb; });
      ov.pieces.sign.visible = frac <= 0.75;
      ov.pieces.sign.rotation.z = 0.24 * lost +
        (s.state === 'repairing' ? Math.sin(t * 9) * 0.02 : 0);
      ov.pieces.crew.visible = s.state === 'repairing' || s.state === 'busted';
    });
    /* builders: walk in, hammer/saw, walk off when done */
    var sites = damage.structures.filter(function (s) {
      return s.state === 'busted' || s.state === 'repairing';
    });
    builders.forEach(function (b, i) {
      var s = sites.length ? sites[i % sites.length] : null;
      if (!s) {
        if (b.mode !== 'idle' && b.group.visible) {
          /* walk off down the street, then despawn */
          b.mode = 'leaving';
          var lx = b.x + (i - 1) * 4, lz = b.z + 30;
          var ddx = lx - b.x, ddz = lz - b.z;
          var dd = Math.sqrt(ddx * ddx + ddz * ddz);
          if (dd < 1.2) { b.group.visible = false; b.mode = 'idle'; b.siteId = null; return; }
          b.x += ddx / dd * 3.2 * dt; b.z += ddz / dd * 3.2 * dt;
          b.phase += dt * 7.5;
          b.group.rotation.y = Math.atan2(ddx, ddz);
          poseBuilder(b, true, t);
          b.group.position.set(b.x, 0, b.z);
        }
        return;
      }
      var tx = s.x + (i - 1) * Math.min(s.hw * 0.7, 3.2);
      var tz = s.z + s.hd + 2.7;
      if (b.siteId !== s.id) {
        /* dispatch: appear down the street and walk in */
        b.siteId = s.id; b.mode = 'working';
        b.x = tx + (i - 1) * 7; b.z = tz + 26;
        b.group.visible = true;
      }
      var dx = tx - b.x, dz = tz - b.z;
      var dist = Math.sqrt(dx * dx + dz * dz);
      var walking = dist > 0.4;
      if (walking) {
        var step = Math.min(3.4 * dt, dist);
        b.x += dx / dist * step; b.z += dz / dist * step;
        b.phase += dt * 7.5;
        b.group.rotation.y = Math.atan2(dx, dz);
      } else {
        b.group.rotation.y = Math.PI; /* face the south facade */
      }
      poseBuilder(b, walking, t);
      b.group.position.set(b.x, 0, b.z);
      b.group.visible = true;
    });
  }
  function poseBuilder(b, walking, t) {
    var i = b.slot;
    if (walking) {
      var pose = builderWalkPose(b.phase, 0.55);
      b.thighL.rotation.x = pose.thighL;
      b.thighR.rotation.x = pose.thighR;
      b.armL.sh.rotation.x = pose.shoulderL;
      b.armR.sh.rotation.x = pose.shoulderR;
      b.armL.el.rotation.x = -0.35; b.armR.el.rotation.x = -0.35;
      b.spine.rotation.x = 0.06;
      b.group.position.y = pose.bob;
    } else {
      /* hammer (slots 0/2) / saw (slot 1) */
      b.thighL.rotation.x = 0.08; b.thighR.rotation.x = -0.08;
      b.group.position.y = 0;
      if (i === 1) {
        var saw = Math.sin(t * 7.5);
        b.armR.sh.rotation.x = -1.0 + saw * 0.22;
        b.armR.el.rotation.x = -0.25 + saw * 0.3;
        b.spine.rotation.x = 0.18 + saw * 0.05;
      } else {
        var swing = Math.sin(t * 6.2 + i * 2.4);
        b.armR.sh.rotation.x = -1.15 + swing * 0.55;
        b.armR.el.rotation.x = -0.5 + Math.max(0, swing) * 0.7;
        b.spine.rotation.x = 0.12 + Math.max(0, swing) * 0.08;
      }
      b.armL.sh.rotation.x = -0.85 + Math.sin(t * 3.1 + i) * 0.1;
      b.armL.el.rotation.x = -0.35;
      b.head.rotation.y = Math.sin(t * 0.9 + i * 2) * 0.18;
    }
  }
  return { group: group, builders: builders, update: update };
}

export default {
  init: init, EXITS: EXITS, DECK: DECK,
  handoffUrl: handoffUrl, parseArrival: parseArrival,
  arrivalSpawn: arrivalSpawn, exitAt: exitAt, nearExit: nearExit,
  createDamageSystem: createDamageSystem,
  selectDestructibles: selectDestructibles,
  createAdsState: createAdsState, adsStep: adsStep,
  adsFov: adsFov, adsSens: adsSens
};
