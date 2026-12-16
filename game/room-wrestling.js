/* ROOM WRESTLING — conference-room slapstick module
   (controls/room-wrestling, stacked on controls/street-combat).
   Wrestling-game feel for Jerica's City: grabs, strikes while
   grappling, body slams onto mats/couches, throws, breakable
   conference props that burst and respawn, and agents who can
   grab Jerica back (mash to wiggle free). Nobody is hurt: no HP,
   no gore — dizzy stars and grumble toasts, same tone as the
   street module.

   There is no conference-room interior in the current tree, so
   this module builds a minimal conference-room arena on empty
   ground south of the districts and a glowing entry pad on the
   spawn plaza; walking onto the pad steps inside (Room context
   pushed), the exit pad steps back out (popped). Pure logic
   first (grapple machine, slam/throw resolution, destructible
   respawn, escape wiggle, room camera — Node-tested), then a
   guarded init(ctx) reading the shared InputFrame (Room context)
   from input-layer.js. Scene code never touches raw devices.

   Inputs (Room context): grab = pad X / E / touch USE or grabTap,
   strike = R3 / J / PUNCH, slam = B / Ctrl (crouch press) while
   grappling, throw = kick (K / KICK) while grappling, release =
   grab again. Presses buffer 150 ms (spec). Haptics: light /
   heavy / slam presets from the input layer. */

import {
  frameFromState, createBuffer, bufferPress, bufferConsume,
  createContextStack, loadSettings, playHaptic
} from './input-layer.js?v=24';
import { residentProfile } from './residents.js';
/* buildPerson is dynamic-imported in init(): its module graph uses
   absolute /lib paths that Node cannot resolve, and the pure logic
   above must stay Node-testable (same reason peds.js has no test). */

export var ROOM = {
  cx: 0, cz: 380, halfX: 12, halfZ: 9,       /* arena centre + extents (m) */
  entryPad: { x: -10, z: 32 },               /* spawn-plaza doorway pad */
  door: { x: 0, z: 371.5 },                  /* arrival point inside */
  exitPad: { x: 0, z: 370.2 }
};
export var GRAB_RANGE = 2.3;
export var SLAM_TIME_S = 0.55;
export var THROW_TIME_S = 0.45;
export var PROP_RESPAWN_S = 20;
export var ESCAPE_TAPS = 6;                  /* mash count to wiggle free */
export var ESCAPE_TIMEOUT_S = 3.5;           /* agent lets go anyway */
export var CARRY_SLOW = 0.6;                 /* movement kept while carrying */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
export function insideRoom(x, z, pad) {
  pad = num(pad, 0);
  return Math.abs(x - ROOM.cx) <= ROOM.halfX + pad &&
         Math.abs(z - ROOM.cz) <= ROOM.halfZ + pad;
}
export function clampToRoom(x, z, margin) {
  margin = num(margin, 0.6);
  return {
    x: clamp(x, ROOM.cx - ROOM.halfX + margin, ROOM.cx + ROOM.halfX - margin),
    z: clamp(z, ROOM.cz - ROOM.halfZ + margin, ROOM.cz + ROOM.halfZ - margin)
  };
}

/* ---- grapple state machine (pure) ----
   modes: idle -> holding (grab) -> slamming/throwing -> idle
          idle -> held (agent grabs Jerica) -> idle (escape/timeout)
   grappleStep(state, action, tSec, target) returns an event
   {type, ...} describing what the live layer should animate, or
   null when the action is not valid in the current mode. */
export function createGrapple() {
  return { mode: 'idle', target: null, since: 0, strikes: 0, wiggle: 0, busyUntil: 0 };
}
export function grappleStep(st, action, tSec, target) {
  var t = num(tSec, 0);
  if (st.mode === 'slamming' || st.mode === 'throwing') {
    if (action === 'finish' && t >= st.busyUntil) {
      var done = st.mode; st.mode = 'idle'; st.target = null; st.strikes = 0;
      return { type: done === 'slamming' ? 'slam-done' : 'throw-done' };
    }
    return null;                              /* committed to the move */
  }
  if (st.mode === 'idle') {
    if (action === 'grab' && target) {
      st.mode = 'holding'; st.target = target; st.since = t; st.strikes = 0;
      return { type: 'grab', target: target };
    }
    if (action === 'agentGrab' && target) {
      st.mode = 'held'; st.target = target; st.since = t; st.wiggle = 0;
      return { type: 'held', target: target };
    }
    return null;
  }
  if (st.mode === 'holding') {
    if (action === 'strike') {
      st.strikes++;
      return { type: 'strike', target: st.target, strikes: st.strikes,
               dizzy: st.strikes >= 3 };
    }
    if (action === 'slam') {
      st.mode = 'slamming'; st.busyUntil = t + SLAM_TIME_S;
      return { type: 'slam', target: st.target, strikes: st.strikes };
    }
    if (action === 'throw') {
      st.mode = 'throwing'; st.busyUntil = t + THROW_TIME_S;
      return { type: 'throw', target: st.target, strikes: st.strikes };
    }
    if (action === 'release') {
      var rel = st.target; st.mode = 'idle'; st.target = null; st.strikes = 0;
      return { type: 'release', target: rel };
    }
    return null;
  }
  if (st.mode === 'held') {
    if (action === 'escapeTap') {
      st.wiggle++;
      if (st.wiggle >= ESCAPE_TAPS) {
        var by = st.target; st.mode = 'idle'; st.target = null; st.wiggle = 0;
        return { type: 'escaped', target: by, how: 'wiggle' };
      }
      return { type: 'wiggle', count: st.wiggle, needed: ESCAPE_TAPS };
    }
    if (action === 'tick' && t - st.since >= ESCAPE_TIMEOUT_S) {
      var by2 = st.target; st.mode = 'idle'; st.target = null; st.wiggle = 0;
      return { type: 'escaped', target: by2, how: 'timeout' };
    }
    return null;
  }
  return null;
}

