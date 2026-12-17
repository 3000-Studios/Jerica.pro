/* JERICA'S CITY — JC-OVERHAUL T3: CoD-class PAINTBALL weapons + ADS.
   Four paintball weapons (PG splats only — everything here is paint):
   the all-round Paintball Marker, the close-range Splat Shotty, the
   quick Pocket Pistol and the scoped Longshot Sniper. One shared ammo
   pool (save.paintballs — DAD refills it) feeds per-weapon magazines
   (save.weapons.mags): firing draws from the current mag, reloading
   moves paint from the pool into the mag. Total ammo in the world
   NEVER grows inside this module — the first-init load of the Marker
   is drawn out of the pool, and reloadTransfer conserves mag+pool.

   Pure table + helpers are exported for node --test (no DOM / THREE
   at import time, exactly like abilities.js). init(ctx) wires the
   live behaviour:
   - ctx.weapons.tryShot() is called by dad.js fire() once per trigger
     pull; it vetoes (null) while swapping / reloading / empty and
     otherwise spends one mag round and returns the shot params.
   - Swap: input slotNext edge (pad RB / touch SWAP / mouse wheel)
     cycles, input slot 0/1/2 picks Marker/Shotty/Pistol, Digit4 picks
     the Sniper. A swap takes 0.25 s (shots vetoed meanwhile).
   - Reload: input reload edge (R / pad X-hold / touch LOAD) or auto
     on empty; takes the weapon's reloadTime, then reloadTransfer.
   - ADS: while aimHeld (LT / right mouse / touch AIM) and not
     driving, this module's registered update runs AFTER the core
     step() positioned the orbit camera and overrides it for the
     frame: camera at Jerica's head, looking along the cam yaw/pitch
     forward, FOV narrowed by the weapon's zoom, reticle (or the
     Sniper's scope overlay) shown, and a first-person viewmodel of
     the current weapon centred under the reticle. A world model of
     the current weapon rides in Jerica's hands in third person.
   Self-contained: THREE comes from ctx, every DOM/THREE touch is
   guarded, init never throws. $0. */

export var WEAPONS = [
  { id: 'marker', name: 'Paintball Marker', pellets: 1, spreadHip: 0.035, spreadAds: 0.008, range: 38, interval: 0.18, magSize: 20, reloadTime: 1.1, projSpeed: 34, projGravity: 10, auto: true, zoom: 1.6, splatR: 0.22, scope: false, color: '#ff2d78' },
  { id: 'shotgun', name: 'Splat Shotty', pellets: 8, spreadHip: 0.11, spreadAds: 0.07, range: 16, interval: 0.85, magSize: 6, reloadTime: 2.2, projSpeed: 26, projGravity: 12, auto: false, zoom: 1.3, splatR: 0.13, scope: false, color: '#ff7a1a' },
  { id: 'pistol', name: 'Pocket Pistol', pellets: 1, spreadHip: 0.028, spreadAds: 0.010, range: 26, interval: 0.28, magSize: 10, reloadTime: 0.8, projSpeed: 36, projGravity: 9, auto: false, zoom: 1.5, splatR: 0.18, scope: false, color: '#2d9bff' },
  { id: 'sniper', name: 'Longshot Sniper', pellets: 1, spreadHip: 0.06, spreadAds: 0.0012, range: 90, interval: 1.15, magSize: 5, reloadTime: 2.4, projSpeed: 70, projGravity: 4, auto: false, zoom: 4, splatR: 0.3, scope: true, color: '#9d4dff' }
];

export function weaponById(id) {
  for (var i = 0; i < WEAPONS.length; i++) if (WEAPONS[i].id === id) return WEAPONS[i];
  return WEAPONS[0];
}

/* Cone half-angle (radians) for a shot: aiming down sights is always
   the tighter cone. */
export function effectiveSpread(weapon, ads) {
  if (!weapon) return 0;
  return ads ? weapon.spreadAds : weapon.spreadHip;
}

/* Worst-case sideways deviation (metres) of a pellet at dist: the
   cone half-angle projected out to that range. */
export function deviationAtRange(weapon, ads, dist) {
  var d = (typeof dist === 'number' && isFinite(dist) && dist > 0) ? dist : 0;
  return Math.tan(effectiveSpread(weapon, ads)) * d;
}

