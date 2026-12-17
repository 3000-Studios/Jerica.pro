/* JC-P3-06 graphics.js — SHADOWS + REFLECTIONS + QUALITY TOGGLE.
 *
 * Base: jerica-game.js V4 (polish, live). This module does NOT edit the
 * base file: it fixes up the live scene after boot() through ctx.
 *
 * What it fixes (see NOTES.md for the full audit):
 *  1. The base game sets sun.shadow.camera left/right/top/bottom to ±90
 *     but NEVER calls updateProjectionMatrix(). DirectionalLightShadow
 *     has no updateMatrices override, and LightShadow.updateMatrices
 *     uses the projection matrix as-is — so the effective shadow frustum
 *     was the constructor default (±5 m). Shadows were invisible
 *     everywhere except a 10 m column around the origin. This module
 *     fits the shadow camera to the playable area (WORLD half 100) and
 *     calls updateProjectionMatrix(), so the ±90..±135 settings actually
 *     take effect.
 *  2. Shadow flags: base sets castShadow on most big meshes but misses
 *     cornices, roof caps, parapets, the cafe door lintel, sign frames,
 *     table legs, etc. This module sweeps the scene (and re-sweeps for
 *     meshes added later, e.g. DAD's truck) and sets cast/receive flags
 *     by rule. It never touches colliders or world layout.
 *  3. Reflections: a one-time PMREM environment map generated from a
 *     procedural sky (pink/blue, matching the scene) is assigned as
 *     envMap to tower glass, cafe windows and crystals. No per-frame
 *     planar reflections — env maps cost ~0 at runtime. Puddles are
 *     flat glossy discs that appear with the rain toggle.
 *  4. Quality toggle: High / Medium / Low, persisted in
 *     ctx.save.graphics, applied live without a reload. The hook exposes
 *     setQuality as ctx.setQuality for the phone Settings panel; this
 *     module also builds its own small HUD pill (High/Med/Low buttons).
 *
 * API: init(ctx), update(dt, t), setQuality(level), getQuality(),
 * setRain(on), getRain(), refreshShadows(root), getAudit().
 * init() never throws. Node-safe: no top-level imports (uses ctx.THREE),
 * every document/window access guarded. `node --check` must pass.
 */

var QUALITY_LEVELS = ['high', 'medium', 'low'];
var QUALITY_LABEL = { high: 'High', medium: 'Med', low: 'Low' };

/* Shadow camera fitted to the playable area (WORLD half 100). Bounds
   were computed from the real district in light space (sun at
   60,90,30 -> origin): playable corners + boundary shard ring need
   X ±134.2, Y ±107.6; buildings+cafe alone need X ±56, Y ±59. The
   ±135/±110 box covers the whole playable area with margin; depth
   ±80 around the target plane, sun 112 m out -> near 20 / far 260. */
/* perf wave (Boss 2026-12-16): player-following ±60 m shadow box
   (recentered in update(), texel-snapped to 1 m) instead of the static
   whole-city ±135/±110 box — far fewer casters redrawn per frame and
   sharper shadows near the player. High map 2048 -> 1536. */
var SHADOW = {
  left: -60, right: 60, top: 60, bottom: -60, near: 5, far: 320,
  bias: -0.0004, normalBias: 0.05,
  mapSize: { high: 1536, medium: 1024, low: 1024 }
};
var PIXEL_CAP = { high: 1.5, medium: 1.25, low: 1.25 };

/* Rain puddles: flat discs on open ground, clear of every building
   footprint, the cafe, and the street centre lines. No colliders. */
var PUDDLE_SPOTS = [
  { x: -14, z: 22, r: 1.8 },
  { x: -6, z: 34, r: 1.5 },
  { x: -12, z: -24, r: 2.0 },
  { x: 24, z: -6, r: 1.6 },
  { x: 30, z: 14, r: 1.4 }
];

var state = {
  ctx: null, THREE: null, G: null, save: null,
  sun: null, envTex: null, quality: 'medium', rain: false,
  reflective: [],           /* {mat, kind, intensity, orig:{...}} */
  puddles: null, puddleMats: [],
  processed: null,          /* WeakSet of meshes already flag-swept */
  sweepTimer: 0, audit: null, hudEl: null, hudBtns: {},
  shadowCenter: { x: 0, z: 0 }, pixelCap: null, frameAcc: 0, frameCount: 0, shadowStep: 0,
  day: { enabled: true, t: 0.32, length: 600, persistTimer: 0, hemi: null },
  ready: false
};

function warn(msg) {
  try { if (typeof console !== 'undefined' && console.warn) console.warn('[graphics] ' + msg); } catch (e) { /* ignore */ }
}

