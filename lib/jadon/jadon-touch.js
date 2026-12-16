// Shared touch-control math for the connected cities.
// Pure and DOM-free: scheme resolution, orientation-aware compact layout,
// context labels/actions, joystick vector, and idle fade. The device layer
// (jadon-input.js) owns DOM/pointer events and feeds the same action state
// used by gamepad and keyboard/mouse; this file only decides presentation.

export var CONTROL_SCHEMES = ['auto', 'touch', 'gamepad', 'keyboard'];
export var TOUCH_BUTTON_IDS = [
  'tFire', 'tAim', 'tJump', 'tCrouch', 'tGrenade', 'tPunch', 'tKick',
  'tUse', 'tSlot', 'tReload', 'tSprint', 'tDog', 'tEmote', 'tGadget',
  'tGas', 'tBrake', 'tBoost', 'tHand', 'tHorn', 'tFireL'
];

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

export function normalizeScheme(raw) {
  return CONTROL_SCHEMES.indexOf(raw) >= 0 ? raw : 'auto';
}

export function nextScheme(raw) {
  var i = CONTROL_SCHEMES.indexOf(normalizeScheme(raw));
  return CONTROL_SCHEMES[(i + 1) % CONTROL_SCHEMES.length];
}

/* Manual schemes always win. Auto follows the last real input device;
   before any input, a touch-capable device starts with touch controls. */
export function resolveScheme(setting, detected, touchCapable) {
  var scheme = normalizeScheme(setting);
  if (scheme !== 'auto') return scheme;
  if (detected === 'touch') return 'touch';
  if (detected === 'pad' || detected === 'gamepad') return 'gamepad';
  if (detected === 'kbm' || detected === 'keyboard' || detected === 'mouse') return 'keyboard';
  return touchCapable ? 'touch' : 'keyboard';
}

export function orientationFor(width, height) {
  return num(width, 0) >= num(height, 0) ? 'landscape' : 'portrait';
}

/* One physical button cluster, relabelled by the owning game context.
   Actions are the existing unified-input actions, so street, wrestling,
   FPS, and driving all feed the same InputFrame/state as the Xbox pad. */
export var TOUCH_CONTEXTS = {
  Street: [
    ['tFire', 'fire', 'FIRE'], ['tAim', 'aim', 'AIM'], ['tJump', 'jump', 'JUMP'],
    ['tPunch', 'punch', 'PUNCH'], ['tKick', 'kick', 'KICK'],
    ['tCrouch', 'crouch', 'CROUCH'], ['tUse', 'interact', 'ENTER'],
    ['tSlot', 'slotNext', 'ITEMS'], ['tReload', 'reload', 'RELOAD'],
    ['tSprint', 'sprint', 'SPRINT'], ['tGadget', 'gadget', 'ZIP!'],
    ['tGrenade', 'grenade', 'POP!'], ['tDog', 'dog', 'DOG'],
    ['tEmote', 'emote', 'FUN']
  ],
  Room: [
    ['tUse', 'interact', 'GRAB'], ['tPunch', 'punch', 'STRIKE'],
    ['tCrouch', 'crouch', 'SLAM'], ['tKick', 'kick', 'THROW'],
    ['tJump', 'jump', 'JUMP'], ['tSprint', 'sprint', 'SPRINT'],
    ['tEmote', 'emote', 'FUN']
  ],
  FPS: [
    ['tFire', 'fire', 'FIRE'], ['tAim', 'aim', 'AIM'], ['tJump', 'jump', 'JUMP'],
    ['tCrouch', 'crouch', 'CROUCH'], ['tSlot', 'slotNext', 'ITEMS'],
    ['tReload', 'reload', 'RELOAD'], ['tPunch', 'punch', 'HOLSTER'],
    ['tGadget', 'gadget', 'ZIP!'], ['tSprint', 'sprint', 'SPRINT'],
    ['tUse', 'interact', 'ENTER']
  ],
  Drive: [
    ['tGas', 'gas', 'GAS'], ['tBrake', 'brake', 'BRAKE'],
    ['tBoost', 'boost', 'TURBO'], ['tHand', 'handbrake', 'HANDBRAKE'],
    ['tHorn', 'horn', 'HORN'], ['tUse', 'interact', 'EXIT']
  ],
  Menu: []
};

