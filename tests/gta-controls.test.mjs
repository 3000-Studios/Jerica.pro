// GTA V button layout (Boss order 2026-12-13, Jerica port 2026-12-16).
// Pins: live pad wiring in lib/jadon/jadon-input.js, KEYMAP (GTA PC),
// touch labels, and the spec tables in game/input-layer.js.
// Run: node --test tests/gta-controls.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput, KEYMAP, PAD, GTA_TOUCH_LABELS } from '../lib/jadon/jadon-input.js';
import { CONTEXTS, GTA_MAP, gtaPadActions, frameFromState, DEFAULT_SETTINGS } from '../game/input-layer.js';
import { GTA_HELP_LINES } from '../game/controls.js';

function fakeEl(tag, byId) {
  const el = {
    tagName: String(tag || 'div').toUpperCase(), children: [], style: {}, dataset: {},
    textContent: '', parentNode: null, _listeners: {},
    classList: {
      _s: new Set(),
      add(...cs) { cs.forEach(c => this._s.add(c)); },
      remove(...cs) { cs.forEach(c => this._s.delete(c)); },
      toggle(c, f) { if (f === undefined) f = !this._s.has(c); f ? this._s.add(c) : this._s.delete(c); return f; },
      contains(c) { return this._s.has(c); }
    },
    appendChild(c) { c.parentNode = this; this.children.push(c); if (c.id) byId.set(c.id, c); return c; },
    setAttribute(n, v) { if (n === 'id') { this.id = v; byId.set(v, this); } this[n] = v; },
    getAttribute(n) { return this[n] ?? null; },
    addEventListener(t, f) { (this._listeners[t] ||= []).push(f); },
    removeEventListener() {},
    setPointerCapture() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 844 }; },
    dispatch(t, e = {}) { const ev = { preventDefault() {}, target: this, ...e }; (this._listeners[t] || []).forEach(f => f(ev)); return ev; }
  };
  return el;
}

function harness() {
  const byId = new Map();
  const document = {
    body: null, hidden: false, pointerLockElement: null, activeElement: null,
    createElement(tag) { return fakeEl(tag, byId); },
    getElementById(id) { return byId.get(id) || null; },
    addEventListener() {}
  };
  document.body = fakeEl('body', byId);
  const touchRoot = fakeEl('div', byId); touchRoot.id = 'touch'; byId.set('touch', touchRoot);
  let now = 1000;
  const pad = {
    connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
  };
  const window = {
    document, innerWidth: 390, innerHeight: 844, ontouchstart: true,
    performance: { now: () => now },
    matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({ getPropertyValue: () => '0px' }),
    addEventListener() {}, removeEventListener() {}
  };
  const canvas = fakeEl('canvas', byId);
  const input = createInput(canvas, {
    window, document, navigator: { getGamepads: () => [pad], vibrate() {} },
    now: () => now, forceTouch: true
  });
  const press = i => { pad.buttons[i].pressed = true; pad.buttons[i].value = 1; };
  const release = i => { pad.buttons[i].pressed = false; pad.buttons[i].value = 0; };
  const tap = i => { press(i); const st = { ...input.poll(1 / 60) }; release(i); input.poll(1 / 60); return st; };
  return { byId, canvas, input, pad, press, release, tap, tick: ms => { now += ms; } };
}

test('GTA pad on foot: A sprint, X jump, Y interact, B melee, L3 crouch, RB gadget', () => {
  const h = harness();
  h.press(PAD.A);
  assert.equal(h.input.poll(1 / 60).sprint, true, 'A held = sprint');
  h.release(PAD.A); h.input.poll(1 / 60);
  assert.equal(h.tap(PAD.X).jump, true, 'X = jump');
  assert.equal(h.tap(PAD.Y).interact, true, 'Y = enter/exit');
  assert.equal(h.tap(PAD.B).slap, true, 'B = melee');
  assert.equal(h.tap(PAD.L3).crouch, true, 'L3 = crouch');
  assert.equal(h.tap(PAD.RB).gadget, true, 'RB = context/gadget');
  // old CoD bindings are gone
  assert.notEqual(h.tap(PAD.A).jump, true, 'A no longer jumps');
  h.input.dispose();
});

