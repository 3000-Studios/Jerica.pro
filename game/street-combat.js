/* STREET COMBAT — Spider-Man-style unarmed module
   (controls/street-combat). Punch/kick combo chain with buffered
   inputs, soft targeting assist, dodge roll, and slapstick hit
   reactions: residents stagger, get dizzy and grumble — nobody is
   ever hurt (same hard rule as Jadon's melee). Pure logic first
   (combo machine, targeting, reactions — Node-tested), then a
   guarded init(ctx) that reads the shared InputFrame from
   input-layer.js and poses Jerica's pivots after poseAvatar.

   Inputs (Street context): punch = pad R3 / J / touch PUNCH,
   kick = X or K / touch KICK, dodge = double-tap crouch
   (B / Ctrl / DOWN) while not sprinting (sprint + crouch stays
   the T2 slide). Presses buffer for 150 ms (spec) so a press
   during recovery still chains the next move. */

import {
  frameFromState, createBuffer, bufferPress, bufferConsume,
  createTapTracker, tapStep, createContextStack, loadSettings,
  playHaptic
} from './input-layer.js?v=24';

export var CHAIN_WINDOW_S = 1.1;   /* keep a combo alive between hits */
export var DODGE_TIME_S = 0.38;
export var DODGE_SPEED = 7.5;      /* m/s burst during the roll */
export var TARGET_RANGE = 3.2;     /* soft-lock acquisition range (m) */
export var TARGET_CONE = 1.15;     /* half-angle (rad) around heading */

/* The chain: jab, cross, roundhouse kick, uppercut, spin-kick
   finisher. A standalone kick performs the kick move directly and
   feeds the same chain. dur = seconds until the next move may
   start (recovery); lunge = forward step toward the target. */
export var MOVES = [
  { name: 'jab',        kind: 'punch',    dur: 0.30, range: 2.0, knock: 0.7, lunge: 0.55, haptic: 'light', pop: 'POW!' },
  { name: 'cross',      kind: 'punch',    dur: 0.30, range: 2.0, knock: 0.9, lunge: 0.55, haptic: 'light', pop: 'WHAP!' },
  { name: 'roundhouse', kind: 'kick',     dur: 0.36, range: 2.25, knock: 1.4, lunge: 0.7, haptic: 'heavy', pop: 'BONK!' },
  { name: 'uppercut',   kind: 'punch',    dur: 0.34, range: 2.0, knock: 1.2, lunge: 0.6, haptic: 'heavy', pop: 'BOP!' },
  { name: 'spin-kick',  kind: 'finisher', dur: 0.48, range: 2.5, knock: 2.4, lunge: 0.85, haptic: 'slam', pop: 'ZONK!' }
];

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/* ---- combo state machine (pure) ----
   state: { index, readyAt, chainEndsAt, lastMoveAt }
   tryMove(state, action, tSec): returns the move to perform now,
   or null when still recovering / action is not an attack. The
   caller buffers presses and retries each frame, so a press up
   to 150 ms early chains seamlessly (buffer lives in the layer). */
export function createCombo() {
  return { index: 0, readyAt: 0, chainEndsAt: 0, hits: 0 };
}
export function comboExpired(state, tSec) {
  return state.index > 0 && tSec > state.chainEndsAt;
}
export function tryMove(state, action, tSec) {
  if (action !== 'punch' && action !== 'kick') return null;
  var t = num(tSec, 0);
  if (t < state.readyAt) return null;              /* still recovering */
  if (comboExpired(state, t)) { state.index = 0; state.hits = 0; }
  var idx = state.index;
  if (action === 'kick' && idx < 2) idx = 2;       /* kick jumps to the kick */
  var move = MOVES[idx];
  state.index = (idx + 1) % MOVES.length;
  state.readyAt = t + move.dur;
  state.chainEndsAt = t + CHAIN_WINDOW_S;
  state.hits++;
  return { move: move, chainStep: idx, hits: state.hits };
}

/* ---- soft targeting (pure) ----
   candidates: [{x, z, ref}] — returns the best {ref, dist, angle,
   score} inside range+cone, scored distance-first with an angle
   penalty so the resident Jerica faces wins over a nearer one
   behind her. Null when nobody qualifies (swing at air). */
export function pickTarget(px, pz, heading, candidates, range, cone) {
  range = num(range, TARGET_RANGE); cone = num(cone, TARGET_CONE);
  var best = null;
  if (!candidates) return null;
  for (var i = 0; i < candidates.length; i++) {
    var c = candidates[i];
    if (!c || !isFinite(c.x) || !isFinite(c.z)) continue;
    var dx = c.x - px, dz = c.z - pz;
    var dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > range || dist < 0.01) continue;
    var angle = Math.abs(wrapAngle(Math.atan2(dx, dz) - heading));
    if (angle > cone) continue;
    var score = dist + angle * 1.6;
    if (!best || score < best.score) best = { ref: c.ref || c, dist: dist, angle: angle, score: score, x: c.x, z: c.z };
  }
  return best;
}
/* Heading assist: turn toward the target, capped so it reads as
   aim help, not a snap. Returns the new heading. */
