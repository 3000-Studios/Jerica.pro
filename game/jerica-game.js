/* Jerica's City — Phase 3 playable slice (JC-P3-01).
   Diamond Downtown, District 1: Jerica on foot, third-person orbit camera,
   procedural terrain + skyline, ONE enterable interior (the Crystal Cafe).
   Boot pattern follows Jadon's proven entry (city/classic.html + city-page.js):
   this module boots on import (side effect), the page controller
   (game-page.js) dynamically imports it after the player presses PLAY.
   Engine reuse: three r160 via absolute-path import (JC-P3-02: the
   site CSP in _headers blocks inline import maps, so no import map
   is used anywhere on the game page), createInput from
   lib/jadon/jadon-input.js, buildPerson/collectPivots from
   lib/jadon/jadon-characters.js. Everything else is written for Jerica.
   No audio in this slice (JC-P2-09: jazz-loop.mp3 not in repo). No
   dependencies on the game-opener. Save key: jericas-city-save-v1.
   V5 (JC-P3-05 cafe + media fixes): cafe signs dropped to eye level
   (the y-6.1 signs sat above the default camera's top edge from the
   spawn/plaza, and the beam/floating signs were outside the horizontal
   frustum entirely — scene-graph presence is not visibility), beam +
   beacon + floating signs moved to the cafe's south-west corner where
   the plaza camera actually looks, a glowing ground path leads around
   the west side to the north-face door, building signs/awnings/posters/
   billboard moved to the SOUTH faces the default camera sees, video
   loading made observable + retried (play-test #4 proved the plaza
   screen never left its procedural fallback even though the mp4, CORS
   and codec all check out), screens get an animated procedural
   fallback so they visibly move even if the video never loads, camera
   pitch capped so it cannot pitch steeply down into a wall. Collision
   model UNTOUCHED — door gap, colliders and footprints exactly as V4.
   V6 (JC-P3-06, rebased onto P3-05 HEAD 2176c099): apartment, shop +
   customization, DAD visits, shadows/reflections + quality toggle,
   phone menu, blue webs, Sky Climb course, puppy companion, SFX +
   3000 Studios radio shuffle. The 10 feature modules live in /game/
   and are wired by the initP306Modules() hook in boot(); every module
   init is guarded so a failing module can never kill boot. Save is v6,
   additive — old v4/v5 saves {x, z, foundCafe, t} load fine with
   defaults.
   V7 (JC-P4-01, Job 1 — play-test #5 fixes, base = V8 live HEAD
   8cb6fcfa58c6): (1) spawn-visible café cue — HUD compass arrow in
   the objective bar (the café sits 65-80 deg off the north-facing
   spawn camera axis, so no sign ON the café can ever be in the
   spawn frame), a 7 m wayfinding pylon on the route at (8,18), a
   CONTINUOUS pink ribbon from the spawn plaza to the door, west
   sign + door hint moved to the north end of the west face where
   the spawn frustum reaches; (2) beam rebuilt solid/bright from
   the ground at the café's outside SW corner (the old additive
   beam + y-7.8 floats were buried in/behind the café filler and
   roof slab), floats lowered to y 4.6 proud of the south face,
   south sign enlarged; (3) quest trigger widened to a 3 m radius
   around the door centre (cafeDoorNear) + door glow + ENTER sign +
   approach toast; (4) plaza screen anim redrawn with LARGE moving
   elements (gradient phase, colour panels, sweep band, swaying
   title, big cars) and withVideo now swaps ONLY on 'playing'
   (canplay/loadeddata used to freeze the screen on a paused
   video); (5) every photo slot now reports per-slot pending/ok/
   failed + face/mesh detail in window.__jericaMedia and in the
   Help panel DOM (#mediaStatus); (6) NaN-proof camera (sanitize
   Look/Pos, y floor 1.0, last-good snap-back). Colliders, door
   gap, VERSION, WORLD.half, fog, camera far, sky, initP306Modules,
   refreshColliders, imports and all T1/T2/T3 code untouched.
   V12 (JC-P4-02 rebase onto P4-01 V11 HEAD c5433570): dialog fix (dialog
   styles moved to game.css, shop/customize/phone ?v=2/?v=3), DAD merge —
   P4-01 drag-gate + P4-02 wall-clock timer + HUD countdown + FIRE button
   (dad ?v=3, phone/webs ?v=3), Phase B LIFE (shops, missions-life, pets,
   tower) + Phase C multiplayer (PeerJS friend-code P2P), _headers peerjs
   connect-src. Phase A districts/peds/traffic/cars untouched; the
   DISTRICTS handoff below stays a guarded no-op (Phase B shops fall back
   to V6 coordinates when ctx.districts is absent).
   V13 (JC-P4-03, play-test #7 fixes on V12 HEAD 444562e2): HUD buttons
   moved inside #app + distinct offsets (dad/phone/webs ?v=4, skateboard
   ?v=2, game.css ?v=4), camera no-clip (clamped dist/lerp, proven-good
   only), café E arbitration (shops before missions, shopWinsE),
   webs ground-plane splat, pets beacons + new homes, tower enterable,
   multiplayer guest-id fix, plaza video resume on keydown/pointerdown,
   DAD mission talk-gated, U show/hide (nextHudMode). */
import * as THREE from '/lib/three.module.min.js';
import { createTreeKit } from './trees.js?v=34';
import { attachZoom, dampZoom } from './camera-zoom.js?v=1'; /* Roblox-style pinch/scroll camera zoom */
import { createInput } from '/lib/jadon/jadon-input.js?v=26'; /* ?v=25 MEGA: touch-look fix (window pointerup/cancel, 1:1 feedLook) + GTA V buttons */
import { gaitPose, applyGait, speedTo01, phaseRate, blinkAmount } from '/game/gait.js?v=1'; /* MEGA realistic-human gait */
import { buildPerson } from '/lib/jadon/jadon-characters.js';
/* JC-P3-06 feature modules (absolute versioned paths — no import maps,
   no bare 'three'; CSP-safe like the three import above). */
import * as AudioMod from '/game/audio.js?v=27';
import * as ApartmentMod from '/game/apartment.js?v=17';
import * as ShopMod from '/game/shop.js?v=17'; /* JC-P4-02: dialog styles moved to game.css */
import * as CustomizeMod from '/game/customize.js?v=17'; /* JC-P4-02: dialog styles moved to game.css */
import * as DadMod from '/game/dad.js?v=18'; /* JC-P4-01 drag-gate + JC-P4-02 timer/countdown/FIRE button; JC-OVERHAUL T3 weapons hook in fire() + T4 health segment (?v=5) */
import * as WeaponsMod from '/game/weapons.js?v=31'; /* JC-OVERHAUL T3 (re-integrated): CoD-class paintball weapons + ADS (dad fire() consults ctx.weapons) */
import * as GraphicsMod from '/game/graphics.js?v=34' /* V33 graphics wave: presets Low..Auto, detail textures, golden hour, caustics */;
import * as PhoneMod from '/game/phone.js?v=34'; /* JC-P4-02: dialog styles moved to game.css (?v=3: content differs from live ?v=2); JC-OVERHAUL T1 re-integrated: openSettings() + 🎮 Controls section */
import * as ControlsMod from '/game/controls.js?v=26'; /* JC-OVERHAUL T1 (re-integrated): touch-controls polish + settings (ctx.controls) */
import * as AbilitiesMod from '/game/abilities.js?v=17'; /* JC-OVERHAUL T2 (re-integrated): CoD abilities math (crouch/slide) */
import * as StreetMod from '/game/street-combat.js?v=25'; /* Xbox controls: street movement + unarmed combat (input-layer.js spec); ?v=20 context-ownership guard */
import * as RoomMod from '/game/room-wrestling.js?v=25'; /* Xbox controls: conference-room wrestling (Room context); ?v=23 exit-mid-carry prop set-down (wrestling test pass); ?v=21 FPS entry-pad guard */
import * as FpsMod from '/game/fps-weapons.js?v=32'; /* Xbox controls: armed first-person + equip switching (FPS context) */
import * as WebsMod from '/game/webs.js?v=18'; /* JC-P4-02 rebase: EDIT 4 pet check + WEB button moved (?v=3: content differs from live ?v=2) */
import * as ClimbMod from '/game/climb.js?v=17';
import * as PuppyMod from '/game/puppy.js?v=17';
/* JC-P4-02 Phase B (LIFE): shops, life missions, more pets, tower interior. */
import * as ShopsMod from '/game/shops.js?v=18';
import * as MissionsLifeMod from '/game/missions-life.js?v=18';
import * as PetsMod from '/game/pets.js?v=18';
import * as TowerMod from '/game/tower.js?v=18';
import * as HudMode from '/game/hud-mode.js?v=17';
/* JC-BUILD T2 (fun systems): missions, Turbo Jeep + race, crystal
   shards, skateboard, Tower Light-Up event. */
import * as MissionsMod from '/game/missions.js?v=27';
import * as JeepMod from '/game/jeep.js?v=25'; /* JC-OVERHAUL T4: vehicle health/damage/repair (?v=2) */
import * as ShardsMod from '/game/shards.js?v=17';
import * as SkateboardMod from '/game/skateboard.js?v=18';
import * as LightupMod from '/game/lightup.js?v=17';
/* JC-BUILD T3 (world expansion wave 1): District 2 — Crystal
   Shopping District, District 3 — Starlight Beach. Geometry is built
   in boot() alongside buildDistrict(); init(ctx) hooks run with the
   other feature modules. */
import * as District2Mod from '/game/district2.js?v=17';
import * as District3Mod from '/game/district3.js?v=17';
/* JC-BUILD T5 (world expansion wave 2): District 4 — Dreamland
   Amusement Park, District 5 — Rainbow Residential Estates. Same
   wiring as T3: geometry in boot(), init(ctx) hooks with the rest. */
import * as District4Mod from '/game/district4.js?v=17';
import * as District5Mod from '/game/district5.js?v=34';
/* JC-BUILD T4 (story campaign): the cutscene player + "The Night the
   Lights Went Out" — story defs register into missions.js below. */
import * as CutsceneMod from '/game/cutscene.js?v=17';
import * as StoryMod from '/game/story.js?v=17';
/* JC-P4-00 full-city modules (absolute versioned paths — no import maps,
   no bare 'three'; CSP-safe like the three import above). */
import * as DistrictsMod from '/game/districts.js?v=34';
import * as PedsMod from '/game/peds.js?v=27';
import * as TrafficMod from '/game/traffic.js?v=17';
import * as CarsMod from '/game/cars.js?v=25'; /* JC-P4-02 rebase: Jeep display label renamed (content differs from live ?v=1) */
/* JC-P4-02 Phase C (2-player friend-code multiplayer, PeerJS P2P). */
import * as MultiplayerMod from '/game/multiplayer.js?v=18';
import * as MegaMod from '/game/mega.js?v=1'; /* MEGA 2026-12-16: drive-over sister-city bridges, destructible town + builders, CoD ADS toggle */
import * as UpgradeMod from '/game/upgrade-wave.js?v=2'; /* V26 upgrade wave: civilians+routines, physics props/suspension, sky/ambient, vault/climb/swim */
import * as PerfectionMod from '/game/perfection.js?v=1'; /* V27 perfection: a11y settings, colourblind markers, reward feedback, routine depth, sky polish */

/* ---------------- Jerica (rebranded protagonist spec) ---------------- */
export var JERICA_SPEC = {
  id: 'jerica', name: 'Jerica', age: 9, height: 1.32, build: 'kid',
  skin: '#F1C27D', hairColor: '#FF5DA2', hairStyle: 'ponytail', eyeColor: '#2A4A7A',
  accent: '#FF5DA2',
  top: { type: 'hoodie', color: '#FF5DA2', sleeves: 'long' }, under: '#FFFFFF',
  bottom: { type: 'skirt', color: '#7B2FBE' }, shoes: '#FFFFFF',
  voice: { kind: 'kid', pitch: 1.4, rate: 1.05 }
};

export var SAVE_KEY = 'jericas-city-save-v1';
export var VERSION = 27; /* V27 perfection wave: perf culling/alloc cuts, a11y (contrast/44px/reduce-motion/shape markers/big text), civilian routine depth, reward feedback, sun/moon+fireflies, fanfare/sparkle SFX; changed modules ?v=27 */ /* V26 upgrade wave: touch feel, +5 missions, +18 civilians, suspension/props/tumble, sky+ambient SFX, vault/climb/swim; changed modules ?v=26 */ /* V25 GTA-driving audit fix: touch EXIT in Drive, D-pad Left radioPrev/trackPrev, radio/horn/weather/headlight consumers, cars handbrake drift; changed modules ?v=25 */ /* V24 MEGA (Boss order 2026-12-12/13, proceed 2026-12-16): touch-look fix, GTA V buttons + look-behind, drive-over bridges to Jadon/Dad Town (canonical ?from= handoff), destructible town + builder crews, CoD ADS hold/toggle, realistic-human gait/faces; mega/gait ?v=1, changed modules ?v=25 */ /* V23 (wrestling test pass: exit-mid-carry prop set-down, room-wrestling ?v=23); V22 (touch layer: floating joystick, tiny portrait bottom strip, landscape corners, Auto/Touch/Gamepad/Keyboard scheme, ?v=22); V21 (Xbox armed FPS + equip switching: fps-weapons + FPS context, ?v=21); V20 (Xbox room wrestling: room-wrestling + Room context, ?v=20); V19 (Xbox street controls: input-layer + street-combat, ?v=19); JC-P4-04 V18 (play-test #8 fixes: webs splat floor, pets homes+map, tower door+ring, multiplayer join+CSP, plaza R2 CSP, DAD beacon, camera raise+clearance+HUD, labels V18, cafe quest, Pippa pill); changed files bumped to ?v=18; bump with every ?v= change on the game files */
/* ---------------- media slots (JC-P3-04) ----------------
   ONE config the media agent fills in. Empty string = procedural
   canvas texture (the fallback). A filled URL loads as a THREE.Texture
   and replaces the fallback on that material when it arrives; a failed
   load keeps the fallback. No external URL is hardcoded here.
   Video URLs (cafeTv, plazaScreen) are wired by the coordinator as
   THREE.VideoTexture on the same materials — the image loader below
   only handles stills. */
/* Media slots are filled with real free-license photos/videos hosted on
   the Boss's Cloudflare R2 bucket jerica-media (public domain
   pub-a386373fe53b4932b1913f8c5425cabc.r2.dev; bucket has a CORS rule
   allowing jerica.pro / www.jerica.pro / jerica-pro.pages.dev).
   All 19 assets are Pixabay License — see MEDIA-SOURCES.md.
   18 of 19 are wired here; screen-neon-street.mp4 is held as a spare for
   a future screen. cafeInterior stays procedural pink tile on purpose
   (no photo fits a floor). */
var R2 = 'https://pub-a386373fe53b4932b1913f8c5425cabc.r2.dev/';
export var MEDIA_SLOTS = {
  facadeTower: R2 + 'facade-purple-tower.jpg',
  facadePink: R2 + 'facade-pink-storefront.jpg',
  facadeBakery: R2 + 'facade-bakery.jpg',
  facadeBoutique: R2 + 'facade-boutique.jpg',
  facadeArcade: R2 + 'facade-arcade-neon.jpg',
  facadeHotel: R2 + 'facade-hotel.jpg',
  facadeStudio: R2 + 'facade-studio.jpg',
  street: R2 + 'ground-asphalt.jpg',
  sidewalk: R2 + 'ground-sidewalk.jpg',
  plaza: R2 + 'ground-plaza.jpg',
  grass: R2 + 'ground-grass.jpg',
  cafeInterior: '',
  cafeArt: R2 + 'cafe-wall-art.jpg',
  cafeMenu: R2 + 'cafe-chalkboard.jpg',
  billboard: R2 + 'billboard-skyline-dusk.jpg',
  billboard2: R2 + 'billboard-crystal.jpg',
  billboard3: R2 + 'billboard-cartoon-city.png',
  cafeTv: R2 + 'cafe-tv-coffee.mp4',
  plazaScreen: R2 + 'screen-city-timelapse.mp4'
};

/* Media load observability (JC-P3-05): play-test #4 proved the plaza
   screen never left its procedural fallback even though the mp4 file,
   its Content-Type, the R2 CORS rule (incl. the Range preflight) and
   the H.264 codec all check out live — so a silent fallback is no
   longer acceptable. Every load records its outcome in
   window.__jericaMedia (photos/videos ok/failed/blocked) and logs it,
   so a browser test can read exactly what loaded and what did not.
   No-op in Node (no window, no Image/video in the harness stub). */
var __mediaStatus = { photos: {}, videos: {}, photosOk: 0, photosFail: 0, detail: {} };
/* JC-P4-01: every slot starts life as 'pending' with its face/mesh
   recorded in detail[slot] at attach time, so a browser test can tell
   "not started / still loading" apart from "failed" — before this,
   a slot that was never attempted (or was still loading) simply did
   not exist in window.__jericaMedia, and the Help panel showed
   nothing at all. */
Object.keys(MEDIA_SLOTS).forEach(function (k) {
  var isVid = MEDIA_SLOTS[k] && MEDIA_SLOTS[k].slice(-4) === '.mp4';
  if (isVid) __mediaStatus.videos[k] = 'pending';
  else __mediaStatus.photos[k] = 'pending';
  __mediaStatus.detail[k] = { kind: isVid ? 'video' : 'photo', status: 'pending', face: '' };
});
function mediaStatus() {
  if (typeof window !== 'undefined') window.__jericaMedia = __mediaStatus;
  renderMediaStatus();
  return __mediaStatus;
}
/* JC-P4-01: render the per-slot load status into the Help panel DOM
   (#mediaStatus, created in boot) so a browser test reads it without
   opening the console. No-op when the panel is absent (Node). */
function renderMediaStatus() {
  try {
    var box = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('mediaStatus') : null;
    if (!box) return;
    var lines = ['Photos / videos (R2 — needs the _headers CSP img-src/media-src allow-list):'];
    Object.keys(MEDIA_SLOTS).forEach(function (k) {
      var isVid = MEDIA_SLOTS[k] && MEDIA_SLOTS[k].slice(-4) === '.mp4';
      var st = isVid ? __mediaStatus.videos[k] : __mediaStatus.photos[k];
      var face = (__mediaStatus.detail[k] && __mediaStatus.detail[k].face) || '';
      lines.push((isVid ? '🎬 ' : '🖼️ ') + k + ': ' + (st || 'pending') + (face ? ' — ' + face : ''));
    });
    lines.push('photos ok: ' + __mediaStatus.photosOk + ' · failed: ' + __mediaStatus.photosFail);
    box.textContent = lines.join('\n');
  } catch (e) { /* status panel is best-effort */ }
}
export function getMediaStatus() { return mediaStatus(); }
function mediaLog(kind, msg) {
  try { if (typeof console !== 'undefined') console[kind]('[jerica-media] ' + msg); } catch (e) { /* ignore */ }
}

/* Attach a media slot to a material that already carries the procedural
   fallback as its map. No-op when the slot is empty or the environment
   has no Image (Node harness). Never throws — the fallback always stays. */
function withMedia(material, slotKey, repeat, label) {
  var url = MEDIA_SLOTS[slotKey];
  /* JC-P4-01: record which mesh/face this slot is attached to, even
     in Node (no Image) — the audit trail a browser test reads. */
  __mediaStatus.detail[slotKey] = { kind: 'photo', status: __mediaStatus.photos[slotKey] || 'pending', face: label || '' };
  if (!url || typeof Image === 'undefined') return material;
  try {
    new THREE.TextureLoader().load(url, function (tex) {
      tex.colorSpace = THREE.SRGBColorSpace;
      if (repeat) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat[0], repeat[1]); }
      material.map = tex;
      material.needsUpdate = true;
      __mediaStatus.photos[slotKey] = 'ok'; __mediaStatus.photosOk++;
      if (__mediaStatus.detail[slotKey]) __mediaStatus.detail[slotKey].status = 'ok';
      mediaStatus();
      mediaLog('info', 'photo ok: ' + slotKey);
    }, undefined, function () {
      __mediaStatus.photos[slotKey] = 'failed'; __mediaStatus.photosFail++;
      if (__mediaStatus.detail[slotKey]) __mediaStatus.detail[slotKey].status = 'failed';
      mediaStatus();
      mediaLog('warn', 'photo FAILED (fallback kept): ' + slotKey + ' ' + url);
    });
  } catch (e) { /* keep the fallback */ }
  return material;
}

/* Registered videos, so a later user gesture can resume any that the
   autoplay policy blocked at boot. Entries are { slot, video } so a
   browser test can ask per-slot whether the video is actually playing
   (see getVideoState). */
var videoRegistry = [];
export function resumeVideos() {
  videoRegistry.forEach(function (entry) {
    var v = (entry && entry.video) ? entry.video : entry;
    if (v && v.paused) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ } }
  });
}

/* JC-P4-03: per-slot live video state for the browser test (play-test
   #7 defect #9). status is the load/playback state recorded in
   window.__jericaMedia.videos; playing is the live element state
   (not paused, has data, not ended); currentTime is reported so a
   test can sample twice and prove the video is ADVANCING, not frozen
   on one frame. present=false means withVideo never created an
   element for the slot (no document / no video support in Node). */
export function getVideoState(slotKey) {
  var entry = null;
  videoRegistry.forEach(function (e) { if (e && e.slot === slotKey) entry = e; });
  var status = __mediaStatus.videos[slotKey] || 'pending';
  var detail = __mediaStatus.detail[slotKey] || null;
  var face = detail ? detail.face : '';
  if (!entry || !entry.video) {
    return { slot: slotKey, status: status, present: false, playing: false, paused: null, currentTime: null, readyState: null, face: face };
  }
  var v = entry.video;
  var playing = false, paused = null, currentTime = null, readyState = null;
  try {
    paused = v.paused; currentTime = v.currentTime; readyState = v.readyState;
    playing = !v.paused && !v.ended && v.readyState >= 2;
  } catch (e) { /* element state is best-effort */ }
  return { slot: slotKey, status: status, present: true, playing: playing, paused: paused, currentTime: currentTime, readyState: readyState, face: face };
}

/* Video slots (cafeTv, plazaScreen): same idea as withMedia, but the URL
   is an .mp4 loop played as a THREE.VideoTexture. Muted + loop +
   playsInline so browsers allow autoplay; swaps the map in once the
   video can play, so a blocked/failed video keeps the procedural
   fallback. No-op in Node (no real video element in the harness stub).
   JC-P3-05: swap on canplay AND loadeddata AND playing (any of them
   proves the video is alive), one retry with a cache-bust on error,
   errors logged with the video error code, and the state recorded in
   window.__jericaMedia.videos so a browser test can read it. The
   optional `anim` is an animated procedural fallback (see
   makeScreenAnim): the video swap disables it, so the screen is never
   both animating procedurally and playing video. */