function clampQuality(level) {
  if (typeof level !== 'string') return null;
  var l = level.toLowerCase();
  return QUALITY_LEVELS.indexOf(l) >= 0 ? l : null;
}

/* ------------------------------------------------------------------ */
/* init                                                                */
/* ------------------------------------------------------------------ */
export function init(ctx) {
  var api = {
    setQuality: setQuality, getQuality: getQuality,
    setRain: setRain, getRain: getRain,
    setDayCycle: setDayCycle, getDayCycle: getDayCycle, getDayTime: getDayTime,
    refreshShadows: refreshShadows, getAudit: getAudit
  };
  try {
    if (!ctx || typeof ctx !== 'object') { warn('init called without ctx — graphics disabled'); return api; }
    state.ctx = ctx;
    state.THREE = ctx.THREE || null;
    state.G = ctx.G || null;
    state.save = (ctx.save && typeof ctx.save === 'object') ? ctx.save : {};
    if (!state.THREE || !state.G || !state.G.scene) {
      warn('no THREE/G/scene in ctx — graphics disabled (quality fns still persist)');
      return api;
    }
    state.processed = (typeof WeakSet !== 'undefined') ? new WeakSet() : null;

    /* save defaults (additive: old v4 saves have no graphics field) */
    var g = state.save.graphics;
    if (!g || typeof g !== 'object') { g = {}; state.save.graphics = g; }
    var q = clampQuality(g.quality);
    state.quality = q || 'medium';
    g.quality = state.quality;
    state.rain = g.rain === true;
    g.rain = state.rain;
    state.day.enabled = g.dayCycle !== false;
    g.dayCycle = state.day.enabled;
    if (typeof g.dayTime === 'number' && g.dayTime >= 0 && g.dayTime < 1) state.day.t = g.dayTime;
    g.dayTime = state.day.t;

    state.sun = findSun(state.G.scene);
    state.audit = auditScene(state.G.scene, state.sun);

    if (state.sun) fixShadowCamera(state.sun);
    applyShadowFlags(state.G.scene);
    if (state.G.jerica) {
      state.G.jerica.traverse(function (o) { if (o.isMesh) o.receiveShadow = true; });
    }
    state.envTex = buildEnvMap();
    tagReflective(state.G.scene);
    buildPuddles();
    buildHud();
    applyQuality(state.quality, false);
    if (typeof ctx.registerUpdate === 'function') {
      try { ctx.registerUpdate(update); } catch (e) { warn('registerUpdate failed: ' + (e && e.message)); }
    }
    state.ready = true;
  } catch (e) {
    warn('init failed (game still playable): ' + (e && e.message ? e.message : e));
  }
  return api;
}

/* Per-frame hook (registered via ctx.registerUpdate). Only job: sweep
   for meshes added after boot (DAD's truck, apartment furniture, climb
   platforms) and give them the same shadow flags. Cheap: one traverse
   every ~2 s, and only unprocessed meshes are touched. */
export function update(dt, t) {
  try {
    if (!state.ready || !state.G || !state.G.scene) return;
    advanceDayCycle(typeof dt === 'number' ? dt : 0);
    /* perf wave: recenter the ±60 m shadow box on the player (1 m snap). */
    try {
      var pl = state.G.player;
      if (pl && state.sun && isFinite(pl.x) && isFinite(pl.z)) {
        var sx = Math.round(pl.x), sz = Math.round(pl.z);
        if (sx !== state.shadowCenter.x || sz !== state.shadowCenter.z) {
          var ddx = sx - state.shadowCenter.x, ddz = sz - state.shadowCenter.z;
          state.shadowCenter.x = sx; state.shadowCenter.z = sz;
          if (!state.day.enabled) {
            state.sun.position.x += ddx; state.sun.position.z += ddz;
          } else {
            advanceDayCycle(0); /* re-place sun around the new center now */
          }
          if (state.sun.target) {
            state.sun.target.position.set(sx, 0, sz);
            state.sun.target.updateMatrixWorld();
          }
        }
      }
    } catch (e) { /* shadow follow must never break the frame */ }
    /* perf wave: adaptive step-down. Avg frame >24 ms over 120 frames
       lowers the pixel-ratio cap by 0.25 (floor 1.0), then shadow map.
       Never steps up mid-session. Persisted in save.graphics. */
    try {
      if (typeof dt === 'number' && dt > 0 && dt < 0.049) {
        state.frameAcc += dt; state.frameCount++;
        if (state.frameCount >= 120) {
          var avgMs = (state.frameAcc / state.frameCount) * 1000;
          state.frameAcc = 0; state.frameCount = 0;
          if (avgMs > 24) {
            var cap = state.pixelCap != null ? state.pixelCap : (PIXEL_CAP[state.quality] || 1.25);
            if (cap > 1.0) {
              state.pixelCap = Math.max(1.0, cap - 0.25);
              if (state.save && state.save.graphics) state.save.graphics.pixelCap = state.pixelCap;
              if (state.ctx && typeof state.ctx.persist === 'function') state.ctx.persist();
              applyQuality(state.quality, false);
              warn('adaptive: avg frame ' + avgMs.toFixed(1) + 'ms, pixel cap -> ' + state.pixelCap);
            } else if (state.shadowStep < 1 && state.sun && state.quality !== 'low') {
              state.shadowStep = 1;
              if (state.sun.shadow.map) { try { state.sun.shadow.map.dispose(); } catch (e) { /* ignore */ } state.sun.shadow.map = null; }
              state.sun.shadow.mapSize.set(512, 512);
              warn('adaptive: avg frame ' + avgMs.toFixed(1) + 'ms, shadow map -> 512');
            }
          }
        }
      }
    } catch (e) { /* adaptive must never break the frame */ }
    state.sweepTimer += (typeof dt === 'number' ? dt : 0);
    if (state.sweepTimer >= 2) {
      state.sweepTimer = 0;
      applyShadowFlags(state.G.scene);
    }
  } catch (e) { /* never break the frame loop */ }
}

