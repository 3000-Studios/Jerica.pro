/* JERICA'S CITY V27 — PERFECTION WAVE (Boss blanket pre-approval
   2026-12-16). Kid-friendly PG, $0, procedural only, CSP self-only.
   Pure helpers (Node-tested) + one guarded init(ctx):
     1. Accessibility settings (additive save.a11y): reduce-motion
        (seeded from prefers-reduced-motion on first run), colourblind-
        safe shape+colour mission markers, big HUD text. Exposed as
        ctx.a11y {get,set,settingsRows} for Phone → Settings, same
        shape as mega.js settingsRows.
     2. Colourblind-safe markers: every mission pattern gets an
        Okabe–Ito colour AND a distinct 3D shape + text glyph, so no
        marker is identified by colour alone.
     3. Mission reward feedback copy (balance + progress + next step).
     4. Civilian idle variety + time-of-day routine depth (pure math
        consumed by peds.js / upgrade-wave.js).
     5. Sky final polish: sun/moon disc + plaza fireflies at night
        (2 draw calls, shared geometry/material, reduce-motion aware).
     6. Touch tuning constants documented in one place (values match
        the live V26 feel — audited, none clearly wrong, none changed).
   Save: additive only under save.a11y in jericas-city-save-v1. */

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }

/* ================= 1. ACCESSIBILITY SETTINGS (pure) ================= */
export var A11Y_DEFAULTS = { reduceMotion: false, markerShapes: true, bigText: false };

export function ensureA11ySave(save, prefersReducedMotion) {
  if (!save || typeof save !== 'object') save = {};
  if (!save.a11y || typeof save.a11y !== 'object') save.a11y = {};
  var a = save.a11y;
  /* First run only: honour the OS/browser preference. Once the player
     flips it in Settings the saved value wins forever. */
  if (typeof a.reduceMotion !== 'boolean') a.reduceMotion = !!prefersReducedMotion;
  if (typeof a.markerShapes !== 'boolean') a.markerShapes = A11Y_DEFAULTS.markerShapes;
  if (typeof a.bigText !== 'boolean') a.bigText = A11Y_DEFAULTS.bigText;
  return a;
}

/* WCAG 2.x relative-luminance contrast ratio for '#rrggbb' colours.
   Used by tests to pin HUD text/background pairs at >= 4.5:1. */
