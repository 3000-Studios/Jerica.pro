/* DISTRICT 5 — RAINBOW RESIDENTIAL ESTATES (JC-BUILD T5).
   Real playable geometry north of District 1, built in the same
   patterns as game/district2.js / district3.js (the Train 3
   templates): procedural canvas textures (fillRect / fillText
   only), AABB colliders collected at build time from a pure
   exported builder, eye-level signage on the face the player sees.

   Layout (world coords, District 1 plaza ends at z = -48):
     - ground slab x -48..48, z -100..-52 (green lawns)
     - Rainbow Row: an east–west residential street at z = -76,
       crossed at x = 0 by District 1's north–south street, which
       already runs the full length of the world — that crossing is
       the road connection.
     - 8 houses in varied rainbow colour schemes: pitched (pyramid)
       roofs, doors + windows on the street face, little gardens
       with fences, flowers and mailboxes. Six face the street from
       the north row (z = -88), two from the south row (z = -64).
     - ONE enterable interior: Nova's house (north row, x -18..-6,
       z -93..-83), door on its south face onto Rainbow Row, built
       with the Crystal Café pattern — living room + kitchenette.
       Neighbor Nova (missions.js giver) lives inside.
     - a neighbourhood park at the east end (x 30..47, z -71..-57):
       lawn, a slide and a swing set as static geometry, a bench
       and a tree.
     - street lamps along Rainbow Row (emissive, day-cycle aware —
       the District 4 string-light convention).

   buildDistrict5(T, H) is pure geometry + colliders; H carries
   jerica-game.js's shared helpers. init(ctx) only ticks the lamp
   glow with the day cycle. Everything guarded — never throws. */
import { createTreeKit, shingleMaterial } from './trees.js?v=34';

export var DISTRICT5 = { minX: -48, maxX: 48, minZ: -100, maxZ: -52, rowZ: -76 };
export var NOVA_HOUSE = { minX: -18, maxX: -6, minZ: -93, maxZ: -83, doorX: -12, doorHalf: 1.1, face: 'south' };
export var PARK = { minX: 30, maxX: 47, minZ: -71, maxZ: -57 };

/* Solid houses: centre, wall colour, roof colour, row.
   'north' houses sit at z = -88 and face SOUTH onto the street;
   'south' houses sit at z = -64 and face NORTH. The north-row slot
   at x = -12 is NOT here — it is Nova's enterable house below. */
export var HOUSES = [
  { x: -36, z: -88, color: '#ff6b6b', roof: '#8a2f2f', side: 'north', name: 'ROSE COTTAGE' },
  { x: -24, z: -88, color: '#ffa94d', roof: '#8a5a1e', side: 'north', name: 'TANGERINE HOUSE' },
  { x: 12, z: -88, color: '#ffd93d', roof: '#7a5a10', side: 'north', name: 'SUNNY VILLA' },
  { x: 24, z: -88, color: '#6bcb77', roof: '#2f6b35', side: 'north', name: 'MINT HOUSE' },
  { x: 36, z: -88, color: '#4d96ff', roof: '#274a7a', side: 'north', name: 'SKY HOUSE' },
  { x: -24, z: -64, color: '#b983ff', roof: '#4a2a7a', side: 'south', name: 'LILAC LODGE' },
  { x: 24, z: -64, color: '#ff8fb0', roof: '#8a3a56', side: 'south', name: 'BLOSSOM HOUSE' }
];

export var LAMPS = [[-40, -81], [-20, -71], [0, -81], [20, -71], [40, -81]];

export function insideNovaHouse(x, z) {
  var s = NOVA_HOUSE;
  return x > s.minX + 0.4 && x < s.maxX - 0.4 && z > s.minZ + 0.4 && z < s.maxZ - 0.4;
}

/* Pure location label for the HUD status line (jerica-game step()). */
export function labelAt(x, z) {
  if (insideNovaHouse(x, z)) return 'Inside Nova\'s House';
  if (x >= PARK.minX && x <= PARK.maxX && z >= PARK.minZ && z <= PARK.maxZ) return 'Rainbow Park';
  if (x >= DISTRICT5.minX && x <= DISTRICT5.maxX && z >= DISTRICT5.minZ && z <= DISTRICT5.maxZ) {
    return 'Rainbow Residential Estates';
  }
  return null;
}

