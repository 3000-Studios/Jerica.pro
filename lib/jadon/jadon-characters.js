/* Jadon's City — REALISTIC CHARACTERS (2026-12-05, characters piece).
   High-end animated-film people built procedurally in three.js: proper
   human proportions (adults ~7.5 heads tall, a 7-year-old ~5.5), real
   faces (skull + jaw, nose, eyes with iris + highlight, brows, a smile,
   ears), shaped hair (8 styles), hands with fingers, and clothing with
   collars, zips, pockets, seams, aprons, vests and satchels.

   WHY PROCEDURAL, NOT BLENDER GLBs: Blender is not installed on this desk
   (graphics-tools holds only a proof script), so this module pushes the
   game's existing procedural approach to the new fidelity. The pivot rig
   is the upgrade path AND the compatibility contract: every character is
   a Group whose named pivots are EXACTLY the names jadon-city's
   findPivots() looks up in jadon.glb today —

     hips, spine, head, shoulderL, elbowL, handL,
     shoulderR, elbowR, handR, thighL, kneeL, thighR, kneeR

   nested the same way (root > hips > spine > head / shoulder > elbow >
   hand; hips > thigh > knee). poseAvatar() therefore drives these
   characters with zero changes: it only ever sets pivot.rotation[axis].
   A future Blender pass can export straight onto this rig — the sidecar
   RIG-MAP in CHANGES.md lists each pivot's rest position per character.

   Budgets (web): named characters land ~9–13k triangles, ZERO textures
   (flat palette materials, module-level material cache), one shared
   geometry factory for the crowd so the instanced peds can adopt the
   same head/face/hair parts (see CROWD_PARTS + CHANGES.md). */
/* MEGA 2026-12-16 (crew C, realistic humans): additive ankleL/R + neck
   pivots, pupil/eyelid/lip/nostril/inner-ear face detail, segmented
   fingers (named quality), calf/deltoid/trapezius shaping, 5 more hair
   styles, athletic build, sweater/leggings clothing. Original 13
   pivots + buildPerson API unchanged. Gait math: game/gait.js. */
/* JC-P3-02 divergence from Jadon's copy: absolute-path three import.
   The site CSP (script-src 'self', no 'unsafe-inline') blocks inline
   import maps, so the game page carries no import map; this matches the
   site's own convention (game-opener.js, opener.js, buddy.js). */
import * as THREE from '/lib/three.module.min.js';

var T = THREE;
var TAU = Math.PI * 2;

/* ---------------- deterministic RNG (crowd variety) ---------------- */
export function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- shared palettes ---------------- */
export var SKIN_TONES = ['#FFDFC4', '#F1C27D', '#E8B08A', '#C68642', '#A0663A', '#8D5524', '#6F4420', '#5C3A1E'];
export var HAIR_COLORS = ['#191008', '#2B1B0E', '#4A2C17', '#6B4423', '#8B5A2B', '#B5522A', '#D9B26F', '#E8E3D8', '#BFBFBF', '#3D7BFF', '#FF5DA2'];
export var EYE_COLORS = ['#3A2A18', '#5A3A1A', '#2E5A2E', '#2A4A7A', '#6B6B6B'];
export var HAIR_STYLES = ['tousled', 'spiky', 'bun', 'curly', 'flattop', 'ponytail', 'waves', 'balding', 'long', 'bob', 'mohawk', 'buzz', 'braids'];

/* ---------------- material cache (no textures, ever) ---------------- */
var MAT_CACHE = {};
function mat(color, rough, extra) {
  var key = color + '|' + (rough == null ? 0.62 : rough) + '|' + (extra ? JSON.stringify(extra) : '');
  if (MAT_CACHE[key]) return MAT_CACHE[key];
  var m = new T.MeshStandardMaterial({ color: new T.Color(color), roughness: rough == null ? 0.62 : rough, metalness: 0 });
  if (extra) for (var k in extra) m[k] = extra[k];
  MAT_CACHE[key] = m;
  return m;
}
var EYE_WHITE = null, EYE_DARK = null;
function eyeMats() {
  if (!EYE_WHITE) {
    EYE_WHITE = new T.MeshStandardMaterial({ color: 0xF7F3EA, roughness: 0.25 });
    EYE_DARK = new T.MeshBasicMaterial({ color: 0xFFFFFF });
  }
  return [EYE_WHITE, EYE_DARK];
}

/* ---------------- geometry helpers ---------------- */
function mesh(geo, material, x, y, z, parent, name) {
  var m = new T.Mesh(geo, material);
  m.position.set(x || 0, y || 0, z || 0);
  if (name) m.name = name;
  m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}
function sph(r, w, h, phiStart, phiLen, thetaStart, thetaLen) {
  return new T.SphereGeometry(r, w || 14, h || 10, phiStart || 0,
    phiLen == null ? TAU : phiLen, thetaStart || 0,
    thetaLen == null ? Math.PI : thetaLen);
}
function cap(r, len, seg) { return new T.CapsuleGeometry(r, len, 3, seg || 10); }
function box(w, h, d) { return new T.BoxGeometry(w, h, d); }
function cyl(rt, rb, h, seg, open) { return new T.CylinderGeometry(rt, rb, h, seg || 14, 1, !!open); }

