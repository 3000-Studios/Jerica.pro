// Headless tests for JC-BUILD T3 — Districts 2–3 + customization
// completion. Pure logic only (layout data, collider sets, save
// validation, catalog resolution). Run: node --test tests/expansion.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DISTRICT2, BOUTIQUE, TOYSHOP, STOREFRONTS, MARKET_STALLS,
  buildDistrict2Colliders, insideBoutique, insideToyShop, labelAt as labelAt2
} from '../game/district2.js';
import {
  SHACK, PIER, buildDistrict3Colliders, insideShack, labelAt as labelAt3
} from '../game/district3.js';
import { MISSION_DEFS, GIVERS, missionById } from '../game/missions.js';
import {
  JEEP_PAINTS, JEEP_RIMS, JEEP_SPEAKERS, jeepCustomColors, ensureJeepSave
} from '../game/jeep.js';
import { DECKS, deckById, ownsDeck, effectiveDeck, ensureBoardSave } from '../game/skateboard.js';
import { effectiveColor, isTint, TINT_SWATCHES } from '../game/customize.js';
/* apartment.js imports three by absolute site path (like the served
   page); resolve it through the boot-smoke hooks, then dynamic-import. */
import { register } from 'node:module';
register('../tools/boot-smoke-hooks.mjs', import.meta.url);
const { ROOM_THEMES, themeById, applyThemeToSave } = await import('../game/apartment.js');

function hits(colliders, x, z) {
  return colliders.some((c) => x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ);
}

/* ---------------- District 2 ---------------- */
test('district2: layout adjoins District 1 and the lane crosses the z=0 street', () => {
  assert.equal(DISTRICT2.minX, 52); /* District 1 plaza ends at 48 */
  assert.ok(STOREFRONTS.length >= 8);
  for (const b of STOREFRONTS) {
    assert.ok(b.x - b.w / 2 >= DISTRICT2.minX && b.x + b.w / 2 <= DISTRICT2.maxX, b.sign + ' inside district');
  }
  for (const s of MARKET_STALLS) assert.ok(s.z > 38 && s.z < 48);
});

test('district2: boutique + toy shop door gaps are genuinely open', () => {
  const cols = buildDistrict2Colliders();
  /* door centres: boutique west wall x=82 z=-10; toy shop east wall x=69 z=-10 */
  assert.equal(hits(cols, BOUTIQUE.minX, BOUTIQUE.doorZ), false, 'boutique doorway is walkable');
  assert.equal(hits(cols, TOYSHOP.maxX, TOYSHOP.doorZ), false, 'toy shop doorway is walkable');
  /* but the walls either side of each gap are solid */
  assert.equal(hits(cols, BOUTIQUE.minX, BOUTIQUE.doorZ - 3), true);
  assert.equal(hits(cols, TOYSHOP.maxX, TOYSHOP.doorZ + 3), true);
  /* interiors are enclosed on the non-door faces */
  assert.equal(hits(cols, BOUTIQUE.maxX, -10), true);
  assert.equal(hits(cols, 88, BOUTIQUE.minZ), true);
  assert.equal(hits(cols, 88, BOUTIQUE.maxZ), true);
});

test('district2: labels + interiors', () => {
  assert.equal(labelAt2(88, -10), 'Inside the Boutique');
  assert.equal(labelAt2(63, -10), 'Inside the Toy Shop');
  assert.equal(labelAt2(76, 20), 'Crystal Shopping District');
  assert.equal(labelAt2(0, 0), null);
  assert.equal(insideBoutique(88, -10), true);
  assert.equal(insideToyShop(88, -10), false);
});

/* ---------------- District 3 ---------------- */
test('district3: shack door gap open, shoreline blocked except at the pier', () => {
  const cols = buildDistrict3Colliders();
  assert.equal(hits(cols, SHACK.doorX, SHACK.maxZ), false, 'shack doorway is walkable');
  assert.equal(hits(cols, SHACK.doorX + 3, SHACK.maxZ), true, 'shack south wall is solid');
  assert.equal(hits(cols, 0, 88.1), true, 'shoreline blocks wading');
  assert.equal(hits(cols, -30, 88.1), false, 'pier passes the shoreline');
  assert.equal(hits(cols, PIER.minX, 75), true, 'pier west rail collides');
  assert.equal(hits(cols, PIER.maxX, 75), true, 'pier east rail collides');
  assert.equal(hits(cols, -30, PIER.maxZ), true, 'pier end stop collides');
  assert.equal(hits(cols, -30, 75), false, 'pier deck itself is walkable');
});

test('district3: labels + shack interior', () => {
  assert.equal(labelAt3(40, 44), 'Inside the Starlight Snack Shack');
  assert.equal(labelAt3(0, 70), 'Starlight Beach');
  assert.equal(labelAt3(0, 20), null);
  assert.equal(insideShack(40, 44), true);
});