/* The full District 5 collider set — pure, Node-testable. */
export function buildDistrict5Colliders() {
  var out = [];
  HOUSES.forEach(function (hse) {
    out.push({ minX: hse.x - 5, maxX: hse.x + 5, minZ: hse.z - 4.5, maxZ: hse.z + 4.5 });
    /* mailbox at the front corner */
    var mz = hse.side === 'north' ? hse.z + 5.6 : hse.z - 5.6;
    out.push({ minX: hse.x + 3.9, maxX: hse.x + 4.5, minZ: mz - 0.3, maxZ: mz + 0.3 });
  });
  var s = NOVA_HOUSE, t = 0.4;
  /* Nova's house: south wall (z = maxZ) with the door gap at doorX */
  out.push({ minX: s.minX, maxX: s.doorX - s.doorHalf, minZ: s.maxZ - t / 2, maxZ: s.maxZ + t / 2 });
  out.push({ minX: s.doorX + s.doorHalf, maxX: s.maxX, minZ: s.maxZ - t / 2, maxZ: s.maxZ + t / 2 });
  out.push({ minX: s.minX, maxX: s.maxX, minZ: s.minZ - t / 2, maxZ: s.minZ + t / 2 });
  out.push({ minX: s.minX - t / 2, maxX: s.minX + t / 2, minZ: s.minZ, maxZ: s.maxZ });
  out.push({ minX: s.maxX - t / 2, maxX: s.maxX + t / 2, minZ: s.minZ, maxZ: s.maxZ });
  /* Nova's furniture: kitchen counter (north wall), sofa (west), table */
  out.push({ minX: -17.2, maxX: -11, minZ: -92.8, maxZ: -91.6 });
  out.push({ minX: -17.6, maxX: -16.2, minZ: -89.5, maxZ: -87.5 });
  out.push({ minX: -10.4, maxX: -8.6, minZ: -88.4, maxZ: -86.6 });
  /* mailbox for Nova's house */
  out.push({ minX: -8.1, maxX: -7.5, minZ: -82.2, maxZ: -81.6 });
  /* playground: slide block + swing frame line + bench + tree */
  out.push({ minX: 36.8, maxX: 39.6, minZ: -66.5, maxZ: -62.5 });
  out.push({ minX: 41.2, maxX: 45.4, minZ: -64.35, maxZ: -63.65 });
  out.push({ minX: 32.2, maxX: 34.6, minZ: -59.4, maxZ: -58.6 });
  out.push({ minX: 43.7, maxX: 44.7, minZ: -69.7, maxZ: -68.7 });
  /* street lamps */
  LAMPS.forEach(function (p) {
    out.push({ minX: p[0] - 0.25, maxX: p[0] + 0.25, minZ: p[1] - 0.25, maxZ: p[1] + 0.25 });
  });
  return out;
}

/* Lamp glow state filled by the build, ticked by init's update. */
var lampMats = [];

