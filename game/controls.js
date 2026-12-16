/* CONTROLS — mobile-controls polish + the settings behind Phone →
   Settings → 🎮 Controls (Train 1).
   The touch layout itself (floating left stick + compact context cluster + drag-look
   on open screen) lives in lib/jadon/jadon-input.js and is already
   the classic mobile pattern; this module only layers player prefs on
   top of it:
     - sens:       look sensitivity, written live into
                   input.config.sensitivity (scales ALL look input).
     - btnScale:   0.85 / 1 / 1.2 — scales the button wheel + stick.
     - btnOpacity: 0.4..1 — see-through for the wheel buttons + stick.
     - layout:     show/hide the whole on-screen touch layer.
     - scheme:     Auto / Touch / Gamepad / Keyboard (Auto follows the
                   last real device and swaps live; default Auto).
   Settings persist in save.controls (additive field, defaulted by
   applySaveDefaults in jerica-game.js; the save key is unchanged).
   Pure helpers (normalizeControls / applyTouchSettings) are exported
   for Node tests — this module touches no DOM at import time; every
   document access happens inside init()/apply() and is guarded. */

import { normalizeScheme, nextScheme } from '../lib/jadon/jadon-touch.js?v=26';

export var SENS_MIN = 0.4;
export var SENS_MAX = 2;
export var BTN_SCALES = [0.85, 1, 1.2];
export var OPACITY_MIN = 0.4;
export var OPACITY_MAX = 1;

export var DEFAULT_CONTROLS = { sens: 1, btnScale: 1, btnOpacity: 0.9, layout: true, scheme: 'auto' };

/* GTA V layout help lines (2026-12-16; full table docs/CONTROLS-GTA.md,
   machine tables in game/input-layer.js GTA_MAP/CONTEXTS). Exported so
   Phone → Settings → Controls and the help panel can render the same
   words the buttons actually do. */
export var GTA_HELP_LINES = [
  '🎮 On foot: LS move · RS camera · A sprint · X jump · Y enter/exit · B melee (hold aiming = reload)',
  'LT aim/ADS · RT fire · LB weapon wheel (hold = paint grenade) · RB gadget · L3 crouch · R3 look behind',
  'D-pad: Up dance · Down call dog · Left weather · Right time of day · View map · Menu help',
  '🚗 Driving: RT gas · LT brake/reverse · A handbrake · Y exit · B cinematic · L3 horn · R3 look behind · RB turbo · D-pad L/R radio, Up weather, Down headlights',
  '⌨️ WASD move · Shift sprint · Space jump · F enter/exit · V melee · Tab weapon wheel · C crouch · R reload',
  '📱 Touch: left stick move · drag to look · SPRINT/JUMP/ENTER/PUNCH/AIM/FIRE/ITEMS/CROUCH · GAS/BRAKE/HANDBRAKE/HORN/EXIT'
];

var S = null; /* module state, created by init() */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function nearestScale(v) {
  var best = BTN_SCALES[0], bestD = Infinity;
  for (var i = 0; i < BTN_SCALES.length; i++) {
    var d = Math.abs(BTN_SCALES[i] - v);
    if (d < bestD) { bestD = d; best = BTN_SCALES[i]; }
  }
  return best;
}

function isNum(v) { return typeof v === 'number' && !isNaN(v) && isFinite(v); }

/* Normalize an arbitrary saved/patched controls object. Non-object
   input (or missing fields) yields the defaults; numbers are clamped
   (btnScale snaps to the nearest offered size). Always returns a
   fresh object with exactly the four known fields. */
export function normalizeControls(raw) {
  var out = {
    sens: DEFAULT_CONTROLS.sens,
    btnScale: DEFAULT_CONTROLS.btnScale,
    btnOpacity: DEFAULT_CONTROLS.btnOpacity,
    layout: DEFAULT_CONTROLS.layout,
    scheme: DEFAULT_CONTROLS.scheme
  };
  if (!raw || typeof raw !== 'object') return out;
  if (isNum(raw.sens)) out.sens = clamp(raw.sens, SENS_MIN, SENS_MAX);
  if (isNum(raw.btnScale)) out.btnScale = nearestScale(raw.btnScale);
  if (isNum(raw.btnOpacity)) out.btnOpacity = clamp(raw.btnOpacity, OPACITY_MIN, OPACITY_MAX);
  if (typeof raw.layout === 'boolean') out.layout = raw.layout;
  out.scheme = normalizeScheme(raw.scheme);
  return out;
}

/* Apply touch settings to element-like objects ({style:{}} is enough —
   that is what the Node tests pass). els = {root, stick, wrap, btns}
   where btns may be an array or a name->element map. Every element is
   handled independently: a null/broken one never skips the others. */
