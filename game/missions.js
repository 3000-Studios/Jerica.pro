/* MISSIONS — data-driven free-roam missions for Jerica's City
   (JC-BUILD T2). This is the foundation Train 4's story campaign builds
   on: a mission is plain DATA, never code —

     { id, giver, title, text, pattern, target | targets | items,
       seconds?, reward }

   Patterns (see docs/CONNECTED-CITIES.md "Mission patterns"):
     'goto'    — walk to target {x, z, r?}; done on arrival.
     'collect' — N glowing pickups (items: [{x, z}...]) spawn while the
                 mission is active; touch each one; done at N.
     'deliver' — stage 1: reach target (the pickup point); stage 2:
                 reach targets[1] (the recipient). Two targets total.
     'escort'  — the giver figure follows Jerica; done when the GIVER
                 reaches target. (Escort-lite: no enemies, no fail.)
     'timed'   — reach each of targets[] in order before the shared
                 countdown (seconds) runs out; fail = talk to the giver
                 and try again, no penalty.

   Progress lives in the save as save.missions = { active, progress,
   completed[] } — additive, save key unchanged. Progress shape:
   { stage, count, tLeft } (stage = target index for deliver/timed,
   count = pickups for collect, tLeft = seconds left for timed).
   Rewards are coins into save.coins, granted ONCE on completion
   (the id lands in save.missions.completed and can never re-grant).
   Talk-to-giver: walk close + press E / tap USE (the dad.js prompt
   convention). The active mission drives the shared #objective line
   via ctx.setObjective; the Jeep race (jeep.js) may borrow that line
   while it runs — missions never overwrite it mid-race.
   Self-contained like the other feature modules: THREE comes from
   ctx, every DOM access guarded, init() never throws.
   V27 perfection: colourblind-safe shape+colour markers, clearer
   reward feedback, per-frame allocation cuts (cached giver keys,
   scratch player pos, one active-giver lookup per frame). */
import { markerStyle, rewardFeedback, progressFeedback } from './perfection.js';

