/* INPUT LAYER — Xbox-style shared controls (controls/street-combat).
   One InputFrame per poll; game code reads the frame, never raw
   devices. This module is the shared spec layer for all three
   cities: pure math + tables (Node-testable, no DOM at import),
   plus a thin adapter that folds the existing unified device state
   (lib/jadon/jadon-input.js: gamepad standard mapping, keyboard +
   pointer-lock mouse, touch wheel) into an InputFrame. Later
   modules (conference-room wrestling, armed FPS + equip) push
   their context onto the stack and read the same frame shape.

   Spec numbers (Dumas handover design, 2026-12-11):
     look @ sensitivity 6: yaw 240 deg/s, pitch 180 deg/s
     look accel: 1.0 -> 1.6 over 0.35 s, after deflection > 0.92
       held for 0.10 s; off while ADS
     ADS look: x0.55 / zoom; aim-assist slowdown x0.65
     buffer: attack/dodge 150 ms, jump 100 ms
     hold 250 ms, double-tap 220 ms
     haptics: light .2/0 60ms, heavy .6/.3 120ms,
              slam 1/.6 220ms, fire 0/.35 40ms */

export var LOOK_YAW_DEG = 240;      /* at sensitivity 6, full deflection */
export var LOOK_PITCH_DEG = 180;
export var SENS_DEFAULT = 6, SENS_MIN = 1, SENS_MAX = 10;
export var ACCEL_MAX = 1.6, ACCEL_RAMP_S = 0.35;
export var ACCEL_DEFLECT = 0.92, ACCEL_ARM_S = 0.10;
export var ADS_LOOK = 0.55, AIM_ASSIST = 0.65;
export var BUFFER_MS = { attack: 150, dodge: 150, jump: 100, punch: 150, kick: 150 };
export var HOLD_MS = 250, DOUBLE_TAP_MS = 220;

export var HAPTICS = {
  light: { strong: 0.2, weak: 0.0, ms: 60 },
  heavy: { strong: 0.6, weak: 0.3, ms: 120 },
  slam:  { strong: 1.0, weak: 0.6, ms: 220 },
  fire:  { strong: 0.0, weak: 0.35, ms: 40 }
};

/* Context binding tables. Only the top context on the stack owns
   input (context ownership); lower contexts see nothing. Street is
   live now; Room/FPS tables are declared so those modules slot in
   without reshaping the frame. */
/* GTA V layout (Boss order 2026-12-13, ported to Jerica 2026-12-16;
   full table in docs/CONTROLS-GTA.md). Pad column first, then
   keyboard (GTA PC), then touch label. Room keeps its wrestling
   touch labels on the same GTA pad buttons (grab=Y interact,
   strike=B melee, slam=L3 crouch, jump=X). */
export var CONTEXTS = {
  Menu:   { confirm: ['A', 'Enter', 'tap'], back: ['B', 'Escape'], nav: ['stick', 'dpad', 'arrows'] },
  Street: { move: ['LS', 'WASD', 'stick'], look: ['RS', 'mouse', 'drag'],
            sprint: ['A', 'Shift', 'SPRINT'], jump: ['X', 'Space', 'JUMP'],
            interact: ['Y', 'F', 'ENTER'], melee: ['B', 'V', 'PUNCH'],
            punch: ['B', 'J', 'PUNCH'], kick: ['X-key', 'K', 'KICK'],
            aim: ['LT', 'mouse2', 'AIM'], fire: ['RT', 'mouse0', 'FIRE'],
            swap: ['LB', 'Tab', 'ITEMS'], gadget: ['RB', 'ZIP!'],
            crouch: ['L3', 'C', 'CROUCH'], lookBehind: ['R3'],
            dodge: ['L3-double', 'Ctrl-double'],
            emote: ['DpadUp', 'B', 'FUN'], dog: ['DpadDown', 'Q', 'DOG'],
            weather: ['DpadLeft', 'G'], tod: ['DpadRight', 'T'],
            map: ['View', 'M'], menu: ['Menu', 'Escape'] },
  Drive:  { steer: ['LS', 'A/D', 'stick'], look: ['RS', 'mouse', 'drag'],
            gas: ['RT', 'W', 'GAS'], brake: ['LT', 'S', 'BRAKE'],
            handbrake: ['A', 'Space', 'HANDBRAKE'], interact: ['Y', 'F', 'EXIT'],
            cinematic: ['B'], horn: ['L3', 'H', 'HORN'], lookBehind: ['R3'],
            boost: ['RB', 'Shift', 'TURBO'],
            radioPrev: ['DpadLeft'], radioNext: ['DpadRight', 'N'],
            weather: ['DpadUp', 'G'], lights: ['DpadDown', 'L'] },
  Room:   { grab: ['Y', 'E', 'GRAB'], strike: ['B', 'J', 'STRIKE'], slam: ['L3', 'Ctrl', 'SLAM'], throw: ['K', 'THROW'], dodge: ['L3-double', 'SLAM-double'], jump: ['X', 'Space', 'JUMP'] },
  FPS:    { fire: ['RT', 'mouse0', 'FIRE'], ads: ['LT', 'mouse2', 'AIM'], reload: ['B-hold-aiming', 'R', 'LOAD'],
            equip: ['LT', 'RT', 'LB', 'ITEMS'], holster: ['B', 'J', 'K', 'RB', 'HOLSTER', 'ZIP!'],
            melee: ['B', 'V'], swap: ['LB', 'Tab', 'ITEMS'], jump: ['X', 'Space', 'JUMP'],
            crouch: ['L3', 'C', 'CROUCH'], lookBehind: ['R3'] }
};