export function withVideo(material, slotKey, anim, label) {
  var url = MEDIA_SLOTS[slotKey];
  __mediaStatus.detail[slotKey] = { kind: 'video', status: 'loading', face: label || '' };
  if (!url || typeof document === 'undefined' || !document.createElement) return material;
  try {
    var video = document.createElement('video');
    if (!video || typeof video.play !== 'function') return material;
    video.muted = true; video.loop = true; video.playsInline = true;
    video.preload = 'auto'; video.crossOrigin = 'anonymous';
    video.src = url;
    var tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    var swapped = false, retried = false;
    __mediaStatus.videos[slotKey] = 'loading'; mediaStatus();
    videoRegistry.push({ slot: slotKey, video: video });
    function swap() {
      if (swapped) return; swapped = true;
      material.map = tex; material.needsUpdate = true;
      if (anim) anim.enabled = false;
      __mediaStatus.videos[slotKey] = 'playing';
      if (__mediaStatus.detail[slotKey]) __mediaStatus.detail[slotKey].status = 'playing';
      mediaStatus();
      mediaLog('info', 'video playing: ' + slotKey);
    }
    /* JC-P4-01: swap ONLY on 'playing'. 'canplay'/'loadeddata' fire
       for a video that then sits paused (autoplay blocked, stalled,
       or a CSP-blocked first frame) — swapping on them disabled the
       procedural anim and froze the screen on a black/paused frame,
       which is how the plaza screen read as a static billboard for
       80 s in play-test #5. canplay/loadeddata now only record
       'ready'; the anim keeps running until real playback starts. */
    video.addEventListener('canplay', function () { if (!swapped) { __mediaStatus.videos[slotKey] = 'ready'; mediaStatus(); } });
    video.addEventListener('loadeddata', function () { if (!swapped) { __mediaStatus.videos[slotKey] = 'ready'; mediaStatus(); } });
    video.addEventListener('playing', swap);
    video.addEventListener('error', function () {
      var code = video.error ? video.error.code : 'unknown';
      mediaLog('warn', 'video error (fallback kept): ' + slotKey + ' code=' + code + ' ' + url);
      if (!retried && !swapped) {
        retried = true;
        mediaLog('info', 'video retry: ' + slotKey);
        try { video.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'retry=1'; video.load(); video.play().catch(function () {}); } catch (e) { /* ignore */ }
      } else if (!swapped) {
        __mediaStatus.videos[slotKey] = 'failed';
        if (__mediaStatus.detail[slotKey]) __mediaStatus.detail[slotKey].status = 'failed';
        mediaStatus();
      }
    });
    var p = video.play();
    if (p && typeof p.catch === 'function') p.catch(function (err) {
      __mediaStatus.videos[slotKey] = 'blocked';
      if (__mediaStatus.detail[slotKey]) __mediaStatus.detail[slotKey].status = 'blocked';
      mediaStatus();
      mediaLog('warn', 'video autoplay blocked (will resume on next click): ' + slotKey + ' ' + (err && err.name ? err.name : ''));
    });
  } catch (e) { /* keep the fallback */ }
  return material;
}

/* ---------------- world layout (pure data, Node-testable) ---------------- */
export var WORLD = {
  half: 500,            /* JC-P4-00: 12 districts, playable clamp |x|,|z| <= 500 */
  spawn: { x: 0, z: 24, yaw: Math.PI }, /* facing north (-Z), tower ahead */
  cafe: { minX: 12, maxX: 28, minZ: 14, maxZ: 26, doorX: 20, doorZ: 14, doorHalf: 1.1 },
  /* solid exterior-only buildings: x, z, w, d, h, color, sign, style
     (style picks the procedural facade skin; footprints/heights are the
     collision model and must not change) */
  buildings: [
    { x: 0, z: -34, w: 26, d: 16, h: 58, color: '#ff7fd4', sign: 'JERICA TOWER', tower: true, style: 'glass' },
    { x: -24, z: -20, w: 16, d: 14, h: 26, color: '#b78cff', sign: 'DIAMOND', style: 'glass' },
    { x: -26, z: 14, w: 14, d: 12, h: 12, color: '#ff9ecf', sign: 'BOUTIQUE', style: 'brick' },
    { x: 28, z: -18, w: 14, d: 14, h: 18, color: '#7fd4ff', sign: 'CRYSTAL', style: 'glass' },
    { x: -28, z: -40, w: 14, d: 12, h: 22, color: '#c9a0ff', sign: 'PLAZA', style: 'stone' },
    { x: -28, z: 26, w: 16, d: 12, h: 14, color: '#ff8fb0', sign: 'BAKERY', style: 'brick' },
    { x: 36, z: 2, w: 12, d: 16, h: 20, color: '#9fd4ff', sign: 'ARCADE', style: 'stucco' },
    { x: -38, z: -4, w: 12, d: 14, h: 16, color: '#ffb3d9', sign: 'STUDIO', style: 'wood' },
    { x: 30, z: -38, w: 14, d: 12, h: 24, color: '#d4a0ff', sign: 'HOTEL', style: 'stone' }
  ]
};

/* AABB colliders for the whole slice. The cafe is built from wall
   segments with a real door gap — the gap has NO collider, so walking
   through the doorway is genuinely walking in, not a trigger. */
export function buildColliders() {
  var out = [];
  WORLD.buildings.forEach(function (b) {
    out.push({ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 });
  });
  var c = WORLD.cafe;
  var t = 0.4; /* wall thickness */
  /* north wall (z = minZ face) with door gap around doorX */
  out.push({ minX: c.minX, maxX: c.doorX - c.doorHalf, minZ: c.minZ - t / 2, maxZ: c.minZ + t / 2 });
  out.push({ minX: c.doorX + c.doorHalf, maxX: c.maxX, minZ: c.minZ - t / 2, maxZ: c.minZ + t / 2 });
  /* south + side walls */
  out.push({ minX: c.minX, maxX: c.maxX, minZ: c.maxZ - t / 2, maxZ: c.maxZ + t / 2 });
  out.push({ minX: c.minX - t / 2, maxX: c.minX + t / 2, minZ: c.minZ, maxZ: c.maxZ });
  out.push({ minX: c.maxX - t / 2, maxX: c.maxX + t / 2, minZ: c.minZ, maxZ: c.maxZ });
  /* furniture: counter + 3 tables */
  out.push({ minX: 23.4, maxX: 27.4, minZ: 22.6, maxZ: 24.2 }); /* counter */
  out.push({ minX: 14.6, maxX: 16.4, minZ: 16.6, maxZ: 18.4 });
  out.push({ minX: 19.1, maxX: 20.9, minZ: 18.1, maxZ: 19.9 });
  out.push({ minX: 14.6, maxX: 16.4, minZ: 21.1, maxZ: 22.9 });
  /* lamps + benches + planters (small) */
  [[-9, -12], [9, -12], [-9, 12], [9, 12], [-9, 30], [9, 30]].forEach(function (p) {
    out.push({ minX: p[0] - 0.25, maxX: p[0] + 0.25, minZ: p[1] - 0.25, maxZ: p[1] + 0.25 });
  });
  [[-4, -9], [4, -9], [-4, 9], [4, 9]].forEach(function (p) {
    out.push({ minX: p[0] - 0.9, maxX: p[0] + 0.9, minZ: p[1] - 0.35, maxZ: p[1] + 0.35 });
  });
  return out;
}

/* Circle (player) vs AABB, axis-separated so sliding along walls works.
   Returns the corrected {x, z}. Pure math — Node-testable. */
export function resolveMove(x, z, nx, nz, r, colliders) {
  /* V29 (play-test 2026-12-16): axis-SEQUENTIAL resolution. The old
     version tested both axes against the OLD position, so a diagonal
     corner entry (old x outside + old z outside, new x+z inside)
     satisfied neither push-out condition and the player entered the
     facade geometry (Neon Arcade). Now: move X first at old z and
     resolve, then move Z at the resolved x and resolve — a corner
     can never slip both checks. A final depenetration pass ejects
     anyone already inside a collider (spawn/save/teleport overlap)
     through the nearest face. */
  var px = nx, pz = z;
  var i, c;
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (pz + r > c.minZ && pz - r < c.maxZ && px + r > c.minX && px - r < c.maxX) {
      px = (x >= (c.minX + c.maxX) / 2) ? c.maxX + r : c.minX - r;
    }
  }
  pz = nz;
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (px + r > c.minX && px - r < c.maxX && pz + r > c.minZ && pz - r < c.maxZ) {
      pz = (z >= (c.minZ + c.maxZ) / 2) ? c.maxZ + r : c.minZ - r;
    }
  }
  for (i = 0; i < colliders.length; i++) {
    c = colliders[i];
    if (px > c.minX - r && px < c.maxX + r && pz > c.minZ - r && pz < c.maxZ + r &&
        px > c.minX && px < c.maxX && pz > c.minZ && pz < c.maxZ) {
      var dl = px - c.minX, dr = c.maxX - px, dn = pz - c.minZ, ds = c.maxZ - pz;
      var m = Math.min(dl, dr, dn, ds);
      if (m === dl) px = c.minX - r; else if (m === dr) px = c.maxX + r;
      else if (m === dn) pz = c.minZ - r; else pz = c.maxZ + r;
    }
  }
  px = Math.max(-WORLD.half, Math.min(WORLD.half, px));
  pz = Math.max(-WORLD.half, Math.min(WORLD.half, pz));
  return { x: px, z: pz };
}

/* V31 (landscape retest 2026-12-16): saved-spawn depenetration.
   resolveMove only ejects on a move, so a save written inside/against
   a facade replayed with Jerica embedded in the wall and the boot
   camera inside the geometry (thin sliver behind a pole). Push out
   through the NEAREST face (resolveMove's axis pass ejects by centre
   side, which can throw her through a whole building), iterate for
   overlapping colliders, and report whether she is clear. Pure. */
export function depenetrate(x, z, r, colliders) {
  var px = x, pz = z, clear = true;
  for (var pass = 0; pass < 4; pass++) {
    clear = true;
    for (var i = 0; i < colliders.length; i++) {
      var c = colliders[i];
      if (px > c.minX - r && px < c.maxX + r && pz > c.minZ - r && pz < c.maxZ + r) {
        var dl = px - (c.minX - r), dr = (c.maxX + r) - px;
        var dn = pz - (c.minZ - r), ds = (c.maxZ + r) - pz;
        var m = Math.min(dl, dr, dn, ds);
        if (m === dl) px = c.minX - r; else if (m === dr) px = c.maxX + r;
        else if (m === dn) pz = c.minZ - r; else pz = c.maxZ + r;
        clear = false;
      }
    }
    if (clear) break;
  }
  px = Math.max(-WORLD.half, Math.min(WORLD.half, px));
  pz = Math.max(-WORLD.half, Math.min(WORLD.half, pz));
  return { x: px, z: pz, clear: clear };
}

/* V32 (retest 2026-12-16): restored spawn faced a facade at close
   range (boot yaw was always north; a save in Rainbow Estates stared
   into Tangerine House, planter occluding her legs). Probe 8 headings
   against the colliders and boot facing the clearest view; north is
   kept whenever it already has >= 7 m clearance (fresh spawn and
   open saves are unchanged). Pure — Node-testable. */
export function rayClearance(x, z, dx, dz, colliders, maxDist) {
  var best = maxDist || 30;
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
export function bootViewYaw(x, z, colliders) {
  /* heading convention: forward = (sin yaw, cos yaw); PI = north */
  var north = rayClearance(x, z, 0, -1, colliders, 30);
  if (north >= 7) return Math.PI;
  var bestYaw = Math.PI, bestClear = north;
  for (var k = 1; k < 8; k++) {
    var yaw = Math.PI + k * Math.PI / 4;
    var clear = rayClearance(x, z, Math.sin(yaw), Math.cos(yaw), colliders, 30);
    if (clear > bestClear + 0.5) { bestClear = clear; bestYaw = yaw; }
  }
  return bestYaw;
}

export function insideCafe(x, z) {
  var c = WORLD.cafe;
  return x > c.minX + 0.4 && x < c.maxX - 0.4 && z > c.minZ + 0.4 && z < c.maxZ - 0.4;
}

/* JC-P4-01: forgiving quest trigger. insideCafe() alone demands the
   player stand inside the 15.2 x 11.2 m interior, but the browser
   moves in 1-3 m key-tap steps and the door gap is only 2.2 m wide,
   so a player who walks up to the door and stops just outside it
   never fired the quest (play-test #5). The quest now also completes
   within a 3 m radius of the door centre (20,14) on the north
   (approach) side. Colliders and the door gap are UNTOUCHED — this
   is a quest trigger only, not a collision change. */
export var CAFE_DOOR_RADIUS = 3;
export function cafeDoorNear(x, z) {
  if (insideCafe(x, z)) return true;
  var dx = x - WORLD.cafe.doorX, dz = z - WORLD.cafe.doorZ;
  return z <= WORLD.cafe.doorZ + 0.5 && (dx * dx + dz * dz) <= CAFE_DOOR_RADIUS * CAFE_DOOR_RADIUS;
}

/* Substepped movement: a single frame's move is split into <=0.2 m steps
   so a fast frame can never tunnel through a thin (0.4 m) wall. */
export function movePlayer(x, z, vx, vz, dt, r, colliders) {
  var dist = Math.sqrt(vx * vx + vz * vz) * dt;
  var steps = Math.max(1, Math.ceil(dist / 0.2));
  var cx = x, cz = z, i, f;
  for (i = 0; i < steps; i++) {
    f = resolveMove(cx, cz, cx + vx * dt / steps, cz + vz * dt / steps, r, colliders);
    cx = f.x; cz = f.z;
  }
  return { x: cx, z: cz };
}

/* Orbit-camera math: desired camera position for a yaw/pitch/distance,
   and clamping that distance against a ray hit. Pure math — testable. */
export var CAMERA_MIN_Y = 1.6; /* JC-P4-04 (camera-HUD, play-test #8 partial 7): the 1.0 floor let the orbit sit at waist height, looking up at Jerica with the floor filling the frame. 1.6 keeps the lens above the 1.5 m look target even before the CAMERA_MIN_ABOVE_TARGET raise below. */

/* JC-P4-01: spawn-visible café compass (pure logic; step() renders it
   into the objective bar DOM). The default camera faces north, away
   from the café (south-east of spawn), so no 3D sign at the café can
   ever be in the spawn frame — the compass is the cue that survives
   the north-facing camera. relDeg is the café bearing relative to
   the camera forward direction (+ = to the right). */
export function cafeCompass(px, pz, yaw, foundCafe) {
  var c = WORLD.cafe;
  var dx = c.doorX - px, dz = c.doorZ - pz;
  var dist = Math.sqrt(dx * dx + dz * dz);
  if (foundCafe) return { dist: dist, relDeg: 0, arrow: '☕', text: '☕ Crystal Café found — enjoy!' };
  var fx = Math.sin(yaw), fz = Math.cos(yaw);
  var len = dist || 1;
  var tx = dx / len, tz = dz / len;
  var dot = fx * tx + fz * tz;
  var cross = fx * tz - fz * tx;
  var rel = Math.atan2(cross, dot) * 180 / Math.PI;
  var a = Math.abs(rel), arrow, word;
  if (a <= 22) { arrow = '↑'; word = 'straight ahead'; }
  else if (a <= 67) { arrow = rel > 0 ? '↗' : '↖'; word = rel > 0 ? 'ahead to your right' : 'ahead to your left'; }
  else if (a <= 112) { arrow = rel > 0 ? '→' : '←'; word = rel > 0 ? 'on your right' : 'on your left'; }
  else if (a <= 157) { arrow = rel > 0 ? '↘' : '↙'; word = rel > 0 ? 'behind to your right' : 'behind to your left'; }
  else { arrow = '↓'; word = 'behind you — turn around'; }
  return { dist: dist, relDeg: rel, arrow: arrow, text: '➤ CRYSTAL CAFÉ ' + Math.round(dist) + 'm ' + arrow + ' — ' + word };
}

/* JC-P4-01: NaN-proof look. A single NaN drag delta (bad pointer
   event) used to poison yaw/pitch, then cameraDesired, then the
   camera transform itself — NaN camera = character off-screen,
   recoverable only by reload (play-test #5 finding 6). A NaN or
   absurd delta is dropped; pitch stays clamped [0.05, 0.55]; yaw is
   wrapped so it cannot grow without bound over a long session. */
export function sanitizeLook(cam, lookX, lookY) {
  var yaw = (cam && isFinite(cam.yaw)) ? cam.yaw : Math.PI;
  var pitch = (cam && isFinite(cam.pitch)) ? cam.pitch : 0.32;
  var dx = isFinite(lookX) ? lookX : 0;
  var dy = isFinite(lookY) ? lookY : 0;
  yaw -= dx; pitch += dy;
  if (!isFinite(yaw)) yaw = Math.PI;
  if (!isFinite(pitch)) pitch = 0.32;
  if (pitch < 0.05) pitch = 0.05;
  if (pitch > 0.55) pitch = 0.55;
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  return { yaw: yaw, pitch: pitch };
}

/* JC-P4-01: NaN-proof camera position. Any non-finite component falls
   back to the last good transform (or the spawn camera), and y is
   floored at CAMERA_MIN_Y (1.0). */
export function sanitizeCameraPos(pos, fallback) {
  var fb = (fallback && isFinite(fallback.x) && isFinite(fallback.y) && isFinite(fallback.z))
    ? fallback : { x: 0, y: 4, z: 34 };
  var x = (pos && isFinite(pos.x)) ? pos.x : fb.x;
  var y = (pos && isFinite(pos.y)) ? pos.y : fb.y;
  var z = (pos && isFinite(pos.z)) ? pos.z : fb.z;
  if (y < CAMERA_MIN_Y) y = CAMERA_MIN_Y;
  return { x: x, y: y, z: z };
}

/* V29: vertical FOV by aspect. Landscape keeps 64; portrait widens
   toward 82 so horizontal FOV (and Jerica's proportions in frame)
   survive a tall phone screen. Pure — Node-testable. */
export function responsiveFov(aspect) {
  if (!isFinite(aspect) || aspect <= 0) return 64;
  if (aspect >= 1) return 64;
  return Math.min(82, 64 + (1 - aspect) * 38);
}
export function cameraDesired(target, yaw, pitch, dist) {
  var cp = Math.cos(pitch), sp = Math.sin(pitch);
  return {
    x: target.x - Math.sin(yaw) * cp * dist,
    y: target.y + sp * dist,
    z: target.z - Math.cos(yaw) * cp * dist
  };
}

/* JC-P4-03: camera-vs-geometry clamp (play-test #7 defect #3).
   Root cause, measured against the V12 code: the raycast clamp was
   `dist = Math.max(2.2, hits[0].distance - 0.4)` — a 2.2 m MINIMUM
   distance. Whenever the player stood closer than 2.2 m to a wall,
   the camera was FORCED to 2.2 m along the ray, i.e. straight THROUGH
   the wall face and into the solid box behind it, where the view is
   the flat pink/purple inside of a facade. The lerp then carried that
   in-wall position forward, and `_lastGoodCam` recorded it (the old
   snap-back only fired on non-finite/y<MIN), so the void persisted
   across a hard refresh — the saved PLAYER position replays the same
   broken clamp, and no camera yaw/pitch/dist is ever persisted (the
   save carries no cam fields; boot always starts yaw=PI, pitch=0.32,
   dist=6.5). Three changes: (1) the minimum distance is a near-plane
   guard (0.25 m), so a close wall pulls the camera IN FRONT of it
   instead of through it. (A larger minimum would be worse, not
   better: when the player is pressed 0.35 m from a wall — the collider
   radius — any minimum above hit-0.4 puts the camera past the wall
   face. When the wall is far, hit-0.4 already exceeds the guard, so
   the guard never costs distance);
   JC-P4-04 (play-test #8 partial 7): the 0.4 m standoff is SHORTER than
   the proud sign planes on the walls it clamps against — the cafe signs
   sit 0.55 m proud of their wall face, the plaza-screen plane 0.03 m
   proud of its frame — so a camera clamped to hit-0.4 parks BETWEEN a
   sign plane and its wall, 3 cm from a 12.5 m white slab (cafe south
   sign) or a 11 m dark screen (tower plaza screen), which then fills
   the whole frame. The standoff is now CAMERA_WALL_CLEARANCE (0.65 m:
   clears the proudest 0.55 m plane with margin) whenever the player is
   far enough from the wall for it to apply; the pressed-against-the-wall
   case (hit < 0.9 m, where the 0.25 m near-plane guard still rules) is
   covered by registering the planes themselves in solidMeshes — see
   NOTES.md, one-liners for the screen + cafe-sign + billboard planes.
   (2) the lerped position is re-clamped every frame, so the lerp path
   can never swing through a wall; (3) `_lastGoodCam` is only updated
   from a position the raycast proves is outside solid geometry. */
export var CAMERA_MIN_DIST = 0.25; /* absolute closest the orbit camera may sit to the player (near-plane guard) */
export var CAMERA_WALL_CLEARANCE = 0.65; /* JC-P4-04: standoff kept from a raycast hit face — must exceed the proudest sign plane (cafe signs 0.55 m) so the camera never parks between a plane and its wall. */
export var CAMERA_MIN_ABOVE_TARGET = 0.9; /* JC-P4-04: the lens never sits below this height above the look target — at min pitch (0.05 rad) and min dist (0.25 m) the old code put the camera at target height, i.e. on the ground behind Jerica. */
export function clampCameraDist(hitDist) {
  if (hitDist == null || !isFinite(hitDist)) return null;
  return Math.max(CAMERA_MIN_DIST, hitDist - CAMERA_WALL_CLEARANCE);
}

/* Full per-frame orbit-camera update. Pure given a raycast callback:
   o = { target:{x,y,z}, yaw, pitch, dist, current:{x,y,z}|null,
         lastGood:{x,y,z}|null, dt, raycast(origin, dir, far) -> first
         hit distance along the ray, or null when nothing is hit }.
   Returns { pos, lastGood }. The returned pos is outside solid
   geometry whenever the raycast can prove it: the desired distance is
   clamped, the lerped position is re-clamped along its own ray, the
   y floor is applied last, and a position that still fails validation
   falls back to the last proven-good transform instead of being
   stored. step() passes G.raycaster against G.solidMeshes; the Node
   harness passes an AABB raycaster built from WORLD. */
export function computeCameraPosition(o) {
  var target = o.target;
  var yaw = (o.yaw != null && isFinite(o.yaw)) ? o.yaw : Math.PI;
  var pitch = (o.pitch != null && isFinite(o.pitch)) ? o.pitch : 0.26; /* perf wave: closer start */
  var dist = (o.dist != null && isFinite(o.dist) && o.dist > 0) ? o.dist : 4.2; /* perf wave: closer start (was 6.5) */
  var lastGood = (o.lastGood && isFinite(o.lastGood.x) && isFinite(o.lastGood.y) && isFinite(o.lastGood.z)) ? o.lastGood : null;
  var dt = (isFinite(o.dt) && o.dt > 0) ? o.dt : 0.016;
  var raycast = (typeof o.raycast === 'function') ? o.raycast : null;
  /* V30: collider-AABB clamp. Raycast vs solidMeshes missed facades
     (group children / backfaces), so the camera parked inside wall
     geometry while movement correctly stopped. Segment-vs-AABB slab
     test in XZ against the same colliders that stop the player;
     nearest entry distance wins, merged with the mesh raycast. */
  function colliderHit(from, to) {
    var cols = o.colliders; if (!cols || !cols.length) return null;
    var dx = to.x - from.x, dz = to.z - from.z;
    var len = Math.sqrt(dx * dx + (to.y - from.y) * (to.y - from.y) + dz * dz);
    if (len <= 0.01) return null;
    var best = null;
    for (var i = 0; i < cols.length; i++) {
      var c = cols[i], t0 = 0, t1 = 1, okc = true;
      var axes = [[from.x, dx, c.minX, c.maxX], [from.z, dz, c.minZ, c.maxZ]];
      for (var a = 0; a < 2; a++) {
        var o0 = axes[a][0], d = axes[a][1], mn = axes[a][2], mx = axes[a][3];
        if (Math.abs(d) < 1e-9) { if (o0 < mn || o0 > mx) { okc = false; break; } }
        else {
          var ta = (mn - o0) / d, tb = (mx - o0) / d;
          if (ta > tb) { var tt = ta; ta = tb; tb = tt; }
          if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
          if (t0 > t1) { okc = false; break; }
        }
      }
      if (okc && t0 > 0.001 && t0 < 1) { var hd = t0 * len; if (best == null || hd < best) best = hd; }
    }
    return best;
  }
  function rayHit(from, to) {
    var ch = colliderHit(from, to);
    if (!raycast) return ch;
    var dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len <= 0.01) return null;
    var h = raycast(from, { x: dx / len, y: dy / len, z: dz / len }, len);
    h = (h != null && isFinite(h)) ? h : null;
    if (ch != null && (h == null || ch < h)) h = ch;
    return h;
  }
  function segLen(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  /* 1. clamp the desired distance against the first wall on the ray */
  var desired = cameraDesired(target, yaw, pitch, dist);
  var hit = rayHit(target, desired);
  if (hit != null) {
    var cd = clampCameraDist(hit);
    if (cd != null) dist = cd;
  }
  /* 2. lerp toward the clamped target position */
  var finalPos = sanitizeCameraPos(cameraDesired(target, yaw, pitch, dist), lastGood);
  var k = 1 - Math.exp(-14 * dt);
  if (!isFinite(k)) k = 0.5;
  var cur = o.current || finalPos;
  var pos = {
    x: cur.x + (finalPos.x - cur.x) * k,
    y: cur.y + (Math.max(CAMERA_MIN_Y, finalPos.y) - cur.y) * k,
    z: cur.z + (finalPos.z - cur.z) * k
  };
  /* 3. post-lerp clamp: the straight lerp path can swing through a
     wall even when both ends are valid (e.g. orbiting around a corner,
     or recovering from an in-wall start position). Pull the lerped
     point back along its own target->pos ray to just in front of the
     first hit. */
  var plen = segLen(target, pos);
  if (plen > 0.01) {
    var hit2 = rayHit(target, pos);
    /* 1e-4 m tolerance: float noise only. The old 0.05 m tolerance
       swallowed real penetrations — a camera 0.04 m inside a wall
       face passed as valid and the void persisted. */
    if (hit2 != null && hit2 < plen - 1e-4) {
      var d2 = clampCameraDist(hit2);
      if (d2 != null) {
        pos = {
          x: target.x + (pos.x - target.x) / plen * d2,
          y: target.y + (pos.y - target.y) / plen * d2,
          z: target.z + (pos.z - target.z) / plen * d2
        };
        plen = d2;
      }
    }
  }
  /* 4. sanitize + ground floor */
  pos = sanitizeCameraPos(pos, lastGood);
  if (pos.y < CAMERA_MIN_Y) pos.y = CAMERA_MIN_Y;
  /* 4b. JC-P4-04 (play-test #8 partial 7): keep the lens above the
     look target. Without this, min pitch (0.05 rad) + a wall-clamped
     dist (0.25 m) puts the camera at target height — ~1.5 m, close
     behind Jerica, floor filling the bottom of the frame ("drops to
     ground level"). The raise is vertical only and runs BEFORE step 5,
     so a raised position that lands inside an overhang fails
     validation and falls back to last-good instead of entering it. */
  var minAbove = target.y + CAMERA_MIN_ABOVE_TARGET;
  if (pos.y < minAbove) pos.y = minAbove;
  /* 5. validate before recording as last-good: the segment from the
     player to the camera must be clear of solid geometry. An
     in-wall position is never stored, so it can never be reloaded. */
  var vLen = segLen(target, pos);
  var vHit = (vLen > 0.01) ? rayHit(target, pos) : null;
  var ok = isFinite(pos.x) && isFinite(pos.y) && isFinite(pos.z) && pos.y >= CAMERA_MIN_Y &&
    (vHit == null || vHit >= vLen - 1e-4);
  var nextGood = ok ? { x: pos.x, y: pos.y, z: pos.z } : lastGood;
  /* 6. if the result still fails validation (e.g. the player is
     pressed so close to a wall that no 0.8 m camera slot exists on
     this ray), hold the last proven-good transform instead of
     entering the wall. */
  if (!ok && lastGood) {
    pos = { x: lastGood.x, y: Math.max(CAMERA_MIN_Y, lastGood.y), z: lastGood.z };
  }
  return { pos: pos, lastGood: nextGood };
}

/* ---------------- procedural textures (canvas, no files) ----------------
   NOTE: every texture here draws with fillRect / clearRect / fillText /
   createLinearGradient only — the Node harness stubs the canvas 2d
   context with exactly those methods, so no arc/beginPath/rotate calls.
   Deterministic mulberry32 keeps speckles stable between loads. */
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w, h, draw, rx, ry) {
  var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (rx) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(rx, ry); }
  return tex;
}