/* Move rounds from the shared pool into a magazine. Pure + total:
   mag + pool is conserved (a reload can never create paint). */
export function reloadTransfer(mag, magSize, pool) {
  var m = Math.max(0, Math.floor(mag) || 0);
  var size = Math.max(0, Math.floor(magSize) || 0);
  var p = Math.max(0, Math.floor(pool) || 0);
  var moved = Math.min(Math.max(0, size - m), p);
  return { mag: m + moved, pool: p - moved, moved: moved };
}

/* Next weapon in swap order, wrapping at the end of the table. */
export function nextWeaponId(id) {
  for (var i = 0; i < WEAPONS.length; i++) {
    if (WEAPONS[i].id === id) return WEAPONS[(i + 1) % WEAPONS.length].id;
  }
  return WEAPONS[0].id;
}

var SWAP_TIME = 0.25;      /* seconds a weapon swap takes (no firing) */
var HEAD_HEIGHT = 1.42;    /* ADS camera height above the player's feet */

function noopApi() {
  return {
    tryShot: function () { return null; },
    magOf: function () { return 0; },
    currentId: function () { return 'marker'; },
    isAds: function () { return false; },
    state: function () {
      return { current: 'marker', mag: 0, pool: 0, reloading: false,
               reloadT: 0, swapT: 0, swapCount: 0, reloadCount: 0, ads: false };
    }
  };
}

/* Shared weapon model builder (world model, ADS viewmodel, and the
   FPS module's viewmodel all use the same silhouettes). */
export function buildWeaponModel(T, w, scale) {
  var g = new T.Group();
  function mat(color, rough) {
    return new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.55 : rough, metalness: 0.15 });
  }
  function box(bw, bh, bd, color, x, y, z) {
    var m = new T.Mesh(new T.BoxGeometry(bw, bh, bd), mat(color));
    m.position.set(x, y, z); g.add(m); return m;
  }
  function barrel(len, r, x, y, z) {
    var m = new T.Mesh(new T.CylinderGeometry(r, r, len, 10), mat('#23232e', 0.4));
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); g.add(m); return m;
  }
  var accent = w.color, body = '#2b2f3a';
  if (w.id === 'shotgun') {
    box(0.09, 0.11, 0.42, body, 0, 0, -0.08);
    barrel(0.44, 0.026, -0.028, 0.028, -0.48);
    barrel(0.44, 0.026, 0.028, 0.028, -0.48);
    box(0.07, 0.06, 0.16, accent, 0, -0.055, -0.34);
    box(0.012, 0.05, 0.012, accent, 0, 0.085, -0.66);
  } else if (w.id === 'pistol') {
    box(0.06, 0.09, 0.24, body, 0, 0, -0.05);
    barrel(0.2, 0.02, 0, 0.03, -0.26);
    box(0.05, 0.12, 0.07, accent, 0, -0.09, 0.03);
    box(0.01, 0.04, 0.01, accent, 0, 0.065, -0.34);
  } else if (w.id === 'sniper') {
    box(0.07, 0.09, 0.5, body, 0, 0, -0.05);
    barrel(0.62, 0.016, 0, 0.02, -0.72);
    var scope = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 0.2, 10), mat(accent, 0.35));
    scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.085, -0.12); g.add(scope);
    box(0.05, 0.14, 0.06, body, 0, -0.1, 0.12);
    box(0.012, 0.045, 0.012, accent, 0, 0.055, -1.0);
  } else {
    box(0.08, 0.1, 0.36, body, 0, 0, -0.06);
    barrel(0.36, 0.02, 0, 0.025, -0.4);
    var hop = new T.Mesh(new T.SphereGeometry(0.055, 10, 8), mat(accent, 0.6));
    hop.position.set(0, 0.1, -0.12); g.add(hop);
    box(0.055, 0.11, 0.06, accent, 0, -0.09, 0.02);
    box(0.011, 0.045, 0.011, accent, 0, 0.07, -0.55);
  }
  g.scale.setScalar(scale || 1);
  return g;
}