export var MISSION_DEFS = [
  {
    id: 'pippa-tower-steps', giver: 'pippa', pattern: 'goto',
    title: 'The Tower Steps',
    text: 'Pippa is planning a café terrace party and needs the tower steps scouted. Stand at the glowing ring by Jerica Tower!',
    target: { x: 0, z: -16, r: 3 },
    reward: 20
  },
  {
    id: 'grumble-lost-stars', giver: 'grumble', pattern: 'collect',
    title: 'Grumble\'s Lost Stars',
    text: 'Grumble dropped his five lucky stars all over the plaza (he was NOT running, whatever he says). Pick them all up!',
    items: [
      { x: -6, z: 18 }, { x: 7, z: 22 }, { x: -12, z: -2 },
      { x: 12, z: 4 }, { x: 2, z: 34 }
    ],
    reward: 30
  },
  {
    id: 'chunk-bubble-tea', giver: 'chunk', pattern: 'deliver',
    title: 'Bubble Tea for Chunk',
    text: 'Chunk is thirsty work being a mascot. Pick up a bubble tea at the café counter, then bring it to Chunk by the south plaza!',
    target: { x: 24, z: 20.5, r: 2.2 },
    targets: [{ x: 24, z: 20.5, r: 2.2 }, { x: 10, z: 32, r: 2.6 }],
    reward: 35
  },
  {
    id: 'bibi-big-tour', giver: 'bibi', pattern: 'escort',
    title: 'Bibi\'s Big Tour',
    text: 'Bibi of the Funny Five is new in town! Walk her to the tower steps — she\'ll follow you. Slow down if she falls behind!',
    target: { x: 0, z: -16, r: 3.5 },
    reward: 40
  },
  {
    id: 'zip-lightning-tour', giver: 'zip', pattern: 'timed',
    title: 'Zip\'s Lightning Tour',
    text: 'Zip bet the Funny Five that nobody can touch all three street rings before the timer runs out. Prove Zip wrong!',
    targets: [
      { x: 0, z: -44, r: 3.5 }, { x: -44, z: 0, r: 3.5 }, { x: 0, z: 44, r: 3.5 }
    ],
    seconds: 120,
    reward: 50
  },
  /* JC-BUILD T3 expansion missions — one per new district. The
     deliver pattern reads its stage lines from the def
     (pickupText / dropText) when present; Train 2's bubble-tea
     lines remain the defaults. */
  {
    id: 'marla-parcel-delivery', giver: 'marla', pattern: 'deliver',
    title: 'Marla\'s Market Delivery',
    text: 'Marla needs a parcel picked up at the Crystal Market stall row and delivered to the Boutique on Crystal Lane. Two stops, easy coins!',
    target: { x: 72, z: -38, r: 2.6 },
    targets: [{ x: 72, z: -38, r: 2.6 }, { x: 80.5, z: -10, r: 2.6 }],
    pickupText: 'pick up the parcel at the Crystal Market',
    dropText: 'deliver the parcel to the Boutique door',
    reward: 45
  },
  {
    id: 'sandy-shell-sweep', giver: 'sandy', pattern: 'collect',
    title: 'Sandy\'s Shell Sweep',
    text: 'The tide left six big shells all over Starlight Beach. Sandy needs the sand clean for sunset — pick them all up!',
    items: [
      { x: 12, z: 68 }, { x: -16, z: 74 }, { x: 26, z: 80 },
      { x: -40, z: 64 }, { x: 52, z: 72 }, { x: 0, z: 82 }
    ],
    pickupLabel: 'shells',
    pickupEmoji: '🐚',
    itemColor: '#ffd9a0',
    reward: 40
  },
  /* JC-BUILD T5 expansion missions — one per new district, same
     data-only pattern as T3. */
  {
    id: 'fifi-lost-balloons', giver: 'fifi', pattern: 'collect',
    title: 'Fifi\'s Lost Balloons',
    text: 'A gust of wind scattered six of Fifi\'s fairground balloons all over Dreamland! Catch them all before they float away!',
    items: [
      { x: -60, z: -30 }, { x: -90, z: -44 }, { x: -58, z: 20 },
      { x: -88, z: 36 }, { x: -64, z: 40 }, { x: -72, z: -46 }
    ],
    pickupLabel: 'balloons',
    pickupEmoji: '🎈',
    itemColor: '#ff8fb0',
    reward: 45
  },
  {
    id: 'nova-cupcake-rounds', giver: 'nova', pattern: 'collect',
    title: 'Nova\'s Cupcake Rounds',
    text: 'Neighbor Nova baked too many cupcakes (again!). She hands you a tray — deliver one to each glowing porch on Rainbow Row!',
    items: [
      { x: -36, z: -81.6 }, { x: 24, z: -81.6 }, { x: -24, z: -70.4 }
    ],
    pickupLabel: 'cupcakes',
    pickupEmoji: '🧁',
    itemColor: '#ffb3d9',
    reward: 40
  },
  /* V26 upgrade wave — five kid-friendly missions (markers, rewards
     and save come free from the data-driven engine above). */
  {
    id: 'luna-lost-kites', giver: 'luna', pattern: 'collect',
    title: "Luna's Lost Kites",
    text: 'The plaza breeze carried off five of Luna\'s rainbow kites! Catch them all before snack time!',
    items: [
      { x: -24, z: 14 }, { x: 18, z: 38 }, { x: -34, z: -8 },
      { x: 30, z: -30 }, { x: -6, z: 44 }
    ],
    pickupLabel: 'kites', pickupEmoji: '🪁', itemColor: '#b78cff',
    reward: 45
  },
  {
    id: 'benny-book-delivery', giver: 'benny', pattern: 'deliver',
    title: "Benny's Book Delivery",
    text: 'Benny borrowed a storybook from the café reading nook. Pick it up, then bring it to the tower steps reading circle!',
    target: { x: 20, z: 12, r: 2.6 },
    targets: [{ x: 20, z: 12, r: 2.6 }, { x: 0, z: -16, r: 3 }],
    pickupText: 'pick up the storybook at the café',
    dropText: 'deliver the storybook to the tower steps',
    reward: 40
  },
  {
    id: 'coco-starfish-sweep', giver: 'coco', pattern: 'collect',
    title: "Coco's Starfish Sweep",
    text: 'Six friendly starfish washed up on Starlight Beach and need a lift back to the waterline. Scoop them all up!',
    items: [
      { x: -36, z: 78 }, { x: -10, z: 84 }, { x: 16, z: 76 },
      { x: 38, z: 82 }, { x: 58, z: 70 }, { x: -54, z: 72 }
    ],
    pickupLabel: 'starfish', pickupEmoji: '⭐', itemColor: '#ff9e7a',
    reward: 45
  },
  {
    id: 'milo-rainbow-parade', giver: 'milo', pattern: 'escort',
    title: "Milo's Rainbow Parade",
    text: 'Milo is leading a tiny parade to Rainbow Row and needs a parade buddy. Walk with Milo — he will follow you!',
    target: { x: 0, z: -76, r: 3.5 },
    escortText: 'walk Milo to Rainbow Row',
    reward: 50
  },
  {
    id: 'tara-treat-trail', giver: 'tara', pattern: 'timed',
    title: "Tara's Treat Trail",
    text: 'Tara hid four treat rings around Dreamland and the plaza. Zoom through every ring before the timer runs out!',
    targets: [
      { x: -58, z: 8, r: 3.5 }, { x: -70, z: -34, r: 3.5 },
      { x: -44, z: 24, r: 3.5 }, { x: -16, z: 24, r: 3.5 }
    ],
    seconds: 150,
    reward: 55
  }
];

/* The cast: one standing figure per giver (Chunk is the aquarium
   mascot; Grumble the troll; Bibi + Zip are Funny Five members; Pippa
   runs the Crystal Café). Positions are open ground, clear of every
   building collider and of DAD's parking lane. */
