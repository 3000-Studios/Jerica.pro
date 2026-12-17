/* FPS WEAPONS — armed first-person + equip switching
   (controls/fps-weapons, stacked on controls/room-wrestling).
   Weapon equipped = first-person CoD feel: camera blends from the
   third-person orbit to Jerica's eyes, viewmodel with sway/bob/
   recoil, ADS reticle/scope + spec look scaling, ammo HUD, paint
   ballistics with splat impact FX + hit markers, fire haptics and
   aim-assist slowdown. Holstered = street/wrestling contexts own
   input again. Paint only — splats, dizzy grumbles, nobody hurt.

   Equip intent: aim / fire / weapon swap / reload raises the
   weapon (FPS context pushed). Holster intent: punch / kick /
   gadget (web-swing keeps working — Y is never stolen). Driving,
   flying, cutscenes and the wrestling room force-holster.

   Existing systems stay authoritative: weapons.js owns mags/pool/
   swap/reload timers and the ADS overlays; dad.js owns projectile
   spawning + splat decals. This module wraps ctx.weapons.tryShot
   (equip gate + recoil/haptics/impact scheduling on a real shot)
   and its update runs after weapons/street/room, so the FPS camera
   wins the frame while equipped. Pure logic first (equip machine,
   camera blend, recoil, ballistics, aim assist, viewmodel pose —
   Node-tested), then guarded init(ctx). InputFrame only: pad look
   goes through input-layer rawLook (spec 240/180 deg/s, accel,
   ADS x0.55/zoom, assist x0.65); mouse/touch deltas are scaled by
   the same ADS/assist factors. */

import {
  frameFromState, createContextStack, loadSettings, playHaptic,
  createLookAccel, lookScale, AIM_ASSIST
} from './input-layer.js?v=25';
import { WEAPONS, weaponById, buildWeaponModel } from './weapons.js?v=31';

export var EQUIP_TIME_S = 0.28;    /* camera/viewmodel raise */
export var HOLSTER_TIME_S = 0.24;
export var ADS_TIME_S = 0.16;      /* hip <-> ADS blend */
export var EYE_HEIGHT = 1.42;
export var EYE_CROUCH = 1.16;
export var HIP_FOV = 68;
export var BASE_FOV = 64;
export var PITCH_LIMIT = 1.35;     /* rad up/down in FPS */
export var ASSIST_CONE_HIP = 0.085;
export var ASSIST_CONE_ADS = 0.13;
export var SHOT_BUFFER_MS = 250;   /* fire press that raised the weapon */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
function lerp(a, b, k) { return a + (b - a) * k; }
export function smoothstep(k) {
  k = clamp(num(k, 0), 0, 1);
  return k * k * (3 - 2 * k);
}
export function wrapAngle(a) {
  a = num(a, 0);
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/* ---- equip state machine (pure) ----
   modes: holstered -> equipping -> equipped -> holstering ->
   holstered. blend 0 = third-person, 1 = first-person. Actions:
   'equip' | 'holster' | 'toggle' | 'snap-holster' (drive/fly/
   cutscene/room). Returns an event {type} on transitions. */
export function createEquipState() {
  return { mode: 'holstered', blend: 0, adsBlend: 0 };
}
export function equipStep(st, action, dt) {
  dt = clamp(num(dt, 0), 0, 1);
  var ev = null;
  if (action === 'snap-holster') {
    if (st.mode !== 'holstered' || st.blend !== 0) ev = { type: 'snap-holster' };
    st.mode = 'holstered'; st.blend = 0; st.adsBlend = 0;
    return ev;
  }
  if (action === 'equip' || (action === 'toggle' && (st.mode === 'holstered' || st.mode === 'holstering'))) {
    if (st.mode === 'holstered' || st.mode === 'holstering') {
      st.mode = 'equipping'; ev = { type: 'equip-start' };
    }
  } else if (action === 'holster' || action === 'toggle') {
    if (st.mode === 'equipped' || st.mode === 'equipping') {
      st.mode = 'holstering'; ev = { type: 'holster-start' };
    }
  }
  if (st.mode === 'equipping') {
    st.blend = clamp(st.blend + dt / EQUIP_TIME_S, 0, 1);
    if (st.blend >= 1) { st.mode = 'equipped'; ev = ev || { type: 'equipped' }; }
  } else if (st.mode === 'holstering') {
    st.blend = clamp(st.blend - dt / HOLSTER_TIME_S, 0, 1);
    st.adsBlend = Math.max(0, st.adsBlend - dt / ADS_TIME_S);
    if (st.blend <= 0) { st.mode = 'holstered'; ev = ev || { type: 'holstered' }; }
  }
  return ev;
}
export function adsStep(st, wantAds, dt) {
  dt = clamp(num(dt, 0), 0, 1);
  var target = (wantAds && (st.mode === 'equipped' || st.mode === 'equipping')) ? 1 : 0;
  var d = dt / ADS_TIME_S;
  st.adsBlend = clamp(st.adsBlend + (target > st.adsBlend ? d : -d), 0, 1);
  return st.adsBlend;
}
export function isEquipped(st) {
  return !!st && (st.mode === 'equipped' || st.mode === 'equipping');
}

/* ---- camera blend (pure) ----
   third/first: {pos:{x,y,z}, look:{x,y,z}, fov}. k is the equip
   blend; smoothstepped so the raise eases in and out. */
export function cameraPoseBlend(third, first, k) {
  var s = smoothstep(k);
  function v(a, b) {
    a = a || { x: 0, y: 0, z: 0 }; b = b || a;
    return {
      x: lerp(num(a.x, 0), num(b.x, 0), s),
      y: lerp(num(a.y, 0), num(b.y, 0), s),
      z: lerp(num(a.z, 0), num(b.z, 0), s)
    };
  }
  return {
    pos: v(third && third.pos, first && first.pos),
    look: v(third && third.look, first && first.look),
    fov: lerp(num(third && third.fov, BASE_FOV), num(first && first.fov, HIP_FOV), s),
    k: s
  };
}
/* Aim forward for FPS yaw/pitch (pitch positive = looking up).
   Yaw convention matches the city: forward = (sin yaw, cos yaw). */
export function aimForward(yaw, pitch) {
  var cp = Math.cos(num(pitch, 0));
  return {
    x: Math.sin(num(yaw, 0)) * cp,
    y: Math.sin(num(pitch, 0)),
    z: Math.cos(num(yaw, 0)) * cp
  };
}
/* V32 (retest 2026-12-16): ADS into a facade filled the screen and
   the viewmodel became a black block — muzzle sits ~1.17 m ahead of
   the eye (root z -0.45 + flash -0.72), so at collider distance
   (0.35 m) it poked straight through the wall. Probe the colliders
   ahead; when a wall is close, pull the eye back a little (only if
   behind is clear), shrink + pull in + dip the viewmodel so the
   muzzle stays in front of the wall face. Pure — Node-testable. */
export function wallAheadDist(x, z, dx, dz, colliders, maxDist) {
  var best = maxDist || 3;
  if (!colliders) return best;
  for (var i = 0; i < colliders.length; i++) {
    var c = colliders[i], t0 = 0, t1 = best, ok = true;
    var axes = [[x, dx, c.minX, c.maxX], [z, dz, c.minZ, c.maxZ]];
    for (var a = 0; a < 2; a++) {
      var o = axes[a][0], d = axes[a][1], mn = axes[a][2], mx = axes[a][3];
      if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) { ok = false; break; } }
      else {
        var ta = (mn - o) / d, tb = (mx - o) / d;
        if (ta > tb) { var tt = ta; ta = tb; tb = tt; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
        if (t0 > t1) { ok = false; break; }
      }
    }
    if (ok && t0 > 0.001 && t0 < best) best = t0;
  }
  return best;
}
export function viewmodelWallAdjust(wallDist) {
  var w = num(wallDist, 3);
  if (w >= 1.25) return { scale: 1, zPull: 0, dip: 0, eyeBack: 0 };
  var k = clamp((1.25 - w) / 0.9, 0, 1); /* 0 at 1.25 m, 1 at <=0.35 m */
  return {
    scale: 1 - 0.55 * k,
    zPull: 0.27 * k,
    dip: 0.16 * k,
    eyeBack: 0.22 * k
  };
}
export function fpsFov(zoom, adsBlend) {
  var adsFov = BASE_FOV / Math.max(1, num(zoom, 1));
  return lerp(HIP_FOV, adsFov, smoothstep(adsBlend));
}

