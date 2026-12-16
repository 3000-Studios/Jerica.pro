/* JERICA'S CITY — RESIDENTS (Shift task 2026-12-10, train 1).
   Pure, Node-safe resident identity + dialogue + reaction math.
   peds.js owns the 3D bodies; this module gives every walker/chatter a
   stable name, a role in the city, situation-aware lines, and the
   proximity reaction rules (greet / pause / step aside). No DOM, no
   THREE, no allocation-heavy work — safe to unit-test headless. */

export var RESIDENT_NAMES = [
  'Maya', 'Leo', 'Priya', 'Sam', 'Nora', 'Eli', 'Zoe', 'Omar',
  'Ivy', 'Ben', 'Lena', 'Kai', 'Ruth', 'Hugo', 'Tara', 'Finn',
  'Ana', 'Jude', 'Mila', 'Cole', 'Sana', 'Reed', 'Opal', 'Nils',
  'Gia', 'Amos', 'Cleo', 'Dario', 'Esme', 'Felix', 'Hana', 'Iris',
  'Jonas', 'Kira', 'Liam', 'Mona', 'Nate', 'Ola', 'Paul', 'Rhea',
  'Silas', 'Tess', 'Umar', 'Vera'
];

export var RESIDENT_ROLES = [
  'baker', 'busker', 'gardener', 'teacher', 'skater', 'librarian',
  'mechanic', 'painter', 'lifeguard', 'florist', 'coach', 'biker'
];

/* Situation lines. {name} and {role} are filled by dialogueFor(). Lines
   point at real city systems (missions, radio, pets, districts) so a
   greeting doubles as a soft tutorial, never a dead toast. */
export var RESIDENT_LINES = {
  greet: [
    "Hi Jerica! {name} here — lovely day in the city.",
    "Hey Jerica! I'm {name}, the {role}. Need anything?",
    "Morning, Jerica! {name} at your service.",
    "Hi hi! {name} here. The plaza looks great today, right?"
  ],
  hint: [
    "Psst — mission givers glow with a name tag. Talk to them for coins!",
    "The radio plays 3000 Studios originals. Best soundtrack in the city!",
    "Lost? Open your phone map — every district is marked.",
    "Paintball splats wash off. Mostly. Aim at targets, not neighbours!",
    "DAD swings by in his truck now and then. A chat with him heals you up."
  ],
  busy: [
    "Can't stop long, Jerica — {role} duties call!",
    "On my way, on my way… catch you at the plaza, Jerica!"
  ],
  startled: [
    "Whoa! Careful there, Jerica!",
    "Eek! Almost bowled me over!"
  ]
};

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Stable identity for a ped seed (1-based, matches peds.js seeding).
   Same seed -> same resident on every visit, so names stick. */
export function residentProfile(seed) {
  var s = Math.max(1, Math.floor(Math.abs(Number(seed) || 1)));
  var rng = mulberry32(s * 2654435761);
  return {
    seed: s,
    name: RESIDENT_NAMES[(s - 1) % RESIDENT_NAMES.length],
    role: RESIDENT_ROLES[Math.floor(rng() * RESIDENT_ROLES.length)],
    friendliness: 0.4 + rng() * 0.6 /* 0.4..1 — greet range scaling */
  };
}

/* Pick a line for a situation. `turn` rotates lines so repeat talks
   don't repeat verbatim. Unknown situations fall back to greet. */
export function dialogueFor(seed, situation, turn) {
  var profile = residentProfile(seed);
  var lines = RESIDENT_LINES[situation] || RESIDENT_LINES.greet;
  var idx = Math.abs(Math.floor(Number(turn) || 0) + profile.seed) % lines.length;
  return lines[idx]
    .replace('{name}', profile.name)
    .replace('{role}', profile.role);
}

/* Proximity reaction rules (pure).
   distance: metres to player. playerSpeed: m/s (0 when unknown).
   Returns { action, greetRange } where action is one of:
     'ignore'  — too far / nothing to do
     'greet'   — in friendly range: pause, face player, say a line
     'step-aside' — player is about to collide: sidestep, startled line
   A fast-approaching player widens the step-aside radius so residents
   dodge a sprinting Jerica instead of being walked through. */
export var GREET_RANGE = 3.2;
export var STEP_ASIDE_RANGE = 1.15;