export function init(ctx) {
  try {
    if (!ctx || !ctx.G || !ctx.save) { console.warn('[weapons] no ctx/G/save — weapons disabled, legacy dad firing kept'); return noopApi(); }
    var G = ctx.G;
    var save = ctx.save;
    var T = ctx.THREE || null;

    /* ---- save.weapons: additive, self-created on first init ----
       ECONOMY RULE: creating the save block must not grow the total
       ammo in the world. Every mag starts at 0 except the Marker,
       which is loaded by DRAWING rounds out of the shared pool. */
    if (!save.weapons || typeof save.weapons !== 'object') {
      var pool0 = (typeof save.paintballs === 'number' && isFinite(save.paintballs)) ? Math.max(0, Math.floor(save.paintballs)) : 0;
      var mags0 = {};
      WEAPONS.forEach(function (w) { mags0[w.id] = 0; });
      mags0.marker = Math.min(weaponById('marker').magSize, pool0);
      save.paintballs = pool0 - mags0.marker;
      save.weapons = { current: 'marker', mags: mags0 };
      persist();
    }
    if (!save.weapons.mags || typeof save.weapons.mags !== 'object') save.weapons.mags = {};
    WEAPONS.forEach(function (w) {
      var m = save.weapons.mags[w.id];
      if (typeof m !== 'number' || !isFinite(m) || m < 0) m = 0;
      save.weapons.mags[w.id] = Math.min(w.magSize, Math.floor(m));
    });
    if (!weaponById(save.weapons.current) || WEAPONS.indexOf(weaponById(save.weapons.current)) < 0) save.weapons.current = 'marker';
    /* weaponById falls back to WEAPONS[0] for unknown ids — verify the
       saved id really exists, not just that the fallback resolved. */
    var known = false;
    WEAPONS.forEach(function (w) { if (w.id === save.weapons.current) known = true; });
    if (!known) save.weapons.current = 'marker';

    var S = {
      current: save.weapons.current,
      swapT: 0,
      reloading: false,
      reloadT: 0,
      ads: false, swapCount: 0, reloadCount: 0,
      fov: (G.camera && typeof G.camera.fov === 'number') ? G.camera.fov : 64,
      lastChip: ''
    };
    var baseFov = S.fov; /* camera creation FOV in jerica-game.js (64) */

    function persist() { try { if (typeof ctx.persist === 'function') ctx.persist(); } catch (e) { /* ignore */ } }
    function say(msg, ms) { try { if (typeof ctx.toast === 'function') ctx.toast(msg, ms); } catch (e) { /* ignore */ } }
    function click() { try { if (ctx.audio && typeof ctx.audio.play === 'function') ctx.audio.play('ui'); } catch (e) { /* audio is best-effort */ } }
    function current() { return weaponById(S.current); }
    function magOf(id) {
      var m = save.weapons.mags[id || S.current];
      return (typeof m === 'number' && isFinite(m)) ? m : 0;
    }
    function pool() {
      return (typeof save.paintballs === 'number' && isFinite(save.paintballs)) ? Math.max(0, Math.floor(save.paintballs)) : 0;
    }
    function inputState() { return (G.input && G.input.state) ? G.input.state : null; }
    function driving() {
      try { if (G.input && G.input.mode === 'drive') return true; } catch (e) { /* ignore */ }
      try {
        var jeep = ctx.modules && ctx.modules.jeep;
        if (jeep && jeep.state && jeep.state.driving) return true;
      } catch (e) { /* ignore */ }
      return false;
    }
    function adsNow() {
      var st = inputState();
      /* MEGA CoD ADS: hold (default) or toggle (mega settings row). */
      var aim = (ctx.mega && ctx.mega.adsToggle) ? ctx.mega.adsOn() : !!(st && st.aimHeld);
      return aim && !driving() && !G.cutsceneLock;
    }

    /* ---- reload ---- */
    function startReload() {
      if (S.reloading || S.swapT > 0) return false;
      var w = current();
      if (magOf(w.id) >= w.magSize) return false;
      if (pool() <= 0) { say('Out of paint! DAD brings more every visit 🎨'); return false; }
      S.reloading = true;
      S.reloadCount++;
      S.reloadT = w.reloadTime;
      say('Reloading…');
      click();
      return true;
    }
    function finishReload() {
      S.reloading = false; S.reloadT = 0;
      var w = current();
      var res = reloadTransfer(magOf(w.id), w.magSize, pool());
      save.weapons.mags[w.id] = res.mag;
      save.paintballs = res.pool;
      if (res.moved > 0) { say('Loaded!'); click(); }
      persist();
    }

    /* ---- swap ---- */
    function doSwap(id) {
      if (!id || id === S.current) return false;
      var knownId = false;
      WEAPONS.forEach(function (w) { if (w.id === id) knownId = true; });
      if (!knownId) return false;
      S.current = id;
      save.weapons.current = id;
      S.swapT = SWAP_TIME;
      S.swapCount++;
      S.reloading = false; S.reloadT = 0; /* a swap cancels a reload */
      say('🔫 ' + current().name);
      click();
      persist();
      refreshModels();
      return true;
    }

    /* ---- the shot gate dad.js fire() calls once per trigger pull ---- */
    function tryShot() {
      if (S.swapT > 0 || S.reloading) return null;
      var w = current();
      if (magOf(w.id) <= 0) { startReload(); return null; }
      save.weapons.mags[w.id] = magOf(w.id) - 1;
      return {
        id: w.id, name: w.name, magAfter: magOf(w.id), pool: pool(),
        interval: w.interval,
        pellets: w.pellets,
        spread: effectiveSpread(w, adsNow()),
        speed: w.projSpeed,
        gravity: w.projGravity,
        range: w.range,
        splatR: w.splatR
      };
    }

    /* ---- DOM: HUD chip + reticle + scope overlay ---- */
    var hasDom = typeof document !== 'undefined' && document && document.createElement;
    var chipEl = null, reticleEl = null, scopeEl = null;
    if (hasDom) {
      try {
        chipEl = document.createElement('div');
        chipEl.id = 'wxChip';
        chipEl.setAttribute('aria-live', 'polite');
        var main = document.createElement('div');
        main.className = 'wxChip__main';
        var hint = document.createElement('div');
        hint.className = 'wxChip__hint';
        hint.textContent = 'LT/RT/RB equip · R reload · J/K holster';
        chipEl.appendChild(main);
        chipEl.appendChild(hint);
        chipEl._main = main;
        var hud = document.getElementById('hud');
        if (hud) hud.appendChild(chipEl);
        else chipEl = null;
      } catch (e) { chipEl = null; }
      try {
        var app = document.getElementById('app');
        if (app) {
          reticleEl = document.createElement('div');
          reticleEl.id = 'wxReticle';
          reticleEl.setAttribute('aria-hidden', 'true');
          reticleEl.style.display = 'none';
          var dot = document.createElement('span');
          dot.className = 'wxReticle__dot';
          reticleEl.appendChild(dot);
          app.appendChild(reticleEl);
          scopeEl = document.createElement('div');
          scopeEl.id = 'wxScope';
          scopeEl.setAttribute('aria-hidden', 'true');
          scopeEl.style.display = 'none';
          app.appendChild(scopeEl);
        }
      } catch (e) { reticleEl = null; scopeEl = null; }
    }
    function refreshChip() {
      if (!chipEl) return;
      var w = current();
      var txt = '🔫 ' + w.name + ' · mag ' + magOf(w.id) + ' · 🎨 pool ' + pool();
      if (S.reloading) txt += ' · reloading…';
      else if (S.swapT > 0) txt += ' · swapping…';
      if (txt !== S.lastChip) { S.lastChip = txt; chipEl._main.textContent = txt; }
    }

    /* ---- 3D: viewmodel (camera-attached, ADS only) + world model ----
       One simple box/cylinder build per weapon, distinct silhouette +
       accent colour each. All guarded: a model failure must never
       break the module. */
    var vmRoot = null, worldRoot = null, vmById = {}, worldById = {};
    function buildModel(w, scale) { return buildWeaponModel(T, w, scale); }
    function refreshModels() {
      WEAPONS.forEach(function (w) {
        if (vmById[w.id]) vmById[w.id].visible = (w.id === S.current);
        if (worldById[w.id]) worldById[w.id].visible = (w.id === S.current);
      });
    }
    if (T && G.camera && G.scene) {
      try {
        vmRoot = new T.Group(); vmRoot.name = 'wxViewmodel';
        WEAPONS.forEach(function (w) {
          var m = buildModel(w, 1);
          m.visible = false; vmById[w.id] = m; vmRoot.add(m);
        });
        vmRoot.position.set(0.26, -0.22, -0.5); /* hip pose (only shown in ADS, recentred there) */
        vmRoot.visible = false;
        if (!G.camera.parent) G.scene.add(G.camera); /* required for camera children to render */
        G.camera.add(vmRoot);
      } catch (e) { vmRoot = null; vmById = {}; }
      try {
        if (G.jerica) {
          worldRoot = new T.Group(); worldRoot.name = 'wxWorldModel';
          WEAPONS.forEach(function (w) {
            var m = buildModel(w, 0.85); /* V31: was 1.35 — tip sat ~0.92 m ahead of her centre, straight through facades she stopped 0.35 m from */
            m.visible = false; worldById[w.id] = m; worldRoot.add(m);
          });
          /* V31 (landscape retest 2026-12-16): the world model was fixed
             to the avatar ROOT at (0.34,1.02,0.18), so it floated beside
             her body/head, detached from her swinging hand, and poked
             through walls. Parent it to the handR pivot (same anchor
             phone.js uses) so it rides her hand; barrel angled
             down-forward (rotation.x) so its forward reach
             (~0.47 m tip x cos(0.9) = 0.29 m) stays inside the 0.35 m
             collider radius. Fallback keeps the root anchor, lowered
             and pulled back, if the rig has no hand pivot. */
          var handR = (G.pivots && G.pivots.handR) || null;
          if (handR) {
            handR.add(worldRoot);
            worldRoot.position.set(0, -0.03, 0.04);
          } else {
            G.jerica.add(worldRoot);
            worldRoot.position.set(0.3, 0.78, 0.02);
          }
          worldRoot.rotation.set(0.9, Math.PI, 0); /* barrels built along -Z; PI flips to her facing (+Z), x pitches the muzzle down-forward */
        }
      } catch (e) { worldRoot = null; worldById = {}; }
      refreshModels();
    }

    /* ---- Digit4 = Sniper (the input lib's slots only cover 1-3) ---- */
    if (typeof window !== 'undefined' && window && window.addEventListener) {
      try {
        window.addEventListener('keydown', function (ev) {
          try {
            if (!ev || ev.code !== 'Digit4') return;
            var tgt = ev.target;
            if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) return;
            doSwap('sniper');
          } catch (e) { /* ignore */ }
        });
      } catch (e) { /* ignore */ }
    }

    /* ---- per-frame update: timers, input edges, ADS camera ---- */
    function update(dt) {
      if (!dt || !(dt > 0)) dt = 0.016;
      if (dt > 0.1) dt = 0.1;
      if (S.swapT > 0) S.swapT -= dt;
      if (S.reloading) {
        S.reloadT -= dt;
        if (S.reloadT <= 0) finishReload();
      }
      var st = inputState();
      var drv = driving();
      if (st && !drv) {
        if (st.slotNext) { st.slotNext = false; doSwap(nextWeaponId(S.current)); }
        else if (typeof st.slot === 'number' && st.slot >= 0 && st.slot <= 2) {
          var slotId = WEAPONS[st.slot].id;
          st.slot = -1;
          doSwap(slotId);
        }
        if (st.reload) { st.reload = false; startReload(); }
      }

      /* ADS: this update runs after the core positioned the orbit
         camera for the frame, so overriding it here wins the frame. */
      var wantAds = adsNow();
      S.ads = wantAds;
      var w = current();
      try {
        G.adsActive = wantAds;
        if (wantAds) G.adsWeapon = S.current; else delete G.adsWeapon;
      } catch (e) { /* ignore */ }
      var cam = G.camera;
      if (cam) {
        var _bf = (cam.userData && cam.userData.baseFov) || baseFov; /* V29 responsive portrait FOV */
        var targetFov = wantAds ? _bf / w.zoom : _bf;
        S.fov += (targetFov - S.fov) * Math.min(1, dt * 10);
        if (Math.abs(targetFov - S.fov) < 0.01) S.fov = targetFov;
        if (Math.abs(cam.fov - S.fov) > 0.01) {
          cam.fov = S.fov;
          try { cam.updateProjectionMatrix(); } catch (e) { /* ignore */ }
        }
        if (wantAds && G.player && G.cam) {
          try {
            var p = G.player;
            var headY = (p.y || 0) + HEAD_HEIGHT;
            /* Look direction from cameraDesired()'s convention: the
               orbit camera sits at target - forward*dist with
               forward = (sin yaw * cos pitch, -sin pitch,
               cos yaw * cos pitch) — so that forward IS the view
               direction the player is aiming along. */
            var cp = Math.cos(G.cam.pitch);
            var lx = Math.sin(G.cam.yaw) * cp;
            var ly = -Math.sin(G.cam.pitch);
            var lz = Math.cos(G.cam.yaw) * cp;
            cam.position.set(p.x, headY, p.z);
            cam.lookAt(p.x + lx, headY + ly, p.z + lz);
          } catch (e) { /* camera override is best-effort */ }
        }
      }
      /* V31: world model hidden while ADS (the camera-attached
         viewmodel replaces it; leaving both on showed a second gun
         floating left of her head in first person). Near a wall ahead,
         pitch the muzzle further down so the barrel cannot clip the
         facade she is pressed against. */
      if (worldRoot) {
        try {
          worldRoot.visible = !wantAds;
          var pitchDown = 0.9;
          if (!wantAds && G.player && G.colliders) {
            var hd = G.player.heading || 0;
            var tx = G.player.x + Math.sin(hd) * 0.55;
            var tz = G.player.z + Math.cos(hd) * 0.55;
            for (var ci = 0; ci < G.colliders.length; ci++) {
              var cc = G.colliders[ci];
              if (tx > cc.minX - 0.05 && tx < cc.maxX + 0.05 && tz > cc.minZ - 0.05 && tz < cc.maxZ + 0.05) { pitchDown = 1.45; break; }
            }
          }
          worldRoot.rotation.x += (pitchDown - worldRoot.rotation.x) * Math.min(1, dt * 12);
        } catch (e) { /* gun pose is cosmetic */ }
      }
      /* viewmodel: visible ONLY while aiming, sight post centred */
      if (vmRoot) {
        try {
          vmRoot.visible = wantAds;
          if (wantAds) vmRoot.position.set(0, -0.145, -0.45);
          else vmRoot.position.set(0.26, -0.22, -0.5);
        } catch (e) { /* ignore */ }
      }
      /* overlays: scope for the Sniper, plain reticle otherwise;
         JS gate on top of the clean-mode CSS (belt and braces) */
      var clean = false;
      try { clean = (G.hudMode === 'clean'); } catch (e) { /* ignore */ }
      var showScope = wantAds && !clean && !!w.scope;
      var showReticle = wantAds && !clean && !w.scope;
      if (reticleEl) reticleEl.style.display = showReticle ? 'block' : 'none';
      if (scopeEl) scopeEl.style.display = showScope ? 'block' : 'none';
      refreshChip();
    }
    if (typeof ctx.registerUpdate === 'function') {
      try { ctx.registerUpdate(update); } catch (e) { /* hook optional */ }
    }
    refreshChip();

    var api = {
      tryShot: tryShot,
      magOf: magOf,
      poolOf: pool,
      currentId: function () { return S.current; },
      isAds: function () { return S.ads; },
      isReloading: function () { return S.reloading; },
      isSwapping: function () { return S.swapT > 0; },
      state: function () {
        return {
          current: S.current, mag: magOf(S.current), pool: pool(),
          reloading: S.reloading, reloadT: Math.max(0, S.reloadT),
          swapT: Math.max(0, S.swapT), swapCount: S.swapCount,
          reloadCount: S.reloadCount, ads: S.ads
        };
      },
      update: update
    };
    ctx.weapons = api;
    return api;
  } catch (err) {
    try { console.warn('[weapons] init failed soft:', err && err.message ? err.message : err); } catch (e) { /* ignore */ }
    return noopApi();
  }
}