/* ---- recoil (pure) ----
   Per-weapon kick: pitch velocity up + a deterministic yaw pattern
   (alternating drift, CoD-style), spring recovery back to centre.
   ADS kicks softer. Offset is camera-only; the player's aim
   returns as the spring settles. */
export var RECOIL = {
  marker:  { pitch: 0.55, yaw: 0.10, recover: 9 },
  shotgun: { pitch: 1.85, yaw: 0.28, recover: 6 },
  pistol:  { pitch: 0.95, yaw: 0.16, recover: 8 },
  sniper:  { pitch: 2.60, yaw: 0.35, recover: 4.5 }
};
var YAW_PATTERN = [1, -0.6, 0.8, -1, 0.4, -0.3, 0.9, -0.7];
export function createRecoil() {
  return { pitch: 0, yaw: 0, vPitch: 0, vYaw: 0, shots: 0 };
}
export function recoilKick(st, weaponId, ads) {
  var p = RECOIL[weaponId] || RECOIL.marker;
  var k = ads ? 0.62 : 1;
  st.vPitch += p.pitch * k;
  st.vYaw += p.yaw * k * YAW_PATTERN[st.shots % YAW_PATTERN.length];
  st.shots++;
  return st;
}
export function recoilStep(st, weaponId, dt) {
  dt = clamp(num(dt, 0), 0, 0.1);
  var p = RECOIL[weaponId] || RECOIL.marker;
  /* critically-damped-ish spring: velocity decays, offset chases 0 */
  var decay = Math.exp(-p.recover * dt);
  st.pitch = (st.pitch + st.vPitch * dt) * decay;
  st.yaw = (st.yaw + st.vYaw * dt) * decay;
  st.vPitch *= decay; st.vYaw *= decay;
  if (Math.abs(st.pitch) < 1e-5) st.pitch = 0;
  if (Math.abs(st.yaw) < 1e-5) st.yaw = 0;
  return st;
}

/* ---- ballistics (pure) ----
   Paintball projectile: gravity (dad.js flight model). simulateBallistic
   marches the same step dad.js projectiles fly and reports where
   the paint lands (ground or max range) for impact FX timing. */
export function ballisticStep(p, dt, gravity, drag) {
  dt = clamp(num(dt, 0), 0, 0.1);
  var d = Math.exp(-num(drag, 0.12) * dt);
  p.vx *= d; p.vz *= d;
  p.vy = p.vy * d - num(gravity, 10) * dt;
  p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  p.t = num(p.t, 0) + dt;
  return p;
}
export function simulateBallistic(origin, dir, weapon) {
  var w = weapon || WEAPONS[0];
  var p = {
    x: num(origin && origin.x, 0), y: num(origin && origin.y, 1.4),
    z: num(origin && origin.z, 0),
    vx: num(dir && dir.x, 0) * w.projSpeed,
    vy: num(dir && dir.y, 0) * w.projSpeed,
    vz: num(dir && dir.z, 0) * w.projSpeed, t: 0
  };
  var maxT = w.range / Math.max(1, w.projSpeed);
  var dt = 1 / 240;
  while (p.t < maxT) {
    ballisticStep(p, Math.min(dt, maxT - p.t), w.projGravity, 0); /* dad projectiles: gravity, no drag */
    if (p.y <= 0) { p.y = 0; return { x: p.x, y: 0, z: p.z, t: p.t, ground: true }; }
  }
  return { x: p.x, y: Math.max(0, p.y), z: p.z, t: p.t, ground: false };
}
/* Ray vs sphere (resident hit test). Returns distance or null. */
export function raySphere(origin, dir, center, radius) {
  var ox = num(origin.x, 0) - num(center.x, 0);
  var oy = num(origin.y, 0) - num(center.y, 0);
  var oz = num(origin.z, 0) - num(center.z, 0);
  var b = ox * dir.x + oy * dir.y + oz * dir.z;
  var c = ox * ox + oy * oy + oz * oz - radius * radius;
  var disc = b * b - c;
  if (disc < 0) return null;
  var t = -b - Math.sqrt(disc);
  if (t < 0) t = -b + Math.sqrt(disc);
  return t >= 0 ? t : null;
}