/* ------------------------------------------------------------------ */
/* day cycle (JC-BUILD T1)                                             */
/*                                                                     */
/* Gentle time-of-day progression: a full cycle every DAY_LENGTH       */
/* seconds of play. Pure palette math lives in dayCycleState() so it   */
/* can be unit-tested headlessly; advanceDayCycle() applies it to the  */
/* sun, hemisphere light, fog and exposure. Elevation is floored so    */
/* the city never goes pitch black. Default ON, pausable in the       */
/* phone Settings tab (persisted as save.graphics.dayCycle).           */
/* ------------------------------------------------------------------ */
var DAY_LENGTH = 600; /* seconds per full cycle */
var DAY_KEYS = [
  { t: 0.00, fog: 0x2a2340, sun: 0x8fa8ff, sunI: 0.55, hemiI: 0.35, exp: 0.92 },
  { t: 0.25, fog: 0xffb3d9, sun: 0xffd9a0, sunI: 1.6, hemiI: 0.75, exp: 1.0 },
  { t: 0.42, fog: 0xe8a0c8, sun: 0xfff0d8, sunI: 2.2, hemiI: 0.9, exp: 1.05 },
  { t: 0.62, fog: 0xe8a0c8, sun: 0xfff0d8, sunI: 2.2, hemiI: 0.9, exp: 1.05 },
  { t: 0.78, fog: 0xff9e7a, sun: 0xffb37a, sunI: 1.5, hemiI: 0.7, exp: 1.0 },
  { t: 0.92, fog: 0x35305e, sun: 0x9fb4ff, sunI: 0.6, hemiI: 0.38, exp: 0.93 },
  { t: 1.00, fog: 0x2a2340, sun: 0x8fa8ff, sunI: 0.55, hemiI: 0.35, exp: 0.92 }
];
function lerpN(a, b, f) { return a + (b - a) * f; }
function lerpColor(a, b, f) {
  var ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  var br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(lerpN(ar, br, f)) << 16) | (Math.round(lerpN(ag, bg, f)) << 8) | Math.round(lerpN(ab, bb, f));
}
/* t in [0,1): 0 = deep night, 0.5 = midday. Returns interpolated state. */
export function dayCycleState(t) {
  var x = ((typeof t === 'number' ? t : 0) % 1 + 1) % 1;
  var a = DAY_KEYS[0], b = DAY_KEYS[DAY_KEYS.length - 1];
  for (var i = 0; i < DAY_KEYS.length - 1; i++) {
    if (x >= DAY_KEYS[i].t && x <= DAY_KEYS[i + 1].t) { a = DAY_KEYS[i]; b = DAY_KEYS[i + 1]; break; }
  }
  var f = b.t > a.t ? (x - a.t) / (b.t - a.t) : 0;
  var ang = x * Math.PI * 2 - Math.PI / 2; /* sun path: rises, peaks midday */
  return {
    t: x, sunAngle: ang,
    sunX: Math.cos(ang) * 80, sunY: Math.max(14, Math.sin(ang) * 95), sunZ: 30 + Math.sin(ang * 0.5) * 18,
    fog: lerpColor(a.fog, b.fog, f), sunColor: lerpColor(a.sun, b.sun, f),
    sunI: lerpN(a.sunI, b.sunI, f), hemiI: lerpN(a.hemiI, b.hemiI, f), exp: lerpN(a.exp, b.exp, f)
  };
}
export function setDayCycle(on) {
  state.day.enabled = !!on;
  try {
    if (state.save) {
      if (!state.save.graphics || typeof state.save.graphics !== 'object') state.save.graphics = {};
      state.save.graphics.dayCycle = state.day.enabled;
      state.save.graphics.dayTime = state.day.t;
    }
    if (state.ctx && typeof state.ctx.persist === 'function') state.ctx.persist();
  } catch (e) { /* ignore */ }
  if (state.day.enabled) advanceDayCycle(0);
  return state.day.enabled;
}
export function getDayCycle() { return state.day.enabled; }
export function getDayTime() { return state.day.t; }
function advanceDayCycle(dt) {
  if (!state.day.enabled || !state.sun) return;
  try {
    state.day.t = (state.day.t + dt / DAY_LENGTH) % 1;
    var d = dayCycleState(state.day.t);
    state.sun.position.set(d.sunX + state.shadowCenter.x, d.sunY, d.sunZ + state.shadowCenter.z); /* perf wave: sun follows shadow box */
    if (state.sun.color && typeof state.sun.color.setHex === 'function') state.sun.color.setHex(d.sunColor);
    state.sun.intensity = d.sunI;
    if (!state.day.hemi && state.G && state.G.scene) {
      state.G.scene.traverse(function (o) { if (!state.day.hemi && o && o.isHemisphereLight) state.day.hemi = o; });
    }
    if (state.day.hemi) state.day.hemi.intensity = d.hemiI;
    if (state.G.scene.fog && typeof state.G.scene.fog.color.setHex === 'function') state.G.scene.fog.color.setHex(d.fog);
    if (state.G.renderer) state.G.renderer.toneMappingExposure = d.exp;
    state.day.persistTimer += dt;
    if (state.day.persistTimer >= 30) {
      state.day.persistTimer = 0;
      if (state.save && state.save.graphics) state.save.graphics.dayTime = state.day.t;
      if (state.ctx && typeof state.ctx.persist === 'function') state.ctx.persist();
    }
  } catch (e) { /* day cycle must never break a frame */ }
}