/* ---- slam / throw resolution (pure) ----
   Landing point is in front of Jerica; any intact destructible
   within breakRadius of the landing point bursts. Couch landings
   are extra-soft (longer dizzy, bigger pop, still nobody hurt). */
export function slamResolution(px, pz, heading, props) {
  var fx = Math.sin(heading), fz = Math.cos(heading);
  var land = clampToRoom(px + fx * 1.5, pz + fz * 1.5, 0.8);
  var broken = [], onCouch = false;
  (props || []).forEach(function (p) {
    if (!p || p.broken) return;
    var d = Math.hypot(p.x - land.x, p.z - land.z);
    if (p.kind === 'couch' && d <= 1.9) onCouch = true;
    else if (p.breakable && d <= 1.6) broken.push(p);
  });
  return {
    landX: land.x, landZ: land.z, broken: broken, onCouch: onCouch,
    dizzyS: onCouch ? 3.0 : 2.2, haptic: 'slam',
    pop: onCouch ? 'BOING-SLAM!' : 'BODY SLAM!', hurt: false
  };
}
export function throwVelocity(heading, power) {
  power = clamp(num(power, 1), 0.5, 1.6);
  return {
    vx: Math.sin(heading) * 7.5 * power,
    vz: Math.cos(heading) * 7.5 * power,
    vy: 4.2 * power
  };
}

/* ---- destructibles (pure) ---- */
export function createDestructible(kind, x, z) {
  return {
    kind: kind, x: x, z: z, homeX: x, homeZ: z,
    breakable: kind !== 'couch' && kind !== 'table-fixed',
    grabbable: kind === 'crate' || kind === 'chair',
    broken: false, respawnAt: 0
  };
}
export function breakDestructible(d, tSec) {
  if (!d || d.broken || !d.breakable) return false;
  d.broken = true; d.respawnAt = num(tSec, 0) + PROP_RESPAWN_S;
  return true;
}
/* Returns true on the frame the prop pops back into existence. */
export function stepDestructible(d, tSec) {
  if (!d || !d.broken) return false;
  if (num(tSec, 0) < d.respawnAt) return false;
  d.broken = false; d.x = d.homeX; d.z = d.homeZ;
  return true;
}

/* ---- room camera (pure) ----
   Frames Jerica + the nearest wrestler: look at their midpoint
   (biased to the ring centre), pull back as they spread apart,
   always from the open south side so walls never block. */
export function roomCameraFrame(px, pz, ax, az) {
  var mx = (px + ax) / 2, mz = (pz + az) / 2;
  var spread = Math.hypot(px - ax, pz - az);
  var dist = clamp(9 + spread * 0.9, 10, 17);
  var lookX = mx * 0.7 + ROOM.cx * 0.3;
  var lookZ = mz * 0.7 + ROOM.cz * 0.3;
  return {
    camX: clamp(lookX, ROOM.cx - 8, ROOM.cx + 8),
    camY: 7.5 + spread * 0.25,
    camZ: lookZ - dist,
    lookX: lookX, lookY: 1.1, lookZ: lookZ, dist: dist
  };
}

export var GRUMBLE_LINES = [
  'Oof! The mat is softer than it looks…',
  'I see stars! Pretty ones!',
  'Okay, that was a good slam. Rematch?',
  'My dignity! It is… mostly fine!',
  'Note to self: dodge the kid next time.'
];
export var GRAB_LINES = [
  'Gotcha! Wiggle out if you can!',
  'Bear hug of justice!',
  'No escaping the conference room!'
];

/* ================= live wiring (browser) ================= */

var S = null;
var AGENT_SEEDS = [4101, 4102, 4103, 4104];
var AGENT_SPOTS = [[-6, 384], [6, 384], [-7, 377], [7, 377]];
var PROP_LAYOUT = [
  ['crate', -9.5, 386], ['crate', 9.5, 386], ['crate', -9.5, 374],
  ['chair', -4, 383.5], ['chair', 4, 383.5], ['chair', -4, 376.5],
  ['chair', 4, 376.5], ['table', 0, 380], ['couch', 0, 387.2],
  ['crate', 9.5, 374]
];