/* Animated procedural screen (JC-P3-05): a canvas texture that redraws
   itself on a clock, so a screen VISIBLY MOVES even if its video never
   loads (play-test #4: the plaza screen sat on its static fallback for
   40 minutes and read as a billboard). Draw functions use only the
   harness stub's canvas methods (fillRect / clearRect / fillText /
   createLinearGradient). The returned object is { tex, enabled,
   update(t) }; withVideo disables it when the real video swaps in.
   No-op-ish in Node: update() runs the draw on the stub context, which
   is harmless. */
function makeScreenAnim(w, h, draw) {
  var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  var ctx = cv.getContext('2d');
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  var anim = {
    tex: tex, enabled: true, last: -1,
    update: function (t) {
      if (!anim.enabled) return;
      if (t - anim.last < 0.15) return;
      anim.last = t;
      draw(ctx, w, h, t);
      tex.needsUpdate = true;
    }
  };
  draw(ctx, w, h, 0);
  return anim;
}

/* shade a hex colour by k (0..1 darker, >1 lighter) */
function shadeHex(hex, k) {
  var n = parseInt(hex.slice(1), 16);
  var r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * k)));
  var g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * k)));
  var b = Math.min(255, Math.max(0, Math.round((n & 255) * k)));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function windowTexture(base, lit) {
  return canvasTex(128, 256, function (g) {
    g.fillStyle = base; g.fillRect(0, 0, 128, 256);
    var rows = 12, cols = 6, i, j;
    for (i = 0; i < rows; i++) {
      for (j = 0; j < cols; j++) {
        var on = ((i * 7 + j * 13) % 10) < 4;
        g.fillStyle = on ? lit : 'rgba(20,16,40,0.85)';
        g.fillRect(8 + j * 20, 10 + i * 20, 13, 12);
      }
    }
  });
}

/* Facade skins, one per building style. Windows are drawn into the skin
   so the whole face reads at a glance; repeat is set by the caller. */
function facadeTexture(style, base) {
  var dark = shadeHex(base, 0.55), light = shadeHex(base, 1.25);
  var lit = '#ffd9a0';
  if (style === 'brick') {
    return canvasTex(256, 256, function (g) {
      var rng = mulberry32(11);
      g.fillStyle = shadeHex(base, 0.8); g.fillRect(0, 0, 256, 256);
      var row, col, y, x;
      for (row = 0; row < 16; row++) {
        y = row * 16;
        for (col = -1; col < 9; col++) {
          x = col * 32 + (row % 2 ? 16 : 0);
          g.fillStyle = rng() < 0.5 ? base : shadeHex(base, rng() < 0.5 ? 0.9 : 1.1);
          g.fillRect(x + 1, y + 1, 30, 14);
        }
      }
      /* punched windows with sills, every other course band */
      for (row = 0; row < 4; row++) {
        for (col = 0; col < 4; col++) {
          var on = ((row * 5 + col * 7) % 10) < 4;
          g.fillStyle = on ? lit : 'rgba(24,18,44,0.9)';
          g.fillRect(18 + col * 62, 22 + row * 62, 34, 40);
          g.fillStyle = 'rgba(255,255,255,0.75)';
          g.fillRect(16 + col * 62, 62 + row * 62, 38, 3);
        }
      }
    });
  }
  if (style === 'glass') {
    return canvasTex(256, 256, function (g) {
      var grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, light); grad.addColorStop(0.5, base); grad.addColorStop(1, dark);
      g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
      var i, j;
      for (i = 0; i < 8; i++) {
        for (j = 0; j < 4; j++) {
          var on = ((i * 3 + j * 11) % 10) < 5;
          g.fillStyle = on ? 'rgba(255,240,200,0.9)' : 'rgba(16,24,52,0.55)';
          g.fillRect(6 + j * 64, 6 + i * 32, 54, 24);
          g.fillStyle = 'rgba(255,255,255,0.35)';
          g.fillRect(6 + j * 64, 6 + i * 32, 54, 3);
        }
      }
      /* mullions */
      g.fillStyle = 'rgba(30,20,50,0.9)';
      for (i = 0; i <= 4; i++) g.fillRect(i * 64 - 2, 0, 4, 256);
      for (i = 0; i <= 8; i++) g.fillRect(0, i * 32 - 2, 256, 4);
    });
  }
  if (style === 'stone') {
    return canvasTex(256, 256, function (g) {
      var rng = mulberry32(23);
      g.fillStyle = shadeHex(base, 0.85); g.fillRect(0, 0, 256, 256);
      var row, col;
      for (row = 0; row < 6; row++) {
        for (col = 0; col < 3; col++) {
          var w = col === 2 ? 84 : 86, x = col * 86;
          g.fillStyle = rng() < 0.5 ? base : shadeHex(base, rng() < 0.5 ? 0.92 : 1.08);
          g.fillRect(x + 2, row * 43 + 2, w - 4, 39);
          g.fillStyle = 'rgba(255,255,255,0.18)';
          g.fillRect(x + 2, row * 43 + 2, w - 4, 3);
        }
      }
      for (row = 0; row < 6; row++) {
        for (col = 0; col < 4; col++) {
          var on = ((row * 7 + col * 5) % 10) < 3;
          g.fillStyle = on ? lit : 'rgba(24,18,44,0.85)';
          g.fillRect(14 + col * 62, 10 + row * 43, 30, 24);
        }
      }
    });
  }
  if (style === 'wood') {
    return canvasTex(256, 256, function (g) {
      var rng = mulberry32(37);
      g.fillStyle = shadeHex(base, 0.7); g.fillRect(0, 0, 256, 256);
      var i;
      for (i = 0; i < 8; i++) {
        g.fillStyle = rng() < 0.5 ? base : shadeHex(base, rng() < 0.5 ? 0.88 : 1.12);
        g.fillRect(i * 32 + 1, 0, 30, 256);
        g.fillStyle = 'rgba(60,30,20,0.5)';
        g.fillRect(i * 32, 0, 2, 256);
        var k;
        for (k = 0; k < 5; k++) {
          g.fillStyle = 'rgba(90,45,25,0.35)';
          g.fillRect(i * 32 + 4 + rng() * 20, rng() * 256, 8 + rng() * 10, 2);
        }
      }
      for (i = 0; i < 4; i++) {
        var on = ((i * 7) % 10) < 4;
        g.fillStyle = on ? lit : 'rgba(24,18,44,0.85)';
        g.fillRect(20 + i * 62, 96, 34, 44);
      }
    });
  }
  /* stucco (default): soft plaster + speckle + a few windows */
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(51);
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    var i;
    for (i = 0; i < 700; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
      g.fillRect(rng() * 256, rng() * 256, 2, 2);
    }
    for (i = 0; i < 4; i++) {
      for (var j = 0; j < 4; j++) {
        var on = ((i * 5 + j * 9) % 10) < 4;
        g.fillStyle = on ? lit : 'rgba(24,18,44,0.85)';
        g.fillRect(16 + j * 62, 20 + i * 62, 36, 42);
        g.fillStyle = shadeHex(base, 0.7);
        g.fillRect(14 + j * 62, 62 + i * 62, 40, 4);
      }
    }
  });
}

/* Plain plaster (no painted windows) — cafe exterior, interior trim */
function plasterTexture(base) {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(53);
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    var i;
    for (i = 0; i < 900; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
      g.fillRect(rng() * 256, rng() * 256, 2, 2);
    }
    g.fillStyle = shadeHex(base, 0.75);
    g.fillRect(0, 0, 256, 6); g.fillRect(0, 250, 256, 6);
  });
}

/* Pink/white striped awning cloth */
function awningTexture(c1, c2) {
  return canvasTex(128, 64, function (g) {
    var i;
    for (i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(i * 16, 0, 16, 64); }
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 56, 128, 8);
  });
}

/* Ground skins */
function grassTexture() {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(7);
    g.fillStyle = '#55804a'; g.fillRect(0, 0, 256, 256);
    for (var st = 0; st < 4; st++) { /* mowing stripes */
      g.fillStyle = st % 2 ? 'rgba(255,255,230,0.07)' : 'rgba(10,30,8,0.09)';
      g.fillRect(st * 64, 0, 64, 256);
    }
    var i, greens = ['#54a058', '#67b468', '#4c9450', '#74bd6a', '#5da85f'];
    for (i = 0; i < 2600; i++) {
      g.fillStyle = greens[(rng() * greens.length) | 0];
      g.fillRect(rng() * 256, rng() * 256, 1.6, 3 + rng() * 4);   /* blades, not confetti */
    }
    for (i = 0; i < 40; i++) { /* worn patches */
      g.fillStyle = 'rgba(122,106,72,0.16)';
      g.beginPath(); g.ellipse(rng()*256, rng()*256, 6+rng()*18, 4+rng()*9, rng()*3, 0, 7); g.fill();
    }
    for (i = 0; i < 26; i++) { /* clover / flower dots */
      g.fillStyle = rng() < 0.6 ? '#ff9ecf' : '#ffffff';
      g.fillRect(rng() * 256, rng() * 256, 2, 2);
    }
  }, 60, 60);
}

function plazaTexture() {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(19);
    g.fillStyle = '#c9b8d6'; g.fillRect(0, 0, 256, 256);
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        var diamond = (i + j) % 2 === 0;
        g.fillStyle = diamond ? '#dccdea' : '#bfa8d0';
        g.fillRect(j * 64 + 2, i * 64 + 2, 60, 60);
        g.fillStyle = diamond ? '#ff9ecf' : '#8a6ab0';
        g.fillRect(j * 64 + 28, i * 64 + 28, 8, 8);
      }
    }
    g.fillStyle = 'rgba(60,40,80,0.55)';
    for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
    for (i = 0; i < 40; i++) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(rng() * 256, rng() * 256, 3, 2); }
  }, 12, 12);
}

function sidewalkTexture(rx, ry) {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(29);
    g.fillStyle = '#b9a8cc'; g.fillRect(0, 0, 256, 256);
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#b2a0c6' : '#c0b1d4';
        g.fillRect(j * 64 + 2, i * 64 + 2, 60, 60);
      }
    }
    g.fillStyle = 'rgba(60,40,80,0.6)';
    for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
    for (i = 0; i < 60; i++) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(rng() * 256, rng() * 256, 3, 2); }
  }, rx || 1, ry || 1);
}

function asphaltTexture(rx, ry) {
  return canvasTex(256, 256, function (g) {
    var rng = mulberry32(41);
    /* 2026-12-19: the street was the darkest thing on screen — a black
       void the player stood in, because the base was near-black and the
       aggregate was 5% white. Real asphalt in daylight is mid grey
       with visible stone in it. */
    g.fillStyle = '#454552'; g.fillRect(0, 0, 256, 256);
    var i;
    for (i = 0; i < 5200; i++) {
      var t = rng();
      g.fillStyle = t < 0.3 ? 'rgba(190,185,178,0.34)' : t < 0.62 ? 'rgba(34,34,42,0.36)'
        : t < 0.86 ? 'rgba(140,136,144,0.30)' : 'rgba(110,100,92,0.4)';
      g.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2.4, 1 + rng() * 2);
    }
    for (i = 0; i < 9; i++) { /* tar seams + patched cuts */
      g.fillStyle = 'rgba(26,26,34,0.34)';
      if (rng() < 0.5) g.fillRect(rng() * 256, 0, 2 + rng() * 3, 40 + rng() * 180);
      else g.fillRect(0, rng() * 256, 40 + rng() * 180, 2 + rng() * 3);
    }
    /* lane wear: two darker wheel tracks + faint centre sheen */
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(52, 0, 44, 256); g.fillRect(160, 0, 44, 256);
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(118, 0, 20, 256);
    /* cracks */
    for (i = 0; i < 8; i++) {
      g.fillStyle = 'rgba(0,0,0,0.5)';
      var x = rng() * 240, y = rng() * 240;
      g.fillRect(x, y, 14 + rng() * 20, 2);
      g.fillRect(x + 6, y + 2, 2, 10 + rng() * 14);
    }
  }, rx || 1, ry || 1);
}

/* Cafe interior */
function cafeTileTexture() {
  return canvasTex(256, 256, function (g) {
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#ffd9f2' : '#fff0fa';
        g.fillRect(j * 64, i * 64, 64, 64);
        g.fillStyle = (i + j) % 2 ? '#ff9ecf' : '#ffc4e4';
        g.fillRect(j * 64 + 28, i * 64 + 28, 8, 8);
      }
    }
    g.fillStyle = '#b78cff';
    for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
  }, 4, 3);
}

function wallPanelTexture() {
  return canvasTex(256, 128, function (g) {
    g.fillStyle = '#fff0fa'; g.fillRect(0, 0, 256, 128);
    /* wainscot: wood lower half, cream upper, chair rail */
    g.fillStyle = '#8a5a3a'; g.fillRect(0, 64, 256, 64);
    g.fillStyle = '#6e4527'; g.fillRect(0, 64, 256, 4);
    var i;
    for (i = 0; i < 8; i++) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(i * 32 + 30, 70, 2, 54); }
    g.fillStyle = '#ff9ecf'; g.fillRect(0, 58, 256, 6);
    /* framed mini-posters up top */
    for (i = 0; i < 3; i++) {
      g.fillStyle = '#7b2fbe'; g.fillRect(14 + i * 82, 12, 54, 40);
      g.fillStyle = '#ffd9f2'; g.fillRect(18 + i * 82, 16, 46, 32);
      g.fillStyle = '#ff5da2'; g.fillRect(24 + i * 82, 26, 34, 4); g.fillRect(24 + i * 82, 34, 22, 4);
    }
  });
}

function marbleTexture() {
  return canvasTex(256, 128, function (g) {
    var rng = mulberry32(61);
    g.fillStyle = '#f4f0fa'; g.fillRect(0, 0, 256, 128);
    var i;
    for (i = 0; i < 14; i++) {
      g.fillStyle = 'rgba(123,47,190,0.28)';
      var x = rng() * 256, y = rng() * 128;
      g.fillRect(x, y, 30 + rng() * 60, 2);
      g.fillRect(x + 10, y + 2, 2, 8 + rng() * 14);
    }
    for (i = 0; i < 10; i++) {
      g.fillStyle = 'rgba(255,93,162,0.25)';
      g.fillRect(rng() * 256, rng() * 128, 20 + rng() * 40, 2);
    }
  });
}

/* Faceted gem for the tower crystal */
function crystalTexture() {
  return canvasTex(128, 128, function (g) {
    var rng = mulberry32(71);
    var shades = ['#ff5da2', '#ff8fd0', '#ff2bd1', '#ffc4e4', '#e05aa8'];
    var i, j;
    for (i = 0; i < 8; i++) {
      for (j = 0; j < 8; j++) {
        g.fillStyle = shades[(rng() * shades.length) | 0];
        g.fillRect(j * 16, i * 16, 16, 16);
      }
    }
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(16, 16, 24, 6); g.fillRect(80, 64, 24, 6);
  });
}

/* Screens + billboard (procedural fallbacks for the media slots).
   JC-P3-05: the two video screens are ANIMATED procedural canvases
   (makeScreenAnim), not static cards — a screen must visibly move even
   if its mp4 never loads. withVideo swaps the real video in and
   disables the animation. */
var screenAnims = []; /* ticked in step(); each entry is a makeScreenAnim */
export { screenAnims };
function tvAnim() {
  var anim = makeScreenAnim(256, 144, function (g, w, h, t) {
    g.fillStyle = '#1a1030'; g.fillRect(0, 0, 256, 144);
    g.fillStyle = '#ff5da2'; g.fillRect(0, 0, 256, 10);
    g.fillStyle = '#ffffff'; g.font = '900 34px system-ui, sans-serif';
    g.textAlign = 'center'; g.fillText('CRYSTAL CAFE', 128, 52);
    g.font = '700 20px system-ui, sans-serif'; g.fillStyle = '#ffd9a0';
    g.fillText('BUBBLE TEA · CAKE · LIVE MUSIC', 128, 86);
    var cols = ['#ff5da2', '#7b2fbe', '#ffd21f', '#7fd4ff', '#5da85f'];
    var i;
    for (i = 0; i < 5; i++) { g.fillStyle = cols[(i + Math.floor(t)) % 5]; g.fillRect(28 + i * 42, 108, 34, 18); }
    /* rising steam wisps over the cups (animated, so the TV reads live) */
    for (i = 0; i < 3; i++) {
      var sy = 100 - ((t * 22 + i * 27) % 60);
      g.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.2 * ((i + Math.floor(t)) % 2)) + ')';
      g.fillRect(60 + i * 60, sy, 5, 12);
    }
  });
  screenAnims.push(anim);
  return anim;
}

function plazaScreenAnim() {
  /* JC-P4-01: redrawn for VISIBILITY AT DISTANCE. The old anim moved
     22 px cars and 10x8 px blinking windows — at the 56 m spawn
     viewing distance those subtend under half a degree, so two stills
     seconds apart looked identical (play-test #5: "never visibly
     changed"). Every moving element here is LARGE: the whole sky
     gradient re-phases every second, three 150x56 colour panels
     cycle every second, a 512x34 sweep band crosses the screen, the
     title sways ±40 px, and the cars are 3x bigger. >30% of pixels
     change between frames 2 s apart (verifier-measured; the old
     anim measured <2%). */
  var anim = makeScreenAnim(512, 256, function (g, w, h, t) {
    var phase = Math.floor(t) % 3;
    var tops = ['#2a1a5e', '#5e1a3a', '#0f3a5e'];
    var bots = ['#ff5da2', '#ffd21f', '#7fd4ff'];
    var grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, tops[phase]); grad.addColorStop(0.6, '#7b2fbe'); grad.addColorStop(1, bots[phase]);
    g.fillStyle = grad; g.fillRect(0, 0, 512, 256);
    /* three large colour panels cycling once a second */
    var cols = ['#ffd21f', '#ff5da2', '#7fd4ff', '#5da85f'];
    var i, j;
    for (i = 0; i < 3; i++) { g.fillStyle = cols[(i + Math.floor(t)) % 4]; g.fillRect(20 + i * 164, 150, 150, 56); }
    /* skyline windows: LARGE 24x18 blocks blinking on a 1 s cycle */
    for (i = 0; i < 8; i++) {
      for (j = 0; j < 2; j++) {
        g.fillStyle = ((i + j + Math.floor(t * 2)) % 2 === 0) ? '#ffd21f' : 'rgba(255,210,31,0.25)';
        g.fillRect(24 + i * 60, 24 + j * 26, 24, 18);
      }
    }
    /* title sways ±40 px so the text itself visibly moves */
    var tx = 256 + Math.sin(t * 0.9) * 40;
    g.fillStyle = '#ffffff'; g.font = '900 64px system-ui, sans-serif';
    g.textAlign = 'center'; g.fillText('DIAMOND', tx, 96); g.fillText('DOWNTOWN', tx, 166);
    g.font = '700 26px system-ui, sans-serif'; g.fillStyle = '#ffd9a0';
    g.fillText('JERICA’S CITY · NOW PLAYING', 256, 214);
    /* street band with BIG cars driving across */
    g.fillStyle = '#1a1030'; g.fillRect(0, 222, 512, 34);
    for (i = 0; i < 4; i++) {
      var cx = ((t * 140 + i * 140) % 600) - 40;
      g.fillStyle = i % 2 ? '#ffd21f' : '#ffffff';
      g.fillRect(cx, 228 + (i % 2) * 10, 64, 12);
      g.fillStyle = '#ff5da2'; g.fillRect(cx + 8, 234 + (i % 2) * 10, 40, 6);
    }
    /* wide bright sweep band crossing the whole screen */
    var sy = ((t * 90) % 300) - 20;
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, sy, 512, 26);
    g.fillStyle = '#ff2bd1'; g.fillRect(0, sy + 26, 512, 8);
  });
  screenAnims.push(anim);
  return anim;
}