/* ---- aim assist (pure) ----
   A resident inside the assist cone slows look by AIM_ASSIST
   (x0.65 spec). Slowdown only — no snap, no magnetism. */
export function aimAssist(origin, dir, candidates, range, cone) {
  range = num(range, 40); cone = num(cone, ASSIST_CONE_HIP);
  var best = null;
  (candidates || []).forEach(function (c) {
    if (!c || !isFinite(c.x) || !isFinite(c.z)) return;
    var dx = c.x - origin.x, dy = num(c.y, 0.95) - origin.y, dz = c.z - origin.z;
    var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 0.5 || dist > range) return;
    var dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
    var angle = Math.acos(clamp(dot, -1, 1));
    if (angle > cone) return;
    if (!best || angle < best.angle) {
      best = { ref: c.ref || c, dist: dist, angle: angle, scale: AIM_ASSIST };
    }
  });
  return best;
}

/* ---- ammo / HUD (pure) ---- */
export function ammoHudState(weapon, mag, pool, reloading, reloadFrac) {
  var w = weapon || WEAPONS[0];
  mag = Math.max(0, Math.floor(num(mag, 0)));
  pool = Math.max(0, Math.floor(num(pool, 0)));
  return {
    name: w.name, mag: mag, magSize: w.magSize, pool: pool,
    low: mag > 0 && mag <= Math.ceil(w.magSize * 0.25),
    empty: mag <= 0, canReload: mag < w.magSize && pool > 0,
    reloading: !!reloading,
    reloadFrac: clamp(num(reloadFrac, 0), 0, 1)
  };
}
export function canFireState(equip, blocked) {
  if (blocked || !equip) return false;
  if (equip.mode === 'equipped') return true;
  if (equip.mode === 'equipping') return equip.blend >= 0.25;
  return false;
}

/* ---- viewmodel pose (pure) ----
   Hip pose lower-right, ADS centred on the sight post; sway lags
   look, bob follows movement, recoil kicks back/up, reload and
   swap dip the weapon, equip blend raises it into frame. */
export function viewmodelPose(o) {
  o = o || {};
  var ads = smoothstep(o.adsBlend);
  var equip = smoothstep(o.equipBlend == null ? 1 : o.equipBlend);
  var speed = clamp(num(o.speed, 0), 0, 9);
  var bobA = (o.grounded === false ? 0 : Math.min(1, speed / 4.2)) * (1 - ads * 0.85);
  var bobX = Math.sin(num(o.bobPhase, 0)) * 0.012 * bobA;
  var bobY = Math.abs(Math.cos(num(o.bobPhase, 0))) * 0.010 * bobA;
  var swayX = clamp(num(o.lookX, 0), -0.08, 0.08) * -0.55 * (1 - ads * 0.7);
  var swayY = clamp(num(o.lookY, 0), -0.08, 0.08) * 0.4 * (1 - ads * 0.7);
  var recoil = clamp(num(o.recoilPitch, 0), -0.2, 0.2);
  var reloadDip = o.reloading ? Math.sin(clamp(num(o.reloadFrac, 0), 0, 1) * Math.PI) : 0;
  var swapDip = clamp(num(o.swapFrac, 0), 0, 1);
  return {
    x: lerp(0.26, 0, ads) + bobX + swayX,
    y: lerp(-0.22, -0.145, ads) + bobY + swayY
       - (1 - equip) * 0.38 - reloadDip * 0.09 - swapDip * 0.16
       + recoil * 0.35,
    z: lerp(-0.5, -0.45, ads) + recoil * 0.55,
    rotX: recoil * 1.6 - reloadDip * 0.55 - swapDip * 0.4 - (1 - equip) * 0.7,
    rotY: swayX * 1.8 + clamp(num(o.recoilYaw, 0), -0.1, 0.1),
    rotZ: bobX * 1.4 + reloadDip * 0.35
  };
}

/* ---- hit marker + impact particles (pure) ---- */
export function createHitmarker() { return { t: 0, kind: null }; }
export function triggerHitmarker(st, kind) {
  st.t = 0.22; st.kind = kind || 'paint';
  return st;
}
export function hitmarkerStep(st, dt) {
  st.t = Math.max(0, st.t - clamp(num(dt, 0), 0, 1));
  if (st.t <= 0) st.kind = null;
  return st.t > 0;
}
export function particleStep(p, dt) {
  dt = clamp(num(dt, 0), 0, 1);
  p.vy -= 9.5 * dt;
  p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
  if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; }
  p.life = num(p.life, 0) - dt;
  return p.life > 0;
}

/* ================= live wiring (browser) ================= */

var S = null;
var SPLAT_LINES = [
  'Hey! Paint on my shirt!',
  'Oof — rainbow ambush!',
  'Okay, that splat was a good shot.',
  'I am a walking art project now!'
];