export function touchButtonsForContext(context) {
  var rows = TOUCH_CONTEXTS[context] || TOUCH_CONTEXTS.Street;
  return rows.map(function (r) { return { id: r[0], action: r[1], label: r[2] }; });
}

function rect(cx, cy, size) {
  return {
    x: cx - size / 2, y: cy - size / 2, width: size, height: size,
    cx: cx, cy: cy, right: cx + size / 2, bottom: cy + size / 2
  };
}

/* Compact Roblox-style layout.
   Portrait: a tiny bottom strip (three short rows at the right thumb,
   joystick at the left thumb). Landscape: bottom corners/edges only.
   Coordinates are CSS pixels from the viewport's top-left. Safe-area
   insets move the whole cluster inward; user button scale is honoured
   but capped on narrow phones so "Big" cannot become a wall of UI. */
export function touchLayout(opts) {
  opts = opts || {};
  var w = Math.max(280, num(opts.width, 390));
  var h = Math.max(280, num(opts.height, 844));
  var ins = opts.insets || {};
  var safeL = clamp(num(ins.left, 0), 0, 80);
  var safeR = clamp(num(ins.right, 0), 0, 80);
  var safeB = clamp(num(ins.bottom, 0), 0, 80);
  var orientation = orientationFor(w, h);
  var requestedScale = clamp(num(opts.scale, 1), 0.85, 1.2);
  var fit = orientation === 'portrait'
    ? clamp((w - safeL - safeR) / 390, 0.82, 1)
    : clamp((w - safeL - safeR) / 760, 0.82, 1);
  var scale = requestedScale * fit;
  var buttons = {};
  var stickSize = Math.round(clamp((orientation === 'portrait' ? 82 : 88) * scale, 64, 104));
  var stickCx = safeL + stickSize / 2 + 12;
  var stickCy = h - safeB - stickSize / 2 - 14;
  var zone;

  function put(id, cx, cy, size) { buttons[id] = rect(cx, cy, Math.round(size * scale)); }
  function fromRight(dx) { return w - safeR - dx * scale; }
  function fromBottom(dy) { return h - safeB - dy * scale; }

  if (orientation === 'portrait') {
    zone = { x: 0, y: h * 0.58, width: w * 0.46, height: h * 0.42 };
    // Bottom row: the actions thumbs hit constantly.
    put('tFire', fromRight(40), fromBottom(40), 58);
    put('tJump', fromRight(96), fromBottom(38), 50);
    put('tAim', fromRight(148), fromBottom(38), 46);
    put('tSprint', fromRight(198), fromBottom(38), 44);
    // Middle row: street / wrestling verbs.
    put('tPunch', fromRight(40), fromBottom(98), 48);
    put('tKick', fromRight(94), fromBottom(96), 48);
    put('tCrouch', fromRight(146), fromBottom(96), 46);
    put('tUse', fromRight(198), fromBottom(96), 46);
    // Top of the bottom strip: less frequent, still one thumb reach.
    put('tSlot', fromRight(40), fromBottom(150), 44);
    put('tReload', fromRight(92), fromBottom(150), 44);
    put('tGadget', fromRight(144), fromBottom(150), 44);
    put('tGrenade', fromRight(196), fromBottom(150), 44);
    // Tiny secondary pair over the joystick side of the bottom strip.
    put('tDog', safeL + 38 * scale, fromBottom(142), 40);
    put('tEmote', safeL + 88 * scale, fromBottom(142), 40);
    // Driving reuses the same thumb slots.
    put('tGas', fromRight(40), fromBottom(42), 60);
    put('tBrake', fromRight(104), fromBottom(40), 54);
    put('tBoost', fromRight(40), fromBottom(104), 50);
    put('tHand', fromRight(100), fromBottom(102), 48);
    put('tHorn', fromRight(150), fromBottom(100), 44); /* clear of Drive EXIT (tUse) */
    put('tFireL', safeL + 42 * scale, fromBottom(196), 50);
  } else {
    zone = { x: 0, y: h * 0.36, width: w * 0.36, height: h * 0.64 };
    // Right thumb: 3x3 edge cluster, never reaching toward the centre.
    put('tFire', fromRight(44), fromBottom(44), 62);
    put('tJump', fromRight(110), fromBottom(42), 54);
    put('tAim', fromRight(172), fromBottom(42), 50);
    put('tPunch', fromRight(44), fromBottom(112), 52);
    put('tKick', fromRight(108), fromBottom(110), 52);
    put('tCrouch', fromRight(170), fromBottom(110), 50);
    put('tUse', fromRight(44), fromBottom(174), 48);
    put('tSlot', fromRight(106), fromBottom(174), 48);
    put('tReload', fromRight(168), fromBottom(174), 48);
    // Left edge, beside/above the joystick.
    put('tSprint', safeL + 142 * scale, fromBottom(40), 46);
    put('tGadget', safeL + 142 * scale, fromBottom(98), 46);
    put('tGrenade', safeL + 142 * scale, fromBottom(156), 46);
    put('tDog', safeL + 142 * scale, fromBottom(214), 42);
    put('tEmote', safeL + 84 * scale, fromBottom(214), 42);
    put('tGas', fromRight(44), fromBottom(46), 64);
    put('tBrake', fromRight(116), fromBottom(44), 56);
    put('tBoost', fromRight(44), fromBottom(116), 54);
    put('tHand', fromRight(112), fromBottom(114), 52);
    put('tHorn', fromRight(176), fromBottom(112), 48);
    put('tFireL', safeL + 54 * scale, fromBottom(176), 54);
  }

  return {
    orientation: orientation,
    width: w,
    height: h,
    scale: scale,
    stick: rect(stickCx, stickCy, stickSize),
    knobSize: Math.round(stickSize * 0.46),
    moveZone: zone,
    buttons: buttons,
    center: { x: w * 0.35, y: h * 0.35, width: w * 0.30, height: h * 0.30,
      right: w * 0.65, bottom: h * 0.65 }
  };
}