export function buildDistrict5(T, H) {
  lampMats = [];
  var group = new T.Group(); group.name = 'district5';
  var solidMeshes = [];
  var colliders = buildDistrict5Colliders();

  function std(color, rough, extra) {
    var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.9 : rough, metalness: 0.05 });
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function box(w, h, d, material, x, y, z, name, solid) {
    var m = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    if (name) m.name = name;
    group.add(m);
    if (solid) solidMeshes.push(m);
    return m;
  }
  function signPlane(text, color, w, h, x, y, z, ry, name) {
    var m = new T.Mesh(new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map: H.signTexture(text, color), transparent: true, fog: false }));
    m.position.set(x, y, z);
    m.rotation.y = ry || 0;
    m.name = name || ('sign-' + text.toLowerCase().replace(/[^a-z]+/g, '-'));
    group.add(m);
    return m;
  }
  function flat(w, d, material, x, y, z, name) {
    var m = new T.Mesh(new T.PlaneGeometry(w, d), material);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true;
    if (name) m.name = name;
    group.add(m);
    return m;
  }

  /* ground slab: green lawns */
  var lawnTex = H.canvasTex(256, 256, function (g) {
    var seed = 41, i;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    g.fillStyle = '#79b264'; g.fillRect(0, 0, 256, 256);
    for (i = 0; i < 900; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(90,140,70,0.5)' : 'rgba(160,210,130,0.45)';
      g.fillRect(rnd() * 256, rnd() * 256, 3, 2);
    }
  }, 16, 8);
  flat(96, 48, new T.MeshStandardMaterial({ map: lawnTex, roughness: 1 }), 0, 0.012, -76, 'estates-lawns');

  /* Rainbow Row: asphalt + sidewalks + a rainbow centre line */
  flat(92, 11.5, std('#b9a8cc', 1), 0, 0.018, -76, 'rainbow-row-sidewalks');
  flat(92, 8, std('#2a2a38', 1), 0, 0.024, -76, 'rainbow-row-road');
  var rowCols = ['#ff6b6b', '#ffa94d', '#ffd93d', '#6bcb77', '#4d96ff', '#b983ff'];
  for (var rx = -44, ri = 0; rx <= 44; rx += 8, ri++) {
    if (Math.abs(rx) < 5) continue; /* keep the x=0 crossing clear */
    var dash = new T.Mesh(new T.PlaneGeometry(3, 0.45), std(rowCols[ri % rowCols.length], 0.8));
    dash.rotation.x = -Math.PI / 2; dash.position.set(rx, 0.03, -76); group.add(dash);
  }

  /* district entrance sign at the street crossing (faces south,
     toward District 1 — the face the arriving player sees) */
  var poleMat = std('#2a2438', 0.5);
  [-3.4, 3.4].forEach(function (off) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.09, 0.12, 5.2, 8), poleMat);
    pole.position.set(off, 2.6, -58); pole.castShadow = true; group.add(pole);
  });
  signPlane('RAINBOW RESIDENTIAL ESTATES', '#ff8fb0', 13, 1.9, 0, 4.5, -57.6, 0, 'district5-sign');

  /* ---- solid rainbow houses ---- */
  var winMat = new T.MeshStandardMaterial({ color: new T.Color('#fff3b0'), emissive: new T.Color('#ffdf6b'), emissiveIntensity: 0.35, roughness: 0.3 });
  var fenceMat = std('#f4f0fa', 0.85);
  HOUSES.forEach(function (hse) {
    var face = hse.side === 'north' ? 1 : -1; /* +1: front faces +Z (south) */
    var fz = hse.z + face * 4.5;
    box(10, 4, 9, new T.MeshStandardMaterial({ map: H.plasterTexture(hse.color), roughness: 0.9 }),
      hse.x, 2, hse.z, 'house-' + hse.name.toLowerCase().replace(/[^a-z]+/g, '-'), true);
    var roof = new T.Mesh(new T.ConeGeometry(7.6, 2.8, 4), shingleMaterial(T, hse.roof));   /* shingles, not flat colour */
    roof.position.set(hse.x, 5.4, hse.z); roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.88); roof.castShadow = true; group.add(roof);
    /* door + windows on the street face. V32 (retest 2026-12-16):
       the plain brown door box / cream window boxes read as detached
       slabs protruding from the facade at close range. Now flush
       (0.05 proud, was 0.14), framed, with handle, step and window
       mullions so they read as door/windows from any distance. */
    var trimMatH = std('#f4f0fa', 0.85);
    box(1.34, 2.44, 0.1, trimMatH, hse.x, 1.22, fz + face * 0.03, null, false); /* door frame */
    box(1.1, 2.2, 0.08, std('#5a3a22', 0.8), hse.x, 1.1, fz + face * 0.05, 'house-door', false);
    box(0.86, 0.8, 0.03, std('#6e482a', 0.8), hse.x, 1.62, fz + face * 0.1, null, false); /* door panel */
    box(0.86, 0.7, 0.03, std('#6e482a', 0.8), hse.x, 0.62, fz + face * 0.1, null, false);
    var knob = new T.Mesh(new T.SphereGeometry(0.055, 8, 6), std('#ffd21f', 0.35));
    knob.position.set(hse.x + 0.4, 1.05, fz + face * 0.14); group.add(knob);
    box(1.5, 0.14, 0.55, std('#b9a8cc', 0.95), hse.x, 0.07, fz + face * 0.32, 'house-step', false);
    [-2.8, 2.8].forEach(function (off) {
      box(1.5, 1.3, 0.09, trimMatH, hse.x + off, 2.2, fz + face * 0.03, null, false); /* window frame */
      var win = new T.Mesh(new T.BoxGeometry(1.3, 1.1, 0.07), winMat);
      win.position.set(hse.x + off, 2.2, fz + face * 0.05); group.add(win);
      box(0.07, 1.1, 0.03, trimMatH, hse.x + off, 2.2, fz + face * 0.1, null, false); /* mullions */
      box(1.3, 0.07, 0.03, trimMatH, hse.x + off, 2.2, fz + face * 0.1, null, false);
      box(1.6, 0.1, 0.22, trimMatH, hse.x + off, 1.5, fz + face * 0.1, null, false); /* sill */
    });
    signPlane(hse.name, '#ffffff', 4.4, 0.7, hse.x, 3.4, fz + face * 0.14, face > 0 ? 0 : Math.PI, null);
    /* garden: front fence runs with a gate gap at the door path,
       flower dots, and the mailbox the collider list knows about */
    var gz = hse.z + face * 5.6;
    [-3.4, 3.4].forEach(function (off) {
      /* V32: pickets + rails instead of one solid slab (read as a
         gray slab intruding at close range in the retest). */
      for (var pk = -1.55; pk <= 1.56; pk += 0.39) {
        var picket = new T.Mesh(new T.BoxGeometry(0.13, 0.62, 0.05), fenceMat);
        picket.position.set(hse.x + off + pk, 0.31, gz); group.add(picket);
      }
      [0.18, 0.48].forEach(function (ry) {
        var rail = new T.Mesh(new T.BoxGeometry(3.4, 0.09, 0.04), fenceMat);
        rail.position.set(hse.x + off, ry, gz - face * 0.05); group.add(rail);
      });
    });
    var flowerCols = ['#ff5da2', '#ffd21f', '#ff7a1a'];
    for (var fi = 0; fi < 3; fi++) {
      var fl = new T.Mesh(new T.SphereGeometry(0.16, 8, 6), std(flowerCols[fi % 3], 0.7));
      fl.position.set(hse.x - 3.6 + fi * 0.7, 0.3, fz + face * 0.7); group.add(fl);
    }
    var mpost = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1.0, 8), poleMat);
    mpost.position.set(hse.x + 4.2, 0.5, gz); group.add(mpost);
    box(0.6, 0.35, 0.55, std('#e83a3a', 0.6), hse.x + 4.2, 1.1, gz, 'mailbox', false);
  });

  /* ---- Nova's house (Crystal Café pattern, door on the south face) ---- */
  (function buildNovaHouse() {
    var s = NOVA_HOUSE, t = 0.4, h = 4.2, cx = (s.minX + s.maxX) / 2, cz = (s.minZ + s.maxZ) / 2;
    var wallMat = new T.MeshStandardMaterial({ map: H.plasterTexture('#7fd4ff'), roughness: 0.9 });
    var trimMat = std('#2a6a9a', 0.8);
    function wall(w, d, x, z) {
      var m = new T.Mesh(new T.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, h / 2, z);
      m.castShadow = true; m.receiveShadow = true;
      group.add(m); solidMeshes.push(m);
      return m;
    }
    /* south wall with the door gap + lintel */
    wall(s.doorX - s.doorHalf - s.minX, t, (s.minX + s.doorX - s.doorHalf) / 2, s.maxZ);
    wall(s.maxX - (s.doorX + s.doorHalf), t, (s.doorX + s.doorHalf + s.maxX) / 2, s.maxZ);
    var lintel = new T.Mesh(new T.BoxGeometry(s.doorHalf * 2, h - 2.6, t), wallMat);
    lintel.position.set(s.doorX, 2.6 + (h - 2.6) / 2, s.maxZ); group.add(lintel); solidMeshes.push(lintel);
    wall(s.maxX - s.minX, t, cx, s.minZ);
    wall(t, s.maxZ - s.minZ, s.minX, cz);
    wall(t, s.maxZ - s.minZ, s.maxX, cz);
    /* pitched roof instead of the café filler: two slabs + a ridge */
    [-1, 1].forEach(function (sgn) {
      var slab = new T.Mesh(new T.BoxGeometry(7.6, 0.3, 6.4), shingleMaterial(T, '#6a4a7a'));
      slab.position.set(cx + sgn * 3.1, h + 1.35, cz);
      slab.rotation.z = -sgn * 0.62; slab.castShadow = true; group.add(slab); solidMeshes.push(slab);
    });
    var floor = flat(s.maxX - s.minX, s.maxZ - s.minZ, std('#c98a5a', 0.95), cx, 0.03, cz, 'nova-floor');
    floor.receiveShadow = true;
    var ceil = new T.Mesh(new T.PlaneGeometry(s.maxX - s.minX, s.maxZ - s.minZ), std('#fff6e8', 1));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.05, cz); group.add(ceil);
    signPlane("NOVA'S HOUSE", '#ffffff', 5.5, 1.0, cx, 3.2, s.maxZ + 0.55, 0, 'nova-sign');
    var glowMat = new T.MeshStandardMaterial({ color: new T.Color('#ffd21f'), emissive: new T.Color('#ffd21f'), emissiveIntensity: 1.2, roughness: 0.4 });
    [-1, 1].forEach(function (sgn) {
      var trim = new T.Mesh(new T.BoxGeometry(0.16, 2.6, 0.16), glowMat);
      trim.position.set(s.doorX + sgn * (s.doorHalf + 0.15), 1.3, s.maxZ + 0.25);
      group.add(trim);
    });
    /* living room: rug, sofa, TV · kitchenette: counter + table */
    flat(3.6, 2.6, std('#ff8fb0', 0.95), -14.5, 0.045, -88.5, 'nova-rug');
    box(1.4, 0.9, 2.0, std('#b983ff', 0.9), -16.9, 0.45, -88.5, 'nova-sofa', false);
    var tv = box(0.18, 1.1, 1.9, std('#141428', 0.4), -7.6, 1.5, -88.5, 'nova-tv', false);
    tv.castShadow = false;
    box(6.2, 1.05, 1.2, std('#f4f0fa', 0.7), -14.1, 0.53, -92.2, 'nova-counter', false);
    var table = new T.Mesh(new T.CylinderGeometry(0.9, 0.9, 0.07, 14), std('#8a5a3a', 0.7));
    table.position.set(-9.5, 0.74, -87.5); table.castShadow = true; group.add(table);
    var tleg = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.74, 8), std('#3a2a4a', 0.6));
    tleg.position.set(-9.5, 0.37, -87.5); group.add(tleg);
    signPlane('HOME SWEET HOME', '#ff8fb0', 4.2, 0.7, cx, 2.9, s.minZ + 0.3, Math.PI, 'nova-home-sign');
    var li = new T.PointLight(0xffe0b8, 20, 14, 1.6);
    li.position.set(cx, 3.6, cz); group.add(li);
  })();

  /* ---- Rainbow Park: lawn, slide, swings, bench, tree ---- */
  (function buildPark() {
    flat(PARK.maxX - PARK.minX, PARK.maxZ - PARK.minZ, std('#8fce74', 1), (PARK.minX + PARK.maxX) / 2, 0.025, (PARK.minZ + PARK.maxZ) / 2, 'rainbow-park-lawn');
    signPlane('RAINBOW PARK', '#6bcb77', 5.5, 0.9, 31, 2.0, -57.6, 0, 'park-sign');
    /* slide: steps + a sloped chute (static geometry) */
    var slideMat = std('#ff5da2', 0.5);
    box(1.6, 1.6, 1.2, std('#7fd4ff', 0.7), 38.2, 0.8, -65.8, 'park-slide-steps', false);
    var chute = box(1.2, 0.12, 3.6, slideMat, 38.2, 1.0, -63.6, 'park-slide', false);
    chute.rotation.x = 0.42;
    /* swings: two posts, a top bar, two hanging seats (static) */
    var frameMat = std('#2a6a9a', 0.5);
    [41.4, 45.2].forEach(function (px) {
      var post = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 2.6, 8), frameMat);
      post.position.set(px, 1.3, -64); post.castShadow = true; group.add(post);
    });
    var bar = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 4.2, 8), frameMat);
    bar.rotation.z = Math.PI / 2; bar.position.set(43.3, 2.6, -64); group.add(bar);
    [42.4, 44.2].forEach(function (px) {
      [-0.35, 0.35].forEach(function (off) {
        var rope = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 1.5, 6), frameMat);
        rope.position.set(px + off, 1.85, -64); group.add(rope);
      });
      box(0.9, 0.08, 0.4, std('#ffd21f', 0.7), px, 1.05, -64, 'park-swing-seat', false);
    });
    /* bench + tree */
    box(2.4, 0.12, 0.8, std('#8a5a3a', 0.85), 33.4, 0.55, -59, 'park-bench', false);
    box(2.4, 0.5, 0.15, std('#8a5a3a', 0.85), 33.4, 0.95, -59.35, null, false);
    /* a park deserves more than one sphere on a stick */
    var kit = createTreeKit(T);
    [[44.2,-69.2,'oak','leaf',1.15],[33,-68,'ornamental','blossom',1],
     [36.5,-58.5,'elm','leaf2',1.05],[45.5,-59,'ornamental','blossom',0.95],
     [31.5,-62,'oak','leaf2',0.9]].forEach(function (p, i) {
      var t = kit.tree(p[2], p[3], p[4]);
      t.position.set(p[0], 0, p[1]); t.rotation.y = i * 2.1; group.add(t);
    });
  })();

  /* street trees in the front yards — Rainbow Row was houses on bare lawn */
  (function () {
    var kit = createTreeKit(T);
    [[-42,-82],[-30,-82],[6,-82],[18,-82],[30,-82],[42,-82],
     [-38,-70],[-14,-70],[12,-70],[36,-70]].forEach(function (p, i) {
      var t = kit.tree(i % 3 === 1 ? 'ornamental' : i % 3 === 2 ? 'elm' : 'oak',
                       i % 3 === 1 ? 'blossom' : i % 2 ? 'leaf' : 'leaf2', 0.95 + (i % 4) * 0.08);
      t.position.set(p[0], 0, p[1]); t.rotation.y = i * 1.37; group.add(t);
    });
  })();

  /* ---- street lamps (day-cycle aware, District 4 convention) ---- */
  var lampGlass = new T.MeshStandardMaterial({
    color: new T.Color('#fff3b0'), emissive: new T.Color('#ffdf6b'),
    emissiveIntensity: 0.9, roughness: 0.4
  });
  lampMats.push(lampGlass);
  LAMPS.forEach(function (p) {
    var pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 4.4, 8), poleMat);
    pole.position.set(p[0], 2.2, p[1]); pole.castShadow = true; group.add(pole);
    var bulb = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), lampGlass);
    bulb.position.set(p[0], 4.55, p[1]); group.add(bulb);
  });

  return { group: group, solidMeshes: solidMeshes, colliders: colliders };
}