function blockedNow(ctx) {
  var G = ctx.G;
  if (G.cutsceneLock) return 'cutscene';
  if (G.input && (G.input.mode === 'drive' || G.input.mode === 'fly')) return G.input.mode;
  if (ctx.roomWrestling && typeof ctx.roomWrestling.inRoom === 'function' &&
      ctx.roomWrestling.inRoom()) return 'room';
  if (ctx.webs && typeof ctx.webs.isSwinging === 'function' &&
      ctx.webs.isSwinging()) return 'swing';
  var tower = ctx.modules && ctx.modules.tower;
  if (tower && typeof tower.isInside === 'function' && tower.isInside()) return 'tower';
  if (S && S.contexts.current() === 'Room') return 'room';
  return null;
}

export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.G.player || !ctx.weapons) return null;
    var storage = null;
    try { storage = (typeof localStorage !== 'undefined') ? localStorage : null; } catch (e) { storage = null; }
    var contexts = (ctx.streetCombat && ctx.streetCombat.contexts) ||
                   createContextStack('Street');
    S = {
      ctx: ctx, contexts: contexts, settings: loadSettings(storage),
      equip: createEquipState(), recoil: createRecoil(),
      lookAccel: createLookAccel(), hitmarker: createHitmarker(),
      yaw: ctx.G.cam ? ctx.G.cam.yaw : 0,
      pitch: ctx.G.cam ? -ctx.G.cam.pitch : -0.32,
      now: 0, lastWeaponId: ctx.weapons.currentId(),
      lastSwapCount: 0, lastReloadCount: 0,
      bufferedShotAt: -1e9, pendingHolsterPop: false,
      impacts: [], particles: [], muzzleT: 0, bloom: 0,
      bobPhase: 0, lastToastAt: 0, hinted: false,
      vmRoot: null, vmById: {}, muzzle: null,
      wxVm: null, wxWorld: null, chipEl: null,
      hudEl: null, hudMain: null, hudBar: null, wxReticle: null, wxScope: null,
      reticleEl: null, hitEl: null, assistOn: false
    };
    var wst = weaponState();
    S.lastSwapCount = wst.swapCount; S.lastReloadCount = wst.reloadCount;

    buildDom(ctx);
    buildViewmodel(ctx);
    wrapTryShot(ctx);

    ctx.fpsWeapons = {
      equip: function () {
        return { mode: S.equip.mode, blend: S.equip.blend, adsBlend: S.equip.adsBlend };
      },
      isEquipped: function () { return isEquipped(S.equip); },
      aim: function () { return { yaw: S.yaw, pitch: S.pitch }; }
    };
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(update);
    return ctx.fpsWeapons;
  } catch (err) {
    try { console.warn('[fps-weapons] init failed (soft):', err && err.message ? err.message : err); } catch (e) { /* ignore */ }
    return null;
  }
}

function weaponState() {
  var w = S.ctx.weapons;
  if (w && typeof w.state === 'function') {
    try { return w.state(); } catch (e) { /* fall through */ }
  }
  return {
    current: w ? w.currentId() : 'marker',
    mag: w ? w.magOf() : 0, pool: 0, reloading: false, reloadT: 0,
    swapT: 0, swapCount: 0, reloadCount: 0, ads: false
  };
}
function toast(msg, ms) {
  var now = Date.now();
  if (S.ctx.toast && now - S.lastToastAt > 1500) {
    S.lastToastAt = now; S.ctx.toast(msg, ms || 2400);
  }
}

function buildDom(ctx) {
  if (typeof document === 'undefined' || !document || !document.createElement) return;
  try {
    var app = document.getElementById('app');
    var hud = document.getElementById('hud');
    if (hud) {
      var el = document.createElement('div');
      el.id = 'fpsHud';
      el.setAttribute('aria-live', 'polite');
      el.style.display = 'none';
      var main = document.createElement('div');
      main.className = 'fpsHud__main';
      var barWrap = document.createElement('div');
      barWrap.className = 'fpsHud__barWrap';
      var bar = document.createElement('div');
      bar.className = 'fpsHud__bar';
      barWrap.appendChild(bar);
      var hint = document.createElement('div');
      hint.className = 'fpsHud__hint';
      hint.textContent = 'LT aim · RT fire · RB swap · R reload · J/K holster';
      el.appendChild(main); el.appendChild(barWrap); el.appendChild(hint);
      hud.appendChild(el);
      S.hudEl = el; S.hudMain = main; S.hudBar = bar;
    }
    if (app) {
      var ret = document.createElement('div');
      ret.id = 'fpsReticle';
      ret.setAttribute('aria-hidden', 'true');
      ret.style.display = 'none';
      var dot = document.createElement('span');
      dot.className = 'fpsReticle__dot';
      ret.appendChild(dot);
      app.appendChild(ret);
      S.reticleEl = ret;
      var hit = document.createElement('div');
      hit.id = 'fpsHitmarker';
      hit.setAttribute('aria-hidden', 'true');
      hit.style.display = 'none';
      app.appendChild(hit);
      S.hitEl = hit;
    }
    S.chipEl = document.getElementById('wxChip');
    S.wxReticle = document.getElementById('wxReticle');
    S.wxScope = document.getElementById('wxScope');
  } catch (e) { /* HUD is cosmetic */ }
}