test('GTA pad: R3 look-behind held flag, LT aim / RT fire held', () => {
  const h = harness();
  h.press(PAD.R3);
  assert.equal(h.input.poll(1 / 60).lookBehindHeld, true);
  h.release(PAD.R3);
  assert.equal(h.input.poll(1 / 60).lookBehindHeld, false);
  h.press(PAD.LT); h.press(PAD.RT);
  const st = h.input.poll(1 / 60);
  assert.equal(st.aimHeld, true); assert.equal(st.fireHeld, true);
  h.input.dispose();
});

test('GTA pad: LB tap = weapon wheel, LB hold = paint grenade, B hold aiming = reload', () => {
  const h = harness();
  // tap: press, release quickly -> slotNext on release
  h.press(PAD.LB); h.input.poll(1 / 60); h.tick(80); h.release(PAD.LB);
  assert.equal(h.input.poll(1 / 60).slotNext, true, 'LB tap = next item');
  // hold >= 0.35s -> grenade, no slotNext after
  h.press(PAD.LB); h.input.poll(1 / 60); h.tick(400);
  assert.equal(h.input.poll(1 / 60).grenade, true, 'LB hold = grenade');
  h.release(PAD.LB);
  assert.notEqual(h.input.poll(1 / 60).slotNext, true);
  // B hold while aiming >= 0.4s -> reload
  h.press(PAD.LT); h.press(PAD.B); h.input.poll(1 / 60); h.tick(450);
  assert.equal(h.input.poll(1 / 60).reload, true, 'B hold + LT = reload');
  h.input.dispose();
});

test('GTA pad driving: RT gas, LT brake, A handbrake, Y exit, L3 horn, R3 look-behind, B cinematic', () => {
  const h = harness();
  h.input.setMode('drive');
  h.press(PAD.RT);
  assert.ok(h.input.poll(1 / 60).moveY > 0.9, 'RT = gas');
  h.release(PAD.RT); h.press(PAD.LT);
  assert.ok(h.input.poll(1 / 60).moveY < -0.9, 'LT = brake/reverse');
  h.release(PAD.LT); h.input.poll(1 / 60);
  h.press(PAD.A);
  const st = h.input.poll(1 / 60);
  assert.equal(st.handbrakeHeld, true, 'A = handbrake');
  h.release(PAD.A); h.input.poll(1 / 60);
  assert.equal(h.tap(PAD.Y).interact, true, 'Y = exit vehicle');
  assert.equal(h.tap(PAD.L3).horn, true, 'L3 = horn');
  h.press(PAD.R3); h.press(PAD.B);
  const st2 = h.input.poll(1 / 60);
  assert.equal(st2.lookBehindHeld, true);
  assert.equal(st2.cinematicHeld, true, 'B held driving = cinematic');
  h.input.dispose();
});

test('GTA keyboard (PC): F enter/exit, V melee, Tab wheel, Shift sprint, Space jump, C crouch, R reload', () => {
  assert.equal(KEYMAP.f, 'interact');
  assert.equal(KEYMAP.v, 'slap');
  assert.equal(KEYMAP.tab, 'slotNext');
  assert.equal(KEYMAP.shift, 'sprint');
  assert.equal(KEYMAP[' '], 'jump');
  assert.equal(KEYMAP.c, 'crouch');
  assert.equal(KEYMAP.r, 'reload');
  assert.equal(KEYMAP.e, 'interact', 'E stays as alt use');
  assert.equal(KEYMAP['1'], 'slot0', 'number keys still pick items (F no longer slot0)');
  assert.equal(KEYMAP.h, 'horn'); assert.equal(KEYMAP.l, 'lights'); assert.equal(KEYMAP.n, 'radioNext');
});

test('GTA touch labels paint on the cluster; Room keeps wrestling labels', () => {
  const h = harness();
  const label = id => h.byId.get(id).textContent;
  assert.equal(label('tSprint'), 'SPRINT');
  assert.equal(label('tJump'), 'JUMP');
  assert.equal(label('tUse'), 'ENTER');
  assert.equal(label('tSlot'), 'ITEMS');
  assert.equal(label('tCrouch'), 'CROUCH');
  assert.equal(label('tAim'), 'AIM');
  assert.equal(label('tFire'), 'FIRE');
  h.input.setTouchContext('Drive');
  assert.equal(label('tHand'), 'HANDBRAKE');
  assert.equal(label('tGas'), 'GAS');
  assert.equal(label('tBrake'), 'BRAKE');
  assert.equal(label('tHorn'), 'HORN');
  assert.equal(label('tUse'), 'EXIT', 'Drive touch cluster has GTA Y EXIT');
  assert.equal(h.byId.get('tUse').style.display, 'block', 'EXIT visible while driving');
  assert.equal(h.byId.get('tUse').getAttribute('data-act'), 'interact');
  h.input.setTouchContext('Room');
  assert.equal(label('tUse'), 'GRAB', 'wrestling labels preserved');
  assert.equal(label('tCrouch'), 'SLAM');
  assert.equal(label('tSprint'), 'SPRINT');
  assert.equal(GTA_TOUCH_LABELS.tHand, 'HANDBRAKE');
  h.input.dispose();
});