function box(T, w, h, d, color, x, y, z) {
  var m = new T.Mesh(
    new T.BoxGeometry(w, h, d),
    new T.MeshStandardMaterial({ color: color, roughness: 0.9, metalness: 0.02 })
  );
  m.position.set(x, y, z);
  return m;
}

function buildArena(ctx) {
  var T = ctx.THREE, scene = ctx.G.scene;
  var g = new T.Group();
  /* floor + wrestling mat + conference-room shell (open south) */
  g.add(box(T, ROOM.halfX * 2 + 2, 0.2, ROOM.halfZ * 2 + 2, '#8a6f4d', ROOM.cx, -0.1, ROOM.cz));
  g.add(box(T, 14, 0.12, 10, '#3a86ff', ROOM.cx, 0.06, ROOM.cz));
  g.add(box(T, 12.4, 0.14, 8.4, '#5aa2ff', ROOM.cx, 0.07, ROOM.cz));
  g.add(box(T, ROOM.halfX * 2 + 2, 4.2, 0.4, '#f2e3c9', ROOM.cx, 2.1, ROOM.cz + ROOM.halfZ + 0.2));
  g.add(box(T, 0.4, 4.2, ROOM.halfZ * 2 + 2, '#e8d5b5', ROOM.cx - ROOM.halfX - 0.2, 2.1, ROOM.cz));
  g.add(box(T, 0.4, 4.2, ROOM.halfZ * 2 + 2, '#e8d5b5', ROOM.cx + ROOM.halfX + 0.2, 2.1, ROOM.cz));
  /* whiteboard + banner stripes on the back wall */
  g.add(box(T, 8, 2.2, 0.12, '#ffffff', ROOM.cx, 2.4, ROOM.cz + ROOM.halfZ - 0.05));
  g.add(box(T, 8.4, 0.5, 0.12, '#ff5da2', ROOM.cx, 3.85, ROOM.cz + ROOM.halfZ - 0.05));
  /* entry pad on the spawn plaza + exit pad inside */
  var padMat = new T.MeshStandardMaterial({ color: '#ff5da2', roughness: 0.6, emissive: '#661133' });
  var pad = new T.Mesh(new T.CylinderGeometry(1.5, 1.5, 0.12, 24), padMat);
  pad.position.set(ROOM.entryPad.x, 0.06, ROOM.entryPad.z);
  g.add(pad);
  g.add(box(T, 0.25, 3.2, 0.25, '#ff5da2', ROOM.entryPad.x - 1.6, 1.6, ROOM.entryPad.z));
  g.add(box(T, 0.25, 3.2, 0.25, '#ff5da2', ROOM.entryPad.x + 1.6, 1.6, ROOM.entryPad.z));
  g.add(box(T, 3.5, 0.4, 0.25, '#ff5da2', ROOM.entryPad.x, 3.3, ROOM.entryPad.z));
  var exit = new T.Mesh(new T.CylinderGeometry(1.3, 1.3, 0.12, 24), padMat);
  exit.position.set(ROOM.exitPad.x, 0.06, ROOM.exitPad.z);
  g.add(exit);
  scene.add(g);
  return g;
}

function propMesh(T, kind) {
  var g = new T.Group();
  if (kind === 'crate') {
    g.add(box(T, 0.9, 0.9, 0.9, '#c98d4b', 0, 0.45, 0));
    g.add(box(T, 0.96, 0.14, 0.96, '#a8743a', 0, 0.45, 0));
  } else if (kind === 'chair') {
    g.add(box(T, 0.55, 0.08, 0.55, '#8338ec', 0, 0.48, 0));
    g.add(box(T, 0.55, 0.7, 0.08, '#8338ec', 0, 0.85, -0.24));
    [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].forEach(function (l) {
      g.add(box(T, 0.07, 0.48, 0.07, '#444444', l[0], 0.24, l[1]));
    });
  } else if (kind === 'table') {
    g.add(box(T, 4.4, 0.14, 1.8, '#7a5230', 0, 0.78, 0));
    [[-2, -0.7], [2, -0.7], [-2, 0.7], [2, 0.7]].forEach(function (l) {
      g.add(box(T, 0.12, 0.78, 0.12, '#5e3f24', l[0], 0.39, l[1]));
    });
  } else if (kind === 'couch') {
    g.add(box(T, 3.4, 0.7, 1.2, '#2ec4b6', 0, 0.45, 0));
    g.add(box(T, 3.4, 0.9, 0.35, '#25a99b', 0, 0.95, 0.45));
    g.add(box(T, 0.4, 0.9, 1.2, '#25a99b', -1.7, 0.7, 0));
    g.add(box(T, 0.4, 0.9, 1.2, '#25a99b', 1.7, 0.7, 0));
  }
  return g;
}

