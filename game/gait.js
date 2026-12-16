/* JERICA'S CITY — REALISTIC HUMAN GAIT (mega 2026-12-16, crew C).
   Pure joint-angle math, no DOM / no THREE at import: Node-testable
   (tests/humans.test.mjs) and shared by peds.js now, jerica-game's
   poseAvatar next (parent wiring — see applyGait below).
   Mirrors the proven live Jadon gaitPose (jadon-mega.js, shipped
   2026-12-13) joint-for-joint, plus hips counter-yaw/roll, shoulder
   rest abduction, head counter-yaw and a blink clock. Same rig
   convention as buildPerson: facing +Z, thigh/shoulder rotation.x
   positive = limb swings BACK, knee positive = flexion, elbow
   negative = forearm forward, ankle positive = toe down
   (plantarflexion), ankle negative = toes up (dorsiflexion).
   phase: radians, one full cycle = 2 steps. speed01: 0 idle ..
   ~0.35 walk .. 1 sprint. t: seconds (idle breathing / blink). */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
function lerp(a, b, k) { return a + (b - a) * k; }

/* Every pivot buildPerson guarantees. The first 13 are the original
   contract (poseAvatar / street-combat / room-wrestling / phone);
   ankleL/R + neck are additive (mega 2026-12-16). wristL/R are
   aliases of handL/R in collectPivots. */
export var PIVOT_NAMES = [
  'hips', 'spine', 'head', 'shoulderL', 'elbowL', 'handL',
  'shoulderR', 'elbowR', 'handR', 'thighL', 'kneeL', 'thighR', 'kneeR',
  'ankleL', 'ankleR', 'neck'
];

export function gaitPose(phase, speed01, t, out) {
  var s = clamp(num(speed01, 0), 0, 1);
  var run = clamp((s - 0.45) / 0.55, 0, 1);          /* 0 walk .. 1 run */
  var amp = s <= 0.02 ? 0 : lerp(0.42, 0.95, Math.max(s, run * 0.9));
  var sin = Math.sin(phase), cos = Math.cos(phase);
  var sinR = Math.sin(phase + Math.PI), cosR = -cos;
  function knee(c) { /* lift during swing-through, near-straight at strike */
    return Math.pow(Math.max(0, c), 1.3) * lerp(0.75, 1.55, run) * (s > 0.02 ? 1 : 0)
      + Math.max(0, -c) * 0.08 * s;
  }
  function ankle(sn, c) { /* heel strike toes-up -> flat -> toe-off push */
    return (0.28 * Math.max(0, sn) - 0.42 * Math.max(0, -sn) * (0.6 + 0.4 * run)
      + 0.1 * c) * (s > 0.02 ? 1 : 0);
  }
  var idle = s <= 0.02;
  var breath = idle ? Math.sin(num(t, 0) * 1.35) : 0;
  var shift = idle ? Math.sin(num(t, 0) * 0.45) : 0;
  out = out || {};
  out.thighL = sin * amp; out.thighR = sinR * amp;
  out.kneeL = knee(cos); out.kneeR = knee(cosR);
  out.ankleL = ankle(sin, cos); out.ankleR = ankle(sinR, cosR);
  /* counter arm swing: left arm opposes left leg */
  out.shoulderL = idle ? 0.03 * breath : sinR * amp * lerp(0.62, 0.95, run);
  out.shoulderR = idle ? 0.03 * breath : sin * amp * lerp(0.62, 0.95, run);
  /* elbows: soft at walk, pumped ~90deg at run, breathing at idle */
  out.elbowL = -(0.16 + lerp(0.22, 1.05, run) * s + (idle ? 0.03 * breath : 0.12 * Math.max(0, -sinR) * s));
  out.elbowR = -(0.16 + lerp(0.22, 1.05, run) * s + (idle ? 0.03 * breath : 0.12 * Math.max(0, -sin) * s));
  out.wristL = 0.12 * sin * s; out.wristR = 0.12 * sinR * s;
  /* arms hang slightly away from the body, tuck in when running */
  out.shoulderZL = -lerp(0.07, 0.03, run); out.shoulderZR = lerp(0.07, 0.03, run);
  /* torso counter-rotation vs hips; head counter-yaws to hold gaze */
  out.spineYaw = idle ? 0.02 * shift : -sin * lerp(0.07, 0.13, run) * s;
  out.hipsYaw = -out.spineYaw * 0.6;
  out.headYaw = -out.spineYaw * 0.55;
  out.spinePitch = lerp(0.03, 0.24, run) * s + (idle ? 0.012 * breath : 0);
  out.spineRoll = idle ? 0.025 * shift : sin * 0.045 * s;
  out.hipsRoll = idle ? 0.02 * shift : sin * 0.05 * s;
  out.headPitch = -lerp(0.01, 0.1, run) * s + (idle ? 0.008 * breath : 0);
  /* bob: two rises per cycle (flight bob when running); idle breath */
  out.bob = idle ? 0.004 * breath : Math.abs(cos) * lerp(0.022, 0.075, run) * s;
  out.swayX = idle ? 0.014 * shift : sin * 0.032 * s;
  out.lean = lerp(0.02, 0.2, run) * s;
  out.run = run; out.amp = amp; out.idle = idle; out.breath = breath;
  return out;
}