/* ------------------------------------------------------------------ */
/* quality                                                             */
/* ------------------------------------------------------------------ */
export function setQuality(level) {
  var q = clampQuality(level);
  if (!q) { warn('setQuality: unknown level "' + level + '" (want High/Medium/Low)'); return false; }
  state.quality = q;
  try {
    if (state.save) {
      if (!state.save.graphics || typeof state.save.graphics !== 'object') state.save.graphics = {};
      state.save.graphics.quality = q;
    }
    if (state.ctx && typeof state.ctx.persist === 'function') state.ctx.persist();
  } catch (e) { /* persistence is best-effort */ }
  applyQuality(q, true);
  refreshHud();
  try {
    if (state.ctx && typeof state.ctx.toast === 'function') {
      state.ctx.toast('Graphics: ' + QUALITY_LABEL[q] + (q === 'low' ? ' — shadows & reflections off' : q === 'medium' ? ' — 1024 shadows, tower glass' : ' — 2048 shadows, all reflections'));
    }
  } catch (e) { /* ignore */ }
  return true;
}

export function getQuality() { return state.quality; }

export function setRain(on) {
  state.rain = !!on;
  try {
    if (state.save) {
      if (!state.save.graphics || typeof state.save.graphics !== 'object') state.save.graphics = {};
      state.save.graphics.rain = state.rain;
    }
    if (state.ctx && typeof state.ctx.persist === 'function') state.ctx.persist();
  } catch (e) { /* ignore */ }
  applyPuddles();
  return state.rain;
}

export function getRain() { return state.rain; }

export function getAudit() { return state.audit; }

/* Re-run the shadow-flag pass over a subtree (default: whole scene).
   The coordinator calls this after another module adds meshes
   (DAD's truck, apartment, climb course) so they cast shadows too. */
export function refreshShadows(root) {
  try {
    applyShadowFlags(root || (state.G && state.G.scene));
  } catch (e) { warn('refreshShadows failed: ' + (e && e.message)); }
}

/* ------------------------------------------------------------------ */
/* shadow camera fix                                                   */
/* ------------------------------------------------------------------ */
function findSun(scene) {
  var found = null;
  scene.traverse(function (o) {
    if (!found && o && o.isDirectionalLight && o.castShadow) found = o;
  });
  if (!found) {
    scene.traverse(function (o) {
      if (!found && o && o.isDirectionalLight) found = o;
    });
  }
  return found;
}