function buildViewmodel(ctx) {
  var T = ctx.THREE, G = ctx.G;
  if (!T || !G.camera || !G.scene || typeof buildWeaponModel !== 'function') return;
  try {
    var root = new T.Group();
    root.name = 'fpsViewmodel';
    WEAPONS.forEach(function (w) {
      var m = buildWeaponModel(T, w, 0.92);
      m.visible = false;
      S.vmById[w.id] = m;
      root.add(m);
    });
    var flash = new T.Mesh(
      new T.SphereGeometry(0.055, 8, 6),
      new T.MeshBasicMaterial({ color: new T.Color('#ffd166'), transparent: true, opacity: 0 })
    );
    flash.name = 'fpsMuzzleFlash';
    flash.position.set(0, 0.03, -0.72);
    flash.visible = false;
    root.add(flash);
    S.muzzle = flash;
    root.visible = false;
    if (!G.camera.parent) G.scene.add(G.camera);
    G.camera.add(root);
    S.vmRoot = root;
    /* existing weapons viewmodel/world model: FPS owns presentation
       while equipped, so find them once to yield/hide cleanly */
    try { S.wxVm = G.camera.getObjectByName('wxViewmodel'); } catch (e) { S.wxVm = null; }
    try { S.wxWorld = G.jerica ? G.jerica.getObjectByName('wxWorldModel') : null; } catch (e) { S.wxWorld = null; }
  } catch (e) { S.vmRoot = null; S.vmById = {}; }
}

function startEquip() {
  if (blockedNow(S.ctx)) return false;
  if (S.equip.mode === 'equipped' || S.equip.mode === 'equipping') return true;
  var G = S.ctx.G;
  if (S.equip.blend <= 0 && G.cam) {
    S.yaw = G.cam.yaw;
    S.pitch = clamp(-num(G.cam.pitch, 0.32), -PITCH_LIMIT, PITCH_LIMIT);
  }
  equipStep(S.equip, 'equip', 0);
  if (S.contexts.current() === 'Street') S.contexts.push('FPS');
  S.pendingHolsterPop = false;
  if (!S.hinted) {
    S.hinted = true;
    toast('🎨 Weapon up! LT aim · RT fire · RB swap · J/K or ZIP! to holster', 3200);
  }
  return true;
}
function startHolster(snap) {
  if (snap) {
    equipStep(S.equip, 'snap-holster', 0);
  } else {
    equipStep(S.equip, 'holster', 0);
  }
  if (S.contexts.current() === 'FPS') S.contexts.pop('FPS');
  else if (S.contexts.current() === 'Room') S.pendingHolsterPop = true;
}

function wrapTryShot(ctx) {
  var weapons = ctx.weapons;
  if (!weapons || typeof weapons.tryShot !== 'function' || weapons._fpsWrapped) return;
  var original = weapons.tryShot;
  weapons.tryShot = function () {
    if (!S) return original();
    if (blockedNow(ctx)) return null;
    if (!canFireState(S.equip, false)) {
      /* fire intent raises the weapon; the press is buffered so a
         quick click still shoots once the raise is ready */
      if (startEquip()) S.bufferedShotAt = S.now * 1000;
      return null;
    }
    var shot = original();
    if (shot) onShot(shot);
    return shot;
  };
  weapons._fpsWrapped = true;
}

function eyePos() {
  var p = S.ctx.G.player;
  return {
    x: p.x, y: (p.y || 0) + (p.crouching ? EYE_CROUCH : EYE_HEIGHT), z: p.z
  };
}
function aimDir() {
  return aimForward(S.yaw + S.recoil.yaw, S.pitch + S.recoil.pitch);
}

function onShot(shot) {
  var ctx = S.ctx, G = ctx.G;
  var weapon = weaponById(shot.id || ctx.weapons.currentId());
  recoilKick(S.recoil, weapon.id, S.equip.adsBlend > 0.5);
  playHaptic(G.input, 'fire');
  S.muzzleT = 0.045;
  S.bloom = Math.min(1, S.bloom + (weapon.id === 'shotgun' ? 0.7 : 0.32));
  S.bufferedShotAt = -1e9;

  /* impact prediction: centre pellet ray vs residents + solids,
     else the ballistic ground/range landing. Dad's projectile and
     splat remain the visible truth; this schedules the hit marker
     + paint burst for when the paint arrives. */
  var origin = eyePos();
  var dir = aimDir();
  try {
    if (G.camera && typeof G.camera.getWorldDirection === 'function' && ctx.THREE) {
      var v = new ctx.THREE.Vector3();
      G.camera.getWorldDirection(v);
      if (isFinite(v.x) && isFinite(v.y) && isFinite(v.z)) dir = { x: v.x, y: v.y, z: v.z };
    }
  } catch (e) { /* aim dir stands */ }
  var best = null;
  var peds = (typeof ctx.getPeds === 'function') ? (ctx.getPeds() || []) : [];
  peds.forEach(function (ped) {
    if (!ped || !ped.group || !ped.group.position) return;
    var c = {
      x: ped.group.position.x,
      y: (ped.group.position.y || 0) + 0.95,
      z: ped.group.position.z
    };
    var d = raySphere(origin, dir, c, 0.48);
    if (d != null && d <= weapon.range && (!best || d < best.dist)) {
      best = {
        dist: d, ped: ped,
        point: { x: origin.x + dir.x * d, y: origin.y + dir.y * d, z: origin.z + dir.z * d }
      };
    }
  });
  try {
    if (G.raycaster && G.solidMeshes && ctx.THREE) {
      G.raycaster.set(
        new ctx.THREE.Vector3(origin.x, origin.y, origin.z),
        new ctx.THREE.Vector3(dir.x, dir.y, dir.z));
      G.raycaster.far = weapon.range;
      var hits = G.raycaster.intersectObjects(G.solidMeshes, false);
      if (hits.length && hits[0].distance > 0.4 &&
          (!best || hits[0].distance < best.dist)) {
        best = {
          dist: hits[0].distance, ped: null,
          point: { x: hits[0].point.x, y: hits[0].point.y, z: hits[0].point.z }
        };
      }
    }
  } catch (e) { /* ballistic fallback below */ }
  if (!best) {
    var land = simulateBallistic(origin, dir, weapon);
    best = { dist: weapon.projSpeed * land.t, ped: null, point: land, t: land.t };
  }
  var travel = best.t != null ? best.t : best.dist / Math.max(1, weapon.projSpeed);
  S.impacts.push({
    at: S.now + travel, point: best.point, ped: best.ped,
    color: weapon.color, weaponId: weapon.id
  });
}

