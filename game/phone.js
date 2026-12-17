/* ============================================================================
   phone.js — JERICA'S CITY V12 (JC-P3-06) — PHONE MENU
   ----------------------------------------------------------------------------
   Jerica's menu lives on a cellphone popup. Tab (or the 📱 HUD button) plays
   a short pull-out animation (right arm raises, phone mesh appears in her
   hand) and opens the phone screen: Map, Inventory, Shop, Customize,
   Settings, Music. The world keeps running while the phone is open; the
   phone is modal for input only.

   OPEN KEY: Tab. (M was left free; Escape already opens the base help
   panel, so Tab was picked to avoid fighting it. See NOTES.md.)

   Contract: ~/workspace/jerica-city/ledger/round3/p3-06/CONTRACT.md
   Base game (read-only): polish/push/game/jerica-game.js (V4).
   - Never throws from init(); Node-safe (every document/window/THREE
     access is guarded); `node --check` must pass.
   - Does NOT edit base files, boot, entry flow, café doorway/colliders,
     the save system, or the HUD toggle (U) / help panel.
   - Shop + Customize are HOSTED, not built, here: the phone calls
     ctx.modules.shop.openShop(containerEl) /
     ctx.modules.customize.openCustomize(containerEl) with a container div
     inside the phone screen. Both calls are null-checked; a missing module
     shows "coming soon", never throws.
   - KNOWN DEVIATION (2026-12-07): the shop worker as delivered exports
     openShop(category) — a category string, NOT openShop(containerEl) —
     and renders its own floating panel. The phone still passes the
     container (harmless: a non-'furniture'/'decor' argument falls back to
     the 'all' grid), then checks whether the container got children; if
     it stayed empty it shows a note that the shop opened in its own panel
     and offers an "Open Shop" button. When shop.js grows a container
     mode, the phone hosts it inline with zero changes here.
   - Music: NEVER invents a track title. The Music tab only shows names
     the audio module reports (ctx.audio.music.currentTrack /
     getCurrentTrack()); otherwise it says the track is unknown.
   - Coins are IN-GAME ONLY. No real money, no links out of the shop.
   ========================================================================== */

export var PHONE_KEY = 'Tab';           /* the open/close key (e.code) */
export var PHONE_VERSION = 1;

var _ctx = null;
var _open = false;        /* phone screen visible */
var _tab = 'map';         /* active tab */
var _openAmt = 0;         /* 0 = phone away, 1 = phone fully out (animation) */
var _animating = false;
var _phoneMesh = null;    /* THREE.Group: phone prop in Jerica's hand */
var _screenMesh = null;   /* glowing screen face of the prop */
var _root = null;         /* #jerica-phone overlay */
var _content = null;      /* tab content area */
var _tabBtns = {};        /* tab id -> button element */
var _hudBtn = null;       /* 📱 HUD button */
var _mapTimer = null;     /* redraw timer while the Map tab is open */
var _shopHosted = false;  /* true once openShop was called for this visit */
var _customHosted = false;
var _quality = 'medium';  /* last quality level the user picked here */
var _sfxMuted = false;

/* JC-P4-02 Job 1a: the phone's styles used to live in a PHONE_CSS array
   injected as a <style> element by injectStyle(). The live CSP
   (style-src 'self', no 'unsafe-inline') refuses injected <style>
   blocks, so the phone landed in the DOM unstyled — invisible under
   the #game shell, every button "covered". The rules moved VERBATIM
   into /game/game.css (a linked stylesheet, allowed by the CSP) and
   the injection is deleted. Do NOT move them back into JS. */

/* ------------------------------------------------------------------ */
/* small safe helpers                                                  */
/* ------------------------------------------------------------------ */

function hasDom() {
  return (typeof document !== 'undefined') && !!document && !!document.createElement;
}

function el(id) {
  try { return hasDom() ? document.getElementById(id) : null; } catch (e) { return null; }
}

function playSfx(name) {
  try {
    if (_ctx && _ctx.audio && typeof _ctx.audio.play === 'function') _ctx.audio.play(name);
  } catch (e) { /* audio is optional — never break the phone for a blip */ }
}

function toast(msg) {
  try { if (_ctx && typeof _ctx.toast === 'function') _ctx.toast(msg); } catch (e) { /* ignore */ }
}

function save() {
  try {
    if (!_ctx || !_ctx.save) return { coins: 50, health: 100, inventory: [], paintballs: 0 };
    var s = _ctx.save;
    if (typeof s.coins !== 'number') s.coins = 50;
    if (typeof s.health !== 'number') s.health = 100;
    if (!Array.isArray(s.inventory)) s.inventory = [];
    if (typeof s.paintballs !== 'number') s.paintballs = 0;
    return s;
  } catch (e) { return { coins: 50, health: 100, inventory: [], paintballs: 0 }; }
}

function modules() {
  try { return (_ctx && _ctx.modules) || {}; } catch (e) { return {}; }
}

/* ------------------------------------------------------------------ */
/* phone prop (3D) — attaches to Jerica's right-hand pivot             */
/* ------------------------------------------------------------------ */

function buildPhoneProp() {
  try {
    var THREE = (_ctx && _ctx.THREE) || null;
    var G = (_ctx && _ctx.G) || null;
    if (!THREE || !G || !G.jerica) return;
    if (_phoneMesh) return;
    var group = new THREE.Group();
    group.name = 'jerica-phone-prop';
    /* handset: dark slab, roughly phone-sized next to a kid avatar */
    var body = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.16, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x1a1a22, roughness: 0.4, metalness: 0.6 })
    );
    body.name = 'phone-body';
    group.add(body);
    /* glowing screen face */
    _screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.075, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x66e0ff })
    );
    _screenMesh.position.z = 0.011;
    _screenMesh.name = 'phone-screen';
    group.add(_screenMesh);
    /* tiny camera dot, because of course her phone has one */
    var cam = new THREE.Mesh(
      new THREE.CircleGeometry(0.008, 12),
      new THREE.MeshBasicMaterial({ color: 0x222233 })
    );
    cam.position.set(0, 0.065, 0.011);
    group.add(cam);
    group.visible = false;
    group.scale.setScalar(0.01);
    /* hand pivot if the rig has one, else the avatar root (falls back to
       a spot in front of her chest — still reads as "holding a phone"). */
    var hand = (G.pivots && G.pivots.handR) || null;
    if (hand) {
      hand.add(group);
      group.position.set(0, 0.02, 0.03);
      group.rotation.set(-0.5, 0, 0.15);
    } else {
      G.jerica.add(group);
      group.position.set(0.32, 1.15, 0.35);
      group.rotation.set(-0.4, 0, 0);
    }
    _phoneMesh = group;
  } catch (e) {
    try { console.warn('[phone] prop build failed (phone still works):', e); } catch (e2) { /* ignore */ }
    _phoneMesh = null;
  }
}