export function applyTouchSettings(els, settings) {
  if (!els || typeof els !== 'object') return;
  var s = normalizeControls(settings);
  var opacity = String(s.btnOpacity);
  /* The layout engine in jadon-input sizes/positions every rect from
     btnScale; legacy CSS transforms would move the cluster back over
     the centre, so clear them and let opacity be the only paint here.
     Root visibility is owned by the input scheme resolver. */
  try {
    if (els.wrap && els.wrap.style) {
      els.wrap.style.transform = '';
      els.wrap.style.transformOrigin = '';
      els.wrap.style.opacity = opacity;
    }
  } catch (e) { /* one bad element must not skip the rest */ }
  try {
    if (els.stick && els.stick.style) {
      els.stick.style.transform = '';
      els.stick.style.transformOrigin = '';
      els.stick.style.opacity = opacity;
    }
  } catch (e) { /* ditto */ }
  try {
    var list = [];
    if (Array.isArray(els.btns)) list = els.btns;
    else if (els.btns && typeof els.btns === 'object') {
      for (var k in els.btns) { if (els.btns[k]) list.push(els.btns[k]); }
    }
    for (var i = 0; i < list.length; i++) {
      try {
        if (list[i] && list[i].style) list[i].style.opacity = opacity;
      } catch (e) { /* skip that button only */ }
    }
  } catch (e) { /* buttons optional */ }
  try {
    if (els.root && els.root.dataset) els.root.dataset.scheme = s.scheme;
  } catch (e) { /* root optional */ }
}

/* ---- live applier (browser only; everything guarded) ---- */

function applyLive() {
  if (!S || !S.ctx) return;
  var ctx = S.ctx;
  /* look sensitivity — the input module's config is live-mutable and
     scales mouse, touch-drag and gamepad look alike. */
  try {
    var input = ctx.G && ctx.G.input;
    if (input && input.config) input.config.sensitivity = S.settings.sens;
  } catch (e) { /* input not ready yet — the frame re-apply covers it */ }
  try {
    var inp0 = ctx.G && ctx.G.input;
    if (inp0 && typeof inp0.setTouchPrefs === 'function') {
      inp0.setTouchPrefs({
        scheme: S.settings.scheme, layout: S.settings.layout,
        scale: S.settings.btnScale, opacity: S.settings.btnOpacity
      });
    }
    if (inp0 && typeof inp0.setTouchContext === 'function') {
      var context = 'Street';
      if (inp0.mode === 'drive') context = 'Drive';
      else if (ctx.streetCombat && ctx.streetCombat.contexts) context = ctx.streetCombat.contexts.current();
      inp0.setTouchContext(context);
    }
  } catch (e) { /* scheme/context sync is best-effort */ }
  /* touch DOM paint only when prefs change; context sync above is
     already change-detected inside jadon-input. */
  var sig = [S.settings.btnScale, S.settings.btnOpacity, S.settings.layout, S.settings.scheme].join('|');
  if (sig === S.appliedSig) return;
  S.appliedSig = sig;
  try {
    var inp = ctx.G && ctx.G.input;
    if (!inp || typeof inp.touchEls !== 'function') return;
    var els = inp.touchEls();
    if (!els) return;
    var wrap = null;
    if (typeof document !== 'undefined' && document && typeof document.getElementById === 'function') {
      wrap = document.getElementById('tBtns');
    }
    var btns = [];
    if (els.btns) {
      for (var k in els.btns) { if (els.btns[k]) btns.push(els.btns[k]); }
    }
    applyTouchSettings({ root: els.root || null, stick: els.stick || null, wrap: wrap, btns: btns }, S.settings);
  } catch (e) { /* touch layer is a bonus — never break the frame */ }
}

export function init(ctx) {
  try {
    ctx = ctx || {};
    var settings = normalizeControls(ctx.save ? ctx.save.controls : null);
    if (ctx.save) ctx.save.controls = settings;
    S = { ctx: ctx, settings: settings, frames: 0, appliedSig: '' };
    applyLive();
    /* Context (Street/Room/FPS/Drive) and the auto-detected device can
       change on any frame, so keep syncing. jadon-input change-detects
       layout/context/scheme internally; this does not rebuild DOM. */
    if (typeof ctx.registerUpdate === 'function') {
      ctx.registerUpdate(function () {
        if (!S) return;
        S.frames++;
        applyLive();
      });
    }
    ctx.controls = {
      help: GTA_HELP_LINES.slice(),
      get: function () {
        return {
          sens: S.settings.sens, btnScale: S.settings.btnScale,
          btnOpacity: S.settings.btnOpacity, layout: S.settings.layout,
          scheme: S.settings.scheme
        };
      },
      set: function (patch) {
        var merged = {
          sens: S.settings.sens, btnScale: S.settings.btnScale,
          btnOpacity: S.settings.btnOpacity, layout: S.settings.layout,
          scheme: S.settings.scheme
        };
        if (patch && typeof patch === 'object') {
          for (var k in patch) merged[k] = patch[k];
        }
        S.settings = normalizeControls(merged);
        if (ctx.save) ctx.save.controls = S.settings;
        applyLive();
        if (typeof ctx.persist === 'function') {
          try { ctx.persist(); } catch (e) { /* persistence is best-effort */ }
        }
        return ctx.controls.get();
      }
    };
    return ctx.controls;
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) console.warn('[controls] init failed (soft):', err && err.message ? err.message : err);
    return null;
  }
}

export { nextScheme };
export default { init: init, normalizeControls: normalizeControls, applyTouchSettings: applyTouchSettings, nextScheme: nextScheme, GTA_HELP_LINES: GTA_HELP_LINES };