function makeAgent(ctx, buildPerson, seed, spot) {
  var spec = {
    id: 'wrestler-' + seed, quality: 'crowd', seed: seed,
    height: 1.62 + (seed % 5) * 0.05, build: seed % 2 ? 'stocky' : 'average',
    skin: ['#F1C27D', '#C68642', '#FFDFC4', '#8D5524'][seed % 4],
    hairColor: '#2B1B0E', hairStyle: 'tousled', eyeColor: '#3A2A18',
    accent: '#ff5da2',
    top: { type: 'tee', color: ['#FF5252', '#3A86FF', '#4CD964', '#FF9F1C'][seed % 4] },
    bottom: { type: 'pants', color: '#2B4C7E' }, shoes: '#222222'
  };
  var group = buildPerson(spec);
  group.position.set(spot[0], 0, spot[1]);
  ctx.G.scene.add(group);
  return {
    kind: 'agent', seed: seed, profile: residentProfile(seed),
    group: group, pivots: group.userData.pivots || {},
    x: spot[0], z: spot[1], y: 0, vx: 0, vz: 0, vy: 0,
    heading: Math.PI, state: 'idle', stateT: 0, dizzyT: 0,
    grabCooldown: 6 + (seed % 7), phase: seed % 6
  };
}

export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.G.player || !ctx.THREE || !ctx.G.scene) return null;
    var storage = null;
    try { storage = (typeof localStorage !== 'undefined') ? localStorage : null; } catch (e) { storage = null; }
    var contexts = (ctx.streetCombat && ctx.streetCombat.contexts) ||
                   createContextStack('Street');
    S = {
      ctx: ctx, contexts: contexts, settings: loadSettings(storage),
      buffer: createBuffer(), grapple: createGrapple(),
      inRoom: false, padCooldown: 0, lastToastAt: 0,
      agents: [], props: [], pieces: [], prevX: 0, prevZ: 0
    };
    buildArena(ctx);
    PROP_LAYOUT.forEach(function (pl) {
      var d = createDestructible(pl[0], pl[1], pl[2]);
      d.mesh = propMesh(ctx.THREE, pl[0]);
      d.mesh.position.set(pl[1], 0, pl[2]);
      ctx.G.scene.add(d.mesh);
      S.props.push(d);
    });
    import('/lib/jadon/jadon-characters.js').then(function (mod) {
      if (!S || !mod || typeof mod.buildPerson !== 'function') return;
      AGENT_SEEDS.forEach(function (seed, i) {
        try { S.agents.push(makeAgent(ctx, mod.buildPerson, seed, AGENT_SPOTS[i])); }
        catch (e) { /* one wrestler failing never kills the room */ }
      });
    }).catch(function () { /* room still works for props/solo practice */ });
    ctx.roomWrestling = {
      inRoom: function () { return S.inRoom; },
      mode: function () { return S.grapple.mode; },
      room: ROOM
    };
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(update);
    return ctx.roomWrestling;
  } catch (err) {
    try { console.warn('[room-wrestling] init failed (soft):', err && err.message ? err.message : err); } catch (e) { /* ignore */ }
    return null;
  }
}

function toast(msg, ms) {
  var now = Date.now();
  if (S.ctx.toast && now - S.lastToastAt > 1200) {
    S.lastToastAt = now; S.ctx.toast(msg, ms || 2600);
  }
}
function burstPieces(prop) {
  /* slapstick burst: the prop mesh tips/flattens and pops back on
     respawn; a few chunk boxes fly out and fade by sinking. */
  try {
    prop.mesh.rotation.z = 1.2;
    prop.mesh.position.y = -0.25;
    prop.mesh.scale.set(1, 0.35, 1);
    var T = S.ctx.THREE;
    for (var i = 0; i < 5; i++) {
      var c = box(T, 0.22, 0.22, 0.22, '#c98d4b', prop.x, 0.7, prop.z);
      S.ctx.G.scene.add(c);
      S.pieces.push({
        mesh: c, vx: (Math.random() - 0.5) * 4, vz: (Math.random() - 0.5) * 4,
        vy: 2.5 + Math.random() * 2, t: 0
      });
    }
  } catch (e) { /* cosmetic */ }
}
function restoreProp(prop) {
  try {
    prop.mesh.rotation.set(0, 0, 0);
    prop.mesh.scale.set(1, 1, 1);
    prop.mesh.position.set(prop.homeX, 0, prop.homeZ);
  } catch (e) { /* cosmetic */ }
}
function nearestGrabbable(p) {
  var best = null, bestD = GRAB_RANGE;
  S.agents.forEach(function (a) {
    if (a.state === 'dizzy' || a.state === 'flying' || a.state === 'held') return;
    var d = Math.hypot(a.x - p.x, a.z - p.z);
    if (d < bestD) { bestD = d; best = a; }
  });
  S.props.forEach(function (pr) {
    if (pr.broken || !pr.grabbable) return;
    var d = Math.hypot(pr.x - p.x, pr.z - p.z);
    if (d < bestD) { bestD = d; best = pr; }
  });
  return best;
}
function agentDizzy(a, secs, t) {
  a.state = 'dizzy'; a.dizzyT = secs; a.stateT = t;
  a.vx = 0; a.vz = 0; a.vy = 0; a.y = 0;
}
function breakPropsAt(x, z, radius, t) {
  var n = 0;
  S.props.forEach(function (pr) {
    if (pr.breakable && !pr.broken &&
        Math.hypot(pr.x - x, pr.z - z) <= radius) {
      if (breakDestructible(pr, t)) { burstPieces(pr); n++; }
    }
  });
  return n;
}

