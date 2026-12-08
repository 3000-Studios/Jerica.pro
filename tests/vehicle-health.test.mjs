// Headless tests for JC-OVERHAUL T4: vehicle damage math (hosted as
// pure exports in game/jeep.js) + fall damage (game/abilities.js).
// Run: node --test tests/vehicle-health.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  impactDamage, vehicleHealthState, vehicleCapSpeed,
  vehicleRepairStep, applyVehicleDamage
} from '../game/jeep.js';
import { FALL_SAFE, FALL_MAX_DMG, fallDamage } from '../game/abilities.js';

test('vehicle: gentle bumps are free, real wall hits cost', () => {
  assert.equal(impactDamage(5, 4), 0, 'a 1 m/s scrub is free');
  assert.equal(impactDamage(8, 5), 0, 'a 3 m/s drop is the free threshold');
  assert.ok(impactDamage(13, 3.25) > 10, 'a full-speed wall hit hurts');
  assert.ok(impactDamage(30, 0) <= 25, 'one hit is capped at 25');
  assert.equal(impactDamage(0, 0), 0);
  assert.equal(impactDamage(NaN, 0), 0, 'NaN-safe');
  assert.ok(impactDamage(20, 5) > impactDamage(12, 5), 'harder hit = more damage');
});

test('vehicle: health states band correctly', () => {
  assert.equal(vehicleHealthState(100), 'ok');
  assert.equal(vehicleHealthState(61), 'ok');
  assert.equal(vehicleHealthState(60), 'dented');
  assert.equal(vehicleHealthState(31), 'dented');
  assert.equal(vehicleHealthState(30), 'smoking');
  assert.equal(vehicleHealthState(1), 'smoking');
  assert.equal(vehicleHealthState(0), 'wrecked');
  assert.equal(vehicleHealthState(-5), 'wrecked');
});

test('vehicle: wrecked crawls, smoking is slowed, ok is uncapped', () => {
  assert.equal(vehicleCapSpeed(100, 13), 13);
  assert.ok(vehicleCapSpeed(50, 13) < 13 && vehicleCapSpeed(50, 13) > 9);
  assert.ok(vehicleCapSpeed(20, 13) < 8);
  assert.equal(vehicleCapSpeed(0, 13), 2.2, 'a wreck still crawls home');
  assert.equal(vehicleCapSpeed(0, 31), 2.2, 'the crawl is absolute, not a fraction');
});

test('vehicle: damage + repair clamp to 0..100', () => {
  assert.equal(applyVehicleDamage(100, 30), 70);
  assert.equal(applyVehicleDamage(10, 30), 0);
  assert.equal(applyVehicleDamage(50, -5), 50, 'negative damage never heals');
  assert.equal(vehicleRepairStep(90, 1), 96, '6 HP per second at the pit');
  assert.equal(vehicleRepairStep(99, 1), 100, 'repair caps at full');
  assert.equal(vehicleRepairStep(100, 1), 100);
});

test('fall damage: hops are free, big falls cost a little, capped', () => {
  assert.equal(fallDamage(0), 0);
  assert.equal(fallDamage(2), 0, 'a hop never hurts');
  assert.equal(fallDamage(FALL_SAFE), 0, 'the threshold itself is free');
  assert.ok(fallDamage(FALL_SAFE + 0.5) >= 4, 'first step past the threshold costs the minimum');
  assert.ok(fallDamage(9) < fallDamage(12), 'higher fall = more damage');
  assert.equal(fallDamage(30), FALL_MAX_DMG, 'even a huge fall is capped');
  assert.equal(fallDamage(300), FALL_MAX_DMG);
  assert.ok(FALL_MAX_DMG <= 10, "the Boss's rule: only a little health per fall");
  assert.equal(fallDamage(NaN), 0, 'NaN-safe');
});