export var GIVERS = {
  pippa: { name: 'Pippa', role: 'Crystal Café owner', x: 17, z: 10.5, color: '#ff9ecf', hair: '#7b2fbe', h: 1.55 },
  grumble: { name: 'Grumble', role: 'the troll', x: -14, z: 36, color: '#7fae5a', hair: '#3a5a2a', h: 1.15 },
  chunk: { name: 'Chunk', role: 'city mascot', x: 10, z: 33.5, color: '#ffd21f', hair: '#ff7a1a', h: 1.3 },
  bibi: { name: 'Bibi', role: 'Funny Five', x: -14, z: 4, color: '#7fd4ff', hair: '#2a4a7a', h: 1.25 },
  zip: { name: 'Zip', role: 'Funny Five', x: 28, z: 14, color: '#b6ff42', hair: '#ff2bd1', h: 1.25 },
  /* JC-BUILD T3: one giver per new district, standing on open
     ground in their own district (Marla in the market square,
     Sandy on the sand by the boardwalk). */
  marla: { name: 'Marla', role: 'Crystal Market keeper', x: 76, z: 37.5, color: '#ffb347', hair: '#8a4a2a', h: 1.5 },
  sandy: { name: 'Sandy', role: 'Starlight Beach keeper', x: 6, z: 61.5, color: '#7fe3b0', hair: '#f2d06b', h: 1.45 },
  /* JC-BUILD T5: one giver per new district — Fifi on the Dreamland
     midway, Nova inside her own house in the Rainbow Estates. */
  fifi: { name: 'Fifi', role: 'Dreamland fairground host', x: -70, z: -18, color: '#ff8fb0', hair: '#ffd21f', h: 1.45 },
  nova: { name: 'Nova', role: 'Rainbow Estates neighbour', x: -13.5, z: -90.5, color: '#7fd4ff', hair: '#ff5da2', h: 1.5 },
  /* V26 upgrade wave givers — open ground near their mission areas. */
  luna: { name: 'Luna', role: 'kite maker', x: -20, z: 24, color: '#b78cff', hair: '#2a2a6a', h: 1.35 },
  benny: { name: 'Benny', role: 'book buddy', x: 14, z: -24, color: '#7fe3b0', hair: '#5a3a1a', h: 1.3 },
  coco: { name: 'Coco', role: 'beach helper', x: -22, z: 66, color: '#ff9e7a', hair: '#7a2a4a', h: 1.4 },
  milo: { name: 'Milo', role: 'parade leader', x: -8, z: -52, color: '#ffd21f', hair: '#2a7a4a', h: 1.25 },
  tara: { name: 'Tara', role: 'Dreamland baker', x: -54, z: -2, color: '#ff8fb0', hair: '#4a2a7a', h: 1.45 }
};

export var TALK_RANGE = 2.8;

/* JC-BUILD T4: extra-def registry + story gate. Story campaign defs
   (game/story.js) are ordinary mission defs flagged story:true with a
   `next` chain; they register here so missionById / ensureMissionSave
   / the live engine treat them exactly like free-roam defs, with ONE
   difference: a story def is only OFFERED when the installed story
   gate says it is the chain's current link (storyGateFn(def, save)).
   Free-roam offers (nextMission) never return story defs, so the two
   queues interleave without colliding — the shared save.missions
   active slot is the objective-ownership rule, as always. */
var EXTRA_DEFS = [];
var storyGateFn = null;

export function registerMissionDefs(defs) {
  var added = 0;
  (defs || []).forEach(function (d) {
    if (d && d.id && !missionById(d.id)) { EXTRA_DEFS.push(d); added += 1; }
  });
  return added;
}

export function setStoryGate(fn) {
  storyGateFn = typeof fn === 'function' ? fn : null;
  return storyGateFn;
}

export function allMissionDefs() { return MISSION_DEFS.concat(EXTRA_DEFS); }

export function missionById(id) {
  for (var i = 0; i < MISSION_DEFS.length; i++) if (MISSION_DEFS[i].id === id) return MISSION_DEFS[i];
  for (var j = 0; j < EXTRA_DEFS.length; j++) if (EXTRA_DEFS[j].id === id) return EXTRA_DEFS[j];
  return null;
}

/* The story def currently on offer (chain order = registration
   order), or null. Pure given the installed gate — unit-tested. */
export function storyOffer(ms, save) {
  if (!storyGateFn || !ms) return null;
  for (var i = 0; i < EXTRA_DEFS.length; i++) {
    var d = EXTRA_DEFS[i];
    if (!d.story) continue;
    if (ms.completed.indexOf(d.id) >= 0) continue;
    try { if (storyGateFn(d, save)) return d; } catch (e) { /* a bad gate never breaks offers */ }
  }
  return null;
}

export function freshProgress(def) {
  return { stage: 0, count: 0, tLeft: def && def.pattern === 'timed' ? def.seconds : null };
}

/* The current objective point for a mission in progress, or null when
   the mission has no spatial target left. Pure — unit-tested. */
export function targetFor(def, progress) {
  if (!def || !progress) return null;
  if (def.pattern === 'goto' || def.pattern === 'escort') return def.target || null;
  if (def.pattern === 'deliver' || def.pattern === 'timed') {
    var list = def.targets || [];
    return progress.stage < list.length ? list[progress.stage] : null;
  }
  return null; /* collect: targets are the remaining items, handled live */
}

