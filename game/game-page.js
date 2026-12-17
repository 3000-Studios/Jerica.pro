/* /game/ page controller — mirrors Jadon's proven city-page.js pattern:
   PLAY routes through the sunrise cinematic (/game-opener.html?next=game),
   which redirects back here with ?play=1 and auto-starts the game below.
   start() reveals the game shell and dynamically imports the game module,
   which boots on import. ?play=1 deep-links straight into the game.
   The game module shows its own loader/error UI; this file only owns
   the start screen and the import failure path. */
var doc = document, W = window;
var started = false;

function showImportError(e) {
  var err = doc.getElementById('err');
  err.hidden = false;
  err.textContent = '';
  var h = doc.createElement('h2'); h.textContent = 'The game could not load';
  var p = doc.createElement('p');
  p.textContent = 'Check your internet connection and try again. (' +
    (e && e.message ? e.message : 'unknown error') + ')';
  var b = doc.createElement('a'); b.href = '/game/'; b.className = 'btn btn--play';
  b.textContent = 'Try again';
  err.append(h, p, b);
  var loader = doc.getElementById('loader');
  if (loader) loader.classList.add('done');
}

function start() {
  if (started) return;
  started = true;
  var startScreen = doc.getElementById('start');
  if (startScreen) startScreen.hidden = true;
  var game = doc.getElementById('game');
  game.hidden = false;
  doc.body.classList.add('playing');
  try {
    if (W.matchMedia('(pointer: coarse)').matches && doc.documentElement.requestFullscreen) {
      doc.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(function () {});
    }
  } catch (e) { /* fullscreen is optional */ }
  /* Cache discipline (JC-P2-11 lesson): versioned URL, bump ?v= on change.
     ?v=6 (JC-P3-06, rebased onto P3-05): apartment, shop + customization,
     DAD, phone menu, webs + Sky Climb, puppy, SFX + 3000 Studios radio,
     shadows fix.
     ?v=7 (JC-BUILD T2): missions, Turbo Jeep + plaza race, crystal
     shards, skateboard, Tower Light-Up event.
     ?v=8 (JC-BUILD T3): District 2 (Crystal Shopping District) +
     District 3 (Starlight Beach) as playable geometry, expansion
     missions, customization completion (tints, Jeep custom, deck
     picker, apartment themes).
     ?v=9 (JC-BUILD T4): the story campaign "The Night the Lights
     Went Out" — cutscene player (game/cutscene.js) + 8 chained story
     missions (game/story.js) with pre-rendered Piper voice clips.
     ?v=10 (JC-BUILD T5): world expansion wave 2 — District 4
     Dreamland Amusement Park (ferris wheel, carousel, Arcade with
     the Balloon Pop mini-game) + District 5 Rainbow Residential
     Estates (8 rainbow houses, Nova's enterable house, Rainbow
     Park), 2 expansion missions, crystal shards 25 → 35.
     ?v=11 (JC-P4-01): cafe spawn cues + quest trigger + plaza screen +
     camera guards, paint drag-gate (dad ?v=2), CSP R2/jadon origins,
     Phase A 12 districts + peds + traffic + 4 drivable cars.
     ?v=12 (JC-P4-02 rebase): dialog fix (game.css), DAD timer/countdown/
     FIRE button (dad/phone/webs ?v=3), Phase B LIFE + Phase C multiplayer,
     CSP peerjs connect-src. */
  import('/game/jerica-game.js?v=33') /* V33: graphics wave — Low/Med/High/Ultra/Cinematic/Auto presets, procedural detail textures, golden-hour grade, fountain caustics, HUD polish */.catch(showImportError);
}

function exitGame() {
  if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(function () {});
  W.location.href = '/city/';
}

/* JC-P3-03: PLAY goes through the sunrise cinematic first; the cinematic
   redirects back here with ?play=1, which auto-starts the game below. */
doc.getElementById('playBtn').addEventListener('click', function () {
  W.location.href = '/game-opener.html?next=game';
});
var exitBtn = doc.getElementById('exitBtn');
if (exitBtn) exitBtn.addEventListener('click', exitGame);
if (/[?&]play=1\b/.test(W.location.search)) start();