export function triCount(obj) {
  var n = 0;
  obj.traverse(function (o) {
    if (o.isMesh && o.geometry) {
      var g = o.geometry;
      n += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
  });
  return Math.round(n);
}

/* ================= FACE + HEAD =================
   Built in a head Group whose origin is the neck joint. Head radius hr.
   Returns { group, hr } — hair/glasses bolt on here so outfits and the
   Dad piece's shades logic keep working by name ('hair', 'glasses'). */
function buildHead(spec, hr, q) {
  var g = new T.Group(); g.name = 'head';
  var skin = mat(spec.skin, 0.55);
  var seg = q === 'crowd' ? 10 : 18;
  // skull: slightly tall, narrower than deep — a real cranium, not a ball
  var skull = mesh(sph(hr, seg, Math.max(8, seg - 4)), skin, 0, hr * 0.98, -hr * 0.05, g, 'skull');
  skull.scale.set(0.92, 1.1, 0.97);
  // jaw / chin mass
  var jaw = mesh(sph(hr * 0.8, seg - 2, Math.max(7, seg - 6)), skin, 0, hr * 0.42, hr * 0.1, g, 'jaw');
  jaw.scale.set(0.82, 0.72, 0.85);
  // cheeks
  [-1, 1].forEach(function (s) {
    var ch = mesh(sph(hr * 0.3, 8, 6), skin, s * hr * 0.48, hr * 0.52, hr * 0.62, g);
    ch.scale.set(1, 0.8, 0.7);
  });
  // nose: bridge + tip
  var bridge = mesh(box(hr * 0.16, hr * 0.34, hr * 0.12), skin, 0, hr * 0.82, hr * 0.9, g, 'nose');
  bridge.rotation.x = 0.25;
  var tip = mesh(sph(hr * 0.17, 8, 6), skin, 0, hr * 0.64, hr * 0.97, g);
  tip.scale.set(0.85, 0.75, 1.05);
  // eyes: white + iris + highlight, set into the face
  var em = eyeMats();
  [-1, 1].forEach(function (s) {
    var white = mesh(sph(hr * 0.135, 10, 8), em[0], s * hr * 0.35, hr * 0.98, hr * 0.84, g, s < 0 ? 'eyeL' : 'eyeR');
    white.scale.set(1.05, 0.72, 0.45);
    var iris = mesh(sph(hr * 0.095, 8, 6), mat(spec.eyeColor || '#3A2A18', 0.2), s * hr * 0.35, hr * 0.98, hr * 0.945, g, s < 0 ? 'irisL' : 'irisR');
    iris.scale.set(1, 1, 0.45);
    var pupil = mesh(sph(hr * 0.042, 7, 5), mat('#14100C', 0.25), s * hr * 0.35, hr * 0.98, hr * 0.985, g, s < 0 ? 'pupilL' : 'pupilR');
    pupil.scale.set(1, 1, 0.4);
    // upper eyelid: skin cap over the top of the eye; peds blink by
    // scaling it down over the eye (named eyelidL/R, rest scale kept
    // in userData so blink math is relative, not absolute)
    var lid = mesh(sph(hr * 0.15, 9, 5, 0, TAU, 0, Math.PI * 0.52), skin, s * hr * 0.35, hr * 1.0, hr * 0.855, g, s < 0 ? 'eyelidL' : 'eyelidR');
    lid.scale.set(1.08, 0.78, 0.5); lid.rotation.x = -0.35;
    lid.userData.restScaleY = 0.78;
    var hl = mesh(sph(hr * 0.03, 6, 4), em[1], s * hr * 0.32, hr * 1.05, hr * 1.0, g);
    hl.scale.set(1, 1, 0.4);
    // brow: a real angled bar, not a dot
    var brow = mesh(box(hr * 0.36, hr * 0.075, hr * 0.07), mat(spec.hairColor, 0.8), s * hr * 0.36, hr * 1.24, hr * 0.85, g, 'brow');
    brow.rotation.z = s * -0.14; brow.rotation.y = s * 0.15;
    // ear + inner-ear shadow
    var ear = mesh(sph(hr * 0.19, 8, 6), skin, s * hr * 0.9, hr * 0.78, -hr * 0.02, g, s < 0 ? 'earL' : 'earR');
    ear.scale.set(0.38, 0.72, 0.55);
    var inner = mesh(sph(hr * 0.1, 7, 5), mat(shade(spec.skin, 0.82), 0.65), s * hr * 0.95, hr * 0.8, -hr * 0.01, g, 'innerEar');
    inner.scale.set(0.3, 0.62, 0.45);
    // nostril wing
    var wing = mesh(sph(hr * 0.075, 7, 5), skin, s * hr * 0.13, hr * 0.57, hr * 0.93, g, 'nostrilWing');
    wing.scale.set(1, 0.72, 0.8);
  });
  // mouth: smile arc + upper/lower lip masses, tinted
  var lipM = mat(spec.lipColor || '#B4655A', 0.5);
  var mouth = mesh(new T.TorusGeometry(hr * 0.3, hr * 0.045, 6, 12, Math.PI * 0.9), lipM, 0, hr * 0.48, hr * 0.86, g, 'mouth');
  mouth.rotation.z = Math.PI * 1.05; mouth.rotation.x = -0.15;
  var lipU = mesh(sph(hr * 0.16, 8, 5), lipM, 0, hr * 0.44, hr * 0.88, g, 'lipUpper');
  lipU.scale.set(1.5, 0.42, 0.55);
  var lipL = mesh(sph(hr * 0.15, 8, 5), lipM, 0, hr * 0.36, hr * 0.86, g, 'lipLower');
  lipL.scale.set(1.35, 0.5, 0.6);
  // chin hint under the lower lip
  var chin = mesh(sph(hr * 0.2, 8, 6), skin, 0, hr * 0.18, hr * 0.62, g, 'chin');
  chin.scale.set(0.9, 0.62, 0.8);
  // hair
  buildHair(g, spec, hr, q);
  // glasses / sunglasses
  if (spec.glasses) {
    var gl = new T.Group(); gl.name = 'glasses'; gl.position.set(0, hr * 0.98, hr * 0.9); g.add(gl);
    var lensM = spec.glasses === 'shades'
      ? mat('#101014', 0.15, { metalness: 0.45 })
      : mat('#BFE8FF', 0.08, { transparent: true, opacity: 0.35 });
    [-1, 1].forEach(function (s) {
      mesh(box(hr * 0.52, hr * 0.42, hr * 0.05), lensM, s * hr * 0.37, 0, 0, gl);
      var temple = mesh(box(hr * 0.06, hr * 0.05, hr * 0.95), mat('#222228', 0.4), s * hr * 0.66, hr * 0.08, -hr * 0.42, gl);
    });
    mesh(box(hr * 0.24, hr * 0.05, hr * 0.05), mat('#222228', 0.4), 0, hr * 0.05, 0, gl);
  }
  return g;
}

function buildHair(g, spec, hr, q) {
  var hairM = mat(spec.hairColor, 0.85);
  var seg = q === 'crowd' ? 9 : 14;
  var style = spec.hairStyle || 'tousled';
  var capG = new T.Group(); capG.name = 'hair'; g.add(capG);
  if (style === 'balding') {
    // side + back fringe only
    var back = mesh(sph(hr * 1.0, seg, 8, 0, TAU, 0, Math.PI * 0.55), hairM, 0, hr * 1.02, -hr * 0.14, capG);
    back.scale.set(0.96, 1.05, 0.98);
    return;
  }
  var dome = mesh(sph(hr * 1.03, seg, Math.max(7, seg - 4), 0, TAU, 0, Math.PI * (spec.hat ? 0.38 : 0.46)), hairM, 0, hr * 1.12, -hr * 0.07, capG, 'hairDome');
  dome.scale.set(0.97, 1.06, 1.0);
  if (spec.hat) {
    // a hat replaces the styled top: dome + side coverage only, so no
    // spikes / buns / flat-tops poke through the hat
    [-1, 1].forEach(function (s) {
      var sideH = mesh(sph(hr * 0.4, 8, 6), hairM, s * hr * 0.88, hr * 1.05, -hr * 0.05, capG);
      sideH.scale.set(0.4, 0.95, 0.9);
    });
    return;
  }
  if (style === 'tousled' || style === 'waves') {
    // fringe sweep across the forehead + a couple of soft clumps
    var fr = mesh(sph(hr * 0.62, 10, 7), hairM, hr * 0.1, hr * 1.32, hr * 0.62, capG);
    fr.scale.set(1.25, 0.5, 0.8); fr.rotation.z = -0.18;
    [-0.45, 0.35].forEach(function (x) {
      var cl = mesh(sph(hr * 0.3, 8, 6), hairM, x * hr, hr * 1.62, hr * 0.1, capG);
      cl.scale.set(1.15, 0.6, 1.15);
    });
  } else if (style === 'spiky') {
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * TAU;
      var spike = mesh(new T.ConeGeometry(hr * 0.16, hr * 0.42, 6), hairM, Math.cos(a) * hr * 0.5, hr * 2.02, Math.sin(a) * hr * 0.42 - hr * 0.05, capG);
      spike.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    }
    var top = mesh(new T.ConeGeometry(hr * 0.18, hr * 0.5, 6), hairM, 0, hr * 2.1, 0, capG);
  } else if (style === 'bun') {
    var bun = mesh(sph(hr * 0.42, 10, 8), hairM, 0, hr * 1.92, -hr * 0.48, capG, 'bun');
    var wrap = mesh(new T.TorusGeometry(hr * 0.3, hr * 0.07, 6, 12), mat(spec.accent || '#FF5DA2', 0.6), 0, hr * 1.78, -hr * 0.36, capG);
    wrap.rotation.x = 1.1;
  } else if (style === 'curly') {
    var rng = mulberry32(spec.seed || 7);
    for (var c = 0; c < 9; c++) {
      var aa = rng() * TAU, rr = 0.35 + rng() * 0.5;
      var curl = mesh(sph(hr * (0.2 + rng() * 0.1), 7, 5), hairM, Math.cos(aa) * hr * rr, hr * (1.68 + rng() * 0.3), Math.sin(aa) * hr * rr * 0.8 - hr * 0.05, capG);
    }
  } else if (style === 'flattop') {
    var flat = mesh(box(hr * 1.5, hr * 0.34, hr * 1.45), hairM, 0, hr * 2.04, -hr * 0.05, capG);
    flat.scale.z = 1;
  } else if (style === 'ponytail') {
    var tail = mesh(cap(hr * 0.17, hr * 0.85, 8), hairM, 0, hr * 1.05, -hr * 1.05, capG, 'ponytail');
    tail.rotation.x = 0.5;
    var tie = mesh(sph(hr * 0.2, 8, 6), mat(spec.accent || '#FFD21F', 0.6), 0, hr * 1.52, -hr * 0.82, capG);
  } else if (style === 'long') {
    // sheet of hair down the back + front strands over the shoulders
    var sheet = mesh(sph(hr * 0.95, seg, 9), hairM, 0, hr * 0.75, -hr * 0.52, capG, 'hairBack');
    sheet.scale.set(0.98, 1.75, 0.62);
    [-1, 1].forEach(function (s) {
      var strand = mesh(cap(hr * 0.17, hr * 0.95, 7), hairM, s * hr * 0.82, hr * 0.55, hr * 0.38, capG, 'hairStrand');
      strand.rotation.z = s * 0.08;
    });
  } else if (style === 'bob') {
    var bob = mesh(sph(hr * 1.04, seg, 9, 0, TAU, 0, Math.PI * 0.72), hairM, 0, hr * 1.06, -hr * 0.08, capG, 'hairBob');
    bob.scale.set(1.0, 1.12, 1.02);
    var fringe = mesh(sph(hr * 0.6, 10, 6), hairM, 0, hr * 1.38, hr * 0.66, capG, 'fringe');
    fringe.scale.set(1.3, 0.42, 0.72);
  } else if (style === 'mohawk') {
    for (var mi = 0; mi < 5; mi++) {
      var fin = mesh(box(hr * 0.14, hr * (0.62 - Math.abs(mi - 2) * 0.1), hr * 0.34), hairM, 0, hr * 2.05, (mi - 2) * hr * 0.34, capG, 'mohawkFin');
      fin.rotation.x = (mi - 2) * -0.16;
    }
    [-1, 1].forEach(function (s) { // shaved sides: thin close cap
      var sh = mesh(sph(hr * 0.42, 8, 6), hairM, s * hr * 0.84, hr * 1.18, -hr * 0.05, capG);
      sh.scale.set(0.34, 0.8, 0.92);
    });
  } else if (style === 'buzz') {
    var buzz = mesh(sph(hr * 1.0, seg, 8, 0, TAU, 0, Math.PI * 0.5), hairM, 0, hr * 1.06, -hr * 0.06, capG, 'hairBuzz');
    buzz.scale.set(0.96, 1.04, 0.99);
  } else if (style === 'braids') {
    [-1, 1].forEach(function (s) {
      for (var bi = 0; bi < 4; bi++) {
        var bead = mesh(sph(hr * (0.2 - bi * 0.025), 7, 5), hairM, s * hr * (0.88 + (bi % 2) * 0.07), hr * (1.15 - bi * 0.34), hr * 0.18, capG, 'braid');
        bead.scale.y = 1.25;
      }
      mesh(sph(hr * 0.11, 7, 5), mat(spec.accent || '#FFD21F', 0.6), s * hr * 0.9, hr * -0.05, hr * 0.18, capG, 'braidTie');
    });
  }
  // side coverage so hair meets the ears like real hair (not buzz/mohawk)
  if (style === 'buzz' || style === 'mohawk') return;
  [-1, 1].forEach(function (s) {
    var side = mesh(sph(hr * 0.4, 8, 6), hairM, s * hr * 0.88, hr * 1.05, -hr * 0.05, capG);
    side.scale.set(0.4, 0.95, 0.9);
  });
}