function enterRoom(p) {
  S.inRoom = true;
  S.contexts.push('Room');
  p.x = ROOM.door.x; p.z = ROOM.door.z; p.vx = 0; p.vz = 0;
  p.heading = 0;
  S.padCooldown = 1.2;
  toast('🤼 Conference Room Wrestling! X/E grab, J strike, B/Ctrl slam, K throw. Nobody gets hurt — dizzy stars only!', 4200);
}
function exitRoom(p) {
  S.inRoom = false;
  S.contexts.pop('Room');
  if (S.grapple.mode !== 'idle') {
    var tgt = S.grapple.target;
    if (tgt && tgt.kind === 'agent') agentDizzy(tgt, 0.5, 0);
    else if (tgt && S.grapple.mode === 'holding') {
      /* set a carried prop down — otherwise its mesh floats at
         carry height forever (test pass 2026-12-11) */
      try { tgt.mesh.position.set(tgt.x, 0, tgt.z); } catch (e) { /* cosmetic */ }
    }
    S.grapple = createGrapple();
  }
  p.x = ROOM.entryPad.x; p.z = ROOM.entryPad.z + 2.6; p.vx = 0; p.vz = 0;
  S.padCooldown = 1.2;
  toast('Back on the plaza. The conference room will keep the mats warm!', 2600);
}

