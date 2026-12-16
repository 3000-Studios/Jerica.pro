// Touch layer: scheme auto-detect/swap, orientation layout, centre-clear
// geometry, context action mapping, floating joystick, idle fade.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeScheme, nextScheme, resolveScheme, orientationFor, touchLayout,
  layoutCenterClear, touchButtonsForContext, joystickVector,
  clampStickOrigin, touchOpacity, rectsOverlap
} from '../lib/jadon/jadon-touch.js';

const VIEWPORTS = [
  [390, 844], [360, 740], [768, 1024],       // portrait phones/tablet
  [844, 390], [740, 360], [1024, 768], [667, 375] // landscape phones/tablet
];

test('scheme: normalize + cycle Auto/Touch/Gamepad/Keyboard', () => {
  assert.equal(normalizeScheme('touch'), 'touch');
  assert.equal(normalizeScheme('bogus'), 'auto');
  assert.equal(nextScheme('auto'), 'touch');
  assert.equal(nextScheme('touch'), 'gamepad');
  assert.equal(nextScheme('gamepad'), 'keyboard');
  assert.equal(nextScheme('keyboard'), 'auto');
});

test('scheme auto-detect swaps live with the last real device', () => {
  assert.equal(resolveScheme('auto', 'touch', true), 'touch');
  assert.equal(resolveScheme('auto', 'pad', true), 'gamepad');
  assert.equal(resolveScheme('auto', 'kbm', true), 'keyboard');
  assert.equal(resolveScheme('auto', null, true), 'touch');
  assert.equal(resolveScheme('auto', null, false), 'keyboard');
  // Manual schemes win over detection.
  assert.equal(resolveScheme('touch', 'pad', false), 'touch');
  assert.equal(resolveScheme('gamepad', 'touch', true), 'gamepad');
  assert.equal(resolveScheme('keyboard', 'touch', true), 'keyboard');
});

test('orientation derives from viewport shape', () => {
  assert.equal(orientationFor(390, 844), 'portrait');
  assert.equal(orientationFor(844, 390), 'landscape');
});

test('layout: no visible cluster covers the centre in either orientation', () => {
  for (const [w, h] of VIEWPORTS) {
    for (const context of ['Street', 'Room', 'FPS', 'Drive']) {
      const layout = touchLayout({ width: w, height: h });
      assert.equal(layoutCenterClear(layout, context), true, `${w}x${h} ${context}`);
    }
  }
});

test('layout: portrait is a tiny bottom strip, landscape uses corners', () => {
  const p = touchLayout({ width: 390, height: 844 });
  assert.equal(p.orientation, 'portrait');
  for (const b of touchButtonsForContext('Street')) {
    const r = p.buttons[b.id];
    assert.ok(r.y > 844 * 0.72, `${b.id} should stay in the bottom strip`);
    assert.ok(r.width <= 58, `${b.id} should stay tiny`);
  }
  assert.ok(p.stick.bottom > 844 * 0.9);
  const l = touchLayout({ width: 844, height: 390 });
  assert.equal(l.orientation, 'landscape');
  assert.ok(l.stick.cx < 844 * 0.2);
  assert.ok(l.buttons.tFire.cx > 844 * 0.85);
  assert.ok(l.buttons.tFire.cy > 390 * 0.75);
});

test('layout: rotation relayouts and safe-area insets pull controls inward', () => {
  const p = touchLayout({ width: 390, height: 844 });
  const l = touchLayout({ width: 844, height: 390 });
  assert.notDeepEqual(p.buttons.tFire, l.buttons.tFire);
  const inset = touchLayout({ width: 844, height: 390, insets: { left: 47, right: 47, bottom: 21 } });
  assert.ok(inset.stick.x >= 47);
  assert.ok(inset.buttons.tFire.right <= 844 - 47 + 1);
  assert.ok(inset.buttons.tFire.bottom <= 390 - 21 + 1);
  assert.equal(layoutCenterClear(inset, 'FPS'), true);
});

test('layout: visible buttons do not overlap each other', () => {
  for (const [w, h] of VIEWPORTS) {
    for (const context of ['Street', 'Room', 'FPS', 'Drive']) {
      const layout = touchLayout({ width: w, height: h });
      const rects = touchButtonsForContext(context).map(b => [b.id, layout.buttons[b.id]]);
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          assert.equal(rectsOverlap(rects[i][1], rects[j][1]), false,
            `${w}x${h} ${context}: ${rects[i][0]} overlaps ${rects[j][0]}`);
        }
      }
    }
  }
});

test('touch actions map to the same actions as the pad in every mode', () => {
  const byId = ctx => Object.fromEntries(touchButtonsForContext(ctx).map(b => [b.id, b]));
  assert.equal(byId('Street').tPunch.action, 'punch');
  assert.equal(byId('Street').tKick.action, 'kick');
  assert.equal(byId('Street').tCrouch.label, 'CROUCH' /* GTA label (MEGA) */);
  assert.equal(byId('Room').tUse.label, 'GRAB');
  assert.equal(byId('Room').tPunch.label, 'STRIKE');
  assert.equal(byId('Room').tCrouch.label, 'SLAM');
  assert.equal(byId('Room').tKick.label, 'THROW');
  assert.equal(byId('FPS').tFire.action, 'fire');
  assert.equal(byId('FPS').tAim.action, 'aim');
  assert.equal(byId('FPS').tSlot.action, 'slotNext');
  assert.equal(byId('FPS').tReload.action, 'reload');
  assert.equal(byId('FPS').tPunch.label, 'HOLSTER');
  assert.equal(byId('Drive').tGas.action, 'gas');
});