export function rectsOverlap(a, b) {
  return !!a && !!b && a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
}

export function layoutCenterClear(layout, context) {
  if (!layout || !layout.center) return false;
  if (rectsOverlap(layout.stick, layout.center)) return false;
  var visible = touchButtonsForContext(context || 'Street');
  for (var i = 0; i < visible.length; i++) {
    if (rectsOverlap(layout.buttons[visible[i].id], layout.center)) return false;
  }
  return true;
}

/* Floating joystick vector. dx/dy are pixels from wherever the thumb
   landed; radius is knob travel. Deadzone rescale keeps a resting thumb
   still, full push reports sprint (Roblox-style push-to-run). */
export function joystickVector(dx, dy, radius, deadzone) {
  var r = Math.max(12, num(radius, 34));
  var dz = clamp(num(deadzone, 0.12), 0, 0.6);
  dx = num(dx, 0); dy = num(dy, 0);
  var len = Math.sqrt(dx * dx + dy * dy);
  var rawMag = Math.min(1, len / r);
  var knobX = len > r ? dx * r / len : dx;
  var knobY = len > r ? dy * r / len : dy;
  if (rawMag <= dz || len === 0) {
    return { x: 0, y: 0, mag: 0, rawMag: rawMag, knobX: knobX, knobY: knobY, sprint: false };
  }
  /* V26 feel curve: pow 0.82 makes mid-push livelier without losing
     fine control near centre; sprint at 0.88 (was 0.92) is a more
     forgiving push-to-run for small thumbs. */
  var mag = Math.min(1, Math.pow((rawMag - dz) / (1 - dz), 0.82));
  return {
    x: dx / len * mag,
    y: -dy / len * mag,
    mag: mag,
    rawMag: rawMag,
    knobX: knobX,
    knobY: knobY,
    sprint: rawMag >= 0.88
  };
}

export function clampStickOrigin(x, y, layout) {
  var z = layout.moveZone, r = layout.stick.width / 2;
  return {
    x: clamp(num(x, layout.stick.cx), z.x + r * 0.55, z.x + z.width - r * 0.55),
    y: clamp(num(y, layout.stick.cy), z.y + r * 0.55, layout.height - r * 0.55)
  };
}

/* Buttons stay readable while touched, then fade back so the city —
   not the UI — owns the screen. */
export function touchOpacity(nowMs, lastTouchMs, active, baseOpacity) {
  var base = clamp(num(baseOpacity, 0.9), 0.4, 1);
  if (active) return base;
  var idle = num(nowMs, 0) - num(lastTouchMs, 0);
  if (idle < 3500) return base;
  return Math.max(0.42, base * 0.58);
}