function update(dt, t) {
  if (!S) return;
  dt = clamp(num(dt, 0), 0, 0.05);
  var ctx = S.ctx, G = ctx.G, p = G.player;
  if (!G.input || !G.input.state || G.cutsceneLock) return;
  if (G.input.mode === 'drive' || G.input.mode === 'fly') return;
  S.padCooldown = Math.max(0, S.padCooldown - dt);

  /* doorway pads (on foot only; ADS owns the frame when armed) */
  if (!G.adsActive && !G.fpsActive && S.padCooldown <= 0) { /* FPS equipped: holster before wrestling */
    if (!S.inRoom &&
        Math.hypot(p.x - ROOM.entryPad.x, p.z - ROOM.entryPad.z) < 1.6) {
      enterRoom(p); return;
    }
    if (S.inRoom &&
        Math.hypot(p.x - ROOM.exitPad.x, p.z - ROOM.exitPad.z) < 1.4) {
      exitRoom(p); return;
    }
  }
  if (!S.inRoom) return;
  if (G.adsActive) return;                    /* armed ADS owns the frame */

  /* keep Jerica inside the room */
  var cl = clampToRoom(p.x, p.z, 0.7);
  p.x = cl.x; p.z = cl.z;

  var frame = frameFromState(G.input.state, {
    context: S.contexts.current(), settings: S.settings
  });
  var nowMs = t * 1000;
  if (frame.pressed.interact || frame.pressed.grab) bufferPress(S.buffer, 'grab', nowMs);
  if (frame.pressed.punch) bufferPress(S.buffer, 'strike', nowMs);
  if (frame.pressed.crouch) bufferPress(S.buffer, 'slam', nowMs);
  if (frame.pressed.kick) bufferPress(S.buffer, 'throw', nowMs);

  var g = S.grapple;

  /* finish committed moves */
  var fin = grappleStep(g, 'finish', t);
  if (fin) { /* landing already resolved at move start */ }

  if (g.mode === 'held') {
    /* mash strike/throw/jump to wiggle free */
    if (bufferConsume(S.buffer, 'strike', nowMs) ||
        bufferConsume(S.buffer, 'throw', nowMs) || frame.pressed.jump) {
      var ev = grappleStep(g, 'escapeTap', t);
      playHaptic(G.input, 'light');
      if (ev && ev.type === 'escaped') {
        toast('💨 You wiggle free! ' + ev.target.profile.name + ': "So slippery!"', 2400);
        agentDizzy(ev.target, 1.2, t);
      }
    } else {
      var to = grappleStep(g, 'tick', t);
      if (to && to.type === 'escaped') {
        toast('🤗 ' + to.target.profile.name + ' lets go with a grin. Fair play!', 2400);
        agentDizzy(to.target, 0.8, t);
      }
    }
    /* held: Jerica is pinned in front of the agent, arms flailing */
    if (g.mode === 'held' && g.target) {
      p.x = g.target.x + Math.sin(g.target.heading) * 0.85;
      p.z = g.target.z + Math.cos(g.target.heading) * 0.85;
      p.heading = g.target.heading + Math.PI;
      poseFlail(G.pivots, t);
    }
  } else if (g.mode === 'holding') {
    var tgt = g.target;
    /* carry/drag: target rides in front, movement damped */
    var dx = p.x - S.prevX, dz = p.z - S.prevZ;
    p.x = S.prevX + dx * CARRY_SLOW; p.z = S.prevZ + dz * CARRY_SLOW;
    var hx = p.x + Math.sin(p.heading) * 0.95;
    var hz = p.z + Math.cos(p.heading) * 0.95;
    if (tgt.kind === 'agent') {
      tgt.x = hx; tgt.z = hz; tgt.y = 0.55; tgt.heading = p.heading + Math.PI;
      poseHeld(tgt, t);
    } else {
      tgt.x = hx; tgt.z = hz;
      try { tgt.mesh.position.set(hx, 1.55, hz); } catch (e) { /* cosmetic */ }
    }
    poseGrab(G.pivots);
    if (bufferConsume(S.buffer, 'strike', nowMs) && tgt.kind === 'agent') {
      var sev = grappleStep(g, 'strike', t);
      playHaptic(G.input, sev && sev.dizzy ? 'heavy' : 'light');
      toast('BONK! ' + tgt.profile.name + ': "' +
        GRUMBLE_LINES[g.strikes % GRUMBLE_LINES.length] + '"' +
        (sev && sev.dizzy ? ' (dizzy!)' : ''), 2000);
    } else if (bufferConsume(S.buffer, 'slam', nowMs)) {
      var lev = grappleStep(g, 'slam', t);
      if (lev) doSlam(p, tgt, t);
    } else if (bufferConsume(S.buffer, 'throw', nowMs)) {
      var tev = grappleStep(g, 'throw', t);
      if (tev) doThrow(p, tgt, t);
    } else if (bufferConsume(S.buffer, 'grab', nowMs)) {
      var rev = grappleStep(g, 'release', t);
      if (rev) {
        if (tgt.kind === 'agent') { tgt.y = 0; agentDizzy(tgt, 0.7, t); }
        else try { tgt.mesh.position.set(tgt.x, 0, tgt.z); } catch (e) { /* cosmetic */ }
        toast('Set down gently. Sportsmanship!', 1800);
      }
    }
  } else if (g.mode === 'idle') {
    if (bufferConsume(S.buffer, 'grab', nowMs)) {
      var cand = nearestGrabbable(p);
      if (cand) {
        var gev = grappleStep(g, 'grab', t, cand);
        if (gev) {
          p.heading = Math.atan2(cand.x - p.x, cand.z - p.z);
          playHaptic(G.input, 'light');
          if (cand.kind === 'agent') {
            cand.state = 'held';
            toast('🤼 Grabbed ' + cand.profile.name + '! J strike, B/Ctrl slam, K throw!', 2600);
          } else {
            toast('Picked up the ' + cand.kind + '! K to throw it!', 2000);
          }
        }
      }
    }
    /* free strikes still bonk nearby agents/props */
    if (g.mode === 'idle' && bufferConsume(S.buffer, 'strike', nowMs)) {
      poseStrikeRoom(G.pivots);
      var near = nearestGrabbable(p);
      if (near && near.kind === 'agent') {
        agentDizzy(near, 1.1, t);
        playHaptic(G.input, 'light');
        toast('POW! ' + near.profile.name + ': "' +
          GRUMBLE_LINES[(t | 0) % GRUMBLE_LINES.length] + '"', 2000);
      } else if (near && near.breakable) {
        if (breakDestructible(near, t)) {
          burstPieces(near); playHaptic(G.input, 'heavy');
          toast('💥 SMASH! The ' + near.kind + ' bursts into pieces (it respawns)!', 2200);
        }
      }
    }
  }
  S.prevX = p.x; S.prevZ = p.z;

  stepAgents(dt, t, p);
  stepProps(dt, t);
  poseRoomCamera(p);
}