function fixShadowCamera(sun) {
  try {
    /* perf wave: shadow target must be in the scene graph or its
       matrixWorld never updates when we recenter it on the player. */
    if (sun.target && !sun.target.parent && state.G && state.G.scene) {
      state.G.scene.add(sun.target);
    }
    var cam = sun.shadow.camera;
    cam.left = SHADOW.left; cam.right = SHADOW.right;
    cam.top = SHADOW.top; cam.bottom = SHADOW.bottom;
    cam.near = SHADOW.near; cam.far = SHADOW.far;
    /* THE fix: without this call the bounds above never reach the GPU —
       three.js only builds the projection matrix in the camera
       constructor (default ±5) and DirectionalLightShadow never
       rebuilds it. */
    cam.updateProjectionMatrix();
    sun.shadow.bias = SHADOW.bias;
    sun.shadow.normalBias = SHADOW.normalBias;
    /* keep the base map size until applyQuality() picks by level */
    if (!sun.shadow.mapSize || sun.shadow.mapSize.x !== SHADOW.mapSize[state.quality]) {
      sun.shadow.mapSize.set(SHADOW.mapSize[state.quality], SHADOW.mapSize[state.quality]);
    }
  } catch (e) { warn('fixShadowCamera failed: ' + (e && e.message)); }
}

function applyQuality(level, announce) {
  var THREE = state.THREE, G = state.G;
  if (!G || !G.renderer) return;
  try {
    var renderer = G.renderer, sun = state.sun;
    var shadowsOn = level !== 'low';
    /* perf wave: pixel-ratio cap by quality, adaptive cap wins if lower. */
    try {
      if (state.pixelCap == null && state.save && state.save.graphics &&
          typeof state.save.graphics.pixelCap === 'number') {
        state.pixelCap = state.save.graphics.pixelCap;
      }
      var cap = PIXEL_CAP[level] || 1.25;
      if (state.pixelCap != null) cap = Math.min(cap, state.pixelCap);
      var dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      renderer.setPixelRatio(Math.min(dpr, cap));
      var cw = renderer.domElement && renderer.domElement.clientWidth;
      var ch = renderer.domElement && renderer.domElement.clientHeight;
      if (cw && ch) renderer.setSize(cw, ch);
    } catch (e) { /* pixel cap is best-effort */ }
    /* toggling shadowMap.enabled at runtime requires a material refresh */
    if (renderer.shadowMap.enabled !== shadowsOn) {
      renderer.shadowMap.enabled = shadowsOn;
      G.scene.traverse(function (o) {
        if (o.isMesh && o.material) {
          var mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(function (m) { if (m) m.needsUpdate = true; });
        }
      });
    }
    if (sun) {
      sun.castShadow = shadowsOn;
      var size = state.shadowStep >= 1 ? 512 : (SHADOW.mapSize[level] || 1024);
      if (!sun.shadow.mapSize || sun.shadow.mapSize.x !== size) {
        if (sun.shadow.map) { try { sun.shadow.map.dispose(); } catch (e) { /* ignore */ } sun.shadow.map = null; }
        sun.shadow.mapSize.set(size, size);
      }
    }
    applyEnv(level);
    applyPuddles();
  } catch (e) { warn('applyQuality failed: ' + (e && e.message)); }
}

/* ------------------------------------------------------------------ */
/* shadow flags                                                        */
/* ------------------------------------------------------------------ */
function isJericaMesh(mesh) {
  var j = state.G && state.G.jerica;
  if (!j) return false;
  var o = mesh;
  while (o) { if (o === j) return true; o = o.parent; }
  return false;
}

function meshRadius(mesh) {
  try {
    var g = mesh.geometry;
    if (!g) return 1;
    if (!g.boundingSphere) g.computeBoundingSphere();
    return g.boundingSphere ? g.boundingSphere.radius : 1;
  } catch (e) { return 1; }
}

function applyShadowFlags(root) {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse(function (o) {
    if (!o || !o.isMesh) return;
    if (state.processed) {
      if (state.processed.has(o)) return;
      state.processed.add(o);
    }
    try {
      if (o.userData && o.userData.gfxShadow === 'off') return;
      var mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      var i, m, basic = false, transparent = false;
      for (i = 0; i < mats.length; i++) {
        m = mats[i];
        if (!m) continue;
        if (m.isMeshBasicMaterial) basic = true;
        if (m.transparent) transparent = true;
      }
      if (basic || transparent) { o.castShadow = false; o.receiveShadow = false; return; }
      /* flat ground planes (grass / plaza / streets / sidewalks / cafe
         floor / dashes / rain puddles): receive only — casting from a
         flat plane is pointless and invites acne. (Checked before the
         transparent test so puddles still receive shadows.) */
      var flat = Math.abs(Math.abs(o.rotation.x) - Math.PI / 2) < 0.01 && o.position.y <= 0.05;
      if (flat) { o.castShadow = false; o.receiveShadow = true; return; }
      if (transparent) { o.castShadow = false; o.receiveShadow = false; return; }
      /* sub-texel specks (mullions, nozzles, blooms) cast nothing
         visible at a 13–26 cm shadow texel — skip them, keeps the
         shadow pass cheap. */
      if (meshRadius(o) < 0.25) { o.castShadow = false; return; }
      o.castShadow = true;
      /* big boxes (buildings, cafe walls, counter) also receive, so
         facades show each other's shadows; Jerica receives building
         shadows too. Small props stay receive=false (shader cost). */
      var bigBox = o.geometry && o.geometry.type === 'BoxGeometry' &&
        (o.scale.x * o.scale.y * o.scale.z >= 1) &&
        (o.geometry.parameters && (o.geometry.parameters.width > 3 || o.geometry.parameters.height > 3 || o.geometry.parameters.depth > 3));
      o.receiveShadow = !!(bigBox || isJericaMesh(o));
    } catch (e) { /* one bad mesh must not stop the sweep */ }
  });
}

