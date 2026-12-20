/* DISTRICTS — the 11 new districts + road network for JERICA'S CITY V12
   Phase A (JC-P4-00). Tim-drop-in data: a new district is ONE object in
   DISTRICTS plus a building list — no engine change.
   Shared city grid (all Phase A workers use these exact coordinates):
   - WORLD.half grows 100 -> 500. Cells are 180x180 on a 200 pitch;
     roads are 20 m wide on cell boundaries.
   - Columns x in {-200, 0, 200}; rows z in {-400, -200, 0, 200}.
     District 1 (Diamond Downtown, cell 0,0) already exists and is
     UNTOUCHABLE — this module never builds inside cell (0,0).
   - Avenues: N-S at x=-100 "Crystal Ave", x=100 "Neon Ave";
     E-W at z=-300 "Starlight Blvd", z=-100 "Parkway", z=100 "Rainbow Rd";
     plus perimeter roads at x=+-300, z=-500 and z=300.
   - Ground stays FLAT y=0 everywhere (movement code assumes flat
     ground). Theme comes from ground colour/texture and props, not
     height.
   Node-safe: layout data and districtColliders() are pure (no THREE,
   no document). Textures are procedural canvas only (fillRect /
   fillText / gradients — the same stub the V6 harness provides) and
   degrade to plain colours when document is absent. init() never
   throws — it fails soft with console.warn.
   Exports: DISTRICTS, AVENUES, ROADS, FOG_NEAR, FOG_FAR, CAMERA_FAR,
   WORLD_HALF, SKY_RADIUS, districtColliders(), allBoxes(),
   buildDistrictMeshes(scene, T3), init(ctx), update(dt, t).
   The coordinator merges districtColliders() into G.colliders (this
   module does NOT merge them itself, so a double merge cannot happen).
   $0.00 spend. No external media — procedural only; a future media
   pass can wire MEDIA_SLOTS the way buildDistrict() does. */
import * as THREE from '/lib/three.module.min.js';
import { createTreeKit } from './trees.js?v=34';

/* ---- coordinator hook numbers (see NOTES.md for the reasoning) ---- */
export var WORLD_HALF = 500;   /* WORLD.half: 100 -> 500 */
export var FOG_NEAR = 100;     /* was 60 */
export var FOG_FAR = 1100;     /* was 260: farthest corner-to-corner ~1028 m */
export var CAMERA_FAR = 2000;  /* was 900: must exceed fog far + sky dome */
export var SKY_RADIUS = 1200;  /* was 380: farthest corner is ~597 m out */

/* ---- road network (pure data) ---- */
export var AVENUES = [
  { name: 'Crystal Ave', axis: 'x', at: -100 },
  { name: 'Neon Ave', axis: 'x', at: 100 },
  { name: 'Starlight Blvd', axis: 'z', at: -300 },
  { name: 'Parkway', axis: 'z', at: -100 },
  { name: 'Rainbow Rd', axis: 'z', at: 100 }
];
export var ROADS = {
  /* N-S roads run z -510..310 (length 820, centre z=-100); E-W roads
     run x -310..310 (length 620, centre x=0). Width 20 everywhere. */
  ns: [{ x: -300 }, { x: -100 }, { x: 100 }, { x: 300 }],
  ew: [{ z: -500 }, { z: -300 }, { z: -100 }, { z: 100 }, { z: 300 }],
  width: 20, nsLen: 820, nsCentreZ: -100, ewLen: 620, ewCentreX: 0,
  /* pedestrian crossings at every avenue intersection (6) */
  crossings: [
    { x: -100, z: -300 }, { x: 100, z: -300 },
    { x: -100, z: -100 }, { x: 100, z: -100 },
    { x: -100, z: 100 }, { x: 100, z: 100 }
  ]
};

/* ---- districts (pure data) ----
   Buildings are LOCAL coords (dx, dz from the district centre) so a
   district can be moved by changing cx/cz only. Grid slots used:
   dx in {-60,-20,20,60}, dz in {-63,-21,21,63}; footprints keep every
   building >=10 m from its neighbours and >=15 m inside the cell edge
   (roads start at 90 m from centre). Styles: 'brick'/'glass'/'stone'/
   'stucco'/'wood' (the V6 set) + 'house' (pitched pyramid roof).
   Props: {kind, dx, dz, w, d, solid} — w/d is the solid footprint;
   solid:false props are flat or walk-under (pond, boardwalk, flags). */