/* ---------------- live hooks (init): lamp glow follows the day
   cycle (shared convention with District 4's string lights). ---- */
function noopApi() {
  return { update: function () {}, get state() { return { houses: HOUSES.length + 1, lamps: 0 }; }, dispose: function () {} };
}

var active = null;

export function init(ctx) {
  try {
    if (!ctx || !ctx.G) return noopApi();
    function step() {
      try {
        var gfx = ctx.graphics;
        var t = gfx && typeof gfx.getDayTime === 'function' ? gfx.getDayTime() : NaN;
        var x = typeof t === 'number' && !isNaN(t) ? ((t % 1) + 1) % 1 : -1;
        var inten = x < 0 ? 0.9 : (x < 0.16 || x > 0.9) ? 1.7 : 0.55;
        for (var j = 0; j < lampMats.length; j++) lampMats[j].emissiveIntensity = inten;
      } catch (e) { /* lamp glow is decorative */ }
    }
    if (typeof ctx.registerUpdate === 'function') ctx.registerUpdate(step);
    var api = {
      update: step,
      get state() { return { houses: HOUSES.length + 1, lamps: lampMats.length }; },
      dispose: function () { if (active === api) active = null; }
    };
    active = api;
    return api;
  } catch (err) {
    try { console.warn('[district5] init failed soft:', err && err.message ? err.message : err); } catch (e) {}
    return noopApi();
  }
}

export function update(dt, t) {
  try { if (active && active.update) active.update(dt, t); } catch (e) {}
}