/* ------------------------------------------------------------------ */
/* DOM: styles + overlay                                               */
/* ------------------------------------------------------------------ */

/* (PHONE_CSS deleted — JC-P4-02 Job 1a: styles now in /game/game.css; see note above.) */

/* (injectStyle deleted — JC-P4-02 Job 1a: injected <style> is refused by the live CSP.) */

var TABS = [
  { id: 'map', label: '🗺️ Map' },
  { id: 'inventory', label: '🎒 Items' },
  { id: 'shop', label: '🛍️ Shop' },
  { id: 'customize', label: '👗 Dress Up' },
  { id: 'settings', label: '⚙️ Settings' },
  { id: 'music', label: '🎵 Music' }
];

function buildDom() {
  if (!hasDom() || _root) return;
  try {
    var root = document.createElement('section');
    root.id = 'jerica-phone';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', "Jerica's phone menu");
    root.setAttribute('aria-hidden', 'true');
    var head = document.createElement('div');
    head.className = 'ph-head';
    var title = document.createElement('h2');
    title.innerHTML = '📱 <span>Jerica&rsquo;s</span> Phone';
    var close = document.createElement('button');
    close.className = 'ph-close';
    close.type = 'button';
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Close phone');
    close.addEventListener('click', function () { closePhone(); });
    head.appendChild(title);
    head.appendChild(close);
    root.appendChild(head);
    var tabs = document.createElement('div');
    tabs.className = 'ph-tabs';
    tabs.setAttribute('role', 'tablist');
    TABS.forEach(function (t) {
      var b = document.createElement('button');
      b.className = 'ph-tab';
      b.type = 'button';
      b.textContent = t.label;
      b.setAttribute('role', 'tab');
      b.setAttribute('data-tab', t.id);
      b.addEventListener('click', function () { setTab(t.id); });
      tabs.appendChild(b);
      _tabBtns[t.id] = b;
    });
    root.appendChild(tabs);
    _content = document.createElement('div');
    _content.className = 'ph-body';
    root.appendChild(_content);
    document.body.appendChild(root);
    _root = root;
    /* Taps inside the phone must never reach the stage (pointer lock /
       click-to-move) — the overlay sits above the canvas, but stop the
       events anyway so a tap on a tab can't also orbit the camera.
       JC-P4-03 (play-test #7 defect #2): these listeners used to run in
       the CAPTURE phase (third arg `true`). Capture runs top-down, so
       stopPropagation() on _root killed the event BEFORE it reached the
       button that was clicked — the ✕ button's own click listener never
       fired, and neither did any other button inside the phone (tabs,
       settings, ...). Tab / Esc / the 📱 HUD button still worked only
       because they never go through this path. Bubble phase runs AFTER
       the target's own listeners, so buttons work and the event still
       never reaches document / the stage. */
    ['click', 'pointerdown', 'touchstart'].forEach(function (ev) {
      _root.addEventListener(ev, function (e) { e.stopPropagation(); }, false);
    });
    renderTab();
  } catch (e) {
    try { console.warn('[phone] DOM build failed:', e); } catch (e2) { /* ignore */ }
    _root = null;
  }
}

function addHudButton() {
  if (!hasDom() || _hudBtn) return;
  try {
    var eye = el('hudBtn');
    var b = document.createElement('button');
    b.id = 'jerica-phonebtn';
    b.className = 'hbtn hudbtn';
    b.type = 'button';
    b.textContent = '📱';
    b.setAttribute('aria-label', 'Open Jerica\'s phone menu');
    b.setAttribute('aria-pressed', 'false');
    b.title = 'Phone menu (Tab)';
    b.addEventListener('click', function (e) {
      try { e.stopPropagation(); } catch (e2) { /* ignore */ }
      togglePhone();
    });
    if (eye && eye.parentNode) eye.parentNode.insertBefore(b, eye.nextSibling);
    else if (document.body) document.body.appendChild(b);
    _hudBtn = b;
  } catch (e) { /* HUD button is a bonus — Tab still works */ }
}

/* ------------------------------------------------------------------ */
/* open / close / toggle — the pull-out animation is driven by update() */
/* ------------------------------------------------------------------ */

export function isOpen() { return _open; }