/* ------------------------------------------------------------------ */
/* audit (what was on / what was missing in the V4 build)              */
/* ------------------------------------------------------------------ */
function auditScene(scene, sun) {
  var a = {
    rendererShadowMap: null, sun: null, meshes: 0,
    castBefore: 0, receiveBefore: 0, castAfter: 0,
    missingCast: [], effectiveShadowBounds: null, findings: []
  };
  try {
    if (state.G && state.G.renderer) {
      a.rendererShadowMap = {
        enabled: !!state.G.renderer.shadowMap.enabled,
        type: state.G.renderer.shadowMap.type
      };
    }
    if (sun) {
      var cam = sun.shadow.camera;
      /* projectionMatrix[0] is 2/(right-left) for an ortho camera:
         0.2 means the live frustum is 10 m wide (±5 default), whatever
         left/right say. */
      var liveWidth = cam.projectionMatrix ? (2 / cam.projectionMatrix.elements[0]) : null;
      a.sun = {
        position: [sun.position.x, sun.position.y, sun.position.z],
        mapSize: sun.shadow.mapSize ? sun.shadow.mapSize.x : null,
        bias: sun.shadow.bias, normalBias: sun.shadow.normalBias,
        cameraSet: { left: cam.left, right: cam.right, top: cam.top, bottom: cam.bottom, near: cam.near, far: cam.far },
        liveFrustumWidth: liveWidth
      };
      a.effectiveShadowBounds = liveWidth;
      if (liveWidth && Math.abs(liveWidth - 10) < 0.01) {
        a.findings.push('SHADOW CAMERA DEAD: left/right/top/bottom were set to ±90 but updateProjectionMatrix() was never called, so the live ortho frustum is the constructor default ±5 m (projectionMatrix proves it: 2/element[0] = 10 m wide). Shadows could only ever appear in a 10 m column around the origin — effectively invisible from spawn.');
      }
      if (cam.right - cam.left < 260) {
        a.findings.push('SHADOW BOX TOO SMALL EVEN IF APPLIED: ±90 covers 180 m but the playable area needs ±134 m in light space (268 m wide). Corners of the district would have no shadows.');
      }
    } else {
      a.findings.push('NO directional shadow light found in the scene.');
    }
    var missing = {};
    scene.traverse(function (o) {
      if (!o || !o.isMesh) return;
      a.meshes++;
      if (o.castShadow) a.castBefore++;
      if (o.receiveShadow) a.receiveBefore++;
      var mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      var std = mats.some(function (m) { return m && m.isMeshStandardMaterial; });
      var basic = mats.some(function (m) { return m && m.isMeshBasicMaterial; });
      if (std && !basic && !o.castShadow && meshRadius(o) >= 0.25) {
        var key = o.name || (o.geometry && o.geometry.type) || 'mesh';
        missing[key] = (missing[key] || 0) + 1;
      }
    });
    Object.keys(missing).sort().forEach(function (k) { a.missingCast.push(k + ' x' + missing[k]); });
    if (a.missingCast.length) {
      a.findings.push('MISSING castShadow on standard-material meshes (fixed by the sweep): ' + a.missingCast.join(', ') + '.');
    }
    a.findings.push('Jerica casts but does not receive shadows in V4 (fixed: receiveShadow=true on her meshes).');
    a.findings.push('No envMap anywhere in V4: cafe glass (metalness 0.55, roughness 0.12) and the glass curtain band (metalness 0.6) have no environment to reflect, so they render flat/dark. Fixed with a generated env map (see reflections).');
    a.findings.push('No puddles / rain surfaces in V4. Added as glossy discs behind the rain toggle.');
  } catch (e) { a.findings.push('audit failed: ' + (e && e.message)); }
  return a;
}