/* GTA map for help/settings surfaces (mirrors Jadon's GTA_MAP in
   lib/jadon/jadon-mega.js, Jerica wording). */
export var GTA_MAP = {
  foot: {
    LS: 'Move', RS: 'Camera / look', A: 'Sprint (hold)', X: 'Jump / climb',
    Y: 'Enter / exit vehicle (use)', B: 'Melee (hold while aiming = reload)',
    LT: 'Aim / ADS', RT: 'Fire', LB: 'Weapon wheel (tap = next item, hold = paint grenade)',
    RB: 'Context / gadget (web swing)', L3: 'Crouch / slide', R3: 'Look behind',
    'D-pad Up': 'Dance / emote (hold = wheel)', 'D-pad Down': 'Call dog',
    'D-pad Left': 'Weather', 'D-pad Right': 'Time of day', View: 'Map', Menu: 'Pause / help'
  },
  drive: {
    LS: 'Steer', RS: 'Camera', RT: 'Accelerate (gas)', LT: 'Brake / reverse',
    A: 'Handbrake', Y: 'Exit vehicle', B: 'Cinematic camera (hold)',
    LB: 'Handbrake (alt)', RB: 'Turbo', L3: 'Horn', R3: 'Look behind',
    'D-pad Left/Right': 'Radio station', 'D-pad Up': 'Weather', 'D-pad Down': 'Headlights'
  },
  keyboard: {
    WASD: 'Move / drive', Mouse: 'Camera', Shift: 'Sprint / turbo', Space: 'Jump / handbrake',
    F: 'Enter / exit vehicle', E: 'Use (alt)', V: 'Melee', J: 'Punch', K: 'Kick',
    'Right click': 'Aim / ADS', 'Left click': 'Fire', Tab: 'Weapon wheel', '1/2/3': 'Items',
    C: 'Crouch / slide', R: 'Reload', Q: 'Call dog', B: 'Dance', M: 'Map', H: 'Horn', L: 'Headlights', N: 'Radio next'
  },
  touch: {
    'Left stick': 'Move (push far = sprint)', 'Drag screen': 'Camera',
    SPRINT: 'Sprint (GTA A)', JUMP: 'Jump (GTA X)', ENTER: 'Enter/exit (GTA Y)',
    'PUNCH/KICK': 'Melee (GTA B)', AIM: 'Aim/ADS (GTA LT)', FIRE: 'Fire (GTA RT)',
    ITEMS: 'Weapon wheel (GTA LB)', 'ZIP!': 'Context/gadget (GTA RB)',
    CROUCH: 'Crouch (GTA L3)', GAS: 'Accelerate (GTA RT)', BRAKE: 'Brake/reverse (GTA LT)',
    HANDBRAKE: 'Handbrake (GTA A)', HORN: 'Horn (GTA L3)', EXIT: 'Exit vehicle (GTA Y)'
  }
};