/* ================= HANDS =================
   Palm + four fingers + thumb, parented to a 'handL'/'handR' pivot at the
   wrist. Fingers point down the arm axis (-Y) at rest, like the GLB rig. */
function buildHand(spec, side, u, q) {
  var g = new T.Group(); g.name = side < 0 ? 'handL' : 'handR';
  var skin = mat(spec.skin, 0.55);
  var palm = mesh(sph(0.052 * u, 9, 7), skin, 0, -0.045 * u, 0, g, 'palm');
  palm.scale.set(0.85, 1.05, 0.45);
  var fingerLens = [0.052, 0.06, 0.055, 0.042];
  for (var i = 0; i < 4; i++) {
    var fx = (-0.033 + i * 0.022) * u;
    if (q === 'crowd') {
      var f = mesh(cap(0.0095 * u, fingerLens[i] * u * 0.62, 6), skin, fx, -(0.085 + fingerLens[i] * 0.31) * u, 0.004 * u, g, 'finger');
      f.rotation.z = (i - 1.5) * 0.05;
    } else {
      // two segments + knuckle, slight natural curl
      var prox = mesh(cap(0.0095 * u, fingerLens[i] * u * 0.34, 6), skin, fx, -(0.085 + fingerLens[i] * 0.2) * u, 0.004 * u, g, 'finger');
      prox.rotation.z = (i - 1.5) * 0.05; prox.rotation.x = 0.1;
      mesh(sph(0.0105 * u, 6, 5), skin, fx, -(0.085 + fingerLens[i] * 0.42) * u, 0.008 * u, g, 'knuckle');
      var dist = mesh(cap(0.0085 * u, fingerLens[i] * u * 0.3, 6), skin, fx, -(0.085 + fingerLens[i] * 0.66) * u, 0.014 * u, g, 'fingerTip');
      dist.rotation.z = (i - 1.5) * 0.05; dist.rotation.x = 0.32;
    }
  }
  var thumb = mesh(cap(0.0105 * u, 0.032 * u, 6), skin, side * 0.048 * u, -0.05 * u, 0.014 * u, g, 'thumb');
  thumb.rotation.z = side * 0.65; thumb.rotation.x = -0.25;
  if (q !== 'crowd') {
    var thumbTip = mesh(cap(0.009 * u, 0.02 * u, 6), skin, side * 0.066 * u, -0.082 * u, 0.024 * u, g, 'thumbTip');
    thumbTip.rotation.z = side * 0.45; thumbTip.rotation.x = -0.4;
  }
  return g;
}