test('input-layer GTA tables + gtaPadActions spec mirror', () => {
  assert.deepEqual(CONTEXTS.Street.sprint, ['A', 'Shift', 'SPRINT']);
  assert.deepEqual(CONTEXTS.Street.jump, ['X', 'Space', 'JUMP']);
  assert.deepEqual(CONTEXTS.Street.interact, ['Y', 'F', 'ENTER']);
  assert.deepEqual(CONTEXTS.Street.crouch, ['L3', 'C', 'CROUCH']);
  assert.deepEqual(CONTEXTS.Drive.handbrake, ['A', 'Space', 'HANDBRAKE']);
  assert.deepEqual(CONTEXTS.Drive.horn, ['L3', 'H', 'HORN']);
  assert.equal(GTA_MAP.foot.R3, 'Look behind');
  assert.equal(GTA_MAP.drive.R3, 'Look behind');
  assert.equal(DEFAULT_SETTINGS.curve, 1.35);
  const down = Array(17).fill(false), prev = Array(17).fill(false);
  down[PAD.X] = true; down[PAD.R3] = true; down[PAD.A] = true;
  const foot = gtaPadActions(down, prev, 'foot');
  assert.equal(foot.jump, true); assert.equal(foot.lookBehindHeld, true);
  assert.equal(foot.sprintHeld, true);
  const drive = gtaPadActions(down, prev, 'drive');
  assert.equal(drive.handbrake, true); assert.equal(drive.lookBehindHeld, true);
});

test('frameFromState exposes look-behind/cinematic for the core camera', () => {
  const f = frameFromState({ lookBehindHeld: true, cinematicHeld: true, slap: true }, { context: 'Drive' });
  assert.equal(f.context, 'Drive');
  assert.equal(f.lookBehindHeld, true);
  assert.equal(f.held.lookBehind, true);
  assert.equal(f.cinematicHeld, true);
  assert.equal(f.pressed.melee, true);
  assert.ok(GTA_HELP_LINES.length >= 5);
  assert.ok(GTA_HELP_LINES.join(' ').includes('R3 look behind'));
});

test('GTA pad driving D-pad: L/R tap = radio station, hold = track, Up weather, Down headlights', () => {
  const h = harness();
  h.input.setMode('drive');
  // Left tap -> radioPrev (not trackPrev)
  h.press(PAD.LEFT); h.input.poll(1 / 60); h.tick(80); h.release(PAD.LEFT);
  const lt = h.input.poll(1 / 60);
  assert.equal(lt.radioPrev, true, 'D-pad Left tap = previous station');
  assert.notEqual(lt.trackPrev, true);
  // Left hold >=0.45s -> trackPrev, no radioPrev on release
  h.press(PAD.LEFT); h.input.poll(1 / 60); h.tick(500);
  assert.equal(h.input.poll(1 / 60).trackPrev, true, 'D-pad Left hold = previous track');
  h.release(PAD.LEFT);
  assert.notEqual(h.input.poll(1 / 60).radioPrev, true);
  // Right tap -> radioNext; Up -> weather; Down -> lights
  h.press(PAD.RIGHT); h.input.poll(1 / 60); h.tick(80); h.release(PAD.RIGHT);
  assert.equal(h.input.poll(1 / 60).radioNext, true);
  assert.equal(h.tap(PAD.UP).weather, true);
  assert.equal(h.tap(PAD.DOWN).lights, true);
  assert.deepEqual(CONTEXTS.Drive.interact, ['Y', 'F', 'EXIT']);
  assert.equal(GTA_MAP.keyboard.L, 'Headlights');
  assert.equal(GTA_MAP.keyboard.N, 'Radio next');
  assert.equal(GTA_MAP.touch.EXIT, 'Exit vehicle (GTA Y)');
  h.input.dispose();
});
