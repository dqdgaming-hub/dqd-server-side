/**
 * DQD café floor plan (metres). Change numbers here to match exact measurements — the 3D scene, the 2D
 * fallback plan and the camera presets all read from this file.
 *
 *   x → right, z → towards the entrance (bottom of the blueprint).  Origin = centre of the floor.
 *
 *   ┌──────────────────────────────────────────────┐  back wall
 *   │ PS5 ZONE (3 stations) │   KITCHEN    │        │
 *   │                       │──────────────│  POOL  │
 *   ├─    ──────┐           │  ( COUNTER ) │  TABLE │   (the theatre's door is opposite PS5 station 1)
 *   │ STREAMING │           │              │        │
 *   │  THEATRE  │                                   │
 *   └──────────────────────[ ENTRANCE ]─────────────┘
 */
export const FLOOR = { width: 16, depth: 11, wallHeight: 2.8, lowWall: 1.05 };
const W = FLOOR.width / 2;
const D = FLOOR.depth / 2;

export const ZONES = {
  ps5: { label: "PS5 Gaming Zone", x0: -W, x1: -2.6, z0: -D, z1: -0.4 },
  theatre: { label: "Streaming Theatre", x0: -W, x1: -2.6, z0: 0.4, z1: D },
  counter: { label: "Counter & Kitchen", x0: -1.8, x1: 2.4, z0: -D, z1: 2.2 },
  pool: { label: "Pool / Snooker", x0: 3.2, x1: W, z0: -4.2, z1: 3.6 },
  entrance: { label: "Entrance", x0: -1.2, x1: 1.2, z0: 4.4, z1: D },
};

/** Where each live station sits on the floor (matched to LiveStation.code from the API). */
export const STATIONS = {
  "PS5-01": { x: -7.05, z: -4.0, zone: "ps5", label: { y: 2.25 } },
  "PS5-02": { x: -5.25, z: -4.0, zone: "ps5", label: { y: 2.25 } },
  "PS5-03": { x: -3.45, z: -4.0, zone: "ps5", label: { y: 2.25 } },
  "STREAM-01": { x: -5.2, z: 2.95, zone: "theatre", label: { y: 2.5 } },
  "POOL-01": { x: 5.6, z: -0.2, zone: "pool", label: { y: 2.0 } },
  "COUNTER-01": { x: 0.3, z: 0.7, zone: "counter", label: { y: 1.9 } },
  "KITCHEN-01": { x: 0.3, z: -4.1, zone: "counter", label: { y: 2.6 } },
};

/**
 * Views from above.  `box` = the part of the floor that fills the picture [x0, x1, z0, z1], `turn` = from which side
 * (degrees, 0 = from the street, 90 = from the pool table's wall), `tilt` = how steeply it looks down (90 = straight
 * down).  Phones get their own numbers where the narrow picture needs them.
 */
export const VIEWS = {
  overview: { label: "Overview", turn: 22, tilt: 43, box: [-9.4, 9.6, -6, 11], phone: { turn: 14, tilt: 55, box: [-8.5, 8.5, -5.8, 11.4] } },
  ps5: { label: "PS5 zone", turn: 10, tilt: 42, box: [-8, -2.6, -5.5, -1.9] },
  theatre: { label: "Theatre", turn: -42, tilt: 46, box: [-7.8, -2.6, 0.6, 5.5] }, // from behind the seats, towards the screen
  counter: { label: "Counter", turn: 26, tilt: 34, box: [-2.1, 2.7, -2.4, 3] },
  pool: { label: "Pool", turn: -36, tilt: 42, box: [3.9, 7.8, -2.4, 2.2] },
  entrance: { label: "Entrance", turn: 12, tilt: 20, box: [-3.6, 5.6, 4.6, 8.6] },
  top: { label: "From above", turn: 0, tilt: 90, box: [-8.4, 8.4, -5.9, 9.2] },
};

export const ZONE_FILTERS = [
  { key: "all", label: "All" },
  { key: "available", label: "Free now" },
  { key: "ps5", label: "PS5" },
  { key: "stream", label: "Theatre" },
  { key: "pool", label: "Pool" },
];

/**
 * Where people without a seat can walk (metres, [x, z]): the public floor only — never inside the streaming theatre,
 * the kitchen or behind the counter. A small waypoint map: they wander from point to point, sometimes stop to hang
 * out, and some go out through the entrance (the doors open for them) to the carrom corner and back.
 */
/** Fixtures outside the kitchen's right wall: a wash basin for customers and the drinks fridge. */
export const FIXTURES = {
  fridge: { x: 2.81, z: -3.45 },      // against the kitchen side wall, front facing right (+x, towards the pool table)
  washBasin: { x: 2.95, z: -5.45 },   // against the back wall in a tiled surround, facing the café (+z)
};

export const WALK = {
  nodes: {
    p1: [-7.0, -1.7], p2: [-5.2, -1.7], p3: [-3.4, -1.7],          // PS5 zone, in front of the sofas
    a1: [-2.2, -1.6], l1: [-2.15, 0.7],                               // aisle past the PS5 zone, left of the counter
    f1: [-1.9, 3.2], f2: [0.3, 3.45], f3: [2.6, 3.2],                // in front of the counter stools
    r1: [2.8, 0.7],                                                   // right of the counter
    v1: [3.45, -4.35],                                                // wash basin + drinks fridge
    q0: [3.7, 0.7], q1: [3.75, -2.45], q2: [3.7, 2.55], q3: [7.4, 2.6], q4: [7.4, -2.6], // round the pool table
    ein: [0, 4.6], door: [0, 5.5], eout: [0, 6.4],                    // entrance (inside, doorway, outside)
    c1: [2.15, 6.3], c2: [5.3, 6.3], c3: [5.3, 8.75], c4: [2.15, 8.75], // carrom corner patio
  },
  edges: [["p1", "p2"], ["p2", "p3"], ["p3", "a1"], ["a1", "l1"], ["l1", "f1"], ["f1", "f2"], ["f2", "f3"], ["f1", "ein"],
    ["f2", "ein"], ["f3", "ein"], ["f3", "r1"], ["r1", "q0"], ["q0", "q1"], ["q1", "v1"], ["q0", "q2"], ["q1", "q4"], ["q2", "q3"], ["q3", "q4"],
    ["ein", "door"], ["door", "eout"], ["eout", "c1"], ["c1", "c2"], ["c2", "c3"], ["c3", "c4"], ["c4", "c1"]],
  hangout: ["p1", "p2", "p3", "l1", "f1", "f2", "f3", "q1", "q2", "q3", "q4", "v1", "c2", "c3", "c4"],
  door: "door",
};