/* Pure pad->action edges for one frame (standard-mapping indices,
   same numbers as PAD in lib/jadon/jadon-input.js). down/prev are
   boolean arrays; mode: 'foot' | 'drive'. Spec mirror of the live
   wiring in jadon-input pollPad — tests pin both to this table. */
export var GTA_PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
  VIEW: 8, MENU: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export function gtaPadActions(down, prev, mode) {
  down = down || []; prev = prev || [];
  function e(i) { return !!down[i] && !prev[i]; }
  var P = GTA_PAD, a = {};
  if (mode === 'drive') {
    a.handbrake = e(P.A) || e(P.LB); a.exitVehicle = e(P.Y);
    a.cinematicHeld = !!down[P.B]; a.horn = e(P.L3);
    a.lookBehindHeld = !!down[P.R3];
    a.accelerate = !!down[P.RT]; a.brakeReverse = !!down[P.LT];
    a.turboHeld = !!down[P.RB];
    a.radioPrev = e(P.LEFT); a.radioNext = e(P.RIGHT);
    a.weather = e(P.UP); a.lights = e(P.DOWN);
  } else {
    a.sprintHeld = !!down[P.A]; a.jump = e(P.X); a.enterExit = e(P.Y);
    a.melee = e(P.B); a.reload = !!down[P.B] && !!down[P.LT];
    a.aimHeld = !!down[P.LT]; a.fireHeld = !!down[P.RT];
    a.weaponWheel = e(P.LB); a.context = e(P.RB); a.crouch = e(P.L3);
    a.lookBehindHeld = !!down[P.R3];
    a.emote = e(P.UP); a.dog = e(P.DOWN); a.weather = e(P.LEFT); a.tod = e(P.RIGHT);
  }
  a.map = e(P.VIEW); a.menu = e(P.MENU);
  return a;
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

/* Scaled radial deadzone + response curve. Magnitude below dz is
   zero; above it rescales dz..1 -> 0..1, then curve exponent
   shapes fine control near centre. Direction preserved. */
export function stickVector(x, y, dz, curve, out) {
  out = out || { x: 0, y: 0, mag: 0 };
  dz = clamp(num(dz, 0.15), 0, 0.9);
  curve = clamp(num(curve, 1.35), 0.5, 3); /* GTA/touch-fix spec curve (was 1.6) */
  x = num(x, 0); y = num(y, 0);
  var m = Math.sqrt(x * x + y * y);
  if (!(m > dz)) { out.x = 0; out.y = 0; out.mag = 0; return out; }
  var s = Math.min(1, (m - dz) / (1 - dz));
  s = Math.pow(s, curve);
  out.x = x / m * s; out.y = y / m * s; out.mag = s;
  return out;
}

/* Look rates in rad/s at full deflection for a 1..10 sensitivity
   (6 = spec default 240/180 deg/s, linear in sensitivity). */
export function lookRates(sensitivity) {
  var k = clamp(num(sensitivity, SENS_DEFAULT), SENS_MIN, SENS_MAX) / 6;
  return { yaw: LOOK_YAW_DEG * k * Math.PI / 180, pitch: LOOK_PITCH_DEG * k * Math.PI / 180 };
}

/* ADS + aim-assist look scaling. zoom >= 1; assist true when a
   target is inside the assist cone (caller decides). */
export function lookScale(opts) {
  opts = opts || {};
  var s = 1;
  if (opts.ads) s *= ADS_LOOK / Math.max(1, num(opts.zoom, 1));
  if (opts.assist) s *= AIM_ASSIST;
  return s;
}

/* Look-accel state machine. Feed stick deflection magnitude each
   frame; returns the multiplier for this frame. Arms after
   >0.92 for 0.10 s, then ramps 1.0->1.6 over 0.35 s. Releasing
   below the threshold (or ADS) decays back to 1.0 at ramp rate. */
export function createLookAccel() { return { armT: 0, rampT: 0, mult: 1 }; }
export function stepLookAccel(st, deflection, dt, ads) {
  dt = clamp(num(dt, 0), 0, 0.1);
  if (!ads && num(deflection, 0) > ACCEL_DEFLECT) {
    st.armT += dt;
    if (st.armT >= ACCEL_ARM_S) st.rampT = Math.min(ACCEL_RAMP_S, st.rampT + dt);
  } else {
    st.armT = 0;
    st.rampT = Math.max(0, st.rampT - dt);
  }
  st.mult = 1 + (ACCEL_MAX - 1) * (st.rampT / ACCEL_RAMP_S);
  return st.mult;
}

/* Action buffer: presses are remembered for their window so an
   input slightly before the character can act still lands.
   Times are ms (any monotonic clock the caller owns). */
export function createBuffer() { return { at: {} }; }
export function bufferPress(buf, action, tMs) { buf.at[action] = num(tMs, 0); }
export function bufferPeek(buf, action, tMs) {
  var at = buf.at[action];
  if (at == null) return false;
  var win = BUFFER_MS[action] != null ? BUFFER_MS[action] : 150;
  return num(tMs, 0) - at <= win;
}
export function bufferConsume(buf, action, tMs) {
  var ok = bufferPeek(buf, action, tMs);
  if (ok) delete buf.at[action];
  return ok;
}
export function bufferClear(buf) { buf.at = {}; }

/* Hold + double-tap detectors (pure; caller feeds edges/times). */
export function isHold(downAtMs, tMs) { return downAtMs != null && num(tMs, 0) - downAtMs >= HOLD_MS; }
export function createTapTracker() { return { lastTapAt: null, downAt: null }; }
/* Feed press/release edges; returns 'double' on a second tap whose
   press lands within DOUBLE_TAP_MS of the first tap's release. */
export function tapStep(tr, pressed, released, tMs) {
  var t = num(tMs, 0);
  if (pressed) {
    var dbl = tr.lastTapAt != null && t - tr.lastTapAt <= DOUBLE_TAP_MS;
    tr.downAt = t;
    if (dbl) { tr.lastTapAt = null; return 'double'; }
  }
  if (released && tr.downAt != null) {
    if (t - tr.downAt <= HOLD_MS) tr.lastTapAt = t;
    tr.downAt = null;
  }
  return null;
}
/* Chord: all named actions held in the same frame. */
export function chordHeld(held, names) {
  if (!held || !names || !names.length) return false;
  for (var i = 0; i < names.length; i++) if (!held[names[i]]) return false;
  return true;
}

/* Context stack with ownership: only the top context is active. */
export function createContextStack(base) {
  var stack = [CONTEXTS[base] ? base : 'Street'];
  return {
    current: function () { return stack[stack.length - 1]; },
    push: function (name) { if (CONTEXTS[name] && stack[stack.length - 1] !== name) stack.push(name); return stack[stack.length - 1]; },
    pop: function (name) {
      if (stack.length > 1 && (!name || stack[stack.length - 1] === name)) stack.pop();
      return stack[stack.length - 1];
    },
    depth: function () { return stack.length; },
    bindings: function () { return CONTEXTS[stack[stack.length - 1]]; }
  };
}

/* Settings: sensitivity / invert-Y / deadzones / curve / rebinding.
   Persisted under one localStorage key; storage is injected so
   Node tests pass a fake. Rebindings map action -> key label and
   are validated against known Street/FPS/Room/Menu actions. */
export var SETTINGS_KEY = 'jerica-input-settings-v1';
export var DEFAULT_SETTINGS = {
  sensitivity: SENS_DEFAULT, invertY: false, deadzone: 0.15, curve: 1.35, bindings: {}
};
var KNOWN_ACTIONS = {};
Object.keys(CONTEXTS).forEach(function (c) {
  Object.keys(CONTEXTS[c]).forEach(function (a) { KNOWN_ACTIONS[a] = true; });
});
export function normalizeSettings(raw) {
  var out = {
    sensitivity: DEFAULT_SETTINGS.sensitivity, invertY: false,
    deadzone: DEFAULT_SETTINGS.deadzone, curve: DEFAULT_SETTINGS.curve, bindings: {}
  };
  if (!raw || typeof raw !== 'object') return out;
  out.sensitivity = clamp(num(raw.sensitivity, out.sensitivity), SENS_MIN, SENS_MAX);
  out.invertY = raw.invertY === true;
  out.deadzone = clamp(num(raw.deadzone, out.deadzone), 0, 0.4);
  out.curve = clamp(num(raw.curve, out.curve), 0.5, 3);
  if (raw.bindings && typeof raw.bindings === 'object') {
    Object.keys(raw.bindings).forEach(function (a) {
      var v = raw.bindings[a];
      if (KNOWN_ACTIONS[a] && typeof v === 'string' && v.length >= 1 && v.length <= 24) out.bindings[a] = v;
    });
  }
  return out;
}
export function loadSettings(storage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return normalizeSettings(null);
    return normalizeSettings(JSON.parse(storage.getItem(SETTINGS_KEY) || 'null'));
  } catch (e) { return normalizeSettings(null); }
}
export function saveSettings(storage, settings) {
  var s = normalizeSettings(settings);
  try { if (storage && typeof storage.setItem === 'function') storage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* best-effort */ }
  return s;
}