export function assistHeading(heading, px, pz, target, dt) {
  if (!target) return heading;
  var want = Math.atan2(target.x - px, target.z - pz);
  var diff = wrapAngle(want - heading);
  return heading + clamp(diff, -9 * num(dt, 0), 9 * num(dt, 0));
}

/* ---- hit reaction (pure, slapstick) ----
   Nobody is hurt: the resident staggers back, pauses dizzy, and
   grumbles. Finisher = longer dizzy + bigger stagger. */
export var BONK_LINES = [
  'Hey! Watch the elbows, Jerica!',
  'Oof — I am seeing little stars…',
  'Was that a dance move?!',
  'Okay, okay, you win this round!'
];
export function reactionForMove(move, fromX, fromZ, targetX, targetZ) {
  var dx = targetX - fromX, dz = targetZ - fromZ;
  var d = Math.sqrt(dx * dx + dz * dz) || 1;
  var knock = move ? num(move.knock, 0.7) : 0.7;
  var finisher = !!(move && move.kind === 'finisher');
  return {
    staggerX: dx / d * knock, staggerZ: dz / d * knock,
    dizzyS: finisher ? 2.2 : 1.1,
    hurt: false, finisher: finisher
  };
}

/* ---- dodge (pure) ---- */
export function dodgeVelocity(moveX, moveY, heading) {
  /* Camera-relative move input -> world burst; neutral stick
     dodges backward (Spider-Man backflip reads better than a
     forward roll into the target). Heading convention matches
     jerica-game: forward = (sin h, cos h). */
  var mx = num(moveX, 0), my = num(moveY, 0);
  var len = Math.sqrt(mx * mx + my * my);
  var fx = Math.sin(heading), fz = Math.cos(heading);
  var rx = -Math.cos(heading), rz = Math.sin(heading);
  var dx, dz;
  if (len < 0.2) { dx = -fx; dz = -fz; }
  else { dx = (fx * my + rx * mx) / len; dz = (fz * my + rz * mx) / len; }
  return { vx: dx * DODGE_SPEED, vz: dz * DODGE_SPEED };
}

/* ================= live wiring (browser) ================= */

var S = null;

function poseStrike(pivots, move, phase) {
  /* phase 0..1 across the move. Arm/leg swings override the walk
     pose for the strike; spine twists into it. All guarded. */
  if (!pivots || !move) return;
  var swing = Math.sin(Math.min(1, phase) * Math.PI);
  try {
    if (move.kind === 'kick' || move.kind === 'finisher') {
      if (pivots.thighR) pivots.thighR.rotation.x = -1.5 * swing;
      if (pivots.kneeR) pivots.kneeR.rotation.x = 0.25 * swing;
      if (pivots.shoulderL) pivots.shoulderL.rotation.x = -1.2 * swing;
      if (pivots.shoulderR) pivots.shoulderR.rotation.x = 0.8 * swing;
      if (pivots.spine) pivots.spine.rotation.y = (move.kind === 'finisher' ? 1.4 : 0.7) * swing;
    } else {
      var left = move.name === 'jab';
      var arm = left ? pivots.shoulderL : pivots.shoulderR;
      var other = left ? pivots.shoulderR : pivots.shoulderL;
      if (arm) arm.rotation.x = -1.65 * swing;
      if (other) other.rotation.x = 0.55 * swing;
      if (pivots.spine) {
        pivots.spine.rotation.y = (left ? -0.45 : 0.45) * swing;
        pivots.spine.rotation.x = 0.12 * swing + (move.name === 'uppercut' ? -0.18 * swing : 0);
      }
    }
  } catch (e) { /* pose is cosmetic */ }
}

export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.G.player) return null;
    var storage = null;
    try { storage = (typeof localStorage !== 'undefined') ? localStorage : null; } catch (e) { storage = null; }
    S = {
      ctx: ctx,
      contexts: createContextStack('Street'),
      settings: loadSettings(storage),
      buffer: createBuffer(),
      combo: createCombo(),
      crouchTap: createTapTracker(),
      strike: null,          /* {move, startedAt} */
      dodgeT: 0,
      lastToastAt: 0
    };
    ctx.streetCombat = {
      contexts: S.contexts,
      combo: function () { return { hits: S.combo.hits, index: S.combo.index }; },
      settings: function () { return S.settings; }
    };
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(update);
    return ctx.streetCombat;
  } catch (err) {
    try { console.warn('[street-combat] init failed (soft):', err && err.message ? err.message : err); } catch (e) { /* ignore */ }
    return null;
  }
}

