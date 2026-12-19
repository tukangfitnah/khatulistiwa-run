// Khatulistiwa Run — the archipelago itself.
// Six named islands on a 14 km square of equatorial sea: a volcano with a
// crater lake, a port town with a runway, rice-terrace hills, a lighthouse
// rock, a mangrove delta and a coral atoll. The heightfield is generated
// once from a fixed seed, so every pilot flies the same recognisable coast.

export const WORLD = 14000;            // metres, square
export const SEA = 0;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Island definitions: centre, radius, peak height, character.
export const ISLANDS = [
  { name: "Pulau Api",      x: -2600, z: -2400, r: 2300, peak: 980, kind: "volcano" },
  { name: "Kota Pelabuhan", x:  1500, z:  1900, r: 2600, peak: 150, kind: "port" },
  { name: "Bukit Sawah",    x: -3300, z:  2600, r: 2100, peak: 340, kind: "terraces" },
  { name: "Batu Mercusuar", x:  3600, z: -3100, r:  900, peak: 190, kind: "lighthouse" },
  { name: "Delta Bakau",    x:   300, z: -4200, r: 2000, peak: 60,  kind: "delta" },
  { name: "Atol Karang",    x:  4300, z:   600, r: 1500, peak: 26,  kind: "atoll" },
];

// The runway sits on the port island, heading 090 (east), threshold west.
export const RUNWAY = {
  x: 1500, z: 2650, heading: Math.PI / 2, length: 1500, width: 60, elev: 14,
  name: "RWY 09 · Kota Pelabuhan",
};

const GRID = 220;                       // heightfield samples per side
const heights = new Float32Array(GRID * GRID);
const cell = WORLD / (GRID - 1);

function islandHeight(isl, x, z, noise) {
  const dx = x - isl.x, dz = z - isl.z;
  const d = Math.hypot(dx, dz) / isl.r;
  if (d >= 1.35) return -30;
  let h;
  if (isl.kind === "volcano") {
    // Cone with a crater bowl and a lava-scarred flank.
    const cone = Math.max(0, 1 - d);
    h = isl.peak * Math.pow(cone, 1.35);
    if (d < 0.16) h -= isl.peak * 0.34 * Math.cos((d / 0.16) * Math.PI * 0.5);
    const scar = Math.max(0, Math.sin(Math.atan2(dz, dx) * 3 + 1.2));
    h -= scar * 90 * cone;
  } else if (isl.kind === "atoll") {
    // Ring of sand around a shallow lagoon.
    const ring = Math.exp(-Math.pow((d - 0.78) / 0.16, 2));
    h = isl.peak * ring - 14 * Math.exp(-Math.pow(d / 0.55, 2));
  } else if (isl.kind === "delta") {
    h = isl.peak * Math.max(0, 1 - d * d) ;
    // Braided river channels cut through the mud.
    const chan = Math.abs(Math.sin((x * 0.0016) + Math.sin(z * 0.0011) * 2.4));
    if (chan < 0.14) h = Math.min(h, -4);
  } else {
    h = isl.peak * Math.pow(Math.max(0, 1 - d * d), 1.25);
  }
  // Coastline shelf: land falls away under the sea.
  if (h < 6) h = 6 - (6 - h) * 1.0 - Math.max(0, d - 0.92) * 160;
  return h + noise * Math.min(46, Math.max(0, h) * 0.16);
}

function buildHeights() {
  const rnd = mulberry(20261219);
  // Two octaves of value noise on coarse lattices.
  const lattices = [24, 56].map((n) => {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rnd() * 2 - 1;
    return { n, g };
  });
  const sample = (lat, x, z) => {
    const fx = ((x + WORLD / 2) / WORLD) * (lat.n - 1);
    const fz = ((z + WORLD / 2) / WORLD) * (lat.n - 1);
    const ix = Math.max(0, Math.min(lat.n - 2, Math.floor(fx)));
    const iz = Math.max(0, Math.min(lat.n - 2, Math.floor(fz)));
    const tx = fx - ix, tz = fz - iz;
    const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
    const a = lat.g[iz * lat.n + ix], b = lat.g[iz * lat.n + ix + 1];
    const c = lat.g[(iz + 1) * lat.n + ix], d = lat.g[(iz + 1) * lat.n + ix + 1];
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  };
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const x = -WORLD / 2 + i * cell, z = -WORLD / 2 + j * cell;
      const noise = sample(lattices[0], x, z) * 0.72 + sample(lattices[1], x, z) * 0.28;
      let h = -42; // open sea floor
      for (const isl of ISLANDS) h = Math.max(h, islandHeight(isl, x, z, noise));
      // Flatten the airfield plateau around the runway.
      const rdx = x - RUNWAY.x, rdz = z - RUNWAY.z;
      const along = Math.abs(rdx), across = Math.abs(rdz);
      if (along < 1150 && across < 420) {
        const t = Math.max(along / 1150, across / 420);
        const k = Math.min(1, Math.max(0, (t - 0.55) / 0.45));
        h = RUNWAY.elev * (1 - k) + h * k;
      }
      heights[j * GRID + i] = h;
    }
  }
}
buildHeights();