/* Fire a named haptic preset through whatever the device layer
   offers (input.rumble(strong, weak, ms) in jadon-input, which
   routes to vibrationActuator / hapticActuators / navigator.vibrate). */
export function playHaptic(input, name) {
  var h = HAPTICS[name];
  if (!h || !input || typeof input.rumble !== 'function') return false;
  try { input.rumble(h.strong, h.weak, h.ms); return true; } catch (e) { return false; }
}

/* Fold one poll of the existing device state into an InputFrame.
   st is jadon-input's state object (already merged across pad /
   keyboard+mouse / touch). opts: {context, settings, ads, zoom,
   assist, lookAccel (state), dt}. Look deltas arrive in radians
   from the device layer; when opts.rawLook {x,y} (stick vector,
   -1..1) is supplied instead, spec look rates + accel + ADS /
   assist scaling are applied here — that is the path the FPS
   module will use. Movement passes through untouched so existing
   locomotion feel cannot regress. */
export function frameFromState(st, opts) {
  st = st || {}; opts = opts || {};
  var settings = normalizeSettings(opts.settings);
  var lookX = num(st.lookX, 0), lookY = num(st.lookY, 0);
  var rawStick = null;
  if (opts.rawLook) {
    /* rawLook is the unprocessed right stick; the layer owns the
       scaled radial deadzone + response curve for FPS look */
    rawStick = stickVector(opts.rawLook.x, opts.rawLook.y,
      settings.deadzone, settings.curve);
    var rates = lookRates(settings.sensitivity);
    var dt = clamp(num(opts.dt, 1 / 60), 0, 0.1);
    var rawMag = Math.min(1, Math.sqrt(num(opts.rawLook.x, 0) ** 2 + num(opts.rawLook.y, 0) ** 2));
    var accel = opts.lookAccel ? stepLookAccel(opts.lookAccel, rawMag, dt, !!opts.ads) : 1;
    var scale = lookScale(opts) * accel;
    lookX = rawStick.x * rates.yaw * scale * dt;
    lookY = rawStick.y * rates.pitch * scale * dt;
  }
  if (settings.invertY && opts.rawLook) lookY = -lookY;
  return {
    context: CONTEXTS[opts.context] ? opts.context : 'Street',
    device: st.device || 'kbm',
    move: { x: num(st.moveX, 0), y: num(st.moveY, 0) },
    look: { x: lookX, y: lookY },
    pressed: {
      punch: !!(st.punch || st.slap), kick: !!st.kick, jump: !!st.jump,
      melee: !!st.slap, crouch: !!st.crouch, interact: !!st.interact, fire: !!st.fire,
      aim: !!st.aim, gadget: !!st.gadget, grab: !!st.grabTap,
      reload: !!st.reload, swap: !!st.slotNext, menu: !!st.menu,
      horn: !!st.horn, handbrake: !!st.handbrake, grenade: !!st.grenade
    },
    held: {
      jump: !!st.jumpHeld, crouch: !!st.crouchHeld, sprint: !!(st.sprint || st.sprintTap),
      fire: !!st.fireHeld, aim: !!st.aimHeld, interact: !!st.interactHeld,
      gadget: !!st.gadgetHeld, grenade: !!st.grenadeHeld,
      /* GTA R3 look-behind / drive-B cinematic: consumed by the core
         camera in jerica-game.js step() (yaw flip / slow orbit). */
      lookBehind: !!st.lookBehindHeld, cinematic: !!st.cinematicHeld,
      handbrake: !!st.handbrakeHeld, boost: !!st.boost
    },
    lookBehindHeld: !!st.lookBehindHeld,
    cinematicHeld: !!st.cinematicHeld,
    fireValue: num(st.fireValue, 0), aimValue: num(st.aimValue, 0),
    rawLook: rawStick
  };
}
