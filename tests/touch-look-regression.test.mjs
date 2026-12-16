// Regression: "after using touch for a moment you cannot turn" (Boss
// playtest 2026-12-12) + touch/controller feel. Headless DOM harness.
// Adapted 2026-12-16 from Jadon's City tests/touch-look-regression
// (proven live there) for Jerica's port of the e22051c fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../lib/jadon/jadon-input.js';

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

function harness(pads = []) {
  const byId = new Map();
  const document = {
    body: null, hidden: false, pointerLockElement: null, activeElement: null,
    createElement(tag) { return fakeEl(tag, byId); },
    getElementById(id) { return byId.get(id) || null; },
    addEventListener() {}
  };
  document.body = fakeEl('body', byId);
  const touchRoot = fakeEl('div', byId); touchRoot.id = 'touch'; byId.set('touch', touchRoot);
  const winListeners = {};
  let now = 1000;
  const window = {
    document, innerWidth: 390, innerHeight: 844, ontouchstart: true,
    performance: { now: () => now },
    matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({ getPropertyValue: () => '0px' }),
    addEventListener(t, f) { (winListeners[t] ||= []).push(f); },
    removeEventListener() {}
  };
  const canvas = fakeEl('canvas', byId);
  const input = createInput(canvas, {
    window, document, navigator: { getGamepads: () => pads, vibrate() {} },
    now: () => now, forceTouch: true
  });
  const win = (t, e = {}) => { const ev = { preventDefault() {}, target: canvas, ...e }; (winListeners[t] || []).forEach(f => f(ev)); };
  return { byId, canvas, input, win, tick: ms => { now += ms; } };
}
const T = (id, x, y) => ({ pointerId: id, pointerType: 'touch', clientX: x, clientY: y });

test('look survives pointerup delivered to window only (finger slid over buttons)', () => {
  const { canvas, input, win } = harness();
  canvas.dispatch('pointerdown', T(2, 250, 300));
  canvas.dispatch('pointermove', T(2, 285, 300));
  assert.ok(Math.abs(input.poll(1 / 60).lookX) > 0.05, 'first drag turns');
  win('pointerup', T(2, 285, 300));           // up lands on a button/window, never canvas
  canvas.dispatch('pointerdown', T(5, 250, 300));
  canvas.dispatch('pointermove', T(5, 290, 300));
  assert.ok(Math.abs(input.poll(1 / 60).lookX) > 0.05, 'second drag still turns');
  input.dispose();
});

test('look survives pointercancel on window, then re-drag', () => {
  const { canvas, input, win } = harness();
  canvas.dispatch('pointerdown', T(2, 250, 300));
  canvas.dispatch('pointermove', T(2, 280, 300));
  input.poll(1 / 60);
  win('pointercancel', T(2, 280, 300));       // OS gesture theft
  canvas.dispatch('pointerdown', T(6, 250, 300));
  win('pointermove', T(6, 295, 300));         // move retargeted off-canvas still looks
  assert.ok(Math.abs(input.poll(1 / 60).lookX) > 0.05, 'turns after cancel + off-canvas move');
  input.dispose();
});

test('new look finger takes over if the old pointer vanished without up/cancel', () => {
  const { canvas, input } = harness();
  canvas.dispatch('pointerdown', T(2, 250, 300));
  canvas.dispatch('pointermove', T(2, 270, 300));
  input.poll(1 / 60);
  // pointer 2 never sends up/cancel (lost); a fresh finger must be able to turn
  canvas.dispatch('pointerdown', T(9, 200, 300));
  canvas.dispatch('pointermove', T(9, 245, 300));
  assert.ok(Math.abs(input.poll(1 / 60).lookX) > 0.05, 'fresh finger turns');
  input.dispose();
});

test('compat mouse events after touch do not flip scheme or steal the layer', () => {
  const { byId, canvas, input, win, tick } = harness();
  canvas.dispatch('pointerdown', T(2, 250, 300));
  canvas.dispatch('pointermove', T(2, 285, 300));
  canvas.dispatch('pointerup', T(2, 285, 300));
  tick(50);
  canvas.dispatch('mousedown', { button: 0, clientX: 285, clientY: 300 }); // synthesized compat mouse
  win('mouseup', { button: 0, clientX: 285, clientY: 300 });
  const st = input.poll(1 / 60);
  assert.equal(st.effectiveScheme, 'touch', 'touch layer stays up');
  assert.equal(byId.get('touch').style.display, 'block');
  assert.equal(st.fire, false, 'compat mousedown does not fire');
  input.dispose();
});

