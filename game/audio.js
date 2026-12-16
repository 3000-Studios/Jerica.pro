/* JC-P3-06 — audio.js
 *
 * Sound effects (100% procedural WebAudio — zero downloads, zero
 * licensing risk) + the always-on 3000 Studios music shuffle player.
 *
 * Music pool: ONLY files verified live 2026-12-07 (curl 200,
 * audio/mpeg, byte size == repo size) — all 41 mp3s under
 * https://jadon.pro/audio/radio/{boss-beats,cruise-mix}/.
 * See NOTES.md for the full inventory + curl evidence. NEVER add a
 * track title/file that was not verified reachable.
 *
 * Node-safe: every browser API is guarded; importing this module in
 * Node (harness) must not throw. init() must NEVER throw.
 *
 * Contract API: init(ctx) registers
 *   ctx.audio = { play(name), music: { toggleMute(), next(), muted } }
 * and registers a per-frame update (footstep timing) via
 * ctx.registerUpdate. All play() calls are safe when audio is locked
 * or muted: they no-op silently, never throw, never spam the console.
 */

var JADON_RADIO = 'https://jadon.pro/audio/radio/';

/* Verified live 2026-12-07 ~14:20 EST — 41/41 returned HTTP 200,
 * audio/mpeg, byte size identical to the repo blob size. Display name
 * is the verified filename with dashes turned into spaces; no titles
 * were invented. */
export var MUSIC_TRACKS = [
  /* boss-beats (25) */
  JADON_RADIO + 'boss-beats/after-hours-heaven.mp3',
  JADON_RADIO + 'boss-beats/always-feel-like.mp3',
  JADON_RADIO + 'boss-beats/black-hole-thumb.mp3',
  JADON_RADIO + 'boss-beats/cruise-voltage.mp3',
  JADON_RADIO + 'boss-beats/dont-tell-me-what-that-is.mp3',
  JADON_RADIO + 'boss-beats/dressed-like-a-rumor.mp3',
  JADON_RADIO + 'boss-beats/electric-skies.mp3',
  JADON_RADIO + 'boss-beats/entertain-us.mp3',
  JADON_RADIO + 'boss-beats/famous-in-this-lighting.mp3',
  JADON_RADIO + 'boss-beats/fresh-prince-of-mars.mp3',
  JADON_RADIO + 'boss-beats/gemini.mp3',
  JADON_RADIO + 'boss-beats/go-get-the-shovel.mp3',
  JADON_RADIO + 'boss-beats/got-a-lot-going-on.mp3',
  JADON_RADIO + 'boss-beats/microwave-cowboy.mp3',
  JADON_RADIO + 'boss-beats/more-mass.mp3',
  JADON_RADIO + 'boss-beats/motel-television.mp3',
  JADON_RADIO + 'boss-beats/not-giving-up-tonight.mp3',
  JADON_RADIO + 'boss-beats/quarter-goblin.mp3',
  JADON_RADIO + 'boss-beats/rising-to-the-potential.mp3',
  JADON_RADIO + 'boss-beats/saxx.mp3',
  JADON_RADIO + 'boss-beats/subwoofer-pressure.mp3',
  JADON_RADIO + 'boss-beats/the-peepers.mp3',
  JADON_RADIO + 'boss-beats/the-ride-does-not-ask.mp3',
  JADON_RADIO + 'boss-beats/watch-me-move.mp3',
  JADON_RADIO + 'boss-beats/whats-up.mp3',
  /* cruise-mix (16) */
  JADON_RADIO + 'cruise-mix/bass-polya.mp3',
  JADON_RADIO + 'cruise-mix/battleship-the-room-gets-cold.mp3',
  JADON_RADIO + 'cruise-mix/boss-room-goes-cold.mp3',
  JADON_RADIO + 'cruise-mix/cloaked.mp3',
  JADON_RADIO + 'cruise-mix/die-in-a-fire.mp3',
  JADON_RADIO + 'cruise-mix/god-in-the-subwoofer.mp3',
  JADON_RADIO + 'cruise-mix/hangar-forge.mp3',
  JADON_RADIO + 'cruise-mix/menu-ambient.mp3',
  JADON_RADIO + 'cruise-mix/midnight-haunt-dnb.mp3',
  JADON_RADIO + 'cruise-mix/podcast-theme.mp3',
  JADON_RADIO + 'cruise-mix/pressure-has-a-name.mp3',
  JADON_RADIO + 'cruise-mix/put-on-feeling-it.mp3',
  JADON_RADIO + 'cruise-mix/sub-bass-heartbeat.mp3',
  JADON_RADIO + 'cruise-mix/taqueesha-cant-never-get.mp3',
  JADON_RADIO + 'cruise-mix/the-room-goes-cold.mp3',
  JADON_RADIO + 'cruise-mix/tropical-bass-land.mp3'
];