export var DISTRICTS = [
  { id: 'downtown', name: 'Diamond Downtown', cx: 0, cz: 0,
    theme: 'downtown', landmark: 'Jerica Tower', groundKind: 'plaza',
    ground: '#c9b8d6', accent: '#ff5da2', signColor: '#ff5da2',
    streets: ['Crystal Ave', 'Neon Ave', 'Parkway', 'Rainbow Rd'],
    existing: true, buildings: [], props: [] },

  { id: 'beach', name: 'Starlight Beach', cx: -200, cz: -400,
    theme: 'beach', landmark: 'Lifeguard Tower & Boardwalk',
    groundKind: 'sand', ground: '#e8d5a3', accent: '#ff9e7d',
    signColor: '#ff7a4d',
    streets: ['Crystal Ave', 'Starlight Blvd', 'Perimeter Rd'],
    buildings: [
      { dx: -60, dz: -63, w: 20, d: 14, h: 14, color: '#ff9e7d', sign: 'SURF SHOP', style: 'wood' },
      { dx: -20, dz: -63, w: 18, d: 14, h: 12, color: '#7fd4ff', sign: 'BEACH CAFE', style: 'stucco' },
      { dx: 20, dz: -63, w: 22, d: 14, h: 18, color: '#ffd21f', sign: 'SUNNY HOTEL', style: 'brick' },
      { dx: 60, dz: -63, w: 16, d: 12, h: 10, color: '#ff8fb0', sign: 'ICE CREAM', style: 'stucco' },
      { dx: -60, dz: -21, w: 18, d: 14, h: 12, color: '#ffcf5e', sign: 'BOARDWALK GIFTS', style: 'wood' },
      { dx: 60, dz: -21, w: 20, d: 14, h: 16, color: '#9fd4ff', sign: 'DIVE SHOP', style: 'glass' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 10, color: '#ffb3d9', sign: 'SHELL SHOP', style: 'stucco' },
      { dx: -20, dz: 21, w: 20, d: 14, h: 14, color: '#7fe0c3', sign: 'TACO STAND', style: 'brick' },
      { dx: 20, dz: 21, w: 18, d: 14, h: 12, color: '#c9a0ff', sign: 'BEACH RENTALS', style: 'wood' },
      { dx: 60, dz: 21, w: 16, d: 12, h: 10, color: '#ff9ecf', sign: 'JUICE BAR', style: 'stucco' },
      { dx: -20, dz: 63, w: 24, d: 16, h: 20, color: '#7fd4ff', sign: 'OCEAN VIEW INN', style: 'glass' },
      { dx: 20, dz: 63, w: 18, d: 14, h: 12, color: '#ffd9a0', sign: 'SURF SCHOOL', style: 'wood' }
    ],
    props: [
      { kind: 'palm', dx: -40, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'palm', dx: 40, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'palm', dx: -40, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'palm', dx: 40, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'palm', dx: 0, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'palm', dx: 0, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'umbrella', dx: -40, dz: 0, solid: false, color: '#ff5da2' },
      { kind: 'umbrella', dx: 40, dz: 0, solid: false, color: '#ffd21f' },
      { kind: 'umbrella', dx: -80, dz: -42, solid: false, color: '#7fd4ff' },
      { kind: 'boardwalk', dx: 82, dz: 0, w: 8, d: 160, solid: false },
      { kind: 'lifeguard', dx: 0, dz: 0, w: 5, d: 5 }
    ] },

  { id: 'racing', name: 'Racing & Aviation', cx: 0, cz: -400,
    theme: 'racing', landmark: 'Grandstand & Race Track',
    groundKind: 'dark', ground: '#3a3a46', accent: '#e33e3e',
    signColor: '#ffd21f',
    streets: ['Crystal Ave', 'Neon Ave', 'Starlight Blvd', 'Perimeter Rd'],
    buildings: [
      { dx: -60, dz: -63, w: 20, d: 14, h: 14, color: '#e33e3e', sign: 'PIT GARAGE', style: 'brick' },
      { dx: 60, dz: -63, w: 18, d: 14, h: 12, color: '#ffd21f', sign: 'FUEL STOP', style: 'stucco' },
      { dx: -60, dz: -21, w: 24, d: 16, h: 18, color: '#7fd4ff', sign: 'HANGAR', style: 'stone' },
      { dx: -20, dz: -21, w: 20, d: 14, h: 16, color: '#c9a0ff', sign: 'AVIATION MUSEUM', style: 'glass' },
      { dx: 20, dz: -21, w: 14, d: 12, h: 10, color: '#ff8fb0', sign: 'TICKET OFFICE', style: 'stucco' },
      { dx: 60, dz: -21, w: 18, d: 14, h: 12, color: '#ffcf5e', sign: 'RACE DINER', style: 'brick' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 10, color: '#9fd4ff', sign: 'PARTS SHOP', style: 'brick' },
      { dx: -20, dz: 21, w: 18, d: 14, h: 14, color: '#7fe0c3', sign: 'RACE SCHOOL', style: 'stucco' },
      { dx: 20, dz: 21, w: 16, d: 12, h: 10, color: '#ffb3d9', sign: 'HELMET SHOP', style: 'wood' },
      { dx: 60, dz: 21, w: 18, d: 14, h: 12, color: '#b78cff', sign: 'PHOTO FINISH', style: 'glass' },
      { dx: -20, dz: 63, w: 14, d: 14, h: 30, color: '#8fd4ff', sign: 'CONTROL TOWER', style: 'glass' },
      { dx: 20, dz: 63, w: 18, d: 14, h: 12, color: '#ff9e7d', sign: 'SKY CAFE', style: 'stucco' }
    ],
    props: [
      { kind: 'grandstand', dx: 0, dz: -72, w: 44, d: 14 },
      { kind: 'gantry', dx: 0, dz: 0, w: 8, d: 1, solid: false },
      { kind: 'flag', dx: -40, dz: -42, solid: false, color: '#ffffff' },
      { kind: 'flag', dx: 40, dz: -42, solid: false, color: '#111111' },
      { kind: 'flag', dx: -40, dz: 42, solid: false, color: '#ffffff' },
      { kind: 'flag', dx: 40, dz: 42, solid: false, color: '#111111' }
    ] },

  { id: 'transport', name: 'Transport Hub', cx: 200, cz: -400,
    theme: 'transport', landmark: 'Central Station',
    groundKind: 'concrete', ground: '#b8b8c0', accent: '#7fd4ff',
    signColor: '#2a6aff',
    streets: ['Neon Ave', 'Starlight Blvd', 'Perimeter Rd'],
    buildings: [
      { dx: -20, dz: -21, w: 34, d: 18, h: 22, color: '#7fd4ff', sign: 'CENTRAL STATION', style: 'glass' },
      { dx: -60, dz: -63, w: 18, d: 14, h: 12, color: '#7fd4ff', sign: 'BUS DEPOT', style: 'brick' },
      { dx: -20, dz: -63, w: 20, d: 14, h: 14, color: '#ffd21f', sign: 'TAXI OFFICE', style: 'stucco' },
      { dx: 20, dz: -63, w: 18, d: 14, h: 16, color: '#c9a0ff', sign: 'TICKET HALL', style: 'glass' },
      { dx: 60, dz: -63, w: 16, d: 12, h: 12, color: '#ff8fb0', sign: 'POST OFFICE', style: 'brick' },
      { dx: -60, dz: -21, w: 16, d: 12, h: 10, color: '#9fd4ff', sign: 'BIKE SHOP', style: 'wood' },
      { dx: 60, dz: -21, w: 20, d: 14, h: 14, color: '#ffcf5e', sign: 'STATION CAFE', style: 'stucco' },
      { dx: -60, dz: 21, w: 18, d: 14, h: 12, color: '#7fe0c3', sign: 'LUGGAGE SHOP', style: 'brick' },
      { dx: -20, dz: 21, w: 16, d: 12, h: 10, color: '#ffb3d9', sign: 'NEWS STAND', style: 'stucco' },
      { dx: 20, dz: 21, w: 20, d: 14, h: 18, color: '#b78cff', sign: 'TRANSIT HOTEL', style: 'glass' },
      { dx: 60, dz: 21, w: 16, d: 12, h: 10, color: '#ffd9a0', sign: 'FLOWER STALL', style: 'wood' },
      { dx: -20, dz: 63, w: 22, d: 14, h: 14, color: '#8fd4ff', sign: 'PARKING OFFICE', style: 'stone' },
      { dx: 20, dz: 63, w: 18, d: 14, h: 12, color: '#ff9e7d', sign: 'SNACK BAR', style: 'brick' }
    ],
    props: [
      { kind: 'platform', dx: 0, dz: 42, w: 30, d: 4 },
      { kind: 'platform', dx: 0, dz: -42, w: 30, d: 4 },
      { kind: 'train', dx: -16, dz: 50, w: 8, d: 3, color: '#e33e3e' },
      { kind: 'train', dx: 0, dz: 50, w: 8, d: 3, color: '#ffd21f' },
      { kind: 'train', dx: 16, dz: 50, w: 8, d: 3, color: '#7fd4ff' },
      { kind: 'track', dx: 0, dz: 50, w: 60, d: 3, solid: false }
    ] },

  { id: 'park', name: 'Dreamland Park', cx: -200, cz: -200,
    theme: 'park', landmark: 'Pond & Fountain',
    groundKind: 'grass', ground: '#5da85f', accent: '#ff9ecf',
    signColor: '#2a8a4a',
    streets: ['Crystal Ave', 'Starlight Blvd', 'Parkway', 'Perimeter Rd'],
    buildings: [
      { dx: -60, dz: -63, w: 16, d: 12, h: 10, color: '#8a6a4a', sign: 'RANGER STATION', style: 'wood' },
      { dx: -20, dz: -63, w: 18, d: 14, h: 12, color: '#ff9e7d', sign: 'ICE CREAM KIOSK', style: 'stucco' },
      { dx: 20, dz: -63, w: 16, d: 12, h: 10, color: '#7fd4ff', sign: 'BOATHOUSE', style: 'wood' },
      { dx: 60, dz: -63, w: 18, d: 14, h: 12, color: '#ffd21f', sign: 'PARK SNACKS', style: 'brick' },
      { dx: -60, dz: -21, w: 16, d: 12, h: 10, color: '#c9a0ff', sign: 'GIFT SHOP', style: 'stucco' },
      { dx: 60, dz: -21, w: 18, d: 14, h: 14, color: '#ff8fb0', sign: 'CAROUSEL HOUSE', style: 'glass' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 10, color: '#7fe0c3', sign: 'PICNIC LODGE', style: 'wood' },
      { dx: 60, dz: 21, w: 16, d: 12, h: 10, color: '#9fd4ff', sign: 'NATURE CENTER', style: 'stone' },
      { dx: 0, dz: 63, w: 22, d: 14, h: 12, color: '#ffb3d9', sign: 'PARK CAFE', style: 'brick' }
    ],
    props: [
      { kind: 'pond', dx: 0, dz: 0, w: 28, d: 20, solid: false },
      { kind: 'fountain', dx: 0, dz: 0, w: 3, d: 3 },
      { kind: 'tree', dx: -40, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 40, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -40, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 40, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -80, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'slide', dx: 80, dz: -42, w: 3, d: 6 },
      { kind: 'swings', dx: 72, dz: -42, w: 4, d: 2 }
    ] },

  { id: 'mountain', name: 'Adventure Mountain', cx: 0, cz: -200,
    theme: 'mountain', landmark: 'The Peak',
    groundKind: 'rock', ground: '#8a7a6a', accent: '#a07a4a',
    signColor: '#5a3a1a',
    streets: ['Crystal Ave', 'Neon Ave', 'Starlight Blvd', 'Parkway'],
    buildings: [
      { dx: -60, dz: -63, w: 18, d: 14, h: 14, color: '#8a5a3a', sign: 'SKI SHOP', style: 'wood' },
      { dx: 60, dz: -63, w: 16, d: 12, h: 12, color: '#6a4a3a', sign: 'CLIMBING GYM', style: 'stone' },
      { dx: -60, dz: -21, w: 20, d: 14, h: 16, color: '#a07a4a', sign: 'MOUNTAIN LODGE', style: 'wood' },
      { dx: -20, dz: -21, w: 14, d: 12, h: 10, color: '#8a6a4a', sign: 'CABIN ONE', style: 'wood' },
      { dx: 20, dz: -21, w: 14, d: 12, h: 10, color: '#7a5a3a', sign: 'CABIN TWO', style: 'wood' },
      { dx: 60, dz: -21, w: 18, d: 14, h: 12, color: '#9a7a5a', sign: 'HOT COCOA HUT', style: 'brick' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 10, color: '#b78cff', sign: 'LOOKOUT CAFE', style: 'glass' },
      { dx: -20, dz: 21, w: 14, d: 12, h: 10, color: '#8a6a4a', sign: 'CABIN THREE', style: 'wood' },
      { dx: 20, dz: 21, w: 16, d: 12, h: 12, color: '#7fd4ff', sign: 'RANGER HQ', style: 'stone' },
      { dx: 60, dz: 21, w: 18, d: 14, h: 14, color: '#ff9e7d', sign: 'TRAIL SHOP', style: 'wood' },
      { dx: 0, dz: 63, w: 24, d: 16, h: 18, color: '#a07a4a', sign: 'SUMMIT INN', style: 'stone' }
    ],
    props: [
      { kind: 'peak', dx: 0, dz: -70, w: 36, d: 36 },
      { kind: 'pine', dx: -40, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'pine', dx: 40, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'pine', dx: -40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'pine', dx: 40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'pine', dx: -80, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'pine', dx: 80, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'pine', dx: -40, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'pine', dx: 40, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'rock', dx: -80, dz: 63, w: 3, d: 3 },
      { kind: 'rock', dx: 80, dz: 63, w: 3, d: 3 },
      { kind: 'rock', dx: -80, dz: -63, w: 3, d: 3 },
      { kind: 'rock', dx: 80, dz: -63, w: 3, d: 3 },
      { kind: 'rock', dx: 0, dz: 42, w: 3, d: 3 }
    ] },

  { id: 'kingdom', name: 'Enchanted Kingdom', cx: 200, cz: -200,
    theme: 'kingdom', landmark: 'Castle Keep & Spires',
    groundKind: 'lavender', ground: '#c9b8e0', accent: '#c9a0ff',
    signColor: '#7b2fbe',
    streets: ['Neon Ave', 'Starlight Blvd', 'Parkway', 'Perimeter Rd'],
    buildings: [
      { dx: 0, dz: -21, w: 26, d: 22, h: 40, color: '#d8c8f0', sign: 'CASTLE KEEP', style: 'stone' },
      { dx: -60, dz: -63, w: 16, d: 12, h: 28, color: '#c9a0ff', sign: 'WIZARD TOWER', style: 'stone' },
      { dx: -20, dz: -63, w: 18, d: 14, h: 12, color: '#ff9ecf', sign: 'ROYAL BAKERY', style: 'brick' },
      { dx: 20, dz: -63, w: 16, d: 12, h: 12, color: '#ffd21f', sign: 'TOY SHOP', style: 'stucco' },
      { dx: 60, dz: -63, w: 18, d: 14, h: 12, color: '#7fd4ff', sign: 'POTION SHOP', style: 'glass' },
      { dx: -60, dz: -21, w: 16, d: 12, h: 12, color: '#b78cff', sign: 'GUARD HOUSE', style: 'stone' },
      { dx: 60, dz: -21, w: 18, d: 14, h: 14, color: '#ff8fb0', sign: 'BANQUET HALL', style: 'brick' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 10, color: '#9fd4ff', sign: 'STABLES', style: 'wood' },
      { dx: -20, dz: 21, w: 18, d: 14, h: 12, color: '#c9a0ff', sign: 'DRESS SHOP', style: 'stucco' },
      { dx: 20, dz: 21, w: 16, d: 12, h: 10, color: '#ffd9a0', sign: 'CANDLE SHOP', style: 'brick' },
      { dx: 60, dz: 21, w: 18, d: 14, h: 12, color: '#7fe0c3', sign: 'GARDEN CAFE', style: 'stucco' },
      { dx: 0, dz: 63, w: 22, d: 16, h: 16, color: '#e0b0ff', sign: 'THRONE HALL', style: 'stone' }
    ],
    props: [
      { kind: 'spire', dx: -16, dz: -35, w: 5, d: 5 },
      { kind: 'spire', dx: 16, dz: -35, w: 5, d: 5 },
      { kind: 'spire', dx: -16, dz: -7, w: 5, d: 5 },
      { kind: 'spire', dx: 16, dz: -7, w: 5, d: 5 },
      { kind: 'flag', dx: -16, dz: -35, solid: false, color: '#ffd21f', y: 38 },
      { kind: 'flag', dx: 16, dz: -35, solid: false, color: '#ff5da2', y: 38 },
      { kind: 'flag', dx: -16, dz: -7, solid: false, color: '#7fd4ff', y: 38 },
      { kind: 'flag', dx: 16, dz: -7, solid: false, color: '#ffd21f', y: 38 },
      { kind: 'wall', dx: -20, dz: -21, w: 1, d: 30 },
      { kind: 'wall', dx: 20, dz: -21, w: 1, d: 30 }
    ] },

  { id: 'shopping', name: 'Crystal Shopping', cx: -200, cz: 0,
    theme: 'shopping', landmark: 'Crystal Mall',
    groundKind: 'plaza', ground: '#d8c8e8', accent: '#ff5da2',
    signColor: '#ff5da2',
    streets: ['Crystal Ave', 'Parkway', 'Rainbow Rd', 'Perimeter Rd'],
    buildings: [
      { dx: -20, dz: -21, w: 30, d: 18, h: 26, color: '#7fd4ff', sign: 'CRYSTAL MALL', style: 'glass' },
      { dx: -60, dz: -63, w: 18, d: 14, h: 14, color: '#ff5da2', sign: 'TOY STORE', style: 'brick' },
      { dx: -20, dz: -63, w: 18, d: 14, h: 16, color: '#ffd21f', sign: 'CANDY SHOP', style: 'stucco' },
      { dx: 20, dz: -63, w: 18, d: 14, h: 14, color: '#7fd4ff', sign: 'BOOKSHOP', style: 'brick' },
      { dx: 60, dz: -63, w: 16, d: 12, h: 12, color: '#c9a0ff', sign: 'JEWELRY', style: 'glass' },
      { dx: -60, dz: -21, w: 16, d: 12, h: 12, color: '#ff8fb0', sign: 'SHOE STORE', style: 'stucco' },
      { dx: 60, dz: -21, w: 18, d: 14, h: 14, color: '#9fd4ff', sign: 'ELECTRONICS', style: 'glass' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 12, color: '#7fe0c3', sign: 'PET STORE', style: 'brick' },
      { dx: -20, dz: 21, w: 18, d: 14, h: 12, color: '#ffb3d9', sign: 'FASHION', style: 'stucco' },
      { dx: 20, dz: 21, w: 16, d: 12, h: 12, color: '#ffcf5e', sign: 'FLOWER SHOP', style: 'wood' },
      { dx: 60, dz: 21, w: 18, d: 14, h: 16, color: '#b78cff', sign: 'SPORTS SHOP', style: 'brick' },
      { dx: -20, dz: 63, w: 20, d: 14, h: 12, color: '#ffd9a0', sign: 'FOOD COURT', style: 'stucco' },
      { dx: 20, dz: 63, w: 18, d: 14, h: 12, color: '#8fd4ff', sign: 'POPCORN BAR', style: 'glass' }
    ],
    props: [
      { kind: 'stall', dx: -40, dz: 0, w: 4, d: 3, color: '#ff5da2' },
      { kind: 'stall', dx: 40, dz: 0, w: 4, d: 3, color: '#ffd21f' },
      { kind: 'stall', dx: -40, dz: 42, w: 4, d: 3, color: '#7fd4ff' },
      { kind: 'stall', dx: 40, dz: 42, w: 4, d: 3, color: '#7fe0c3' },
      { kind: 'tree', dx: -80, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -80, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: 42, w: 0.6, d: 0.6 }
    ] },

  { id: 'neon', name: 'Neon Entertainment', cx: 200, cz: 0,
    theme: 'neon', landmark: 'Neon Cinema',
    groundKind: 'dark', ground: '#23232e', accent: '#00f5ff',
    signColor: '#00f5ff',
    streets: ['Neon Ave', 'Parkway', 'Rainbow Rd', 'Perimeter Rd'],
    buildings: [
      { dx: -20, dz: -21, w: 28, d: 18, h: 24, color: '#2a2a3e', sign: 'NEON CINEMA', style: 'glass' },
      { dx: -60, dz: -63, w: 18, d: 14, h: 20, color: '#2a2a3e', sign: 'ARCADE', style: 'glass' },
      { dx: -20, dz: -63, w: 18, d: 14, h: 18, color: '#3a2a4e', sign: 'BOWLING', style: 'brick' },
      { dx: 20, dz: -63, w: 16, d: 12, h: 16, color: '#2a3a4e', sign: 'KARAOKE', style: 'glass' },
      { dx: 60, dz: -63, w: 18, d: 14, h: 20, color: '#4a2a3e', sign: 'DANCE CLUB', style: 'stucco' },
      { dx: -60, dz: -21, w: 16, d: 12, h: 14, color: '#2a2a3e', sign: 'GAME CENTER', style: 'glass' },
      { dx: 60, dz: -21, w: 18, d: 14, h: 16, color: '#3a2a3e', sign: 'LASER TAG', style: 'brick' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 12, color: '#2a2a3e', sign: 'NEON DINER', style: 'stucco' },
      { dx: -20, dz: 21, w: 18, d: 14, h: 18, color: '#4a2a4e', sign: 'CONCERT HALL', style: 'glass' },
      { dx: 20, dz: 21, w: 16, d: 12, h: 14, color: '#2a2a4e', sign: 'PHOTO BOOTH', style: 'brick' },
      { dx: 60, dz: 21, w: 18, d: 14, h: 16, color: '#3a2a3e', sign: 'COMEDY CLUB', style: 'stucco' },
      { dx: 0, dz: 63, w: 22, d: 16, h: 20, color: '#2a2a3e', sign: 'NEON HOTEL', style: 'glass' }
    ],
    props: [
      { kind: 'neonpost', dx: -40, dz: -42, solid: false, color: '#00f5ff' },
      { kind: 'neonpost', dx: 40, dz: -42, solid: false, color: '#ff2daa' },
      { kind: 'neonpost', dx: -40, dz: 42, solid: false, color: '#ff2daa' },
      { kind: 'neonpost', dx: 40, dz: 42, solid: false, color: '#00f5ff' }
    ] },

  { id: 'estates', name: 'Rainbow Estates', cx: -200, cz: 200,
    theme: 'estates', landmark: 'Community Hall',
    groundKind: 'lawn', ground: '#7dc47d', accent: '#ffb3d9',
    signColor: '#e05a9a',
    streets: ['Crystal Ave', 'Rainbow Rd', 'Perimeter Rd'],
    buildings: [
      { dx: 0, dz: -21, w: 24, d: 16, h: 14, color: '#d8a0a0', sign: 'COMMUNITY HALL', style: 'brick' },
      { dx: -60, dz: -63, w: 14, d: 12, h: 9, color: '#ffb3d9', sign: 'PINK HOUSE', style: 'house' },
      { dx: -20, dz: -63, w: 14, d: 12, h: 10, color: '#9fd4ff', sign: 'BLUE HOUSE', style: 'house' },
      { dx: 20, dz: -63, w: 14, d: 12, h: 9, color: '#ffd21f', sign: 'SUNNY HOUSE', style: 'house' },
      { dx: 60, dz: -63, w: 14, d: 12, h: 10, color: '#c9a0ff', sign: 'LILAC HOUSE', style: 'house' },
      { dx: -60, dz: -21, w: 14, d: 12, h: 9, color: '#7fe0c3', sign: 'MINT HOUSE', style: 'house' },
      { dx: 60, dz: -21, w: 14, d: 12, h: 10, color: '#ff9e7d', sign: 'PEACH HOUSE', style: 'house' },
      { dx: -60, dz: 21, w: 14, d: 12, h: 9, color: '#ffd9a0', sign: 'CREAM HOUSE', style: 'house' },
      { dx: -20, dz: 21, w: 14, d: 12, h: 10, color: '#b78cff', sign: 'GRAPE HOUSE', style: 'house' },
      { dx: 20, dz: 21, w: 14, d: 12, h: 9, color: '#8fd4ff', sign: 'SKY HOUSE', style: 'house' },
      { dx: 60, dz: 21, w: 14, d: 12, h: 10, color: '#ff8fb0', sign: 'ROSE HOUSE', style: 'house' },
      { dx: -20, dz: 63, w: 14, d: 12, h: 9, color: '#a8e0a8', sign: 'FERN HOUSE', style: 'house' },
      { dx: 20, dz: 63, w: 14, d: 12, h: 10, color: '#e0b0ff', sign: 'PLUM HOUSE', style: 'house' }
    ],
    props: [
      { kind: 'hedge', dx: -40, dz: -42, w: 6, d: 2 },
      { kind: 'hedge', dx: 40, dz: -42, w: 6, d: 2 },
      { kind: 'hedge', dx: -40, dz: 42, w: 6, d: 2 },
      { kind: 'hedge', dx: 40, dz: 42, w: 6, d: 2 },
      { kind: 'hedge', dx: -80, dz: 0, w: 6, d: 2 },
      { kind: 'hedge', dx: 80, dz: 0, w: 6, d: 2 },
      { kind: 'tree', dx: -40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -80, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -80, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: 42, w: 0.6, d: 0.6 }
    ] },

  { id: 'animal', name: 'Animal Paradise', cx: 0, cz: 200,
    theme: 'animal', landmark: 'Zoo Entrance',
    groundKind: 'dirt', ground: '#a8c46a', accent: '#7fd4ff',
    signColor: '#2a7a3a',
    streets: ['Crystal Ave', 'Neon Ave', 'Rainbow Rd', 'Perimeter Rd'],
    buildings: [
      { dx: 0, dz: -63, w: 24, d: 14, h: 14, color: '#7fd4ff', sign: 'ZOO ENTRANCE', style: 'glass' },
      { dx: -60, dz: -63, w: 16, d: 12, h: 12, color: '#7fd4ff', sign: 'AQUARIUM', style: 'glass' },
      { dx: 60, dz: -63, w: 18, d: 14, h: 12, color: '#ffd21f', sign: 'SAFARI LODGE', style: 'wood' },
      { dx: -60, dz: -21, w: 16, d: 12, h: 10, color: '#ff8fb0', sign: 'PET SHOP', style: 'stucco' },
      { dx: -20, dz: -21, w: 18, d: 14, h: 14, color: '#9fd4ff', sign: 'BIRD HOUSE', style: 'glass' },
      { dx: 20, dz: -21, w: 16, d: 12, h: 10, color: '#c9a0ff', sign: 'REPTILE HOUSE', style: 'brick' },
      { dx: 60, dz: -21, w: 16, d: 12, h: 12, color: '#7fe0c3', sign: 'VET CLINIC', style: 'stucco' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 10, color: '#ffb3d9', sign: 'ZOO CAFE', style: 'brick' },
      { dx: -20, dz: 21, w: 18, d: 14, h: 12, color: '#ffcf5e', sign: 'ZOO GIFTS', style: 'wood' },
      { dx: 20, dz: 21, w: 16, d: 12, h: 10, color: '#8fd4ff', sign: 'BUTTERFLY DOME', style: 'glass' },
      { dx: 60, dz: 21, w: 16, d: 12, h: 12, color: '#b78cff', sign: 'PONY STABLES', style: 'wood' },
      { dx: 0, dz: 63, w: 20, d: 14, h: 12, color: '#ffd9a0', sign: 'ANIMAL HOSPITAL', style: 'stone' }
    ],
    props: [
      { kind: 'wall', dx: -48, dz: 42, w: 1, d: 12 },
      { kind: 'wall', dx: -32, dz: 42, w: 1, d: 12 },
      { kind: 'wall', dx: -40, dz: 36, w: 16, d: 1 },
      { kind: 'wall', dx: -40, dz: 48, w: 16, d: 1 },
      { kind: 'wall', dx: 32, dz: -42, w: 1, d: 12 },
      { kind: 'wall', dx: 48, dz: -42, w: 1, d: 12 },
      { kind: 'wall', dx: 40, dz: -48, w: 16, d: 1 },
      { kind: 'wall', dx: 40, dz: -36, w: 16, d: 1 },
      { kind: 'tree', dx: -40, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 40, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -80, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -80, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: -42, w: 0.6, d: 0.6 },
      { kind: 'dome', dx: 20, dz: 21, y: 10, solid: false }
    ] },

  { id: 'arts', name: 'Creative Arts', cx: 200, cz: 200,
    theme: 'arts', landmark: 'Art Gallery',
    groundKind: 'plaza', ground: '#e8d8f0', accent: '#ff9ecf',
    signColor: '#c04a8a',
    streets: ['Neon Ave', 'Rainbow Rd', 'Perimeter Rd'],
    buildings: [
      { dx: -20, dz: -21, w: 28, d: 18, h: 18, color: '#e8d8f0', sign: 'ART GALLERY', style: 'glass' },
      { dx: -60, dz: -63, w: 18, d: 14, h: 14, color: '#ff9ecf', sign: 'MUSIC STUDIO', style: 'brick' },
      { dx: -20, dz: -63, w: 18, d: 14, h: 16, color: '#7fd4ff', sign: 'DANCE STUDIO', style: 'glass' },
      { dx: 20, dz: -63, w: 16, d: 12, h: 12, color: '#ffd21f', sign: 'POTTERY STUDIO', style: 'stucco' },
      { dx: 60, dz: -63, w: 18, d: 14, h: 14, color: '#c9a0ff', sign: 'PHOTO STUDIO', style: 'brick' },
      { dx: -60, dz: -21, w: 16, d: 12, h: 12, color: '#9fd4ff', sign: 'CRAFT SHOP', style: 'wood' },
      { dx: 60, dz: -21, w: 18, d: 14, h: 14, color: '#ff8fb0', sign: 'THEATER', style: 'glass' },
      { dx: -60, dz: 21, w: 16, d: 12, h: 12, color: '#7fe0c3', sign: 'LIBRARY', style: 'stone' },
      { dx: -20, dz: 21, w: 18, d: 14, h: 12, color: '#ffb3d9', sign: 'PAINT SHOP', style: 'stucco' },
      { dx: 20, dz: 21, w: 16, d: 12, h: 12, color: '#b78cff', sign: 'SCULPTURE SHOP', style: 'brick' },
      { dx: 60, dz: 21, w: 18, d: 14, h: 16, color: '#ffd9a0', sign: 'ART CAFE', style: 'stucco' },
      { dx: 0, dz: 63, w: 22, d: 16, h: 14, color: '#8fd4ff', sign: 'RECITAL HALL', style: 'glass' }
    ],
    props: [
      { kind: 'sculpture', dx: 0, dz: 42, w: 2, d: 2 },
      { kind: 'mural', dx: -28, dz: -11.85, y: 5, w: 8, d: 0.2, solid: false, color: '#ff5da2' },
      { kind: 'mural', dx: -12, dz: -11.85, y: 5, w: 8, d: 0.2, solid: false, color: '#ffd21f' },
      { kind: 'tree', dx: -40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 40, dz: 0, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: -80, dz: 42, w: 0.6, d: 0.6 },
      { kind: 'tree', dx: 80, dz: 42, w: 0.6, d: 0.6 }
    ] }
];