/* ---------------- expansion missions ---------------- */
test('missions T3: marla deliver + sandy collect are well-formed and reachable', () => {
  assert.equal(MISSION_DEFS.length, 14);
  const marla = missionById('marla-parcel-delivery');
  assert.equal(marla.pattern, 'deliver');
  assert.equal(marla.giver, 'marla');
  assert.ok(GIVERS.marla);
  /* targets stand on open lane ground, never inside a shop footprint */
  const cols = buildDistrict2Colliders();
  for (const t of marla.targets) assert.equal(hits(cols, t.x, t.z), false, 'deliver target reachable');
  assert.ok(marla.reward >= 35 && marla.reward <= 50, 'reward in line with Train 2 economy');

  const sandy = missionById('sandy-shell-sweep');
  assert.equal(sandy.pattern, 'collect');
  assert.equal(sandy.giver, 'sandy');
  assert.ok(GIVERS.sandy);
  assert.equal(sandy.items.length, 6);
  for (const it of sandy.items) {
    assert.ok(it.z > 57.5 && it.z < 88, 'shell on the sand');
    assert.ok(Math.abs(it.x) < 78, 'shell inside the beach');
  }
  /* givers stand in their own districts, clear of colliders */
  assert.equal(hits(buildDistrict2Colliders(), GIVERS.marla.x, GIVERS.marla.z), false);
  assert.equal(hits(buildDistrict3Colliders(), GIVERS.sandy.x, GIVERS.sandy.z), false);
});

/* ---------------- Jeep custom ---------------- */
test('jeep custom: catalogs resolve, defaults apply, bogus ids repaired', () => {
  const def = jeepCustomColors(null);
  assert.equal(def.color, '#ff5da2');
  assert.equal(def.speakerColor, '#00f5ff');
  const blue = jeepCustomColors({ paint: 'jeep-paint-blue', rims: 'jeep-rim-gold', speaker: 'jeep-spk-pink' });
  assert.equal(blue.color, '#3d8bff');
  assert.equal(blue.rimColor, '#FFD21F');
  assert.equal(blue.speakerColor, '#ff2bd1');
  const bogus = jeepCustomColors({ paint: 'nope', rims: 'nope', speaker: 'nope' });
  assert.equal(bogus.color, def.color);
  const save = {};
  const j = ensureJeepSave(save);
  assert.equal(j.custom.paint, 'jeep-paint-pink');
  save.jeep.custom.rims = 'junk';
  ensureJeepSave(save);
  assert.equal(save.jeep.custom.rims, 'jeep-rim-chrome');
  for (const p of [...JEEP_PAINTS, ...JEEP_RIMS, ...JEEP_SPEAKERS]) {
    assert.ok(p.id && p.name && typeof p.price === 'number');
  }
});

/* ---------------- decks ---------------- */
test('decks: picker resolution honours ownership + the crystal gift', () => {
  assert.equal(DECKS.length, 4);
  assert.equal(deckById('deck-galaxy').price, 55);
  const s = { board: { equipped: false, deck: 'deck-crystal' }, decks: { crystalBoard: false }, inventory: [] };
  assert.equal(ownsDeck(s, deckById('deck-crystal')), false);
  assert.equal(effectiveDeck(s).id, 'deck-default', 'ungifted crystal falls back to default');
  s.decks.crystalBoard = true;
  assert.equal(effectiveDeck(s).id, 'deck-crystal', 'gifted crystal wears');
  s.board.deck = 'deck-sunset';
  assert.equal(effectiveDeck(s).id, 'deck-default', 'unbought shop deck falls back');
  s.inventory.push('deck-sunset');
  assert.equal(effectiveDeck(s).id, 'deck-sunset', 'bought shop deck wears');
  const s2 = {};
  ensureBoardSave(s2);
  assert.equal(s2.board.deck, 'deck-default');
});

/* ---------------- tints ---------------- */
test('tints: validation + effective colour (tint wins, free)', () => {
  assert.equal(isTint(null), true);
  assert.equal(isTint('#FF5DA2'), true);
  assert.equal(isTint('pink'), false);
  assert.equal(isTint('#fff'), false);
  const item = { color: '#3D8BFF' };
  assert.equal(effectiveColor(item, null), '#3D8BFF');
  assert.equal(effectiveColor(item, '#ffd21f'), '#ffd21f');
  assert.equal(effectiveColor(item, 'junk'), '#3D8BFF');
  assert.ok(TINT_SWATCHES.length >= 8);
  assert.equal(TINT_SWATCHES[0].value, null, 'first swatch restores the item colour');
});

/* ---------------- apartment themes ---------------- */
test('apartment themes: presets set wall + floor together and persist the id', () => {
  assert.equal(Object.keys(ROOM_THEMES).length, 4);
  const save = { apartment: { wall: 'pink', floor: 'wood', theme: 'classic', items: [] } };
  assert.equal(applyThemeToSave(save, 'ocean'), true);
  assert.equal(save.apartment.theme, 'ocean');
  assert.equal(save.apartment.wall, 'sky');
  assert.equal(save.apartment.floor, 'tile');
  assert.equal(applyThemeToSave(save, 'bogus'), false);
  assert.equal(save.apartment.theme, 'ocean', 'bad theme changes nothing');
  assert.equal(themeById('garden').wall, 'mint');
  /* every theme wall/floor is a real paint/flooring choice */
  for (const id of Object.keys(ROOM_THEMES)) {
    const th = ROOM_THEMES[id];
    assert.ok(['pink', 'lavender', 'mint', 'sky', 'peach', 'butter'].includes(th.wall), id + ' wall exists');
    assert.ok(['wood', 'tile', 'carpet'].includes(th.floor), id + ' floor exists');
  }
});