export var SFX_NAMES = [
  'footstep', 'jump', 'coin', 'door', 'doorClose', 'ui', 'splat',
  'car', 'jingle', 'dance', 'shoot', 'web', 'bark', 'phone', 'poof', 'checkpoint', 'horn',
  'bird', 'cricket', 'breeze', 'wave', 'splash', 'bounce', 'whoosh', 'thud', 'chime',
  'fanfare', 'sparkle', 'pop' /* V27 perfection: mission reward feedback */
];

/* Per-name minimum gap (ms) so a chatty caller (the puppy) can never
 * stack the same sound on top of itself. */
var THROTTLE_MS = { bark: 300, ui: 60, phone: 150, checkpoint: 200, coin: 80,
  bird: 900, cricket: 900, breeze: 1500, wave: 1600, splash: 260, bounce: 140, whoosh: 200, thud: 160, chime: 1200,
  fanfare: 600, sparkle: 120, pop: 90 };

function trackName(url) {
  var base = String(url).split('/').pop() || url;
  return base.replace(/\.mp3$/i, '').replace(/-/g, ' ');
}

export function init(ctx) {
  var api = null;
  try {
    api = createAudio(ctx || {});
  } catch (err) {
    /* Fail soft: game stays playable with a silent stub. One warn only. */
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[audio] init failed, running silent:', err && err.message);
    }
    api = silentApi();
  }
  try {
    if (ctx && typeof ctx.registerUpdate === 'function') {
      ctx.registerUpdate(function (dt, t) { api._tick(dt, t); });
    }
  } catch (err) { /* update registration is optional */ }
  if (ctx) ctx.audio = api;
  return api;
}

function silentApi() {
  return {
    play: function () {},
    _tick: function () {},
    setSfxMuted: function () { return false; },
    setSfxVolume: function () { return 0; },
    music: {
      toggleMute: function () { return false; },
      next: function () {},
      prev: function () {},
      start: function () {},
      currentTrack: function () { return null; },
      setVolume: function () { return 0; },
      get volume() { return 0; },
      get muted() { return false; }
    }
  };
}