/* ================= CLOTHING DETAIL =================
   Everything is real geometry: collars, zips, seams, pockets, cuffs.
   Drawn in the spine group; units are metres, torsoLen tall. */
function dressTorso(spine, spec, P) {
  var top = spec.top || { type: 'tee', color: '#3D8BFF' };
  var accent = spec.accent || top.accent || '#FFFFFF';
  var torsoM = mat(top.color, top.type === 'vest' ? 0.5 : 0.72);
  var torsoLen = P.torsoLen, rT = P.torsoR;
  // base torso: tapered cylinder (shoulders narrower than chest is wrong —
  // real torsos taper DOWN to the waist), flattened front-to-back
  var torso = mesh(cyl(rT * 0.98, rT * 0.74, torsoLen, P.q === 'crowd' ? 10 : 16), torsoM, 0, torsoLen / 2, 0, spine, 'torso');
  torso.scale.z = 0.74;
  // chest/shoulders cap
  var chest = mesh(sph(rT * 0.92, 12, 8), torsoM, 0, torsoLen * 0.94, 0, spine, 'shoulders');
  chest.scale.set(1.12, 0.55, 0.74);
  // trapezius slope neck->shoulders so the neck grows out of the torso
  var trap = mesh(cyl(P.neckR * 1.35, rT * 0.92, torsoLen * 0.2, 12), torsoM, 0, torsoLen * 0.97, -0.008, spine, 'trapezius');
  trap.scale.z = 0.72;
  // belly seam (waistband line)
  mesh(new T.TorusGeometry(rT * 0.79, 0.008, 5, 18), mat(shade(top.color, 0.75), 0.8), 0, torsoLen * 0.1, 0, spine, 'waistSeam').rotation.x = Math.PI / 2;
  var front = rT * 0.74; // z of the chest surface
  if (top.type === 'jacket') {
    var panelM = mat(top.color, 0.68);
    [-1, 1].forEach(function (s) {
      var panel = mesh(box(rT * 0.78, torsoLen * 0.88, 0.016), panelM, s * rT * 0.42, torsoLen * 0.5, front * 0.98, spine, 'jacketPanel');
      panel.rotation.y = s * 0.1;
      // chest pocket with flap
      mesh(box(rT * 0.4, torsoLen * 0.13, 0.02), panelM, s * rT * 0.45, torsoLen * 0.72, front * 1.04, spine, 'pocket');
      mesh(box(rT * 0.42, torsoLen * 0.05, 0.022), mat(shade(top.color, 0.8), 0.68), s * rT * 0.45, torsoLen * 0.8, front * 1.05, spine, 'pocketFlap');
      // side seam
      mesh(box(0.012, torsoLen * 0.8, 0.012), mat(shade(top.color, 0.7), 0.8), s * rT * 0.86, torsoLen * 0.48, 0, spine, 'seam');
    });
    // zip + collar + the tee showing through the open front
    mesh(box(0.018, torsoLen * 0.86, 0.02), mat('#C0C6CE', 0.35, { metalness: 0.7 }), 0, torsoLen * 0.5, front * 1.0, spine, 'zip');
    mesh(box(rT * 0.5, torsoLen * 0.72, 0.012), mat(spec.under || '#F4F4F0', 0.8), 0, torsoLen * 0.52, front * 0.9, spine, 'undershirt');
    var collar = mesh(cyl(P.neckR * 1.5, P.neckR * 1.9, 0.055, 12, true), panelM, 0, torsoLen * 0.99, 0, spine, 'collar');
    collar.scale.z = 0.8;
  } else if (top.type === 'apron') {
    // tee underneath + apron panel, straps and a big front pocket
    mesh(box(rT * 1.06, torsoLen * 0.78, 0.02), mat('#FFFFFF', 0.55), 0, torsoLen * 0.42, front * 0.99, spine, 'apron');
    mesh(box(rT * 0.62, torsoLen * 0.2, 0.024), mat('#F2EDE4', 0.6), 0, torsoLen * 0.3, front * 1.03, spine, 'apronPocket');
    [-1, 1].forEach(function (s) {
      var strap = mesh(box(0.03, torsoLen * 0.42, 0.014), mat('#FFFFFF', 0.55), s * rT * 0.4, torsoLen * 0.82, front * 0.97, spine, 'apronStrap');
      strap.rotation.z = s * -0.22;
    });
    mesh(new T.TorusGeometry(P.neckR * 1.45, 0.012, 5, 14, Math.PI), mat('#FFFFFF', 0.55), 0, torsoLen * 1.0, front * 0.4, spine, 'apronLoop').rotation.z = Math.PI;
    // flour dusting: three soft pale smudges (flat circles on the apron)
    [[-0.3, 0.55], [0.35, 0.38], [0.05, 0.68]].forEach(function (p) {
      var sm = mesh(new T.CircleGeometry(rT * 0.22, 10), mat('#FFFFFF', 0.9, { transparent: true, opacity: 0.5 }), p[0] * rT, torsoLen * p[1], front * 1.06, spine, 'flour');
    });
  } else if (top.type === 'vest') {
    // hi-vis vest over a tee: two panels, silver stripes, open sides
    var teeM = mat(spec.under || '#3D3D44', 0.75);
    [-1, 1].forEach(function (s) {
      mesh(box(rT * 0.82, torsoLen * 0.9, 0.018), torsoM, s * rT * 0.44, torsoLen * 0.5, front * 0.99, spine, 'vestPanel');
      var back = mesh(box(rT * 0.82, torsoLen * 0.9, 0.018), torsoM, s * rT * 0.44, torsoLen * 0.5, -front * 0.99, spine, 'vestBack');
    });
    [0.62, 0.3].forEach(function (yy) {
      var stripe = mesh(new T.TorusGeometry(rT * 0.83, 0.016, 5, 20), mat('#D8DEE6', 0.3, { metalness: 0.55 }), 0, torsoLen * yy, 0, spine, 'reflectStripe');
      stripe.rotation.x = Math.PI / 2; stripe.scale.z = 1; stripe.scale.y = 1;
      stripe.scale.set(1, 1, 0.76);
    });
    mesh(box(rT * 0.4, torsoLen * 0.14, 0.02), torsoM, -rT * 0.45, torsoLen * 0.78, front * 1.05, spine, 'vestPocket');
  } else if (top.type === 'uniform') {
    // buttoned shirt: placket, buttons, epaulettes, chest pocket
    mesh(box(0.03, torsoLen * 0.85, 0.016), mat(shade(top.color, 0.82), 0.7), 0, torsoLen * 0.5, front * 1.0, spine, 'placket');
    for (var b = 0; b < 4; b++) mesh(sph(0.011, 6, 5), mat('#E8E4D8', 0.4), 0, torsoLen * (0.24 + b * 0.19), front * 1.05, spine, 'button').scale.z = 0.5;
    mesh(box(rT * 0.42, torsoLen * 0.15, 0.02), torsoM, rT * 0.46, torsoLen * 0.7, front * 1.03, spine, 'chestPocket');
    [-1, 1].forEach(function (s) {
      mesh(box(rT * 0.55, 0.03, rT * 0.5), mat(shade(top.color, 0.85), 0.7), s * rT * 0.78, torsoLen * 1.0, 0, spine, 'epaulette');
    });
    var collar2 = mesh(cyl(P.neckR * 1.45, P.neckR * 1.7, 0.045, 12, true), mat(shade(top.color, 0.85), 0.7), 0, torsoLen * 0.99, 0, spine, 'collar');
    collar2.scale.z = 0.8;
  } else if (top.type === 'hoodie') {
    var hood = mesh(new T.TorusGeometry(P.neckR * 1.8, 0.035, 7, 14, Math.PI * 1.25), torsoM, 0, torsoLen * 0.98, -0.03, spine, 'hood');
    hood.rotation.x = 0.5; hood.rotation.z = Math.PI * 0.87;
    mesh(box(rT * 0.85, torsoLen * 0.2, 0.02), mat(shade(top.color, 0.9), 0.75), 0, torsoLen * 0.2, front * 1.02, spine, 'kangarooPocket');
    [-1, 1].forEach(function (s) {
      mesh(cyl(0.006, 0.006, 0.09, 5), mat('#FFFFFF', 0.6), s * 0.035, torsoLen * 0.88, front * 1.02, spine, 'drawstring');
    });
  } else if (top.type === 'sweater') {
    var sRib = mesh(cyl(P.neckR * 1.5, P.neckR * 1.65, 0.055, 12, true), mat(shade(top.color, 0.85), 0.9), 0, torsoLen * 0.99, 0, spine, 'collar');
    sRib.scale.z = 0.8;
    var hem = mesh(cyl(rT * 0.78, rT * 0.8, torsoLen * 0.12, 14, true), mat(shade(top.color, 0.88), 0.9), 0, torsoLen * 0.08, 0, spine, 'sweaterHem');
    hem.scale.z = 0.75;
    if (top.stripe) mesh(box(rT * 1.15, torsoLen * 0.12, rT * 1.16), mat(top.stripe, 0.85), 0, torsoLen * 0.66, 0, spine, 'chestStripe').scale.z = 0.66;
  } else {
    // tee / shirt: collar rib + a chest graphic stripe + sleeve hems (arms)
    var rib = mesh(cyl(P.neckR * 1.4, P.neckR * 1.55, 0.04, 12, true), mat(shade(top.color, 0.82), 0.75), 0, torsoLen * 0.99, 0, spine, 'collar');
    rib.scale.z = 0.8;
    if (top.stripe) mesh(box(rT * 1.15, torsoLen * 0.14, rT * 1.16), mat(top.stripe, 0.7), 0, torsoLen * 0.62, 0, spine, 'chestStripe').scale.z = 0.66;
  }
  // satchel (mail carrier): strap diagonal + bag at the hip
  if (spec.satchel) {
    var strap = mesh(box(0.045, torsoLen * 1.25, 0.014), mat('#6B4F3A', 0.8), 0, torsoLen * 0.52, front * 1.06, spine, 'satchelStrap');
    strap.rotation.z = 0.6;
  }
}