function doSlam(p, tgt, t) {
  var res = slamResolution(p.x, p.z, p.heading, S.props);
  playHaptic(S.ctx.G.input, res.haptic);
  res.broken.forEach(function (pr) {
    if (breakDestructible(pr, t)) burstPieces(pr);
  });
  if (tgt.kind === 'agent') {
    tgt.x = res.landX; tgt.z = res.landZ;
    agentDizzy(tgt, res.dizzyS, t);
    toast(res.pop + ' ' + tgt.profile.name + ': "' +
      GRUMBLE_LINES[(t | 0) % GRUMBLE_LINES.length] + '"' +
      (res.broken.length ? ' (smashed the ' + res.broken[0].kind + '!)' : ''), 2800);
  } else {
    tgt.x = res.landX; tgt.z = res.landZ;
    if (breakDestructible(tgt, t)) burstPieces(tgt);
    toast('💥 SLAM! The ' + tgt.kind + ' bursts into pieces (it respawns)!', 2400);
  }
  poseSlam(S.ctx.G.pivots);
}
function doThrow(p, tgt, t) {
  var v = throwVelocity(p.heading, 1);
  playHaptic(S.ctx.G.input, 'heavy');
  if (tgt.kind === 'agent') {
    tgt.state = 'flying'; tgt.vx = v.vx; tgt.vz = v.vz; tgt.vy = v.vy; tgt.y = 0.8;
    toast('🌀 THROWN! ' + tgt.profile.name + ' sails across the conference room!', 2400);
  } else {
    tgt.flying = { vx: v.vx, vz: v.vz, vy: v.vy, y: 1.6 };
    toast('🌀 The ' + tgt.kind + ' goes flying!', 2000);
  }
}

function stepAgents(dt, t, p) {
  S.agents.forEach(function (a) {
    a.grabCooldown = Math.max(0, a.grabCooldown - dt);
    if (a.state === 'held') { syncAgent(a); return; }
    if (a.state === 'flying') {
      a.vy -= 14 * dt;
      a.x += a.vx * dt; a.z += a.vz * dt; a.y += a.vy * dt;
      var cl = clampToRoom(a.x, a.z, 0.8); a.x = cl.x; a.z = cl.z;
      if (a.y <= 0) {
        a.y = 0;
        var smashed = breakPropsAt(a.x, a.z, 1.5, t);
        agentDizzy(a, 2.4, t);
        playHaptic(S.ctx.G.input, 'slam');
        toast('THUD! ' + a.profile.name + ' lands on the mat' +
          (smashed ? ', smashing furniture on the way!' : '!') +
          ' Dizzy stars everywhere.', 2600);
      }
      syncAgent(a); return;
    }
    if (a.state === 'dizzy') {
      a.dizzyT -= dt;
      poseDizzy(a, t);
      if (a.dizzyT <= 0) { a.state = 'idle'; a.grabCooldown = Math.max(a.grabCooldown, 4); }
      syncAgent(a); return;
    }
    /* idle AI: amble around the mat; sometimes stroll over and
       grab Jerica (slapstick reversal) when she is free */
    var dx = p.x - a.x, dz = p.z - a.z;
    var dist = Math.hypot(dx, dz);
    var wantGrab = S.grapple.mode === 'idle' && a.grabCooldown <= 0;
    if (wantGrab && dist < 1.5) {
      var ev = grappleStep(S.grapple, 'agentGrab', t, a);
      if (ev) {
        a.state = 'grabbing'; a.heading = Math.atan2(dx, dz);
        a.grabCooldown = 14 + (a.seed % 9);
        playHaptic(S.ctx.G.input, 'heavy');
        toast('🤼 ' + a.profile.name + ': "' +
          GRAB_LINES[a.seed % GRAB_LINES.length] + '" Mash J/K/Space to wiggle free!', 3200);
      }
    } else if (wantGrab && dist < 7) {
      a.heading = Math.atan2(dx, dz);
      a.x += Math.sin(a.heading) * 1.7 * dt;
      a.z += Math.cos(a.heading) * 1.7 * dt;
      poseWalkRoom(a, dt);
    } else {
      a.phase += dt * 0.35;
      var tx = ROOM.cx + Math.sin(a.phase + a.seed) * 6.5;
      var tz = ROOM.cz + Math.cos(a.phase * 0.8 + a.seed) * 4.5;
      var wx = tx - a.x, wz = tz - a.z;
      var wd = Math.hypot(wx, wz);
      if (wd > 0.4) {
        a.heading = Math.atan2(wx, wz);
        a.x += wx / wd * 0.9 * dt;
        a.z += wz / wd * 0.9 * dt;
        poseWalkRoom(a, dt);
      }
    }
    if (a.state === 'grabbing' && S.grapple.mode !== 'held') a.state = 'idle';
    var cl2 = clampToRoom(a.x, a.z, 0.8); a.x = cl2.x; a.z = cl2.z;
    syncAgent(a);
  });
}
function syncAgent(a) {
  try {
    a.group.position.set(a.x, a.y || 0, a.z);
    a.group.rotation.y = a.heading;
    a.group.rotation.x = a.state === 'dizzy' ? -1.35 : 0;  /* flat on the mat */
    if (a.state === 'dizzy') a.group.position.y = 0.25;
  } catch (e) { /* cosmetic */ }
}
function stepProps(dt, t) {
  S.props.forEach(function (pr) {
    if (pr.flying) {
      pr.flying.vy -= 14 * dt;
      pr.x += pr.flying.vx * dt; pr.z += pr.flying.vz * dt;
      pr.flying.y += pr.flying.vy * dt;
      var cl = clampToRoom(pr.x, pr.z, 0.6); pr.x = cl.x; pr.z = cl.z;
      try { pr.mesh.position.set(pr.x, Math.max(0, pr.flying.y), pr.z); pr.mesh.rotation.x += dt * 6; } catch (e) { /* cosmetic */ }
      if (pr.flying.y <= 0) {
        pr.flying = null;
        breakPropsAt(pr.x, pr.z, 1.4, t);
        if (breakDestructible(pr, t)) burstPieces(pr);
        playHaptic(S.ctx.G.input, 'heavy');
        toast('💥 CRASH! Furniture everywhere — it all respawns, promise.', 2200);
      }
      return;
    }
    if (stepDestructible(pr, t)) restoreProp(pr);
  });
  for (var i = S.pieces.length - 1; i >= 0; i--) {
    var pc = S.pieces[i];
    pc.t += dt; pc.vy -= 12 * dt;
    try {
      pc.mesh.position.x += pc.vx * dt;
      pc.mesh.position.z += pc.vz * dt;
      pc.mesh.position.y = Math.max(0.1, pc.mesh.position.y + pc.vy * dt);
      pc.mesh.rotation.x += dt * 5;
      if (pc.t > 1.6) { S.ctx.G.scene.remove(pc.mesh); S.pieces.splice(i, 1); }
    } catch (e) { S.pieces.splice(i, 1); }
  }
}
function poseRoomCamera(p) {
  var G = S.ctx.G;
  if (!G.camera) return;
  var near = null, nd = 1e9;
  S.agents.forEach(function (a) {
    var d = Math.hypot(a.x - p.x, a.z - p.z);
    if (d < nd) { nd = d; near = a; }
  });
  var f = roomCameraFrame(p.x, p.z, near ? near.x : ROOM.cx, near ? near.z : ROOM.cz);
  try {
    G.camera.position.set(f.camX, f.camY, f.camZ);
    G.camera.lookAt(f.lookX, f.lookY, f.lookZ);
  } catch (e) { /* camera is cosmetic here */ }
}

