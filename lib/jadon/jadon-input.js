// Jerica's City - unified input: keyboard+mouse (pointer lock), Xbox gamepad (standard mapping), touch.
// Ported 2026-12-16 from Jadon's City proven-live file (e22051c touch
// fix + GTA V layout, 2026-12-13): window-level pointer tracking,
// newest-finger takeover, 1:1 touch look, GTA pad/keyboard/touch
// bindings, state.lookBehindHeld (R3) / state.cinematicHeld (drive B).
// See docs/CONTROLS-GTA.md. Jerica delta vs Jadon: GTA touch-label
// override in applyTouchLayout (jadon-touch.js still carries the old
// RUN/USE/SWAP/DOWN/DRIFT/DODGE labels; Room keeps wrestling labels).
// No DOM access at module top level. Everything browser-side lives inside createInput().
import { normalizeScheme, resolveScheme, orientationFor, touchLayout, touchButtonsForContext, joystickVector, clampStickOrigin, touchOpacity } from './jadon-touch.js?v=25';

export const KEYMAP = {
  'w': 'forward', 'arrowup': 'forward',
  's': 'backward', 'arrowdown': 'backward',
  'a': 'left', 'arrowleft': 'left',
  'd': 'right', 'arrowright': 'right',
  ' ': 'jump',
  'shift': 'sprint',
  'control': 'crouch', 'c': 'crouch',
  'e': 'interact',
  'r': 'reload',
  '1': 'slot0', '2': 'slot1', '3': 'slot2',
  '4': 'grenade',
  'x': 'gadget', '5': 'gadget',
  'l': 'lights',
  'f': 'interact',   /* GTA: F enter/exit vehicle */
  'x': 'kick', 'j': 'punch', 'k': 'kick',
  'q': 'dog',
  'b': 'emote',
  'm': 'map',
  't': 'tod',
  'g': 'weather',
  'h': 'horn',
  'l': 'lights',
  'n': 'radioNext',
  'v': 'slap',   /* GTA: V melee */
  'tab': 'slotNext',   /* GTA: Tab weapon wheel */
  'p': 'radioToggle',
  ',': 'trackPrev',
  '.': 'trackNext',
  'u': 'hud',
  'escape': 'menu'
};

// e.code fallbacks so non-QWERTY layouts and odd e.key values still work
var CODEMAP = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', Space: ' ', ShiftLeft: 'shift', ShiftRight: 'shift',
  ControlLeft: 'control', ControlRight: 'control', KeyC: 'c', KeyE: 'e', KeyR: 'r',
  Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5', KeyF: 'f', KeyQ: 'q', KeyB: 'b', KeyM: 'm', KeyX: 'x', KeyJ: 'j', KeyK: 'k',
  KeyT: 't', KeyG: 'g', KeyH: 'h', KeyN: 'n', KeyV: 'v', KeyP: 'p', KeyL: 'l', KeyU: 'u', Escape: 'escape',
  Comma: ',', Period: '.',
  ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright'
};

// Xbox standard-mapping button indices
export const PAD = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, L3: 10, R3: 11,
  UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15
};

// Radial deadzone with rescale. Pass `out` to avoid allocation.
export function applyDeadzone(x, y, dz, out) {
  out = out || { x: 0, y: 0 };
  if (dz == null) dz = 0.15;
  var m = Math.sqrt(x * x + y * y);
  if (!(m > dz) || dz >= 1) { out.x = 0; out.y = 0; return out; }
  var s = Math.min(1, (m - dz) / (1 - dz));
  out.x = x / m * s; out.y = y / m * s;
  return out;
}

// Response curve on a vector magnitude (exp > 1 = finer control near centre).
export function applyCurve(v, exp, out) {
  out = out || v;
  var m = Math.sqrt(v.x * v.x + v.y * v.y);
  if (m <= 0) { out.x = 0; out.y = 0; return out; }
  var k = Math.pow(Math.min(1, m), exp || 1) / m;
  out.x = v.x * k; out.y = v.y * k;
  return out;
}

var EDGE_NAMES = ['jump', 'crouch', 'interact', 'reload', 'fire', 'aim', 'slotNext', 'slotPrev',
  'dog', 'emote', 'map', 'menu', 'weather', 'tod', 'horn', 'radioNext', 'radioPrev', 'radioToggle', 'secret',
  'grenade', 'slap', 'handbrake', 'lights', 'trackNext', 'trackPrev', 'kick', 'calldad', 'hud', 'grabTap', 'punch', 'gadget', 'summon'];
// Owner combo. Pad: hold LB + RB, then D-pad Up, Up, Down, then Y. Keyboard: hold Shift and type 3 0 0 0.
// The combo only asks for the owner unlock; the game checks a server-signed owner ticket before anything opens.
export var PAD_COMBO = ['U', 'U', 'D', 'Y'];
export var KEY_COMBO = ['Digit3', 'Digit0', 'Digit0', 'Digit0'];
var COMBO_WINDOW = 3;   // seconds to finish a combo once it starts
// Feeds one step into a combo tracker {seq, t0}; returns true when `want` is complete.
function startsCombo(seq, want) { for (var i = 0; i < seq.length; i++) if (seq[i] !== want[i]) return false; return seq.length <= want.length; }
export function comboStep(tr, step, want, t) {
  if (!tr.seq.length || t - tr.t0 > COMBO_WINDOW) { tr.seq = []; tr.t0 = t; }
  tr.seq.push(step);
  // keep the longest tail of what was pressed that still starts the combo (so Up, Up, Up, Down, Y works)
  while (tr.seq.length && !startsCombo(tr.seq, want)) tr.seq.shift();
  if (!tr.seq.length) return false;
  if (tr.seq.length === want.length) { tr.seq = []; return true; }
  return false;
}
var HELD_NAMES = ['jump', 'crouch', 'interact', 'fire', 'aim', 'sprint', 'grenade', 'boost', 'handbrake', 'gas', 'brake', 'dog', 'kick', 'gadget'];
// The WHEEL (controls2): the right-side cluster is one glass-neon wheel the
// right thumb lives on. `pos` = [right, bottom] px inside the wheel, `size` =
// button diameter (never under the HUD piece's 56px floor). FIRE is the big
// hub button low-right; ADS, JUMP, crouch/slide and grenade ride the arc
// around it; the fight buttons (PUNCH/KICK, cls 'ctx') own two arc slots that
// stay faded out until the city adds body.fight (a character is in range —
// or being held). Drive buttons mirror the same wheel positions.
var TOUCH_BTNS = [
  { id: 'tFire', act: 'fire', label: 'FIRE', pos: [8, 66], size: 96 },
  { id: 'tAim', act: 'aim', label: 'AIM', toggle: true, pos: [116, 128], size: 72 },
  { id: 'tJump', act: 'jump', label: 'JUMP', pos: [26, 184], size: 68 },
  { id: 'tCrouch', act: 'crouch', label: 'CROUCH', pos: [112, 52], size: 64 },
  { id: 'tGrenade', act: 'grenade', label: 'POP!', cls: 'wlk', pos: [192, 150], size: 60 },
  { id: 'tPunch', act: 'punch', label: 'PUNCH', cls: 'wlk ctx', pos: [258, 128], size: 60 },
  { id: 'tKick', act: 'kick', label: 'KICK', cls: 'wlk ctx', pos: [186, 66], size: 60 },
  { id: 'tUse', act: 'interact', label: 'ENTER', pos: [252, 200], size: 56 },
  { id: 'tSlot', act: 'slotNext', label: 'ITEMS', pos: [178, 224], size: 56 },
  { id: 'tReload', act: 'reload', label: 'LOAD', pos: [104, 232], size: 56 },
  { id: 'tSprint', act: 'sprint', label: 'SPRINT', toggle: true, pos: [262, 44], size: 56 },
  { id: 'tDog', act: 'dog', label: 'DOG', pos: [268, 268], size: 56 },
  { id: 'tEmote', act: 'emote', label: 'FUN', pos: [186, 282], size: 56 },
  { id: 'tGadget', act: 'gadget', label: 'ZIP!', cls: 'wlk', pos: [30, 268], size: 56 },
  { id: 'tGas', act: 'gas', label: 'GAS', cls: 'drv', pos: [8, 66], size: 96 },
  { id: 'tBrake', act: 'brake', label: 'BRAKE', cls: 'drv', pos: [112, 58], size: 76 },
  { id: 'tBoost', act: 'boost', label: 'TURBO', cls: 'drv', pos: [26, 184], size: 68 },
  { id: 'tHand', act: 'handbrake', label: 'HANDBRAKE', cls: 'drv', pos: [186, 128], size: 64 },
  { id: 'tHorn', act: 'horn', label: 'HORN', cls: 'drv', pos: [252, 150], size: 56 }
];