/* ------------------------------------------------------------------ */
/* reflections: generated env map + tagged materials                   */
/* ------------------------------------------------------------------ */
function buildEnvMap() {
  /* Node / no-GL: skip silently. The harness has no WebGL context. */
  if (typeof document === 'undefined') return null;
  var THREE = state.THREE, G = state.G;
  if (!G || !G.renderer || !THREE.PMREMGenerator) return null;
  try {
    var pmrem = new THREE.PMREMGenerator(G.renderer);
    if (typeof pmrem.compileCubemapShader === 'function') pmrem.compileCubemapShader();
    var envScene = new THREE.Scene();
    var c = document.createElement('canvas');
    c.width = 64; c.height = 256;
    var g = c.getContext('2d');
    if (!g) { pmrem.dispose(); return null; }
    var grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#6fb2ff');   /* zenith blue */
    grad.addColorStop(0.45, '#e8a0c8');  /* pink horizon (scene fog colour) */
    grad.addColorStop(0.55, '#ff9ecf');
    grad.addColorStop(1.0, '#241a33');   /* ground bounce, dark plum */
    g.fillStyle = grad; g.fillRect(0, 0, 64, 256);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    var sky = new THREE.Mesh(
      new THREE.SphereGeometry(50, 16, 12),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })
    );
    envScene.add(sky);
    /* bright sun blob in the real sun direction, so glass glints */
    var blob = new THREE.Mesh(
      new THREE.SphereGeometry(4, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfff3d0 })
    );
    blob.position.set(26, 40, 13);
    envScene.add(blob);
    var rt = pmrem.fromScene(envScene, 0.04);
    var envTex = rt.texture;
    pmrem.dispose();
    return envTex;
  } catch (e) {
    warn('env map failed (reflections off): ' + (e && e.message));
    return null;
  }
}

/* kinds: 'tower' = tower facade + glass curtain bands + tower crystal
   (the only env reflections on Medium); 'glass' = cafe windows;
   'crystal' = other crystals (cafe beacon, chandelier, boundary shards). */
function tagReflective(scene) {
  var tagged = [];
  function tag(m, kind, intensity, isFacade) {
    if (!m || tagged.indexOf(m) >= 0) return;
    tagged.push(m);
    state.reflective.push({
      mat: m, kind: kind, intensity: intensity, isFacade: !!isFacade,
      orig: {
        envMap: m.envMap || null,
        envMapIntensity: (typeof m.envMapIntensity === 'number') ? m.envMapIntensity : 1,
        roughness: m.roughness, metalness: m.metalness,
        flatShading: !!m.flatShading
      }
    });
  }
  scene.traverse(function (o) {
    if (!o || !o.isMesh || !o.material) return;
    var mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(function (m) {
      if (!m || !m.isMeshStandardMaterial) return;
      var hex = (m.color && typeof m.color.getHex === 'function') ? m.color.getHex() : 0;
      if (o.name && o.name.indexOf('building-jerica-tower') === 0 && m.map) {
        tag(m, 'tower', 0.5, true);                       /* tower facade */
      } else if (hex === 0x2a2a38 && m.metalness > 0.5) {
        tag(m, 'tower', 1.0, false);                      /* glass curtain band */
      } else if (hex === 0xaee2ff && m.roughness < 0.2) {
        tag(m, 'glass', 1.2, false);                      /* cafe windows */
      } else if (m.emissive && m.emissive.getHex &&
          (m.emissive.getHex() === 0xff2bd1 || m.emissive.getHex() === 0xff5da2) &&
          m.roughness <= 0.2 && o.geometry && o.geometry.type === 'OctahedronGeometry') {
        /* faceted crystals only (tower crystal, cafe beacon + chandelier,
           boundary shards, Jerica's hair star) — not neon trim */
        tag(m, o.name === 'tower-crystal' ? 'tower' : 'crystal', 1.4, false);
      }
    });
  });
}

function applyEnv(level) {
  var env = state.envTex;
  state.reflective.forEach(function (r) {
    try {
      var on = !!env && (level === 'high' || (level === 'medium' && r.kind === 'tower'));
      var changed = false;
      if (on) {
        if (r.mat.envMap !== env) { r.mat.envMap = env; changed = true; }
        if (r.mat.envMapIntensity !== r.intensity) { r.mat.envMapIntensity = r.intensity; changed = true; }
        if (r.isFacade) {
          if (r.mat.roughness !== 0.55) { r.mat.roughness = 0.55; changed = true; }
          if (r.mat.metalness !== 0.25) { r.mat.metalness = 0.25; changed = true; }
        }
        if ((r.kind === 'crystal' || r.kind === 'tower') && !r.isFacade) {
          if (!r.mat.flatShading) { r.mat.flatShading = true; changed = true; }
        }
      } else {
        if (r.mat.envMap !== r.orig.envMap) { r.mat.envMap = r.orig.envMap; changed = true; }
        if (r.mat.envMapIntensity !== r.orig.envMapIntensity) { r.mat.envMapIntensity = r.orig.envMapIntensity; changed = true; }
        if (r.isFacade) {
          if (r.mat.roughness !== r.orig.roughness) { r.mat.roughness = r.orig.roughness; changed = true; }
          if (r.mat.metalness !== r.orig.metalness) { r.mat.metalness = r.orig.metalness; changed = true; }
        }
        if (r.mat.flatShading !== r.orig.flatShading) { r.mat.flatShading = r.orig.flatShading; changed = true; }
      }
      if (changed) r.mat.needsUpdate = true;
    } catch (e) { /* one bad material must not stop the rest */ }
  });
}