/* poses (cosmetic, guarded) */
function poseGrab(piv) {
  if (!piv) return;
  try {
    if (piv.shoulderL) piv.shoulderL.rotation.x = -1.35;
    if (piv.shoulderR) piv.shoulderR.rotation.x = -1.35;
    if (piv.spine) piv.spine.rotation.x = 0.22;
  } catch (e) { /* cosmetic */ }
}
function poseSlam(piv) {
  if (!piv) return;
  try {
    if (piv.shoulderL) piv.shoulderL.rotation.x = -2.4;
    if (piv.shoulderR) piv.shoulderR.rotation.x = -2.4;
    if (piv.spine) piv.spine.rotation.x = 0.55;
  } catch (e) { /* cosmetic */ }
}
function poseStrikeRoom(piv) {
  if (!piv) return;
  try { if (piv.shoulderR) piv.shoulderR.rotation.x = -1.65; } catch (e) { /* cosmetic */ }
}
function poseFlail(piv, t) {
  if (!piv) return;
  try {
    var w = Math.sin(t * 18) * 0.9;
    if (piv.shoulderL) piv.shoulderL.rotation.x = -2.2 + w;
    if (piv.shoulderR) piv.shoulderR.rotation.x = -2.2 - w;
  } catch (e) { /* cosmetic */ }
}
function poseHeld(a, t) {
  try {
    var w = Math.sin(t * 10 + a.seed) * 0.5;
    if (a.pivots.shoulderL) a.pivots.shoulderL.rotation.x = -2.6 + w;
    if (a.pivots.shoulderR) a.pivots.shoulderR.rotation.x = -2.6 - w;
    if (a.pivots.thighL) a.pivots.thighL.rotation.x = w;
    if (a.pivots.thighR) a.pivots.thighR.rotation.x = -w;
  } catch (e) { /* cosmetic */ }
  syncAgent(a);
}
function poseDizzy(a, t) {
  try {
    if (a.pivots.shoulderL) a.pivots.shoulderL.rotation.x = -2.9;
    if (a.pivots.shoulderR) a.pivots.shoulderR.rotation.x = -0.4;
    if (a.pivots.head) a.pivots.head.rotation.z = Math.sin(t * 3 + a.seed) * 0.3;
  } catch (e) { /* cosmetic */ }
}
function poseWalkRoom(a, dt) {
  try {
    a.phase += dt * 2.2;
    var s = Math.sin(a.phase * 3) * 0.55;
    if (a.pivots.thighL) a.pivots.thighL.rotation.x = s;
    if (a.pivots.thighR) a.pivots.thighR.rotation.x = -s;
    if (a.pivots.shoulderL) a.pivots.shoulderL.rotation.x = -s * 0.7;
    if (a.pivots.shoulderR) a.pivots.shoulderR.rotation.x = s * 0.7;
  } catch (e) { /* cosmetic */ }
}

export default { init: init, createGrapple: createGrapple, grappleStep: grappleStep, ROOM: ROOM };