function billboardTexture() {
  return canvasTex(512, 256, function (g) {
    g.fillStyle = '#ff5da2'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#7b2fbe'; g.fillRect(0, 180, 512, 76);
    g.fillStyle = '#ffffff'; g.font = '900 72px system-ui, sans-serif';
    g.textAlign = 'center'; g.fillText('JERICA’S CITY', 256, 100);
    g.font = '700 30px system-ui, sans-serif'; g.fillText('FREE TO PLAY · jerica.pro', 256, 150);
    g.fillStyle = '#ffd21f'; g.font = '900 34px system-ui, sans-serif';
    g.fillText('★ DISTRICT 1 IS OPEN ★', 256, 226);
  });
}

/* Jerica skins (applied in boot() by cloning the shared character
   materials — never by editing the shared cache). */
function hoodieTexture() {
  return canvasTex(128, 128, function (g) {
    g.fillStyle = '#ff5da2'; g.fillRect(0, 0, 128, 128);
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,0.85)' : 'rgba(255,210,31,0.9)';
        var cx = 16 + j * 32, cy = 16 + i * 32;
        g.fillRect(cx - 2, cy - 8, 4, 16); g.fillRect(cx - 8, cy - 2, 16, 4);
      }
    }
    g.fillStyle = 'rgba(123,47,190,0.35)';
    for (i = 0; i < 4; i++) g.fillRect(0, i * 32 + 30, 128, 2);
  });
}

function skirtTexture() {
  return canvasTex(128, 128, function (g) {
    g.fillStyle = '#7b2fbe'; g.fillRect(0, 0, 128, 128);
    var i;
    for (i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#9d4dff' : '#6a259e';
      g.fillRect(i * 16, 0, 8, 128);
    }
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, 0, 128, 6); g.fillRect(0, 122, 128, 6);
  });
}

function shoeTexture() {
  return canvasTex(64, 64, function (g) {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#ff5da2'; g.fillRect(0, 44, 64, 10);
    g.fillStyle = '#ffd21f'; g.fillRect(0, 54, 64, 4);
  });
}

function hairTexture() {
  return canvasTex(128, 128, function (g) {
    g.fillStyle = '#ff5da2'; g.fillRect(0, 0, 128, 128);
    var i;
    for (i = 0; i < 10; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,143,208,0.8)' : 'rgba(255,43,209,0.55)';
      g.fillRect(0, i * 13, 128, 5);
    }
  });
}

function skinTexture() {
  return canvasTex(128, 128, function (g) {
    var rng = mulberry32(83);
    g.fillStyle = '#f1c27d'; g.fillRect(0, 0, 128, 128);
    var i;
    for (i = 0; i < 500; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(160,100,40,0.06)';
      g.fillRect(rng() * 128, rng() * 128, 2, 2);
    }
    g.fillStyle = 'rgba(190,120,60,0.35)';
    for (i = 0; i < 14; i++) g.fillRect(20 + rng() * 88, 60 + rng() * 40, 1, 1);
  });
}

function signTexture(text, color) {
  var cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  var g = cv.getContext('2d');
  g.clearRect(0, 0, 512, 96);
  g.font = '900 56px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 22;
  g.fillStyle = color;
  g.fillText(text, 256, 50);
  g.shadowBlur = 0; g.fillStyle = '#ffffff';
  g.fillText(text, 256, 50);
  var tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyTexture() {
  /* 2026-12-19: the sky was a 256px gradient with blocky rectangles
     stretched over a 1200 m dome, so every cloud was a visible
     smudged bar. Wider canvas, a horizon that actually hazes, and
     clouds built from many soft overlapping puffs with lit tops and
     shaded bellies — still Jerica's pink, just believable. */
  return canvasTex(1024, 512, function (g) {
    var grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#2b4d8f');
    grad.addColorStop(0.34, '#6f9ed4');
    grad.addColorStop(0.56, '#a8c2e4');
    grad.addColorStop(0.70, '#e3c3dc');
    grad.addColorStop(0.79, '#f7cfe0');
    grad.addColorStop(0.86, '#e8b8cc');
    grad.addColorStop(1, '#4a3654');
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
    var rng = mulberry32(97), i, j;
    function cloud(cx, cy, w, alpha) {
      var puffs = 26;
      for (j = 0; j < puffs; j++) {
        var t = j / puffs, spread = Math.sin(t * Math.PI);
        var x = cx + (t - 0.5) * w + (rng() - 0.5) * w * 0.12;
        var y = cy + (rng() - 0.5) * w * 0.10 - spread * w * 0.05;
        var r = w * (0.07 + spread * 0.10) * (0.7 + rng() * 0.6);
        var rg = g.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
        rg.addColorStop(0, 'rgba(255,250,248,' + alpha + ')');
        rg.addColorStop(0.55, 'rgba(250,226,238,' + alpha * 0.72 + ')');
        rg.addColorStop(1, 'rgba(214,178,208,0)');
        g.fillStyle = rg;
        g.beginPath(); g.ellipse(x, y, r * 1.5, r * 0.72, 0, 0, 7); g.fill();
      }
      /* shaded belly */
      var bg = g.createLinearGradient(0, cy, 0, cy + w * 0.16);
      bg.addColorStop(0, 'rgba(150,118,166,0)');
      bg.addColorStop(1, 'rgba(150,118,166,' + alpha * 0.30 + ')');
      g.fillStyle = bg;
      g.beginPath(); g.ellipse(cx, cy + w * 0.07, w * 0.46, w * 0.085, 0, 0, 7); g.fill();
    }
    for (i = 0; i < 15; i++) {
      var cy2 = 150 + rng() * 210;
      cloud(rng() * 1024, cy2, 130 + rng() * 260, 0.55 + rng() * 0.4);
    }
    for (i = 0; i < 9; i++) cloud(rng() * 1024, 90 + rng() * 90, 90 + rng() * 150, 0.35);
  });
}

/* ---------------- district construction ---------------- */
function mat(color, rough) {
  return new THREE.MeshStandardMaterial({ color: color, roughness: rough == null ? 0.9 : rough, metalness: 0.05 });
}

var _roofTex = null, _roofMats = {};
function roofMatFor(w, d) {
  var key = Math.round(w) + 'x' + Math.round(d);
  if (_roofMats[key]) return _roofMats[key];
  if (!_roofTex) {
    _roofTex = canvasTex(256, 256, function (g) {
      var rng = mulberry32(51), i;
      g.fillStyle = '#63605c'; g.fillRect(0, 0, 256, 256);
      for (i = 0; i < 4; i++) {
        g.fillStyle = ['#68645e', '#5e5b57', '#6c6862', '#605d59'][i];
        g.fillRect(0, i * 64, 256, 64);
      }
      for (i = 0; i < 6600; i++) {
        var t = rng();
        g.fillStyle = t < 0.34 ? 'rgba(196,188,172,0.5)' : t < 0.7 ? 'rgba(70,66,60,0.55)' : 'rgba(140,132,118,0.45)';
        g.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2.2, 1 + rng() * 1.8);
      }
      for (i = 0; i < 16; i++) {
        g.fillStyle = i % 2 ? 'rgba(38,36,32,0.18)' : 'rgba(96,88,70,0.16)';
        g.beginPath(); g.ellipse(rng()*256, rng()*256, 12+rng()*40, 8+rng()*20, rng()*3, 0, 7); g.fill();
      }
      for (i = 0; i <= 4; i++) {
        g.fillStyle = 'rgba(30,28,26,0.75)'; g.fillRect(0, i * 64 - 1, 256, 2);
        g.fillStyle = 'rgba(210,202,188,0.28)'; g.fillRect(0, i * 64 + 1, 256, 3);
        g.fillStyle = 'rgba(40,38,34,0.30)'; g.fillRect(0, i * 64 + 4, 256, 6);
      }
      for (i = 0; i < 8; i++) {
        var x = rng()*256, y = rng()*256, pw = 12+rng()*26, ph = 9+rng()*18;
        g.fillStyle = 'rgba(84,80,74,0.9)'; g.fillRect(x, y, pw, ph);
        g.strokeStyle = 'rgba(28,26,24,0.65)'; g.lineWidth = 1.6; g.strokeRect(x, y, pw, ph);
      }
    });
  }
  var tex = _roofTex.clone(); tex.needsUpdate = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(1, w / 6), Math.max(1, d / 6));   /* 6 m tile: seams every 1.5 m */
  _roofMats[key] = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0 });
  return _roofMats[key];
}

export function buildDistrict() {
  var group = new THREE.Group(); group.name = 'district1';
  var solidMeshes = []; /* raycast targets for the camera */
  var colliders = buildColliders();

  /* sky dome + fog */
  var sky = new THREE.Mesh(
    new THREE.SphereGeometry(1200, 24, 16), /* JC-P4-00: sky must reach the outer districts */
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false })
  );
  sky.name = 'sky'; group.add(sky);

  /* ground: grass, plaza slab, streets, sidewalks — all skinned, all
     wired to MEDIA_SLOTS (procedural canvas is the fallback) */
  function groundMat(tex, slot, repeat) {
    return withMedia(new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }), slot, repeat, 'ground ' + slot);
  }
  var ground = new THREE.Mesh(new THREE.PlaneGeometry(480, 480), groundMat(grassTexture(), 'grass', [60, 60]));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; group.add(ground);
  var plaza = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), groundMat(plazaTexture(), 'plaza', [12, 12]));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.01; plaza.receiveShadow = true; group.add(plaza);
  function strip(w, d, x, z, material, y) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y == null ? 0.02 : y, z); m.receiveShadow = true; group.add(m);
  }
  strip(16, 220, 0, 0, groundMat(sidewalkTexture(2, 28), 'sidewalk', [2, 28]), 0.015); /* sidewalks (lighter cross) */
  strip(12, 220, 0, 0, groundMat(asphaltTexture(2, 28), 'street', [2, 28]), 0.025); /* N-S street */
  strip(220, 12, 0, 0, groundMat(asphaltTexture(28, 2), 'street', [28, 2]), 0.026); /* E-W street */
  /* pink dashed centre lines */
  var dashMat = mat('#ff5da2', 0.8);
  var i;
  for (i = -100; i < 100; i += 8) {
    if (Math.abs(i) < 9) continue;
    var d1 = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 3), dashMat);
    d1.rotation.x = -Math.PI / 2; d1.position.set(0, 0.03, i); group.add(d1);
    var d2 = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.4), dashMat);
    d2.rotation.x = -Math.PI / 2; d2.position.set(i, 0.03, 0); group.add(d2);
  }

  /* solid buildings — de-blockified (JC-P3-04). The main box keeps the
     EXACT footprint/height from WORLD (the collision model). Everything
     else is visual and sits INSIDE that footprint in plan: stacked
     setbacks on the roof, parapet ring, cornice strip, awning over the
     ground-floor front. Setbacks join solidMeshes (real silhouette);
     thin proud trim/awnings stay out so they never snag the camera. */
  var facadeCache = {};
  function facadeMat(b) {
    var rx = Math.max(1, Math.round(b.w / 8)), ry = Math.max(1, Math.round(b.h / 8));
    var key = b.style + '|' + b.color + '|' + rx + 'x' + ry;
    if (!facadeCache[key]) {
      var tex = facadeTexture(b.style, b.color);
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx, ry);
      var m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.05 });
      var FACADE_SLOTS = { 'JERICA TOWER': 'facadeTower', 'BAKERY': 'facadeBakery', 'BOUTIQUE': 'facadeBoutique', 'ARCADE': 'facadeArcade', 'HOTEL': 'facadeHotel', 'STUDIO': 'facadeStudio' };
      if (FACADE_SLOTS[b.sign]) withMedia(m, FACADE_SLOTS[b.sign], null, 'facade ' + b.sign + ' all faces');
      facadeCache[key] = m;
    }
    return facadeCache[key];
  }
  var trimMat = mat('#3a2a4a', 0.9);
  var awnTexPink = awningTexture('#ff5da2', '#ffffff');
  var awnTexBlue = awningTexture('#7fd4ff', '#ffffff');
  WORLD.buildings.forEach(function (b) {
    var geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    var m = new THREE.Mesh(geo, facadeMat(b));
    m.position.set(b.x, b.h / 2, b.z);
    m.castShadow = true; m.receiveShadow = true;
    m.name = 'building-' + b.sign.toLowerCase().replace(/[^a-z]+/g, '-');
    group.add(m); solidMeshes.push(m);
    /* cornice strip just under the roofline */
    var cornice = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.3, 0.35, b.d + 0.3),
      new THREE.MeshStandardMaterial({ color: shadeHex(b.color, 0.55), roughness: 0.8 }));
    cornice.position.set(b.x, b.h - 0.35, b.z); group.add(cornice);
    /* roof cap */
    var cap = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.6, 0.5, b.d + 0.6), trimMat);
    cap.position.set(b.x, b.h + 0.25, b.z); group.add(cap);
    /* 2026-12-19: a real roof on top of the slab — membrane seams and
       gravel at true scale, plus HVAC with fan cowls. Jerica flies and
       climbs, so roofs are a surface she looks straight down at, and
       they were bare dark boxes. */
    (function () {
      var roofPlane = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 0.2, b.d - 0.2), roofMatFor(b.w, b.d));
      roofPlane.rotation.x = -Math.PI / 2;
      roofPlane.position.set(b.x, b.h + 0.515, b.z);
      roofPlane.receiveShadow = true; roofPlane.name = 'roof-' + b.sign.toLowerCase().replace(/[^a-z]+/g, '-');
      group.add(roofPlane);
      var rr = mulberry32(Math.abs(Math.round(b.x * 31 + b.z * 17)) + 7);
      var n = 2 + Math.floor(rr() * 3), i2;
      for (i2 = 0; i2 < n; i2++) {
        var bw = 1.4 + rr() * 2.2, bd = 1.2 + rr() * 1.8;
        var bx = b.x + (rr() - 0.5) * Math.max(1, b.w - bw - 2.4);
        var bz = b.z + (rr() - 0.5) * Math.max(1, b.d - bd - 2.4);
        var unit = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.05, bd),
          new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.55, metalness: 0.55 }));
        unit.position.set(bx, b.h + 1.04, bz); unit.castShadow = true; unit.receiveShadow = true;
        group.add(unit);
        var fr = Math.min(bw, bd) * 0.34;
        var cowl = new THREE.Mesh(new THREE.CylinderGeometry(fr + 0.08, fr + 0.08, 0.2, 14),
          new THREE.MeshStandardMaterial({ color: '#6e747c', roughness: 0.5, metalness: 0.6 }));
        cowl.position.set(bx, b.h + 1.66, bz); cowl.castShadow = true; group.add(cowl);
        var grille = new THREE.Mesh(new THREE.CylinderGeometry(fr, fr, 0.05, 14),
          new THREE.MeshStandardMaterial({ color: '#24262c', roughness: 0.9 }));
        grille.position.set(bx, b.h + 1.78, bz); group.add(grille);
        if (rr() < 0.7) {
          var vent = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.5, 8),
            new THREE.MeshStandardMaterial({ color: '#8a9099', roughness: 0.45, metalness: 0.7 }));
          vent.position.set(bx + bw / 2 + 0.6, b.h + 1.25, bz); vent.castShadow = true; group.add(vent);
        }
      }
    })();
    if (b.tower) {
      /* two-step crown, inside the tower footprint, crystal on top */
      var crown1 = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.7, 2.0, b.d * 0.7), facadeMat(b));
      crown1.position.set(b.x, b.h + 1.0, b.z); crown1.castShadow = true;
      group.add(crown1); solidMeshes.push(crown1);
      var crown2 = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.45, 1.6, b.d * 0.45), facadeMat(b));
      crown2.position.set(b.x, b.h + 2.8, b.z); crown2.castShadow = true;
      group.add(crown2); solidMeshes.push(crown2);
      /* glowing crown ring between roof and crystal */
      var ring = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.28, 8, 32),
        new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff2bd1', emissiveIntensity: 1.2, roughness: 0.3 }));
      ring.rotation.x = Math.PI / 2; ring.position.set(b.x, b.h + 3.8, b.z); group.add(ring);
    } else {
      /* setback: one shrinking storey on the roof, inside the footprint */
      var set = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.62, 2.2, b.d * 0.62), facadeMat(b));
      set.position.set(b.x, b.h + 1.1, b.z); set.castShadow = true;
      group.add(set); solidMeshes.push(set);
      /* parapet ring, inset from the roof edge */
      var pw = b.w - 0.3, pd = b.d - 0.3, ph = 0.7;
      [[0, -pd / 2, pw, 0.25], [0, pd / 2, pw, 0.25], [-pw / 2, 0, 0.25, pd], [pw / 2, 0, 0.25, pd]].forEach(function (s) {
        var par = new THREE.Mesh(new THREE.BoxGeometry(s[2], ph, s[3]), trimMat);
        par.position.set(b.x + s[0], b.h + 0.5 + ph / 2, b.z + s[1]); group.add(par);
      });
      /* glass curtain band at mid-height on glass buildings */
      if (b.style === 'glass') {
        var band = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.08, 0.3, b.d + 0.08),
          new THREE.MeshStandardMaterial({ color: '#2a2a38', roughness: 0.4, metalness: 0.6 }));
        band.position.set(b.x, b.h * 0.5, b.z); group.add(band);
      }
      /* striped awning over the south ground floor. JC-P3-05: awnings
         used to sit on the face toward z=0, so BAKERY/BOUTIQUE/ARCADE
         wore theirs on the north face — invisible to the default
         north-facing camera. The camera only ever sees SOUTH faces
         (it looks north), so every awning goes on the south face —
         EXCEPT the BOUTIQUE, whose south face is walled in by the
         BAKERY (1 m alley, see below): its awning goes on the east
         face, toward the plaza/spawn. */
      var faceZ = b.z + b.d / 2;
      var out = 1;
      var eastFace = b.sign === 'BOUTIQUE';
      var aw = new THREE.Mesh(eastFace
        ? new THREE.BoxGeometry(1.5, 0.1, Math.min(b.d * 0.55, 9))
        : new THREE.BoxGeometry(Math.min(b.w * 0.55, 9), 0.1, 1.5),
        new THREE.MeshStandardMaterial({ map: b.color === '#7fd4ff' || b.color === '#9fd4ff' ? awnTexBlue : awnTexPink, roughness: 0.85 }));
      if (eastFace) { aw.position.set(b.x + b.w / 2 + 0.7, 3.4, b.z); aw.rotation.z = -0.45; }
      else { aw.position.set(b.x, 3.4, faceZ + out * 0.7); aw.rotation.x = out * 0.45; }
      aw.castShadow = true; group.add(aw);
      var valance = new THREE.Mesh(eastFace
        ? new THREE.BoxGeometry(0.06, 0.35, Math.min(b.d * 0.55, 9))
        : new THREE.BoxGeometry(Math.min(b.w * 0.55, 9), 0.35, 0.06),
        new THREE.MeshStandardMaterial({ map: b.color === '#7fd4ff' || b.color === '#9fd4ff' ? awnTexBlue : awnTexPink, roughness: 0.85 }));
      if (eastFace) valance.position.set(b.x + b.w / 2 + 1.35, 3.05, b.z);
      else valance.position.set(b.x, 3.05, faceZ + out * 1.35);
      group.add(valance);
    }
    /* neon sign on the south face. JC-P3-05: signs used to sit on the
       face toward z=0, so BAKERY/BOUTIQUE/ARCADE wore theirs on the
       north face — invisible to the default north-facing camera, which
       only ever sees south faces. Every sign now faces south (+Z) —
       EXCEPT the BOUTIQUE: its south face (z=20) is 1 m from the
       BAKERY's north face (z=19), a dead alley no camera can see into,
       so its sign faces east (+X), toward the plaza/spawn. */
    var sign = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(b.w * 0.9, 14), 2.6),
      new THREE.MeshBasicMaterial({ map: signTexture(b.sign, '#ff5da2'), transparent: true, fog: false })
    );
    var signZ = b.z + b.d / 2 + 0.15;
    if (b.sign === 'BOUTIQUE') { sign.position.set(b.x + b.w / 2 + 0.15, Math.min(b.h - 2.5, 9), b.z); sign.rotation.y = Math.PI / 2; }
    else sign.position.set(b.x, Math.min(b.h - 2.5, 9), signZ);
    sign.name = 'sign-' + b.sign.toLowerCase().replace(/[^a-z]+/g, '-');
    group.add(sign);
    /* JC-P3-05: photo storefront on the south-face ground floor. The
       repeating facade texture reads as flat colour from the street
       (play-test #4: "one uniform pink wall"), so each shop gets one
       large non-repeating photo panel where the default camera can see
       it. Procedural facade is the fallback if the photo never loads. */
    var STORE_SLOTS = { 'BAKERY': 'facadeBakery', 'BOUTIQUE': 'facadeBoutique', 'ARCADE': 'facadeArcade', 'HOTEL': 'facadeHotel', 'STUDIO': 'facadeStudio' };
    if (STORE_SLOTS[b.sign]) {
      var stMat = withMedia(new THREE.MeshStandardMaterial({ map: facadeTexture(b.style, b.color), roughness: 0.85 }), STORE_SLOTS[b.sign], null, 'storefront-' + b.sign.toLowerCase() + (b.sign === 'BOUTIQUE' ? ' east face' : ' south face'));
      var storefront = new THREE.Mesh(
        b.sign === 'BOUTIQUE'
          ? new THREE.PlaneGeometry(Math.min(b.d * 0.85, 10), 3.0)
          : new THREE.PlaneGeometry(Math.min(b.w * 0.85, 10), 3.0), stMat);
      if (b.sign === 'BOUTIQUE') { storefront.position.set(b.x + b.w / 2 + 0.12, 1.9, b.z); storefront.rotation.y = Math.PI / 2; }
      else storefront.position.set(b.x, 1.9, b.z + b.d / 2 + 0.12);
      storefront.name = 'storefront-' + b.sign.toLowerCase();
      group.add(storefront);
    }
    if (b.tower) {
      /* crystal topper on Jerica Tower */
      var cry = new THREE.Mesh(
        new THREE.OctahedronGeometry(4.5),
        new THREE.MeshStandardMaterial({ map: crystalTexture(), color: '#ffffff', emissive: '#ff2bd1', emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.4 })
      );
      cry.position.set(b.x, b.h + 5.5, b.z); cry.castShadow = true;
      cry.name = 'tower-crystal'; group.add(cry);
      /* plaza LED screen on the tower's plaza (south) face, below the sign */
      var scrFrame = new THREE.Mesh(new THREE.BoxGeometry(11.6, 6.1, 0.3), trimMat);
      scrFrame.position.set(b.x, 4.5, b.z + b.d / 2 + 0.1); group.add(scrFrame);
      /* JC-P4-03: the screen frame is a solid box the orbit camera can
         enter (y 1.45-7.55 on the tower face) — register it so the
         camera raycast stops in front of it. */
      scrFrame.name = 'plaza-screen-frame'; solidMeshes.push(scrFrame);
      var plazaAnim = plazaScreenAnim();
      var scrMat = withVideo(new THREE.MeshBasicMaterial({ map: plazaAnim.tex, fog: false }), 'plazaScreen', plazaAnim, 'plaza-screen tower south face');
      var scr = new THREE.Mesh(new THREE.PlaneGeometry(11, 5.5), scrMat);
      scr.position.set(b.x, 4.5, b.z + b.d / 2 + 0.28); scr.name = 'plaza-screen'; group.add(scr); solidMeshes.push(scr);
    }
    if (b.sign === 'ARCADE') {
      /* billboard on the ARCADE south face (JC-P3-05: it was on the
         west face, which the default north-facing camera never sees —
         play-test #4: "no skyline-dusk billboard". JC-P4-01: lowered
         to y 4.0 — at y 5.5 its centre read NDC y 0.84 from the 12 m
         street approach, above the readable band, so the photo sat
         at the frame edge from the very street it faces). */
      var bbFrame = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.1, 0.3), trimMat);
      bbFrame.position.set(b.x, 4.0, b.z + b.d / 2 + 0.1); group.add(bbFrame);
      /* JC-P4-03: solid box on the ARCADE face (y 1.45-6.55) — see plaza-screen-frame. */
      bbFrame.name = 'billboard-frame'; solidMeshes.push(bbFrame);
      var bbMat = withMedia(new THREE.MeshBasicMaterial({ map: billboardTexture(), fog: false }), 'billboard', null, 'billboard ARCADE south face');
      var bb = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), bbMat);
      bb.position.set(b.x, 4.0, b.z + b.d / 2 + 0.28); solidMeshes.push(bb);
      bb.name = 'billboard'; group.add(bb);
    }
  });

  /* JC-P3-04: two more real-photo posters on south faces (face the
     plaza/spawn, above the signs). JC-P3-05: lowered to y 6 — at 13.5
     they sat above the default camera's top edge from anywhere closer
     than the far plaza. JC-P4-01: lowered to y 5.0 — the v2 verifier
     measured the y-5.5/6 centres at NDC y 0.71-0.82 from their own
     street approaches, above the readable band. Visual only — not in
     solidMeshes, never colliders. */
  [['HOTEL', 'billboard2', 'poster-hotel', 5.0], ['PLAZA', 'billboard3', 'poster-plaza', 5.0]].forEach(function (spec) {
    var pb = null;
    WORLD.buildings.forEach(function (b) { if (b.sign === spec[0]) pb = b; });
    if (!pb) return;
    var faceZ = pb.z + pb.d / 2;
    var pFrame = new THREE.Mesh(new THREE.BoxGeometry(8.6, 4.6, 0.25), trimMat);
    pFrame.position.set(pb.x, spec[3], faceZ + 0.12); group.add(pFrame);
    /* JC-P4-03: solid box on a south face — see plaza-screen-frame. */
    pFrame.name = spec[2] + '-frame'; solidMeshes.push(pFrame);
    var pMat = withMedia(new THREE.MeshBasicMaterial({ map: billboardTexture(), fog: false }), spec[1], null, 'poster ' + spec[2] + ' south face');
    var poster = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), pMat);
    poster.position.set(pb.x, spec[3], faceZ + 0.28); poster.name = spec[2]; group.add(poster); solidMeshes.push(poster);
  });

  buildCafe(group, solidMeshes);

  /* lamps: pole + curved-arm look (arm box) + shaded bulb */
  var lampMetal = new THREE.MeshStandardMaterial({ color: '#2a2438', roughness: 0.45, metalness: 0.6 });
  var lampGlass = new THREE.MeshStandardMaterial({ color: '#ffd9f2', emissive: '#ff9ecf', emissiveIntensity: 1.4 });
  [[-9, -12], [9, -12], [-9, 12], [9, 12], [-9, 30], [9, 30]].forEach(function (p) {
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 5, 8), lampMetal);
    pole.position.set(p[0], 2.5, p[1]); pole.castShadow = true; group.add(pole); solidMeshes.push(pole);
    var collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 8), trimMat);
    collar.position.set(p[0], 1.2, p[1]); group.add(collar);
    var arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.9), lampMetal);
    arm.position.set(p[0], 5.0, p[1] + (p[1] > 0 ? -0.4 : 0.4)); group.add(arm);
    var shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.35, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: '#7b2fbe', roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }));
    shade.position.set(p[0], 4.95, p[1] + (p[1] > 0 ? -0.8 : 0.8)); group.add(shade);
    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), lampGlass);
    bulb.position.set(p[0], 4.8, p[1] + (p[1] > 0 ? -0.8 : 0.8)); group.add(bulb);
  });
  /* benches: real slats + iron legs (same spots + colliders as before) */
  var benchWood = new THREE.MeshStandardMaterial({ map: (function () {
    return canvasTex(128, 64, function (g) {
      var rng = mulberry32(113);
      g.fillStyle = '#8a5a3a'; g.fillRect(0, 0, 128, 64);
      var i;
      for (i = 0; i < 8; i++) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, i * 8, 128, 1); }
      for (i = 0; i < 20; i++) { g.fillStyle = 'rgba(60,30,15,0.3)'; g.fillRect(rng() * 128, rng() * 64, 10 + rng() * 16, 1); }
    });
  })(), roughness: 0.8 });
  [[-4, -9], [4, -9], [-4, 9], [4, 9]].forEach(function (p) {
    var bench = new THREE.Group();
    var i;
    for (i = 0; i < 3; i++) { /* seat slats */
      var slat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.2), benchWood);
      slat.position.set(0, 0.45, -0.24 + i * 0.24); slat.castShadow = true; bench.add(slat);
    }
    for (i = 0; i < 2; i++) { /* back slats */
      var bslat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.05), benchWood);
      bslat.position.set(0, 0.72 + i * 0.22, -0.34); bslat.rotation.x = -0.15; bench.add(bslat);
    }
    [-0.75, 0.75].forEach(function (x) { /* iron legs */
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.6), lampMetal);
      leg.position.set(x, 0.22, 0); bench.add(leg);
    });
    bench.position.set(p[0], 0, p[1]); group.add(bench);
  });
  /* planters: stone box + soil + shrub balls (plaza corners, off the paths) */
  var planterStone = new THREE.MeshStandardMaterial({ map: plasterTexture('#9a8ab0'), roughness: 0.95 });
  var shrubMat = new THREE.MeshStandardMaterial({ color: '#3f8f4f', roughness: 1 });
  var shrubMat2 = new THREE.MeshStandardMaterial({ color: '#5da85f', roughness: 1 });
  [[-16, 20], [16, 20], [-16, -20], [16, -20]].forEach(function (p) {
    var box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 1.4), planterStone);
    box.position.set(p[0], 0.28, p[1]); box.castShadow = true; group.add(box);
    var soil = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 1.2), mat('#3a2418', 1));
    soil.position.set(p[0], 0.56, p[1]); group.add(soil);
    [[0, 0.85, 0, 0.42, shrubMat], [-0.35, 0.7, 0.2, 0.3, shrubMat2], [0.35, 0.72, -0.2, 0.32, shrubMat]].forEach(function (s) {
      var shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(s[3], 1), s[4]);
      shrub.position.set(p[0] + s[0], s[1], p[1] + s[2]); shrub.castShadow = true; group.add(shrub);
    });
    var bloom = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff5da2', emissiveIntensity: 0.5 }));
    bloom.position.set(p[0] + 0.2, 1.25, p[1] + 0.1); group.add(bloom);
  });
  /* fire hydrant by the street corner */
  (function () {
    var red = new THREE.MeshStandardMaterial({ color: '#d21f3c', roughness: 0.5, metalness: 0.25 });
    var hx = 6.8, hz = -6.8;
    var body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.75, 10), red);
    body.position.set(hx, 0.42, hz); body.castShadow = true; group.add(body);
    var dome = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 6), red);
    dome.position.set(hx, 0.82, hz); dome.scale.y = 0.7; group.add(dome);
    var capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 6), lampMetal);
    capTop.position.set(hx, 1.0, hz); group.add(capTop);
    [[0.24, 0], [-0.24, 0], [0, 0.24], [0, -0.24]].forEach(function (o) {
      var noz = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 8), red);
      noz.rotation.z = o[0] ? Math.PI / 2 : 0; noz.rotation.x = o[1] ? Math.PI / 2 : 0;
      noz.position.set(hx + o[0], 0.55, hz + o[1]); group.add(noz);
    });
  })();
  /* street signs at the central crossing */
  [[8.5, 8.5, 'DIAMOND AVE'], [-8.5, -8.5, 'CRYSTAL BLVD']].forEach(function (s) {
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 8), lampMetal);
    pole.position.set(s[0], 1.6, s[1]); pole.castShadow = true; group.add(pole);
    var plate = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.4),
      new THREE.MeshBasicMaterial({ map: signTexture(s[2], '#7fd4ff'), transparent: true, fog: false }));
    plate.position.set(s[0], 3.0, s[1]); plate.rotation.y = s[0] > 0 ? Math.PI / 4 : -Math.PI / 4;
    group.add(plate);
  });
  /* crystal shards: decor + visible boundary ring */
  var shardMat = new THREE.MeshStandardMaterial({ color: '#ff8fd0', emissive: '#ff2bd1', emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.3 });
  for (i = 0; i < 24; i++) {
    var a = (i / 24) * Math.PI * 2;
    var s = new THREE.Mesh(new THREE.OctahedronGeometry(1.1 + (i % 3) * 0.5), shardMat);
    s.position.set(Math.sin(a) * 100, 0.9, Math.cos(a) * 100);
    s.rotation.y = a; s.castShadow = true; group.add(s);
  }
  [[-14, -30], [14, -30], [-14, 34], [14, 34], [-34, 18], [34, 18]].forEach(function (p) {
    var s2 = new THREE.Mesh(new THREE.OctahedronGeometry(1.4), shardMat);
    s2.position.set(p[0], 1.1, p[1]); s2.castShadow = true; group.add(s2);
  });

  /* 2026-12-19: Diamond Downtown had NO trees at all — the first frame
     was asphalt, plaza and facades, which is most of why it read as a
     model instead of a place. Blossom ornamentals line the streets
     Jerica actually walks (her pink, in leaf form), oaks and elms fill
     the open ground, each in a mulch pit with a stone ring. Spots are
     checked against every building footprint, the cafe, both streets
     and the cafe route, and they carry no colliders, so no path,
     mission or camera clearance changes. */
  (function () {
    var kit = createTreeKit(THREE);
    var pitMat = new THREE.MeshStandardMaterial({ color: '#3d2c1e', roughness: 1 });
    var ringMat = new THREE.MeshStandardMaterial({ color: '#9a8ab0', roughness: 0.9 });
    var spots = [
      [-10.5,-28,'ornamental','blossom'],[-10.5,-16,'ornamental','blossom'],
      [-10.5,16,'ornamental','blossom'],[-10.5,32,'ornamental','blossom'],
      [10.5,-28,'ornamental','blossom'],[10.5,-16,'ornamental','blossom'],
      [10.5,34,'ornamental','blossom'],
      [-18,-10.5,'oak','leaf'],[17,-10.5,'oak','leaf2'],
      [-14,40,'oak','leaf'],[16,41,'elm','leaf2'],[-44,-16,'elm','leaf2'],
      [45,-10,'oak','leaf'],[-46,18,'oak','leaf2'],[47,16,'elm','leaf'],
      [-20,-44,'pine','pine'],[20,-46,'pine','pine'],[-48,-38,'pine','pine'],
      [48,-40,'oak','leaf'],[-38,40,'ornamental','blossom'],[40,38,'ornamental','blossom']
    ];
    spots.forEach(function (p, idx) {
      var t = kit.tree(p[2], p[3], 0.92 + ((idx * 37) % 10) * 0.045);
      t.position.set(p[0], 0, p[1]); t.rotation.y = idx * 1.71;
      t.name = 'tree-' + p[2] + '-' + idx; group.add(t);
      var pit = new THREE.Mesh(new THREE.CircleGeometry(1.15, 16), pitMat);
      pit.rotation.x = -Math.PI / 2; pit.position.set(p[0], 0.035, p[1]);
      pit.receiveShadow = true; group.add(pit);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.09, 6, 18), ringMat);
      ring.rotation.x = Math.PI / 2; ring.position.set(p[0], 0.06, p[1]);
      ring.castShadow = true; ring.receiveShadow = true; group.add(ring);
    });
  })();

  return { group: group, solidMeshes: solidMeshes, colliders: colliders };
}