function burstAt(point, color) {
  var ctx = S.ctx, T = ctx.THREE, G = ctx.G;
  if (!T || !G.scene) return;
  try {
    for (var i = 0; i < 10 && S.particles.length < 90; i++) {
      var m = new T.Mesh(
        new T.SphereGeometry(0.035, 6, 5),
        new T.MeshBasicMaterial({ color: new T.Color(color), transparent: true, opacity: 0.95 })
      );
      m.position.set(point.x, Math.max(0.05, point.y), point.z);
      G.scene.add(m);
      S.particles.push({
        mesh: m, x: point.x, y: Math.max(0.05, point.y), z: point.z,
        vx: (Math.random() - 0.5) * 3.2, vy: 1 + Math.random() * 2.4,
        vz: (Math.random() - 0.5) * 3.2, life: 0.45
      });
    }
  } catch (e) { /* particles are cosmetic */ }
}

function clearParticles() {
  for (var i = S.particles.length - 1; i >= 0; i--) {
    var p = S.particles[i];
    try {
      S.ctx.G.scene.remove(p.mesh);
      if (p.mesh.geometry) p.mesh.geometry.dispose();
      if (p.mesh.material) p.mesh.material.dispose();
    } catch (e) { /* ignore */ }
  }
  S.particles.length = 0;
}
function stepImpacts(t) {
  for (var i = S.impacts.length - 1; i >= 0; i--) {
    var imp = S.impacts[i];
    if (t < imp.at) continue;
    S.impacts.splice(i, 1);
    triggerHitmarker(S.hitmarker, imp.ped ? 'resident' : 'paint');
    burstAt(imp.point, imp.color);
    if (imp.ped && imp.ped.group) {
      var ped = imp.ped;
      var dx = ped.group.position.x - imp.point.x;
      var dz = ped.group.position.z - imp.point.z;
      if (Math.hypot(dx, dz) < 1.6) {
        ped.pauseT = Math.max(ped.pauseT || 0, 1.4);
        ped.dodgeX = (ped.dodgeX || 0) + dx * 0.35;
        ped.dodgeZ = (ped.dodgeZ || 0) + dz * 0.35;
        var name = ped.profile && ped.profile.name ? ped.profile.name : 'Resident';
        toast('🎨 SPLAT! ' + name + ': "' +
          SPLAT_LINES[(S.recoil.shots || 0) % SPLAT_LINES.length] + '"', 2200);
      }
    }
  }
  for (var j = S.particles.length - 1; j >= 0; j--) {
    var p = S.particles[j];
    var alive = particleStep(p, S._dt || 0.016);
    try {
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.mesh.material) p.mesh.material.opacity = Math.max(0, p.life / 0.45) * 0.95;
    } catch (e) { alive = false; }
    if (!alive) {
      try {
        S.ctx.G.scene.remove(p.mesh);
        if (p.mesh.geometry) p.mesh.geometry.dispose();
        if (p.mesh.material) p.mesh.material.dispose();
      } catch (e) { /* ignore */ }
      S.particles.splice(j, 1);
    }
  }
}

function restoreThirdPerson(G) {
  try {
    if (G.jerica) G.jerica.visible = true;
    if (S.vmRoot) S.vmRoot.visible = false;
    if (S.wxWorld) S.wxWorld.visible = true;
    var _bf2 = (G.camera && G.camera.userData && G.camera.userData.baseFov) || BASE_FOV; /* V29 */
    if (G.camera && Math.abs(G.camera.fov - _bf2) > 0.01) {
      G.camera.fov = _bf2;
      G.camera.updateProjectionMatrix();
    }
    G.fpsActive = false;
    G.fpsLookActive = false;
    G.fpsAds = 0;
  } catch (e) { /* restore is best-effort */ }
  refreshHud(null, null, true);
}

function refreshHud(weapon, wst, hide) {
  var G = S.ctx.G;
  var clean = false;
  try { clean = (G.hudMode === 'clean'); } catch (e) { /* ignore */ }
  var show = !hide && !clean && S.equip.blend > 0.02;
  if (S.chipEl) {
    try { S.chipEl.style.visibility = show ? 'hidden' : 'visible'; } catch (e) { /* ignore */ }
  }
  if (S.hudEl) {
    S.hudEl.style.display = show ? 'block' : 'none';
    if (show && weapon && wst && S.hudMain) {
      var reloadFrac = wst.reloading && weapon.reloadTime > 0
        ? 1 - clamp(wst.reloadT / weapon.reloadTime, 0, 1) : 0;
      var hud = ammoHudState(weapon, wst.mag, wst.pool, wst.reloading, reloadFrac);
      var txt = '🎨 ' + hud.name + '  ' + hud.mag + ' / ' + hud.pool +
        (hud.reloading ? '  · reloading…' : hud.empty ? '  · R reload' : hud.low ? '  · low paint' : '');
      if (S.hudMain.textContent !== txt) S.hudMain.textContent = txt;
      if (S.hudBar) {
        var frac = hud.reloading ? hud.reloadFrac : hud.magSize ? hud.mag / hud.magSize : 0;
        try {
          if (S.hudBar.style.setProperty) {
            S.hudBar.style.setProperty('transform', 'scaleX(' + clamp(frac, 0, 1) + ')');
          }
        } catch (e) { /* bar is cosmetic */ }
      }
    }
  }
  if (S.reticleEl) {
    var showRet = show && S.equip.adsBlend < 0.5;
    S.reticleEl.style.display = showRet ? 'block' : 'none';
    if (showRet) {
      try {
        var scale = 1 + S.bloom * 0.9;
        if (S.reticleEl.style.setProperty) {
          S.reticleEl.style.setProperty('transform',
            'translate(-50%,-50%) scale(' + scale.toFixed(3) + ')');
        }
        S.reticleEl.className = S.assistOn ? 'fpsReticle--assist' : '';
      } catch (e) { /* reticle is cosmetic */ }
    }
  }
  if (S.hitEl) {
    S.hitEl.style.display = (!clean && S.hitmarker.t > 0) ? 'block' : 'none';
  }
}