/* ---- pure layout (no THREE, no document — Node-testable) ---- */
function absBox(cx, cz, dx, dz, w, d) {
  return {
    minX: cx + dx - w / 2, maxX: cx + dx + w / 2,
    minZ: cz + dz - d / 2, maxZ: cz + dz + d / 2
  };
}

/* Every solid AABB in the new districts: buildings + solid props.
   Used by districtColliders() and by the smoke test. */
export function allBoxes() {
  var out = [];
  DISTRICTS.forEach(function (dist) {
    if (dist.existing) return;
    dist.buildings.forEach(function (b) {
      var box = absBox(dist.cx, dist.cz, b.dx, b.dz, b.w, b.d);
      box.district = dist.id; box.kind = 'building'; box.sign = b.sign;
      out.push(box);
    });
    dist.props.forEach(function (p) {
      if (p.solid === false || p.w == null || p.d == null) return;
      var box = absBox(dist.cx, dist.cz, p.dx, p.dz, p.w, p.d);
      box.district = dist.id; box.kind = 'prop:' + p.kind;
      out.push(box);
    });
  });
  return out;
}

/* AABB list for every new building + solid prop, same shape as the
   V6 buildColliders() output. The coordinator merges this into
   G.colliders. NEVER includes anything inside cell (0,0). */