function createAudio(ctx) {
  var hasWindow = typeof window !== 'undefined';
  var hasDocument = typeof document !== 'undefined';
  var AC = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) || null;

  var actx = null;      /* lazy AudioContext (SFX synth) */
  var master = null;    /* SFX master gain */
  var noiseBuf = null;  /* shared 1s white-noise buffer */
  var muted = !!(ctx.save && ctx.save.audioMuted);
  var sfxMuted = !!(ctx.save && ctx.save.sfxMuted); /* phone Settings SFX toggle (music unaffected) */
  var sfxVolume = (ctx.save && typeof ctx.save.sfxVolume === 'number') ? Math.min(1, Math.max(0, ctx.save.sfxVolume)) : 0.9;
  var musicVolume = (ctx.save && typeof ctx.save.musicVolume === 'number') ? Math.min(1, Math.max(0, ctx.save.musicVolume)) : 0.5;
  function persistAudio() {
    try {
      if (ctx.save) { ctx.save.sfxMuted = sfxMuted; ctx.save.sfxVolume = sfxVolume; ctx.save.musicVolume = musicVolume; }
      if (typeof ctx.persist === 'function') ctx.persist();
    } catch (err) { /* non-critical */ }
  }
  var lastPlay = {};    /* name -> last performance.now() */
  var lastPhase = 0;    /* walkPhase at last footstep check */
  var unlocked = false;
  var musicEl = null;
  var deck = [];        /* shuffled indices into MUSIC_TRACKS */
  var deckPos = 0;
  var musicStarted = false;

  function now() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }

  function persistMute() {
    try {
      if (ctx.save) ctx.save.audioMuted = muted;
      if (typeof ctx.persist === 'function') ctx.persist();
    } catch (err) { /* mute state is non-critical */ }
  }

  /* ---- AudioContext (lazy; created on first gesture/play) ---- */
  function ensureCtx() {
    if (!AC) return null;
    try {
      if (!actx) {
        actx = new AC();
        master = actx.createGain();
        master.gain.value = muted ? 0 : sfxVolume;
        master.connect(actx.destination);
      }
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (err) { return null; }
  }

  function getNoise() {
    if (noiseBuf || !actx) return noiseBuf;
    try {
      var len = actx.sampleRate;
      noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (err) { noiseBuf = null; }
    return noiseBuf;
  }

  /* ---- synth primitives ---- */
  function tone(o) {
    /* o: {f0, f1?, dur, type?, vol?, delay?, curve?} — freq in Hz */
    if (!actx || !master) return;
    try {
      var t0 = actx.currentTime + (o.delay || 0);
      var osc = actx.createOscillator();
      var g = actx.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(Math.max(1, o.f0), t0);
      if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + o.dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol || 0.2), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + o.dur + 0.05);
    } catch (err) { /* one bad blip never breaks the game */ }
  }

  function noise(o) {
    /* o: {dur, vol?, f0?, f1?, q?, type?, delay?} — band-passed noise */
    if (!actx || !master || !getNoise()) return;
    try {
      var t0 = actx.currentTime + (o.delay || 0);
      var src = actx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      var flt = actx.createBiquadFilter();
      flt.type = o.type || 'bandpass';
      flt.frequency.setValueAtTime(o.f0 || 800, t0);
      if (o.f1) flt.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t0 + o.dur);
      flt.Q.value = (o.q == null) ? 1 : o.q;
      var g = actx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol || 0.2), t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
      src.connect(flt); flt.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + o.dur + 0.05);
    } catch (err) { /* ignore */ }
  }

  /* ---- SFX synth recipes (all procedural) ---- */
  var SFX = {
    footstep: function (v) {
      noise({ dur: 0.09, vol: 0.10 + 0.12 * v, f0: 300, f1: 140, type: 'lowpass' });
      tone({ f0: 95, f1: 55, dur: 0.08, type: 'sine', vol: 0.10 + 0.10 * v });
    },
    jump: function () {
      noise({ dur: 0.35, vol: 0.22, f0: 400, f1: 2600, q: 1.5 });
    },
    coin: function () {
      tone({ f0: 1318, dur: 0.10, type: 'sine', vol: 0.22 });
      tone({ f0: 1760, dur: 0.28, type: 'sine', vol: 0.22, delay: 0.08 });
      tone({ f0: 2637, dur: 0.18, type: 'triangle', vol: 0.06, delay: 0.08 });
    },
    door: function () {
      /* creak: detuned saws wobbling up, then a thunk */
      tone({ f0: 140, f1: 220, dur: 0.45, type: 'sawtooth', vol: 0.05 });
      tone({ f0: 147, f1: 231, dur: 0.45, type: 'sawtooth', vol: 0.05 });
      tone({ f0: 70, f1: 45, dur: 0.16, type: 'sine', vol: 0.28, delay: 0.45 });
      noise({ dur: 0.08, vol: 0.10, f0: 300, type: 'lowpass', delay: 0.45 });
    },
    doorClose: function () {
      tone({ f0: 220, f1: 130, dur: 0.3, type: 'sawtooth', vol: 0.04 });
      tone({ f0: 65, f1: 40, dur: 0.18, type: 'sine', vol: 0.32, delay: 0.3 });
      noise({ dur: 0.09, vol: 0.12, f0: 260, type: 'lowpass', delay: 0.3 });
    },
    ui: function () {
      tone({ f0: 1250, dur: 0.05, type: 'square', vol: 0.07 });
    },
    splat: function () {
      /* wet paintball splat: low thump + splattery noise burst */
      noise({ dur: 0.22, vol: 0.30, f0: 900, f1: 220, type: 'lowpass' });
      tone({ f0: 320, f1: 70, dur: 0.22, type: 'sine', vol: 0.26 });
      noise({ dur: 0.08, vol: 0.14, f0: 2400, type: 'highpass' });
    },
    car: function () {
      /* engine rumble rising, then drive-off fade (~3.2s) */
      if (!actx || !master) return;
      try {
        var t0 = actx.currentTime;
        var osc = actx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(55, t0);
        osc.frequency.exponentialRampToValueAtTime(95, t0 + 1.6);
        osc.frequency.exponentialRampToValueAtTime(140, t0 + 3.0);
        var flt = actx.createBiquadFilter();
        flt.type = 'lowpass'; flt.frequency.value = 420; flt.Q.value = 2;
        var g = actx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.5);
        g.gain.setValueAtTime(0.22, t0 + 1.8);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.2);
        osc.connect(flt); flt.connect(g); g.connect(master);
        osc.start(t0); osc.stop(t0 + 3.3);
        noise({ dur: 3.0, vol: 0.08, f0: 240, f1: 500, type: 'lowpass' });
      } catch (err) { /* ignore */ }
    },
    jingle: function () {
      /* DAD's dance jingle: short cheerful loop, played twice (~7s).
         C major bounce: C5 E5 G5 C6 | A4 C5 E5 G5 — bright + bouncy. */
      var seq = [523, 659, 784, 1047, 440, 523, 659, 784, 523, 659, 784, 1047, 784, 659, 523, 392];
      for (var pass = 0; pass < 2; pass++) {
        for (var i = 0; i < seq.length; i++) {
          var d = pass * seq.length * 0.21 + i * 0.21;
          tone({ f0: seq[i], dur: 0.20, type: 'triangle', vol: 0.16, delay: d });
          tone({ f0: seq[i] / 2, dur: 0.20, type: 'sine', vol: 0.07, delay: d });
        }
      }
    },
    web: function () {
      /* thwip: fast noise zip up + sticky splat on impact */
      noise({ dur: 0.12, vol: 0.20, f0: 900, f1: 3200, q: 2 });
      tone({ f0: 1800, f1: 500, dur: 0.10, type: 'square', vol: 0.05 });
      tone({ f0: 260, f1: 80, dur: 0.18, type: 'sine', vol: 0.20, delay: 0.12 });
      noise({ dur: 0.14, vol: 0.16, f0: 700, f1: 200, type: 'lowpass', delay: 0.12 });
    },
    bark: function () {
      /* yappy: two quick sharp yips, light gain — called often, kept short */
      tone({ f0: 700, f1: 420, dur: 0.09, type: 'square', vol: 0.10 });
      tone({ f0: 760, f1: 430, dur: 0.09, type: 'square', vol: 0.10, delay: 0.11 });
    },
    phone: function () {
      /* slide open/close blip: quick sine sweep up */
      tone({ f0: 620, f1: 1250, dur: 0.12, type: 'sine', vol: 0.14 });
      tone({ f0: 1250, f1: 1560, dur: 0.06, type: 'triangle', vol: 0.06, delay: 0.10 });
    },
    poof: function () {
      /* cartoon poof: soft airy burst + tiny pop */
      noise({ dur: 0.30, vol: 0.22, f0: 1400, f1: 220, type: 'lowpass' });
      tone({ f0: 300, f1: 90, dur: 0.16, type: 'sine', vol: 0.16 });
    },
    checkpoint: function () {
      /* climb checkpoint ding: bright 3-note rise, distinct from coin */
      tone({ f0: 880, dur: 0.12, type: 'sine', vol: 0.20 });
      tone({ f0: 1318, dur: 0.12, type: 'sine', vol: 0.20, delay: 0.10 });
      tone({ f0: 1760, dur: 0.34, type: 'sine', vol: 0.22, delay: 0.20 });
      tone({ f0: 3520, dur: 0.20, type: 'triangle', vol: 0.05, delay: 0.20 });
    }
  };

  /* JC-P3-06 integration aliases — names the DAD module expects:
     'dance' is DAD's dance jingle (same recipe as 'jingle'), 'shoot' is
     the paintball launch pop. Without these, dad.js play('dance') /
     play('shoot') were silent no-ops. */
  SFX.horn = function () {
    tone({ f0: 370, dur: 0.28, type: 'square', vol: 0.10 });
    tone({ f0: 466, dur: 0.28, type: 'square', vol: 0.10 });
  };
  /* V26 ambient + move SFX — 100% procedural, mutable via sfxMuted. */
  SFX.bird = function () {
    tone({ f0: 2400, f1: 3200, dur: 0.12, type: 'sine', vol: 0.05 });
    tone({ f0: 2900, f1: 2300, dur: 0.10, type: 'sine', vol: 0.045, delay: 0.14 });
    tone({ f0: 2600, f1: 3400, dur: 0.09, type: 'sine', vol: 0.04, delay: 0.28 });
  };
  SFX.cricket = function () {
    for (var i = 0; i < 4; i++) tone({ f0: 4200, dur: 0.05, type: 'sine', vol: 0.025, delay: i * 0.09 });
  };
  SFX.breeze = function () {
    noise({ dur: 1.6, vol: 0.05, f0: 500, f1: 900, q: 0.6, type: 'bandpass' });
  };
  SFX.wave = function () {
    noise({ dur: 1.9, vol: 0.09, f0: 700, f1: 240, q: 0.5, type: 'lowpass' });
    noise({ dur: 1.2, vol: 0.04, f0: 1800, f1: 900, q: 0.7, delay: 0.25 });
  };
  SFX.splash = function () {
    noise({ dur: 0.28, vol: 0.14, f0: 1600, f1: 500, q: 0.8 });
    tone({ f0: 500, f1: 220, dur: 0.16, type: 'sine', vol: 0.06 });
  };
  SFX.bounce = function () {
    tone({ f0: 300, f1: 640, dur: 0.16, type: 'sine', vol: 0.16 });
  };
  SFX.whoosh = function () {
    noise({ dur: 0.32, vol: 0.16, f0: 600, f1: 2400, q: 1.4 });
  };
  SFX.thud = function () {
    tone({ f0: 110, f1: 48, dur: 0.2, type: 'sine', vol: 0.3 });
    noise({ dur: 0.12, vol: 0.12, f0: 320, type: 'lowpass' });
  };
  SFX.chime = function () {
    tone({ f0: 1568, dur: 0.5, type: 'sine', vol: 0.05 });
    tone({ f0: 2093, dur: 0.6, type: 'sine', vol: 0.04, delay: 0.16 });
  };
  /* V27 perfection SFX — short reward cues (the 7 s dance jingle is
     DAD's; mission accept/complete get their own brief sounds). */
  SFX.fanfare = function () {
    /* C-E-G-C rising triad + sparkle top, ~0.9 s, kid-cheerful */
    [523, 659, 784, 1047].forEach(function (f, i) {
      tone({ f0: f, dur: 0.34, type: 'triangle', vol: 0.2, delay: i * 0.11 });
      tone({ f0: f * 2, dur: 0.2, type: 'sine', vol: 0.05, delay: i * 0.11 });
    });
    tone({ f0: 1568, dur: 0.45, type: 'sine', vol: 0.1, delay: 0.44 });
  };
  SFX.sparkle = function () {
    tone({ f0: 2093, dur: 0.14, type: 'sine', vol: 0.1 });
    tone({ f0: 2637, dur: 0.18, type: 'sine', vol: 0.09, delay: 0.07 });
    tone({ f0: 3136, dur: 0.22, type: 'triangle', vol: 0.06, delay: 0.14 });
  };
  SFX.pop = function () {
    tone({ f0: 520, f1: 980, dur: 0.09, type: 'sine', vol: 0.16 });
  };
  SFX.dance = SFX.jingle;
  SFX.shoot = function () {
    noise({ dur: 0.12, vol: 0.20, f0: 500, f1: 1800, q: 1.5 });
    tone({ f0: 300, f1: 120, dur: 0.10, type: 'sine', vol: 0.16 });
  };

  function play(name, arg) {
    try {
      if (!name || !SFX[name]) return; /* unknown name: silent no-op */
      if (muted || sfxMuted) return;
      var gap = THROTTLE_MS[name] || 0;
      var t = now();
      if (gap && lastPlay[name] && t - lastPlay[name] < gap) return;
      lastPlay[name] = t;
      if (!ensureCtx()) return; /* audio locked / unavailable: no-op */
      SFX[name](arg == null ? 0.5 : arg);
    } catch (err) { /* a sound must never break the game */ }
  }

  /* ---- footsteps: one soft tap per half walk-cycle ---- */
  function tick(dt, t) {
    try {
      var G = ctx.G;
      if (!G || !G.player) return;
      var p = G.player;
      var moving = Math.sqrt((p.vx || 0) * (p.vx || 0) + (p.vz || 0) * (p.vz || 0));
      var phase = p.walkPhase || 0;
      if (p.grounded && moving > 0.5) {
        /* steps land each time walkPhase crosses a multiple of PI */
        var prev = Math.floor(lastPhase / Math.PI);
        var cur = Math.floor(phase / Math.PI);
        if (cur > prev) {
          var speedNorm = Math.min(1, moving / 8.6);
          play('footstep', speedNorm);
        }
      }
      lastPhase = phase;
    } catch (err) { /* ignore */ }
  }

  /* ---- music shuffle player (HTMLAudio, keeps playing in background
     wherever the browser allows; survives scene changes) ---- */
  function shuffleDeck() {
    deck = MUSIC_TRACKS.map(function (_, i) { return i; });
    for (var i = deck.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
    }
    deckPos = 0;
  }

  function ensureMusicEl() {
    if (musicEl) return musicEl;
    if (!hasDocument || typeof Audio === 'undefined') return null;
    try {
      musicEl = new Audio();
      musicEl.preload = 'auto';
      musicEl.volume = muted ? 0 : musicVolume;
      musicEl.loop = false;
      musicEl.addEventListener('ended', function () { nextTrack(); });
      musicEl.addEventListener('error', function () {
        /* bad file: skip to the next track, no console spam */
        nextTrack();
      });
      return musicEl;
    } catch (err) { return null; }
  }

  function playDeckPos() {
    var el = ensureMusicEl();
    if (!el || !deck.length) return;
    if (deckPos >= deck.length) shuffleDeck();
    var url = MUSIC_TRACKS[deck[deckPos]];
    try {
      if (el.src !== url) el.src = url;
      var pr = el.play();
      if (pr && pr.catch) pr.catch(function () { /* autoplay blocked: wait for gesture */ });
    } catch (err) { /* ignore */ }
  }

  function nextTrack() {
    if (!deck.length) shuffleDeck();
    deckPos++;
    if (deckPos >= deck.length) shuffleDeck();
    playDeckPos();
  }
  function prevTrack() {
    if (!deck.length) shuffleDeck();
    deckPos = deckPos > 0 ? deckPos - 1 : deck.length - 1;
    playDeckPos();
  }

  function startMusic() {
    if (musicStarted) return;
    musicStarted = true;
    if (!deck.length) shuffleDeck();
    playDeckPos();
  }

  function toggleMute() {
    muted = !muted;
    try {
      if (master) master.gain.value = muted ? 0 : sfxVolume;
      if (musicEl) musicEl.volume = muted ? 0 : musicVolume;
    } catch (err) { /* ignore */ }
    persistMute();
    return muted;
  }

  /* Unlock on first user gesture (autoplay rules): resume the synth
     context and start the music. Listeners are once-only. */
  function unlock() {
    if (unlocked) return;
    unlocked = true;
    ensureCtx();
    startMusic();
  }
  if (hasWindow && hasDocument) {
    try {
      var opts = { once: true, passive: true };
      var h = function () { unlock(); };
      window.addEventListener('pointerdown', h, opts);
      window.addEventListener('keydown', h, opts);
      window.addEventListener('touchstart', h, opts);
    } catch (err) { /* listeners are best-effort */ }
  }

  var api = {
    play: play,
    _tick: tick,
    /* Phone Settings panel: mute sound effects only (music keeps
       playing). Returns the new SFX-mute state. */
    setSfxMuted: function (on) { sfxMuted = !!on; persistAudio(); return sfxMuted; },
    setSfxVolume: function (v) { sfxVolume = Math.min(1, Math.max(0, Number(v) || 0)); try { if (master) master.gain.value = muted ? 0 : sfxVolume; } catch (err) {} persistAudio(); return sfxVolume; },
    get sfxVolume() { return sfxVolume; },
    get sfxMuted() { return sfxMuted; },
    music: {
      toggleMute: toggleMute,
      next: function () { try { nextTrack(); } catch (err) {} },
      prev: function () { try { prevTrack(); } catch (err) {} },
      start: function () { try { unlock(); } catch (err) {} },
      currentTrack: function () {
        if (!deck.length || deckPos >= deck.length) return null;
        return trackName(MUSIC_TRACKS[deck[deckPos]]);
      },
      setVolume: function (v) { musicVolume = Math.min(1, Math.max(0, Number(v) || 0)); try { if (musicEl) musicEl.volume = muted ? 0 : musicVolume; } catch (err) {} persistAudio(); return musicVolume; },
      get volume() { return musicVolume; },
      get muted() { return muted; }
    }
  };
  return api;
}