function update(dt, t) {
  if (!S) return;
  dt = clamp(num(dt, 0), 0, 0.05);
  var ctx = S.ctx, G = ctx.G, p = G.player;
  if (!G.input || !G.input.state || G.cutsceneLock) return;
  if (G.input.mode === 'drive' || G.input.mode === 'fly') return;
  if (G.adsActive) return;                    /* armed ADS owns the frame */
  if (S.contexts.current() !== 'Street') return; /* Room/FPS context owns input */
  var frame = frameFromState(G.input.state, {
    context: S.contexts.current(), settings: S.settings
  });
  var nowMs = t * 1000;

  /* buffer attack/dodge presses (150 ms spec window) */
  if (frame.pressed.punch) bufferPress(S.buffer, 'punch', nowMs);
  if (frame.pressed.kick) bufferPress(S.buffer, 'kick', nowMs);
  var crouchEdge = frame.pressed.crouch;
  var crouchReleased = S._crouchWasHeld && !frame.held.crouch;
  S._crouchWasHeld = frame.held.crouch;
  if (tapStep(S.crouchTap, crouchEdge, crouchReleased, nowMs) === 'double' &&
      !frame.held.sprint && p.grounded && !(p.slideT > 0)) {
    bufferPress(S.buffer, 'dodge', nowMs);
  }

  /* dodge roll: burst velocity, brief i-frame flavour (no enemy
     attacks exist yet — the roll itself is the deliverable) */
  if (S.dodgeT > 0) {
    S.dodgeT = Math.max(0, S.dodgeT - dt);
    if (G.pivots && G.pivots.spine) {
      try { G.pivots.spine.rotation.x = Math.sin((1 - S.dodgeT / DODGE_TIME_S) * Math.PI) * 0.9; } catch (e) { /* cosmetic */ }
    }
  } else if (bufferConsume(S.buffer, 'dodge', nowMs)) {
    var dv = dodgeVelocity(frame.move.x, frame.move.y, p.heading);
    p.vx = dv.vx; p.vz = dv.vz;
    S.dodgeT = DODGE_TIME_S;
    playHaptic(G.input, 'light');
  }

  /* attacks: consume buffered press when the combo is ready */
  var action = null;
  if (S.combo.readyAt <= t) {
    if (bufferConsume(S.buffer, 'punch', nowMs)) action = 'punch';
    else if (bufferConsume(S.buffer, 'kick', nowMs)) action = 'kick';
  }
  if (action) {
    var hit = tryMove(S.combo, action, t);
    if (hit) {
      S.strike = { move: hit.move, startedAt: t };
      var peds = (typeof ctx.getPeds === 'function') ? (ctx.getPeds() || []) : [];
      var cands = peds.map(function (ped) {
        return { x: ped.group.position.x, z: ped.group.position.z, ref: ped };
      });
      var target = pickTarget(p.x, p.z, p.heading, cands, Math.max(TARGET_RANGE, hit.move.range + 1.2));
      if (target) {
        p.heading = assistHeading(p.heading, p.x, p.z, target, 1 / 30);
        /* lunge into range, Spider-Man style */
        var dx = target.x - p.x, dz = target.z - p.z;
        var dist = Math.sqrt(dx * dx + dz * dz) || 1;
        var step = Math.min(hit.move.lunge, Math.max(0, dist - 1.1));
        p.x += dx / dist * step; p.z += dz / dist * step;
        if (dist - step <= hit.move.range + 0.35) {
          var ped = target.ref;
          var react = reactionForMove(hit.move, p.x, p.z, target.x, target.z);
          ped.dodgeX = (ped.dodgeX || 0) + react.staggerX;
          ped.dodgeZ = (ped.dodgeZ || 0) + react.staggerZ;
          ped.pauseT = Math.max(ped.pauseT || 0, react.dizzyS);
          ped.heading = Math.atan2(p.x - target.x, p.z - target.z);
          if (ped.group) ped.group.rotation.y = ped.heading;
          playHaptic(G.input, hit.move.haptic);
          if (ctx.toast && nowMs - S.lastToastAt > 1400) {
            S.lastToastAt = nowMs;
            var name = ped.profile && ped.profile.name ? ped.profile.name : 'Resident';
            ctx.toast(hit.move.pop + ' ' + name + ': "' +
              BONK_LINES[S.combo.hits % BONK_LINES.length] + '"' +
              (S.combo.hits > 1 ? '  (combo x' + S.combo.hits + ')' : ''), 2200);
          }
        } else {
          playHaptic(G.input, 'light');   /* whiffed lunge */
        }
      }
    }
  }

  /* strike pose overrides walk pose while the move plays */
  if (S.strike) {
    var phase = (t - S.strike.startedAt) / S.strike.move.dur;
    if (phase >= 1) S.strike = null;
    else poseStrike(G.pivots, S.strike.move, phase);
  }
  if (comboExpired(S.combo, t)) { S.combo.index = 0; S.combo.hits = 0; }
}

export default { init: init, MOVES: MOVES, tryMove: tryMove, pickTarget: pickTarget };