/* The Crystal Cafe: real walls with a real door gap, real floor, ceiling,
   furniture, lights. NOT a solid box — you walk in through the doorway.
   V4: plaster exterior + real glass windows + door awning, tiled floor,
   wainscot wall panels, marble counter, wall TV, umbrella tables outside.
   Wall segments, door gap and furniture colliders are EXACTLY as before. */
function buildCafe(group, solidMeshes) {
  var c = WORLD.cafe, t = 0.4, h = 5, roofH = 7;
  var wallMat = withMedia(new THREE.MeshStandardMaterial({
    map: plasterTexture('#ff9ecf'), roughness: 0.85, metalness: 0.05
  }), 'facadePink', null, 'cafe exterior walls all faces');
  var trimMat = mat('#7b2fbe', 0.8);
  var glassMat = new THREE.MeshStandardMaterial({ color: '#aee2ff', roughness: 0.12, metalness: 0.55 });
  function wall(w, d, x, z, y) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    m.position.set(x, (y == null ? h / 2 : y), z);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m); solidMeshes.push(m);
    return m;
  }
  var cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
  /* north wall, two segments leaving the door gap */
  wall(c.doorX - c.doorHalf - c.minX, t, (c.minX + c.doorX - c.doorHalf) / 2, c.minZ);
  wall(c.maxX - (c.doorX + c.doorHalf), t, (c.doorX + c.doorHalf + c.maxX) / 2, c.minZ);
  /* door lintel over the gap */
  var lintel = new THREE.Mesh(new THREE.BoxGeometry(c.doorHalf * 2, h - 2.6, t), wallMat);
  lintel.position.set(c.doorX, 2.6 + (h - 2.6) / 2, c.minZ); group.add(lintel); solidMeshes.push(lintel);
  /* south + side walls */
  wall(c.maxX - c.minX, t, cx, c.maxZ);
  wall(t, c.maxZ - c.minZ, c.minX, cz);
  wall(t, c.maxZ - c.minZ, c.maxX, cz);
  /* roof slab + parapet (building reads 7 m tall from outside) */
  var roof = new THREE.Mesh(new THREE.BoxGeometry(c.maxX - c.minX + 0.8, 0.5, c.maxZ - c.minZ + 0.8), trimMat);
  roof.position.set(cx, roofH + 0.25, cz); roof.castShadow = true; group.add(roof);
  var filler = new THREE.Mesh(new THREE.BoxGeometry(c.maxX - c.minX + 0.8, roofH - h, c.maxZ - c.minZ + 0.8), wallMat);
  filler.position.set(cx, h + (roofH - h) / 2, cz); group.add(filler); solidMeshes.push(filler);
  /* parapet ring on the cafe roof */
  [[0, -6.1, 16.4, 0.25], [0, 6.1, 16.4, 0.25], [-8.1, 0, 0.25, 12.4], [8.1, 0, 0.25, 12.4]].forEach(function (s) {
    var par = new THREE.Mesh(new THREE.BoxGeometry(s[2], 0.6, s[3]), trimMat);
    par.position.set(cx + s[0], roofH + 0.5 + 0.3, cz + s[1]); group.add(par);
  });
  /* real glass windows with frames on all four faces — the west face in
     particular was a blank wall from the spawn approach. face: N | S |
     W | E; frame/glass/mullion sit proud of the wall face on that side. */
  function cafeWindow(x, z, face) {
    var ew = face === 'W' || face === 'E';
    var frame = new THREE.Mesh(new THREE.BoxGeometry(ew ? 0.1 : 1.9, 1.7, ew ? 1.9 : 0.1), trimMat);
    frame.position.set(x, 1.7, z); group.add(frame);
    var ry = face === 'N' ? Math.PI : face === 'W' ? -Math.PI / 2 : face === 'E' ? Math.PI / 2 : 0;
    var ox = face === 'E' ? 0.06 : face === 'W' ? -0.06 : 0;
    var oz = face === 'S' ? 0.06 : face === 'N' ? -0.06 : 0;
    var glass = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.4), glassMat);
    glass.position.set(x + ox, 1.7, z + oz); glass.rotation.y = ry; group.add(glass);
    var mull = new THREE.Mesh(new THREE.BoxGeometry(ew ? 0.04 : 0.06, 1.4, ew ? 0.06 : 0.04), trimMat);
    mull.position.set(x + ox * 1.3, 1.7, z + oz * 1.3); mull.rotation.y = ry; group.add(mull);
  }
  cafeWindow(15, c.minZ - 0.2, 'N'); cafeWindow(25, c.minZ - 0.2, 'N');
  cafeWindow(15, c.maxZ + 0.2, 'S'); cafeWindow(25, c.maxZ + 0.2, 'S');
  cafeWindow(c.minX - 0.2, 16.5, 'W'); cafeWindow(c.minX - 0.2, 23.5, 'W');
  cafeWindow(c.maxX + 0.2, 16.5, 'E'); cafeWindow(c.maxX + 0.2, 23.5, 'E');
  /* striped awning over the door (north face) */
  var awnTex = awningTexture('#ff5da2', '#ffffff');
  var doorAwn = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 1.3),
    new THREE.MeshStandardMaterial({ map: awnTex, roughness: 0.85 }));
  doorAwn.position.set(c.doorX, 3.3, c.minZ - 0.65); doorAwn.rotation.x = -0.45;
  doorAwn.castShadow = true; group.add(doorAwn);
  var doorVal = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.3, 0.06),
    new THREE.MeshStandardMaterial({ map: awnTex, roughness: 0.85 }));
  doorVal.position.set(c.doorX, 3.0, c.minZ - 1.25); group.add(doorVal);
  /* interior floor (pink tile) + ceiling */
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(c.maxX - c.minX, c.maxZ - c.minZ),
    withMedia(new THREE.MeshStandardMaterial({ map: cafeTileTexture(), roughness: 0.95 }), 'cafeInterior', null, 'cafe interior floor'));
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, 0.02, cz); floor.receiveShadow = true; group.add(floor);
  var ceil = new THREE.Mesh(new THREE.PlaneGeometry(c.maxX - c.minX, c.maxZ - c.minZ), mat('#fff0fa', 1));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, h - 0.05, cz); group.add(ceil);
  /* wainscot wall panels on the interior faces (visual only, 3 cm proud) */
  var panelTex = wallPanelTexture();
  function panel(w, x, z, ry) {
    var p = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2),
      new THREE.MeshStandardMaterial({ map: panelTex, roughness: 0.9 }));
    p.position.set(x, 1.1, z); p.rotation.y = ry; group.add(p);
  }
  panel(6.5, (c.minX + c.doorX - c.doorHalf) / 2, c.minZ + 0.23, 0);
  panel(6.5, (c.doorX + c.doorHalf + c.maxX) / 2, c.minZ + 0.23, 0);
  panel(15.5, cx, c.maxZ - 0.23, Math.PI);
  panel(11.5, c.minX + 0.23, cz, Math.PI / 2);
  panel(11.5, c.maxX - 0.23, cz, -Math.PI / 2);
  /* glowing sign over the door — JC-P3-05: the y-6.1 signs sat above
     the default camera's top edge from the spawn/plaza (the camera
     looks 18° down, so the frame top is only ~14° above horizontal)
     and the beam/floats sat outside the horizontal frustum entirely.
     Scene-graph presence is not visibility. All three face signs now
     sit at EYE LEVEL (y 3.1, just above the windows, below the filler
     slab at y 5–7 so nothing can occlude them), where they land dead
     centre in the default camera's frame from every approach. */
  var sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2),
    new THREE.MeshBasicMaterial({ map: signTexture('CRYSTAL CAFE', '#ff5da2'), transparent: true, fog: false }));
  sign.position.set(c.doorX, 3.1, c.minZ - 0.55);
  sign.rotation.y = Math.PI; /* face north, toward the plaza */
  sign.name = 'cafe-sign-north';
  group.add(sign); solidMeshes.push(sign);
  /* JC-P3-03: the door is on the north face, but the spawn approach meets
     the blank west face and the plaza approach meets the blank south face —
     put the name on those faces too, so the building reads as the café
     from every approach. (JC-P3-05: dropped to eye level y 3.1; the
     south sign is widened to 12 m so it reads from across the plaza.) */
  var signS = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 2.2),
    new THREE.MeshBasicMaterial({ map: signTexture('CRYSTAL CAFE', '#ff5da2'), transparent: true, fog: false }));
  signS.position.set(cx, 3.2, c.maxZ + 0.55);
  signS.name = 'cafe-sign-south';
  group.add(signS); solidMeshes.push(signS); /* default plane normal faces south (+Z) */
  var signW = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.5),
    new THREE.MeshBasicMaterial({ map: signTexture('CRYSTAL CAFE', '#ff5da2'), transparent: true, fog: false }));
  /* JC-P4-01: moved to the NORTH end of the west face (z 15.5, was
     18.5). From spawn the café's west face sits at a 65° bearing at
     z 18.5 — outside the ±50° spawn frustum — but at z 15.5 the
     bearing is ~38°, inside the frame. Same face, same height. */
  signW.position.set(c.minX - 0.55, 3.1, 15.5);
  signW.rotation.y = -Math.PI / 2; /* face west, toward the spawn approach */
  signW.name = 'cafe-sign-west';
  group.add(signW); solidMeshes.push(signW);
  /* JC-P3-05: the door is around the north side — say so on the west
     face, at eye level, so a player arriving from the spawn knows
     where to go without orbiting. */
  var signDoor = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 0.9),
    new THREE.MeshBasicMaterial({ map: signTexture('DOOR ON NORTH SIDE', '#ffffff'), transparent: true, fog: false }));
  signDoor.position.set(c.minX - 0.55, 4.45, 15.5);
  signDoor.rotation.y = -Math.PI / 2;
  signDoor.name = 'cafe-sign-door-hint';
  group.add(signDoor); solidMeshes.push(signDoor);
  /* JC-P3-04: unmissable marker — the cafe must read from across the
     plaza. JC-P3-05: the beam + floating signs were at the cafe centre
     (20, 20), which sits at a 55–63° bearing from the plaza/spawn
     camera — outside its ±50° horizontal frustum — so no player ever
     saw them. They now rise from the cafe's SOUTH-WEST roof corner
     (13, 26), which the plaza camera looks straight at (33° bearing),
     thicker and brighter so they read at a glance. Visual only, never
     in solidMeshes, never a collider, never in the door gap. */
  /* JC-P4-01: beam + floats rebuilt. WHY THE OLD ONES NEVER RENDERED:
     (a) the beam was additive-blended pink at opacity 0.4, 26 m tall
     from the roofline — from the plaza only a ~2 m stub sat below
     the frame's +14° top edge, and additive pink on a bright sky is
     nearly invisible; (b) the floating signs at (14, 7.8, 24) sat
     INSIDE the café filler slab (x 11.6-28.4, y 5-7, z 13.6-26.4)
     and behind its roof slab (y 7.25-7.75) — from every low southern
     camera the sightline hit roof/filler first, so the browser saw
     nothing. NEW beam: SOLID (not additive) bright #ff2bd1 at
     opacity 0.95, 8 m tall from the GROUND at the café's south-west
     OUTSIDE corner (11,27) — clear of filler and roof — top y 8.5
     clears the 7.75 m roofline and reads against the sky, with a
     white-hot core for contrast. NEW floats: 8x1.8 at (17, 4.6,
     27.6), proud of the south face and BELOW the frame top from the
     southern approaches, double-sided, crossed north/south + east. */
  var beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.72, 8, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ff5da2', transparent: true, opacity: 0.34, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  beam.position.set(11, 4.5, 27); beam.name = 'cafe-beam'; group.add(beam);
  var beamCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.10, 0.16, 8, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: '#ffd9f2', transparent: true, opacity: 0.85, fog: false, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  beamCore.position.set(11, 4.5, 27); beamCore.name = 'cafe-beam-core'; group.add(beamCore);
  var beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.9),
    new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff2bd1', emissiveIntensity: 1.6, roughness: 0.2 }));
  beacon.position.set(11, 8.9, 27); beacon.name = 'cafe-beacon'; group.add(beacon);
  [0, Math.PI / 2].forEach(function (ry) {
    var fs = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.8),
      new THREE.MeshBasicMaterial({ map: signTexture('CRYSTAL CAFE', '#ff5da2'), transparent: true, side: THREE.DoubleSide, fog: false }));
    fs.position.set(17, 4.6, 27.6); fs.rotation.y = ry; fs.name = 'cafe-float-sign'; group.add(fs);
  });
  /* JC-P4-01: spawn-visible wayfinding pylon. The café itself sits
     65-80° off the north-facing spawn camera's axis — no sign ON the
     café can be in the spawn frame — so the route marker lives ON
     the route: a 7 m bright pink column at (8,18), on the path's
     north leg, at a 33° bearing in the spawn frame, with a
     west-facing 'CAFE THIS WAY' sign at eye level. Visual only,
     never in solidMeshes, never a collider. */
  var pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 6, 10),
    new THREE.MeshStandardMaterial({ color: '#3a2a4a', roughness: 0.45, metalness: 0.6 }));  /* a real sign post, not a magenta pillar */
  pylon.position.set(8, 3, 18); pylon.name = 'cafe-pylon'; group.add(pylon);
  var pylonBeacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.7),
    new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff2bd1', emissiveIntensity: 1.6, roughness: 0.2 }));
  pylonBeacon.position.set(8, 6.4, 18); pylonBeacon.name = 'cafe-pylon-beacon'; group.add(pylonBeacon);
  var pylonSign = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.8),
    new THREE.MeshBasicMaterial({ map: signTexture('CAFE THIS WAY', '#ffffff'), transparent: true, side: THREE.DoubleSide, fog: false }));
  pylonSign.position.set(7.65, 3.2, 18); pylonSign.rotation.y = -Math.PI / 2; pylonSign.name = 'cafe-pylon-sign'; group.add(pylonSign);
  /* JC-P3-03: glowing door frame so the doorway itself reads at street
     level from the north side. Visual only — not a collider, not in the
     gap, so the walk-in path is unchanged. */
  var glowMat = new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff5da2', emissiveIntensity: 1.4, roughness: 0.4 });
  [-1, 1].forEach(function (s) {
    var trim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 0.18), glowMat);
    trim.position.set(c.doorX + s * (c.doorHalf + 0.15), 1.3, c.minZ - 0.25);
    group.add(trim);
  });
  /* JC-P4-01: ENTER sign over the door + a glowing ground marker on
     the approach, so the doorway reads from the north-side approach
     (the player approaches facing south — yaw 0 — camera north of
     the player, door ~9 m ahead). The ground glow sits just north of
     the existing welcome mat so the two never z-fight. */
  var enterSign = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.8),
    new THREE.MeshBasicMaterial({ map: signTexture('ENTER HERE', '#ffffff'), transparent: true, side: THREE.DoubleSide, fog: false }));
  enterSign.position.set(c.doorX, 4.0, c.minZ - 0.55);
  enterSign.rotation.y = Math.PI;
  enterSign.name = 'cafe-sign-enter';
  group.add(enterSign);
  var doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(4, 2),
    new THREE.MeshBasicMaterial({ color: '#ff5da2', transparent: true, opacity: 0.30, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }));
  doorGlow.rotation.x = -Math.PI / 2;
  doorGlow.position.set(c.doorX, 0.06, c.minZ - 3.4);
  doorGlow.name = 'cafe-door-glow';
  group.add(doorGlow);
  /* JC-P3-05: glowing ground path from the plaza approach, around the
     west side, to the north-face door. The default camera looks north
     and slightly down, so the GROUND is always in frame — a trail on
     it is the one cue that cannot miss the frustum. Dashes run from
     the spawn-side sidewalk (6, 22) east to the cafe's west wall,
     north along it, then east to the door approach; a pink welcome
     mat marks the doorway itself. Visual only — never in solidMeshes,
     never colliders; the route stays clear of the umbrella tables. */
  /* JC-P4-01: CONTINUOUS ribbon (was 0.55x1.1 dashes with 0.5 m gaps,
     starting 6 m from spawn — from the spawn frame it read as
     scattered pink confetti, not a route). One unbroken 1.3 m wide
     ribbon from the spawn plaza (0.5,24) east to the café's west
     wall, north along it, then east to the door approach. Segments
     are 2.1 m long on 1.8 m centres, so each overlaps the next — the
     route reads as a single line from spawn. Visual only, never in
     solidMeshes, never colliders. */
  /* 2026-12-19: the route was a 1.3 m solid magenta carpet at 90%
     opacity — the single cheapest-looking thing in the first frame,
     and it covered the street Jerica stands on. Same route, same
     wayfinding job, now an inlaid light strip with a soft halo, the
     way a real plaza guides you. */
  var ribbonMat = new THREE.MeshBasicMaterial({ color: '#ff7fc0', transparent: true, opacity: 0.92, fog: false });
  var haloMat = new THREE.MeshBasicMaterial({ color: '#ff2bd1', transparent: true, opacity: 0.12, fog: false, blending: THREE.AdditiveBlending, depthWrite: false });
  var ribbonPts = [[0.5, 24], [6, 22], [10, 22], [10, 12.5], [19.5, 11.2]];
  var ribbonGeo = new THREE.BoxGeometry(0.26, 0.04, 2.1);
  var haloGeo = new THREE.BoxGeometry(0.62, 0.02, 2.1);
  (function () {
    var i, j, a, b, dx, dz, len, n, f;
    for (i = 0; i < ribbonPts.length - 1; i++) {
      a = ribbonPts[i]; b = ribbonPts[i + 1];
      dx = b[0] - a[0]; dz = b[1] - a[1];
      len = Math.sqrt(dx * dx + dz * dz);
      n = Math.max(1, Math.ceil(len / 1.8));
      for (j = 0; j < n; j++) {
        f = (j + 0.5) / n;
        var seg = new THREE.Mesh(ribbonGeo, ribbonMat);
        seg.position.set(a[0] + dx * f, 0.05, a[1] + dz * f);
        seg.rotation.y = Math.atan2(dx, dz);
        seg.name = 'cafe-path-ribbon';
        group.add(seg);
        var halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.set(seg.position.x, 0.035, seg.position.z);
        halo.rotation.y = seg.rotation.y; halo.name = 'cafe-path-halo';
        group.add(halo);
      }
    }
  })();
  var mat2 = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6),
    new THREE.MeshStandardMaterial({ color: '#7a2b5c', roughness: 0.95 }));   /* a welcome mat, not a light panel */
  mat2.rotation.x = -Math.PI / 2;
  mat2.position.set(c.doorX, 0.04, c.minZ - 1.6);
  mat2.name = 'cafe-door-mat';
  group.add(mat2);
  /* wall TV on the east interior wall (MEDIA_SLOTS.cafeTv) */
  var tvFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 2.7), trimMat);
  tvFrame.position.set(c.maxX - 0.22, 2.9, 20); group.add(tvFrame);
  var cafeTvAnim = tvAnim();
  var tvMat = withVideo(new THREE.MeshBasicMaterial({ map: cafeTvAnim.tex, fog: false }), 'cafeTv', cafeTvAnim, 'cafe-tv east interior wall');
  var tv = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.35), tvMat);
  tv.position.set(c.maxX - 0.3, 2.9, 20); tv.rotation.y = -Math.PI / 2; tv.name = 'cafe-tv'; group.add(tv);
  /* counter */
  var counter = new THREE.Mesh(new THREE.BoxGeometry(4, 1.1, 1.6), mat('#7b2fbe', 0.7));
  counter.position.set(25.4, 0.55, 23.4); counter.castShadow = true; group.add(counter);
  /* JC-P4-03: the counter is a solid box the low orbit camera can
     enter (top y 1.18 vs camera floor 1.0) — register it + its top. */
  counter.name = 'cafe-counter'; solidMeshes.push(counter);
  var counterTop = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.08, 1.8),
    new THREE.MeshStandardMaterial({ map: marbleTexture(), roughness: 0.35 }));
  counterTop.position.set(25.4, 1.14, 23.4); group.add(counterTop);
  counterTop.name = 'cafe-counter-top'; solidMeshes.push(counterTop);
  /* tables + chairs */
  [[15.5, 17.5], [20, 19], [15.5, 22]].forEach(function (p) {
    var top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.08, 16), mat('#ffffff', 0.5));
    top.position.set(p[0], 0.75, p[1]); top.castShadow = true; group.add(top);
    var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.75, 8), mat('#3a2a4a', 0.6));
    leg.position.set(p[0], 0.37, p[1]); group.add(leg);
    var chair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat('#ff5da2', 0.8));
    chair.position.set(p[0] + 1.3, 0.25, p[1]); chair.castShadow = true; group.add(chair);
  });
  /* outdoor umbrella tables (north of the cafe, clear of the door lane) */
  [[14.5, 10.5], [25.5, 10.5]].forEach(function (p) {
    var top = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.07, 16), mat('#ffffff', 0.5));
    top.position.set(p[0], 0.72, p[1]); top.castShadow = true; group.add(top);
    var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.72, 8), mat('#3a2a4a', 0.6));
    leg.position.set(p[0], 0.36, p[1]); group.add(leg);
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 8), mat('#7b2fbe', 0.6));
    pole.position.set(p[0], 1.6, p[1]); group.add(pole);
    var canopy = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.55, 8),
      new THREE.MeshStandardMaterial({ map: awningTexture('#ff5da2', '#ffffff'), roughness: 0.85 }));
    canopy.position.set(p[0], 2.95, p[1]); canopy.castShadow = true; group.add(canopy);
    /* JC-P4-03: umbrella canopy (y 2.68-3.22) sits right at orbit-camera
       height and the raycast never saw it — the camera clipped through
       it into a pink/white void. Register it; the pole stays visual. */
    canopy.name = 'cafe-umbrella-canopy'; solidMeshes.push(canopy);
    [[1.15, 0], [-1.15, 0]].forEach(function (o) {
      var ch = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), mat('#ff5da2', 0.8));
      ch.position.set(p[0] + o[0], 0.22, p[1] + o[1]); ch.castShadow = true; group.add(ch);
    });
  });
  /* chandelier crystal + warm lights */
  var chand = new THREE.Mesh(new THREE.OctahedronGeometry(0.55),
    new THREE.MeshStandardMaterial({ color: '#ffd9f2', emissive: '#ff5da2', emissiveIntensity: 1.6, roughness: 0.1 }));
  chand.position.set(cx, 4.1, cz); group.add(chand);
  var l1 = new THREE.PointLight('#ffd9f2', 30, 18, 1.6); l1.position.set(cx, 3.9, cz); group.add(l1);
  var l2 = new THREE.PointLight('#fff0d0', 18, 14, 1.6); l2.position.set(25.4, 3.5, 23.4); group.add(l2);
  /* menu board on the south wall (real chalkboard photo over the
     procedural fallback) */
  var menu = new THREE.Mesh(new THREE.PlaneGeometry(5, 2),
    withMedia(new THREE.MeshBasicMaterial({ map: signTexture('MENU · BUBBLE TEA · CAKE', '#ffffff'), transparent: true }), 'cafeMenu', null, 'cafe menu board interior south wall'));
  menu.position.set(cx, 3, c.maxZ - 0.25); menu.rotation.y = Math.PI; group.add(menu);
  /* framed wall art on the north interior wall (real cafe photo) —
     clear of the door gap, visual only */
  var artFrame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 0.08), trimMat);
  artFrame.position.set(15.5, 2.6, c.minZ + 0.22); group.add(artFrame);
  var art = new THREE.Mesh(new THREE.PlaneGeometry(3, 2),
    withMedia(new THREE.MeshBasicMaterial({ color: '#ff9ecf', fog: false }), 'cafeArt', null, 'cafe wall art interior north wall'));
  art.position.set(15.5, 2.6, c.minZ + 0.28); art.name = 'cafe-wall-art'; group.add(art);
}