/* Advance progress by one satisfied step ('reach' a target or
   'collect' a pickup). Returns { progress, done }. Pure — unit-tested. */
export function advanceProgress(def, progress, kind) {
  var p = { stage: progress.stage || 0, count: progress.count || 0, tLeft: progress.tLeft == null ? null : progress.tLeft };
  if (kind === 'collect') {
    p.count += 1;
    return { progress: p, done: p.count >= (def.items ? def.items.length : 0) };
  }
  /* 'reach' */
  if (def.pattern === 'goto' || def.pattern === 'escort') return { progress: p, done: true };
  if (def.pattern === 'deliver' || def.pattern === 'timed') {
    p.stage += 1;
    return { progress: p, done: p.stage >= (def.targets ? def.targets.length : 0) };
  }
  return { progress: p, done: false };
}

export function ensureMissionSave(save) {
  if (!save.missions || typeof save.missions !== 'object') {
    save.missions = { active: null, progress: null, completed: [] };
  }
  if (!Array.isArray(save.missions.completed)) save.missions.completed = [];
  if (typeof save.missions.active !== 'string') save.missions.active = null;
  if (save.missions.active && !missionById(save.missions.active)) {
    save.missions.active = null; save.missions.progress = null;
  }
  if (save.missions.active && (!save.missions.progress || typeof save.missions.progress !== 'object')) {
    save.missions.progress = freshProgress(missionById(save.missions.active));
  }
  return save.missions;
}

/* First FREE-ROAM mission (in def order) not yet completed — the
   next free-roam offer. Story defs are never returned here; they are
   offered through storyOffer() under the story gate. */
export function nextMission(ms) {
  for (var i = 0; i < MISSION_DEFS.length; i++) {
    if (MISSION_DEFS[i].story) continue;
    if (ms.completed.indexOf(MISSION_DEFS[i].id) < 0) return MISSION_DEFS[i];
  }
  return null;
}

/* ---------------- figures (dad.js-style procedural people) -------- */
export function buildFigure(T, spec) {
  function mat(color, rough) {
    return new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.8 : rough, metalness: 0 });
  }
  function mesh(geo, material, x, y, z, parent, name) {
    var o = new T.Mesh(geo, material);
    o.position.set(x, y, z);
    if (name) o.name = name;
    o.castShadow = true;
    parent.add(o);
    return o;
  }
  var h = spec.h || 1.3;
  var g = new T.Group(); g.name = 'giver-' + spec.name.toLowerCase();
  var body = mesh(new T.CylinderGeometry(h * 0.16, h * 0.21, h * 0.55, 10), mat(spec.color, 0.85), 0, h * 0.42, 0, g, 'body');
  body.scale.z = 0.8;
  var head = mesh(new T.SphereGeometry(h * 0.13, 12, 10), mat('#F1C27D', 0.6), 0, h * 0.82, 0, g, 'head');
  head.scale.set(0.92, 1.05, 0.97);
  var cap = mesh(new T.SphereGeometry(h * 0.135, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(spec.hair, 0.9), 0, h * 0.86, 0, g, 'hair');
  cap.scale.set(0.97, 0.8, 1.0);
  [-1, 1].forEach(function (s) {
    mesh(new T.CylinderGeometry(h * 0.045, h * 0.04, h * 0.3, 8), mat('#2B3550', 0.85), s * h * 0.09, h * 0.07, 0, g, 'leg');
    mesh(new T.SphereGeometry(h * 0.028, 8, 6), mat('#F1C27D', 0.6), s * h * 0.2, h * 0.52, 0, g, 'hand');
  });
  /* name label: canvas plane above the head (jerica-game signTexture
     pattern — fillRect/fillText only, harness-stub safe) */
  try {
    if (typeof document !== 'undefined' && document.createElement) {
      var cv = document.createElement('canvas'); cv.width = 256; cv.height = 56;
      var c2 = cv.getContext('2d');
      c2.clearRect(0, 0, 256, 56);
      c2.font = '900 34px system-ui, sans-serif';
      c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.fillStyle = '#ff5da2'; c2.fillText(spec.name.toUpperCase(), 128, 30);
      c2.fillStyle = '#ffffff'; c2.fillText(spec.name.toUpperCase(), 128, 28);
      var tex = new T.CanvasTexture(cv);
      if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
      var label = new T.Mesh(new T.PlaneGeometry(1.7, 0.37),
        new T.MeshBasicMaterial({ map: tex, transparent: true, fog: false, side: T.DoubleSide }));
      label.position.set(0, h + 0.32, 0);
      label.name = 'giver-label';
      g.add(label);
      g.userData.label = label;
    }
  } catch (e) { /* labels are a bonus */ }
  g.position.set(spec.x, 0, spec.z);
  return g;
}