function luminance(hex) {
  var s = String(hex || '').replace('#', '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  var n = parseInt(s, 16);
  if (!isFinite(n)) return 0;
  function lin(c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
export function contrastRatio(fg, bg) {
  var a = luminance(fg), b = luminance(bg);
  var hi = Math.max(a, b), lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}
/* Composite an rgba() panel colour over a backdrop hex -> '#rrggbb'.
   HUD panels float over the 3D world; worst case backdrop is a white
   sign wall, so tests composite over '#ffffff'. */
export function compositeOver(r, g, b, alpha, backdropHex) {
  var s = String(backdropHex || '#ffffff').replace('#', '');
  var n = parseInt(s, 16);
  var br = (n >> 16) & 255, bg = (n >> 8) & 255, bb = n & 255;
  function mix(f, bk) { return Math.round(f * alpha + bk * (1 - alpha)); }
  function hex2(v) { return ('0' + clamp(v, 0, 255).toString(16)).slice(-2); }
  return '#' + hex2(mix(r, br)) + hex2(mix(g, bg)) + hex2(mix(b, bb));
}
/* The HUD text pairs shipped in game.css (V27 opacities). Tests assert
   every pair clears 4.5:1 even over a white wall. */
export var HUD_CONTRAST_PAIRS = [
  { name: 'objective', fg: '#ffe9f6', bg: compositeOver(8, 11, 22, 0.88, '#ffffff') },
  { name: 'objective-done', fg: '#eaffd0', bg: compositeOver(8, 11, 22, 0.88, '#ffffff') },
  { name: 'where', fg: '#cfe8ff', bg: compositeOver(8, 11, 22, 0.82, '#ffffff') },
  { name: 'hbtn', fg: '#f4f8ff', bg: compositeOver(8, 11, 22, 0.88, '#ffffff') },
  { name: 'hint', fg: '#dfe9ff', bg: compositeOver(8, 11, 22, 0.82, '#ffffff') },
  { name: 'toast', fg: '#eaffd0', bg: compositeOver(8, 11, 22, 0.9, '#ffffff') },
  { name: 'panel-note', fg: '#c3cdef', bg: '#101728' },
  { name: 'phone-note', fg: '#bcc6ea', bg: '#14142b' }
];

/* ================= 2. COLOURBLIND-SAFE MARKERS (pure) ================= */
/* Okabe–Ito palette (designed for colour-vision deficiency) + a unique
   shape and text glyph per mission pattern. Shape/glyph carry the
   meaning even if two colours look alike to a player. */
export var MARKER_STYLES = {
  goto:    { color: 0x0072b2, css: '#0072b2', shape: 'ring',    glyph: '◎', label: 'go to the ring' },
  collect: { color: 0x56b4e9, css: '#56b4e9', shape: 'diamond', glyph: '◆', label: 'collect the diamonds' },
  deliver: { color: 0xe69f00, css: '#e69f00', shape: 'square',  glyph: '■', label: 'deliver to the square' },
  escort:  { color: 0xcc79a7, css: '#cc79a7', shape: 'triangle', glyph: '▲', label: 'escort to the triangle' },
  timed:   { color: 0x009e73, css: '#009e73', shape: 'star',    glyph: '★', label: 'race the star rings' }
};
export function markerStyle(pattern) {
  return MARKER_STYLES[pattern] || MARKER_STYLES.goto;
}

/* ================= 3. MISSION REWARD FEEDBACK (pure) ================= */
/* Clearer completion feedback for all 14 missions: what you earned,
   your new balance, how far through the mission book you are, and
   where to go next. Pure copy builder; missions.js supplies facts. */
export function rewardFeedback(def, facts) {
  facts = facts || {};
  var reward = Math.max(0, num(def && def.reward, 0));
  var balance = Math.max(0, num(facts.balance, 0));
  var done = Math.max(0, Math.floor(num(facts.completed, 0)));
  var total = Math.max(done, Math.floor(num(facts.total, 14)));
  var tier = reward >= 50 ? '🌟 Super job' : reward >= 40 ? '🎉 Great job' : '✅ Nice job';
  var headline = tier + ' — "' + (def && def.title ? def.title : 'Mission') +
    '" complete! +' + reward + ' coins';
  var detail = '🪙 Balance: ' + balance + ' coins · Missions done: ' + done + '/' + total;
  if (done >= total) detail += ' · 🏆 Every mission in town — legend!';
  else if (facts.nextGiver) detail += ' · Next: talk to ' + facts.nextGiver;
  return { headline: headline, detail: detail, toast: headline + '\n' + detail };
}
/* Mid-mission progress line with a little encouragement at halfway. */
export function progressFeedback(emoji, label, count, total) {
  var c = Math.max(0, Math.floor(num(count, 0)));
  var t = Math.max(1, Math.floor(num(total, 1)));
  var line = (emoji || '⭐') + ' ' + (label || 'Found') + ' ' + c + '/' + t + '!';
  if (c > 0 && c < t && c * 2 >= t) line += ' Halfway there — keep going!';
  if (c >= t) line += ' That is all of them!';
  return line;
}

/* ================= 4. CIVILIAN ROUTINE DEPTH (pure) ================= */
/* Idle variety: deterministic per resident seed + time bucket, so a
   standing neighbour cycles look-around / stretch / phone-check /
   wave / bounce instead of one frozen idle. Returns the action and a
   0..1 envelope (ease in/out inside the bucket) for pose offsets. */
export var IDLE_ACTIONS = ['look', 'stretch', 'phone', 'wave', 'bounce', 'look'];
export var IDLE_BUCKET_S = 6;
export function idleVariety(seed, t, out) { /* out: optional scratch */
  var s = Math.max(1, Math.floor(Math.abs(num(seed, 1))));
  var bucket = Math.floor(Math.max(0, num(t, 0)) / IDLE_BUCKET_S);
  /* hash seed+bucket so neighbours don't sync up */
  var h = (s * 2654435761 + bucket * 40503) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  var action = IDLE_ACTIONS[h % IDLE_ACTIONS.length];
  var frac = (Math.max(0, num(t, 0)) % IDLE_BUCKET_S) / IDLE_BUCKET_S;
  var envelope = Math.sin(clamp(frac, 0, 1) * Math.PI); /* 0 -> 1 -> 0 */
  out = out || {};
  out.action = action; out.envelope = envelope; out.bucket = bucket;
  return out;
}
/* Apply an idle action to buildPerson pivots (additive offsets AFTER
   the gait idle pose). Guarded; unknown pivots are skipped. */
export function applyIdleVariety(pivots, idle, t, seed) {
  if (!pivots || !idle) return;
  var e = clamp(num(idle.envelope, 0), 0, 1);
  if (e <= 0.01) return;
  try {
    if (idle.action === 'stretch') {
      if (pivots.shoulderL) pivots.shoulderL.rotation.z -= 1.9 * e;
      if (pivots.shoulderR) pivots.shoulderR.rotation.z += 1.9 * e;
      if (pivots.head) pivots.head.rotation.x -= 0.18 * e;
    } else if (idle.action === 'phone') {
      if (pivots.shoulderR) pivots.shoulderR.rotation.x -= 0.85 * e;
      if (pivots.elbowR) pivots.elbowR.rotation.x -= 0.7 * e;
      if (pivots.head) pivots.head.rotation.x += 0.38 * e;
    } else if (idle.action === 'wave') {
      if (pivots.shoulderR) {
        pivots.shoulderR.rotation.z += 2.4 * e;
        pivots.shoulderR.rotation.x += Math.sin(num(t, 0) * 7 + num(seed, 0)) * 0.35 * e;
      }
    } else if (idle.action === 'bounce') {
      if (pivots.hips) pivots.hips.position.y += Math.abs(Math.sin(num(t, 0) * 5 + num(seed, 0))) * 0.045 * e;
      if (pivots.shoulderL) pivots.shoulderL.rotation.x += Math.sin(num(t, 0) * 5 + num(seed, 0)) * 0.3 * e;
      if (pivots.shoulderR) pivots.shoulderR.rotation.x -= Math.sin(num(t, 0) * 5 + num(seed, 0)) * 0.3 * e;
    } else { /* look */
      if (pivots.head) pivots.head.rotation.y += Math.sin(num(t, 0) * 0.55 + num(seed, 0) * 1.7) * 0.45 * e;
    }
  } catch (err) { /* cosmetic only */ }
}
/* Time-of-day routine depth for the wave civilians. dayT is the
   graphics day cycle (0 night .. 0.5 midday .. 1 night). Returns
   multipliers: joggers hurry in the morning, beachcombers linger at
   midday, everyone slows + pauses longer at night. */
export function routineSchedule(routine, dayT, out) { /* out: optional scratch, no alloc */
  var x = ((num(dayT, 0.32) % 1) + 1) % 1;
  var day = clamp(Math.sin(x * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5, 0, 1);
  var morning = clamp(1 - Math.abs(x - 0.3) / 0.14, 0, 1);
  var midday = clamp(1 - Math.abs(x - 0.5) / 0.16, 0, 1);
  var speedMult = 0.82 + day * 0.18;      /* night stroll .. day pace */
  var pauseMult = 1.5 - day * 0.5;        /* longer pauses at night */
  if (routine === 'jogger') speedMult *= 1 + morning * 0.22;
  if (routine === 'beachcomber') pauseMult *= 1 + midday * 0.9;
  if (routine === 'shopper') pauseMult *= 1 + midday * 0.5;
  if (routine === 'stroller') speedMult *= 1 - midday * 0.12; /* siesta shuffle */
  out = out || {};
  out.speedMult = speedMult; out.pauseMult = pauseMult; out.day = day;
  return out;
}
/* Resident corner pauses (peds.js): deterministic per seed+lap+corner
   so the same neighbour sometimes stops to look around at a corner
   instead of marching the loop forever. ~1 in 3 corners, 2–4.5 s. */
export function cornerPause(seed, lap, corner) {
  var h = (Math.floor(Math.abs(num(seed, 1))) * 2246822519 +
           Math.floor(Math.abs(num(lap, 0))) * 3266489917 +
           Math.floor(Math.abs(num(corner, 0))) * 668265263) >>> 0;
  h = (h ^ (h >> 15)) >>> 0;
  if (h % 3 !== 0) return 0;
  return 2 + (h % 100) / 100 * 2.5;
}

/* ================= 5. PERF HELPERS (pure) ================= */
/* Beyond this range a pedestrian's gait pose is invisible (a few px),
   so peds/upgrade skip pose+blink work. Movement always continues. */
export var POSE_CULL_DIST = 90;
export function shouldPose(distSq) {
  return num(distSq, 0) <= POSE_CULL_DIST * POSE_CULL_DIST;
}

/* ================= 6. TOUCH TUNING (documented, unchanged) ================= */
/* V27 audit: every value below was checked against the live code and
   none is clearly wrong, so the V26 feel ships untouched. This table
   is the single reference for future tuning:
     stickDeadzone 0.09   upgrade-wave init -> input.config (thumb rest)
     joyCurve      0.82   jadon-touch magnitude exponent (lively mid)
     sprintAt      0.88   raw push fraction that starts sprinting
     hitHaloPx     7      .tbtn::after invisible tap halo (game.css)
     lookSensSteps        phone Settings cycle (controls.js clamps)
     btnScaleSteps        Small 0.85 / Comfy 1 / Big 1.2
   Portrait keeps the tiny bottom strip + halo (Boss playtest design);
   minimum 44px targets apply to HUD/menu buttons (game.css V27). */
export var TOUCH_TUNING = {
  stickDeadzone: 0.09,
  joyCurve: 0.82,
  sprintAt: 0.88,
  hitHaloPx: 7,
  lookSensSteps: [0.5, 0.75, 1, 1.25, 1.5, 2],
  btnScaleSteps: [0.85, 1, 1.2]
};

/* ================= LIVE INIT ================= */
export function init(ctx) {
  try {
    if (!ctx || !ctx.G) return null;
    var G = ctx.G;
    var save = ctx.save || {};
    var prefersRM = false;
    try {
      prefersRM = !!(typeof window !== 'undefined' && window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { prefersRM = false; }
    var a11y = ensureA11ySave(save, prefersRM);

    function applyBodyClasses() {
      try {
        if (typeof document === 'undefined' || !document.body) return;
        document.body.classList.toggle('reduce-motion', !!a11y.reduceMotion);
        document.body.classList.toggle('big-text', !!a11y.bigText);
      } catch (e) { /* DOM optional */ }
    }
    applyBodyClasses();

    var _cache = { reduceMotion: !!a11y.reduceMotion, markerShapes: !!a11y.markerShapes,
                   bigText: !!a11y.bigText };
    var api = {
      /* Cached object, mutated by set() — safe to read every frame. */
      get: function () { return _cache; },
      set: function (patch) {
        if (!patch || typeof patch !== 'object') return api.get();
        ['reduceMotion', 'markerShapes', 'bigText'].forEach(function (k) {
          if (typeof patch[k] === 'boolean') a11y[k] = patch[k];
        });
        _cache.reduceMotion = !!a11y.reduceMotion;
        _cache.markerShapes = !!a11y.markerShapes;
        _cache.bigText = !!a11y.bigText;
        applyBodyClasses();
        try { if (ctx.persist) ctx.persist(); } catch (e) {}
        return api.get();
      },
      /* Phone → Settings rows (same contract as mega.settingsRows). */
      settingsRows: function () {
        return [
          { id: 'a11y-reduce-motion', label: '🐢 Reduce motion',
            value: a11y.reduceMotion ? 'ON' : 'OFF',
            hint: 'Calms clouds, birds, marker bobbing and screen animation.',
            onToggle: function () {
              api.set({ reduceMotion: !a11y.reduceMotion });
              return 'Reduce motion ' + (a11y.reduceMotion ? 'ON' : 'OFF');
            } },
          { id: 'a11y-marker-shapes', label: '◆ Mission marker shapes',
            value: a11y.markerShapes ? 'ON' : 'OFF',
            hint: 'Each mission type gets its own shape, not just a colour.',
            onToggle: function () {
              api.set({ markerShapes: !a11y.markerShapes });
              return 'Marker shapes ' + (a11y.markerShapes ? 'ON' : 'OFF');
            } },
          { id: 'a11y-big-text', label: '🔠 Big HUD text',
            value: a11y.bigText ? 'ON' : 'OFF',
            hint: 'Larger objective, hint and toast text.',
            onToggle: function () {
              api.set({ bigText: !a11y.bigText });
              return 'Big HUD text ' + (a11y.bigText ? 'ON' : 'OFF');
            } }
        ];
      }
    };
    ctx.a11y = api;
    if (ctx.modules && typeof ctx.modules === 'object') ctx.modules.perfection = api;

    /* ---- sky final polish: sun/moon disc + plaza fireflies ----
       Two draw calls total; shared geometry/material; positions are
       procedural and follow the existing day cycle. Reduce-motion
       freezes firefly drift (they still glow). */
    var T = ctx.THREE, scene = G.scene;
    if (T && scene) {
      var discMat = new T.MeshBasicMaterial({ color: 0xffdf6b, fog: false,
        transparent: true, opacity: 0.95, depthWrite: false });
      var disc = new T.Mesh(new T.CircleGeometry(26, 24), discMat);
      disc.name = 'perfection-sunmoon';
      scene.add(disc);
      var haloMat = new T.MeshBasicMaterial({ color: 0xffdf6b, fog: false,
        transparent: true, opacity: 0.18, depthWrite: false });
      var halo = new T.Mesh(new T.CircleGeometry(44, 24), haloMat);
      halo.name = 'perfection-sunmoon-halo';
      scene.add(halo);

      var FLY_COUNT = 60;
      var flyPos = new Float32Array(FLY_COUNT * 3);
      var flySeed = new Float32Array(FLY_COUNT);
      for (var i = 0; i < FLY_COUNT; i++) {
        var ang = i * 2.399963; /* golden angle spread, deterministic */
        var rad = 8 + (i % 9) * 4.2;
        flyPos[i * 3] = Math.cos(ang) * rad;
        flyPos[i * 3 + 1] = 0.8 + (i % 5) * 0.55;
        flyPos[i * 3 + 2] = 18 + Math.sin(ang) * rad * 0.8;
        flySeed[i] = i * 1.618;
      }
      var flyGeo = new T.BufferGeometry();
      flyGeo.setAttribute('position', new T.BufferAttribute(flyPos, 3));
      var flyMat = new T.PointsMaterial({ color: 0xd8ff9a, size: 0.32,
        transparent: true, opacity: 0, depthWrite: false });
      var flies = new T.Points(flyGeo, flyMat);
      flies.name = 'perfection-fireflies';
      flies.frustumCulled = false;
      scene.add(flies);
      var flyBase = flyPos.slice();

      var skyT = 0, acc = 1; /* throttle palette work to ~4 Hz */
      function step(dt, t) {
        acc += dt;
        var dayT = 0.32;
        try {
          if (ctx.graphics && ctx.graphics.getDayTime) dayT = ctx.graphics.getDayTime();
        } catch (e) { /* default */ }
        var x = ((dayT % 1) + 1) % 1;
        var day = clamp(Math.sin(x * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5, 0, 1);
        if (acc >= 0.25) {
          acc = 0;
          /* sun arcs east->west by day; moon takes the night shift */
          var isDay = day > 0.12;
          var arc = isDay ? clamp((x - 0.25) / 0.5, 0, 1) : clamp(((x + 0.25) % 1) / 0.5, 0, 1);
          var az = Math.PI * (0.15 + arc * 0.7);
          var el = Math.sin(arc * Math.PI) * 0.85 + 0.12;
          var cam = G.camera;
          var cx = cam ? cam.position.x : 0, cz = cam ? cam.position.z : 0;
          disc.position.set(cx + Math.cos(az) * 640, el * 420, cz - Math.sin(az) * 640);
          halo.position.copy(disc.position);
          if (cam) { disc.lookAt(cam.position); halo.lookAt(cam.position); }
          discMat.color.setHex(isDay ? 0xffdf6b : 0xe8ecff);
          haloMat.color.setHex(isDay ? 0xffc46b : 0x8ea2ff);
          discMat.opacity = 0.35 + day * 0.6;
          haloMat.opacity = 0.06 + day * 0.14;
          flyMat.opacity = clamp(1 - day * 1.7, 0, 1) * 0.9;
        }
        if (flyMat.opacity > 0.02 && !a11y.reduceMotion) {
          skyT += dt;
          for (var j = 0; j < FLY_COUNT; j++) {
            flyPos[j * 3] = flyBase[j * 3] + Math.sin(skyT * 0.7 + flySeed[j]) * 1.6;
            flyPos[j * 3 + 1] = flyBase[j * 3 + 1] + Math.sin(skyT * 1.3 + flySeed[j] * 2) * 0.35;
            flyPos[j * 3 + 2] = flyBase[j * 3 + 2] + Math.cos(skyT * 0.55 + flySeed[j]) * 1.6;
          }
          flyGeo.attributes.position.needsUpdate = true;
        }
      }
      if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
      api.update = step;
      api.sky = { disc: disc, flies: flies };
    }
    return api;
  } catch (err) {
    try { console.warn('[perfection] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return null;
  }
}
export default { init: init };