/* ---------------- character pose (procedural walk/run/jump) ----------------
   Drives ONLY pivot rotations. Never touches userData (round-1 opener
   lesson: wholesale userData overwrites kill the loop's refs). */
var GAIT_SCRATCH = {};
export function poseAvatar(pivots, o) {
  /* o: { phase, speedNorm, airborne, sprint, t } */
  var swing = Math.sin(o.phase) * 0.65 * o.speedNorm;
  var swing2 = Math.sin(o.phase) * 0.5 * o.speedNorm;
  if (o.airborne) {
    if (pivots.thighL) pivots.thighL.rotation.x = -0.55;
    if (pivots.thighR) pivots.thighR.rotation.x = 0.25;
    if (pivots.kneeL) pivots.kneeL.rotation.x = 0.9;
    if (pivots.kneeR) pivots.kneeR.rotation.x = 0.5;
    if (pivots.shoulderL) pivots.shoulderL.rotation.x = -2.4;
    if (pivots.shoulderR) pivots.shoulderR.rotation.x = -2.4;
    if (pivots.spine) pivots.spine.rotation.x = 0.08;
    if (pivots.ankleL) pivots.ankleL.rotation.x = 0.25;
    if (pivots.ankleR) pivots.ankleR.rotation.x = 0.25;
    return;
  }
  if (o.crouch) { /* T2: crouch / slide pose — deep knee bend, spine pitched */
    if (pivots.thighL) pivots.thighL.rotation.x = -1.5;
    if (pivots.thighR) pivots.thighR.rotation.x = -1.1;
    if (pivots.kneeL) pivots.kneeL.rotation.x = 1.9;
    if (pivots.kneeR) pivots.kneeR.rotation.x = 1.6;
    if (pivots.shoulderL) pivots.shoulderL.rotation.x = -0.5;
    if (pivots.shoulderR) pivots.shoulderR.rotation.x = -0.5;
    if (pivots.spine) { pivots.spine.rotation.x = 0.38; pivots.spine.rotation.y = 0; }
    if (pivots.head) pivots.head.rotation.x = -0.25;
    if (pivots.ankleL) pivots.ankleL.rotation.x = -0.3;
    if (pivots.ankleR) pivots.ankleR.rotation.x = -0.3;
    return;
  }
  /* MEGA realistic-human gait (game/gait.js): heel-toe ankle roll,
     knee lift, counter arm swing, torso counter-rotation, run lean/
     flight bob, idle breathing + weight shift. Phone/street-combat
     poses run after poseAvatar and still win the frame. */
  var pose = gaitPose(o.phase, o.speedNorm < 0.05 ? 0 : speedTo01(o.speedNorm * 8.6), o.t, GAIT_SCRATCH);
  applyGait(pivots, pose, { hipY: (pivots.hips && pivots.hips.userData && typeof pivots.hips.userData.restY === 'number') ? pivots.hips.userData.restY : 0.607, hipX: 0 });
  if (pivots.eyelidL && pivots.eyelidR) {
    var lid = 0.78 * (1 + blinkAmount(o.t, 9) * 1.5);
    pivots.eyelidL.scale.y = lid; pivots.eyelidR.scale.y = lid;
  }
}

/* ---------------- Jerica skins (JC-P3-04) ----------------
   Applies the procedural outfit/face/hair textures to the meshes
   buildPerson already built. Character materials are SHARED via a
   module-level cache in jadon-characters (same pink = same material
   for hoodie and hair), so every material is CLONED before a map is
   set — otherwise the hoodie pattern would land on her hair. Only
   material maps change; pivots and userData are never touched. */
var HOODIE_PARTS = ['torso', 'shoulders', 'hood', 'kangarooPocket', 'sleeve', 'forearm', 'shoulderBall', 'elbowBall', 'cuffArm'];
function skinJerica(jerica) {
  var hoodie = hoodieTexture(), skirt = skirtTexture(), shoe = shoeTexture();
  var hair = hairTexture(), skin = skinTexture();
  jerica.traverse(function (o) {
    if (!o.isMesh || !o.material || !o.material.isMeshStandardMaterial) return;
    var tex = null;
    if (HOODIE_PARTS.indexOf(o.name) !== -1) tex = hoodie;
    else if (o.name === 'skirt') tex = skirt;
    else if (o.name === 'shoe' || o.name === 'heelCounter') tex = shoe;
    else if (o.name === 'hairDome' || o.name === 'ponytail') tex = hair;
    else if (o.name === 'skull' || o.name === 'jaw') tex = skin;
    if (!tex) return;
    var m = o.material.clone();
    m.map = tex; m.color.set('#ffffff'); m.needsUpdate = true;
    o.material = m;
  });
  /* blush discs on the cheeks — children of the head pivot, which
     already exists; hr matches buildPerson's kid head radius. */
  var pivots = jerica.userData.pivots;
  if (pivots && pivots.head) {
    var hr = 0.072 * JERICA_SPEC.height * 1.32;
    var blushMat = new THREE.MeshStandardMaterial({ color: '#ff8fb0', roughness: 0.9, transparent: true, opacity: 0.55 });
    [-1, 1].forEach(function (s) {
      var blush = new THREE.Mesh(new THREE.CircleGeometry(hr * 0.17, 10), blushMat);
      blush.position.set(s * hr * 0.5, hr * 0.55, hr * 0.85);
      pivots.head.add(blush);
    });
  }
}

/* ---------------- boot + game loop ---------------- */
var G = null; /* live game state, for debugging from the console */

function el(id) { return document.getElementById(id); }

function showErr(msg) {
  var e = el('err');
  if (!e) return;
  e.hidden = false;
  e.textContent = 'Jerica\'s City could not start: ' + msg +
    ' — try reloading. The city hub is still open at /city/.';
}

function setLoader(text) {
  var l = el('loaderTxt');
  if (l) l.textContent = text;
}

/* JC-P3-06 (V6): additive save fields. Old v4/v5 saves {x, z, foundCafe, t}
   load fine — every new field gets its default here, and each module's
   own ensure* helper re-validates its fields at init (never overwriting
   a present value). The save key is UNCHANGED. */
export function applySaveDefaults(s) {
  if (!s || typeof s !== 'object') s = {};
  if (typeof s.v !== 'number') s.v = 6;
  if (typeof s.coins !== 'number' || isNaN(s.coins) || s.coins < 0) s.coins = 50;
  if (typeof s.health !== 'number' || isNaN(s.health)) s.health = 100;
  if (!Array.isArray(s.inventory)) s.inventory = [];
  if (typeof s.paintballs !== 'number' || isNaN(s.paintballs) || s.paintballs < 0) s.paintballs = 10;
  if (typeof s.audioMuted !== 'boolean') s.audioMuted = false;
  if (typeof s.sfxMuted !== 'boolean') s.sfxMuted = false;
  if (typeof s.sfxVolume !== 'number' || isNaN(s.sfxVolume)) s.sfxVolume = 0.9;
  if (typeof s.musicVolume !== 'number' || isNaN(s.musicVolume)) s.musicVolume = 0.5;
  s.sfxVolume = Math.min(1, Math.max(0, s.sfxVolume));
  s.musicVolume = Math.min(1, Math.max(0, s.musicVolume));
  if (['show', 'hide', 'clean'].indexOf(s.hudMode) < 0) s.hudMode = 'show';
  /* Train 1: touch-controls settings — controls.js normalizeControls
     re-validates the field values at init. */
  if (!s.controls || typeof s.controls !== 'object') s.controls = { sens: 1, btnScale: 1, btnOpacity: 0.9, layout: true, scheme: 'auto' };
  if (typeof s.puppy !== 'boolean') s.puppy = false;
  if (!s.apartment || typeof s.apartment !== 'object') {
    /* same defaults as apartment.js DEFAULT_APARTMENT */
    s.apartment = { wall: 'pink', floor: 'wood', items: [
      { id: 'apt-default-plant', type: 'plant', x: 32.5, z: 17.5, ry: 0 },
      { id: 'apt-default-lamp', type: 'lamp', x: 40.6, z: 16.2, ry: 0 },
      { id: 'apt-default-poster', type: 'poster', x: 36, z: 15.55, ry: 0 }
    ] };
  }
  if (!s.look || typeof s.look !== 'object') {
    /* same defaults as customize.js DEFAULT_LOOK (JERICA_SPEC look) */
    s.look = { top: 'top-pink-hoodie', bottom: 'bot-purple-skirt', shoes: 'shoe-white',
      jacket: 'jacket-none', hairStyle: 'hair-ponytail', hairColor: 'hc-pink',
      skin: 'skin-tan', hat: 'hat-none', glasses: 'glasses-none',
      backpack: 'pack-none', jewelry: 'jewel-none' };
  }
  if (!s.graphics || typeof s.graphics !== 'object') s.graphics = { quality: 'medium', rain: false, dayCycle: true, dayTime: 0.32 };
  if (!s.course || typeof s.course !== 'object') {
    s.course = { bestHeight: 0, bestTime: null, checkpoint: 0, completions: 0, summit: false };
  }
  if (typeof s.dadVisits !== 'number') s.dadVisits = 0;
  if (typeof s.dadWaitLeft !== 'number') s.dadWaitLeft = 300;
  if (typeof s.dadTalkedVisit !== 'number') s.dadTalkedVisit = -1;
  /* JC-BUILD T2 (fun systems): additive fields, defaults only — the
     owning modules re-validate their own shapes at init. */
  if (!s.missions || typeof s.missions !== 'object') s.missions = { active: null, progress: null, completed: [] };
  if (!s.jeep || typeof s.jeep !== 'object') s.jeep = { x: 14, z: -18, heading: Math.PI, raceBest: null, raceWins: 0, unlocked: true };
  if (typeof s.shards !== 'number' || isNaN(s.shards) || s.shards < 0) s.shards = 0;
  if (!Array.isArray(s.shardsFound)) s.shardsFound = [];
  if (typeof s.shardsRewarded !== 'boolean') s.shardsRewarded = false;
  if (!s.board || typeof s.board !== 'object') s.board = { equipped: false };
  if (!s.decks || typeof s.decks !== 'object') s.decks = { crystalBoard: false };
  if (!s.towerEvent || typeof s.towerEvent !== 'object') s.towerEvent = { lastAt: 0, count: 0 };
  /* JC-BUILD T4 (story campaign): additive only — stage/flags are
     re-validated and stage re-derived by story.js at init. */
  if (!s.story || typeof s.story !== 'object') s.story = { stage: 0, flags: {}, finished: false };
  return s;
}

function freshSave() {
  return applySaveDefaults({ x: WORLD.spawn.x, z: WORLD.spawn.z, foundCafe: false, t: Date.now() });
}

function loadSave() {
  try {
    var raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    var s = JSON.parse(raw);
    if (typeof s.x !== 'number' || typeof s.z !== 'number') return null;
    return applySaveDefaults(s);
  } catch (e) { return null; }
}

function saveGame() {
  if (!G) return;
  try {
    /* V6: persist the whole save object (position + all module fields),
       not just {x, z, foundCafe, t}. G.save is the live save object the
       ctx shares with the modules, so their writes land here. */
    var s = G.save || {};
    s.x = G.player.x; s.z = G.player.z; s.foundCafe = G.foundCafe; s.t = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch (e) { /* private mode — play on without saving */ }
}

function toast(msg, ms) {
  var t = el('toast');
  if (!t) return;
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._h);
  t._h = setTimeout(function () { t.hidden = true; }, ms || 4000);
}

function setObjective(text, done) {
  var o = el('objective');
  if (!o) return;
  o.textContent = (done ? '✅ ' : '⭐ ') + text;
  o.classList.toggle('done', !!done);
}

/* JC-BUILD T1: three-mode HUD (Normal / Hidden / 100% hidden — clean
   view), logic in game/hud-mode.js, mode persisted as save.hudMode.
   G.hudVisible stays as the legacy boolean (true only in Normal). */
var _cleanTaps = (typeof HudMode.createTripleTapTracker === 'function')
  ? HudMode.createTripleTapTracker({ windowMs: 900, radiusPx: 80, count: 3 }) : null;
function setHudMode(mode, silent) {
  var m = HudMode.normalizeHudMode(mode);
  var hud = el('hud');
  if (hud) hud.classList.toggle('hud--hidden', m !== 'show');
  try {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('hud-clean', m === 'clean');
      document.body.classList.toggle('hud-off', m === 'hide');
    }
  } catch (e) { /* body classes are the clean-mode switch — best effort in headless */ }
  var btn = el('hudBtn');
  if (btn) { btn.setAttribute('aria-pressed', String(m !== 'show')); btn.textContent = m === 'show' ? '👁' : '👁‍🗨'; }
  var hint = el('hint');
  if (hint) hint.style.display = m === 'show' ? '' : 'none';
  if (G) { G.hudVisible = m === 'show'; G.hudMode = m; }
  try {
    if (G && G.save) { G.save.hudMode = m; saveGame(); }
  } catch (e) { /* persistence is best-effort */ }
  if (!silent) {
    if (m === 'clean') toast('Clean view — U, a quick triple-tap, or Esc brings the HUD back');
    else if (m === 'hide') toast('HUD hidden — U or the eye button brings it back');
  }
  return m;
}
/* JC-P4-03: U / eye button is a TOGGLE, not a 3-step cycle (play-test
   #7 defect #11). The old cycle was show -> hide -> clean -> show, so
   a restore press from 'hide' landed on 'clean' — the HUD stayed
   invisible and the press read as dropped; only the next press
   (clean -> show) restored it. The in-game toast already promised
   otherwise ('HUD hidden — U or the eye button brings it back'), and
   the touch help already documents clean as a Phone -> Settings
   choice, so the toggle is the documented behaviour: show <-> hide,
   clean -> show. Clean stays reachable via Phone Settings
   (phone.js calls ctx.setHudMode directly). */
