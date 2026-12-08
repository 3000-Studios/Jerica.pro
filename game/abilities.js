/* abilities.js — JERICA'S CITY (JC-OVERHAUL T2) — CoD-style character
 * abilities math: crouch + slide (fall damage joins in T4).
 * Pure logic only — no DOM / THREE / storage — so node --test can
 * exercise it headlessly (tests/abilities.test.mjs) and jerica-game.js
 * step() stays the only place that touches live state.
 *
 * The input lib already produces the raw signals on every device:
 *   keyboard Ctrl/C (hold), touch DOWN button, Xbox pad B (hold/edge),
 *   sprint = Shift / RUN toggle / pad L3 latch / double-tap-forward.
 * step() combines them through the helpers below.
 */

export var CROUCH_SPEED_MULT = 0.5;   /* crouched move speed multiplier */
export var SLIDE_TIME = 0.55;         /* seconds a slide lasts */
export var SLIDE_START_SPEED = 9.5;   /* m/s at slide start */
export var SLIDE_END_SPEED = 3.5;     /* m/s as the slide dies out */
export var SLIDE_MIN_SPEED = 6;       /* must be moving faster than this to slide */

/* A slide starts on a crouch EDGE (a fresh press, not a hold) while
 * sprinting, grounded, not already sliding, and moving fast. Walking
 * into a crouch press just crouches. */
export function slideShouldStart(s) {
  if (!s) return false;
  return !!(s.crouchEdge && s.sprint && s.grounded && !s.sliding &&
    (typeof s.speed === 'number' ? s.speed : 0) > SLIDE_MIN_SPEED);
}

/* Slide speed decays linearly from SLIDE_START_SPEED to
 * SLIDE_END_SPEED across the slide. tLeft counts down SLIDE_TIME → 0. */
export function slideSpeedAt(tLeft) {
  var t = (typeof tLeft === 'number' && isFinite(tLeft)) ? tLeft : 0;
  var f = Math.max(0, Math.min(1, t / SLIDE_TIME));
  return SLIDE_END_SPEED + (SLIDE_START_SPEED - SLIDE_END_SPEED) * f;
}

/* ---------------- fall damage (JC-OVERHAUL T4) ----------------
 * The Boss's rule: falls cost only a LITTLE health. Drops up to
 * FALL_SAFE metres are free (hops, curbs, small ledges never hurt);
 * past that the cost grows gently and is hard-capped at FALL_MAX_DMG,
 * so even a skyscraper drop is a bruise, not a wipeout. step() also
 * floors the result at 1 HP — a fall alone can never knock Jerica out;
 * DAD's visits patch her back to full. */
export var FALL_SAFE = 6.5;    /* metres of free fall */
export var FALL_MIN_DMG = 4;   /* first damage step past the threshold */
export var FALL_MAX_DMG = 10;  /* hard cap per fall */

export function fallDamage(fallDist) {
  var d = (typeof fallDist === 'number' && isFinite(fallDist)) ? fallDist : 0;
  if (d <= FALL_SAFE) return 0;
  return Math.min(FALL_MAX_DMG, Math.round(FALL_MIN_DMG + (d - FALL_SAFE) * 0.8));
}