export function districtColliders() {
  return allBoxes().map(function (b) {
    return { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ };
  });
}

/* ---- procedural textures (canvas only — same stub-safe calls as V6:
   fillRect / clearRect / fillText / createLinearGradient) ---- */
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shadeHex(hex, k) {
  var n = parseInt(hex.slice(1), 16);
  var r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * k)));
  var g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * k)));
  var b = Math.min(255, Math.max(0, Math.round((n & 255) * k)));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function hasCanvas() { return typeof document !== 'undefined' && !!document.createElement; }
function canvasTex(T3, w, h, draw, rx, ry) {
  if (!hasCanvas()) return null;
  var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  var tex = new T3.CanvasTexture(cv);
  tex.colorSpace = T3.SRGBColorSpace;
  if (rx) { tex.wrapS = T3.RepeatWrapping; tex.wrapT = T3.RepeatWrapping; tex.repeat.set(rx, ry); }
  return tex;
}
/* Facade skins — compact port of the V6 facadeTexture() language. */
function facadeTexture(T3, style, base) {
  var dark = shadeHex(base, 0.55), light = shadeHex(base, 1.25);
  var lit = '#ffd9a0';
  if (style === 'brick') {
    return canvasTex(T3, 256, 256, function (g) {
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
    return canvasTex(T3, 256, 256, function (g) {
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
      g.fillStyle = 'rgba(30,20,50,0.9)';
      for (i = 0; i <= 4; i++) g.fillRect(i * 64 - 2, 0, 4, 256);
      for (i = 0; i <= 8; i++) g.fillRect(0, i * 32 - 2, 256, 4);
    });
  }
  if (style === 'stone') {
    return canvasTex(T3, 256, 256, function (g) {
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
    return canvasTex(T3, 256, 256, function (g) {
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
  if (style === 'house') {
    /* pastel plaster + one row of windows + a door band at the bottom */
    return canvasTex(T3, 256, 256, function (g) {
      var rng = mulberry32(51);
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      var i;
      for (i = 0; i < 700; i++) {
        g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
        g.fillRect(rng() * 256, rng() * 256, 2, 2);
      }
      for (i = 0; i < 3; i++) {
        var on = ((i * 7) % 10) < 5;
        g.fillStyle = on ? lit : 'rgba(24,18,44,0.85)';
        g.fillRect(24 + i * 82, 80, 44, 48);
        g.fillStyle = shadeHex(base, 0.7);
        g.fillRect(22 + i * 82, 128, 48, 4);
      }
      g.fillStyle = '#6a4a3a'; g.fillRect(108, 180, 40, 76); /* door */
      g.fillStyle = '#ffd21f'; g.fillRect(140, 200, 6, 6);   /* knob */
    });
  }
  /* stucco (default): soft plaster + speckle + windows */
  return canvasTex(T3, 256, 256, function (g) {
    var rng = mulberry32(53);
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
/* Ground skins, one per district groundKind. Repeat is set by the
   caller (slabs are 180 m; repeat ~22 = one tile per ~8 m). */
function groundTexture(T3, kind, base) {
  if (kind === 'sand') {
    return canvasTex(T3, 256, 256, function (g) {
      var rng = mulberry32(7);
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      var i, tones = ['#e8d5a3', '#dfc78f', '#f2e2b8', '#d9bd7f'];
      for (i = 0; i < 2200; i++) {
        g.fillStyle = tones[(rng() * tones.length) | 0];
        g.fillRect(rng() * 256, rng() * 256, 3, 2);
      }
      for (i = 0; i < 18; i++) { /* shells */
        g.fillStyle = rng() < 0.5 ? '#ffffff' : '#ff9ecf';
        g.fillRect(rng() * 256, rng() * 256, 4, 3);
      }
    });
  }
  if (kind === 'grass' || kind === 'lawn') {
    return canvasTex(T3, 256, 256, function (g) {
      var rng = mulberry32(9);
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      var i, greens = kind === 'lawn'
        ? ['#7dc47d', '#74bd6a', '#8ad08a', '#6ab86a']
        : ['#54a058', '#67b468', '#4c9450', '#74bd6a'];
      for (i = 0; i < 2600; i++) {
        g.fillStyle = greens[(rng() * greens.length) | 0];
        g.fillRect(rng() * 256, rng() * 256, 3, 3);
      }
      for (i = 0; i < 26; i++) {
        g.fillStyle = rng() < 0.6 ? '#ff9ecf' : '#ffffff';
        g.fillRect(rng() * 256, rng() * 256, 2, 2);
      }
    });
  }
  if (kind === 'rock') {
    return canvasTex(T3, 256, 256, function (g) {
      var rng = mulberry32(13);
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      var i, tones = ['#8a7a6a', '#7a6a5a', '#9a8a7a', '#6a5a4a', '#a89a8a'];
      for (i = 0; i < 2000; i++) {
        g.fillStyle = tones[(rng() * tones.length) | 0];
        g.fillRect(rng() * 256, rng() * 256, 4, 3);
      }
      for (i = 0; i < 12; i++) { /* scree dots */
        g.fillStyle = 'rgba(0,0,0,0.3)';
        g.fillRect(rng() * 256, rng() * 256, 6, 4);
      }
    });
  }
  if (kind === 'dirt') {
    return canvasTex(T3, 256, 256, function (g) {
      var rng = mulberry32(17);
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      var i, tones = ['#a8c46a', '#9ab85a', '#b8d47a', '#8aa84a'];
      for (i = 0; i < 2000; i++) {
        g.fillStyle = tones[(rng() * tones.length) | 0];
        g.fillRect(rng() * 256, rng() * 256, 4, 3);
      }
      for (i = 0; i < 40; i++) { /* worn dirt patches */
        g.fillStyle = 'rgba(150,110,60,0.5)';
        g.fillRect(rng() * 256, rng() * 256, 10, 6);
      }
    });
  }
  if (kind === 'dark') {
    return canvasTex(T3, 256, 256, function (g) {
      var rng = mulberry32(21);
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      var i;
      for (i = 0; i < 1600; i++) {
        g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.3)';
        g.fillRect(rng() * 256, rng() * 256, 2, 2);
      }
      for (i = 0; i < 10; i++) { /* neon paint flecks */
        g.fillStyle = ['#00f5ff', '#ff2daa', '#ffd21f'][(rng() * 3) | 0];
        g.fillRect(rng() * 256, rng() * 256, 3, 3);
      }
    });
  }
  if (kind === 'concrete') {
    return canvasTex(T3, 256, 256, function (g) {
      var rng = mulberry32(25);
      g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      var i;
      for (i = 0; i < 4; i++) {
        for (var j = 0; j < 4; j++) {
          g.fillStyle = (i + j) % 2 ? '#b0b0b8' : '#c0c0c8';
          g.fillRect(j * 64 + 2, i * 64 + 2, 60, 60);
        }
      }
      g.fillStyle = 'rgba(60,60,80,0.5)';
      for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
      for (i = 0; i < 120; i++) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(rng() * 256, rng() * 256, 3, 2); }
    });
  }
  /* plaza / lavender: tile grid like the V6 plaza texture */
  return canvasTex(T3, 256, 256, function (g) {
    var rng = mulberry32(19);
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 4; j++) {
        var diamond = (i + j) % 2 === 0;
        g.fillStyle = diamond ? shadeHex(base, 1.08) : shadeHex(base, 0.92);
        g.fillRect(j * 64 + 2, i * 64 + 2, 60, 60);
        g.fillStyle = diamond ? '#ff9ecf' : '#8a6ab0';
        g.fillRect(j * 64 + 28, i * 64 + 28, 8, 8);
      }
    }
    g.fillStyle = 'rgba(60,40,80,0.55)';
    for (i = 0; i <= 4; i++) { g.fillRect(i * 64 - 1, 0, 2, 256); g.fillRect(0, i * 64 - 1, 256, 2); }
    for (i = 0; i < 40; i++) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(rng() * 256, rng() * 256, 3, 2); }
  });
}
/* Asphalt with a dashed centre line running along V (N-S roads). The
   E-W roads reuse it with texture.rotation = PI/2. */
function roadTexture(T3) {
  return canvasTex(T3, 256, 256, function (g) {
    var rng = mulberry32(41);
    g.fillStyle = '#2a2a38'; g.fillRect(0, 0, 256, 256);
    var i;
    for (i = 0; i < 1800; i++) {
      g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.25)';
      g.fillRect(rng() * 256, rng() * 256, 2, 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(52, 0, 44, 256); g.fillRect(160, 0, 44, 256);
    /* centre dash: one 3 m dash per 8 m tile (96px of 256), 5 m gap */
    g.fillStyle = '#f4f4f4';
    g.fillRect(124, 64, 8, 96);
  });
}
/* Sidewalk tile strip. */
function sidewalkTexture(T3, rx, ry) {
  return canvasTex(T3, 256, 256, function (g) {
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
/* Zebra crossing: white bars both ways (one plane covers the whole
   20x20 intersection, so pedestrians cross in either direction). */
function zebraTexture(T3) {
  return canvasTex(T3, 256, 256, function (g) {
    g.fillStyle = '#2a2a38'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#f4f4f4';
    var i;
    for (i = 0; i < 6; i++) { g.fillRect(8 + i * 42, 16, 22, 224); g.fillRect(16, 8 + i * 42, 224, 22); }
  });
}
/* Checkered flag / gantry beam. */
function checkeredTexture(T3) {
  return canvasTex(T3, 128, 64, function (g) {
    var i, j;
    for (i = 0; i < 4; i++) {
      for (j = 0; j < 8; j++) {
        g.fillStyle = (i + j) % 2 ? '#111111' : '#ffffff';
        g.fillRect(j * 16, i * 16, 16, 16);
      }
    }
  });
}
/* Neon sign text — the V6 signTexture() pattern (glow + white core).
   Long names get a smaller font so they fit the 512x96 canvas. */
function signTexture(T3, text, color) {
  if (!hasCanvas()) return null;
  var cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
  var g = cv.getContext('2d');
  g.clearRect(0, 0, 512, 96);
  g.font = '900 ' + (text.length > 12 ? 44 : 56) + 'px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 22;
  g.fillStyle = color;
  g.fillText(text, 256, 50);
  g.shadowBlur = 0; g.fillStyle = '#ffffff';
  g.fillText(text, 256, 50);
  var tex = new T3.CanvasTexture(cv);
  tex.colorSpace = T3.SRGBColorSpace;
  return tex;
}
/* Striped awning cloth. */
function awningTexture(T3, c1, c2) {
  return canvasTex(T3, 128, 64, function (g) {
    var i;
    for (i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(i * 16, 0, 16, 64); }
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 56, 128, 8);
  });
}

/* ---- shared materials + geometries (mesh budget: share everything
   that repeats; see NOTES.md for the count) ---- */
function makeCaches(T3) {
  var facadeCache = {};
  var matCache = {};
  var geoCache = {};
  function mat(color, rough, extra) {
    var key = color + '|' + (rough == null ? 0.9 : rough) + '|' + (extra || '');
    if (!matCache[key]) {
      var o = { color: color, roughness: rough == null ? 0.9 : rough, metalness: 0.05 };
      if (extra === 'basic') o = { color: color };
      if (extra === 'glow') o = { color: color, emissive: color, emissiveIntensity: 1.4, roughness: 0.3 };
      var m = extra === 'basic'
        ? new T3.MeshBasicMaterial(o)
        : new T3.MeshStandardMaterial(o); /* 'glow' needs Standard for emissive */
      matCache[key] = m;
    }
    return matCache[key];
  }
  function facadeMat(b) {
    var rx = Math.max(1, Math.round(b.w / 8)), ry = Math.max(1, Math.round(b.h / 8));
    var key = b.style + '|' + b.color + '|' + rx + 'x' + ry;
    if (!facadeCache[key]) {
      var tex = facadeTexture(T3, b.style, b.color);
      var m;
      if (tex) {
        tex.wrapS = T3.RepeatWrapping; tex.wrapT = T3.RepeatWrapping;
        tex.repeat.set(rx, ry);
        m = new T3.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.05 });
      } else {
        m = new T3.MeshStandardMaterial({ color: b.color, roughness: 0.85, metalness: 0.05 });
      }
      facadeCache[key] = m;
    }
    return facadeCache[key];
  }
  function boxGeo(w, h, d) {
    var key = 'b' + w + 'x' + h + 'x' + d;
    if (!geoCache[key]) geoCache[key] = new T3.BoxGeometry(w, h, d);
    return geoCache[key];
  }
  function planeGeo(w, h) {
    var key = 'p' + w + 'x' + h;
    if (!geoCache[key]) geoCache[key] = new T3.PlaneGeometry(w, h);
    return geoCache[key];
  }
  function cylGeo(rt, rb, h, seg) {
    var key = 'c' + rt + 'x' + rb + 'x' + h + 'x' + (seg || 10);
    if (!geoCache[key]) geoCache[key] = new T3.CylinderGeometry(rt, rb, h, seg || 10);
    return geoCache[key];
  }
  function coneGeo(r, h, seg) {
    var key = 'k' + r + 'x' + h + 'x' + (seg || 12);
    if (!geoCache[key]) geoCache[key] = new T3.ConeGeometry(r, h, seg || 12);
    return geoCache[key];
  }
  function sphereGeo(r, seg) {
    var key = 's' + r + 'x' + (seg || 12);
    if (!geoCache[key]) geoCache[key] = new T3.SphereGeometry(r, seg || 12, Math.max(6, (seg || 12) - 4));
    return geoCache[key];
  }
  return { mat: mat, facadeMat: facadeMat, boxGeo: boxGeo, planeGeo: planeGeo, cylGeo: cylGeo, coneGeo: coneGeo, sphereGeo: sphereGeo };
}

/* Roof materials (2026-12-19). Membrane for flat roofs, asphalt
   shingles in the house's own colour for pitched ones — both at real
   scale, because Jerica climbs and flies over all of them. */
var _membraneTex = null, _membraneMats = {}, _shingleMats = {};
function membraneMat(T3, w, d) {
  var key = Math.round(w) + 'x' + Math.round(d);
  if (_membraneMats[key]) return _membraneMats[key];
  if (!_membraneTex) _membraneTex = canvasTex(T3, 256, 256, function (g) {
    var rng = mulberry32(51), i;
    g.fillStyle = '#63605c'; g.fillRect(0, 0, 256, 256);
    for (i = 0; i < 4; i++) { g.fillStyle = ['#68645e','#5e5b57','#6c6862','#605d59'][i]; g.fillRect(0, i*64, 256, 64); }
    for (i = 0; i < 6600; i++) { var t = rng();
      g.fillStyle = t<0.34?'rgba(196,188,172,0.5)':t<0.7?'rgba(70,66,60,0.55)':'rgba(140,132,118,0.45)';
      g.fillRect(rng()*256, rng()*256, 1+rng()*2.2, 1+rng()*1.8); }
    for (i = 0; i < 16; i++) { g.fillStyle = i%2?'rgba(38,36,32,0.18)':'rgba(96,88,70,0.16)';
      g.beginPath(); g.ellipse(rng()*256,rng()*256,12+rng()*40,8+rng()*20,rng()*3,0,7); g.fill(); }
    for (i = 0; i <= 4; i++) { g.fillStyle='rgba(30,28,26,0.75)'; g.fillRect(0,i*64-1,256,2);
      g.fillStyle='rgba(210,202,188,0.28)'; g.fillRect(0,i*64+1,256,3);
      g.fillStyle='rgba(40,38,34,0.30)'; g.fillRect(0,i*64+4,256,6); }
  });
  if (!_membraneTex) return new T3.MeshStandardMaterial({ color: '#63605c', roughness: 0.96 });
  var tex = _membraneTex.clone(); tex.needsUpdate = true;
  tex.wrapS = tex.wrapT = T3.RepeatWrapping;
  tex.repeat.set(Math.max(1, w/6), Math.max(1, d/6));
  _membraneMats[key] = new T3.MeshStandardMaterial({ map: tex, roughness: 0.96 });
  return _membraneMats[key];
}
function shingleMat(T3, base) {
  if (_shingleMats[base]) return _shingleMats[base];
  var tex = canvasTex(T3, 256, 256, function (g) {
    var rng = mulberry32(83), row, col, i;
    g.fillStyle = base; g.fillRect(0, 0, 256, 256);
    var rh = 32, sw = 42;
    for (row = 0; row < 8; row++) {
      var off = row % 2 ? sw/2 : 0;
      for (col = -1; col < 7; col++) {
        var x = col*sw + off, y = row*rh;
        g.fillStyle = shadeHex(base, 0.86 + rng()*0.3);
        g.fillRect(x+1, y, sw-2, rh-3);
        g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(x+1, y, sw-2, 3);
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, y+rh-4, sw, 4);
        g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x, y, 2, rh);
      }
    }
    for (i = 0; i < 4200; i++) { var t = rng();
      g.fillStyle = t<0.4?'rgba(230,222,208,0.35)':'rgba(20,16,14,0.35)';
      g.fillRect(rng()*256, rng()*256, 1.6, 1.4); }
  });
  if (tex) { tex.wrapS = tex.wrapT = T3.RepeatWrapping; tex.repeat.set(3, 2); }
  _shingleMats[base] = tex ? new T3.MeshStandardMaterial({ map: tex, roughness: 0.95 })
                           : new T3.MeshStandardMaterial({ color: base, roughness: 0.95 });
  return _shingleMats[base];
}

/* ---- mesh construction ---- */
export function buildDistrictMeshes(scene, T3) {
  T3 = T3 || THREE;
  var group = new T3.Group(); group.name = 'districts';
  var C = makeCaches(T3);
  var meshCount = 0, treeKit = null;
  function add(mesh) { group.add(mesh); meshCount++; return mesh; }
  function flat(w, d, x, z, y, material) {
    var m = new T3.Mesh(new T3.PlaneGeometry(w, d), material);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true;
    return add(m);
  }

  /* --- base ground aprons: the V6 ground plane is 480x480 (|x|,|z| <=
     240); the city needs x -310..310, z -510..310. These four strips
     cover the ring OUTSIDE the V6 plane (2 m overlap so no seam shows)
     and sit at y=0.005, below every district slab and road. --- */
  var apronMat = new T3.MeshStandardMaterial({ color: '#6fae62', roughness: 1, metalness: 0 });
  flat(624, 272, 0, -376, 0.005, apronMat);   /* north: z -512..-240 */
  flat(624, 72, 0, 276, 0.005, apronMat);     /* south: z 240..312 */
  flat(72, 480, -276, 0, 0.005, apronMat);    /* west:  x -312..-240 */
  flat(72, 480, 276, 0, 0.005, apronMat);     /* east:  x 240..312 */

  /* --- district ground slabs (180x180, themed) --- */
  DISTRICTS.forEach(function (dist) {
    if (dist.existing) return;
    var tex = groundTexture(T3, dist.groundKind, dist.ground);
    var m;
    if (tex) {
      tex.wrapS = T3.RepeatWrapping; tex.wrapT = T3.RepeatWrapping;
      tex.repeat.set(22, 22);
      m = new T3.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
    } else {
      m = new T3.MeshStandardMaterial({ color: dist.ground, roughness: 1, metalness: 0 });
    }
    flat(180, 180, dist.cx, dist.cz, 0.01, m).name = 'ground-' + dist.id;
  });

  /* --- roads: asphalt with dashed centre lines (texture repeat along
     the road length), sidewalks both sides. N-S asphalt y=0.02, E-W
     y=0.024 so the crossing overlaps never z-fight; sidewalks 0.015
     (N-S) / 0.017 (E-W) for the same reason. --- */
  var roadTex = roadTexture(T3);
  function roadMat(ew) {
    if (!roadTex) return C.mat('#2a2a38', 1);
    var t = roadTex.clone();
    t.needsUpdate = true;
    if (ew) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; }
    t.wrapS = T3.RepeatWrapping; t.wrapT = T3.RepeatWrapping;
    t.repeat.set(1, ew ? ROADS.ewLen / 8 : ROADS.nsLen / 8);
    return new T3.MeshStandardMaterial({ map: t, roughness: 1, metalness: 0 });
  }
  var nsRoadMat = roadMat(false), ewRoadMat = roadMat(true);
  var walkTex = sidewalkTexture(T3, 1, 1);
  function walkMat(rx, ry) {
    if (!walkTex) return C.mat('#b9a8cc', 1);
    var t = walkTex.clone(); t.needsUpdate = true;
    t.wrapS = T3.RepeatWrapping; t.wrapT = T3.RepeatWrapping;
    t.repeat.set(rx, ry);
    return new T3.MeshStandardMaterial({ map: t, roughness: 1, metalness: 0 });
  }
  ROADS.ns.forEach(function (r) {
    flat(20, ROADS.nsLen, r.x, ROADS.nsCentreZ, 0.02, nsRoadMat).name = 'road-ns-' + r.x;
    flat(5, ROADS.nsLen, r.x - 12.5, ROADS.nsCentreZ, 0.015, walkMat(1, 100)).name = 'walk-ns-' + r.x + 'w';
    flat(5, ROADS.nsLen, r.x + 12.5, ROADS.nsCentreZ, 0.015, walkMat(1, 100)).name = 'walk-ns-' + r.x + 'e';
  });
  ROADS.ew.forEach(function (r) {
    flat(ROADS.ewLen, 20, ROADS.ewCentreX, r.z, 0.024, ewRoadMat).name = 'road-ew-' + r.z;
    flat(ROADS.ewLen, 5, ROADS.ewCentreX, r.z - 12.5, 0.017, walkMat(100, 1)).name = 'walk-ew-' + r.z + 'n';
    flat(ROADS.ewLen, 5, ROADS.ewCentreX, r.z + 12.5, 0.017, walkMat(100, 1)).name = 'walk-ew-' + r.z + 's';
  });
  /* --- pedestrian crossings at every avenue intersection --- */
  var zebTex = zebraTexture(T3);
  var zebMat = zebTex
    ? new T3.MeshStandardMaterial({ map: zebTex, roughness: 1, metalness: 0 })
    : C.mat('#888888', 1);
  ROADS.crossings.forEach(function (c) {
    flat(20, 20, c.x, c.z, 0.03, zebMat).name = 'crossing-' + c.x + '-' + c.z;
  });
  /* --- street-sign posts (avenue names, V6 signTexture pattern) --- */
  var postMat = C.mat('#2a2438', 0.9);
  function avenueName(axis, at) {
    var found = null;
    AVENUES.forEach(function (a) { if (a.axis === axis && a.at === at) found = a.name; });
    return found;
  }
  ROADS.crossings.forEach(function (c) {
    var px = c.x + 11, pz = c.z + 11; /* sidewalk corner */
    var post = new T3.Mesh(C.cylGeo(0.12, 0.12, 3, 8), postMat);
    post.position.set(px, 1.5, pz); add(post);
    var nsName = avenueName('x', c.x), ewName = avenueName('z', c.z);
    [[nsName, Math.PI / 2, '#ffd21f'], [ewName, 0, '#7fd4ff']].forEach(function (spec, i) {
      if (!spec[0]) return;
      var tex = signTexture(T3, spec[0], spec[2]);
      var sm = tex
        ? new T3.MeshBasicMaterial({ map: tex, transparent: true, fog: false })
        : C.mat(spec[2], 0.8, 'basic');
      var plate = new T3.Mesh(C.planeGeo(4.4, 0.85), sm);
      plate.position.set(px, 2.6 + i * 0.05, pz);
      plate.rotation.y = spec[1];
      plate.name = 'sign-' + spec[0].toLowerCase().replace(/[^a-z]+/g, '-');
      add(plate);
    });
  });

  /* --- buildings + props, one district at a time --- */
  var awnPink = awningTexture(T3, '#ff5da2', '#ffffff');
  var awnBlue = awningTexture(T3, '#7fd4ff', '#ffffff');
  var checkTex = checkeredTexture(T3);
  var signCache = {};
  function signMat(dist, text, i) {
    var color = dist.theme === 'neon' ? (i % 2 ? '#ff2daa' : '#00f5ff') : dist.signColor;
    var key = text + '|' + color;
    if (!signCache[key]) {
      var tex = signTexture(T3, text, color);
      signCache[key] = tex
        ? new T3.MeshBasicMaterial({ map: tex, transparent: true, fog: false })
        : C.mat(color, 0.8, 'basic');
    }
    return signCache[key];
  }
  DISTRICTS.forEach(function (dist) {
    if (dist.existing) return;
    var bi = 0;
    dist.buildings.forEach(function (b) {
      bi++;
      var x = dist.cx + b.dx, z = dist.cz + b.dz;
      var box = new T3.Mesh(C.boxGeo(b.w, b.h, b.d), C.facadeMat(b));
      box.position.set(x, b.h / 2, z);
      box.castShadow = true; box.receiveShadow = true;
      box.name = 'building-' + dist.id + '-' + b.sign.toLowerCase().replace(/[^a-z]+/g, '-');
      add(box);
      /* roof cap (trim) */
      var cap = new T3.Mesh(C.boxGeo(b.w + 0.6, 0.5, b.d + 0.6), C.mat(shadeHex(b.color, 0.55), 0.8));
      cap.position.set(x, b.h + 0.25, z); add(cap);
      if (b.style !== 'house') {
        /* membrane roof + HVAC: these were bare slabs seen from the air */
        var rp = new T3.Mesh(new T3.PlaneGeometry(b.w - 0.2, b.d - 0.2), membraneMat(T3, b.w, b.d));
        rp.rotation.x = -Math.PI / 2; rp.position.set(x, b.h + 0.515, z);
        rp.receiveShadow = true; add(rp);
        var rseed = Math.abs(Math.round(x * 17 + z * 29)) + 3;
        var rr2 = mulberry32(rseed);
        for (var hi = 0; hi < 2 + Math.floor(rr2() * 2); hi++) {
          var hw2 = 1.4 + rr2() * 2, hd2 = 1.2 + rr2() * 1.6;
          var hx2 = x + (rr2() - 0.5) * Math.max(1, b.w - hw2 - 2.4);
          var hz2 = z + (rr2() - 0.5) * Math.max(1, b.d - hd2 - 2.4);
          var hu = new T3.Mesh(C.boxGeo(Math.round(hw2*2)/2, 1.05, Math.round(hd2*2)/2),
            new T3.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.55, metalness: 0.55 }));
          hu.position.set(hx2, b.h + 1.04, hz2); hu.castShadow = true; add(hu);
          var hfr = Math.min(hw2, hd2) * 0.34;
          var hc = new T3.Mesh(new T3.CylinderGeometry(hfr + 0.08, hfr + 0.08, 0.2, 12),
            new T3.MeshStandardMaterial({ color: '#6e747c', roughness: 0.5, metalness: 0.6 }));
          hc.position.set(hx2, b.h + 1.66, hz2); add(hc);
          var hg = new T3.Mesh(new T3.CylinderGeometry(hfr, hfr, 0.05, 12),
            new T3.MeshStandardMaterial({ color: '#24262c', roughness: 0.9 }));
          hg.position.set(hx2, b.h + 1.78, hz2); add(hg);
        }
      }
      if (b.style === 'house') {
        /* pitched pyramid roof */
        var roof = new T3.Mesh(C.coneGeo(Math.max(b.w, b.d) * 0.72, 3, 4), shingleMat(T3, shadeHex(b.color, 0.62)));
        roof.position.set(x, b.h + 0.5 + 1.5, z); roof.rotation.y = Math.PI / 4;
        roof.castShadow = true; add(roof);
      } else if (b.h >= 18) {
        /* roof setback, inside the footprint (V6 pattern) */
        var set = new T3.Mesh(C.boxGeo(b.w * 0.62, 2.2, b.d * 0.62), C.facadeMat(b));
        set.position.set(x, b.h + 1.1, z); set.castShadow = true; add(set);
      } else {
        /* striped awning over the south ground floor (V6 pattern) */
        var awTex = (b.color === '#7fd4ff' || b.color === '#9fd4ff') ? awnBlue : awnPink;
        var awMat = awTex
          ? new T3.MeshStandardMaterial({ map: awTex, roughness: 0.85 })
          : C.mat('#ff5da2', 0.85);
        var aw = new T3.Mesh(C.boxGeo(Math.min(b.w * 0.55, 9), 0.1, 1.5), awMat);
        aw.position.set(x, 3.4, z + b.d / 2 + 0.7); aw.rotation.x = 0.45; aw.castShadow = true;
        add(aw);
      }
      /* neon sign on the south face (V6: the default camera sees south
         faces; players approaching from any side still read it up close) */
      var sign = new T3.Mesh(
        C.planeGeo(Math.min(b.w * 0.9, 14), 2.6),
        signMat(dist, b.sign, bi));
      sign.position.set(x, Math.min(b.h - 2.5, 9), z + b.d / 2 + 0.15);
      sign.name = 'sign-' + dist.id + '-' + b.sign.toLowerCase().replace(/[^a-z]+/g, '-');
      add(sign);
    });
    /* --- theme props --- */
    dist.props.forEach(function (p) {
      var x = dist.cx + p.dx, z = dist.cz + p.dz;
      var trunk = C.mat('#6a4a3a', 1), leaf = C.mat('#3a8a3a', 1), pineLeaf = C.mat('#2a6a3a', 1);
      function propMesh(geo, material, px, py, pz, ry) {
        var m = new T3.Mesh(geo, material);
        m.position.set(px, py, pz);
        if (ry) m.rotation.y = ry;
        m.castShadow = true;
        return add(m);
      }
      if (p.kind === 'tree' || p.kind === 'pine' || p.kind === 'palm') {
        /* 2026-12-19: district trees were a smooth sphere (or a cone,
           or a squashed sphere for palms) on a plain cylinder, all the
           same size in every district. Shared species geometry now,
           varied by position so a row never repeats, blossom mixed
           through the residential districts. */
        if (!treeKit) treeKit = createTreeKit(T3);
        var seed = Math.abs(Math.round(x * 13 + z * 7));
        var kind = p.kind === 'pine' ? 'pine' : p.kind === 'palm' ? 'elm'
          : ['oak', 'ornamental', 'elm', 'oak'][seed % 4];
        var matName = kind === 'pine' ? 'pine'
          : kind === 'ornamental' && seed % 3 !== 0 ? 'blossom'
          : seed % 2 ? 'leaf' : 'leaf2';
        var tree = treeKit.tree(kind, matName, 0.9 + (seed % 9) * 0.07);
        tree.position.set(x, 0, z); tree.rotation.y = seed * 0.83;
        group.add(tree); meshCount += 2;
        var pit = new T3.Mesh(new T3.CircleGeometry(1.3, 14),
          new T3.MeshStandardMaterial({ color: '#3d2c1e', roughness: 1 }));
        pit.rotation.x = -Math.PI / 2; pit.position.set(x, 0.03, z);
        pit.receiveShadow = true; add(pit);
      } else if (p.kind === 'umbrella') {
        propMesh(C.cylGeo(0.07, 0.07, 2.2, 6), postMat, x, 1.1, z);
        propMesh(C.coneGeo(1.7, 0.9, 10), C.mat(p.color || '#ff5da2', 0.9), x, 2.6, z);
      } else if (p.kind === 'boardwalk') {
        var bw = new T3.Mesh(new T3.PlaneGeometry(8, 160),
          new T3.MeshStandardMaterial({ color: '#b08a5a', roughness: 1 }));
        bw.rotation.x = -Math.PI / 2; bw.position.set(x, 0.012, z); bw.receiveShadow = true;
        add(bw);
      } else if (p.kind === 'lifeguard') {
        [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(function (o) {
          propMesh(C.boxGeo(0.25, 5, 0.25), C.mat('#ffffff', 0.9), x + o[0], 2.5, z + o[1]);
        });
        propMesh(C.boxGeo(4.4, 2.2, 4.4), C.mat('#ff5da2', 0.85), x, 6.1, z);
        propMesh(C.boxGeo(4.8, 0.3, 4.8), C.mat('#e33e3e', 0.85), x, 7.35, z);
      } else if (p.kind === 'grandstand') {
        propMesh(C.boxGeo(44, 4, 5), C.mat('#c9c9d4', 0.9), x, 2, z - 4.5);
        propMesh(C.boxGeo(44, 4, 5), C.mat('#b0b0bc', 0.9), x, 6, z);
        propMesh(C.boxGeo(44, 4, 5), C.mat('#9a9aa8', 0.9), x, 10, z + 4.5);
      } else if (p.kind === 'gantry') {
        propMesh(C.boxGeo(0.5, 5, 0.5), postMat, x - 4, 2.5, z);
        propMesh(C.boxGeo(0.5, 5, 0.5), postMat, x + 4, 2.5, z);
        var beamMat = checkTex
          ? new T3.MeshStandardMaterial({ map: checkTex, roughness: 0.8 })
          : C.mat('#111111', 0.8);
        propMesh(C.boxGeo(8.5, 1, 0.6), beamMat, x, 5.2, z);
      } else if (p.kind === 'flag') {
        var fy = p.y != null ? p.y : 3;
        propMesh(C.cylGeo(0.06, 0.06, 3, 6), postMat, x, fy, z);
        var fl = new T3.Mesh(C.planeGeo(1.6, 1),
          checkTex && (p.color === '#ffffff' || p.color === '#111111')
            ? new T3.MeshStandardMaterial({ map: checkTex, roughness: 0.8, side: T3.DoubleSide })
            : new T3.MeshStandardMaterial({ color: p.color || '#ffd21f', roughness: 0.8, side: T3.DoubleSide }));
        fl.position.set(x + 0.85, fy + 1, z); add(fl);
      } else if (p.kind === 'platform') {
        propMesh(C.boxGeo(p.w, 1, p.d), C.mat('#c9c9d4', 0.9), x, 0.5, z);
      } else if (p.kind === 'train') {
        propMesh(C.boxGeo(p.w, 3, p.d), C.mat(p.color || '#e33e3e', 0.6), x, 1.5, z);
      } else if (p.kind === 'track') {
        var tr = new T3.Mesh(new T3.PlaneGeometry(p.w, p.d), C.mat('#3a3a44', 1));
        tr.rotation.x = -Math.PI / 2; tr.position.set(x, 0.012, z); tr.receiveShadow = true;
        add(tr);
      } else if (p.kind === 'pond') {
        var pond = new T3.Mesh(new T3.CircleGeometry(14, 24),
          new T3.MeshStandardMaterial({ color: '#4aa8e0', roughness: 0.25, metalness: 0.1 }));
        pond.rotation.x = -Math.PI / 2; pond.scale.y = 0.72;
        pond.position.set(x, 0.012, z); pond.receiveShadow = true;
        add(pond);
      } else if (p.kind === 'fountain') {
        propMesh(C.cylGeo(1.4, 1.6, 0.8, 12), C.mat('#c9c9d4', 0.7), x, 0.4, z);
        propMesh(C.cylGeo(0.3, 0.3, 1.2, 8), C.mat('#7fd4ff', 0.5), x, 1.2, z);
      } else if (p.kind === 'slide') {
        var sl = new T3.Mesh(C.boxGeo(1.2, 0.2, 5), C.mat('#ff5da2', 0.6));
        sl.position.set(x, 1.4, z); sl.rotation.x = -0.5; sl.castShadow = true;
        add(sl);
      } else if (p.kind === 'swings') {
        propMesh(C.boxGeo(0.2, 2.6, 0.2), postMat, x - 1.8, 1.3, z);
        propMesh(C.boxGeo(0.2, 2.6, 0.2), postMat, x + 1.8, 1.3, z);
        propMesh(C.boxGeo(3.8, 0.2, 0.2), postMat, x, 2.6, z);
      } else if (p.kind === 'rock') {
        propMesh(C.coneGeo(1.8, 2.4, 7), C.mat('#7a6a5a', 1), x, 1.2, z);
      } else if (p.kind === 'peak') {
        propMesh(C.coneGeo(18, 30, 16), C.mat('#8a8a96', 1), x, 15, z);
        propMesh(C.coneGeo(6, 9, 16), C.mat('#ffffff', 0.9), x, 26, z);
      } else if (p.kind === 'spire') {
        propMesh(C.cylGeo(2.5, 2.8, 30, 12), C.mat('#d8c8f0', 0.85), x, 15, z);
        propMesh(C.coneGeo(3.2, 8, 12), C.mat('#7b2fbe', 0.8), x, 34, z);
      } else if (p.kind === 'wall') {
        propMesh(C.boxGeo(p.w, 2, p.d), C.mat('#c9b8d6', 0.9), x, 1, z);
      } else if (p.kind === 'stall') {
        propMesh(C.boxGeo(4, 2.2, 3), C.mat('#ffffff', 0.9), x, 1.1, z);
        var stTex = awningTexture(T3, p.color || '#ff5da2', '#ffffff');
        var stMat = stTex
          ? new T3.MeshStandardMaterial({ map: stTex, roughness: 0.85 })
          : C.mat(p.color || '#ff5da2', 0.85);
        var stAw = new T3.Mesh(C.boxGeo(4.4, 0.1, 3.4), stMat);
        stAw.position.set(x, 2.4, z); stAw.castShadow = true; add(stAw);
      } else if (p.kind === 'neonpost') {
        propMesh(C.cylGeo(0.12, 0.12, 3.4, 8), postMat, x, 1.7, z);
        propMesh(C.boxGeo(0.7, 0.7, 0.7), C.mat(p.color || '#00f5ff', 0.3, 'glow'), x, 3.7, z);
      } else if (p.kind === 'hedge') {
        propMesh(C.boxGeo(p.w, 1, p.d), C.mat('#3a7a3a', 1), x, 0.5, z);
      } else if (p.kind === 'dome') {
        var dm = new T3.Mesh(new T3.SphereGeometry(6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
          new T3.MeshStandardMaterial({ color: '#9fd4ff', roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.55 }));
        dm.position.set(x, p.y != null ? p.y : 10, z); dm.castShadow = true;
        add(dm);
      } else if (p.kind === 'sculpture') {
        propMesh(C.boxGeo(2, 1, 2), C.mat('#c9c9d4', 0.9), x, 0.5, z);
        var tor = new T3.Mesh(new T3.TorusGeometry(2.2, 0.45, 8, 20), C.mat('#ff5da2', 0.4));
        tor.position.set(x, 3.4, z); tor.castShadow = true; add(tor);
      } else if (p.kind === 'mural') {
        var mu = new T3.Mesh(C.planeGeo(p.w, 4),
          new T3.MeshStandardMaterial({ color: p.color || '#ff5da2', roughness: 0.8 }));
        mu.position.set(x, p.y != null ? p.y : 5, z); add(mu);
      }
    });
  });

  if (scene) scene.add(group);
  return { group: group, meshes: meshCount, colliders: districtColliders() };
}

var S = null; /* module state from init() */

/* P3-06 contract: init(ctx) never throws, fails soft with console.warn.
   Adds the district group to ctx.G.scene. The coordinator merges
   districtColliders() into G.colliders (see header). */
export function init(ctx) {
  try {
    var T3 = (ctx && ctx.THREE) || THREE;
    var scene = ctx && ctx.G && ctx.G.scene;
    if (!scene) {
      if (typeof console !== 'undefined') console.warn('[districts] no scene in ctx; skipping');
      return null;
    }
    S = buildDistrictMeshes(scene, T3);
    return S;
  } catch (e) {
    if (typeof console !== 'undefined') console.warn('[districts] init failed: ' + (e && e.message ? e.message : e));
    return null;
  }
}

/* Nothing animates in this module (static city). Kept for the contract. */
export function update(dt, t) { /* no-op: no per-frame allocation */ }