function shade(hex, k) {
  var c = new T.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString();
}

/* ================= THE BUILDER =================
   spec: { id, height, build:'kid'|'slim'|'average'|'stocky',
           skin, hairColor, hairStyle, eyeColor, glasses, accent, seed,
           top:{type,color,...}, bottom:{type,color}, shoes, satchel,
           quality:'named'|'crowd' }
   Returns a Group, feet at y=0, facing +Z, with the full pivot rig. */
export function buildPerson(spec) {
  var H = spec.height || 1.7;
  var build = spec.build || 'average';
  var q = spec.quality || 'named';
  var u = H / 1.7;                       // scale unit vs a 1.7 m adult
  var widthK = build === 'stocky' ? 1.22 : build === 'slim' ? 0.86 : build === 'kid' ? 0.92 : build === 'athletic' ? 1.06 : 1.0;
  var headK = build === 'kid' ? 1.32 : 1.0;   // kids: bigger head, real proportion
  var hr = 0.072 * H * headK;             // head radius
  var hipY = H * (build === 'kid' ? 0.46 : 0.485);
  var kneeY = H * 0.245;
  var shoulderY = H * (build === 'kid' ? 0.775 : 0.795);
  var torsoLen = shoulderY - hipY;
  var torsoR = 0.105 * H * widthK / 1.0 * (H > 1.5 ? 1 : 0.9);
  var neckR = 0.032 * H;
  var shoulderW = torsoR * (build === 'athletic' ? 1.34 : build === 'slim' ? 1.08 : 1.18);
  var upperLen = H * 0.17, foreLen = H * 0.155;
  var P = { torsoLen: torsoLen, torsoR: torsoR, neckR: neckR, q: q };

  var root = new T.Group(); root.name = spec.id || 'person';
  /* hips */
  var hips = new T.Group(); hips.name = 'hips'; hips.position.y = hipY; root.add(hips);
  var bottom = spec.bottom || { type: 'jeans', color: '#2B3550' };
  var pelvis = mesh(sph(torsoR * 0.94, 12, 9), mat(bottom.color, 0.78), 0, 0.01, 0, hips, (bottom.type === 'jeans' || bottom.type === 'pants') ? 'pantsPelvis' : 'pelvis');   // train #3: outfit-hint name
  pelvis.scale.set(1.05, 0.72, 0.78);
  if (bottom.type === 'skirt') {
    var skirt = mesh(cyl(torsoR * 0.85, torsoR * 1.7, H * 0.24, 14, true), mat(bottom.color, 0.8), 0, -H * 0.1, 0, hips, 'skirt');
    skirt.scale.z = 0.85;
  }
  // belt + buckle on trousers
  if (bottom.type === 'jeans' || bottom.type === 'pants') {
    var belt = mesh(cyl(torsoR * 0.97, torsoR * 0.99, 0.035, 14, true), mat('#3A2A1A', 0.7), 0, 0.055, 0, hips, 'belt');
    belt.scale.z = 0.78;
    mesh(box(0.045, 0.03, 0.012), mat('#C0C6CE', 0.3, { metalness: 0.75 }), 0, 0.055, torsoR * 0.79, hips, 'buckle');
  }
  /* legs */
  [-1, 1].forEach(function (s) {
    var thigh = new T.Group(); thigh.name = s < 0 ? 'thighL' : 'thighR';
    thigh.position.set(s * torsoR * 0.52, 0.01, 0); hips.add(thigh);
    var thighLen = hipY - kneeY;
    var legM = mat(bottom.type === 'shorts' || bottom.type === 'skirt' ? spec.skin : bottom.color, 0.78);
    var th = mesh(cap(0.052 * H * widthK * 0.62, thighLen - 0.045 * H, q === 'crowd' ? 7 : 10), legM, 0, -thighLen / 2, 0, thigh, (bottom.type === 'jeans' || bottom.type === 'pants') ? 'pantsThigh' : 'legThigh');   // train #3: outfit-hint name
    var knee = new T.Group(); knee.name = s < 0 ? 'kneeL' : 'kneeR'; knee.position.y = -thighLen; thigh.add(knee);
    mesh(sph(0.045 * H * widthK * 0.62, 9, 7), legM, 0, 0, 0, knee, 'kneeBall');
    var shinLen = kneeY - 0.045 * H;
    var shinM = (bottom.type === 'jeans' || bottom.type === 'pants' || bottom.type === 'leggings') ? mat(bottom.color, 0.78) : mat(spec.skin, 0.6);
    mesh(cap(0.04 * H * widthK * 0.62, shinLen - 0.035 * H, q === 'crowd' ? 7 : 10), shinM, 0, -shinLen / 2, 0, knee, (bottom.type === 'jeans' || bottom.type === 'pants' || bottom.type === 'leggings') ? 'pantsShin' : 'legShin');   // train #3: outfit-hint name
    // calf bulge high on the shin, tapering to the ankle
    var calf = mesh(sph(0.042 * H * widthK * 0.62, 9, 7), shinM, 0, -shinLen * 0.3, -0.012 * H, knee, 'calf');
    calf.scale.set(0.92, 1.5, 0.95);
    if (bottom.type === 'jeans' || bottom.type === 'pants') {
      // cuff
      var cuff = mesh(cyl(0.048 * H * 0.62, 0.05 * H * 0.62, 0.035, 10, true), mat(shade(bottom.color, 0.85), 0.8), 0, -shinLen + 0.045, 0, knee, 'cuff');
    }
    // shoe: sole + body + toe cap + heel — a shoe, not a box on a stick
    var shoeG = new T.Group(); shoeG.name = s < 0 ? 'ankleL' : 'ankleR'; shoeG.position.set(0, -shinLen, 0.012 * H); knee.add(shoeG);
    var shoeM = mat(spec.shoes || '#222228', 0.45);
    mesh(box(0.085 * u * (build === 'kid' ? 1.15 : 1), 0.028, 0.24 * u), mat('#EDEAE2', 0.5), 0, -0.032, 0.03 * u, shoeG, 'sole');
    var shoeBody = mesh(sph(0.055 * u, 10, 7), shoeM, 0, -0.012, 0.028 * u, shoeG, 'shoe');
    shoeBody.scale.set(0.78, 0.55, 2.05);
    mesh(box(0.07 * u, 0.045, 0.09 * u), shoeM, 0, 0.004, -0.045 * u, shoeG, 'heelCounter');
    // laces: two pale bars
    [0.045, 0.075].forEach(function (zz) {
      mesh(box(0.05 * u, 0.008, 0.016), mat('#EDEAE2', 0.6), 0, 0.026, zz * u, shoeG, 'lace');
    });
  });
  /* spine + torso */
  var spine = new T.Group(); spine.name = 'spine'; spine.position.y = 0.02; hips.add(spine);
  dressTorso(spine, spec, P);
  // neck mesh (pivot added below with the head)
  mesh(cyl(neckR, neckR * 1.15, 0.07, 10), mat(spec.skin, 0.55), 0, torsoLen + 0.02, 0, spine, 'neckMesh');
  /* arms */
  [-1, 1].forEach(function (s) {
    var shoulder = new T.Group(); shoulder.name = s < 0 ? 'shoulderL' : 'shoulderR';
    shoulder.position.set(s * shoulderW, torsoLen * 0.96, 0); spine.add(shoulder);
    var top = spec.top || { type: 'tee', color: '#3D8BFF' };
    var sleeveLen = top.sleeves === 'long' ? upperLen * 0.92 : upperLen * 0.45;
    var armM = mat(top.color, 0.72);
    // shoulder ball so the arm joins the torso with no gap
    var delt = mesh(sph(0.055 * H * widthK * 0.6, 10, 8), armM, s * 0.008, -0.012, 0, shoulder, 'shoulderBall');
    delt.scale.set(0.95, 1.18, 0.95);   // deltoid cap, not a ball
    mesh(cap(0.042 * H * widthK * 0.6, sleeveLen - 0.02, 9), armM, 0, -sleeveLen / 2, 0, shoulder, 'sleeve');
    if (sleeveLen < upperLen) mesh(cap(0.036 * H * widthK * 0.6, upperLen - sleeveLen - 0.01, 9), mat(spec.skin, 0.55), 0, -(sleeveLen + (upperLen - sleeveLen) / 2), 0, shoulder, 'upperarm');
    var elbow = new T.Group(); elbow.name = s < 0 ? 'elbowL' : 'elbowR'; elbow.position.y = -upperLen; shoulder.add(elbow);
    mesh(sph(0.038 * H * widthK * 0.6, 9, 7), top.sleeves === 'long' ? armM : mat(spec.skin, 0.55), 0, 0, 0, elbow, 'elbowBall');
    var foreM = top.sleeves === 'long' ? armM : mat(spec.skin, 0.55);
    mesh(cap(0.034 * H * widthK * 0.6, foreLen - 0.02, 9), foreM, 0, -foreLen / 2, 0, elbow, 'forearm');
    if (top.sleeves === 'long') mesh(cyl(0.037 * H * 0.6, 0.039 * H * 0.6, 0.03, 9, true), mat(shade(top.color, 0.85), 0.75), 0, -foreLen + 0.03, 0, elbow, 'cuffArm');
    var hand = buildHand(spec, s, u * (build === 'kid' ? 1.1 : 1), q);
    hand.position.y = -foreLen; elbow.add(hand);
  });
  /* head on an additive neck pivot: neck rotation carries the head,
     head keeps its exact old rest position relative to spine, so
     poseAvatar / blush / hat parenting are unchanged. */
  var neck = new T.Group(); neck.name = 'neck';
  neck.position.y = torsoLen + 0.045; spine.add(neck);
  var head = buildHead(spec, hr, q);
  head.position.y = 0;
  neck.add(head);
  /* satchel bag (after torso so it hangs at the hip) */
  if (spec.satchel) {
    var bag = mesh(box(0.3 * u, 0.24 * u, 0.1 * u), mat('#7A5A36', 0.8), torsoR * 1.25, -0.02, 0.02, hips, 'satchelBag');
    mesh(box(0.3 * u, 0.1 * u, 0.104 * u), mat('#8B6B42', 0.8), torsoR * 1.25, 0.07, 0.02, hips, 'satchelFlap');
    // envelopes peeking out
    mesh(box(0.2 * u, 0.12 * u, 0.012), mat('#FFFFFF', 0.85), torsoR * 1.25, 0.13, 0.05, hips, 'envelope').rotation.z = 0.12;
  }
  /* hat (hard hat / cap) sits on the head group */
  if (spec.hat === 'hardhat') {
    var hh = new T.Group(); hh.name = 'hat'; hh.position.y = hr * 1.5; head.add(hh);
    var domeH = mesh(sph(hr * 1.05, 14, 8, 0, TAU, 0, Math.PI * 0.5), mat('#FFD21F', 0.35), 0, 0, 0, hh, 'hardhatDome');
    mesh(cyl(hr * 1.3, hr * 1.35, 0.02, 16), mat('#FFD21F', 0.35), 0, -hr * 0.06, 0, hh, 'hardhatBrim');
    mesh(box(hr * 0.3, hr * 0.22, hr * 1.5), mat('#F2C618', 0.35), 0, hr * 0.16, 0, hh, 'hardhatRidge');
  } else if (spec.hat === 'cap') {
    var capColor = spec.hatColor || (spec.top ? shade(spec.top.color, 0.85) : '#3A86FF');
    var cp = new T.Group(); cp.name = 'hat'; cp.position.y = hr * 1.5; head.add(cp);
    mesh(sph(hr * 1.02, 12, 7, 0, TAU, 0, Math.PI * 0.48), mat(capColor, 0.7), 0, 0, 0, cp, 'capDome');
    var brim = mesh(new T.CircleGeometry(hr * 0.95, 12, 0, Math.PI), mat(capColor, 0.7), 0, -hr * 0.04, hr * 0.3, cp, 'capBrim');
    brim.rotation.x = Math.PI / 2; brim.material.side = T.DoubleSide;
  } else if (spec.hat === 'chef') {
    var ch2 = new T.Group(); ch2.name = 'hat'; ch2.position.y = hr * 1.55; head.add(ch2);
    mesh(cyl(hr * 0.92, hr * 0.98, hr * 0.55, 12), mat('#FFFFFF', 0.7), 0, hr * 0.2, 0, ch2, 'chefBand');
    var puffTop = mesh(sph(hr * 0.95, 12, 8), mat('#FFFFFF', 0.7), 0, hr * 0.52, 0, ch2, 'chefPuff');
    puffTop.scale.y = 0.75;
  }
  root.userData.spec = spec;
  root.userData.pivots = collectPivots(root);
  return root;
}