test('joystick: deadzone, direction, knob clamp, sprint push', () => {
  assert.equal(joystickVector(2, -2, 34, 0.12).mag, 0);
  const fwd = joystickVector(0, -20, 34, 0.12);
  assert.ok(fwd.y > 0.4 && Math.abs(fwd.x) < 0.001 && !fwd.sprint);
  const full = joystickVector(60, -60, 34, 0.12);
  assert.equal(full.sprint, true);
  assert.ok(Math.hypot(full.knobX, full.knobY) <= 34.001);
  assert.ok(full.x > 0 && full.y > 0);
});

test('floating stick origin clamps inside the movement zone', () => {
  const layout = touchLayout({ width: 390, height: 844 });
  const o = clampStickOrigin(999, 10, layout);
  assert.ok(o.x <= layout.moveZone.x + layout.moveZone.width);
  assert.ok(o.y >= layout.moveZone.y);
});

test('idle fade keeps active controls readable, then gets out of the way', () => {
  assert.equal(touchOpacity(1000, 900, false, 0.9), 0.9);
  assert.equal(touchOpacity(9000, 900, true, 0.9), 0.9);
  assert.ok(touchOpacity(9000, 900, false, 0.9) < 0.6);
});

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
    dispatch(t, e = {}) { (this._listeners[t] || []).forEach(f => f({ preventDefault() {}, target: this, ...e })); }
  };
  return el;
}

test('DOM integration: auto swap, rotation, context labels, multi-touch', () => {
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
    window, document, navigator: { getGamepads: () => [], vibrate() {} },
    now: () => now, forceTouch: true
  });
  let st = input.poll(1 / 60);
  assert.equal(st.effectiveScheme, 'touch');
  assert.equal(touchRoot.style.display, 'block');
  assert.equal(byId.get('tPunch').textContent, 'PUNCH');
  assert.ok(parseFloat(byId.get('tFire').style.top) > 700);

  // Multi-touch: joystick held + look drag + FIRE at the same time.
  const zone = byId.get('touchMoveZone');
  zone.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 70, clientY: 770 });
  zone.dispatch('pointermove', { pointerId: 1, pointerType: 'touch', clientX: 70, clientY: 705 });
  canvas.dispatch('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 250, clientY: 300 });
  canvas.dispatch('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 285, clientY: 300 });
  byId.get('tFire').dispatch('pointerdown', { pointerId: 3, pointerType: 'touch', clientX: 350, clientY: 800 });
  now += 16;
  st = input.poll(1 / 60);
  assert.ok(st.moveY > 0.5 && st.sprint, 'full joystick push moves + sprints');
  assert.ok(st.lookX !== 0, 'look drag works while moving');
  assert.equal(st.fire, true, 'FIRE works while moving + looking');
  zone.dispatch('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 70, clientY: 705 });
  canvas.dispatch('pointerup', { pointerId: 2, pointerType: 'touch', clientX: 285, clientY: 300 });
  byId.get('tFire').dispatch('pointerup', { pointerId: 3, pointerType: 'touch', clientX: 350, clientY: 800 });

  // Auto swaps away on keyboard, back on touch — no reload.
  (winListeners.keydown || []).forEach(f => f({ key: 'w', code: 'KeyW', target: canvas, preventDefault() {} }));
  st = input.poll(1 / 60);
  assert.equal(st.effectiveScheme, 'keyboard');
  assert.equal(touchRoot.style.display, 'none');
  (winListeners.keyup || []).forEach(f => f({ key: 'w', code: 'KeyW', target: canvas }));
  canvas.dispatch('pointerdown', { pointerId: 4, pointerType: 'touch', clientX: 250, clientY: 300 });
  st = input.poll(1 / 60);
  assert.equal(st.effectiveScheme, 'touch');
  assert.equal(touchRoot.style.display, 'block');
  canvas.dispatch('pointerup', { pointerId: 4, pointerType: 'touch', clientX: 250, clientY: 300 });

  // Rotation relayouts live; Room relabels the same cluster.
  window.innerWidth = 844; window.innerHeight = 390;
  (winListeners.resize || []).forEach(f => f({}));
  assert.equal(touchRoot.dataset.orientation, 'landscape');
  assert.ok(parseFloat(byId.get('tFire').style.left) > 700);
  input.setTouchContext('Room');
  assert.equal(byId.get('tUse').textContent, 'GRAB');
  assert.equal(byId.get('tCrouch').textContent, 'SLAM');
  assert.equal(byId.get('tFire').style.display, 'none');

  // Manual scheme wins over auto detection.
  input.setControlScheme('gamepad');
  assert.equal(touchRoot.style.display, 'none');
  input.setControlScheme('touch');
  assert.equal(touchRoot.style.display, 'block');
  input.dispose();
});