// GTA V touch labels by button id (Street/FPS/Drive; Room wrestling
// labels are preserved in applyTouchLayout). Mirrors the pad layout:
// SPRINT=A, JUMP=X, ENTER=Y, MELEE=B (PUNCH/KICK stay as the two
// melee flavours), AIM=LT, FIRE=RT, ITEMS=LB weapon wheel,
// CROUCH=L3, GAS=RT, BRAKE=LT, HANDBRAKE=A.
export var GTA_TOUCH_LABELS = {
  tFire: 'FIRE', tAim: 'AIM', tJump: 'JUMP', tCrouch: 'CROUCH',
  tUse: 'ENTER', tSlot: 'ITEMS', tSprint: 'SPRINT',
  tGas: 'GAS', tBrake: 'BRAKE', tHand: 'HANDBRAKE', tHorn: 'HORN'
};

function blankFlags(names) { var o = {}; for (var i = 0; i < names.length; i++) o[names[i]] = false; return o; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function createInput(dom, opts) {
  opts = opts || {};
  var W = opts.window || (typeof window !== 'undefined' ? window : null);
  var D = opts.document || (W && W.document) || (typeof document !== 'undefined' ? document : null);
  var NAV = opts.navigator || (W && W.navigator) || (typeof navigator !== 'undefined' ? navigator : null);
  var nowFn = opts.now || function () { return (W && W.performance ? W.performance : Date).now(); };

  var cfg = {
    mouseSens: opts.mouseSens || 0.0022,          // rad per px
    touchSensX: opts.touchSensX || 0.0055,
    touchSensY: opts.touchSensY || 0.004,
    stickDeadzone: opts.stickDeadzone == null ? 0.14 : opts.stickDeadzone,
    padYaw: opts.padYaw || 4.19,                  // rad/s at full stick (240 deg/s spec)
    padPitch: opts.padPitch || 3.14,               // 180 deg/s spec
    sensitivity: opts.sensitivity || 1,
    deadzone: opts.deadzone == null ? 0.15 : opts.deadzone,
    curve: opts.curve || 1.35,
    trigger: 0.25,
    holdReload: 0.4,
    tapWindow: 0.34,       // controls2: max gap after a tap for the second push to count (s)
    tapMax: 0.30,          // controls2: a "tap" longer than this is just walking, not a tap
    fwdThresh: 0.72,       // controls2: forward push that counts as a tap/latch push
    tapSprint: opts.tapSprint !== false,
    invertY: !!opts.invertY,
    autoLock: opts.autoLock !== false
  };

  var state = {
    moveX: 0, moveY: 0, lookX: 0, lookY: 0,
    jump: false, jumpHeld: false, crouch: false, crouchHeld: false, sprint: false,
    interact: false, interactHeld: false, reload: false, fire: false, fireHeld: false,
    aim: false, aimHeld: false, slotNext: false, slotPrev: false, slot: -1,
    dog: false, dogHeld: false, emote: false, map: false, menu: false, weather: false, tod: false, horn: false,
    emoteWheel: false, emoteSel: 0, emotePick: -1,
    radioNext: false, radioPrev: false, radioToggle: false, secret: false, back: false,
    grenade: false, grenadeHeld: false, slap: false, kick: false, handbrake: false, handbrakeHeld: false, hud: false,
    lights: false, boost: false, trackNext: false, trackPrev: false, calldad: false,
    punch: false, grabTap: false, dogHeld: false, sprintTap: false, orientation: 'portrait',
    gadget: false, gadgetHeld: false,
    fireValue: 0, aimValue: 0, device: 'kbm', scheme: 'auto', effectiveScheme: 'keyboard', touchContext: 'Street',
    rawLookX: 0, rawLookY: 0, rawLookActive: false
  };

  var mode = 'walk';
  var lastDevice = 'kbm';
  var hasPad = false;
  var pending = blankFlags(EDGE_NAMES);       // edges collected from DOM events since last poll
  var pendingSlot = -1;
  var keyAct = {};                            // key -> action currently down
  var kbCount = {};                           // action -> number of keys holding it
  var mouseHeld = { fire: false, aim: false };
  var touchHeld = blankFlags(HELD_NAMES);
  var touchToggle = { sprint: false, aim: false };
  var lookAccX = 0, lookAccY = 0;
  var joy = { x: 0, y: 0, on: false, sprint: false };
  var padPrev = [];
  var padSprint = false;
  var padBoost = false;   // L3 latch while driving (RB hold is the momentary alternative) — QA2 FIX-6: declaration lost in the c59c1cb HUD merge; assigning it undeclared threw in strict-mode pollPad for every player
  var dRightAt = -1, dRightLong = false, dLeftAt = -1, dLeftLong = false;   // driving D-pad-right tap vs long-press — QA2 FIX-6: same lost declaration
  var xDownAt = -1, xReloaded = false;   /* GTA: B-hold reload tracker (xDownAt reused) */
  var lbDownAt = -1;   /* GTA LB: tap = weapon wheel, hold = paint grenade */
  var padCombo = { seq: [], t0: 0 }, keyCombo = { seq: [], t0: 0 };
  // controls2 gesture trackers: double-tap-forward sprint (one per input source)
  // and the double-tap-strike -> grab detector. phase: 0 idle, 1 first push down,
  // 2 released after a tap (window open), 3 latched (sprint only).
  var tapKb = { ph: 0, downAt: 0, upAt: 0 }, tapJoy = { ph: 0, downAt: 0, upAt: 0 }, tapPad = { ph: 0, downAt: 0, upAt: 0 };
  var tapStrike = { ph: 0, downAt: 0, upAt: 0, prevDown: false };
  var lastT = -1;
  var dzTmp = { x: 0, y: 0 };
  var listeners = [];
  var isTouch = false;
  var touchEls = null;
  var touchPrefs = { scheme: normalizeScheme(opts.controlScheme), layout: opts.touchLayout !== false,
    scale: opts.touchScale || 1, opacity: opts.touchOpacity == null ? 0.9 : opts.touchOpacity,
    leftFire: !!opts.leftFire };
  var touchContext = 'Street';
  var touchLayoutCache = null;
  var touchLayoutKey = '';
  var lastTouchAt = 0;
  var activeTouchPointers = {};
  var lastTouchEndAt = -1e9;   // compat-mouse guard (synthesized mouse after touch)
  var touchReset = null;       // setupTouch registers pointer-id cleanup for clearHeld
  var seenPtrEvents = (typeof WeakSet !== 'undefined') ? new WeakSet() : null;
  function freshPtrEvent(e) { if (!seenPtrEvents || !e || typeof e !== 'object') return true; if (seenPtrEvents.has(e)) return false; seenPtrEvents.add(e); return true; }

  // ---------- emote wheel ----------
  // Tap the emote input = quick emote (the classic spin). Hold it (>= EMOTE_HOLD s)
  // = the wheel opens with 8 slots (0-3 taunts, 4-7 dances). Pad: right stick aims,
  // release picks. Keyboard: mouse wheel scrolls, release of B picks, digits 1-8 pick
  // instantly, Esc cancels. Touch: hold the FUN button, then tap a slot (or tap FUN
  // again to cancel). state.emotePick is the chosen slot edge, -1 = none.
  var EMOTE_HOLD = 0.22, EMOTE_SLOTS = 8;
  var EMOTE_LABELS = (opts.emoteLabels && opts.emoteLabels.length === EMOTE_SLOTS) ? opts.emoteLabels
    : ['Taunt 1', 'Taunt 2', 'Taunt 3', 'Taunt 4', 'Dance 1', 'Dance 2', 'Dance 3', 'Dance 4'];
  var wheelOpen = false, wheelSel = 0, pendingEmotePick = -1;
  var wheelEl = null, wheelBtns = [], wheelMid = null;
  var padEmoteHeld = false, padEmoteAt = -1;
  var kbEmoteAt = -1, kbEmotePrev = false, kbEmoteTap = false;
  var touchEmoteHeld = false, touchEmoteAt = -1, touchEmoteTap = false;

  function ensureWheel() {
    if (wheelEl || !D || !D.createElement || !D.body) return;
    wheelEl = D.createElement('div'); wheelEl.id = 'emoteWheel';
    wheelEl.style.cssText = 'position:fixed;inset:0;z-index:30;display:none;pointer-events:none';
    for (var i = 0; i < EMOTE_SLOTS; i++) {
      (function (i) {
        var a = i / EMOTE_SLOTS * Math.PI * 2 - Math.PI / 2;
        var b = D.createElement('button'); b.type = 'button'; b.textContent = EMOTE_LABELS[i];
        b.style.cssText = 'position:absolute;left:50%;top:50%;width:76px;height:76px;margin:-38px;border-radius:50%;' +
          'transform:translate(' + Math.round(Math.cos(a) * 118) + 'px,' + Math.round(Math.sin(a) * 118) + 'px);' +
          'font:800 10px/1.15 system-ui,sans-serif;color:#fff;background:rgba(7,10,17,.72);' +
          'border:2px solid rgba(255,255,255,.5);pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none';
        on(b, 'pointerdown', function (e) { if (e.preventDefault) e.preventDefault(); pendingEmotePick = i; kbEmoteAt = -1; kbEmoteTap = false; touchEmoteAt = -1; touchEmoteTap = false; closeWheel(); });
        wheelEl.appendChild(b); wheelBtns.push(b);
      })(i);
    }
    wheelMid = D.createElement('div');
    wheelMid.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:8px 14px;border-radius:999px;' +
      'font:800 13px system-ui,sans-serif;color:#FFD23F;background:rgba(7,10,17,.8);border:2px solid rgba(255,210,63,.7);white-space:nowrap';
    wheelEl.appendChild(wheelMid);
    D.body.appendChild(wheelEl);
  }
  function refreshWheel() {
    for (var i = 0; i < wheelBtns.length; i++) {
      var on2 = i === wheelSel;
      wheelBtns[i].style.background = on2 ? 'rgba(255,210,63,.9)' : 'rgba(7,10,17,.72)';
      wheelBtns[i].style.color = on2 ? '#14100a' : '#fff';
    }
    if (wheelMid) wheelMid.textContent = EMOTE_LABELS[wheelSel];
  }
  function openWheel() { if (wheelOpen) return; wheelOpen = true; ensureWheel(); if (wheelEl) { wheelEl.style.display = 'block'; refreshWheel(); } }
  function closeWheel() { wheelOpen = false; if (wheelEl) wheelEl.style.display = 'none'; }
  function setWheelSel(i) { wheelSel = ((i % EMOTE_SLOTS) + EMOTE_SLOTS) % EMOTE_SLOTS; if (wheelOpen) refreshWheel(); }

  function on(t, type, fn, o) { if (!t || !t.addEventListener) return; t.addEventListener(type, fn, o); listeners.push([t, type, fn, o]); }

  function locked() { return !!(D && dom && D.pointerLockElement === dom); }
  function gameFocused() { return locked() || !!(D && dom && D.activeElement === dom); }
  function isFormTarget(t) {
    if (!t) return false;
    var tag = (t.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t.isContentEditable;
  }
  function normKey(e) {
    var k = (e.key || '').toLowerCase();
    if (k === 'spacebar') k = ' ';
    if (!KEYMAP[k] && e.code && CODEMAP[e.code]) k = CODEMAP[e.code];
    return k;
  }

  function fireEdge(act) {
    if (act.indexOf('slot') === 0 && act.length === 5) { pendingSlot = +act.charAt(4); return; }
    if (pending.hasOwnProperty(act)) pending[act] = true;
  }

  // ---------- keyboard ----------
  function onKeyDown(e) {
    if (isFormTarget(e.target)) return;
    if (wheelOpen) {
      if (e.code === 'Escape') { closeWheel(); kbEmoteAt = -1; kbEmoteTap = false; if (e.preventDefault) e.preventDefault(); return; }
      if (/^Digit[1-8]$/.test(e.code || '')) { pendingEmotePick = (+e.code.charAt(5)) - 1; closeWheel(); kbEmoteAt = -1; kbEmoteTap = false; lastDevice = 'kbm'; if (e.preventDefault) e.preventDefault(); return; }
      if ((e.key || '').toLowerCase() === 'b') return;   // the hold key itself: ignore repeats while the wheel is up
    }
    if (e.shiftKey && !e.repeat && (e.code === 'Digit3' || e.code === 'Digit0')) {
      lastDevice = 'kbm';
      if (comboStep(keyCombo, e.code, KEY_COMBO, nowFn() / 1000)) pending.secret = true;
      return;                                  // Shift+3 / Shift+0 belong to the combo, not to item slots
    }
    var k = normKey(e), act = KEYMAP[k];
    if (!act) return;
    if ((k === ' ' || k === 'tab' || k.indexOf('arrow') === 0) && gameFocused() && e.preventDefault) e.preventDefault();
    lastDevice = 'kbm';
    if (keyAct[k]) return;                     // already held (auto-repeat)
    keyAct[k] = act;
    kbCount[act] = (kbCount[act] || 0) + 1;
    if (!e.repeat) fireEdge(act);
    if (!e.repeat && act === 'jump' && mode === 'drive') pending.handbrake = true;   // Space is the driving handbrake
  }
  function onKeyUp(e) {
    var k = normKey(e), act = keyAct[k];
    if (!act) return;
    keyAct[k] = null;
    kbCount[act] = Math.max(0, (kbCount[act] || 0) - 1);
  }
  function clearHeld() {
    keyAct = {}; kbCount = {};
    padEmoteHeld = false; kbEmotePrev = false; kbEmoteTap = false; touchEmoteHeld = false; touchEmoteTap = false;
    if (wheelOpen) closeWheel();
    mouseHeld.fire = mouseHeld.aim = mouseHeld.grenade = false;
    for (var i = 0; i < HELD_NAMES.length; i++) touchHeld[HELD_NAMES[i]] = false;
    joy.x = joy.y = 0; joy.on = false; joy.sprint = false; activeTouchPointers = {};
    tapKb.ph = tapJoy.ph = tapPad.ph = tapStrike.ph = 0; tapStrike.prevDown = false;
    lookSmX = lookSmY = 0;
    if (touchReset) touchReset();
  }
  function kb(act) { return (kbCount[act] || 0) > 0; }

  // ---------- mouse ----------
  var canLock = !!(dom && dom.requestPointerLock);
  var mdrag = null;
  function compatMouse() { return isTouch && (nowFn() - lastTouchEndAt) < 700; }
  function onMouseDown(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (compatMouse()) return;   // synthesized mouse event trailing a touch: not a real mouse
    lastDevice = 'kbm';
    if (dom && dom.focus) { try { dom.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    if (!locked() && canLock && cfg.autoLock) { lockPointer(); return; }   // first click only grabs the mouse
    if (e.button === 0) { mouseHeld.fire = true; pending.fire = true; if (!canLock) mdrag = { x: e.clientX, y: e.clientY }; }
    else if (e.button === 1) { pending.grenade = true; }   // middle mouse: paint grenade (missions piece)
    else if (e.button === 2) { mouseHeld.aim = true; pending.aim = true; }
    else if (e.button === 1) { pending.grenade = true; if (e.preventDefault) e.preventDefault(); }   // middle click = paint grenade
  }
  function onMouseUp(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (compatMouse()) return;
    if (e.button === 0) { mouseHeld.fire = false; mdrag = null; }
    else if (e.button === 2) mouseHeld.aim = false;
  }
  function onMouseMove(e) {
    if (compatMouse() && !locked()) return;
    if (locked()) {
      lookAccX += (e.movementX || 0) * cfg.mouseSens * cfg.sensitivity;
      lookAccY += (e.movementY || 0) * cfg.mouseSens * cfg.sensitivity;
      lastDevice = 'kbm';
    } else if (mdrag) {
      lookAccX += (e.clientX - mdrag.x) * cfg.mouseSens * 1.6 * cfg.sensitivity;
      lookAccY += (e.clientY - mdrag.y) * cfg.mouseSens * 1.6 * cfg.sensitivity;
      mdrag.x = e.clientX; mdrag.y = e.clientY;
    }
  }
  function onWheel(e) {
    if (!locked() && !(e.target === dom)) return;
    if (e.preventDefault) e.preventDefault();
    if (wheelOpen) { setWheelSel(wheelSel + (e.deltaY > 0 ? 1 : -1)); return; }
    if (e.deltaY > 0) pending.slotNext = true; else if (e.deltaY < 0) pending.slotPrev = true;
  }
  function onContext(e) { if (e.preventDefault) e.preventDefault(); }
  function onLockChange() { if (!locked()) { mouseHeld.fire = mouseHeld.aim = false; } }

  function lockPointer() {
    if (!dom || !dom.requestPointerLock || locked()) return;
    try {
      var p = dom.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(function () { try { var q = dom.requestPointerLock(); if (q && q.catch) q.catch(function () {}); } catch (err) { /* ignore */ } });
    } catch (err) { try { dom.requestPointerLock(); } catch (err2) { /* ignore */ } }
  }
  function unlockPointer() { if (D && D.exitPointerLock && locked()) { try { D.exitPointerLock(); } catch (err) { /* ignore */ } } }

  // ---------- touch look (the right thumb IS the head) ----------
  // Every touch-look delta (right-side drag zone + the FIRE button's drag pad)
  // goes through feedLook: an exponential smoother kills sub-pixel jitter, and
  // a magnitude curve gives gentle acceleration — small drags stay precise,
  // big flicks turn fast. The look-speed option (city's SENS slider) multiplies
  // the same lookAcc the pad/mouse feed, so one setting drives every method.
  var lookSmX = 0, lookSmY = 0;
  function feedLook(dx, dy) {
    // 1:1 finger-to-head: every pixel the thumb travels turns the camera.
    // (The old EMA smoother + centre-weighted accel ate ~60% of a slow
    // drag and discarded the tail on release — turning felt dead.)
    // Only a mild speed gain on top, so flicks still whip around.
    var m = Math.sqrt(dx * dx + dy * dy);
    if (m < 0.01) return;
    var k = 1 + Math.min(0.5, m / 48);          // +0% precise, up to +50% on fast flicks
    lookAccX += dx * k * cfg.touchSensX * cfg.sensitivity;
    lookAccY += dy * k * cfg.touchSensY * cfg.sensitivity;
  }
  function resetLookSm() { lookSmX = lookSmY = 0; }

  // ---------- touch ----------
  function noteTouchActivity(e, active) {
    lastTouchAt = nowFn();
    if (e && e.pointerId != null) {
      if (active) activeTouchPointers[e.pointerId] = true;
      else delete activeTouchPointers[e.pointerId];
    }
    refreshTouchOpacity();
  }
  function safeInsets(root) {
    var out = { left: 0, right: 0, bottom: 0 };
    try {
      if (W && typeof W.getComputedStyle === 'function' && root) {
        var cs = W.getComputedStyle(root);
        out.left = parseFloat(cs.getPropertyValue('--safe-left')) || 0;
        out.right = parseFloat(cs.getPropertyValue('--safe-right')) || 0;
        out.bottom = parseFloat(cs.getPropertyValue('--safe-bottom')) || 0;
      }
    } catch (err) { /* safe-area is progressive enhancement */ }
    return out;
  }
  function currentTouchLayout() {
    var w = (W && W.innerWidth) || (dom && dom.clientWidth) || 390;
    var h = (W && W.innerHeight) || (dom && dom.clientHeight) || 844;
    var ins = touchEls ? safeInsets(touchEls.root) : { left: 0, right: 0, bottom: 0 };
    var key = [w, h, ins.left, ins.right, ins.bottom, touchPrefs.scale].join('|');
    if (!touchLayoutCache || key !== touchLayoutKey) {
      touchLayoutCache = touchLayout({ width: w, height: h, insets: ins, scale: touchPrefs.scale });
      touchLayoutKey = key;
    }
    return touchLayoutCache;
  }
  function effectiveScheme() {
    return resolveScheme(touchPrefs.scheme, lastDevice, isTouch);
  }
  function refreshTouchOpacity() {
    if (!touchEls || !touchEls.root) return;
    var active = Object.keys(activeTouchPointers).length > 0 || joy.on;
    var base = Math.max(0.4, Math.min(1, touchPrefs.opacity || 0.9));
    var target = touchOpacity(nowFn(), lastTouchAt, active, base) / base;
    var next = String(Math.round(target * 1000) / 1000);
    if (touchEls.root.style.opacity !== next) touchEls.root.style.opacity = next;
  }
  function refreshTouchVisibility() {
    var eff = effectiveScheme();
    state.scheme = touchPrefs.scheme;
    state.effectiveScheme = eff;
    state.touchContext = touchContext;
    if (!touchEls || !touchEls.root) return eff;
    var show = touchPrefs.layout && eff === 'touch';
    var display = show ? 'block' : 'none';
    if (touchEls.root.style.display !== display) touchEls.root.style.display = display;
    if (touchEls.root.dataset) {
      if (touchEls.root.dataset.scheme !== touchPrefs.scheme) touchEls.root.dataset.scheme = touchPrefs.scheme;
      if (touchEls.root.dataset.effectiveScheme !== eff) touchEls.root.dataset.effectiveScheme = eff;
      if (touchEls.root.dataset.context !== touchContext) touchEls.root.dataset.context = touchContext;
    }
    refreshTouchOpacity();
    return eff;
  }
  function applyTouchLayout(force) {
    if (!touchEls) return null;
    var layout = currentTouchLayout();
    var key = touchLayoutKey + '|' + touchContext + '|' + (touchPrefs.leftFire ? 'L' : '');
    if (!force && touchEls._layoutKey === key) { refreshTouchVisibility(); return layout; }
    touchEls._layoutKey = key;
    var root = touchEls.root, stick = touchEls.stick, knob = touchEls.knob, zone = touchEls.zone;
    if (root.dataset) root.dataset.orientation = layout.orientation;
    state.orientation = layout.orientation;
    if (zone) {
      zone.style.left = layout.moveZone.x + 'px';
      zone.style.top = layout.moveZone.y + 'px';
      zone.style.width = layout.moveZone.width + 'px';
      zone.style.height = layout.moveZone.height + 'px';
    }
    if (stick && !joy.on) {
      stick.style.left = layout.stick.x + 'px';
      stick.style.top = layout.stick.y + 'px';
      stick.style.width = layout.stick.width + 'px';
      stick.style.height = layout.stick.height + 'px';
      stick.style.bottom = 'auto'; stick.style.right = 'auto';
    } else if (stick) {
      stick.style.width = layout.stick.width + 'px';
      stick.style.height = layout.stick.height + 'px';
    }
    if (knob) {
      knob.style.width = layout.knobSize + 'px';
      knob.style.height = layout.knobSize + 'px';
      knob.style.margin = (-layout.knobSize / 2) + 'px';
    }
    var visible = {};
    touchButtonsForContext(touchContext).forEach(function (b) { visible[b.id] = b; });
    Object.keys(touchEls.btns).forEach(function (id) {
      var el = touchEls.btns[id], r = layout.buttons[id];
      if (!el || !r) return;
      var show = !!visible[id] || (id === 'tFireL' && touchPrefs.leftFire &&
        (touchContext === 'Street' || touchContext === 'FPS'));
      el.style.display = show ? 'block' : 'none';
      el.style.left = r.x + 'px'; el.style.top = r.y + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
      el.style.width = r.width + 'px'; el.style.height = r.height + 'px';
      el.style.fontSize = Math.max(8, Math.min(13, Math.round(r.width * 0.24))) + 'px';
      if (visible[id]) {
        /* GTA touch labels (2026-12-16): jadon-touch.js context tables
           still say RUN/USE/SWAP/DOWN/DRIFT/DODGE; relabel at paint
           time so the visible cluster matches the GTA pad layout.
           Room (wrestling) keeps GRAB/STRIKE/SLAM/THROW. */
        var gtaLabel = (touchContext === 'Room')
          ? (id === 'tSprint' ? 'SPRINT' : null)
          : (touchContext === 'Drive' && id === 'tUse' ? 'EXIT' : GTA_TOUCH_LABELS[id]);
        var label = gtaLabel || visible[id].label;
        el.textContent = label;
        el.setAttribute('data-act', visible[id].action);
        el.setAttribute('aria-label', label);
      }
    });
    refreshTouchVisibility();
    return layout;
  }
  function setTouchPrefs(patch) {
    var before = [touchPrefs.scheme, touchPrefs.layout, touchPrefs.scale,
      touchPrefs.opacity, touchPrefs.leftFire].join('|');
    if (patch && typeof patch === 'object') {
      if (patch.scheme != null) touchPrefs.scheme = normalizeScheme(patch.scheme);
      if (typeof patch.layout === 'boolean') touchPrefs.layout = patch.layout;
      if (typeof patch.scale === 'number' && isFinite(patch.scale)) touchPrefs.scale = patch.scale;
      if (typeof patch.opacity === 'number' && isFinite(patch.opacity)) touchPrefs.opacity = patch.opacity;
      if (typeof patch.leftFire === 'boolean') touchPrefs.leftFire = patch.leftFire;
    }
    var after = [touchPrefs.scheme, touchPrefs.layout, touchPrefs.scale,
      touchPrefs.opacity, touchPrefs.leftFire].join('|');
    if (before !== after) {
      touchLayoutKey = '';
      applyTouchLayout(true);
    } else refreshTouchVisibility();
    return { scheme: touchPrefs.scheme, effectiveScheme: effectiveScheme(), layout: touchPrefs.layout };
  }
  function setTouchContext(context) {
    var next = ['Street', 'Room', 'FPS', 'Drive', 'Menu'].indexOf(context) >= 0 ? context : 'Street';
    if (next !== touchContext) {
      touchContext = next;
      applyTouchLayout(true);
    } else refreshTouchVisibility();
    return touchContext;
  }

  function setupTouch() {
    if (!W || !D || !D.getElementById) return;
    var coarse = false;
    try { coarse = !!(W.matchMedia && W.matchMedia('(pointer: coarse)').matches); } catch (err) { coarse = false; }
    isTouch = ('ontouchstart' in W) || coarse || !!opts.forceTouch;
    // Build the layer even on desktop: manual Touch scheme and a first
    // touchscreen tap mid-session must be able to reveal it without reload.
    // Auto/Gamepad/Keyboard keep it display:none.
    var root = opts.touchRoot || D.getElementById('touch');
    if (!root) {
      root = D.createElement('div'); root.id = 'touch';
      (D.body || dom.parentNode).appendChild(root);
    }
    root.classList.add('touch-layer');
    var zone = D.getElementById('touchMoveZone');
    if (!zone) {
      zone = D.createElement('div'); zone.id = 'touchMoveZone';
      root.appendChild(zone);
    } else if (zone.parentNode !== root) root.appendChild(zone);
    zone.style.cssText = 'position:absolute;z-index:16;pointer-events:auto;touch-action:none;background:transparent';
    zone.setAttribute('aria-label', 'Move joystick area');
    var stick = D.getElementById('stick'), knob = D.getElementById('knob');
    if (!stick) {
      stick = D.createElement('div'); stick.id = 'stick';
      root.appendChild(stick);
    } else if (stick.parentNode !== root) root.appendChild(stick);
    stick.style.cssText = 'position:absolute;z-index:17;border-radius:50%;background:radial-gradient(circle at 38% 32%,rgba(140,240,255,.20),rgba(10,16,34,.42) 70%);border:2px solid rgba(120,240,255,.48);box-shadow:0 0 10px rgba(80,200,255,.22),inset 0 0 14px rgba(120,240,255,.10);touch-action:none;pointer-events:none';
    if (!knob) {
      knob = D.createElement('div'); knob.id = 'knob';
      stick.appendChild(knob);
    } else if (knob.parentNode !== stick) stick.appendChild(knob);
    knob.style.cssText = 'position:absolute;left:50%;top:50%;border-radius:50%;background:rgba(255,255,255,.88);pointer-events:none';
    var wrap = D.getElementById('tBtns');
    if (!wrap) {
      wrap = D.createElement('div'); wrap.id = 'tBtns'; wrap.className = 'tbtns';
      root.appendChild(wrap);
    } else if (wrap.parentNode !== root) root.appendChild(wrap);
    wrap.style.cssText = 'position:absolute;z-index:17;inset:0;pointer-events:none;touch-action:none';
    var btns = {};
    for (var i = 0; i < TOUCH_BTNS.length; i++) {
      var b = TOUCH_BTNS[i], el = D.getElementById(b.id);
      if (!el) {
        el = D.createElement('button'); el.id = b.id; el.type = 'button'; el.textContent = b.label;
        wrap.appendChild(el);
      } else if (el.parentNode !== wrap) wrap.appendChild(el);
      el.style.cssText = 'position:absolute;pointer-events:auto;border-radius:50%;padding:0;' +
        'font:800 10px/1.05 system-ui,sans-serif;color:#eafcff;' +
        'background:radial-gradient(circle at 34% 30%,rgba(140,240,255,.30),rgba(10,16,34,.54) 68%);' +
        'border:2px solid rgba(120,240,255,.58);box-shadow:0 0 8px rgba(80,200,255,.28),inset 0 0 10px rgba(120,240,255,.14);' +
        'backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);' +
        'touch-action:none;user-select:none;-webkit-user-select:none';
      el.classList.add('tbtn');
      if (b.cls) b.cls.split(' ').forEach(function (c) { if (c) el.classList.add(c); });
      el.setAttribute('data-act', b.act);
      bindTouchBtn(el, b);
      btns[b.id] = el;
    }
    var fireL = D.getElementById('tFireL');
    if (!fireL) {
      fireL = D.createElement('button'); fireL.id = 'tFireL'; fireL.type = 'button'; fireL.textContent = 'FIRE';
      wrap.appendChild(fireL);
    } else if (fireL.parentNode !== wrap) wrap.appendChild(fireL);
    fireL.style.cssText = 'position:absolute;pointer-events:auto;border-radius:50%;padding:0;' +
      'font:800 11px system-ui,sans-serif;color:#fff;background:rgba(120,20,20,.50);border:2px solid rgba(255,120,120,.65);' +
      'touch-action:none;user-select:none;-webkit-user-select:none';
    fireL.classList.add('tbtn');
    fireL.setAttribute('data-act', 'fire');
    bindTouchBtn(fireL, { id: 'tFireL', act: 'fire', label: 'FIRE' });
    btns.tFireL = fireL;
    if (dom && dom.style) dom.style.touchAction = 'none';   // browser must never steal the look gesture
    touchEls = { root: root, stick: stick, knob: knob, wrap: wrap, zone: zone, btns: btns, _layoutKey: '' };
    lastTouchAt = nowFn();
    applyTouchLayout(true);

    var sid = null, cx = 0, cy = 0;
    function placeStick() {
      var layout = currentTouchLayout();
      stick.style.left = (cx - layout.stick.width / 2) + 'px';
      stick.style.top = (cy - layout.stick.height / 2) + 'px';
      stick.style.bottom = 'auto'; stick.style.right = 'auto';
    }
    function smove(e) {
      var layout = currentTouchLayout();
      var travel = layout.stick.width * 0.36;
      var dx = e.clientX - cx, dy = e.clientY - cy;
      var len = Math.sqrt(dx * dx + dy * dy);
      // Floating origin: if the thumb travels well past the rim, the base
      // chases it (clamped to the movement zone) instead of running out.
      if (len > travel * 1.65) {
        var origin = clampStickOrigin(e.clientX - dx / len * travel * 1.25,
          e.clientY - dy / len * travel * 1.25, layout);
        cx = origin.x; cy = origin.y; placeStick();
        dx = e.clientX - cx; dy = e.clientY - cy;
      }
      var v = joystickVector(dx, dy, travel, cfg.stickDeadzone);
      joy.x = v.x; joy.y = v.y; joy.sprint = v.sprint;
      knob.style.transform = 'translate(' + v.knobX + 'px,' + v.knobY + 'px)';
      stick.classList.toggle('sprint', !!v.sprint);
    }
    function startJoy(e) {
      if (sid !== null && sid === e.pointerId) return false;
      // A fresh thumb in the zone always takes over: if the old pointer's
      // up/cancel was lost, the stick must not stay dead until reload. 
      if (e.preventDefault) e.preventDefault();
      var layout = currentTouchLayout();
      var origin = clampStickOrigin(e.clientX, e.clientY, layout);
      sid = e.pointerId; cx = origin.x; cy = origin.y;
      joy.on = true; lastDevice = 'touch';
      noteTouchActivity(e, true);
      placeStick();
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      smove(e);
      refreshTouchVisibility();
      return true;
    }
    touchEls.startJoy = startJoy;
    on(zone, 'pointerdown', function (e) {
      if (e.pointerType && e.pointerType !== 'touch' && e.pointerType !== 'pen' &&
          !(e.pointerType === 'mouse' && touchPrefs.scheme === 'touch')) return;
      startJoy(e);
    });
    function joyMove(e) {
      if (e.pointerId !== sid || !freshPtrEvent(e)) return;
      noteTouchActivity(e, true); smove(e);
    }
    on(zone, 'pointermove', joyMove);
    on(W, 'pointermove', joyMove);   // thumb slid off the zone: keep tracking
    function sup(e) {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') lastTouchEndAt = nowFn();
      if (e.pointerId !== sid) return;
      sid = null; joy.x = joy.y = 0; joy.on = false; joy.sprint = false;
      knob.style.transform = ''; stick.classList.remove('sprint');
      noteTouchActivity(e, false);
      applyTouchLayout(true); // base floats home
    }
    on(zone, 'pointerup', sup); on(zone, 'pointercancel', sup);
    on(W, 'pointerup', sup); on(W, 'pointercancel', sup);   // up landing on a button still releases
    on(zone, 'lostpointercapture', sup);

    // Drag-look on open screen. Buttons and the movement zone are separate
    // pointer targets, so every other touch can look — including while the
    // joystick and FIRE are held by other fingers (multi-touch by pointerId).
    var lid = null, lx = 0, ly = 0;
    touchReset = function () { sid = null; lid = null; joy.x = joy.y = 0; joy.on = false; joy.sprint = false; };
    on(dom, 'pointerdown', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (e.preventDefault) e.preventDefault();   // kill compat mouse + scroll/zoom gesture theft
      var wasTouch = effectiveScheme() === 'touch';
      lastDevice = 'touch';
      noteTouchActivity(e, true);
      refreshTouchVisibility();
      var layout = currentTouchLayout(), z = layout.moveZone;
      if (!wasTouch && touchPrefs.scheme === 'auto' && touchPrefs.layout &&
          e.clientX >= z.x && e.clientX <= z.x + z.width && e.clientY >= z.y) {
        startJoy(e); return;
      }
      // Newest look finger wins. If the previous pointer's up/cancel was
      // lost (slid over buttons, OS gesture, capture failure), lid would
      // otherwise stay set forever and turning would die until reload.
      lid = e.pointerId; lx = e.clientX; ly = e.clientY; resetLookSm();
      try { dom.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    function lookMove(e) {
      if (e.pointerId !== lid || !freshPtrEvent(e)) return;
      if (e.preventDefault) e.preventDefault();
      noteTouchActivity(e, true);
      feedLook(e.clientX - lx, e.clientY - ly);
      lx = e.clientX; ly = e.clientY;
    }
    on(dom, 'pointermove', lookMove);
    on(W, 'pointermove', lookMove);   // finger over buttons/HUD keeps turning
    function lup(e) {
      if (e.pointerId === lid) { lid = null; resetLookSm(); }
      if (e.pointerType === 'touch' || e.pointerType === 'pen') lastTouchEndAt = nowFn();
      noteTouchActivity(e, false);
    }
    on(dom, 'pointerup', lup); on(dom, 'pointercancel', lup);
    on(W, 'pointerup', lup); on(W, 'pointercancel', lup);
    on(dom, 'lostpointercapture', lup);
  }

  function bindTouchBtn(el, b) {
    var pid = null, px = 0, py = 0;
    on(el, 'pointerdown', function (e) {
      if (e.preventDefault) e.preventDefault();
      lastDevice = 'touch'; noteTouchActivity(e, true); refreshTouchVisibility();
      if (b.act === 'emote') {
        // FUN button: tap = quick emote, hold = wheel; tapping it with the wheel up cancels
        if (wheelOpen) { closeWheel(); touchEmoteHeld = false; touchEmoteTap = false; el.classList.remove('on'); return; }
        pid = e.pointerId; touchEmoteHeld = true; touchEmoteAt = nowFn() / 1000; touchEmoteTap = true;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        el.classList.add('on');
        return;
      }
      if (b.toggle) {
        noteTouchActivity(e, false);
        touchToggle[b.act] = !touchToggle[b.act];
        el.classList.toggle('on', touchToggle[b.act]);
        if (touchToggle[b.act] && b.act === 'aim') pending.aim = true;
        return;
      }
      pid = e.pointerId; px = e.clientX; py = e.clientY;
      if (b.act === 'fire') resetLookSm();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      el.classList.add('on');
      fireEdge(b.act);
      if (touchHeld.hasOwnProperty(b.act)) touchHeld[b.act] = true;
    });
    function btnMove(e) {
      // fire button doubles as a look pad so you can aim while shooting
      if (b.act !== 'fire' || e.pointerId !== pid || !freshPtrEvent(e)) return;
      noteTouchActivity(e, true);
      feedLook(e.clientX - px, e.clientY - py);
      px = e.clientX; py = e.clientY;
    }
    on(el, 'pointermove', btnMove);
    on(W, 'pointermove', btnMove);
    function up(e) {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') lastTouchEndAt = nowFn();
      if (b.toggle || e.pointerId !== pid) return;
      pid = null; el.classList.remove('on'); noteTouchActivity(e, false);
      if (b.act === 'emote') {
        touchEmoteHeld = false;
        if (!wheelOpen && touchEmoteTap) pending.emote = true;   // quick tap; if the wheel opened it stays up for a sector tap
        touchEmoteTap = false;
        return;
      }
      if (touchHeld.hasOwnProperty(b.act)) touchHeld[b.act] = false;
    }
    on(el, 'pointerup', up); on(el, 'pointercancel', up);
    on(W, 'pointerup', up); on(W, 'pointercancel', up);   // release off-button still clears held state
    on(el, 'lostpointercapture', up);
    on(el, 'contextmenu', onContext);
  }

  // ---------- gamepad ----------
  function getPad() {
    if (!NAV || !NAV.getGamepads) return null;
    var list;
    try { list = NAV.getGamepads(); } catch (err) { return null; }
    if (!list) return null;
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || p.connected === false) continue;
      if (p.mapping === 'standard') return p;
      if (!best) best = p;
    }
    return best;
  }
  function btn(p, i) { var b = p.buttons[i]; if (!b) return 0; return typeof b === 'object' ? (b.value || (b.pressed ? 1 : 0)) : b; }
  function down(p, i) { var b = p.buttons[i]; if (!b) return false; if (typeof b === 'object') return !!b.pressed || (b.value || 0) > (i === 6 || i === 7 ? cfg.trigger : 0.5); return b > 0.5; }

  var padNow = [];
  var padOut = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, fireV: 0, aimV: 0, active: false, rawLookX: 0, rawLookY: 0, rawActive: false };

  function pollPad(dt, t) {
    padOut.moveX = padOut.moveY = padOut.lookX = padOut.lookY = padOut.fireV = padOut.aimV = 0;
    padOut.rawLookX = padOut.rawLookY = 0; padOut.rawActive = false;
    padOut.active = false;
    var p = getPad();
    hasPad = !!p;
    if (!p) { padPrev.length = 0; padSprint = false; padBoost = false; xDownAt = -1; lbDownAt = -1; dRightAt = -1; dLeftAt = -1; padEmoteHeld = false; return; }
    var n = Math.min(p.buttons.length, 17), any = false;
    for (var i = 0; i < n; i++) { padNow[i] = down(p, i); if (padNow[i]) any = true; }
    function edge(i) { return !!padNow[i] && !padPrev[i]; }

    var ax = p.axes || [];
    /* unprocessed right stick for the FPS input layer (spec rates) */
    padOut.rawLookX = clamp(ax[2] || 0, -1, 1);
    padOut.rawLookY = clamp(ax[3] || 0, -1, 1);
    padOut.rawActive = true;
    applyDeadzone(ax[0] || 0, ax[1] || 0, cfg.deadzone, dzTmp); applyCurve(dzTmp, 1.25);
    var mx = dzTmp.x, my = -dzTmp.y;
    applyDeadzone(ax[2] || 0, ax[3] || 0, cfg.deadzone, dzTmp); applyCurve(dzTmp, cfg.curve);
    var lsens = cfg.sensitivity * (mode === 'aim' || padNow[PAD.LT] ? 0.55 : 1);
    padOut.lookX = dzTmp.x * cfg.padYaw * lsens * dt;
    padOut.lookY = dzTmp.y * cfg.padPitch * lsens * dt;
    padOut.fireV = btn(p, PAD.RT); padOut.aimV = btn(p, PAD.LT);
    if (mode === 'drive') { my = clamp(my + padOut.fireV - padOut.aimV, -1, 1); }
    padOut.moveX = mx; padOut.moveY = my;
    if (any || mx || my || dzTmp.x || dzTmp.y) padOut.active = true;
    // Scheme claim needs deliberate input (button, or stick well past
    // drift): a resting pad's drift must not hide the touch layer mid-play.
    var rawMag = Math.max(Math.hypot(ax[0] || 0, ax[1] || 0), Math.hypot(ax[2] || 0, ax[3] || 0));
    if (any || rawMag > 0.45) lastDevice = 'pad';

    // owner combo: both bumpers held, then Up, Up, Down, Y (those buttons do nothing else while the bumpers are held)
    var bumpers = !!(padNow[PAD.LB] && padNow[PAD.RB]);
    if (bumpers) {
      if (edge(PAD.UP) && comboStep(padCombo, 'U', PAD_COMBO, t)) pending.secret = true;
      if (edge(PAD.DOWN) && comboStep(padCombo, 'D', PAD_COMBO, t)) pending.secret = true;
      if (edge(PAD.Y) && comboStep(padCombo, 'Y', PAD_COMBO, t)) pending.secret = true;
      if (edge(PAD.LEFT) || edge(PAD.RIGHT) || edge(PAD.A) || edge(PAD.B) || edge(PAD.X)) padCombo.seq = [];
    } else if (padCombo.seq.length) padCombo.seq = [];

    // Options piece: L3+R3 clicked in the same frame = show/hide the HUD.
    // The chord swallows both clicks, so it never also slaps, honks, or
    // toggles sprint/boost on the way through.
    var hudChord = edge(PAD.L3) && edge(PAD.R3);
    if (hudChord) pending.hud = true;
    // DADSUMMON PIECE: LB+RB clicked in the same frame = one summon pulse
    // (the pad equivalent of a three-finger tap). It does NOT swallow the
    // bumpers' own actions — discovering the secret mid-grenade-throw is
    // part of the fun — the dadsummon module counts three pulses.
    if (edge(PAD.LB) && edge(PAD.RB)) pending.summon = true;
    /* GTA V LAYOUT (Boss order 2026-12-13): A sprint/handbrake,
       X jump, Y enter/exit, B melee, LB weapon wheel, RB context/
       gadget, L3 crouch (horn driving), R3 look behind. */
    if (edge(PAD.A) && mode === 'drive') pending.handbrake = true;
    if (edge(PAD.X) && mode !== 'drive') pending.jump = true;
    if (edge(PAD.Y) && !bumpers) pending.interact = true;
    if (edge(PAD.B) && mode !== 'drive') pending.slap = true;
    if (edge(PAD.RB) && mode !== 'drive') pending.gadget = true;
    if (edge(PAD.LB) && !bumpers && mode === 'drive') pending.handbrake = true;
    if (edge(PAD.LB) && !bumpers && mode !== 'drive') lbDownAt = t;
    if (lbDownAt >= 0 && padNow[PAD.LB] && t - lbDownAt >= 0.35) { pending.grenade = true; lbDownAt = -2; }
    if (!padNow[PAD.LB] && padPrev[PAD.LB] && lbDownAt >= 0) { pending.slotNext = true; lbDownAt = -1; }
    if (!padNow[PAD.LB]) lbDownAt = lbDownAt === -2 ? -1 : lbDownAt;
    if (edge(PAD.LT)) pending.aim = true;
    if (edge(PAD.RT)) pending.fire = true;
    if (edge(PAD.VIEW)) pending.map = true;
    if (edge(PAD.MENU)) pending.menu = true;
    if (mode === 'drive') {
      // In a car the D-pad runs radio + weather + headlights; Rocket stays an on-foot thing.
      // GTA V: D-pad Left/Right tap = previous/next radio station;
      // long-press (0.45 s) = previous/next track (mirrored both sides).
      // Up/down keep the CONTROLS-COD driving table: up = weather, down = headlights.
      if (edge(PAD.LEFT) && !bumpers) { dLeftAt = t; dLeftLong = false; }
      if (padNow[PAD.LEFT] && dLeftAt >= 0 && !dLeftLong && t - dLeftAt >= 0.45) { dLeftLong = true; pending.trackPrev = true; }
      if (!padNow[PAD.LEFT] && padPrev[PAD.LEFT] && dLeftAt >= 0) { if (!dLeftLong) pending.radioPrev = true; dLeftAt = -1; }
      if (edge(PAD.RIGHT) && !bumpers) { dRightAt = t; dRightLong = false; }
      if (padNow[PAD.RIGHT] && dRightAt >= 0 && !dRightLong && t - dRightAt >= 0.45) { dRightLong = true; pending.trackNext = true; }
      if (!padNow[PAD.RIGHT] && padPrev[PAD.RIGHT] && dRightAt >= 0) { if (!dRightLong) pending.radioNext = true; dRightAt = -1; }
      if (edge(PAD.UP) && !bumpers) pending.weather = true;
      if (edge(PAD.DOWN) && !bumpers) pending.lights = true;
      if (edge(PAD.L3) && !hudChord) pending.horn = true;   /* GTA driving L3 = horn */
    } else {
      // On foot, D-pad Up is the emote: quick tap = quick emote, hold = wheel
      // (right stick aims, release picks). The wheel lives on foot only — in a
      // car Up stays weather (driving table above).
      if (!bumpers) {
        if (edge(PAD.UP)) { padEmoteHeld = true; padEmoteAt = t; }
        if (padEmoteHeld && padNow[PAD.UP] && !wheelOpen && t - padEmoteAt >= EMOTE_HOLD) openWheel();
        if (padEmoteHeld && !padNow[PAD.UP] && padPrev[PAD.UP]) {
          padEmoteHeld = false;
          if (wheelOpen) { pendingEmotePick = wheelSel; closeWheel(); }
          else pending.emote = true;
        }
        if (wheelOpen) {
          var wx = ax[2] || 0, wy = ax[3] || 0;
          if (wx * wx + wy * wy > 0.3) setWheelSel(Math.round(((Math.atan2(wx, -wy) / (Math.PI * 2)) + 1) % 1 * EMOTE_SLOTS) % EMOTE_SLOTS);
        }
      } else { padEmoteHeld = false; if (wheelOpen) closeWheel(); }
      if (edge(PAD.DOWN) && !bumpers) pending.dog = true;
      if (edge(PAD.LEFT)) pending.weather = true;
      if (edge(PAD.RIGHT)) pending.tod = true;
      if (edge(PAD.L3) && !hudChord) pending.crouch = true;   /* GTA L3 = crouch */
    }
    padSprint = mode !== 'drive' && !!padNow[PAD.A];   /* GTA A held = sprint */

    // GTA: B tap = melee (above), B hold while aiming = reload
    if (edge(PAD.B)) { xDownAt = t; xReloaded = false; }
    if (padNow[PAD.B] && xDownAt >= 0 && !xReloaded && padNow[PAD.LT] && t - xDownAt >= cfg.holdReload) { xReloaded = true; pending.reload = true; }
    if (!padNow[PAD.B] && padPrev[PAD.B]) xDownAt = -1;

    for (i = 0; i < n; i++) padPrev[i] = padNow[i];
  }

  // ---------- poll ----------
  function poll(dtArg) {
    var t = nowFn() / 1000;
    var dt = dtArg != null ? dtArg : (lastT < 0 ? 1 / 60 : t - lastT);
    lastT = t;
    dt = clamp(dt, 0, 0.1);

    pollPad(dt, t);
    refreshTouchVisibility();

    // movement
    var kx = (kb('right') ? 1 : 0) - (kb('left') ? 1 : 0);
    var ky = (kb('forward') ? 1 : 0) - (kb('backward') ? 1 : 0);
    var x = kx + (joy.on ? joy.x : 0) + padOut.moveX;
    var y = ky + (joy.on ? joy.y : 0) + padOut.moveY;
    if (mode === 'drive') { if (touchHeld.gas) y += 1; if (touchHeld.brake) y -= 1; }   // touch pedals fold into the throttle
    var l = Math.sqrt(x * x + y * y);
    if (l > 1) { x /= l; y /= l; }
    state.moveX = x; state.moveY = y;
    state.back = y < -0.4;

    // look (radians this frame)
    var lx = lookAccX + padOut.lookX, ly = lookAccY + padOut.lookY;
    lookAccX = lookAccY = 0;
    state.lookX = lx; state.lookY = cfg.invertY ? -ly : ly;
    state.rawLookX = padOut.rawLookX; state.rawLookY = padOut.rawLookY;
    state.rawLookActive = padOut.rawActive;

    // controls2: double-tap-forward sprint. One tracker per source so devices
    // never cross-talk. A tap = push past fwdThresh, released within tapMax.
    // A second push starting within tapWindow of that release LATCHES sprint
    // until the push ends. Sideways input (strafe) voids the tap, and a long
    // first hold is just walking — neither can false-trigger a sprint.
    function tapStep(tr, down, lateral) {
      if (mode !== 'walk') { tr.ph = 0; return false; }
      // strafing at any point poisons the gesture: it cancels an open window
      // outright and marks an in-progress push (or latch) as void
      if (lateral) { if (tr.ph === 2) tr.ph = 0; if (tr.ph === 1 || tr.ph === 3) tr.void = true; if (tr.ph === 3) tr.ph = 1; }
      if (tr.ph === 0) { if (down) { tr.ph = 1; tr.downAt = t; tr.void = !!lateral; } }
      else if (tr.ph === 1) {
        if (!down) { tr.ph = (t - tr.downAt <= cfg.tapMax && !tr.void && !lateral) ? 2 : 0; tr.upAt = t; }
        else if (t - tr.downAt > cfg.tapMax) tr.ph = 4;   // long hold: walking, not a tap (4 = spent until release)
      }
      else if (tr.ph === 4) { if (!down) tr.ph = 0; }
      else if (tr.ph === 2) {
        if (down) { tr.ph = 3; tr.downAt = t; }
        else if (t - tr.upAt > cfg.tapWindow) tr.ph = 0;
      }
      else if (tr.ph === 3) { if (!down) tr.ph = 0; }
      return tr.ph === 3;
    }
    var tapLatched = false;
    if (cfg.tapSprint) {
      var lKb = tapStep(tapKb, kb('forward'), kb('left') || kb('right'));
      var lJoy = tapStep(tapJoy, joy.on && joy.y > cfg.fwdThresh, Math.abs(joy.x) > 0.5);
      var lPad = tapStep(tapPad, padOut.moveY > cfg.fwdThresh, Math.abs(padOut.moveX) > 0.5);
      tapLatched = lKb || lJoy || lPad;
    } else { tapKb.ph = tapJoy.ph = tapPad.ph = 0; }
    state.sprintTap = tapLatched;

    // controls2: double-tap the strike input (FIRE held-state / R3 / kick) =
    // grabTap edge. The city routes it: close + not holding = grab; the second
    // press is swallowed so it never also fires a shot.
    var strikeDown = mouseHeld.fire || touchHeld.fire || kb('kick') || touchHeld.kick || !!(hasPad && padPrev[PAD.B]);   /* GTA B melee */
    if (mode !== 'walk') { tapStrike.ph = 0; tapStrike.prevDown = strikeDown; }
    else if (strikeDown && !tapStrike.prevDown) {
      if (tapStrike.ph === 2 && t - tapStrike.upAt <= cfg.tapWindow) { pending.grabTap = true; tapStrike.ph = 0; }
      else { tapStrike.ph = 1; tapStrike.downAt = t; }
    } else if (!strikeDown && tapStrike.prevDown) {
      if (tapStrike.ph === 1) { tapStrike.ph = (t - tapStrike.downAt <= cfg.tapMax) ? 2 : 0; tapStrike.upAt = t; }
    } else if (tapStrike.ph === 2 && t - tapStrike.upAt > cfg.tapWindow) tapStrike.ph = 0;
    tapStrike.prevDown = strikeDown;

    // held (padPrev now holds this frame's buttons)
    state.jumpHeld = kb('jump') || touchHeld.jump || !!(hasPad && padPrev[PAD.X]);   /* GTA X jump */
    state.crouchHeld = kb('crouch') || touchHeld.crouch || !!(hasPad && padPrev[PAD.L3]);   /* GTA L3 crouch */
    state.interactHeld = kb('interact') || touchHeld.interact || !!(hasPad && padPrev[PAD.Y]);   /* GTA Y enter/exit */
    state.fireValue = Math.max(mouseHeld.fire || touchHeld.fire || kb('fire') ? 1 : 0, padOut.fireV);
    state.aimValue = Math.max(mouseHeld.aim || touchToggle.aim ? 1 : 0, padOut.aimV);
    state.fireHeld = mouseHeld.fire || touchHeld.fire || !!(hasPad && padPrev[PAD.RT]);
    state.aimHeld = mouseHeld.aim || touchToggle.aim || !!(hasPad && padPrev[PAD.LT]);
    state.sprint = kb('sprint') || touchToggle.sprint || touchHeld.sprint || joy.sprint || padSprint || tapLatched;
    // CoD extras (controls2): grenade is hold-to-preview / release on foot; boost + handbrake live in drive mode
    state.grenadeHeld = kb('grenade') || mouseHeld.grenade || touchHeld.grenade || !!(hasPad && mode !== 'drive' && lbDownAt === -2);
    state.gadgetHeld = kb('gadget') || touchHeld.gadget || !!(hasPad && padPrev[PAD.RB]);   /* GTA RB context/gadget */
    state.handbrakeHeld = touchHeld.handbrake || !!(hasPad && mode === 'drive' && (padPrev[PAD.A] || padPrev[PAD.LB])) || (mode === 'drive' && kb('jump'));   /* GTA A handbrake */
    state.boost = mode === 'drive' && (kb('sprint') || touchHeld.boost || !!(hasPad && padPrev[PAD.RB]));
    // controls2: dog as a HELD signal too (long hold = Rocket dismiss/return toggle)
    state.dogHeld = kb('dog') || touchHeld.dog || !!(hasPad && mode !== 'drive' && padPrev[PAD.DOWN]);

    // emote hold on keyboard (B) and touch (FUN): the keydown/touch edge is held
    // back for EMOTE_HOLD s; a quick release still fires the classic quick emote,
    // a hold opens the wheel instead (release then confirms the highlighted slot)
    var kbE = kb('emote');
    if (kbE && !kbEmotePrev) { kbEmoteAt = t; kbEmoteTap = pending.emote; pending.emote = false; }
    if (kbE && kbEmoteAt >= 0 && !wheelOpen && t - kbEmoteAt >= EMOTE_HOLD) { openWheel(); kbEmoteTap = false; }
    if (!kbE && kbEmotePrev) {
      if (wheelOpen && lastDevice !== 'touch') { pendingEmotePick = wheelSel; closeWheel(); }
      else if (kbEmoteTap) pending.emote = true;
      kbEmoteAt = -1; kbEmoteTap = false;
    }
    kbEmotePrev = kbE;
    if (touchEmoteHeld && !wheelOpen && t - touchEmoteAt >= EMOTE_HOLD) { openWheel(); touchEmoteTap = false; }

    // emote hold on keyboard (B) and touch (FUN): the keydown/touch edge is held
    // back for EMOTE_HOLD s; a quick release still fires the classic quick emote,
    // a hold opens the wheel instead (release then confirms the highlighted slot)
    var kbE = kb('emote');
    if (kbE && !kbEmotePrev) { kbEmoteAt = t; kbEmoteTap = pending.emote; pending.emote = false; }
    if (kbE && kbEmoteAt >= 0 && !wheelOpen && t - kbEmoteAt >= EMOTE_HOLD) { openWheel(); kbEmoteTap = false; }
    if (!kbE && kbEmotePrev) {
      if (wheelOpen && lastDevice !== 'touch') { pendingEmotePick = wheelSel; closeWheel(); }
      else if (kbEmoteTap) pending.emote = true;
      kbEmoteAt = -1; kbEmoteTap = false;
    }
    kbEmotePrev = kbE;
    if (touchEmoteHeld && !wheelOpen && t - touchEmoteAt >= EMOTE_HOLD) { openWheel(); touchEmoteTap = false; }

    // edges
    for (var i = 0; i < EDGE_NAMES.length; i++) { var k = EDGE_NAMES[i]; state[k] = pending[k]; pending[k] = false; }
    state.slot = pendingSlot; pendingSlot = -1;
    state.emoteWheel = wheelOpen; state.emoteSel = wheelSel;
    state.emotePick = pendingEmotePick; pendingEmotePick = -1;
    state.lookBehindHeld = !!(hasPad && padPrev[PAD.R3]);   /* GTA R3 look behind */
    state.cinematicHeld = !!(hasPad && mode === 'drive' && padPrev[PAD.B]);   /* GTA B cinematic */
    state.device = lastDevice;
    return state;
  }

  // ---------- rumble ----------
  function rumble(strong, weak, ms) {
    strong = clamp(strong || 0, 0, 1); weak = clamp(weak == null ? strong : weak, 0, 1); ms = ms || 120;
    if (lastDevice === 'touch') {
      if (NAV && NAV.vibrate) { try { NAV.vibrate(Math.min(ms, 80)); } catch (err) { /* ignore */ } }
      return;
    }
    var p = getPad();
    if (!p) return;
    try {
      if (p.vibrationActuator && p.vibrationActuator.playEffect) {
        var r = p.vibrationActuator.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak });
        if (r && r.catch) r.catch(function () {});
      } else if (p.hapticActuators && p.hapticActuators[0] && p.hapticActuators[0].pulse) {
        var q = p.hapticActuators[0].pulse(Math.max(strong, weak), ms);
        if (q && q.catch) q.catch(function () {});
      }
    } catch (err) { /* ignore */ }
  }

  function setMode(m) { if (m === 'walk' || m === 'drive' || m === 'fly' || m === 'aim') mode = m; }

  function dispose() {
    unlockPointer();
    for (var i = 0; i < listeners.length; i++) { var L = listeners[i]; try { L[0].removeEventListener(L[1], L[2], L[3]); } catch (err) { /* ignore */ } }
    listeners.length = 0;
    clearHeld();
    if (touchEls && touchEls.root) touchEls.root.style.display = 'none';
    if (wheelEl && wheelEl.parentNode) wheelEl.parentNode.removeChild(wheelEl);
    wheelEl = null; wheelBtns = [];
  }

  // ---------- wire up ----------
  if (dom && dom.getAttribute && dom.setAttribute && dom.getAttribute('tabindex') == null) dom.setAttribute('tabindex', '0');
  on(W, 'keydown', onKeyDown);
  on(W, 'keyup', onKeyUp);
  on(W, 'blur', clearHeld);
  on(D, 'visibilitychange', function () { if (D.hidden) clearHeld(); });
  on(D, 'pointerlockchange', onLockChange);
  on(dom, 'mousedown', onMouseDown);
  on(W, 'mouseup', onMouseUp);
  on(W, 'mousemove', onMouseMove);
  on(dom, 'wheel', onWheel, { passive: false });
  on(dom, 'contextmenu', onContext);
  on(W, 'gamepadconnected', function () { hasPad = true; lastDevice = 'pad'; });
  on(W, 'gamepaddisconnected', function () { hasPad = !!getPad(); if (!hasPad && lastDevice === 'pad') lastDevice = 'kbm'; });
  // controls2: orientation tracking. The game never forces a rotation (a real
  // lock needs a fullscreen user gesture); instead the city gets an onOrient
  // callback and reflows the HUD (body.land). Desktop: fires once, no-op.
  function curOrient() { return (W && (W.innerWidth || 0) >= (W.innerHeight || 0)) ? 'landscape' : 'portrait'; }
  state.orientation = curOrient();
  function onOrientEvt() {
    var o = curOrient();
    var changed = o !== state.orientation;
    state.orientation = o;
    touchLayoutKey = '';
    applyTouchLayout(true); // portrait <-> landscape relayouts live, no reload
    if (changed && opts.onOrient) { try { opts.onOrient(o); } catch (err) { /* ignore */ } }
  }
  on(W, 'resize', onOrientEvt);
  on(W, 'orientationchange', onOrientEvt);
  setupTouch();
  if (isTouch) lastDevice = 'touch';
  applyTouchLayout(true);

  return {
    poll: poll,
    lockPointer: lockPointer,
    unlockPointer: unlockPointer,
    rumble: rumble,
    setMode: setMode,
    // controls2 settings surface (the city wires these to the options menu)
    setLeftFire: function (on2) { setTouchPrefs({ leftFire: !!on2 }); },
    setTouchPrefs: setTouchPrefs,
    setControlScheme: function (scheme) { return setTouchPrefs({ scheme: scheme }); },
    setTouchContext: setTouchContext,
    touchLayout: function () { return currentTouchLayout(); },
    setTapSprint: function (on2) { cfg.tapSprint = !!on2; if (!on2) tapKb.ph = tapJoy.ph = tapPad.ph = 0; },
    dispose: dispose,
    state: state,
    config: cfg,
    get mode() { return mode; },
    get hasPad() { return hasPad; },
    get lastDevice() { return lastDevice; },
    get isTouch() { return isTouch; },
    get controlScheme() { return touchPrefs.scheme; },
    get effectiveScheme() { return effectiveScheme(); },
    get locked() { return locked(); },
    touchEls: function () { return touchEls; }
  };
}