export function collectPivots(root) {
  var p = {};
  ['hips', 'spine', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'thighL', 'kneeL', 'thighR', 'kneeR', 'handR', 'handL', 'ankleL', 'ankleR', 'neck'].forEach(function (n) {
    p[n] = root.getObjectByName(n) || null;
  });
  p.wristL = p.handL; p.wristR = p.handR;   /* wrist = hand pivot alias */
  p.eyelidL = root.getObjectByName('eyelidL') || null;
  p.eyelidR = root.getObjectByName('eyelidR') || null;
  return p;
}

/* ================= THE ROSTER =================
   Specs are data: missions' makeActor-style registration can consume
   { id, name, shirt/top color, ... } directly, and buildCharacter(id)
   returns the fully rigged Group. Lines are in the game's voice. */

export var JADON_SPEC = {
  id: 'jadon', name: 'Jadon', age: 7, height: 1.24, build: 'kid',
  skin: '#C68642', hairColor: '#4A2C17', hairStyle: 'tousled', eyeColor: '#3A2A18',
  accent: '#FFD21F',
  top: { type: 'jacket', color: '#2456A6', sleeves: 'long' }, under: '#FFFFFF',
  bottom: { type: 'jeans', color: '#2B3550' }, shoes: '#FFFFFF',
  voice: { kind: 'kid', pitch: 1.35, rate: 1.08 }
};

