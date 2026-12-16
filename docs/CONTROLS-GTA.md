# Jerica's City — GTA V button configuration (2026-12-16)

Boss order (2026-12-13): button configurations exactly like Grand
Theft Auto in all three cities. Ported to Jerica 2026-12-16 from
Jadon's City's proven-live mapping, together with the e22051c
touch/controller fix ("after using touch for a moment you cannot
turn"). Pad = Xbox standard mapping; touch mirrors the same
actions/labels; keyboard follows GTA PC conventions.

Source of truth in code:

- `lib/jadon/jadon-input.js` — live device wiring (pad/keyboard/
  mouse/touch), `KEYMAP`, `PAD`, `GTA_TOUCH_LABELS`,
  `state.lookBehindHeld` / `state.cinematicHeld`.
- `game/input-layer.js` — `CONTEXTS` (Street/Drive/Room/FPS/Menu),
  `GTA_MAP`, `gtaPadActions()` spec mirror, `frameFromState()`
  (`held.lookBehind`, `held.cinematic`, top-level
  `lookBehindHeld`/`cinematicHeld`).
- `game/controls.js` — `GTA_HELP_LINES` for Phone → Settings →
  Controls / help panel (`ctx.controls.help`).
- Tests: `tests/gta-controls.test.mjs`,
  `tests/touch-look-regression.test.mjs`.

## On foot (pad)

| Button | Action |
|---|---|
| LS | Move |
| RS | Camera / look (240°/s yaw, 180°/s pitch at full stick, curve 1.35) |
| A | Sprint (hold) |
| X | Jump / climb |
| Y | Enter / exit vehicle (use) |
| B | Melee (slap); hold while aiming (LT) = reload |
| LT | Aim / ADS |
| RT | Fire |
| LB | Weapon wheel (tap = next item, hold ≥0.35 s = paint grenade) |
| RB | Context / gadget (web swing) |
| L3 | Crouch / slide |
| R3 | Look behind (held flag — see Parent wiring) |
| D-pad Up | Dance / emote (hold = wheel) |
| D-pad Down | Call dog |
| D-pad Left | Weather |
| D-pad Right | Time of day |
| View | Map |
| Menu | Pause / help |

## Driving (pad)

| Button | Action |
|---|---|
| LS | Steer |
| RS | Camera |
| RT | Accelerate (gas) |
| LT | Brake / reverse |
| A | Handbrake (LB = alt) |
| Y | Exit vehicle |
| B | Cinematic camera (held flag — see Parent wiring) |
| RB | Turbo |
| L3 | Horn |
| R3 | Look behind |
| D-pad Left/Right | Radio station prev/next (tap); hold = prev/next track |
| D-pad Up | Weather |
| D-pad Down | Headlights |

## Keyboard + mouse (GTA PC style)

WASD move/drive · Mouse camera · Shift sprint/turbo · Space
jump/handbrake · F enter/exit vehicle · E use (alt) · V melee ·
J punch · K kick · Right click aim/ADS · Left click fire · Tab
weapon wheel · 1/2/3 items · C crouch/slide · R reload · Q call
dog · B dance · M map · H horn · L lights · N radio next.

Changed from the old layout: F was "hands" (slot0 — now enter/exit,
use `1` for hands), V was radio-previous (now melee; `,`/`.` still
change track), Tab is new (weapon wheel, browser focus prevented).

## Touch (mirrors GTA positions/labels)

Left stick move (push far = sprint) · drag open screen = camera
(1:1, 0.0055 yaw / 0.004 pitch rad/px, mild speed gain ≤ +50%) ·
SPRINT (GTA A) · JUMP (GTA X) · ENTER (GTA Y) · PUNCH/KICK melee
(GTA B) · AIM (GTA LT) · FIRE (GTA RT) · ITEMS weapon wheel
(GTA LB) · ZIP! context/gadget (GTA RB) · CROUCH (GTA L3) ·
GAS (GTA RT) · BRAKE (GTA LT) · HANDBRAKE (GTA A) · HORN (GTA L3) ·
EXIT (GTA Y, Drive context only — ENTER on foot).

Room (wrestling) context keeps its labels: GRAB / STRIKE / SLAM /
THROW / JUMP / SPRINT, on the same GTA buttons (Y/B/L3/K/X/A).

Note: `lib/jadon/jadon-touch.js` context tables still carry the old
labels (RUN/USE/SWAP/DOWN/DRIFT/DODGE); `jadon-input.js`
`applyTouchLayout` relabels at paint time via `GTA_TOUCH_LABELS`,
so what the player sees is GTA. Updating jadon-touch.js itself (and
the `DODGE` assertion in `tests/touch-layer.test.mjs`) is a
follow-up for whoever owns that file.

## Touch/controller fix (e22051c port)

- Window-level `pointermove`/`pointerup`/`pointercancel` for look,
  joystick and buttons (WeakSet dedupe so canvas+window delivery
  never double-feeds), plus `lostpointercapture` release.
- Newest look/joystick finger takes over if the old pointer's
  up/cancel was lost — turning can no longer die until reload.
- `clearHeld` (blur/hidden/dispose) resets touch pointer IDs.
- Canvas `touch-action: none` set in JS; touch look
  `preventDefault`; 700 ms compat-mouse guard so synthesized mouse
  events after a touch don't flip the Auto scheme or fire.
- `feedLook` is direct 1:1 (no EMA/centre-accel eating slow drags).
- Pad look 240/180°/s, curve 1.35; Auto scheme claims gamepad only
  on a button press or stick magnitude > 0.45 (drift can't hide the
  touch layer).

## Sister-city highways — canonical handoff

**Canonical handoff format (all three cities, 2026-12-13):**
`?from=<jadon|jerica|dad-town>[&vehicle=truck][&speed=N][&skin=…]`
— `vehicle=truck` present only when driving, omitted on foot.
Jerica sends `?from=jerica[&vehicle=truck][&speed=N]` when leaving
for Jadon's City or Dad Town, and accepts BOTH canonical and the
legacy Jadon style (`?arrive=<city>&veh=1&speed=N&skin=…`, incl.
the `dadtown` spelling) on receive, arriving still driving with
speed carried. (Bridge/handoff implementation lives outside the
input lane; this note is the format contract.)

## Consumers (verified V25, 2026-12-16 GTA-driving audit)

- Look-behind / cinematic ARE consumed: `jerica-game.js` `step()`
  computes `_camYaw = G.cam.yaw + (st.lookBehindHeld ? Math.PI : 0)
  + (st.cinematicHeld ? Math.sin(t * 0.35) * 0.9 : 0)` without
  mutating `G.cam.yaw` (release snaps back).
- Radio (D-pad L/R tap station, hold track; N next): consumed in
  `step()` against `ctx.audio.music.next()/prev()`.
- Horn (L3/H/touch HORN): `ctx.audio.play('horn')` in `step()`.
- Weather (D-pad Up driving): toggles rain via
  `ctx.graphics.setRain()` in `step()`.
- Headlights (D-pad Down/L): consumed by the driven vehicle module
  (`game/jeep.js`, `game/cars.js`) toggling its headlamp emissive.
- RB is Turbo (game-specific; GTA V RB drive-by/context is not
  implemented — on foot RB is the ZIP! gadget). LB is an extra
  handbrake alt. D-pad Up weather / Down headlights are
  game-specific assignments on GTA-shaped buttons.