export function groundHeight(x, z) {
  const fx = (x + WORLD / 2) / cell, fz = (z + WORLD / 2) / cell;
  const ix = Math.max(0, Math.min(GRID - 2, Math.floor(fx)));
  const iz = Math.max(0, Math.min(GRID - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - ix)), tz = Math.max(0, Math.min(1, fz - iz));
  const a = heights[iz * GRID + ix], b = heights[iz * GRID + ix + 1];
  const c = heights[(iz + 1) * GRID + ix], d = heights[(iz + 1) * GRID + ix + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

export const terrain = { grid: GRID, cell, heights };

// Surface colour by height, slope and island character. Returned as [r,g,b].
export function surfaceColor(x, z, h, slope) {
  if (h < -18) return [10, 62, 96];            // deep sea
  if (h < -3)  return [16, 96, 128];           // shelf water
  if (h < 1.5) return [38, 150, 158];          // lagoon turquoise
  if (h < 5)   return [232, 214, 160];         // sand
  // Which island are we on?
  let kind = "port", best = 1e9;
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
    if (d < best) { best = d; kind = isl.kind; }
  }
  if (kind === "volcano") {
    if (h > 760) return [96, 82, 78];          // crater rock
    if (h > 520) return [120, 92, 70];         // ash slope
    if (slope > 0.55) return [104, 88, 66];
    return [62, 118, 58];                      // jungle skirt
  }
  if (kind === "terraces") {
    const band = Math.floor(h / 22) % 3;
    if (slope > 0.7) return [86, 116, 62];
    return band === 0 ? [124, 186, 74] : band === 1 ? [96, 168, 84] : [156, 204, 92];
  }
  if (kind === "delta") return h < 9 ? [74, 122, 78] : [92, 140, 82];
  if (kind === "atoll") return [240, 224, 176];
  if (slope > 0.75) return [110, 104, 88];     // rocky outcrop
  if (h > 95) return [78, 128, 70];
  return [88, 152, 76];                        // lowland green
}

// ---- Structures: port town, lighthouse, harbour cranes, palms -------------
const rndTown = mulberry(7712);
export const BUILDINGS = [];
{
  // Town grid south of the runway, streets running to the harbour.
  for (let gx = -7; gx <= 7; gx++) {
    for (let gz = 0; gz <= 5; gz++) {
      if (rndTown() < 0.22) continue;
      const x = 1500 + gx * 150 + (rndTown() - 0.5) * 40;
      const z = 3350 + gz * 170 + (rndTown() - 0.5) * 40;
      const h = groundHeight(x, z);
      if (h < 4) continue;
      const tall = Math.abs(gx) < 3 && gz < 3;
      BUILDINGS.push({
        x, z, base: h, w: 46 + rndTown() * 44, d: 46 + rndTown() * 44,
        h: tall ? 60 + rndTown() * 130 : 18 + rndTown() * 42,
        tone: rndTown(),
      });
    }
  }
}
export const CRANES = [-600, -150, 350, 800].map((dx, i) => ({
  x: 1500 + dx, z: 4480, h: 74, slew: i * 0.7,
}));
export const LIGHTHOUSE = { x: 3600, z: -3100, base: 0, h: 64 };
LIGHTHOUSE.base = Math.max(30, groundHeight(LIGHTHOUSE.x, LIGHTHOUSE.z));

export const PALMS = [];
{
  const rnd = mulberry(991);
  for (let i = 0; i < 900 && PALMS.length < 340; i++) {
    const isl = ISLANDS[Math.floor(rnd() * ISLANDS.length)];
    const a = rnd() * Math.PI * 2, rr = isl.r * (0.55 + rnd() * 0.42);
    const x = isl.x + Math.cos(a) * rr, z = isl.z + Math.sin(a) * rr;
    const h = groundHeight(x, z);
    if (h > 4 && h < 130) PALMS.push({ x, z, base: h, lean: rnd() * 0.5, s: 0.8 + rnd() * 0.6 });
  }
}

// ---- Courses: ring gates threaded through the islands ---------------------
function ring(x, y, z, label) { return { x, y, z, r: 46, label }; }
export const COURSES = [
  {
    id: "dawn", name: "Dawn Patrol", weather: "dawn",
    brief: "12 rings over the port and the terraces. Learn the aeroplane, then land her.",
    rings: [
      ring(2400, 320, 2650, "Harbour climb"), ring(3300, 420, 1500, "Atoll turn"),
      ring(4300, 300, 600, "Atoll lagoon"), ring(3600, 520, -900, "Open sea"),
      ring(3600, 430, -3100, "Lighthouse"), ring(1800, 560, -4200, "Delta mouth"),
      ring(300, 380, -4200, "Mangrove run"), ring(-1500, 620, -3600, "Volcano shoulder"),
      ring(-2600, 1080, -2400, "Crater lip"), ring(-3300, 520, 400, "Terrace steps"),
      ring(-3300, 430, 2600, "Sawah bowl"), ring(-600, 380, 2650, "Final approach"),
    ],
  },
  {
    id: "tour", name: "Archipelago Grand Tour", weather: "day",
    brief: "24 rings, all six islands, one volcano crater and a harbour landing.",
    rings: [
      ring(2400, 300, 2650, "Harbour climb"), ring(3200, 460, 1700, "Cranes abeam"),
      ring(4300, 260, 600, "Atoll lagoon"), ring(4900, 420, -600, "Coral gate"),
      ring(4200, 560, -2100, "Sea lane"), ring(3600, 430, -3100, "Lighthouse"),
      ring(2700, 640, -3900, "Delta mouth"), ring(1200, 420, -4400, "Bakau channels"),
      ring(300, 330, -4200, "Mangrove run"), ring(-900, 540, -4000, "Volcano foothills"),
      ring(-1900, 820, -3200, "Ash slope"), ring(-2600, 1120, -2400, "Crater lip"),
      ring(-3300, 900, -1500, "Crater exit"), ring(-3900, 560, -200, "Jungle ridge"),
      ring(-3300, 480, 1200, "Terrace steps"), ring(-3300, 400, 2600, "Sawah bowl"),
      ring(-2400, 520, 3600, "South coast"), ring(-900, 380, 3900, "Fishing fleet"),
      ring(400, 460, 3500, "Town rooftops"), ring(1500, 560, 3300, "Port circuit"),
      ring(2600, 420, 3600, "Harbour wall"), ring(3400, 520, 2800, "East breakwater"),
      ring(2400, 340, 2100, "Downwind"), ring(-600, 360, 2650, "Final approach"),
    ],
  },
  {
    id: "night", name: "Night Mail", weather: "night",
    brief: "18 lit rings through the dark. Follow the lighthouse home and land on the lights.",
    rings: [
      ring(2400, 360, 2650, "Night climb"), ring(3400, 500, 1400, "Atoll dark"),
      ring(4300, 340, 600, "Lagoon glow"), ring(3900, 620, -1400, "Star lane"),
      ring(3600, 470, -3100, "Lighthouse beam"), ring(2200, 680, -4000, "Delta dark"),
      ring(600, 440, -4300, "Bakau mist"), ring(-800, 600, -3900, "Volcano glow"),
      ring(-2000, 900, -3100, "Ash slope"), ring(-2600, 1140, -2400, "Crater ember"),
      ring(-3400, 820, -1200, "Ridge line"), ring(-3600, 540, 600, "Terrace dark"),
      ring(-3300, 460, 2600, "Sawah bowl"), ring(-2000, 520, 3500, "South coast"),
      ring(-400, 420, 3700, "Fleet lights"), ring(900, 500, 3400, "Town glow"),
      ring(2200, 440, 3000, "Harbour wall"), ring(-600, 380, 2650, "Final approach"),
    ],
  },
];

export const WEATHERS = {
  dawn:  { label: "Dawn",  skyTop: [38, 62, 118], skyMid: [238, 150, 96], skyBot: [252, 205, 150],
           sunAz: 1.15, sunEl: 0.10, fog: [240, 190, 150], fogNear: 2600, fogFar: 11500,
           ambient: 0.52, wind: 4, gust: 2, cloud: 26, stars: 0 },
  day:   { label: "Midday", skyTop: [36, 104, 196], skyMid: [110, 178, 238], skyBot: [196, 232, 248],
           sunAz: 0.6, sunEl: 0.85, fog: [186, 222, 242], fogNear: 3400, fogFar: 14000,
           ambient: 0.62, wind: 6, gust: 3, cloud: 34, stars: 0 },
  storm: { label: "Squall", skyTop: [44, 58, 78], skyMid: [96, 116, 132], skyBot: [150, 168, 178],
           sunAz: 2.4, sunEl: 0.4, fog: [138, 156, 168], fogNear: 1500, fogFar: 8000,
           ambient: 0.5, wind: 13, gust: 9, cloud: 60, stars: 0 },
  night: { label: "Night", skyTop: [4, 8, 26], skyMid: [12, 24, 54], skyBot: [30, 48, 84],
           sunAz: 3.6, sunEl: 0.55, fog: [16, 28, 52], fogNear: 2200, fogFar: 10500,
           ambient: 0.3, wind: 5, gust: 2, cloud: 14, stars: 260 },
};