export var DAD_SPEC = {
  id: 'dad', name: 'Dad', height: 1.82, build: 'average',
  skin: '#E8B08A', hairColor: '#2B1B0E', hairStyle: 'waves', eyeColor: '#3A2A18',
  glasses: 'shades', accent: '#3DC8FF',
  top: { type: 'jacket', color: '#2456A6', sleeves: 'long' }, under: '#F4F4F0',
  bottom: { type: 'jeans', color: '#2B3550' }, shoes: '#FFFFFF',
  voice: { kind: 'man', pitch: 0.6, rate: 0.95 }
};

export var TOWNSFOLK = [
  {
    id: 'marla-zip', name: 'Marla Zip', role: 'Mail Carrier', height: 1.68, build: 'average',
    skin: '#8D5524', hairColor: '#191008', hairStyle: 'ponytail', eyeColor: '#3A2A18',
    accent: '#FFD21F', satchel: true,
    top: { type: 'uniform', color: '#3A6BC5', sleeves: 'long' },
    bottom: { type: 'pants', color: '#2B3550' }, shoes: '#222228', hat: 'cap', hatColor: '#2A4A8C',
    voice: { kind: 'woman', pitch: 1.15, rate: 1.1 },
    lines: [
      'Neither rain nor paintballs will stop THIS mail!',
      'Your letter says "you are awesome." It is addressed to you, from you.',
      'I delivered 400 letters today and one very confused sandwich.',
      'Zip by name, zip by nature — special delivery of HELLO!'
    ]
  },
  {
    id: 'bruno-bun', name: 'Bruno Bun', role: 'Baker', height: 1.74, build: 'stocky',
    skin: '#F1C27D', hairColor: '#6B4423', hairStyle: 'curly', eyeColor: '#5A3A1A',
    accent: '#FF8A3D',
    top: { type: 'apron', color: '#FFE14D' },
    bottom: { type: 'pants', color: '#6B4F3A' }, shoes: '#5A3E2B', hat: 'chef',
    voice: { kind: 'man', pitch: 0.85, rate: 0.95 },
    lines: [
      'I knead the dough and the dough kneads me. We have an understanding.',
      'That croissant took three days. THREE. Days. Worth it.',
      'Flour on my shirt? No no, that is baker camouflage.',
      'A muffin a day keeps the grumpies away. Doctor Bruno orders it.'
    ]
  },
  {
    id: 'ziggy-vale', name: 'Ziggy Vale', role: 'Skateboarder', height: 1.66, build: 'slim',
    skin: '#FFDFC4', hairColor: '#B5522A', hairStyle: 'spiky', eyeColor: '#2E5A2E',
    accent: '#2EC4B6',
    top: { type: 'hoodie', color: '#8338EC' },
    bottom: { type: 'shorts', color: '#22223B' }, shoes: '#B23A48',
    voice: { kind: 'kid', pitch: 1.15, rate: 1.15 },
    lines: [
      'I did a kickflip over a puddle and the puddle applauded.',
      'Gravity and I have a complicated relationship.',
      'My skateboard has a name. It is Gerald. Gerald believes in me.',
      'That grind? Totally on purpose. The wobble was jazz.'
    ]
  },
  {
    id: 'granny-maple', name: 'Granny Maple', role: 'Grandma', height: 1.56, build: 'average',
    skin: '#FFE0BD', hairColor: '#E8E3D8', hairStyle: 'bun', eyeColor: '#2A4A7A',
    accent: '#FF5DA2', glasses: 'clear',
    top: { type: 'tee', color: '#B565A7', stripe: '#E8B4D8' },
    bottom: { type: 'skirt', color: '#5E548E' }, shoes: '#3A3A3A',
    voice: { kind: 'woman', pitch: 0.95, rate: 0.88 },
    lines: [
      'I knitted a sweater for the statue. It looked chilly.',
      'In my day, we walked uphill both ways and we LIKED it.',
      'Have a cookie, sweetie. No, two. You look like a two-cookie kid.',
      'I beat the racing game three times. The secret is snacks.'
    ]
  },
  {
    id: 'rosa-rivet', name: 'Rosa Rivet', role: 'Construction Worker', height: 1.72, build: 'average',
    skin: '#A0663A', hairColor: '#2B1B0E', hairStyle: 'waves', eyeColor: '#3A2A18',
    accent: '#FF7A00',
    top: { type: 'vest', color: '#FF7A00', sleeves: 'long' }, under: '#3D3D44',
    bottom: { type: 'jeans', color: '#3D4A5C' }, shoes: '#5A3E2B', hat: 'hardhat',
    voice: { kind: 'woman', pitch: 1.0, rate: 1.0 },
    lines: [
      'I built that bench. Sit proudly, it can take it.',
      'Measure twice, high-five once. That is the rule.',
      'This hard hat has seen things. Mostly ceilings.',
      'Every great city starts with somebody saying "let us build it."'
    ]
  },
  {
    id: 'big-sal', name: 'Big Sal', role: 'Bus Driver', height: 1.8, build: 'stocky',
    skin: '#6F4420', hairColor: '#191008', hairStyle: 'flattop', eyeColor: '#3A2A18',
    accent: '#FFD60A',
    top: { type: 'uniform', color: '#1F7A8C' },
    bottom: { type: 'pants', color: '#22223B' }, shoes: '#222222', hat: 'cap', hatColor: '#14505E',
    voice: { kind: 'man', pitch: 0.7, rate: 0.9 },
    lines: [
      'All aboard! Next stop: wherever the snacks are.',
      'I have driven this route so long, the bus steers itself out of respect.',
      'You hear that ding? That is the sound of adventure arriving.',
      'Sit anywhere you like. The front seat has the best cloud views.'
    ]
  }
];