test('slow precise drag turns ~1:1 (no EMA/accel dead zone)', () => {
  const { canvas, input } = harness();
  canvas.dispatch('pointerdown', T(2, 100, 300));
  let total = 0;
  for (let i = 1; i <= 100; i++) {
    canvas.dispatch('pointermove', T(2, 100 + i, 300));   // 1px per event, 100px total
    total += input.poll(1 / 120).lookX;
  }
  // touchSensX default 0.0055 rad/px -> 100px ~= 0.55 rad; allow mild gain
  assert.ok(total > 0.44 && total < 0.75, `slow drag total ${total.toFixed(3)} rad for 100px`);
  input.dispose();
});

test('long drag + move/look/fire multi-touch, look after context switch + idle', () => {
  const { byId, canvas, input, tick } = harness();
  const zone = byId.get('touchMoveZone');
  zone.dispatch('pointerdown', T(1, 70, 770));
  zone.dispatch('pointermove', T(1, 70, 700));
  canvas.dispatch('pointerdown', T(2, 200, 300));
  byId.get('tFire').dispatch('pointerdown', T(3, 350, 800));
  let total = 0;
  for (let i = 1; i <= 40; i++) {
    canvas.dispatch('pointermove', T(2, 200 + i * 4, 300));
    total += input.poll(1 / 60).lookX;
  }
  assert.ok(total > 0.7, `long drag turns (${total.toFixed(2)} rad)`);
  input.setTouchContext('FPS');
  canvas.dispatch('pointermove', T(2, 400, 300));
  assert.ok(Math.abs(input.poll(1 / 60).lookX) > 0.05, 'look works after context switch');
  canvas.dispatch('pointerup', T(2, 400, 300));
  zone.dispatch('pointerup', T(1, 70, 700));
  byId.get('tFire').dispatch('pointerup', T(3, 350, 800));
  tick(9000); input.poll(1 / 60);              // idle fade window passes
  canvas.dispatch('pointerdown', T(7, 200, 300));
  canvas.dispatch('pointermove', T(7, 245, 300));
  assert.ok(Math.abs(input.poll(1 / 60).lookX) > 0.05, 'look works after idle fade');
  input.dispose();
});

test('joystick recovers when its pointerup lands on window', () => {
  const { byId, input, win } = harness();
  const zone = byId.get('touchMoveZone');
  zone.dispatch('pointerdown', T(1, 70, 770));
  zone.dispatch('pointermove', T(1, 70, 700));
  assert.ok(input.poll(1 / 60).moveY > 0.5);
  win('pointerup', T(1, 70, 700));
  assert.equal(input.poll(1 / 60).moveY, 0, 'stick releases');
  zone.dispatch('pointerdown', T(4, 70, 770));
  zone.dispatch('pointermove', T(4, 70, 705));
  assert.ok(input.poll(1 / 60).moveY > 0.5, 'stick works again');
  input.dispose();
});

test('controller: street look reaches spec rate, drift does not steal scheme', () => {
  const pad = {
    connected: true, mapping: 'standard',
    axes: [0, 0, 1, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
  };
  const { input } = harness([pad]);
  const st = input.poll(0.1);                  // poll clamps dt to 0.1s
  const rate = st.lookX / 0.1;
  assert.ok(rate > 3.9 && rate < 4.5, `full-stick yaw ${rate.toFixed(2)} rad/s ~= 240deg/s`);
  input.dispose();
  // gentle drift-level deflection must not flip Auto scheme away from touch
  const drift = { connected: true, mapping: 'standard', axes: [0.05, -0.04, 0.22, 0.1],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const h2 = harness([drift]);
  assert.equal(h2.input.poll(1 / 60).effectiveScheme, 'touch', 'drift does not hide touch layer');
  h2.input.dispose();
});