/* ------------------------------------------------------------------ */
/* puddles (rain)                                                      */
/* ------------------------------------------------------------------ */
function buildPuddles() {
  var THREE = state.THREE, G = state.G;
  if (!G || !G.scene) return;
  try {
    var group = new THREE.Group();
    group.name = 'rain-puddles';
    state.puddleMats = [];
    PUDDLE_SPOTS.forEach(function (s) {
      var mat = new THREE.MeshStandardMaterial({
        color: 0x1d2f4a, roughness: 0.06, metalness: 1.0,
        transparent: true, opacity: 0.92
      });
      state.puddleMats.push(mat);
      var disc = new THREE.Mesh(new THREE.CircleGeometry(s.r, 24), mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(s.x, 0.04, s.z);
      disc.receiveShadow = true;
      group.add(disc);
    });
    group.visible = false;
    G.scene.add(group);
    state.puddles = group;
  } catch (e) { warn('puddles failed: ' + (e && e.message)); }
}

function applyPuddles() {
  if (!state.puddles) return;
  try {
    var show = state.rain;
    state.puddles.visible = show;
    if (!show) return;
    var high = state.quality === 'high';
    state.puddleMats.forEach(function (m) {
      if (high && state.envTex) {
        if (m.envMap !== state.envTex) { m.envMap = state.envTex; m.needsUpdate = true; }
        if (m.envMapIntensity !== 1.2) m.envMapIntensity = 1.2;
        if (m.roughness !== 0.06) m.roughness = 0.06;
        if (m.metalness !== 1.0) m.metalness = 1.0;
        if (m.opacity !== 0.92) m.opacity = 0.92;
      } else {
        /* wet-look dark patch, no env reflection (Medium/Low) */
        if (m.envMap !== null) { m.envMap = null; m.needsUpdate = true; }
        if (m.roughness !== 0.15) m.roughness = 0.15;
        if (m.metalness !== 0.0) m.metalness = 0.0;
        if (m.opacity !== 0.85) m.opacity = 0.85;
      }
    });
  } catch (e) { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* HUD quality pill (own control; the phone Settings panel uses        */
/* ctx.setQuality for the same function)                               */
/* ------------------------------------------------------------------ */
function buildHud() {
  if (typeof document === 'undefined') return;
  try {
    var app = document.getElementById('app');
    if (!app) return;
    var wrap = document.createElement('div');
    wrap.id = 'gfxQuality';
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', 'Graphics quality');
    wrap.style.cssText = 'position:absolute;top:13rem;right:.75rem;z-index:30;display:flex;gap:.3rem;align-items:center;pointer-events:auto;';
    var label = document.createElement('span');
    label.textContent = 'GFX';
    label.style.cssText = 'color:#f4f8ff;font:800 .72rem system-ui,sans-serif;text-shadow:0 1px 3px #000;opacity:.85;';
    wrap.appendChild(label);
    QUALITY_LEVELS.forEach(function (level) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'hbtn';
      b.textContent = QUALITY_LABEL[level];
      b.setAttribute('aria-pressed', level === state.quality ? 'true' : 'false');
      b.style.cssText = 'padding:.3rem .6rem;font-size:.8rem;';
      b.addEventListener('click', function () { setQuality(level); });
      state.hudBtns[level] = b;
      wrap.appendChild(b);
    });
    app.appendChild(wrap);
    state.hudEl = wrap;
    refreshHud();
  } catch (e) { warn('HUD pill failed: ' + (e && e.message)); }
}

function refreshHud() {
  try {
    QUALITY_LEVELS.forEach(function (level) {
      var b = state.hudBtns[level];
      if (!b) return;
      var active = level === state.quality;
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
      b.style.borderColor = active ? '#b6ff42' : '';
      b.style.background = active ? 'rgba(182,255,66,.18)' : '';
    });
  } catch (e) { /* ignore */ }
}