/* Turn-in-place: stepping while heading changes but not translating,
   so a greeting resident shuffles round instead of statue-rotating. */
export function turnStepPose(turnRate, t, out) {
  var k = clamp(Math.abs(num(turnRate, 0)) / 2.2, 0, 1);
  var ph = num(t, 0) * 7;
  out = out || {};
  out.thighL = Math.sin(ph) * 0.3 * k; out.thighR = -Math.sin(ph) * 0.3 * k;
  out.kneeL = Math.max(0, Math.cos(ph)) * 0.55 * k;
  out.kneeR = Math.max(0, -Math.cos(ph)) * 0.55 * k;
  out.ankleL = -out.thighL * 0.5; out.ankleR = -out.thighR * 0.5;
  out.active = k > 0.05;
  return out;
}

/* Ground speed (m/s) -> gait speed01. Walk 1.25 -> ~0.32, jog 3 ->
   0.6, sprint 5.5 -> 1. Standing -> 0 (idle breathing). */
export function speedTo01(mps) {
  var v = Math.max(0, num(mps, 0));
  return v < 0.05 ? 0 : clamp(0.12 + v * 0.16, 0, 1);
}

/* Phase advance rate (rad/s) so feet plant instead of skating:
   cycle length (2 steps) grows with speed, ~1.5 m walk, ~3 m sprint. */
export function phaseRate(mps) {
  var v = Math.max(0, num(mps, 0));
  if (v < 0.05) return 0;
  var cycleLen = Math.min(3.0, 1.1 + 0.35 * v);
  return (Math.PI * 2 * v) / cycleLen;
}

/* Blink clock: 0 eyes open .. 1 shut. Deterministic per seed so a
   crowd never blinks in unison; ~0.13 s close every ~3.7 s. */
export function blinkAmount(t, seed) {
  var period = 3.7;
  var ph = ((num(t, 0) + (Math.abs(num(seed, 0)) % 97) * 0.613) % period + period) % period;
  if (ph > 0.26) return 0;
  return Math.sin((ph / 0.26) * Math.PI);
}

/* Apply a gaitPose to a buildPerson pivot set. base: { hipY } rest
   hips height (pivots.hips.position.y at build). Only rotations +
   hips bob/sway are written; missing pivots are skipped, so old
   rigs (no ankle/neck) still pose. headYawExtra lets a caller add
   look-around on top of the gait's gaze stabilisation. */
export function applyGait(pivots, pose, base) {
  if (!pivots || !pose) return;
  function rx(p, v) { if (p) p.rotation.x = v; }
  rx(pivots.thighL, pose.thighL); rx(pivots.thighR, pose.thighR);
  rx(pivots.kneeL, pose.kneeL); rx(pivots.kneeR, pose.kneeR);
  rx(pivots.ankleL, pose.ankleL); rx(pivots.ankleR, pose.ankleR);
  rx(pivots.shoulderL, pose.shoulderL); rx(pivots.shoulderR, pose.shoulderR);
  if (pivots.shoulderL) pivots.shoulderL.rotation.z = pose.shoulderZL || 0;
  if (pivots.shoulderR) pivots.shoulderR.rotation.z = pose.shoulderZR || 0;
  rx(pivots.elbowL, pose.elbowL); rx(pivots.elbowR, pose.elbowR);
  rx(pivots.handL, pose.wristL); rx(pivots.handR, pose.wristR);
  if (pivots.spine) {
    pivots.spine.rotation.x = pose.spinePitch;
    pivots.spine.rotation.y = pose.spineYaw;
    pivots.spine.rotation.z = pose.spineRoll;
  }
  if (pivots.hips) {
    pivots.hips.rotation.y = pose.hipsYaw || 0;
    pivots.hips.rotation.z = pose.hipsRoll || 0;
    if (base && typeof base.hipY === 'number') pivots.hips.position.y = base.hipY + pose.bob;
    if (base && typeof base.hipX === 'number') pivots.hips.position.x = base.hipX + pose.swayX;
  }
  var headYaw = pose.headYaw + ((base && base.headYawExtra) || 0);
  if (pivots.neck) { pivots.neck.rotation.y = headYaw * 0.45; pivots.neck.rotation.x = pose.headPitch * 0.4; }
  if (pivots.head) { pivots.head.rotation.y = headYaw * 0.55; pivots.head.rotation.x = pose.headPitch * 0.6; }
}