export function nextHudMode(mode) {
  var m = HudMode.normalizeHudMode(mode);
  return m === 'show' ? 'hide' : 'show';
}
function cycleHud() { return setHudMode(nextHudMode(G ? G.hudMode : 'show')); }
function setHudVisible(v) { return setHudMode(v ? 'show' : 'hide', true) === 'show'; }

export function boot() {
  if (G) return G;
  var stage = el('stage');
  if (!stage) throw new Error('game stage missing');
  setLoader('Building Diamond Downtown…');

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    throw new Error('WebGL is not available in this browser (' + (e && e.message ? e.message : 'unknown') + ')');
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); /* perf wave: cap 1.5 (was 2 = 4x pixels on phones); graphics.js quality/adaptive may lower further */
  renderer.setSize(stage.clientWidth || window.innerWidth, stage.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  stage.appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xe8a0c8, 80, 700); /* perf wave: fog 80..700 (was 100..1100) */

  /* V29 portrait framing (play-test 2026-12-16): the camera was created
     with aspect 1 and only corrected on window resize, so on a portrait
     phone the square frustum rendered into a tall canvas — model tall
     and razor-thin, head cropped behind the HUD. Create with the real
     aspect and a responsive vertical FOV (portrait widens so the
     horizontal view survives), and remember the base FOV on the camera
     so weapons/ADS restore THIS value, not a hardcoded 64. */
  var _vw = stage.clientWidth || window.innerWidth, _vh = stage.clientHeight || window.innerHeight;
  var camera = new THREE.PerspectiveCamera(responsiveFov(_vw / _vh), _vw / _vh, 0.1, 900);
  camera.userData.baseFov = camera.fov;
  camera.position.set(0, 4, 34); /* provisional; reset from spawn below once player/cam exist */

  /* lights */
  var hemi = new THREE.HemisphereLight(0xffd9f2, 0x4a6a4a, 0.9);
  scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
  sun.position.set(60, 90, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -90; sun.shadow.camera.right = 90;
  sun.shadow.camera.top = 90; sun.shadow.camera.bottom = -90;
  sun.shadow.camera.far = 260;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  setLoader('Placing Jerica…');
  var built = buildDistrict();
  scene.add(built.group);
  var districtGroups = [built.group]; /* perf wave: distance-culled in step() */
  /* JC-BUILD T3: Districts 2 + 3 geometry, built with the same
     helpers so the city reads as one place. Their colliders and
     camera-solid meshes merge into the District 1 sets BEFORE G is
     created, so movement, the Jeep and the camera all treat the
     expanded world as one collision source of truth. A district
     that fails to build never kills boot. */
  var districtHelpers = {
    mat: mat, signTexture: signTexture, canvasTex: canvasTex,
    facadeTexture: facadeTexture, awningTexture: awningTexture,
    plasterTexture: plasterTexture, shadeHex: shadeHex, withMedia: withMedia
  };
  [['district2', District2Mod, 'buildDistrict2'], ['district3', District3Mod, 'buildDistrict3'],
   ['district4', District4Mod, 'buildDistrict4'], ['district5', District5Mod, 'buildDistrict5']].forEach(function (spec) {
    try {
      var d = spec[1][spec[2]](THREE, districtHelpers);
      if (d && d.group) {
        scene.add(d.group);
        districtGroups.push(d.group);
        built.colliders = built.colliders.concat(d.colliders || []);
        built.solidMeshes = built.solidMeshes.concat(d.solidMeshes || []);
      }
    } catch (e) {
      try { console.warn('[jerica-game] ' + spec[0] + ' build failed soft:', e && e.message ? e.message : e); } catch (e2) { /* ignore */ }
    }
  });

  /* Jerica — procedural, from the proven character system */
  var jerica = buildPerson(JERICA_SPEC);
  /* crystal hair star: a Jerica touch, added as a child of the head pivot.
     (Adds a mesh — never overwrites userData.) */
  var pivots = jerica.userData.pivots;
  if (pivots && pivots.hips) pivots.hips.userData.restY = pivots.hips.position.y; /* MEGA gait hip base */
  if (pivots && pivots.head) {
    var star = new THREE.Mesh(new THREE.OctahedronGeometry(0.035),
      new THREE.MeshStandardMaterial({ color: '#ff5da2', emissive: '#ff2bd1', emissiveIntensity: 1.2, roughness: 0.2 }));
    star.position.set(0.075, 0.055, 0.055);
    pivots.head.add(star);
  }
  skinJerica(jerica); /* JC-P3-04: hoodie/skirt/shoes/hair/face textures */
  jerica.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });
  scene.add(jerica);

  /* player state */
  var save = loadSave() || freshSave();
  var player = {
    x: save ? save.x : WORLD.spawn.x,
    z: save ? save.z : WORLD.spawn.z,
    y: 0, vy: 0, grounded: true,
    vx: 0, vz: 0, heading: WORLD.spawn.yaw, walkPhase: 0
  };
  var cam = { yaw: WORLD.spawn.yaw, pitch: 0.26, dist: 4.2 }; /* perf wave: closer start view (was pitch 0.32, dist 6.5) */
  /* V31: a saved position inside/against a facade must not replay
     embedded — depenetrate before first render, fall back to spawn
     if overlapping colliders leave no clear spot. Then SNAP the boot
     camera through the same collider clamp step() uses (current:null
     = no lerp from a provisional/in-wall position). */
  var _dep = depenetrate(player.x, player.z, 0.35, built.colliders);
  if (_dep.clear) { player.x = _dep.x; player.z = _dep.z; }
  else { player.x = WORLD.spawn.x; player.z = WORLD.spawn.z; }
  /* V32: face the clearest view on boot instead of always north —
     a save against a facade no longer replays staring into the wall. */
  cam.yaw = bootViewYaw(player.x, player.z, built.colliders);
  player.heading = cam.yaw;
  var _bootCam = computeCameraPosition({
    target: { x: player.x, y: 1.5, z: player.z }, yaw: cam.yaw, pitch: cam.pitch,
    dist: cam.dist, current: null, lastGood: null, dt: 0.016,
    raycast: null, colliders: built.colliders
  });
  camera.position.set(_bootCam.pos.x, _bootCam.pos.y, _bootCam.pos.z);
  jerica.position.set(player.x, 0, player.z);
  jerica.rotation.y = player.heading;

  /* input: Jadon's proven unified input (keyboard + mouse + touch + pad) */
  var input = createInput(stage, { autoLock: true });
  try { attachZoom(stage, cam); } catch (e) { /* zoom is additive */ }
  stage.addEventListener('click', function () {
    if (!input.isTouch && !input.locked) { try { input.lockPointer(); } catch (e) { /* ignore */ } }
    resumeVideos(); /* JC-P3-05: a click is a gesture — resume any video the autoplay policy blocked at boot */
  });
  /* JC-P4-03 (play-test #7 defect #9): the stage click was the ONLY
     resume path, so a keyboard-first player (WASD + E, never clicking)
     left an autoplay-blocked video paused for the whole session while
     the procedural fallback ran — which reads as a slow slideshow with
     no video motion. Any keydown or pointerdown anywhere (including
     HUD-button clicks, which never reach the stage listener) now
     resumes blocked videos. resumeVideos only plays paused videos,
     so this is a no-op once playback is running. */
  try {
    document.addEventListener('keydown', resumeVideos);
    document.addEventListener('pointerdown', resumeVideos);
  } catch (e) { /* the stage click remains as the resume path */ }

  G = {
    renderer: renderer, scene: scene, camera: camera, jerica: jerica, pivots: pivots,
    player: player, cam: cam, input: input, colliders: built.colliders,
    solidMeshes: built.solidMeshes, foundCafe: !!(save && save.foundCafe),
    hudVisible: !(save && save.hudMode && save.hudMode !== 'show'), hudMode: (save && save.hudMode) || 'show', errors: 0, lastSave: 0, clock: new THREE.Clock(),
    raycaster: new THREE.Raycaster(), tmpV: new THREE.Vector3(),
    save: save, moduleUpdates: [], p3: null, districtGroups: districtGroups, _cullTimer: 0
  };
  if (_bootCam.lastGood) G._lastGoodCam = _bootCam.lastGood; /* V31: boot camera already collider-clamped */

  /* HUD wiring */
  el('hudBtn').addEventListener('click', function () { cycleHud(); });
  /* Train 1: ⚙ Options button (in .hud--tr) — opens the phone straight
     at the Settings tab when phone.js offers openSettings(). */
  var _optionsBtn = el('optionsBtn');
  if (_optionsBtn) _optionsBtn.addEventListener('click', function () {
    try {
      if (PhoneMod && typeof PhoneMod.openSettings === 'function') PhoneMod.openSettings();
      else if (PhoneMod && typeof PhoneMod.openPhone === 'function') PhoneMod.openPhone();
    } catch (e) { /* the phone is a bonus — never break boot wiring */ }
  });
  setHudMode(G.hudMode, true);
  /* Clean-view restore: quick triple-tap anywhere on touch (touch
     pointers only — drags/mouse/fire can never trip it; see hud-mode.js). */
  try {
    document.addEventListener('pointerdown', function (e) {
      if (!G || G.hudMode !== 'clean' || !_cleanTaps || !e) return;
      var hit = _cleanTaps.push({ t: Date.now(), x: e.clientX || 0, y: e.clientY || 0, pointerType: e.pointerType });
      if (hit) { setHudMode('show', true); toast('HUD is back — clean view off'); }
    });
  } catch (e) { /* U + Esc remain as restore paths */ }
  el('helpBtn').addEventListener('click', function () { el('helpPanel').hidden = false; });
  el('helpClose').addEventListener('click', function () { el('helpPanel').hidden = true; });
  el('startOver').addEventListener('click', function () {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    player.x = WORLD.spawn.x; player.z = WORLD.spawn.z; player.y = 0; player.vy = 0;
    /* V31: snap the camera to the respawn instead of lerping across
       the city (through facades) from wherever she was. */
    try {
      var _rsCam = computeCameraPosition({
        target: { x: player.x, y: 1.5, z: player.z }, yaw: G.cam.yaw, pitch: G.cam.pitch,
        dist: G.cam.dist, current: null, lastGood: null, dt: 0.016,
        raycast: null, colliders: G.colliders
      });
      G.camera.position.set(_rsCam.pos.x, _rsCam.pos.y, _rsCam.pos.z);
      if (_rsCam.lastGood) G._lastGoodCam = _rsCam.lastGood;
    } catch (e) { /* camera snap is best-effort */ }
    G.foundCafe = false;
    /* V6: reset the whole save in place (same object the ctx shares, so
       modules see the reset) and re-apply Jerica's classic look. */
    try {
      var s = G.save || {};
      Object.keys(s).forEach(function (k) {
        if (k !== 'x' && k !== 'z' && k !== 'foundCafe' && k !== 't') delete s[k];
      });
      applySaveDefaults(s);
      s.x = WORLD.spawn.x; s.z = WORLD.spawn.z; s.foundCafe = false; s.t = Date.now();
      if (G.p3 && G.p3.ctx && G.p3.ctx.modules.customize) G.p3.ctx.modules.customize.applyLook(G.p3.ctx);
      if (G.p3) G.p3.refreshColliders();
    } catch (e) { /* reset is best-effort; the game still restarts */ }
    setObjective('Find the Crystal Café — pink building, south-east of the plaza.', false);
    el('helpPanel').hidden = true;
    toast('Fresh start — back at the plaza.');
  });
  if (G.foundCafe) {
    setObjective('You found the Crystal Café! Explore Diamond Downtown.', true);
  } else {
    setObjective('Find the Crystal Café — pink building, south-east of the plaza.', false);
  }
  /* JC-P4-01: compass marker (see cafeCompass) + Help-panel media
     status. The compass is a SIBLING of #objective, so setObjective's
     textContent writes can never wipe it. Both are best-effort HUD
     extras — a missing element never breaks boot. */
  try {
    var _obj = el('objective');
    var _compass = document.createElement('div');
    _compass.id = 'cafe-compass';
    _compass.setAttribute('role', 'status');
    _compass.style.cssText = 'margin-top:4px;font-weight:700;color:#ff2bd1;background:rgba(20,8,32,0.72);padding:2px 8px;border-radius:8px;display:inline-block';
    _compass.textContent = cafeCompass(player.x, player.z, cam.yaw, G.foundCafe).text;
    if (_obj && _obj.parentNode) _obj.parentNode.appendChild(_compass);
    else if (el('hud')) el('hud').appendChild(_compass);
    G._compassEl = _compass;
    var _helpBox = el('helpPanel') ? el('helpPanel').querySelector('.panel__box') : null;
    if (_helpBox) {
      var _media = document.createElement('div');
      _media.id = 'mediaStatus';
      _media.style.cssText = 'margin-top:10px;font-size:12px;line-height:1.5;white-space:pre-wrap';
      _helpBox.appendChild(_media);
      mediaStatus();
    }
  } catch (e) { /* compass / media panel are best-effort */ }
  /* JC-P3-06: wire the feature modules (guarded — one failing module
     never kills boot; see initP306Modules below). */
  initP306Modules();
  initP400Modules(); /* JC-P4-00: 12 districts + peds + traffic + drivable cars */
  /* MEGA last: needs ctx.districts (36 destructibles) + weapons hook. */
  try { var _mega = MegaMod.init(G.p3.ctx); if (_mega) { G.p3.ctx.mega = _mega; G.p3.ctx.modules.mega = _mega; } } catch (e) { /* mega must never kill boot */ }
  /* V26 upgrade wave last: needs cars/missions/graphics/audio live. */
  try { var _up = UpgradeMod.init(G.p3.ctx); if (_up) { G.p3.ctx.upgrade = _up; G.p3.ctx.modules.upgrade = _up; } } catch (e) { /* upgrade wave must never kill boot */ }
  /* V27 perfection last: publishes ctx.a11y for phone/missions/peds. */
  try { var _perf = PerfectionMod.init(G.p3.ctx); if (_perf) { G.p3.ctx.perfection = _perf; G.p3.ctx.modules.perfection = _perf; } } catch (e) { /* perfection must never kill boot */ }
  setLoader('Ready!');
  el('loader').classList.add('done');
  el('app').hidden = false;
  setTimeout(function () { el('loader').hidden = true; }, 350);
  setInterval(saveGame, 5000);

  window.addEventListener('resize', function () {
    var w = stage.clientWidth || window.innerWidth, h = stage.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.fov = responsiveFov(camera.aspect);
    camera.userData.baseFov = camera.fov;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  renderer.setAnimationLoop(tick);
  return G;
}

/* ---------------- JC-P3-06: feature-module hook ----------------
   Wires the 10 feature modules into the live game. Order: audio,
   graphics, apartment, shop, customize, dad, webs, climb, puppy, phone
   (phone last so it can host shop/customize). Every init is guarded;
   a module that throws or returns false simply stays off and the game
   plays on. Modules self-register their per-frame update via
   ctx.registerUpdate — except DAD, which the hook registers explicitly
   so its update runs once per frame AFTER input.poll() (it consumes
   input edges). The registered updates run at the end of step(), after
   poseAvatar (the phone's arm pose must win the frame) and before
   render. */
var P3_MODULES = null;
var P4_MODULES = null; /* JC-P4-00 */

function safeP3(name, fn) {
  try { return fn(); } catch (err) {
    try { console.warn('[p3-06] ' + name + ' failed:', err && err.message ? err.message : err); } catch (e2) { /* ignore */ }
    return null;
  }
}

function initP306Modules() {
  if (!G || P3_MODULES) return P3_MODULES;
  var baseColliders = G.colliders.slice(); /* P3-05 colliders — never mutated */
  var moduleUpdates = G.moduleUpdates;
  var save = G.save || {};
  /* Apartment decor moves solid items: rebuild G.colliders from the
     base set + fresh apartment colliders after every decorate change.
     The apartment module calls ctx.refreshColliders() on each change. */
  function refreshColliders() {
    try {
      var apt = [];
      if (ApartmentMod && typeof ApartmentMod.getColliders === 'function') apt = ApartmentMod.getColliders() || [];
      G.colliders = baseColliders.concat(G.districtColliders || []).concat(apt); /* JC-P4-00: keep district colliders across decor rebuilds */
    } catch (e) { /* keep the colliders we have */ }
  }
  var ctx = {
    THREE: THREE, G: G, WORLD: WORLD,
    save: save,
    persist: function () { saveGame(); },
    toast: toast, setObjective: setObjective,
    registerUpdate: function (fn) { if (typeof fn === 'function') moduleUpdates.push(fn); },
    audio: null, setQuality: null, getQuality: null, openCustomize: null,
    setHudMode: function (m) { return setHudMode(m); },
    getHudMode: function () { return G ? G.hudMode : 'show'; },
    refreshColliders: refreshColliders,
    modules: {},
    webs: null, dad: null, climb: null, puppy: null, graphics: null,
    buildPerson: buildPerson /* V26: upgrade-wave civilians use the realistic rig */
  };
  G.p3 = { ctx: ctx, refreshColliders: refreshColliders };
  /* JC-P4-02 Phase B: hand the Phase A district list to the life
     modules (shops / missions / pets resolve district positions
     from it; they fall back to V6 coordinates when it is absent). */
  try {
    if (typeof DISTRICTS !== 'undefined' && Array.isArray(DISTRICTS)) ctx.districts = DISTRICTS;
  } catch (e) { /* districts are optional */ }

  /* 1. audio — first, so every later module can play sounds. init sets
     ctx.audio itself (SFX + 3000 Studios radio shuffle). */
  safeP3('audio', function () { return AudioMod.init(ctx); });
  /* 2. graphics — shadow-camera fix, reflections, quality toggle. */
  var gfx = safeP3('graphics', function () { return GraphicsMod.init(ctx); });
  if (gfx) {
    ctx.graphics = gfx;
    ctx.setQuality = function (level) { try { return gfx.setQuality(level); } catch (e) { return false; } };
    ctx.getQuality = function () { try { return gfx.getQuality(); } catch (e) { return 'medium'; } };
  }
  /* 3. apartment — enterable interior east of the cafe (door on the
     west face). Merge its colliders into the game set. */
  safeP3('apartment', function () { return ApartmentMod.init(ctx); });
  ctx.modules.apartment = { getLocation: function () { return { x: 36, z: 20, name: "Jerica's Apartment" }; } };
  refreshColliders();
  /* 4. shop + 5. customize (phone hosts both; shop's Clothes tab calls
     ctx.openCustomize, which is set here). */
  safeP3('shop', function () { return ShopMod.init(ctx); });
  ctx.modules.shop = ShopMod;
  safeP3('customize', function () { return CustomizeMod.init(ctx); });
  ctx.modules.customize = CustomizeMod;
  ctx.openCustomize = function (arg) { try { return CustomizeMod.openCustomize(arg); } catch (e) { return false; } };
  /* 6. dad — truck visits every 5 min of play, paintballs, talk rewards.
     DAD does NOT self-register: the hook registers api.update so it runs
     once per frame after input.poll(). */
  var dad = safeP3('dad', function () { return DadMod.init(ctx); });
  if (dad) {
    ctx.dad = dad;
    ctx.modules.dad = dad;
    /* Live map marker for the phone: DAD's figure position, only while
       he is actually out of the truck (visible). */
    /* JC-P4-04 V18: point the map marker at the dad module's live
       accessor (tracks the drive-in too); the old version returned
       null while the truck was driving in (dad group invisible). */
    try {
      dad.getPosition = function () { return dad.getLivePosition(); };
    } catch (e) { /* the map marker is a bonus */ }
    if (typeof dad.update === 'function') {
      ctx.registerUpdate(function (dt, t) { dad.update(dt, t); });
    }
  }
  /* 6b. JC-OVERHAUL T3 weapons — AFTER dad: weapons.js sets ctx.weapons
     in its own init (dad only consults it at fire time, so the order is
     not load-critical). Self-registers its update (swap/reload timers +
     the ADS camera override, which must run after the core positioned
     the camera — module updates run last in step(), so it wins). */
  var weapons = safeP3('weapons', function () { return WeaponsMod.init(ctx); });
  if (weapons) ctx.modules.weapons = weapons;
  /* 7. webs + 8. climb (climb after webs is fine: webs re-resolves
     course anchors on every shot; climb draws the course orbs). */
  var webs = safeP3('webs', function () { return WebsMod.init(ctx); });
  if (webs) { ctx.webs = webs; ctx.modules.webs = webs; }
  var climb = safeP3('climb', function () { return ClimbMod.init(ctx); });
  if (climb) { ctx.climb = climb; ctx.modules.climb = climb; }
  /* 9. puppy — waits at the climb summit; follows once won. */
  var puppy = safeP3('puppy', function () { return PuppyMod.init(ctx); });
  if (puppy) { ctx.puppy = puppy; ctx.modules.puppy = puppy; }
  /* JC-BUILD T4: register the story campaign's defs + gate into the
     mission system BEFORE missions init validates the save, so a
     mid-campaign save resumes with its story mission intact. */
  safeP3('story-register', function () {
    MissionsMod.registerMissionDefs(StoryMod.STORY_DEFS);
    MissionsMod.setStoryGate(StoryMod.storyGate);
    return true;
  });
  /* 9b. JC-BUILD T2 fun systems — missions first (it owns the
     #objective line), then jeep (the race may borrow the line),
     shards, skateboard, and the Tower Light-Up event (which reads
     jeep + missions state and gifts the Crystal Board deck). All
     self-register their updates and fail soft. */
  /* JC-P4-03 (play-test #7 defect #4): shops registers BEFORE missions
     so its update sees the interact edge first. shops.js yields the
     edge whenever a mission giver is nearer than the counter (nearest
     prompt wins), so Pippa keeps E when she is the nearest prompt and
     the café counter gets E when it is — the old order (missions
     first) let Pippa eat every E press in the overlap zone around the
     café door, and talkTo() answered with a toast instead of opening
     the counter. DAD still registers first (step 6) and still wins
     near DAD; tower/cars register after shops and are geometrically
     disjoint from every shop counter (tower door ~38 m, jeep spawn
     ~25 m from the nearest counter). */
  var shops = safeP3('shops', function () { return ShopsMod.init(ctx); });
  if (shops) { ctx.shops = shops; ctx.modules.shops = shops; }
  var missions = safeP3('missions', function () { return MissionsMod.init(ctx); });
  if (missions) {
    ctx.missions = missions; ctx.modules.missions = missions;
    /* JC-P4-03: publish the talk range so shops.js can arbitrate the
       E press against mission givers without duplicating the number
       (shops.js falls back to 2.8 when this is absent). */
    try { ctx.missionTalkRange = MissionsMod.TALK_RANGE; } catch (e) { /* fallback in shops.js */ }
  }
  var jeep = safeP3('jeep', function () { return JeepMod.init(ctx); });
  if (jeep) { ctx.jeep = jeep; ctx.modules.jeep = jeep; }
  var shards = safeP3('shards', function () { return ShardsMod.init(ctx); });
  if (shards) { ctx.shards = shards; ctx.modules.shards = shards; }
  var board = safeP3('skateboard', function () { return SkateboardMod.init(ctx); });
  if (board) { ctx.skateboard = board; ctx.modules.skateboard = board; }
  var lightup = safeP3('lightup', function () { return LightupMod.init(ctx); });
  if (lightup) { ctx.lightup = lightup; ctx.modules.lightup = lightup; }
  /* 9c. JC-BUILD T3 districts: fitting-room / toy-corner prompts
     (district2) and the beach water animation (district3). Their
     GEOMETRY was already built in boot(); these are the live hooks. */
  var district2 = safeP3('district2', function () { return District2Mod.init(ctx); });
  if (district2) { ctx.district2 = district2; ctx.modules.district2 = district2; }
  var district3 = safeP3('district3', function () { return District3Mod.init(ctx); });
  if (district3) { ctx.district3 = district3; ctx.modules.district3 = district3; }
  /* 9e. JC-BUILD T5 districts: ferris wheel / carousel / string
     lights + the Arcade balloon-pop mini-game (district4) and the
     Rainbow Estates lamp glow (district5). GEOMETRY was already
     built in boot(); these are the live hooks. */
  var district4 = safeP3('district4', function () { return District4Mod.init(ctx); });
  if (district4) { ctx.district4 = district4; ctx.modules.district4 = district4; }
  var district5 = safeP3('district5', function () { return District5Mod.init(ctx); });
  if (district5) { ctx.district5 = district5; ctx.modules.district5 = district5; }
  /* 9d. JC-BUILD T4 story campaign — the cutscene player first (the
     story module plays scenes through it), then the campaign itself
     (mission hooks, finale dressing, the relit skyline, replay sign). */
  var cutscene = safeP3('cutscene', function () { return CutsceneMod.init(ctx); });
  if (cutscene) { ctx.cutscene = cutscene; ctx.modules.cutscene = cutscene; }
  var story = safeP3('story', function () { return StoryMod.init(ctx); });
  if (story) { ctx.story = story; ctx.modules.story = story; }
  /* 10. phone — last, so it can host shop/customize and read
     quality/music state. */
  safeP3('phone', function () { return PhoneMod.init(ctx); });
  ctx.modules.phone = PhoneMod;
  /* 10b. JC-OVERHAUL T1 (re-integrated): controls — AFTER phone, so
     ctx.controls exists for the phone's Settings → 🎮 Controls rows.
     Applies save.controls to the live input config + touch layer and
     owns later changes. */
  var controls = safeP3('controls', function () { return ControlsMod.init(ctx); });
  if (controls) ctx.modules.controls = controls;
  /* 10c. Xbox street controls — after controls (settings live
     there + input-layer localStorage). Self-registers its update;
     reads ctx.getPeds (handed over in initP400Modules once peds
     exist) so targeting sees the live residents. */
  var street = safeP3('street-combat', function () { return StreetMod.init(ctx); });
  if (street) ctx.modules.streetCombat = street;
  /* 10d. Xbox room wrestling — after street-combat so it shares the
     same context stack (Room pushed on arena entry, popped on exit;
     street update yields while Room owns input). */
  var room = safeP3('room-wrestling', function () { return RoomMod.init(ctx); });
  if (room) ctx.modules.roomWrestling = room;
  /* 10e. Xbox armed FPS — after street/room so it shares the context
     stack and its camera override runs after weapons ADS + room
     camera. Wraps ctx.weapons.tryShot (equip gate); dad projectiles
     and weapons mags stay authoritative. */
  var fps = safeP3('fps-weapons', function () { return FpsMod.init(ctx); });
  if (fps) ctx.modules.fpsWeapons = fps;
  /* 11. JC-P4-02 Phase B — LIFE: life missions, more pets, tower
     interior. Each init is safeP3-wrapped like the rest, so one
     failing module never takes the game down. Order matters: shops
     before missions-life (missions poll shop purchases) — shops itself
     now registers in 9b, before missions (JC-P4-03 nearest-prompt
     arbitration); pets after puppy (pets.js yields the follow slot to
     the puppy when the puppy is active), tower last (it only
     teleports). */
  var missionsLife = safeP3('missions-life', function () { return MissionsLifeMod.init(ctx); });
  if (missionsLife) { ctx.missionsLife = missionsLife; ctx.modules.missionsLife = missionsLife; }
  var pets = safeP3('pets', function () { return PetsMod.init(ctx); });
  if (pets) { ctx.pets = pets; ctx.modules.pets = pets; }
  var tower = safeP3('tower', function () { return TowerMod.init(ctx); });
  if (tower) { ctx.tower = tower; ctx.modules.tower = tower; }
  /* 12. JC-P4-02 Phase C multiplayer — after phone, so the Friends
     HUD button lands next to the phone button. safeP3-guarded like every
     other module: if init fails, solo play continues untouched. */
  safeP3('multiplayer', function () { return MultiplayerMod.init(ctx); });
  /* Late meshes (apartment, climb course, DAD's truck) cast shadows too. */
  if (gfx && typeof gfx.refreshShadows === 'function') {
    safeP3('graphics-refresh', function () { gfx.refreshShadows(G.scene); return true; });
  }
  P3_MODULES = { ctx: ctx, refreshColliders: refreshColliders };
  return P3_MODULES;
}

/* JC-P4-00 — full-city modules: 12 districts + roads, pedestrians,
   ambient traffic, drivable cars. Same guarded pattern as P3-06:
   one failing module never kills boot. Peds/traffic/cars self-register
   their updates via ctx.registerUpdate — do NOT register them again
   here (double registration would double their speed). */
function initP400Modules() {
  if (!G || P4_MODULES) return P4_MODULES;
  var ctx = (G.p3 && G.p3.ctx) || null;
  if (!ctx) return null;
  /* 1. districts — 11 new districts + road network. Merge colliders
     (refreshColliders() in the P3-06 hook already includes
     G.districtColliders, so apartment decor changes keep them). */
  var dist = safeP3('districts', function () { return DistrictsMod.init(ctx); });
  if (dist) {
    ctx.districts = dist; ctx.modules.districts = dist;
    /* JC-P4-04 V18: ctx.districts must be the DISTRICTS *array* — the
       live value was the districts init() return { group, meshes,
       colliders }, so findDistrict() in pets/shops/missions-life never
       found a district (all reads are Array.isArray checks).
       ctx.modules.districts keeps the init object. */
    ctx.districts = DistrictsMod.DISTRICTS;
    try {
      G.districtColliders = (typeof DistrictsMod.districtColliders === 'function') ? (DistrictsMod.districtColliders() || []) : [];
      G.colliders = G.colliders.concat(G.districtColliders);
    } catch (e) { /* keep the colliders we have */ }
  }
  /* 2. peds + 3. traffic — self-registering. */
  safeP3('peds', function () { return PedsMod.init(ctx); });
  ctx.getPeds = function () { return PedsMod.getPeds(); }; /* street-combat targeting */
  safeP3('traffic', function () { return TrafficMod.init(ctx); });
  /* 4. cars — drivable Turbo Jeep + roster; self-registering. */
  var cars = safeP3('cars', function () { return CarsMod.init(ctx); });
  if (cars) { ctx.cars = cars; ctx.modules.cars = cars; }
  /* Late meshes cast shadows too. */
  var gfx = ctx.graphics;
  if (gfx && typeof gfx.refreshShadows === 'function') {
    safeP3('graphics-refresh-p4', function () { gfx.refreshShadows(G.scene); return true; });
  }
  P4_MODULES = { ctx: ctx };
  return P4_MODULES;
}

var _target = { x: 0, y: 0, z: 0 };

function tick() {
  if (!G) return;
  try {
    step();
    G.errors = 0;
  } catch (err) {
    G.errors++;
    /* Guarded loop (opener lesson): one bad frame must never kill
       rendering. Log it, keep going; only surface a banner after a
       sustained failure streak. */
    if (G.errors === 1) console.error('[jerica-game] frame error:', err);
    if (G.errors === 30) showErr('the 3D scene keeps failing (' + (err && err.message ? err.message : 'unknown') + ')');
    if (G.errors > 120) { G.renderer.setAnimationLoop(null); return; }
  }
}

function step() {
  var dt = Math.min(G.clock.getDelta(), 0.05);
  if (!isFinite(dt) || dt < 0) dt = 0.016; /* JC-P4-01: a NaN clock delta must not poison the frame */
  var t = G.clock.elapsedTime;
  var st = G.input.poll();
  /* JC-BUILD T4: while a cutscene plays, gameplay input is locked —
     cutscene.js sets G.cutsceneLock and handles advance/skip through
     its own listeners; here every movement/action edge is zeroed so
     Jerica stands still and no module sees a stray interact/fire. */
  if (G.cutsceneLock) {
    st.moveX = 0; st.moveY = 0; st.lookX = 0; st.lookY = 0;
    st.jump = false; st.fire = false; st.interact = false;
    st.sprint = false; st.sprintTap = false; st.menu = false; st.hud = false;
  }
  var p = G.player;

  /* look: orbit camera. JC-P3-05: pitch was capped at 1.0 rad (57°) —
     orbiting into the cafe wall pulled the camera to 1.6 m and tipped
     it nearly straight down, which read as "stuck / pitched steeply
     down" (play-test #4). Pitch now caps at 0.55 rad (31°) and the
     raycast clamp never pulls the camera closer than 2.2 m. */
  /* JC-P4-01: NaN-proof look (see sanitizeLook) — a single NaN drag
     delta used to poison yaw/pitch and then the whole camera. */
  if (G.fpsLookActive && !G.cutsceneLock &&
      G.input.mode !== 'drive' && G.input.mode !== 'fly') {
    /* FPS owns yaw/pitch (orbit pitch clamp cannot look up): stash
       the device look for fps-weapons, which applies rawLook spec
       rates / ADS+assist scaling after movement. */
    G._fpsDeviceLook = { x: st.lookX, y: st.lookY };
  } else {
    var _look = sanitizeLook(G.cam, st.lookX, st.lookY);
    G.cam.yaw = _look.yaw; G.cam.pitch = _look.pitch;
    G._fpsDeviceLook = null;
  }

  /* HUD toggle (U) + help (H) — edges from the input state */
  if (st.hud) cycleHud();
  if (st.menu) {
    el('helpPanel').hidden = false;
    if (G.hudMode === 'clean') setHudMode('show', true);
  }

  /* GTA driving extras (D-pad radio/weather, L3/H horn): the input
     lib produces the edges; consume them here against the live
     audio/graphics modules. Headlights (D-pad Down/L) are consumed
     by the vehicle modules (jeep.js/cars.js) so only the driven
     vehicle's lamps toggle. */
  try {
    var _ctx = G.p3 && G.p3.ctx;
    var _music = _ctx && _ctx.audio && _ctx.audio.music;
    if (_music) {
      if (st.radioNext || st.trackNext) _music.next();
      else if ((st.radioPrev || st.trackPrev) && _music.prev) _music.prev();
      if (st.radioToggle && _music.toggleMute) _music.toggleMute();
    }
    if (st.horn && _ctx && _ctx.audio && _ctx.audio.play) _ctx.audio.play('horn');
    if (st.weather && _ctx && _ctx.graphics && _ctx.graphics.setRain) {
      var _rain = !(_ctx.graphics.getRain && _ctx.graphics.getRain());
      _ctx.graphics.setRain(_rain);
      toast(_rain ? '🌧️ Rain on' : '☀️ Rain off');
    }
  } catch (e) { /* driving extras must never break the frame */ }

  /* JC-OVERHAUL T2: CoD abilities — crouch + slide (math in
     abilities.js). Slide: a fresh crouch press while sprinting fast on
     the ground locks velocity along the run direction, decaying over
     SLIDE_TIME. Crouch: hold (Ctrl/C, touch DOWN, pad B) to move at
     half speed, low. GTA pad: A sprint / X jump / L3 crouch arrive
     via the input lib's GTA mapping (docs/CONTROLS-GTA.md). */
  var preSpeed = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
  if (typeof p.slideT !== 'number') { p.slideT = 0; p.slideDirX = 0; p.slideDirZ = 0; }
  if (AbilitiesMod.slideShouldStart({ crouchEdge: !!st.crouch, sprint: !!(st.sprint || st.sprintTap), grounded: p.grounded, speed: preSpeed, sliding: p.slideT > 0 })) {
    p.slideT = AbilitiesMod.SLIDE_TIME;
    var _sl = preSpeed > 0.01 ? 1 / preSpeed : 0;
    p.slideDirX = p.vx * _sl; p.slideDirZ = p.vz * _sl;
  }
  if (p.slideT > 0) p.slideT = Math.max(0, p.slideT - dt);
  var sliding = p.slideT > 0;
  var crouching = !sliding && !!st.crouchHeld && p.grounded && !G.cutsceneLock;
  p.crouching = crouching; p.sliding = sliding;

  /* movement, camera-relative */
  var sprint = st.sprint || st.sprintTap;
  var speed = (sprint ? 8.6 : 4.2) * (crouching ? AbilitiesMod.CROUCH_SPEED_MULT : 1);
  var mx = st.moveX, my = st.moveY;
  var mlen = Math.sqrt(mx * mx + my * my);
  if (mlen > 1) { mx /= mlen; my /= mlen; }
  var sy = Math.sin(G.cam.yaw), cy = Math.cos(G.cam.yaw);
  /* Camera faces (sin yaw, cos yaw) on the ground plane; right is
     (-cos yaw, sin yaw). Forward input (my) walks away from the camera,
     strafe (mx) walks sideways. */
  var wx = sy * my - cy * mx;
  var wz = cy * my + sy * mx;
  var tx = wx * speed, tz = wz * speed;
  if (sliding) { /* T2: during a slide the run direction owns the velocity */
    var _ss = AbilitiesMod.slideSpeedAt(p.slideT);
    tx = p.slideDirX * _ss; tz = p.slideDirZ * _ss;
  }
  var accel = p.grounded ? 26 : 12;
  p.vx += (tx - p.vx) * Math.min(1, accel * dt);
  p.vz += (tz - p.vz) * Math.min(1, accel * dt);

  /* jump + gravity (T2: jumping cancels a slide) */
  if (st.jump && p.slideT > 0) p.slideT = 0;
  if (st.jump && p.grounded) { p.vy = 8.8; p.grounded = false; }
  p.vy -= 24 * dt;
  var fixed = movePlayer(p.x, p.z, p.vx, p.vz, dt, 0.35, G.colliders);
  p.x = fixed.x; p.z = fixed.z;
  var wasGrounded = p.grounded;
  p.y += p.vy * dt;
  if (!p.grounded && p.y > (p.peakY || 0)) p.peakY = p.y; /* T4: fall tracking */
  if (p.y <= 0) {
    p.y = 0; p.vy = 0; p.grounded = true;
    /* JC-OVERHAUL T4: fall damage — the Boss's "only a little" rule.
       fallDamage() is 0 under ~6.5 m and caps at 10 HP; the result
       floors at 1 HP so a fall alone never knocks Jerica out (DAD's
       visits heal her back to full). */
    if (!wasGrounded && AbilitiesMod) {
      var fallDist = p.peakY || 0;
      p.peakY = 0;
      try {
        var fd = AbilitiesMod.fallDamage(fallDist);
        if (fd > 0 && G.save) {
          var hpNow = (typeof G.save.health === 'number') ? G.save.health : 100;
          G.save.health = Math.max(1, hpNow - fd);
          toast('🩹 Ouch! That fall cost ' + fd + ' health — DAD can patch you up.');
          saveGame();
        }
      } catch (e) { /* fall damage must never break the step */ }
    }
  }

  /* character: face movement, pose */
  var moving = Math.sqrt(p.vx * p.vx + p.vz * p.vz);
  var speedNorm = Math.min(1, moving / 8.6);
  if (moving > 0.4) {
    var want = Math.atan2(p.vx, p.vz);
    var diff = want - p.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.heading += diff * Math.min(1, 12 * dt);
  }
  p.walkPhase += phaseRate(moving) * dt; /* MEGA: stride-matched phase, feet plant */
  G.jerica.position.set(p.x, p.y, p.z);
  G.jerica.rotation.y = p.heading;
  poseAvatar(G.pivots, { phase: p.walkPhase, speedNorm: speedNorm, airborne: !p.grounded, sprint: sprint, t: t, crouch: crouching || sliding });

  /* V30 viewport sync: fullscreen/orientation/visualViewport changes
     do not always fire window resize before first frames; a stale
     aspect stretched the model vertically in portrait. Reconcile
     renderer + camera with the stage size every frame (cheap). */
  (function () {
    var stg = el('stage'); if (!stg) return;
    var w = stg.clientWidth || window.innerWidth, h = stg.clientHeight || window.innerHeight;
    if (w > 0 && h > 0 && Math.abs(G.camera.aspect - w / h) > 0.01) {
      G.camera.aspect = w / h;
      G.camera.fov = responsiveFov(G.camera.aspect);
      G.camera.userData.baseFov = G.camera.fov;
      G.camera.updateProjectionMatrix();
      G.renderer.setSize(w, h);
    }
  })();
  /* camera: orbit behind Jerica, raycast-clamped out of buildings
     (JC-P4-03: computeCameraPosition — clamped desired distance,
     re-clamped lerp, validated last-good; see its comment). */
  _target.x = p.x; _target.y = p.y + ((crouching || sliding) ? 1.05 : 1.5); _target.z = p.z; /* JC-OVERHAUL T2: lowered camera target while crouched/sliding, through P4-03 computeCameraPosition */
  /* GTA R3 look-behind: flip camera yaw while held, never mutate
     G.cam.yaw (release snaps back). Cinematic B: slow orbit while driving. */
  var _camYaw = G.cam.yaw + (st.lookBehindHeld ? Math.PI : 0) +
    (st.cinematicHeld ? Math.sin(t * 0.35) * 0.9 : 0);
  var _cam = computeCameraPosition({
    target: _target, yaw: _camYaw, pitch: G.cam.pitch,
    /* V29: portrait pullback — at dist 4.2 on a tall phone Jerica filled
       the frame height and her head sat under the top HUD/GFX pill. */
    dist: (G.cam.dist = dampZoom(G.cam.dist, G.cam.distTarget || G.cam.dist, dt)) * (G.camera.aspect < 0.8 ? 1.45 : (G.camera.aspect < 1 ? 1.2 : 1)),
    colliders: G.colliders,
    current: { x: G.camera.position.x, y: G.camera.position.y, z: G.camera.position.z },
    lastGood: G._lastGoodCam || null, dt: dt,
    raycast: function (origin, dir, far) {
      G.raycaster.set(origin, dir);
      G.raycaster.far = far;
      var hits = G.raycaster.intersectObjects(G.solidMeshes, false);
      return hits.length ? hits[0].distance : null;
    }
  });
  G.camera.position.set(_cam.pos.x, _cam.pos.y, _cam.pos.z);
  if (_cam.lastGood) G._lastGoodCam = _cam.lastGood;
  G.camera.lookAt(_target.x, _target.y, _target.z);
  /* FPS equip blend starts from this exact third-person pose */
  G._thirdPersonCam = {
    pos: { x: _cam.pos.x, y: _cam.pos.y, z: _cam.pos.z },
    look: { x: _target.x, y: _target.y, z: _target.z }, fov: (G.camera.userData.baseFov || 64)
  };

  /* JC-P4-01: one-time door hint when the player reaches the north
     approach (the compass already points here from spawn). */
  if (!G.foundCafe && !G._doorToasted && Math.hypot(p.x - WORLD.cafe.doorX, p.z - WORLD.cafe.doorZ) <= 6 && p.z <= WORLD.cafe.doorZ + 0.5) {
    G._doorToasted = true;
    toast('🚪 The café door is on this north side — walk straight in!');
  }

  /* objective: entering the cafe completes it (JC-P4-01: forgiving
     doorway-radius trigger — see cafeDoorNear). */
  if (!G.foundCafe && cafeDoorNear(p.x, p.z)) {
    G.foundCafe = true;
    setObjective('You found the Crystal Café! Explore Diamond Downtown.', true);
    toast('☕ You found the Crystal Café — welcome in!');
    saveGame();
  }

  /* JC-P4-01: compass DOM update (spawn-visible café cue). */
  if (G._compassEl) {
    var _cc = cafeCompass(p.x, p.z, G.cam.yaw, G.foundCafe);
    if (G._compassEl._last !== _cc.text) { G._compassEl._last = _cc.text; G._compassEl.textContent = _cc.text; }
  }

  /* status line: where you are. Sprint pill (JC-P3-04): derived from
     actual speed first (moving > 6.5 m/s is sprinting no matter which
     input flag produced it), and from held intent second (Shift/RUN held
     + pushing a direction reads Sprinting even while velocity is still
     ramping or the player is pressed against a wall) — so a still frame
     with Shift held says so. */
  var where = el('where');
  if (where) {
    var inCafe = insideCafe(p.x, p.z);
    var label = inCafe ? 'Inside the Crystal Café'
      : (District2Mod.labelAt(p.x, p.z) || District3Mod.labelAt(p.x, p.z) || District4Mod.labelAt(p.x, p.z) || District5Mod.labelAt(p.x, p.z) || 'Diamond Downtown');
    var sprinting = moving > 6.5 || (sprint && mlen > 0.1);
    var txt = label + ' · ' + (!p.grounded ? 'Jumping' : sprinting ? 'Sprinting' : moving > 0.5 ? 'Walking' : 'Standing');
    if (where._last !== txt) { where._last = txt; where.textContent = txt; }
  }

  /* animated procedural screens (JC-P3-05): redraw the plaza screen +
     cafe TV canvases a few times a second so they visibly move even
     when their mp4 never loads; withVideo disables an anim when the
     real video swaps in. */
  for (var si = 0; si < screenAnims.length; si++) screenAnims[si].update(t);

  /* JC-P3-06: run registered module updates (audio footsteps, graphics
     late-mesh sweep, apartment door, DAD, webs, climb, puppy, phone
     pose). After poseAvatar — the phone's arm pose must win the frame —
     and after input.poll() — DAD consumes fresh input edges. One bad
     module update never kills the frame (logged once per slot). */
  var _mu = G.moduleUpdates;
  if (_mu) {
    for (var _mi = 0; _mi < _mu.length; _mi++) {
      try { _mu[_mi](dt, t); } catch (err) {
        if (!_mu._logged) _mu._logged = {};
        if (!_mu._logged[_mi]) { _mu._logged[_mi] = true; console.error('[jerica-game] module update failed:', err); }
      }
    }
  }

  /* perf wave: district distance culling, rechecked 2x/sec. Colliders
     and solidMeshes are untouched; only rendering visibility toggles. */
  G._cullTimer = (G._cullTimer || 0) + dt;
  if (G._cullTimer >= 0.5 && G.districtGroups) {
    G._cullTimer = 0;
    for (var _di = 0; _di < G.districtGroups.length; _di++) {
      var _dg = G.districtGroups[_di];
      if (!_dg) continue;
      if (!_dg.userData._cullCenter) {
        try {
          var _bb = new THREE.Box3().setFromObject(_dg);
          var _bc = _bb.getCenter(new THREE.Vector3());
          var _bs = _bb.getSize(new THREE.Vector3());
          _dg.userData._cullCenter = { x: _bc.x, z: _bc.z, r: Math.max(_bs.x, _bs.z) / 2 };
        } catch (e) { _dg.userData._cullCenter = { x: 0, z: 0, r: 1e9 }; }
      }
      var _cc = _dg.userData._cullCenter;
      var _dx = p.x - _cc.x, _dz = p.z - _cc.z;
      _dg.visible = (Math.sqrt(_dx * _dx + _dz * _dz) - _cc.r) <= 450;
    }
  }

  G.renderer.render(G.scene, G.camera);
}

/* Auto-boot on import in a real page (Jadon pattern: import = boot).
   In Node (no document) the module only exports — the harness can test
   the pure functions without a WebGL context. */
if (typeof document !== 'undefined' && document.getElementById && document.getElementById('stage')) {
  try {
    boot();
  } catch (err) {
    console.error('[jerica-game] boot failed:', err);
    showErr(err && err.message ? err.message : String(err));
    var l = el('loader');
    if (l) l.classList.add('done');
  }
}