export var CHARACTERS = {};
CHARACTERS[JADON_SPEC.id] = JADON_SPEC;
CHARACTERS[DAD_SPEC.id] = DAD_SPEC;
TOWNSFOLK.forEach(function (c) { CHARACTERS[c.id] = c; });

export function buildCharacter(id) {
  var spec = CHARACTERS[id];
  if (!spec) return null;
  return buildPerson(spec);
}

/* Missions-style registration record: the shape jadon-missions' actor
   system consumes (id / name / colors / voice), extended with the new
   look fields so makeActor can delegate to buildPerson(spec). */
export function registrationRecord(spec) {
  return {
    id: spec.id, name: spec.name, role: spec.role || null,
    shirt: spec.top ? spec.top.color : '#3D8BFF', pants: spec.bottom ? spec.bottom.color : '#2B3550',
    skin: spec.skin, hair: spec.hairColor, accent: spec.accent || '#FFFFFF',
    scale: (spec.height || 1.7) / 1.7, voice: spec.voice, lines: spec.lines || null,
    look: spec
  };
}
export var REGISTRY = Object.keys(CHARACTERS).map(function (id) { return registrationRecord(CHARACTERS[id]); });

/* ================= CROWD VARIETY =================
   crowdVariant(seed) is deterministic: same seed, same person, forever.
   It returns a full buildPerson spec at 'crowd' quality. No two seeds in
   a 60-person crowd share the same combination in practice: 8 skins ×
   8 hair styles × 11 hair colors × wide clothing palettes × height /
   build / head-scale jitter (see CHANGES.md for the collision math).

   For the instanced peds (jadon-peds), CROWD_PARTS lists the NEW part
   geometries to instance alongside the existing set — same factories the
   named characters use, so the crowd and the cast match visually. */
export var CROWD_PARTS = [
  { name: 'headReal', note: 'skull+jaw merged profile: use sph(hr) scaled (0.92,1.1,0.97) + jaw sph at (0,-0.56hr,0.15hr) — replaces the plain sphere head' },
  { name: 'nose', note: 'tip sphere r=0.17hr at (0,0.64hr,0.97hr) + bridge box — one InstancedMesh, skin-colored' },
  { name: 'browPair', note: 'two angled brow boxes as ONE geometry (merge at ±0.36hr) — hair-colored, replaces nothing, adds the face' },
  { name: 'eyePair', note: 'whites+iris as ONE dark-iris geometry at ±0.35hr — replaces the flat eye boxes' },
  { name: 'hairTousled', note: 'dome + fringe sweep + side coverage (buildHair tousled/waves)' },
  { name: 'hairSpiky', note: 'dome + 7 cones (buildHair spiky)' },
  { name: 'hairBun', note: 'dome + bun + wrap (buildHair bun)' },
  { name: 'hairCurly', note: 'dome + 9 curl spheres, seeded (buildHair curly)' },
  { name: 'hairFlattop', note: 'dome + flat box (buildHair flattop)' },
  { name: 'hairPonytail', note: 'dome + tail capsule + tie (buildHair ponytail)' },
  { name: 'handReal', note: 'palm + 4 fingers + thumb (buildHand) — replaces the sphere hand, same wrist anchor' }
];

var CROWD_TOPS = ['#FF5252', '#FF9F1C', '#FFE14D', '#4CD964', '#2EC4B6', '#3A86FF', '#8338EC', '#FF5DA2', '#00B4D8', '#9EF01A', '#F15BB5', '#FFFFFF'];
var CROWD_BOTTOMS = ['#2B4C7E', '#3D3D3D', '#6B4F3A', '#1F7A8C', '#7A7A7A', '#22223B', '#5E548E', '#A26769'];
var CROWD_SHOES = ['#222222', '#FFFFFF', '#B23A48', '#3A3A3A', '#5A3E2B'];
var CROWD_TOP_TYPES = ['tee', 'tee', 'hoodie', 'jacket', 'uniform', 'sweater'];

export function crowdVariant(seed) {
  var rng = mulberry32(seed * 7919 + 13);
  function pickA(a) { return a[(rng() * a.length) | 0]; }
  var adult = rng() > 0.22;
  var topColor = pickA(CROWD_TOPS);
  return {
    id: 'crowd-' + seed, quality: 'crowd', seed: seed,
    height: adult ? 1.58 + rng() * 0.3 : 1.08 + rng() * 0.25,
    build: adult ? pickA(['slim', 'average', 'average', 'stocky', 'athletic']) : 'kid',
    skin: pickA(SKIN_TONES), hairColor: pickA(HAIR_COLORS), hairStyle: pickA(HAIR_STYLES),
    eyeColor: pickA(EYE_COLORS), glasses: rng() < 0.14 ? 'clear' : null,
    accent: pickA(CROWD_TOPS),
    top: { type: pickA(CROWD_TOP_TYPES), color: topColor, sleeves: rng() < 0.4 ? 'long' : undefined, stripe: rng() < 0.3 ? pickA(CROWD_TOPS) : undefined },
    bottom: { type: pickA(['jeans', 'pants', 'pants', 'shorts', 'leggings', 'skirt']), color: pickA(CROWD_BOTTOMS) },
    shoes: pickA(CROWD_SHOES)
  };
}

export function buildCrowdPerson(seed) {
  return buildPerson(crowdVariant(seed));
}