export function reactionFor(seed, distance, playerSpeed) {
  var d = Number(distance);
  if (!isFinite(d) || d < 0) return { action: 'ignore', greetRange: 0 };
  var speed = Math.max(0, Number(playerSpeed) || 0);
  var profile = residentProfile(seed);
  var greetRange = GREET_RANGE * (0.75 + profile.friendliness * 0.5);
  var dodgeRange = STEP_ASIDE_RANGE + Math.min(1.2, speed * 0.18);
  if (d <= dodgeRange) return { action: 'step-aside', greetRange: greetRange };
  if (d <= greetRange) return { action: 'greet', greetRange: greetRange };
  return { action: 'ignore', greetRange: greetRange };
}

/* Cooldown gate so a crowd never toast-spams: a resident greets at
   most once per perResidentMs, and the whole city at most once per
   globalMs. Pure: caller passes timestamps. */
export var GREET_COOLDOWN_MS = 90000;
export var GLOBAL_GREET_COOLDOWN_MS = 12000;

export function canGreet(nowMs, lastResidentMs, lastGlobalMs) {
  var now = Number(nowMs) || 0;
  if (lastResidentMs && now - lastResidentMs < GREET_COOLDOWN_MS) return false;
  if (lastGlobalMs && now - lastGlobalMs < GLOBAL_GREET_COOLDOWN_MS) return false;
  return true;
}

/* ---------------- appearance (mega 2026-12-16, crew C) ----------------
   Deterministic look per resident seed, so Maya always looks like
   Maya: peds.js feeds this straight into buildPerson (plus quality).
   Pure data — palettes mirror jadon-characters SKIN_TONES /
   HAIR_COLORS / EYE_COLORS / HAIR_STYLES (kept local so this module
   stays THREE-free and Node-testable). Adults realistic variety;
   ~1 in 5 residents is a kid with kid proportions. */
var APP_SKINS = ['#FFDFC4', '#F1C27D', '#E8B08A', '#C68642', '#A0663A', '#8D5524', '#6F4420', '#5C3A1E'];
var APP_HAIR = ['#191008', '#2B1B0E', '#4A2C17', '#6B4423', '#8B5A2B', '#B5522A', '#D9B26F', '#E8E3D8', '#BFBFBF'];
var APP_HAIR_FUN = ['#3D7BFF', '#FF5DA2', '#2EC4B6'];
var APP_EYES = ['#3A2A18', '#5A3A1A', '#2E5A2E', '#2A4A7A', '#6B6B6B'];
var APP_STYLES = ['tousled', 'spiky', 'bun', 'curly', 'flattop', 'ponytail', 'waves', 'balding', 'long', 'bob', 'mohawk', 'buzz', 'braids'];
var APP_TOPS = ['#FF5252', '#FF9F1C', '#FFE14D', '#4CD964', '#2EC4B6', '#3A86FF', '#8338EC', '#FF5DA2', '#00B4D8', '#FFFFFF', '#2456A6', '#B565A7'];
var APP_BOTTOMS = ['#2B4C7E', '#3D3D3D', '#6B4F3A', '#1F7A8C', '#7A7A7A', '#22223B', '#5E548E', '#A26769'];
var APP_SHOES = ['#222222', '#FFFFFF', '#B23A48', '#3A3A3A', '#5A3E2B'];

export function residentAppearance(seed) {
  var s = Math.max(1, Math.floor(Math.abs(Number(seed) || 1)));
  var rng = mulberry32(s * 7919 + 101);
  function pick(a) { return a[(rng() * a.length) | 0]; }
  var adult = rng() > 0.2;
  var funHair = rng() < 0.07;
  return {
    id: 'ped-' + s, seed: s, adult: adult,
    height: adult ? 1.56 + rng() * 0.34 : 1.06 + rng() * 0.28,
    build: adult ? pick(['slim', 'average', 'average', 'stocky', 'athletic']) : 'kid',
    skin: pick(APP_SKINS),
    hairColor: funHair ? pick(APP_HAIR_FUN) : pick(APP_HAIR),
    hairStyle: pick(APP_STYLES),
    eyeColor: pick(APP_EYES),
    glasses: rng() < 0.13 ? 'clear' : undefined,
    hat: rng() < 0.08 ? 'cap' : undefined,
    accent: pick(APP_TOPS),
    top: {
      type: pick(['tee', 'tee', 'hoodie', 'jacket', 'uniform', 'sweater']),
      color: pick(APP_TOPS),
      sleeves: rng() < 0.42 ? 'long' : undefined,
      stripe: rng() < 0.28 ? pick(APP_TOPS) : undefined
    },
    bottom: {
      type: pick(['jeans', 'pants', 'pants', 'shorts', 'leggings', 'skirt']),
      color: pick(APP_BOTTOMS)
    },
    shoes: pick(APP_SHOES)
  };
}