function noopApi() {
  return {
    update: function () {},
    get state() { return { active: null, completed: 0, available: 0 }; },
    dispose: function () {}
  };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.THREE || !ctx.G) return noopApi();
    var T = ctx.THREE, G = ctx.G, save = ctx.save || {};
    var ms = ensureMissionSave(save);
    var scene = G.scene || null;
    var hasDom = typeof document !== 'undefined' && document && document.createElement;

    function play(name) { try { if (ctx.audio && ctx.audio.play) ctx.audio.play(name); } catch (e) {} }
    function say(msg, msDur) { try { if (ctx.toast) ctx.toast(msg, msDur); } catch (e) {} }
    function persist() { try { if (ctx.persist) ctx.persist(); } catch (e) {} }
    var _pp = { x: 0, z: 24, y: 0 }; /* scratch — step() allocates nothing */
    function playerPos() {
      if (G.player) { _pp.x = G.player.x; _pp.z = G.player.z; _pp.y = G.player.y || 0; }
      else { _pp.x = 0; _pp.z = 24; _pp.y = 0; }
      return _pp;
    }
    function a11y() {
      try { return (ctx.a11y && ctx.a11y.get) ? ctx.a11y.get() : null; } catch (e) { return null; }
    }
    function dist(ax, az, bx, bz) { var dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); }

    /* --- giver figures --- */
    var figures = {};
    Object.keys(GIVERS).forEach(function (key) {
      try {
        var f = buildFigure(T, GIVERS[key]);
        if (scene) scene.add(f);
        figures[key] = f;
      } catch (e) { /* a missing giver never kills the system */ }
    });

    /* --- target ring + collect stars (built once, shown on demand) --- */
    var ring = null, ringMat = null;
    var stars = [];
    try {
      if (scene) {
        ringMat = new T.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.85, side: T.DoubleSide, fog: false });
        ring = new T.Group();
        ring.visible = false;
        ring.name = 'mission-target-ring';
        var disc = new T.Mesh(new T.RingGeometry(1.6, 2.0, 28), ringMat);
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.06;
        ring.add(disc);
        var beamMat = new T.MeshBasicMaterial({ color: 0xffd21f, transparent: true, opacity: 0.22, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
        var beam = new T.Mesh(new T.CylinderGeometry(1.7, 1.7, 14, 12, 1, true), beamMat);
        beam.position.y = 7;
        beam.name = 'mission-target-beam';
        ring.add(beam);
        /* V27 colourblind-safe marker: a distinct 3D shape floats over
           the ring per mission pattern (diamond/square/triangle/star),
           so the marker reads by shape, not colour alone. Geometry is
           swapped from a cached set; material colour follows the
           Okabe-Ito marker palette (perfection.markerStyle). */
        var shapeMat = new T.MeshBasicMaterial({ color: 0xffd21f, fog: false });
        var shapeMesh = new T.Mesh(new T.OctahedronGeometry(0.85), shapeMat);
        shapeMesh.position.y = 3.4;
        shapeMesh.name = 'mission-target-shape';
        ring.add(shapeMesh);
        ring.userData.shapeMesh = shapeMesh;
        ring.userData.shapeMat = shapeMat;
        ring.userData.beamMat = beamMat;
        ring.userData.shapeGeos = {
          ring: new T.TorusGeometry(0.7, 0.22, 10, 20),
          diamond: new T.OctahedronGeometry(0.85),
          square: new T.BoxGeometry(1.15, 1.15, 1.15),
          triangle: new T.ConeGeometry(0.95, 1.5, 3),
          star: new T.IcosahedronGeometry(0.82, 0) /* faceted star-ball, distinct from collect diamond */
        };
        scene.add(ring);
      }
    } catch (e) { ring = null; }

    function spawnStars(def) {
      clearStars();
      if (!scene) return;
      def.items.forEach(function (it, i) {
        try {
          var m = new T.Mesh(new T.OctahedronGeometry(0.42),
            new T.MeshStandardMaterial({ color: def.itemColor || '#ffd21f', emissive: def.itemColor || '#ffb700', emissiveIntensity: 1.1, roughness: 0.25 }));
          m.position.set(it.x, 0.95, it.z);
          m.name = 'mission-star-' + i;
          m.castShadow = true;
          scene.add(m);
          stars.push({ mesh: m, x: it.x, z: it.z, taken: false });
        } catch (e) { /* skip a star */ }
      });
    }
    function clearStars() {
      stars.forEach(function (s) { try { if (scene) scene.remove(s.mesh); } catch (e) {} });
      stars = [];
    }

    /* --- prompt (dad.js convention, stacked above DAD's) --- */
    var promptEl = null;
    if (hasDom) {
      try {
        promptEl = document.createElement('div');
        promptEl.id = 'missionPrompt';
        promptEl.style.cssText = 'position:absolute;left:50%;bottom:148px;transform:translateX(-50%);z-index:20;display:none;background:rgba(10,16,34,.88);color:#fff;border:1px solid #ff5da2;border-radius:999px;padding:8px 16px;font:600 15px/1.4 system-ui,sans-serif;pointer-events:none';
        /* JC-P4-03: prompt lives inside #app — body-level z-20 sat UNDER
           the opaque z-40 #game shell and never painted (same bug class
           as the HUD buttons). Inside #app it is above the canvas and
           below the z-40 help panel. */
        (document.getElementById('app') || document.body).appendChild(promptEl);
      } catch (e) { promptEl = null; }
    }

    /* --- objective ownership --- */
    var desiredObjective = null; /* string missions want on #objective */
    var desiredDone = false;
    var objTimer = 0;
    function raceActive() {
      try {
        var j = ctx.modules && ctx.modules.jeep;
        return !!(j && j.state && j.state.race && j.state.race.active);
      } catch (e) { return false; }
    }
    function refreshObjective() {
      var def = ms.active ? missionById(ms.active) : null;
      if (def) {
        var p = ms.progress;
        var txt = markerStyle(def.pattern).glyph + ' ' + def.title + ' — ';
        if (def.pattern === 'collect') txt += (def.pickupLabel || 'stars') + ' found: ' + (p.count || 0) + '/' + def.items.length;
        else if (def.pattern === 'timed') {
          var tgt = targetFor(def, p);
          txt += 'ring ' + ((p.stage || 0) + 1) + '/' + def.targets.length + ' · ' + Math.max(0, Math.ceil(p.tLeft || 0)) + 's left';
          if (!tgt) txt = def.title;
        } else if (def.pattern === 'deliver') txt += (p.stage === 0 ? (def.pickupText || 'pick up the bubble tea at the café counter') : (def.dropText || 'deliver it to Chunk!'));
        else if (def.pattern === 'escort') txt += def.escortText || ('walk ' + GIVERS[def.giver].name + ' to the tower steps');
        else txt += 'head to the glowing ring!';
        desiredObjective = txt; desiredDone = false;
      } else if (G.foundCafe) {
        var sOffer = storyOffer(ms, save);
        var next = sOffer || nextMission(ms);
        if (next) {
          desiredObjective = (sOffer ? '📖 Story: talk to ' : 'New mission: talk to ') + GIVERS[next.giver].name + ' — "' + next.title + '"';
          desiredDone = false;
        } else {
          desiredObjective = 'All missions complete — Diamond Downtown is yours. Explore!';
          desiredDone = true;
        }
      } else {
        desiredObjective = null; /* the café objective owns the line */
      }
    }
    function applyObjective() {
      if (desiredObjective == null || raceActive()) return;
      try { if (ctx.setObjective) ctx.setObjective(desiredObjective, desiredDone); } catch (e) {}
    }

    /* --- mission lifecycle --- */
    function accept(def) {
      ms.active = def.id;
      ms.progress = freshProgress(def);
      if (def.pattern === 'collect') spawnStars(def);
      play('sparkle'); /* V27: brief cue; 'jingle' is DAD's 7 s dance loop */
      say('⭐ Mission started: ' + def.title + ' — ' + def.text, 6000);
      refreshObjective(); applyObjective();
      persist();
      /* JC-BUILD T4: story hook — story.js brackets its missions
         with cutscenes through the shared ctx (read at call time,
         so a later-init module can install it). */
      try { if (typeof ctx.onMissionAccept === 'function') ctx.onMissionAccept(def); } catch (e) {}
    }
    function complete(def) {
      var reward = def.reward || 0;
      if (ms.completed.indexOf(def.id) < 0) {
        ms.completed.push(def.id);
        save.coins = (typeof save.coins === 'number' ? save.coins : 0) + reward;
      }
      ms.active = null; ms.progress = null;
      clearStars();
      if (ring) ring.visible = false;
      play('coin'); play('fanfare');
      /* V27 clearer reward feedback: earned + balance + book progress
         + who to talk to next, for every one of the 14 missions. */
      var nextDef = null;
      try { nextDef = storyOffer(ms, save) || nextMission(ms); } catch (e) { nextDef = null; }
      var fb = rewardFeedback(def, {
        balance: save.coins, completed: ms.completed.length,
        total: MISSION_DEFS.length,
        nextGiver: nextDef && GIVERS[nextDef.giver] ? GIVERS[nextDef.giver].name : null
      });
      say(fb.toast, 6000);
      refreshObjective();
      try { if (ctx.setObjective && !raceActive()) ctx.setObjective(def.title + ' — complete! +' + reward + ' coins', true); } catch (e) {}
      desiredObjective = null; /* let the completion line sit, then refresh takes over */
      objTimer = -3; /* re-assert the next-mission hint after a few seconds */
      persist();
      try { if (typeof ctx.onMissionComplete === 'function') ctx.onMissionComplete(def); } catch (e) {}
    }
    function failTimed(def) {
      ms.active = null; ms.progress = null;
      if (ring) ring.visible = false;
      say('⏰ Time! ' + GIVERS[def.giver].name + ' says: no worries — talk to me and try again!', 5000);
      refreshObjective(); applyObjective();
      persist();
    }

    /* resume an in-progress mission after a reload */
    (function resume() {
      var def = ms.active ? missionById(ms.active) : null;
      if (def && def.pattern === 'collect') spawnStars(def);
      if (def && def.pattern === 'collect' && ms.progress) {
        /* stars already picked stay picked */
        var n = ms.progress.count || 0;
        for (var i = 0; i < n && i < stars.length; i++) { stars[i].taken = true; stars[i].mesh.visible = false; }
      }
      refreshObjective();
    })();

    var S = { nearGiver: null, escortFig: null, age: 0, markerPattern: null };
    var giverKeys = Object.keys(GIVERS); /* cached: no per-frame Object.keys */

    /* JC-BUILD T4: the offer for one giver — the current story link
       first (it is the campaign's next beat), then the next free-roam
       mission. Either way a giver only ever offers their OWN mission,
       and the shared active slot keeps the queues from colliding. */
    function offerFor(key) {
      var so = storyOffer(ms, save);
      if (so && so.giver === key) return so;
      var nm = nextMission(ms);
      if (nm && nm.giver === key) return nm;
      return null;
    }
    function anyOffer() { return storyOffer(ms, save) || nextMission(ms); }

    function talkTo(key) {
      var def = ms.active ? missionById(ms.active) : null;
      if (def) {
        if (def.giver === key) {
          say(GIVERS[key].name + ': ' + def.text, 5000);
        } else {
          say(GIVERS[key].name + ' is cheering you on — finish "' + def.title + '" first!', 4000);
        }
        return;
      }
      var offer = offerFor(key);
      if (offer) { accept(offer); return; }
      var any = anyOffer();
      if (any) {
        say(GIVERS[key].name + ': ' + GIVERS[any.giver].name + ' has a job for you!', 4000);
      } else {
        say(GIVERS[key].name + ': You did every mission in town. Legend!', 4000);
      }
    }

    function step(dt, t) {
      S.age += dt;
      var pp = playerPos();
      var st = (G.input && G.input.state) || null;

      /* labels always face the camera (one active-giver lookup/frame) */
      var activeDef0 = ms.active ? missionById(ms.active) : null;
      var activeGiver = activeDef0 ? activeDef0.giver : null;
      giverKeys.forEach(function (k) {
        var f = figures[k];
        if (!f) return;
        if (f.userData.label && G.camera) {
          try { f.userData.label.quaternion.copy(G.camera.quaternion); } catch (e) {}
        }
        if (k !== activeGiver) {
          f.position.y = Math.abs(Math.sin(S.age * 2 + k.length)) * 0.03; /* idle bob */
        }
      });

      /* proximity + talk prompt */
      var near = null;
      giverKeys.forEach(function (k) {
        var f = figures[k];
        var fx = f ? f.position.x : GIVERS[k].x, fz = f ? f.position.z : GIVERS[k].z;
        if (dist(pp.x, pp.z, fx, fz) <= TALK_RANGE) near = k;
      });
      S.nearGiver = near;
      /* JC-P4-03: hide our prompt when a nearer shop wins E (shops.js
         arbitration — the shops step runs first each frame, so winsE is
         current). Otherwise both pills show while E goes to the counter. */
      var shopWins = false;
      try { var _sh = ctx && ctx.modules && ctx.modules.shops; if (_sh && _sh.winsE) shopWins = true; } catch (e) { shopWins = false; }
      if (promptEl) {
        if (near && !shopWins) {
          var def0 = ms.active ? missionById(ms.active) : null;
          var offer = !def0 ? offerFor(near) : null;
          /* JC-P4-04 (play-test #8, Pippa): when the ACTIVE mission
             already belongs to this giver, E only re-says the mission
             text as a toast (talkTo, below) — there is no dialog or
             cutscene to open; the story cutscenes play on accept /
             at the objective, not on re-talk. Showing "Talk to … —
             press E" promises a conversation that never comes, so
             hide the pill; the objective line already carries the
             instruction. E itself still works (re-says the hint). */
          if (def0 && def0.giver === near) {
            promptEl.style.display = 'none';
          } else {
            promptEl.textContent = (offer)
              ? (offer.story ? '📖 ' : '⭐ ') + GIVERS[near].name + ' has a mission: "' + offer.title + '" — press E / tap USE'
              : '💬 Say hi to ' + GIVERS[near].name + ' — press E / tap USE';
            promptEl.style.display = 'block';
          }
        } else promptEl.style.display = 'none';
      }
      if (near && st && st.interact) { st.interact = false; talkTo(near); }

      /* active mission progression */
      var def = ms.active ? missionById(ms.active) : null;
      if (def && ms.progress) {
        var p = ms.progress;
        if (def.pattern === 'collect') {
          var rmStars = !!(a11y() && a11y().reduceMotion);
          stars.forEach(function (s) {
            if (s.taken) return;
            if (!rmStars) {
              s.mesh.rotation.y += dt * 2.4;
              s.mesh.position.y = 0.95 + Math.sin(S.age * 3 + s.x) * 0.12;
            }
            if (dist(pp.x, pp.z, s.x, s.z) <= 1.5) {
              s.taken = true; s.mesh.visible = false;
              play('coin'); play('sparkle');
              var adv = advanceProgress(def, p, 'collect');
              ms.progress = adv.progress;
              say(progressFeedback(def.pickupEmoji || '⭐',
                def.pickupLabel ? def.pickupLabel.replace(/s$/, '') : 'Star',
                adv.progress.count, def.items.length));
              if (adv.done) complete(def); else { refreshObjective(); applyObjective(); persist(); }
            }
          });
        } else {
          var tgt = targetFor(def, p);
          if (ring && tgt) {
            ring.visible = true;
            ring.position.x = tgt.x; ring.position.z = tgt.z;
            var a11 = a11y();
            var rm = !!(a11 && a11.reduceMotion);
            if (ringMat) ringMat.opacity = rm ? 0.85 : 0.65 + Math.sin(S.age * 4) * 0.25;
            /* V27 marker style: colour + shape per pattern (cached swap) */
            if (S.markerPattern !== def.pattern) {
              S.markerPattern = def.pattern;
              var mst = markerStyle(def.pattern);
              try {
                if (ringMat) ringMat.color.setHex(mst.color);
                if (ring.userData.beamMat) ring.userData.beamMat.color.setHex(mst.color);
                if (ring.userData.shapeMat) ring.userData.shapeMat.color.setHex(mst.color);
                if (ring.userData.shapeMesh && ring.userData.shapeGeos[mst.shape]) {
                  ring.userData.shapeMesh.geometry = ring.userData.shapeGeos[mst.shape];
                }
              } catch (e) { /* marker styling is cosmetic */ }
            }
            if (ring.userData.shapeMesh) {
              ring.userData.shapeMesh.visible = !(a11 && a11.markerShapes === false);
              if (!rm) {
                ring.userData.shapeMesh.rotation.y += dt * 1.8;
                ring.userData.shapeMesh.position.y = 3.4 + Math.sin(S.age * 2.6) * 0.28;
              } else {
                ring.userData.shapeMesh.position.y = 3.4;
              }
            }
          } else if (ring) ring.visible = false;

          if (def.pattern === 'timed') {
            p.tLeft = (p.tLeft == null ? def.seconds : p.tLeft) - dt;
            if (p.tLeft <= 0) { failTimed(def); def = null; }
            else if (tgt && dist(pp.x, pp.z, tgt.x, tgt.z) <= (tgt.r || 3)) {
              play('checkpoint');
              var adv2 = advanceProgress(def, p, 'reach');
              ms.progress = adv2.progress;
              if (adv2.done) complete(def);
              else { say('🏁 Ring ' + adv2.progress.stage + '/' + def.targets.length + ' — go go go!'); refreshObjective(); applyObjective(); }
              def = ms.active ? missionById(ms.active) : null;
            }
          } else if (def && def.pattern === 'escort') {
            var fig = figures[def.giver];
            if (fig) {
              var fd = dist(fig.position.x, fig.position.z, pp.x, pp.z);
              if (fd > 2.2) {
                var sp = Math.min(5.2, 2 + fd * 0.9) * dt;
                var dx = pp.x - fig.position.x, dz = pp.z - fig.position.z;
                var len = Math.sqrt(dx * dx + dz * dz) || 1;
                fig.position.x += (dx / len) * sp;
                fig.position.z += (dz / len) * sp;
                fig.rotation.y = Math.atan2(dx, dz);
                fig.position.y = Math.abs(Math.sin(S.age * 9)) * 0.05;
              }
              if (tgt && dist(fig.position.x, fig.position.z, tgt.x, tgt.z) <= (tgt.r || 3.5)) {
                var home = GIVERS[def.giver];
                fig.position.set(home.x, 0, home.z);
                complete(def);
                def = null;
              }
            }
          } else if (def && tgt && dist(pp.x, pp.z, tgt.x, tgt.z) <= (tgt.r || 3)) {
            var adv3 = advanceProgress(def, p, 'reach');
            ms.progress = adv3.progress;
            if (adv3.done) complete(def);
            else {
              play('checkpoint');
              say('📦 Picked up! Now ' + (def.dropText || 'deliver it to Chunk!'));
              refreshObjective(); applyObjective(); persist();
            }
          }
        }
      } else if (ring) ring.visible = false;

      /* objective line housekeeping (throttled; never fights the race) */
      objTimer += dt;
      if (objTimer > 0.4) {
        objTimer = 0;
        if (desiredObjective == null && !ms.active) refreshObjective();
        if (ms.active) refreshObjective();
        applyObjective();
      }
    }

    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);

    var api = {
      update: step,
      get state() {
        return {
          active: ms.active,
          completed: ms.completed.length,
          available: MISSION_DEFS.length - ms.completed.length - (ms.active ? 1 : 0),
          progress: ms.progress ? { stage: ms.progress.stage, count: ms.progress.count } : null
        };
      },
      defs: MISSION_DEFS,
      givers: GIVERS,
      dispose: function () {
        try {
          Object.keys(figures).forEach(function (k) { if (scene) scene.remove(figures[k]); });
          clearStars();
          if (ring && scene) scene.remove(ring);
          if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl);
        } catch (e) {}
        if (active === api) active = null;
      }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[missions] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