function update(dt, t) {
  if (!S) return;
  dt = clamp(num(dt, 0), 0, 0.05);
  S._dt = dt;
  S.now = num(t, S.now);
  var ctx = S.ctx, G = ctx.G, p = G.player;
  if (!G.input || !G.input.state) return;
  var st = G.input.state;

  /* pending context pop after leaving the wrestling room */
  if (S.pendingHolsterPop && S.contexts.current() === 'FPS') {
    S.contexts.pop('FPS');
    S.pendingHolsterPop = false;
  }

  var blocked = blockedNow(ctx);
  if (blocked) {
    var wasArmed = S.equip.blend > 0 || !!G.adsActive;
    if (S.equip.mode !== 'holstered' || S.equip.blend > 0) startHolster(true);
    S.impacts.length = 0;
    clearParticles();
    /* legacy weapons ADS must yield too (room/fly): hide its
       viewmodel/overlays and hand the camera back, except where
       the room/tower camera owns the frame */
    try {
      G.adsActive = false;
      if (S.wxVm) S.wxVm.visible = false;
      if (S.wxReticle) S.wxReticle.style.display = 'none';
      if (S.wxScope) S.wxScope.style.display = 'none';
      if (wasArmed && blocked !== 'room' && blocked !== 'tower' &&
          G._thirdPersonCam && G.camera) {
        G.camera.position.set(G._thirdPersonCam.pos.x,
          G._thirdPersonCam.pos.y, G._thirdPersonCam.pos.z);
        G.camera.lookAt(G._thirdPersonCam.look.x,
          G._thirdPersonCam.look.y, G._thirdPersonCam.look.z);
      }
    } catch (e) { /* yield is best-effort */ }
    restoreThirdPerson(G);
    return;
  }

  var wst = weaponState();
  var weapon = weaponById(wst.current);
  var swapped = wst.swapCount !== S.lastSwapCount || wst.current !== S.lastWeaponId;
  var reloadStarted = wst.reloadCount !== S.lastReloadCount;
  S.lastSwapCount = wst.swapCount;
  S.lastReloadCount = wst.reloadCount;
  S.lastWeaponId = wst.current;

  var frame = frameFromState(st, {
    context: S.contexts.current(), settings: S.settings
  });

  /* holster intent wins over equip intent on the same frame */
  var holsterIntent = isEquipped(S.equip) &&
    (frame.pressed.punch || frame.pressed.kick || frame.pressed.gadget);
  if (holsterIntent) {
    startHolster(false);
    toast('Weapon holstered — street rules again 👊', 1800);
  } else if (frame.held.aim || frame.held.fire || frame.pressed.fire ||
             frame.pressed.aim || swapped || reloadStarted) {
    startEquip();
  }

  equipStep(S.equip, null, dt);
  adsStep(S.equip, (S.ctx && S.ctx.mega && S.ctx.mega.adsToggle) ? S.ctx.mega.adsOn() : frame.held.aim, dt); /* MEGA ADS toggle */
  recoilStep(S.recoil, weapon.id, dt);
  hitmarkerStep(S.hitmarker, dt);
  S.bloom = Math.max(0, S.bloom - dt * 2.4);
  S.muzzleT = Math.max(0, S.muzzleT - dt);

  /* aim assist: resident in the cone slows look (spec x0.65) */
  var eye = eyePos();
  var peds = (typeof ctx.getPeds === 'function') ? (ctx.getPeds() || []) : [];
  var cands = peds.map(function (ped) {
    return {
      x: ped.group.position.x,
      y: (ped.group.position.y || 0) + 0.95,
      z: ped.group.position.z, ref: ped
    };
  });
  var assist = isEquipped(S.equip)
    ? aimAssist(eye, aimDir(), cands, weapon.range,
        S.equip.adsBlend > 0.5 ? ASSIST_CONE_ADS : ASSIST_CONE_HIP)
    : null;
  S.assistOn = !!assist;

  /* look: core step stashes device look while G.fpsLookActive so
     FPS owns yaw/pitch (orbit pitch clamp cannot look up). Pad
     uses rawLook spec rates; mouse/touch deltas get ADS/assist
     scaling. The frame equip starts, core already applied look —
     do not apply it twice. */
  var lookX = 0, lookY = 0;
  var stashed = G._fpsDeviceLook;
  if (stashed && (S.equip.blend > 0 || isEquipped(S.equip) || S.equip.mode === 'holstering')) {
    if (st.rawLookActive) {
      var cfg = (G.input && G.input.config) || {};
      var effSettings = {
        sensitivity: S.settings.sensitivity * (num(cfg.sensitivity, 1) || 1),
        invertY: S.settings.invertY || !!cfg.invertY,
        deadzone: cfg.deadzone != null ? cfg.deadzone : S.settings.deadzone,
        curve: cfg.curve != null ? cfg.curve : S.settings.curve,
        bindings: S.settings.bindings
      };
      var rawFrame = frameFromState(st, {
        context: 'FPS', settings: effSettings, dt: dt,
        rawLook: { x: st.rawLookX || 0, y: st.rawLookY || 0 },
        ads: S.equip.adsBlend > 0.5, zoom: weapon.zoom,
        assist: S.assistOn, lookAccel: S.lookAccel
      });
      lookX = rawFrame.look.x; lookY = rawFrame.look.y;
    } else {
      var scale = lookScale({
        ads: S.equip.adsBlend > 0.5, zoom: weapon.zoom, assist: S.assistOn
      });
      lookX = num(stashed.x, 0) * scale;
      lookY = num(stashed.y, 0) * scale;
    }
    G._fpsDeviceLook = null;
  }
  if (S.equip.blend > 0 || isEquipped(S.equip)) {
    S.yaw = wrapAngle(S.yaw - lookX);
    S.pitch = clamp(S.pitch - lookY, -PITCH_LIMIT, PITCH_LIMIT);
    if (G.cam) {
      G.cam.yaw = S.yaw;
      G.cam.pitch = clamp(-S.pitch, 0.05, 0.55);
    }
    if (S.equip.blend > 0.5) {
      p.heading = S.yaw;
      if (G.jerica) G.jerica.rotation.y = S.yaw;
    }
  }

  /* buffered first shot (fire press that raised the weapon) */
  if (S.bufferedShotAt > 0 &&
      S.now * 1000 - S.bufferedShotAt <= SHOT_BUFFER_MS &&
      canFireState(S.equip, false) && !frame.held.fire &&
      ctx.dad && typeof ctx.dad.shoot === 'function') {
    S.bufferedShotAt = -1e9;
    try { ctx.dad.shoot(); } catch (e) { /* shot is best-effort */ }
  } else if (S.now * 1000 - S.bufferedShotAt > SHOT_BUFFER_MS) {
    S.bufferedShotAt = -1e9;
  }

  stepImpacts(S.now);

  /* camera: blend third-person orbit -> first-person eyes */
  var blend = S.equip.blend;
  G.fpsActive = blend > 0 || isEquipped(S.equip);
  G.fpsLookActive = blend > 0 || S.equip.mode === 'equipping' ||
    S.equip.mode === 'equipped' || S.equip.mode === 'holstering';
  G.fpsAds = S.equip.adsBlend;
  if (blend <= 0) {
    restoreThirdPerson(G);
    return;
  }
  var third = G._thirdPersonCam || {
    pos: { x: G.camera.position.x, y: G.camera.position.y, z: G.camera.position.z },
    look: { x: p.x, y: (p.y || 0) + 1.5, z: p.z }, fov: BASE_FOV
  };
  var dir = aimDir();
  /* V32: ADS wall collision — probe ahead/behind, back the eye off
     a close facade (never into a wall behind) and shrink/dip the
     viewmodel below so it cannot poke through. */
  var _wall = wallAheadDist(p.x, p.z, dir.x, dir.z, G.colliders, 3);
  var _wadj = viewmodelWallAdjust(_wall);
  if (_wadj.eyeBack > 0) {
    var _behind = wallAheadDist(p.x, p.z, -dir.x, -dir.z, G.colliders, 3);
    var _back = Math.min(_wadj.eyeBack, Math.max(0, _behind - 0.3));
    eye = { x: eye.x - dir.x * _back, y: eye.y, z: eye.z - dir.z * _back };
  }
  var first = {
    pos: eye,
    look: { x: eye.x + dir.x * 10, y: eye.y + dir.y * 10, z: eye.z + dir.z * 10 },
    fov: fpsFov(weapon.zoom, S.equip.adsBlend)
  };
  var pose = cameraPoseBlend(third, first, blend);
  try {
    G.camera.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
    G.camera.lookAt(pose.look.x, pose.look.y, pose.look.z);
    if (Math.abs(G.camera.fov - pose.fov) > 0.01) {
      G.camera.fov = pose.fov;
      G.camera.updateProjectionMatrix();
    }
    if (G.jerica) G.jerica.visible = blend <= 0.65;
  } catch (e) { /* camera is best-effort */ }

  /* viewmodel */
  var speed = Math.hypot(p.vx || 0, p.vz || 0);
  S.bobPhase += speed * dt * 1.9;
  if (S.vmRoot) {
    try {
      S.vmRoot.visible = true;
      WEAPONS.forEach(function (w) {
        if (S.vmById[w.id]) S.vmById[w.id].visible = (w.id === weapon.id);
      });
      var reloadFrac = wst.reloading && weapon.reloadTime > 0
        ? 1 - clamp(wst.reloadT / weapon.reloadTime, 0, 1) : 0;
      var vp = viewmodelPose({
        adsBlend: S.equip.adsBlend, equipBlend: blend,
        speed: speed, grounded: p.grounded, bobPhase: S.bobPhase,
        lookX: lookX, lookY: lookY,
        recoilPitch: S.recoil.pitch, recoilYaw: S.recoil.yaw,
        reloading: wst.reloading, reloadFrac: reloadFrac,
        swapFrac: wst.swapT > 0 ? clamp(wst.swapT / 0.25, 0, 1) : 0
      });
      S.vmRoot.position.set(vp.x, vp.y - _wadj.dip, vp.z + _wadj.zPull); /* V32 wall dip/pull */
      S.vmRoot.scale.set(_wadj.scale, _wadj.scale, _wadj.scale);
      S.vmRoot.rotation.set(vp.rotX - _wadj.dip * 1.6, vp.rotY, vp.rotZ); /* V32 muzzle dips at a wall */
      if (S.muzzle) {
        S.muzzle.visible = S.muzzleT > 0;
        if (S.muzzle.material) {
          S.muzzle.material.opacity = S.muzzleT > 0 ? 0.9 : 0;
        }
        var ms = 1 + (S.recoil.shots % 3) * 0.35;
        S.muzzle.scale.set(ms, ms, ms * 1.8);
      }
    } catch (e) { /* viewmodel is cosmetic */ }
  }
  try {
    if (S.wxVm) S.wxVm.visible = false;      /* FPS viewmodel owns ADS too */
    if (S.wxWorld) S.wxWorld.visible = blend <= 0.35;
  } catch (e) { /* ignore */ }

  refreshHud(weapon, wst, false);
}

export default { init: init, createEquipState: createEquipState, equipStep: equipStep };