export function openPhone() {
  if (_open) return true;
  try {
    buildDom();
    if (!_root) return false; /* no DOM (Node / headless) — nothing to open */
    _open = true;
    _animating = true;
    _root.classList.add('open');
    _root.setAttribute('aria-hidden', 'false');
    if (_hudBtn) _hudBtn.setAttribute('aria-pressed', 'true');
    playSfx('phone');
    renderTab();
    return true;
  } catch (e) {
    try { console.warn('[phone] open failed:', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export function closePhone() {
  if (!_open && _openAmt <= 0) return true;
  try {
    _open = false;
    _animating = true;
    if (_root) {
      _root.classList.remove('open');
      _root.setAttribute('aria-hidden', 'true');
    }
    if (_hudBtn) _hudBtn.setAttribute('aria-pressed', 'false');
    stopMapTimer();
    unhostShop();
    unhostCustomize();
    playSfx('phone');
    return true;
  } catch (e) {
    try { console.warn('[phone] close failed:', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export function togglePhone() {
  return _open ? closePhone() : openPhone();
}

/* Train 1: open the phone straight at Settings (the ⚙ Options HUD
   button lands here). setTab is a no-op until the DOM exists, and
   openPhone() renders the current tab — so set the tab AFTER opening
   on a cold start, but BEFORE re-rendering when already open. */
export function openSettings() {
  var wasOpen = _open;
  var ok = openPhone();
  if (!ok) return false;
  if (wasOpen) setTab('settings');
  else { _tab = 'settings'; renderTab(); }
  return true;
}

function setTab(id) {
  if (!id || !_content) return;
  try {
    if (_tab === 'shop') unhostShop();
    if (_tab === 'customize') unhostCustomize();
    _tab = id;
    renderTab();
    playSfx('phone');
  } catch (e) { /* tab switch must never throw */ }
}

/* ------------------------------------------------------------------ */
/* per-frame animation — runs AFTER poseAvatar via ctx.registerUpdate  */
/* (the hook calls registered updates from step(); if a future hook    */
/* runs them before poseAvatar, the arm pose is overwritten that frame */
/* and re-applied the next — the phone prop itself is unaffected.)     */
/* ------------------------------------------------------------------ */

export function update(dt, t) {
  try {
    /* While the phone is open, keep the base help panel down: Escape is
       the base "menu" edge, so one Escape press would otherwise close
       the phone AND pop help on top of it. This only hides it while the
       phone is open — Help still works normally when the phone is shut. */
    if (_open) {
      var hp = el('helpPanel');
      if (hp && !hp.hidden) hp.hidden = true;
    }
    var target = _open ? 1 : 0;
    if (_openAmt === target && !_animating) return;
    var step = (typeof dt === 'number' && dt > 0 ? dt : 0.016) / 0.22; /* ~0.22s pull-out */
    if (_openAmt < target) _openAmt = Math.min(1, _openAmt + step);
    else _openAmt = Math.max(0, _openAmt - step);
    if (_openAmt === target) _animating = false;
    applyPhonePose();
  } catch (e) { /* a pose glitch must never kill the frame loop */ }
}

/* Ease the pull-out: arm rises, phone fades/scales in, head tips down
   to look at the screen. Only touches pivots while the phone is out or
   mid-animation — once _openAmt hits 0, poseAvatar owns the rig again. */
function applyPhonePose() {
  try {
    var G = (_ctx && _ctx.G) || null;
    if (!G || !G.pivots) return;
    var a = _openAmt;
    /* smoothstep the 0..1 amount so the raise doesn't snap */
    var s = a * a * (3 - 2 * a);
    if (_phoneMesh) {
      _phoneMesh.visible = a > 0.02;
      var sc = 0.01 + 0.99 * s;
      _phoneMesh.scale.setScalar(sc);
      if (_screenMesh && _screenMesh.material) {
        _screenMesh.material.color.setHex(s > 0.5 ? 0x66e0ff : 0x1a3a4a);
      }
    }
    if (a <= 0) return;
    var piv = G.pivots;
    /* right arm up, phone held in front of the chest/face */
    if (piv.shoulderR) piv.shoulderR.rotation.x = -1.9 * s;
    if (piv.elbowR) piv.elbowR.rotation.x = -0.55 * s;
    /* left arm stays relaxed, slight counter-balance */
    if (piv.shoulderL) piv.shoulderL.rotation.x = -0.15 * s;
    /* head tips down to read the screen; spine stays upright */
    if (piv.head) piv.head.rotation.x = 0.28 * s;
  } catch (e) { /* ignore — pose is cosmetic */ }
}

/* ------------------------------------------------------------------ */
/* Map tab — canvas-drawn District 1, markers from WORLD + hooks       */
/* ------------------------------------------------------------------ */

function markerPositions() {
  var W = (_ctx && _ctx.WORLD) || { half: 100, cafe: { minX: 12, maxX: 28, minZ: 14, maxZ: 26, doorX: 20, doorZ: 14 }, spawn: { x: 0, z: 24 } };
  var m = modules();
  var marks = [];
  var plaza = (W.spawn && typeof W.spawn.x === 'number') ? { x: W.spawn.x, z: W.spawn.z } : { x: 0, z: 24 };
  marks.push({ id: 'plaza', label: 'Plaza (you start here)', x: plaza.x, z: plaza.z, color: '#8ef1ff' });
  var c = W.cafe || {};
  marks.push({ id: 'cafe', label: 'Crystal Café', x: (c.minX + c.maxX) / 2 || 20, z: (c.minZ + c.maxZ) / 2 || 20, color: '#ff7fd4' });
  if (W.buildings && W.buildings[0]) marks.push({ id: 'tower', label: 'Jerica Tower', x: W.buildings[0].x, z: W.buildings[0].z, color: '#b78cff' });
  /* Apartment + climb course: real positions come from their modules
     (ctx.modules.apartment / ctx.modules.climb) once they land. Until
     then the legend says so instead of inventing a spot on the map. */
  try {
    if (m.apartment && typeof m.apartment.getLocation === 'function') {
      var ap = m.apartment.getLocation();
      if (ap && typeof ap.x === 'number') marks.push({ id: 'apartment', label: "Jerica's Apartment", x: ap.x, z: ap.z, color: '#ffd21f' });
    }
  } catch (e) { /* hook is optional */ }
  try {
    if (m.climb && typeof m.climb.getCourseLocation === 'function') {
      var cl = m.climb.getCourseLocation();
      if (cl && typeof cl.x === 'number') marks.push({ id: 'climb', label: 'Sky Climb Course', x: cl.x, z: cl.z, color: '#7dff9e' });
    } else if (m.webs && typeof m.webs.getCourseLocation === 'function') {
      var cl2 = m.webs.getCourseLocation();
      if (cl2 && typeof cl2.x === 'number') marks.push({ id: 'climb', label: 'Sky Climb Course', x: cl2.x, z: cl2.z, color: '#7dff9e' });
    }
  } catch (e) { /* hook is optional */ }
  /* DAD has no fixed spot — he drives in every 5 minutes. Only plot him
     if a dad module reports a live position. */
  try {
    if (m.dad && typeof m.dad.getPosition === 'function') {
      var dp = m.dad.getPosition();
      if (dp && typeof dp.x === 'number') marks.push({ id: 'dad', label: 'DAD 🚚', x: dp.x, z: dp.z, color: '#ff9f43' });
    }
  } catch (e) { /* hook is optional */ }
  /* Pets: kitten + parrot home spots from pets.js (walk up to win).
     Plotted while at home (unowned, parked, or respawned); hidden
     while following so the map never points at Jerica's own feet. */
  try {
    if (m.pets && typeof m.pets.getPetLocations === 'function') {
      var pets = m.pets.getPetLocations();
      pets.forEach(function (p) {
        if (p && typeof p.x === 'number' && p.state !== 'following') {
          marks.push({ id: 'pet-' + p.id, label: p.emoji + ' ' + p.name + (p.owned ? ' (owned — at home)' : ''), x: p.x, z: p.z, color: p.id === 'kitten' ? '#ff9e2b' : '#2bff88' });
        }
      });
    }
  } catch (e) { /* hook is optional */ }
  return { marks: marks, half: W.half || 100 };
}

function drawMap(canvas) {
  try {
    var ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;
    var W = 340, H = 340;
    canvas.width = W; canvas.height = H;
    var data = markerPositions();
    /* JC-P4-04 V18: fit the projection to the MARKERS, not to the
       whole 1000 m world. The old code mapped WORLD.half = 500
       across the 340 px canvas, so the entire inhabited downtown
       (plaza/café/tower/apartment/climb, all within ~60 m) landed
       in an ~19 px patch — and the pet homes, which the district
       bug had also dragged to downtown fallbacks, piled into the
       same blob with every label printed on top of the next. Now
       the view fits the marker bounds (+30 m pad, min 120 m span)
       and the labels are de-collided (below), so markers spread
       across the canvas at their true positions. North stays up. */
    var pts = data.marks.map(function (mk) { return { x: mk.x, z: mk.z }; });
    var Gp = (_ctx && _ctx.G) || null;
    if (Gp && Gp.player) pts.push({ x: Gp.player.x, z: Gp.player.z });
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    pts.forEach(function (p) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    });
    if (!pts.length) { minX = -100; maxX = 100; minZ = -100; maxZ = 100; }
    var PAD = 30, MIN_SPAN = 120;
    var spanX = Math.max(MIN_SPAN, (maxX - minX) + PAD * 2);
    var spanZ = Math.max(MIN_SPAN, (maxZ - minZ) + PAD * 2);
    var scale = Math.min((W - 24) / spanX, (H - 24) / spanZ);
    var cX = (minX + maxX) / 2, cZ = (minZ + maxZ) / 2;
    var ox = cX - spanX / 2, oz = cZ - spanZ / 2;
    var px = function (x) { return 12 + (x - ox) * scale; };
    var pz = function (z) { return 12 + (z - oz) * scale; };
    ctx2d.fillStyle = '#0a0a1a';
    ctx2d.fillRect(0, 0, W, H);
    /* street grid — every 40 m across the fitted view, not a fixed
       -80..80 band (which covered only the central ~50 px at
       whole-world scale and left the rest of the map blank). */
    ctx2d.strokeStyle = '#23234a';
    ctx2d.lineWidth = 1;
    var gx, gz;
    for (gx = Math.floor(ox / 40) * 40; gx <= ox + spanX; gx += 40) {
      ctx2d.beginPath(); ctx2d.moveTo(px(gx), 0); ctx2d.lineTo(px(gx), H); ctx2d.stroke();
    }
    for (gz = Math.floor(oz / 40) * 40; gz <= oz + spanZ; gz += 40) {
      ctx2d.beginPath(); ctx2d.moveTo(0, pz(gz)); ctx2d.lineTo(W, pz(gz)); ctx2d.stroke();
    }
    /* plaza square around spawn */
    ctx2d.fillStyle = '#1c1c3c';
    ctx2d.fillRect(px(-14), pz(10), px(14) - px(-14), pz(38) - pz(10));
    ctx2d.strokeStyle = '#8ef1ff';
    ctx2d.strokeRect(px(-14), pz(10), px(14) - px(-14), pz(38) - pz(10));
    /* café footprint */
    var c = (_ctx && _ctx.WORLD && _ctx.WORLD.cafe) || { minX: 12, maxX: 28, minZ: 14, maxZ: 26 };
    ctx2d.fillStyle = '#ff7fd4';
    ctx2d.fillRect(px(c.minX), pz(c.minZ), px(c.maxX) - px(c.minX), pz(c.maxZ) - pz(c.minZ));
    /* marker dots */
    data.marks.forEach(function (mk) {
      ctx2d.fillStyle = mk.color;
      ctx2d.beginPath();
      ctx2d.arc(px(mk.x), pz(mk.z), mk.id === 'cafe' ? 7 : 5, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.strokeStyle = '#0a0a1a';
      ctx2d.lineWidth = 2;
      ctx2d.stroke();
    });
    /* Jerica — live player dot */
    var G = (_ctx && _ctx.G) || null;
    if (G && G.player) {
      ctx2d.fillStyle = '#ffffff';
      ctx2d.beginPath();
      ctx2d.arc(px(G.player.x), pz(G.player.z), 5, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.fillStyle = '#00f5ff';
      ctx2d.beginPath();
      ctx2d.arc(px(G.player.x), pz(G.player.z), 3, 0, Math.PI * 2);
      ctx2d.fill();
    }
    /* labels — greedy vertical de-collision with leader lines.
       The old code printed every label at (dot + 9, dot + 4), so
       downtown labels stacked into one unreadable blob. Now all
       labels (markers + YOU) share one layout pass: sorted by
       screen y, each forced ≥13 px below the previous, flipped to
       the left of its dot when it would run off the right edge,
       and joined to its dot by a leader line. */
    var labels = data.marks.map(function (mk) {
      return { sx: px(mk.x), sy: pz(mk.z), text: mk.label, bold: false, y: pz(mk.z) + 4, x: 0, w: 0, left: false };
    });
    if (G && G.player) {
      labels.push({ sx: px(G.player.x), sy: pz(G.player.z), text: 'YOU', bold: true, y: pz(G.player.z) - 6, x: 0, w: 0, left: false });
    }
    labels.forEach(function (lb) {
      ctx2d.font = (lb.bold ? 'bold ' : '') + '11px system-ui, sans-serif';
      try { lb.w = ctx2d.measureText(lb.text).width || lb.text.length * 6; }
      catch (e) { lb.w = lb.text.length * 6; }
    });
    labels.sort(function (a, b) { return a.y - b.y; });
    var prevBottom = -Infinity;
    labels.forEach(function (lb) {
      if (lb.y < prevBottom + 13) lb.y = prevBottom + 13;
      if (lb.y > H - 4) lb.y = H - 4;
      prevBottom = lb.y;
      var lx = lb.sx + 9;
      if (lx + lb.w > W - 4) { lb.left = true; lx = lb.sx - 9 - lb.w; }
      if (lx < 4) lx = 4;
      lb.x = lx;
    });
    labels.forEach(function (lb) {
      ctx2d.strokeStyle = '#5a6a9a';
      ctx2d.lineWidth = 1;
      ctx2d.beginPath();
      ctx2d.moveTo(lb.sx, lb.sy);
      ctx2d.lineTo(lb.left ? lb.x + lb.w + 3 : lb.x - 3, lb.y - 3);
      ctx2d.stroke();
      ctx2d.fillStyle = '#f4f8ff';
      ctx2d.font = (lb.bold ? 'bold ' : '') + '11px system-ui, sans-serif';
      ctx2d.fillText(lb.text, lb.x, lb.y);
    });
    /* north arrow */
    ctx2d.fillStyle = '#aab3d6';
    ctx2d.font = '11px system-ui, sans-serif';
    ctx2d.fillText('N ↑', W - 34, 18);
  } catch (e) { /* a map draw failure must not break the phone */ }
}

function stopMapTimer() {
  try {
    if (_mapTimer) { clearInterval(_mapTimer); _mapTimer = null; }
  } catch (e) { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* hosting: shop + customize (contract interface, null-checked)        */
/* ------------------------------------------------------------------ */

function unhostShop() {
  if (!_shopHosted) return;
  _shopHosted = false;
  try {
    var m = modules();
    if (m.shop && typeof m.shop.closeShop === 'function') m.shop.closeShop();
  } catch (e) { /* ignore */ }
}

function unhostCustomize() {
  if (!_customHosted) return;
  _customHosted = false;
  try {
    var m = modules();
    if (m.customize && typeof m.customize.closeCustomize === 'function') m.customize.closeCustomize();
  } catch (e) { /* ignore */ }
}

function hostModule(hostEl, kind) {
  /* kind: 'shop' | 'customize'. Returns true if the module rendered
     inside the container, false if we fell back to a note/button. */
  var m = modules();
  var mod = m[kind] || null;
  var fn = null;
  if (mod) {
    fn = (kind === 'shop') ? mod.openShop : mod.openCustomize;
  } else if (kind === 'customize' && _ctx && typeof _ctx.openCustomize === 'function') {
    fn = _ctx.openCustomize; /* shop.js fallback pattern */
  }
  if (typeof fn !== 'function') return false;
  try {
    fn.call(mod || _ctx, hostEl);
  } catch (e) {
    try { console.warn('[phone] ' + kind + ' open failed:', e); } catch (e2) { /* ignore */ }
    return false;
  }
  /* Did the module actually render INTO our container? The contract
     interface takes (containerEl); the shop worker as delivered takes a
     category string and opens its own floating panel instead. */
  try {
    if (hostEl && hostEl.childElementCount > 0) return true;
  } catch (e) { /* ignore */ }
  return false;
}

/* ------------------------------------------------------------------ */
/* tab renderers                                                       */
/* ------------------------------------------------------------------ */

function h3(text) {
  var h = document.createElement('h3');
  h.textContent = text;
  return h;
}

function note(text) {
  var p = document.createElement('p');
  p.className = 'ph-note';
  p.textContent = text;
  return p;
}

function bigBtn(label, cls, onClick) {
  var b = document.createElement('button');
  b.className = 'ph-btn' + (cls ? ' ' + cls : '');
  b.type = 'button';
  b.textContent = label;
  b.addEventListener('click', function (e) {
    try { e.stopPropagation(); } catch (e2) { /* ignore */ }
    onClick();
  });
  return b;
}

function renderMapTab() {
  _content.appendChild(h3('District 1 — Diamond Downtown'));
  var canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'Map of District 1 with plaza, café, tower and your position');
  _content.appendChild(canvas);
  drawMap(canvas);
  stopMapTimer();
  try {
    _mapTimer = setInterval(function () {
      if (_open && _tab === 'map' && _content.contains(canvas)) drawMap(canvas);
      else stopMapTimer();
    }, 1000);
  } catch (e) { /* live dot is a bonus */ }
  var legend = document.createElement('div');
  legend.className = 'ph-legend';
  var data = markerPositions();
  var hasApt = data.marks.some(function (mk) { return mk.id === 'apartment'; });
  var hasClimb = data.marks.some(function (mk) { return mk.id === 'climb'; });
  var hasDad = data.marks.some(function (mk) { return mk.id === 'dad'; });
  var hasPets = data.marks.some(function (mk) { return mk.id.indexOf('pet-') === 0; });
  var lines = ['<b>●</b> You &nbsp; <b class="lg-cafe">●</b> Crystal Café &nbsp; <b class="lg-plaza">●</b> Plaza &nbsp; <b class="lg-tower">●</b> Jerica Tower'];
  if (hasApt) lines.push('<b class="lg-apt">●</b> Apartment');
  else lines.push('Apartment marker appears once apartment.js publishes its location.');
  if (hasClimb) lines.push('<b class="lg-climb">●</b> Sky Climb Course');
  else lines.push('Sky Climb Course marker appears once climb.js publishes its location.');
  if (hasDad) lines.push('<b class="lg-dad">●</b> DAD — live position');
  else lines.push('DAD has no fixed spot — he drives in every 5 minutes.');
  if (hasPets) {
    lines.push('<b style="color:#ff9e2b">●</b> Kitten (Dreamland Park) &nbsp; <b style="color:#2bff88">●</b> Parrot (Animal Paradise) — walk up to win');
    /* JC-P4-04 V18: show owned pets + Pet Friends progress in the
       legend itself. The Items tab never listed pets (it renders
       save.inventory only; pets live in save.pets) and the phone
       has no missions tab, so before this change the player had no
       in-phone way to see pet ownership or the Pet Friends mission
       at all — only the story-mission banner. */
    try {
      var pm = modules();
      var owned = [];
      var petLocs = (pm.pets && typeof pm.pets.getPetLocations === 'function') ? pm.pets.getPetLocations() : [];
      petLocs.forEach(function (p) { if (p && p.owned) owned.push(p.emoji + ' ' + p.name); });
      if (owned.length) lines.push('Your pets: ' + owned.join(', ') + ' ✅');
      else lines.push('Your pets: none yet — follow the orange / green beacons.');
      var ml = pm.missionsLife;
      if (ml && typeof ml.progress === 'function') {
        var pp = ml.progress('life-pet-friends') || { count: 0 };
        var done = (ml.completed && ml.completed('life-pet-friends')) ? ' ✅ PAID!' : '';
        lines.push('Mission: Pet Friends ' + Math.min(pp.count || 0, 2) + '/2 — win BOTH pets (+🪙60)' + done);
      }
    } catch (e) { /* legend extras are a bonus */ }
  }
  legend.innerHTML = lines.join('<br>');
  _content.appendChild(legend);
}

function renderInventoryTab() {
  var s = save();
  _content.appendChild(h3('🎒 Inventory'));
  var rows = [
    ['🪙 Coins', String(s.coins)],
    ['❤️ Health', String(s.health) + ' / 100'],
    ['🎨 Paintballs', String(s.paintballs)]
  ];
  rows.forEach(function (r) {
    var row = document.createElement('div');
    row.className = 'ph-row';
    var k = document.createElement('span'); k.textContent = r[0];
    var v = document.createElement('b'); v.textContent = r[1];
    row.appendChild(k); row.appendChild(v);
    _content.appendChild(row);
  });
  _content.appendChild(h3('Owned items'));
  var items = s.inventory || [];
  if (!items.length) {
    _content.appendChild(note('Nothing yet — buy furniture and decor in the Shop with game coins.'));
  } else {
    var names = {};
    try {
      var m = modules();
      if (m.shop && Array.isArray(m.shop.CATALOG)) {
        m.shop.CATALOG.forEach(function (it) { names[it.id] = it.name; });
      }
    } catch (e) { /* names are a bonus */ }
    items.forEach(function (id) {
      var row = document.createElement('div');
      row.className = 'ph-row';
      var k = document.createElement('span'); k.textContent = names[id] || String(id);
      row.appendChild(k);
      _content.appendChild(row);
    });
  }
  /* JC-P4-04 V18 (pets-map NOTES Appendix, coordinator-applied):
     list owned pets in the Items tab itself — renderInventoryTab
     rendered save.inventory only, so pets (save.pets) were invisible
     here. Names come from the pets module; the active pet is marked. */
  _content.appendChild(h3('🐾 Your pets'));
  var ownedPets = (s.pets && Array.isArray(s.pets.owned)) ? s.pets.owned : [];
  if (!ownedPets.length) {
    _content.appendChild(note('No pets yet — the kitten waits in Dreamland Park and the parrot in Animal Paradise. Find them on the Map tab.'));
  } else {
    var petNames = {};
    try {
      var pm2 = modules();
      if (pm2.pets && typeof pm2.pets.getPetLocations === 'function') {
        pm2.pets.getPetLocations().forEach(function (p) { petNames[p.id] = p.emoji + ' ' + p.name; });
      }
    } catch (e) { /* names are a bonus */ }
    ownedPets.forEach(function (id) {
      var row = document.createElement('div');
      row.className = 'ph-row';
      var k = document.createElement('span');
      k.textContent = (petNames[id] || String(id)) + (s.pets.active === id ? ' — following you ✅' : ' — at home');
      row.appendChild(k);
      _content.appendChild(row);
    });
  }
  _content.appendChild(bigBtn('🛍️ Go to Shop', 'pink', function () { setTab('shop'); }));
}

function renderShopTab() {
  _content.appendChild(h3('🛍️ Shop — game coins only'));
  var host = document.createElement('div');
  host.className = 'ph-host';
  host.id = 'jerica-phone-shop-host';
  _content.appendChild(host);
  var m = modules();
  if (!m.shop || typeof m.shop.openShop !== 'function') {
    host.appendChild(note('Shop is coming soon — the shop module is not loaded yet.'));
    return;
  }
  var hosted = hostModule(host, 'shop');
  _shopHosted = true;
  if (!hosted) {
    /* Current shop.js opens its own floating panel (see header note).
       Tell the player where it went instead of showing an empty box. */
    host.appendChild(note('The shop opened in its own panel above the game — buy with game coins only, no real money. Tap ✕ on the phone to keep playing, or close the shop panel to come back here.'));
    _content.appendChild(bigBtn('🛍️ Open Shop Panel', 'pink', function () {
      try { m.shop.openShop('all'); } catch (e) { /* ignore */ }
    }));
  }
}

function renderCustomizeTab() {
  _content.appendChild(h3('👗 Dress Up'));
  var host = document.createElement('div');
  host.className = 'ph-host';
  host.id = 'jerica-phone-customize-host';
  _content.appendChild(host);
  var m = modules();
  var hasMod = (m.customize && typeof m.customize.openCustomize === 'function') ||
    (_ctx && typeof _ctx.openCustomize === 'function');
  if (!hasMod) {
    host.appendChild(note('Dress Up is coming soon — outfits, hair, skin tones and accessories arrive with customize.js. Your current look is saved and stays put.'));
    return;
  }
  var hosted = hostModule(host, 'customize');
  _customHosted = true;
  if (!hosted) {
    host.appendChild(note('Dress Up opened in its own panel — close it there to come back to the phone.'));
  }
}

function renderSettingsTab() {
  _content.appendChild(h3('⚙️ Settings'));
  _content.appendChild(note('BUILD V33')); /* V32: testers verify build in Options */
  /* Sync local mirrors from live state so reopening the phone never
     shows a stale quality / SFX choice (JC-BUILD T1 audit). */
  try { if (_ctx && typeof _ctx.getQuality === 'function') _quality = _ctx.getQuality(); } catch (e) { /* keep last */ }
  try { if (_ctx && _ctx.audio && typeof _ctx.audio.sfxMuted === 'boolean') _sfxMuted = _ctx.audio.sfxMuted; } catch (e) { /* keep last */ }
  /* Quality — graphics.js exposes ctx.setQuality(level) (persisted in save.graphics). */
  var qRow = document.createElement('div');
  qRow.className = 'ph-row';
  var qLabel = document.createElement('span'); qLabel.textContent = 'Graphics quality';
  qRow.appendChild(qLabel);
  _content.appendChild(qRow);
  var hasQuality = _ctx && typeof _ctx.setQuality === 'function';
  ['low', 'medium', 'high', 'ultra', 'cinematic', 'auto'].forEach(function (level) {
    var b = bigBtn((level === _quality ? '● ' : '○ ') + level[0].toUpperCase() + level.slice(1), '', function () {
      _quality = level;
      if (hasQuality) {
        try { _ctx.setQuality(level); toast('Quality: ' + level); } catch (e) { /* ignore */ }
      }
      renderTab();
    });
    if (!hasQuality) b.disabled = true;
    _content.appendChild(b);
  });
  if (!hasQuality) _content.appendChild(note('Quality control is not loaded yet — graphics.js publishes ctx.setQuality.'));
  /* HUD display mode (JC-BUILD T1): Normal / Hidden / 100% hidden — clean view. */
  var hRow = document.createElement('div');
  hRow.className = 'ph-row';
  var hLabel = document.createElement('span'); hLabel.textContent = 'Heads-up display';
  hRow.appendChild(hLabel);
  _content.appendChild(hRow);
  var hudMode = 'show';
  try { if (_ctx && typeof _ctx.getHudMode === 'function') hudMode = _ctx.getHudMode(); else if (_ctx && _ctx.save) hudMode = _ctx.save.hudMode || 'show'; } catch (e) { /* default show */ }
  [['show', 'Normal'], ['hide', 'Hidden'], ['clean', '100% hidden — clean view']].forEach(function (pair) {
    var mode = pair[0];
    var b = bigBtn((mode === hudMode ? '● ' : '○ ') + pair[1], mode === 'clean' ? 'pink' : '', function () {
      try {
        if (_ctx && typeof _ctx.setHudMode === 'function') _ctx.setHudMode(mode);
        else if (_ctx && _ctx.save) { _ctx.save.hudMode = mode; if (typeof _ctx.persist === 'function') _ctx.persist(); }
      } catch (e) { /* ignore */ }
      if (mode === 'clean') { closePhone(); return; }
      renderTab();
    });
    if (!(_ctx && typeof _ctx.setHudMode === 'function')) b.disabled = true;
    _content.appendChild(b);
  });
  _content.appendChild(note('Clean view hides everything over the world. Bring the HUD back with U, a quick triple-tap on touch, or Esc.'));
  /* 🎮 Controls (Train 1) — controls.js publishes ctx.controls
     {get,set}; settings persist in save.controls. */
  _content.appendChild(h3('🎮 Controls'));
  var ctl = (_ctx && _ctx.controls && typeof _ctx.controls.get === 'function' && typeof _ctx.controls.set === 'function') ? _ctx.controls : null;
  var ctlNow = { sens: 1, btnScale: 1, btnOpacity: 0.9, layout: true, scheme: 'auto' };
  try { if (ctl) ctlNow = ctl.get(); } catch (e) { /* keep defaults for the labels */ }
  var SCHEME_STEPS = [
    { v: 'auto', label: 'Auto (follows your device)' },
    { v: 'touch', label: 'Touch' },
    { v: 'gamepad', label: 'Gamepad' },
    { v: 'keyboard', label: 'Keyboard + mouse' }
  ];
  var schemeIdx = 0;
  SCHEME_STEPS.forEach(function (st, i) { if (st.v === ctlNow.scheme) schemeIdx = i; });
  var schemeBtn = bigBtn('Control scheme: ' + SCHEME_STEPS[schemeIdx].label + ' — tap to change', '', function () {
    try {
      var curScheme = ctl.get().scheme;
      var si = 0;
      SCHEME_STEPS.forEach(function (st, i) { if (st.v === curScheme) si = i; });
      var ns = SCHEME_STEPS[(si + 1) % SCHEME_STEPS.length];
      ctl.set({ scheme: ns.v });
      toast('Control scheme: ' + ns.label);
    } catch (e) { /* ignore */ }
    renderTab();
  });
  if (!ctl) schemeBtn.disabled = true;
  _content.appendChild(schemeBtn);
  _content.appendChild(note('Auto shows tiny touch controls on touch devices and swaps live if you pick up a pad or keyboard. Portrait keeps buttons in a small bottom strip; landscape moves them to the corners.'));
  var SENS_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  var sensBtn = bigBtn('Look sensitivity: ' + ctlNow.sens + '× — tap to change', '', function () {
    try {
      var cur = ctl.get().sens;
      var idx = SENS_STEPS.indexOf(cur);
      var next = SENS_STEPS[(idx + 1) % SENS_STEPS.length]; /* unknown value -> idx -1 -> 0.5 */
      ctl.set({ sens: next });
      toast('Look sensitivity: ' + next + '×');
    } catch (e) { /* ignore */ }
    renderTab();
  });
  if (!ctl) sensBtn.disabled = true;
  _content.appendChild(sensBtn);
  var SCALE_STEPS = [
    { v: 0.85, label: 'Small' },
    { v: 1, label: 'Comfy' },
    { v: 1.2, label: 'Big' }
  ];
  var scaleIdx = 1;
  SCALE_STEPS.forEach(function (st, i) { if (st.v === ctlNow.btnScale) scaleIdx = i; });
  var scaleBtn = bigBtn('Button size: ' + SCALE_STEPS[scaleIdx].label + ' — tap to change', '', function () {
    try {
      var curScale = ctl.get().btnScale;
      var ci = 1;
      SCALE_STEPS.forEach(function (st, i) { if (st.v === curScale) ci = i; });
      var nx = SCALE_STEPS[(ci + 1) % SCALE_STEPS.length];
      ctl.set({ btnScale: nx.v });
      toast('Button size: ' + nx.label);
    } catch (e) { /* ignore */ }
    renderTab();
  });
  if (!ctl) scaleBtn.disabled = true;
  _content.appendChild(scaleBtn);
  var OP_STEPS = [1, 0.85, 0.7, 0.5];
  var opBtn = bigBtn('Button see-through: ' + Math.round(ctlNow.btnOpacity * 100) + '% solid — tap to change', '', function () {
    try {
      var curOp = ctl.get().btnOpacity;
      var oi = OP_STEPS.indexOf(curOp);
      ctl.set({ btnOpacity: OP_STEPS[(oi + 1) % OP_STEPS.length] }); /* unknown value -> oi -1 -> 100% */
    } catch (e) { /* ignore */ }
    renderTab();
  });
  if (!ctl) opBtn.disabled = true;
  _content.appendChild(opBtn);
  var layoutBtn = bigBtn(ctlNow.layout ? 'Touch buttons: ON — tap to hide the on-screen buttons' : 'Touch buttons: OFF — tap to show the on-screen buttons', '', function () {
    try { ctl.set({ layout: !ctl.get().layout }); } catch (e) { /* ignore */ }
    renderTab();
  });
  if (!ctl) layoutBtn.disabled = true;
  _content.appendChild(layoutBtn);
  if (!ctl) _content.appendChild(note('Controls settings are not loaded yet — controls.js publishes ctx.controls (control scheme, look sensitivity, button size, see-through and layout).'));
  /* MEGA CoD ADS hold/toggle (mega.js settings row) + V27 perfection
     accessibility rows. Row value + hint render too (V27 bug fix:
     the ADS Hold/Toggle value was silently dropped before). */
  function renderSettingsRows(owner) {
    if (!owner || typeof owner.settingsRows !== 'function') return;
    try {
      owner.settingsRows().forEach(function (row) {
        var label = row.label + (row.value ? ': ' + row.value : '') + ' — tap to change';
        _content.appendChild(bigBtn(label, '', function () {
          try { toast(row.onToggle()); } catch (e) { /* ignore */ }
          renderTab();
        }));
        if (row.hint) _content.appendChild(note(row.hint));
      });
    } catch (e) { /* settings rows are best-effort */ }
  }
  renderSettingsRows((_ctx && _ctx.mega) || null);
  _content.appendChild(h3('♿ Accessibility'));
  renderSettingsRows((_ctx && _ctx.a11y) || null);
  if (!(_ctx && _ctx.a11y)) {
    _content.appendChild(note('Accessibility settings are loading — reduce motion, marker shapes and big HUD text live here.'));
  }
  /* Day cycle (JC-BUILD T1) — graphics.js setDayCycle, persisted in save.graphics. */
  var gfx = (_ctx && _ctx.graphics) || null;
  var dayOn = true;
  try { if (gfx && typeof gfx.getDayCycle === 'function') dayOn = gfx.getDayCycle(); else if (_ctx && _ctx.save && _ctx.save.graphics) dayOn = _ctx.save.graphics.dayCycle !== false; } catch (e) { /* default on */ }
  var dBtn = bigBtn(dayOn ? '🌞 Day cycle: ON — tap to pause time of day' : '🌙 Day cycle: PAUSED — tap to resume', '', function () {
    try { if (gfx && typeof gfx.setDayCycle === 'function') gfx.setDayCycle(!dayOn); } catch (e) { /* ignore */ }
    renderTab();
  });
  if (!gfx || typeof gfx.setDayCycle !== 'function') dBtn.disabled = true;
  _content.appendChild(dBtn);
  /* Sound effects on/off + volume (persisted via audio.js). */
  var sfxBtn = bigBtn((_sfxMuted ? '🔇 Sound effects: OFF' : '🔊 Sound effects: ON'), '', function () {
    _sfxMuted = !_sfxMuted;
    try {
      if (_ctx && _ctx.audio && typeof _ctx.audio.setSfxMuted === 'function') _ctx.audio.setSfxMuted(_sfxMuted);
    } catch (e) { /* audio module may not offer an SFX mute yet */ }
    renderTab();
  });
  _content.appendChild(sfxBtn);
  var sfxVol = 0.9;
  try { if (_ctx && _ctx.audio && typeof _ctx.audio.sfxVolume === 'number') sfxVol = _ctx.audio.sfxVolume; } catch (e) { /* default */ }
  _content.appendChild(bigBtn('Sound effects volume: ' + Math.round(sfxVol * 100) + '% — tap for +25% (wraps)', '', function () {
    try { if (_ctx && _ctx.audio && typeof _ctx.audio.setSfxVolume === 'function') _ctx.audio.setSfxVolume(sfxVol >= 1 ? 0 : sfxVol + 0.25); } catch (e) { /* ignore */ }
    renderTab();
  }));
  /* Music mute + volume — the contract API. */
  var music = (_ctx && _ctx.audio && _ctx.audio.music) || null;
  var muted = !!(music && music.muted);
  var mBtn = bigBtn((muted ? '🔇 Music: MUTED' : '🎵 Music: ON') + ' — tap to toggle', '', function () {
    try {
      if (music && typeof music.toggleMute === 'function') music.toggleMute();
    } catch (e) { /* ignore */ }
    renderTab();
  });
  if (!music || typeof music.toggleMute !== 'function') mBtn.disabled = true;
  _content.appendChild(mBtn);
  if (!music) _content.appendChild(note('Music controls appear once audio.js is loaded.'));
  if (music && typeof music.setVolume === 'function') {
    var mVol = (typeof music.volume === 'number') ? music.volume : 0.5;
    _content.appendChild(bigBtn('Music volume: ' + Math.round(mVol * 100) + '% — tap for +25% (wraps)', '', function () {
      try { music.setVolume(mVol >= 1 ? 0 : mVol + 0.25); } catch (e) { /* ignore */ }
      renderTab();
    }));
  }
  _content.appendChild(note('Tip: press Tab or tap 📱 to close the phone. The world keeps running while you browse.'));
}

function currentTrackName() {
  /* ONLY names the audio module itself reports — never invent a title. */
  try {
    var music = (_ctx && _ctx.audio && _ctx.audio.music) || null;
    if (!music) return null;
    if (typeof music.getCurrentTrack === 'function') {
      var t = music.getCurrentTrack();
      if (t && typeof t === 'object' && t.title) return String(t.title);
      if (typeof t === 'string' && t) return t;
    }
    if (typeof music.currentTrack === 'string' && music.currentTrack) return music.currentTrack;
    if (music.currentTrack && typeof music.currentTrack === 'object' && music.currentTrack.title) return String(music.currentTrack.title);
    if (typeof music.current === 'string' && music.current) return music.current;
    if (typeof music.nowPlaying === 'string' && music.nowPlaying) return music.nowPlaying;
  } catch (e) { /* ignore */ }
  return null;
}

function renderMusicTab() {
  _content.appendChild(h3('🎵 Music'));
  var music = (_ctx && _ctx.audio && _ctx.audio.music) || null;
  if (!music) {
    _content.appendChild(note('Music is not loaded yet — audio.js wires the 3000 Studios shuffle. No track invented here: the name appears only once the music module reports it.'));
    return;
  }
  var name = currentTrackName();
  var row = document.createElement('div');
  row.className = 'ph-row';
  var k = document.createElement('span'); k.textContent = 'Now playing';
  var v = document.createElement('b'); v.textContent = name || '—';
  row.appendChild(k); row.appendChild(v);
  _content.appendChild(row);
  if (!name) _content.appendChild(note('The music module has not reported a track name yet — nothing invented, it shows up as soon as it does.'));
  _content.appendChild(bigBtn('⏭️ Next track', '', function () {
    try { if (typeof music.next === 'function') music.next(); } catch (e) { /* ignore */ }
    setTimeout(function () { if (_open && _tab === 'music') renderTab(); }, 150);
  }));
  var hasShuffle = typeof music.shuffle === 'function' || typeof music.setShuffle === 'function';
  _content.appendChild(bigBtn('🔀 Shuffle ' + (hasShuffle ? '' : '(uses Next)'), '', function () {
    try {
      if (typeof music.shuffle === 'function') music.shuffle();
      else if (typeof music.setShuffle === 'function') music.setShuffle(true);
      else if (typeof music.next === 'function') music.next();
    } catch (e) { /* ignore */ }
    setTimeout(function () { if (_open && _tab === 'music') renderTab(); }, 150);
  }));
  var muted = !!music.muted;
  _content.appendChild(bigBtn(muted ? '🔇 Music: MUTED — tap to unmute' : '🎵 Music: ON — tap to mute', 'pink', function () {
    try { if (typeof music.toggleMute === 'function') music.toggleMute(); } catch (e) { /* ignore */ }
    setTimeout(function () { if (_open && _tab === 'music') renderTab(); }, 100);
  }));
  _content.appendChild(note('3000 Studios radio — verified tracks only, shuffled.'));
}

function renderTab() {
  if (!_content) return;
  try {
    stopMapTimer();
    _content.innerHTML = '';
    Object.keys(_tabBtns).forEach(function (id) {
      var b = _tabBtns[id];
      if (b) b.classList.toggle('active', id === _tab);
    });
    if (_tab === 'map') renderMapTab();
    else if (_tab === 'inventory') renderInventoryTab();
    else if (_tab === 'shop') renderShopTab();
    else if (_tab === 'customize') renderCustomizeTab();
    else if (_tab === 'settings') renderSettingsTab();
    else if (_tab === 'music') renderMusicTab();
    else renderMapTab();
  } catch (e) {
    try { console.warn('[phone] tab render failed:', e); } catch (e2) { /* ignore */ }
  }
}

/* ------------------------------------------------------------------ */
/* keyboard — Tab toggles; Escape closes (and must not also pop help)  */
/* ------------------------------------------------------------------ */

function onKeyDown(e) {
  try {
    if (!e || !e.code) return;
    if (e.code === PHONE_KEY) {
      /* Tab is the phone key. Don't hijack it while the user is typing
         in a real text field inside the phone (none exist today, but
         future shop/customize inputs must keep Tab). */
      var tag = (e.target && e.target.tagName) ? String(e.target.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      e.preventDefault();
      togglePhone();
      return;
    }
    if (e.code === 'Escape' && _open) {
      /* Base step() opens the help panel on the menu (Escape) edge every
         frame, so one Escape press would close the phone AND pop help.
         This listener runs on window in the capture phase, ahead of the
         input module's bubble-phase keydown, so stopPropagation() here
         keeps the menu edge from ever being raised for this press. */
      e.preventDefault();
      e.stopPropagation();
      closePhone();
    }
  } catch (err) { /* keyboard must never throw */ }
}

/* ------------------------------------------------------------------ */
/* init — never throws, Node-safe                                      */
/* ------------------------------------------------------------------ */

export function init(ctx) {
  try {
    _ctx = ctx || null;
    if (!hasDom()) return false; /* Node / harness: nothing to build, game unaffected */
    buildPhoneProp();
    buildDom();
    addHudButton();
    if (typeof window !== 'undefined' && window && window.addEventListener) {
      window.addEventListener('keydown', onKeyDown, true);
    }
    try {
      if (_ctx && typeof _ctx.registerUpdate === 'function') _ctx.registerUpdate(update);
    } catch (e) { /* frame updates are optional — Tab/button still work */ }
    return true;
  } catch (e) {
    try { console.warn('[phone] init failed (game still playable):', e); } catch (e2) { /* ignore */ }
    return false;
  }
}

export default {
  init: init,
  update: update,
  openPhone: openPhone,
  openSettings: openSettings,
  closePhone: closePhone,
  togglePhone: togglePhone,
  isOpen: isOpen,
  PHONE_KEY: PHONE_KEY
};
