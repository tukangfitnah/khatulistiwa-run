// Khatulistiwa Run — renderer.
// A painter's-algorithm 3D scene on plain canvas: shaded heightfield
// triangles, sea with a sun glitter path, box buildings, harbour cranes,
// a lighthouse with a rotating beam, palm billboards, glowing ring gates,
// the runway with threshold and PAPI lights, cloud billboards, traffic
// aeroplanes and a bird flock. No library, no network, deterministic.

import {
  WORLD, ISLANDS, RUNWAY, BUILDINGS, CRANES, LIGHTHOUSE, PALMS,
  terrain, surfaceColor, groundHeight,
} from "./world.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export function makeCamera(plane, view, t) {
  // Chase: behind and above, lagging the bank. Cockpit: at the pilot's eyes.
  const back = view === "cockpit" ? 2 : 34;
  const up = view === "cockpit" ? 2.2 : 11;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const bob = view === "chase" ? Math.sin(t * 1.7) * 0.35 : 0;
  return {
    x: plane.x - fx * back * Math.cos(plane.pitch),
    y: plane.y + up - Math.sin(plane.pitch) * back + bob,
    z: plane.z - fz * back * Math.cos(plane.pitch),
    heading: plane.heading,
    pitch: plane.pitch * 0.82 - (view === "chase" ? 0.045 : 0),
    roll: plane.roll * (view === "chase" ? 0.55 : 0.92),
  };
}

export class Projector {
  constructor(cam, w, h) {
    this.w = w; this.h = h;
    this.cx = w / 2; this.cy = h * 0.52;
    this.f = h * 1.05;                       // focal length, px
    this.cam = cam;
    const sy = Math.sin(cam.heading), cy = Math.cos(cam.heading);
    const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    const sr = Math.sin(cam.roll), cr = Math.cos(cam.roll);
    // Camera basis: right, up, forward (world axes: x east, y up, z south).
    this.fwd = [sy * cp, sp, cy * cp];
    this.right0 = [cy, 0, -sy];
    this.up0 = [-sy * sp, cp, -cy * sp];
    this.right = [
      this.right0[0] * cr + this.up0[0] * sr,
      this.right0[1] * cr + this.up0[1] * sr,
      this.right0[2] * cr + this.up0[2] * sr,
    ];
    this.up = [
      -this.right0[0] * sr + this.up0[0] * cr,
      -this.right0[1] * sr + this.up0[1] * cr,
      -this.right0[2] * sr + this.up0[2] * cr,
    ];
  }
  // Returns [screenX, screenY, depth] or null when behind the camera.
  point(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const depth = dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2];
    if (depth < 2) return null;
    const rx = dx * this.right[0] + dy * this.right[1] + dz * this.right[2];
    const uy = dx * this.up[0] + dy * this.up[1] + dz * this.up[2];
    return [this.cx + (rx / depth) * this.f, this.cy - (uy / depth) * this.f, depth];
  }
  scaleAt(depth) { return this.f / depth; }
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawSky(ctx, w, h, weather, cam, t) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, css(weather.skyTop));
  g.addColorStop(0.52, css(weather.skyMid));
  g.addColorStop(0.78, css(weather.skyBot));
  g.addColorStop(1, css(weather.fog));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const proj = new Projector(cam, w, h);
  // Stars (night), fixed on the celestial sphere.
  if (weather.stars) {
    ctx.fillStyle = "rgba(220,235,255,0.85)";
    for (let i = 0; i < weather.stars; i++) {
      const az = (i * 2.399963) % (Math.PI * 2);
      const el = 0.08 + ((i * 7919) % 100) / 100 * 1.2;
      const p = proj.point(
        cam.x + Math.sin(az) * Math.cos(el) * 9000,
        cam.y + Math.sin(el) * 9000,
        cam.z + Math.cos(az) * Math.cos(el) * 9000);
      if (p && p[0] > -4 && p[0] < w + 4 && p[1] > -4 && p[1] < h * 0.8) {
        const tw = 0.5 + 0.5 * Math.sin(t * 2 + i);
        ctx.globalAlpha = 0.35 + 0.6 * tw;
        ctx.fillRect(p[0], p[1], i % 7 === 0 ? 2.2 : 1.3, i % 7 === 0 ? 2.2 : 1.3);
      }
    }
    ctx.globalAlpha = 1;
  }
  // Sun / moon disc with halo.
  const sun = proj.point(
    cam.x + Math.sin(weather.sunAz) * Math.cos(weather.sunEl) * 9000,
    cam.y + Math.sin(weather.sunEl) * 9000,
    cam.z + Math.cos(weather.sunAz) * Math.cos(weather.sunEl) * 9000);
  if (sun) {
    const night = weather.label === "Night";
    const r = night ? 30 : 44;
    const halo = ctx.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], r * 5.2);
    halo.addColorStop(0, night ? "rgba(210,226,255,0.5)" : "rgba(255,214,140,0.75)");
    halo.addColorStop(1, "rgba(255,214,140,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(sun[0] - r * 5.2, sun[1] - r * 5.2, r * 10.4, r * 10.4);
    ctx.beginPath(); ctx.arc(sun[0], sun[1], r, 0, Math.PI * 2);
    ctx.fillStyle = night ? "#e8eefc" : "#fff3cf"; ctx.fill();
    if (night) {
      ctx.beginPath(); ctx.arc(sun[0] - 12, sun[1] - 6, r * 0.82, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(190,205,235,0.55)"; ctx.fill();
    }
  }
  return proj;
}

// Clouds: seeded billboard puffs drifting with the wind.
const CLOUDS = [];
{
  let s = 4242;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    CLOUDS.push({
      x: (rnd() - 0.5) * WORLD * 1.15, z: (rnd() - 0.5) * WORLD * 1.15,
      y: 840 + rnd() * 620, r: 260 + rnd() * 520, puffs: 4 + (rnd() * 4 | 0), seed: rnd() * 9,
    });
  }
}

export function drawScene(ctx, w, h, state, t) {
  const { plane, weather, view } = state;
  const cam = makeCamera(plane, view, t);
  const proj = drawSky(ctx, w, h, weather, cam, t);
  const sunDir = [
    Math.sin(weather.sunAz) * Math.cos(weather.sunEl),
    Math.sin(weather.sunEl),
    Math.cos(weather.sunAz) * Math.cos(weather.sunEl),
  ];
  const fogMix = (depth) =>
    clamp((depth - weather.fogNear) / (weather.fogFar - weather.fogNear), 0, 1);
  const shade = (base, normal, depth) => {
    const diff = Math.max(0, normal[0] * sunDir[0] + normal[1] * sunDir[1] + normal[2] * sunDir[2]);
    const k = weather.ambient + diff * (1 - weather.ambient) * 0.95;
    const lit = [base[0] * k, base[1] * k, base[2] * k];
    return css(mix3(lit, weather.fog, fogMix(depth)));
  };

  const drawList = [];   // {depth, draw}
  const push = (depth, draw) => drawList.push({ depth, draw });

  // ---- Terrain + sea -------------------------------------------------------
  const { grid, cell, heights } = terrain;
  const step = 2;
  const camI = clamp(Math.round((cam.x + WORLD / 2) / cell), 0, grid - 1);
  const camJ = clamp(Math.round((cam.z + WORLD / 2) / cell), 0, grid - 1);
  const span = 78; // cells each way at step 2 ≈ 10 km view
  const i0 = Math.max(0, camI - span), i1 = Math.min(grid - 1 - step, camI + span);
  const j0 = Math.max(0, camJ - span), j1 = Math.min(grid - 1 - step, camJ + span);
  for (let j = j0; j < j1; j += step) {
    for (let i = i0; i < i1; i += step) {
      const x = -WORLD / 2 + i * cell, z = -WORLD / 2 + j * cell;
      const h00 = heights[j * grid + i], h10 = heights[j * grid + i + step];
      const h01 = heights[(j + step) * grid + i], h11 = heights[(j + step) * grid + i + step];
      const hMax = Math.max(h00, h10, h01, h11);
      const sea = hMax < 1.2;
      const y00 = sea ? 0 : Math.max(h00, -2), y10 = sea ? 0 : Math.max(h10, -2);
      const y01 = sea ? 0 : Math.max(h01, -2), y11 = sea ? 0 : Math.max(h11, -2);
      const cxm = x + cell * step / 2, czm = z + cell * step / 2;
      const dxm = cxm - cam.x, dzm = czm - cam.z;
      const dist2 = dxm * dxm + dzm * dzm;
      if (dist2 > 12500 * 12500) continue;
      // Cheap frustum cull: centre must be in front.
      const fwdDot = dxm * proj.fwd[0] + dzm * proj.fwd[2];
      if (fwdDot < -900) continue;
      const p00 = proj.point(x, y00, z), p10 = proj.point(x + cell * step, y10, z);
      const p01 = proj.point(x, y01, z + cell * step), p11 = proj.point(x + cell * step, y11, z + cell * step);
      if (!p00 || !p10 || !p01 || !p11) continue;
      const depth = (p00[2] + p11[2]) / 2;
      const hMid = (h00 + h10 + h01 + h11) / 4;
      // Normal from height differences.
      const dHx = (h10 + h11 - h00 - h01) / (2 * cell * step);
      const dHz = (h01 + h11 - h00 - h10) / (2 * cell * step);
      const inv = 1 / Math.hypot(dHx, 1, dHz);
      const normal = [-dHx * inv, inv, -dHz * inv];
      const slope = Math.hypot(dHx, dHz);
      let base = surfaceColor(cxm, czm, sea ? hMid : Math.max(hMid, 0.5), slope);
      if (sea) {
        // Sun glitter path + gentle wave sparkle.
        const azTo = Math.atan2(dxm, dzm);
        let dAz = Math.abs(((azTo - weather.sunAz + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        const glitter = Math.exp(-dAz * dAz * 14) * clamp(1 - depth / 11000, 0, 1);
        const sparkle = ((i * 73856093) ^ (j * 19349663) ^ ((t * 2) | 0)) % 17 === 0 ? 26 : 0;
        base = [
          base[0] + glitter * 190 + sparkle,
          base[1] + glitter * 150 + sparkle,
          base[2] + glitter * 90 + sparkle,
        ];
      }
      const vary = 0.965 + (((i >> 1) * 73856093) ^ ((j >> 1) * 19349663)) % 7 / 100;
      const fill = shade([base[0] * vary, base[1] * vary, base[2] * vary], sea ? [0, 1, 0] : normal, depth);
      push(depth, () => {
        poly(ctx, [p00, p10, p11, p01], fill);
        ctx.strokeStyle = fill; ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(p00[0], p00[1]); ctx.lineTo(p10[0], p10[1]);
        ctx.lineTo(p11[0], p11[1]); ctx.lineTo(p01[0], p01[1]);
        ctx.closePath(); ctx.stroke();
      });
    }
  }

  // ---- Runway --------------------------------------------------------------
  {
    const rw = RUNWAY, hl = rw.length / 2, hw = rw.width / 2;
    const corner = (along, across, y = rw.elev + 0.4) =>
      proj.point(rw.x + along, y, rw.z + across);
    const quad = [corner(-hl, -hw), corner(hl, -hw), corner(hl, hw), corner(-hl, hw)];
    if (quad.every(Boolean)) {
      const depth = Math.min(...quad.map((q) => q[2])) - 60;
      push(depth, () => {
        poly(ctx, quad, shade([52, 56, 62], [0, 1, 0], depth));
        // Threshold piano keys, centreline dashes, touchdown marks.
        ctx.fillStyle = "rgba(245,248,250,0.92)";
        for (let k = -3; k <= 3; k++) {
          const a = corner(-hl + 26, k * 7.4 - 2.2), b = corner(-hl + 86, k * 7.4 - 2.2);
          const c = corner(-hl + 86, k * 7.4 + 2.2), d = corner(-hl + 26, k * 7.4 + 2.2);
          if (a && b && c && d) poly(ctx, [a, b, c, d], ctx.fillStyle);
        }
        for (let s = -hl + 150; s < hl - 60; s += 92) {
          const a = corner(s, -1.1), b = corner(s + 46, -1.1), c = corner(s + 46, 1.1), d = corner(s, 1.1);
          if (a && b && c && d) poly(ctx, [a, b, c, d], "rgba(245,248,250,0.9)");
        }
        for (const s of [-hl + 210, -hl + 300]) for (const side of [-9, 9]) {
          const a = corner(s, side - 3), b = corner(s + 44, side - 3);
          const c = corner(s + 44, side + 3), d = corner(s, side + 3);
          if (a && b && c && d) poly(ctx, [a, b, c, d], "rgba(245,248,250,0.85)");
        }
        // Edge lights + PAPI (white/red by glide angle).
        const nightK = weather.label === "Night" || weather.label === "Dawn" ? 1 : 0.35;
        for (let s = -hl; s <= hl; s += 100) for (const side of [-hw - 4, hw + 4]) {
          const p = corner(s, side, rw.elev + 1.4);
          if (!p) continue;
          const r = clamp(proj.scaleAt(p[2]) * 1.1, 0.7, 4);
          ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,236,170,${nightK})`; ctx.fill();
        }
        const glide = Math.atan2(plane.y - rw.elev, Math.max(60, (rw.x - hl) - plane.x));
        const onGlide = glide > 0.045 && glide < 0.075;
        for (let k = 0; k < 4; k++) {
          const p = corner(-hl + 240, -hw - 16 - k * 7, rw.elev + 1.6);
          if (!p) continue;
          const white = onGlide ? k < 2 : glide >= 0.075;
          const r = clamp(proj.scaleAt(p[2]) * 1.5, 1, 6);
          ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
          ctx.fillStyle = white ? "#ffffff" : "#ff3b30"; ctx.fill();
        }
      });
    }
    // Approach light gantry west of the threshold.
    for (let k = 1; k <= 6; k++) {
      const p = proj.point(rw.x - hl - k * 60, rw.elev + 2, rw.z);
      if (!p) continue;
      const flash = ((t * 2 - k * 0.16) % 1 + 1) % 1 < 0.18;
      push(p[2], () => {
        const r = clamp(proj.scaleAt(p[2]) * (flash ? 2.4 : 1.2), 0.8, 7);
        ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
        ctx.fillStyle = flash ? "#ffffff" : "rgba(255,240,200,0.8)"; ctx.fill();
      });
    }
  }

  // ---- Buildings, cranes, lighthouse, palms --------------------------------
  const box = (x, z, base, bw, bd, bh, tones) => {
    const c = [
      [x - bw / 2, z - bd / 2], [x + bw / 2, z - bd / 2],
      [x + bw / 2, z + bd / 2], [x - bw / 2, z + bd / 2],
    ];
    const top = c.map(([px, pz]) => proj.point(px, base + bh, pz));
    const bot = c.map(([px, pz]) => proj.point(px, base, pz));
    if (top.some((p) => !p) || bot.some((p) => !p)) return;
    const depth = top[0][2];
    if (depth > 9500) return;
    push(depth, () => {
      for (let f = 0; f < 4; f++) {
        const g = (f + 1) % 4;
        const n = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][f];
        poly(ctx, [bot[f], bot[g], top[g], top[f]], shade(tones[f % tones.length], n, depth));
      }
      poly(ctx, top, shade(tones[0], [0, 1, 0], depth));
      // Lit windows at dawn/night.
      if (weather.label === "Night" || weather.label === "Dawn") {
        ctx.fillStyle = "rgba(255,214,130,0.9)";
        const rows = Math.min(9, (bh / 16) | 0), cols = 4;
        for (let rI = 0; rI < rows; rI++) for (let cI = 0; cI < cols; cI++) {
          if (((x * 7 + z * 13 + rI * 31 + cI * 17) | 0) % 3 === 0) continue;
          const fx = (cI + 0.5) / cols, fy = (rI + 0.5) / rows;
          const px = lerp(lerp(bot[3][0], bot[2][0], fx), lerp(top[3][0], top[2][0], fx), fy);
          const py = lerp(lerp(bot[3][1], bot[2][1], fx), lerp(top[3][1], top[2][1], fx), fy);
          const s = clamp(proj.scaleAt(depth) * 2.4, 0.6, 3.4);
          ctx.fillRect(px - s / 2, py - s / 2, s, s * 1.3);
        }
      }
    });
  };
  for (const b of BUILDINGS) {
    const tones = b.tone < 0.33
      ? [[214, 196, 172], [196, 176, 152]]
      : b.tone < 0.66 ? [[188, 206, 220], [164, 186, 204]] : [[226, 178, 150], [204, 156, 130]];
    box(b.x, b.z, b.base, b.w, b.d, b.h, tones);
  }
  // Control tower + hangars beside the runway.
  box(RUNWAY.x + 320, RUNWAY.z - 190, RUNWAY.elev, 26, 26, 64, [[210, 220, 228], [186, 198, 208]]);
  box(RUNWAY.x + 320, RUNWAY.z - 190, RUNWAY.elev + 64, 40, 40, 16, [[70, 110, 140], [56, 92, 120]]);
  for (let i = 0; i < 3; i++)
    box(RUNWAY.x - 260 + i * 190, RUNWAY.z - 210, RUNWAY.elev, 120, 80, 30,
      [[150, 164, 176], [128, 144, 158]]);
  for (const crane of CRANES) {
    const base = proj.point(crane.x, 6, crane.z);
    const topP = proj.point(crane.x, 6 + crane.h, crane.z);
    if (!base || !topP || base[2] > 9500) continue;
    const jibEnd = proj.point(
      crane.x + Math.sin(crane.slew + t * 0.02) * 88, 6 + crane.h - 6,
      crane.z + Math.cos(crane.slew + t * 0.02) * 88);
    push(base[2], () => {
      ctx.strokeStyle = shade([196, 84, 52], [0, 1, 0], base[2]);
      ctx.lineWidth = clamp(proj.scaleAt(base[2]) * 3, 1, 7);
      ctx.beginPath(); ctx.moveTo(base[0], base[1]); ctx.lineTo(topP[0], topP[1]);
      if (jibEnd) ctx.lineTo(jibEnd[0], jibEnd[1]);
      ctx.stroke();
      if (jibEnd) {
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(jibEnd[0], jibEnd[1]);
        ctx.lineTo(jibEnd[0], jibEnd[1] + proj.scaleAt(base[2]) * 34); ctx.stroke();
      }
    });
  }
  {
    const lh = LIGHTHOUSE;
    const base = proj.point(lh.x, lh.base, lh.z);
    const topP = proj.point(lh.x, lh.base + lh.h, lh.z);
    if (base && topP) {
      push(base[2], () => {
        const wHalf = clamp(proj.scaleAt(base[2]) * 7, 1.5, 26);
        const wTop = wHalf * 0.55;
        for (let band = 0; band < 4; band++) {
          const y0 = lerp(base[1], topP[1], band / 4), y1 = lerp(base[1], topP[1], (band + 1) / 4);
          const wa = lerp(wHalf, wTop, band / 4), wb = lerp(wHalf, wTop, (band + 1) / 4);
          poly(ctx, [[base[0] - wa, y0], [base[0] + wa, y0], [base[0] + wb, y1], [base[0] - wb, y1]],
            shade(band % 2 ? [238, 240, 242] : [204, 52, 44], [0, 0.4, 1], base[2]));
        }
        ctx.beginPath(); ctx.arc(topP[0], topP[1] - wTop * 0.4, wTop * 0.75, 0, Math.PI * 2);
        ctx.fillStyle = "#ffe9a8"; ctx.fill();
        // Rotating beam, strongest at night.
        const beamA = t * 0.55;
        const beamEnd = proj.point(
          lh.x + Math.sin(beamA) * 2400, lh.base + lh.h - 30, lh.z + Math.cos(beamA) * 2400);
        if (beamEnd && (weather.label === "Night" || weather.label === "Dawn")) {
          const grad = ctx.createLinearGradient(topP[0], topP[1], beamEnd[0], beamEnd[1]);
          grad.addColorStop(0, "rgba(255,240,180,0.5)");
          grad.addColorStop(1, "rgba(255,240,180,0)");
          ctx.fillStyle = grad;
          poly(ctx, [[topP[0], topP[1]], [beamEnd[0], beamEnd[1] - 26], [beamEnd[0], beamEnd[1] + 26]],
            grad);
        }
      });
    }
  }
  for (const palm of PALMS) {
    const base = proj.point(palm.x, palm.base, palm.z);
    if (!base || base[2] > 5200) continue;
    const topP = proj.point(palm.x + palm.lean * 6, palm.base + 15 * palm.s, palm.z);
    if (!topP) continue;
    push(base[2], () => {
      const sc = proj.scaleAt(base[2]);
      ctx.strokeStyle = shade([110, 84, 56], [0, 1, 0], base[2]);
      ctx.lineWidth = clamp(sc * 0.9, 0.6, 4);
      ctx.beginPath(); ctx.moveTo(base[0], base[1]);
      ctx.quadraticCurveTo(base[0] + palm.lean * sc * 3, (base[1] + topP[1]) / 2, topP[0], topP[1]);
      ctx.stroke();
      ctx.strokeStyle = shade([52, 132, 62], [0, 1, 0], base[2]);
      ctx.lineWidth = clamp(sc * 0.7, 0.6, 3);
      for (let f = 0; f < 6; f++) {
        const a = (f / 6) * Math.PI * 2 + palm.lean * 4;
        ctx.beginPath(); ctx.moveTo(topP[0], topP[1]);
        ctx.quadraticCurveTo(
          topP[0] + Math.cos(a) * sc * 5.4, topP[1] - sc * 2.6,
          topP[0] + Math.cos(a) * sc * 8.6, topP[1] + sc * 2.4);
        ctx.stroke();
      }
    });
  }

  // ---- Ring gates ------------------------------------------------------------
  const rings = state.rings || [];
  rings.forEach((ring, idx) => {
    const centre = proj.point(ring.x, ring.y, ring.z);
    if (!centre) return;
    const next = rings[idx + 1];
    const prev = rings[idx - 1];
    const aim = next || prev || ring;
    const dirx = aim.x - (prev ? prev.x : ring.x), dirz = aim.z - (prev ? prev.z : ring.z);
    const dl = Math.hypot(dirx, dirz) || 1;
    const rx = dirz / dl, rz = -dirx / dl;   // ring plane right vector
    const pts = [];
    for (let k = 0; k <= 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      const p = proj.point(
        ring.x + rx * Math.cos(a) * ring.r,
        ring.y + Math.sin(a) * ring.r,
        ring.z + rz * Math.cos(a) * ring.r);
      if (!p) return;
      pts.push(p);
    }
    const isNext = idx === state.nextRing;
    const done = idx < state.nextRing;
    push(centre[2], () => {
      const pulse = isNext ? 0.75 + 0.25 * Math.sin(t * 5) : 1;
      ctx.lineWidth = clamp(proj.scaleAt(centre[2]) * (isNext ? 3.4 : 2.2), 1.4, 15);
      ctx.strokeStyle = done
        ? "rgba(90,220,150,0.35)"
        : isNext ? `rgba(255,${190 + (pulse * 40) | 0},60,0.97)` : "rgba(120,220,255,0.75)";
      ctx.shadowColor = isNext ? "rgba(255,170,40,0.9)" : "rgba(80,190,255,0.7)";
      ctx.shadowBlur = isNext ? 22 : 10;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Inner bullseye ring on the target gate.
      if (isNext) {
        ctx.lineWidth = clamp(proj.scaleAt(centre[2]) * 1.1, 1, 5);
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        for (let k = 0; k <= 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          const p = proj.point(
            ring.x + rx * Math.cos(a) * ring.r * 0.42,
            ring.y + Math.sin(a) * ring.r * 0.42,
            ring.z + rz * Math.cos(a) * ring.r * 0.42);
          if (p) (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
        }
        ctx.stroke();
      }
      // Beacon pillar so the next gate reads from kilometres away.
      if (isNext) {
        const ground = proj.point(ring.x, Math.max(0, groundHeight(ring.x, ring.z)), ring.z);
        if (ground) {
          const grad = ctx.createLinearGradient(0, centre[1], 0, ground[1]);
          grad.addColorStop(0, "rgba(255,190,70,0.34)");
          grad.addColorStop(1, "rgba(255,190,70,0)");
          ctx.fillStyle = grad;
          const bw = clamp(proj.scaleAt(centre[2]) * 9, 3, 42);
          ctx.fillRect(centre[0] - bw / 2, centre[1], bw, ground[1] - centre[1]);
        }
      }
    });
  });

  // ---- Clouds, traffic, birds ------------------------------------------------
  const cloudCount = Math.min(CLOUDS.length, weather.cloud);
  for (let i = 0; i < cloudCount; i++) {
    const c = CLOUDS[i];
    const drift = ((t * weather.wind * 0.6 + c.seed * 900) % (WORLD * 1.3)) - WORLD * 0.15;
    const cxp = ((c.x + drift + WORLD * 0.65) % (WORLD * 1.3)) - WORLD * 0.65;
    const p = proj.point(cxp, c.y, c.z);
    if (!p || p[2] > 12500 || p[2] < 900) continue;
    push(p[2], () => {
      const sc = proj.scaleAt(p[2]);
      const dark = weather.label === "Squall" ? 0.5 : weather.label === "Night" ? 0.16 : 1;
      const warm = weather.label === "Dawn" ? [255, 214, 190] : [248, 250, 252];
      for (let k = 0; k < c.puffs; k++) {
        const ox = (k - c.puffs / 2) * c.r * 0.42 * sc;
        const oy = Math.sin(c.seed + k * 1.7) * c.r * 0.1 * sc;
        const rr = Math.min(105, c.r * (0.30 + 0.11 * Math.sin(c.seed * 3 + k * 2.3)) * sc);
        const grad = ctx.createRadialGradient(p[0] + ox, p[1] + oy - rr * 0.3, rr * 0.1,
          p[0] + ox, p[1] + oy, rr);
        grad.addColorStop(0, css([warm[0] * dark, warm[1] * dark, warm[2] * dark], 0.58));
        grad.addColorStop(0.75, css([warm[0] * dark * 0.92, warm[1] * dark * 0.94, warm[2] * dark], 0.55));
        grad.addColorStop(1, "rgba(240,246,250,0)");
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.ellipse(p[0] + ox, p[1] + oy, rr * 1.5, rr * 0.52, 0, 0, Math.PI * 2); ctx.fill();
      }
    });
  }
  for (const traffic of state.traffic || []) {
    const p = proj.point(traffic.x, traffic.y, traffic.z);
    if (!p || p[2] > 9000) continue;
    push(p[2], () => drawDistantPlane(ctx, p, proj.scaleAt(p[2]), traffic, t));
  }
  if (state.birds) {
    const b = state.birds;
    for (let i = 0; i < 14; i++) {
      const bx = b.x + Math.sin(t * 0.24 + i) * 60 + (i % 5) * 16 - 32;
      const bz = b.z + Math.cos(t * 0.19 + i * 0.7) * 60 + ((i / 5) | 0) * 18 - 18;
      const by = b.y + Math.sin(t * 1.3 + i * 1.9) * 7;
      const p = proj.point(bx, by, bz);
      if (!p || p[2] > 4200) continue;
      push(p[2], () => {
        const s = clamp(proj.scaleAt(p[2]) * 2.6, 1.2, 13);
        const flap = Math.sin(t * 9 + i * 1.4) * s * 0.55;
        ctx.strokeStyle = "rgba(28,38,48,0.88)";
        ctx.lineWidth = clamp(s * 0.16, 0.7, 2.2);
        ctx.beginPath();
        ctx.moveTo(p[0] - s, p[1] - flap);
        ctx.quadraticCurveTo(p[0], p[1] + s * 0.22, p[0] + s, p[1] - flap);
        ctx.stroke();
      });
    }
  }

  drawList.sort((a, b) => b.depth - a.depth);
  for (const item of drawList) item.draw();
  return { cam, proj };
}

function drawDistantPlane(ctx, p, sc, traffic, t) {
  const s = clamp(sc * 11, 2, 60);
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(traffic.bank || 0);
  ctx.fillStyle = traffic.tone || "#e8edf2";
  ctx.beginPath();                       // fuselage
  ctx.ellipse(0, 0, s * 0.16, s * 0.52, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();                       // wings
  ctx.moveTo(-s, s * 0.05); ctx.lineTo(-s * 0.14, -s * 0.16);
  ctx.lineTo(s * 0.14, -s * 0.16); ctx.lineTo(s, s * 0.05);
  ctx.lineTo(s * 0.14, s * 0.12); ctx.lineTo(-s * 0.14, s * 0.12);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();                       // tailplane
  ctx.moveTo(-s * 0.42, s * 0.46); ctx.lineTo(0, s * 0.36); ctx.lineTo(s * 0.42, s * 0.46);
  ctx.lineTo(0, s * 0.54); ctx.closePath(); ctx.fill();
  const blink = (t * 1.4 + (traffic.phase || 0)) % 1 < 0.12;
  if (blink) {
    ctx.beginPath(); ctx.arc(0, s * 0.1, Math.max(1.4, s * 0.09), 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff"; ctx.fill();
  }
  ctx.restore();
}

// The player's aeroplane, drawn large in chase view: a high-wing bush plane
// in teal-and-cream with a spinning prop, deflecting controls and nav lights.
export function drawPlayerPlane(ctx, w, h, plane, t, view) {
  if (view === "cockpit") return drawCockpit(ctx, w, h, plane, t);
  const cx = w / 2, cy = h * 0.63 + plane.pitch * h * 0.16;
  const s = Math.min(w, h) / 660;        // plane scale
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.88);
  ctx.scale(s, s);

  // Soft shadow blob is skipped in the air; exhaust puffs trail behind.
  if (plane.throttle > 0.25) {
    for (let i = 0; i < 5; i++) {
      const ph = (t * 2.6 + i / 5) % 1;
      ctx.beginPath();
      ctx.arc(14 + Math.sin(ph * 9) * 4, 66 + ph * 120, 4 + ph * 15, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(235,242,246,${0.16 * (1 - ph)})`;
      ctx.fill();
    }
  }

  const wing = (side) => {
    // Tapered high wing with aileron deflection and a teal tip.
    const deflect = plane.aileron * side * 7;
    ctx.beginPath();
    ctx.moveTo(side * 16, -26);
    ctx.lineTo(side * 196, -6 + deflect * 0.4);
    ctx.quadraticCurveTo(side * 208, 2 + deflect * 0.4, side * 196, 12 + deflect * 0.5);
    ctx.lineTo(side * 18, 20);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -30, 0, 24);
    g.addColorStop(0, "#f4ecd8"); g.addColorStop(0.55, "#e7dcc0"); g.addColorStop(1, "#c9b992");
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "rgba(70,58,38,0.35)"; ctx.lineWidth = 1.4; ctx.stroke();
    // Teal tip band + registration stripe.
    ctx.beginPath();
    ctx.moveTo(side * 158, -11 + deflect * 0.32);
    ctx.lineTo(side * 196, -6 + deflect * 0.4);
    ctx.quadraticCurveTo(side * 208, 2 + deflect * 0.4, side * 196, 12 + deflect * 0.5);
    ctx.lineTo(side * 158, 15 + deflect * 0.42);
    ctx.closePath(); ctx.fillStyle = "#0f7d86"; ctx.fill();
    // Aileron hinge line.
    ctx.beginPath();
    ctx.moveTo(side * 96, 13 + deflect * 0.2);
    ctx.lineTo(side * 188, 10 + deflect * 0.48);
    ctx.strokeStyle = "rgba(70,58,38,0.4)"; ctx.lineWidth = 1.2; ctx.stroke();
    // Wing strut down to the fuselage.
    ctx.beginPath();
    ctx.moveTo(side * 92, 8); ctx.lineTo(side * 20, 44);
    ctx.strokeStyle = "#8a7a58"; ctx.lineWidth = 4; ctx.stroke();
    // Nav light: red left, green right, strobing.
    const strobe = (t * 1.5) % 1 < 0.07;
    ctx.beginPath(); ctx.arc(side * 200, 3 + deflect * 0.45, strobe ? 7 : 4.4, 0, Math.PI * 2);
    ctx.fillStyle = side < 0 ? "#ff3b30" : "#2ee66b";
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = strobe ? 26 : 12;
    ctx.fill(); ctx.shadowBlur = 0;
  };
  wing(-1); wing(1);

  // Tailplane + fin with rudder deflection.
  ctx.beginPath();
  ctx.moveTo(-64, 92); ctx.lineTo(0, 80); ctx.lineTo(64, 92); ctx.lineTo(58, 104); ctx.lineTo(-58, 104);
  ctx.closePath(); ctx.fillStyle = "#e7dcc0"; ctx.fill();
  ctx.strokeStyle = "rgba(70,58,38,0.35)"; ctx.lineWidth = 1.3; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-7, 104); ctx.quadraticCurveTo(-9, 46, 0, 34);
  ctx.quadraticCurveTo(10, 48, 8 + plane.rudder * 9, 104);
  ctx.closePath();
  const finG = ctx.createLinearGradient(0, 34, 0, 104);
  finG.addColorStop(0, "#12a0ab"); finG.addColorStop(1, "#0b5f68");
  ctx.fillStyle = finG; ctx.fill();
  ctx.fillStyle = "#f7f2df";
  ctx.font = "700 17px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("KR", plane.rudder * 4, 82);

  // Fuselage: cream body, teal cheatline, cabin glass, cowling.
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.bezierCurveTo(24, -88, 30, -52, 28, -18);
  ctx.bezierCurveTo(26, 30, 18, 78, 9, 108);
  ctx.lineTo(-9, 108);
  ctx.bezierCurveTo(-18, 78, -26, 30, -28, -18);
  ctx.bezierCurveTo(-30, -52, -24, -88, 0, -96);
  ctx.closePath();
  const bodyG = ctx.createLinearGradient(-30, 0, 30, 0);
  bodyG.addColorStop(0, "#cdbd97"); bodyG.addColorStop(0.32, "#f6efdb");
  bodyG.addColorStop(0.55, "#fffaf0"); bodyG.addColorStop(1, "#bfae86");
  ctx.fillStyle = bodyG; ctx.fill();
  ctx.strokeStyle = "rgba(70,58,38,0.4)"; ctx.lineWidth = 1.5; ctx.stroke();
  // Cheatline.
  ctx.beginPath();
  ctx.moveTo(-27, 6); ctx.quadraticCurveTo(0, 16, 27, 6);
  ctx.lineTo(24, 26); ctx.quadraticCurveTo(0, 36, -24, 26);
  ctx.closePath(); ctx.fillStyle = "#0f7d86"; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-24, 30); ctx.quadraticCurveTo(0, 40, 24, 30);
  ctx.lineTo(22, 38); ctx.quadraticCurveTo(0, 48, -22, 38);
  ctx.closePath(); ctx.fillStyle = "#e8a33d"; ctx.fill();
  // Cabin windows with sky reflection.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 8, -44); ctx.lineTo(side * 24, -38);
    ctx.lineTo(side * 25, -8); ctx.lineTo(side * 8, -12);
    ctx.closePath();
    const glass = ctx.createLinearGradient(0, -46, 0, -6);
    glass.addColorStop(0, "#bfe6f4"); glass.addColorStop(0.5, "#4d84a8"); glass.addColorStop(1, "#274b66");
    ctx.fillStyle = glass; ctx.fill();
    ctx.strokeStyle = "rgba(30,44,58,0.6)"; ctx.lineWidth = 1.2; ctx.stroke();
  }
  // Windshield.
  ctx.beginPath();
  ctx.moveTo(-17, -58); ctx.quadraticCurveTo(0, -70, 17, -58);
  ctx.lineTo(15, -44); ctx.quadraticCurveTo(0, -52, -15, -44);
  ctx.closePath();
  const shield = ctx.createLinearGradient(0, -70, 0, -42);
  shield.addColorStop(0, "#d8f2fc"); shield.addColorStop(1, "#5d97b8");
  ctx.fillStyle = shield; ctx.fill();
  // Cowling + spinner + prop blur disc.
  ctx.beginPath(); ctx.ellipse(0, -88, 19, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#0f7d86"; ctx.fill();
  const propR = 74;
  ctx.beginPath(); ctx.ellipse(0, -92, propR, propR * 0.30, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(40,44,50,${0.10 + plane.throttle * 0.13})`; ctx.fill();
  ctx.strokeStyle = `rgba(40,44,50,${0.28 + plane.throttle * 0.3})`;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -92, propR, propR * 0.30, 0, 0, Math.PI * 2); ctx.stroke();
  const bladeA = t * (6 + plane.throttle * 46);
  for (let bI = 0; bI < 2; bI++) {
    const a = bladeA + bI * Math.PI;
    ctx.beginPath();
    ctx.moveTo(0, -92);
    ctx.lineTo(Math.cos(a) * propR, -92 + Math.sin(a) * propR * 0.30);
    ctx.strokeStyle = "rgba(34,36,40,0.55)"; ctx.lineWidth = 6; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, -92, 8, 0, Math.PI * 2);
  ctx.fillStyle = "#e8a33d"; ctx.fill();
  ctx.beginPath(); ctx.arc(-2.5, -95, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = "#ffe2ae"; ctx.fill();
  // Fixed gear with wheel spats.
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 14, 34); ctx.lineTo(side * 34, 66);
    ctx.strokeStyle = "#6e6046"; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(side * 36, 74, 9, 15, side * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = "#0f7d86"; ctx.fill();
    ctx.beginPath(); ctx.ellipse(side * 36, 82, 6.4, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#22262c"; ctx.fill();
  }
  // Beacon.
  if ((t * 1.1) % 1 < 0.1) {
    ctx.beginPath(); ctx.arc(0, 40, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#ff3b30"; ctx.shadowColor = "#ff3b30"; ctx.shadowBlur = 24;
    ctx.fill(); ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function drawCockpit(ctx, w, h, plane, t) {
  // Windshield frame, glareshield, six lit gauges and a yoke that moves.
  const dashY = h * 0.74;
  ctx.save();
  // Nose cowling.
  ctx.beginPath();
  ctx.moveTo(w * 0.34, dashY); ctx.quadraticCurveTo(w * 0.5, h * 0.60, w * 0.66, dashY);
  ctx.lineTo(w * 0.66, dashY + 30); ctx.lineTo(w * 0.34, dashY + 30);
  ctx.closePath();
  const nose = ctx.createLinearGradient(0, h * 0.6, 0, dashY + 30);
  nose.addColorStop(0, "#12a0ab"); nose.addColorStop(1, "#0a565f");
  ctx.fillStyle = nose; ctx.fill();
  // Prop arc.
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.575, w * 0.085, h * 0.026, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(30,34,40,${0.08 + plane.throttle * 0.1})`; ctx.fill();
  ctx.strokeStyle = "rgba(30,34,40,0.3)"; ctx.lineWidth = 3; ctx.stroke();
  // Pillars.
  ctx.fillStyle = "#1c242e";
  for (const side of [0, 1]) {
    ctx.beginPath();
    const x0 = side ? w : 0, x1 = side ? w * 0.86 : w * 0.14;
    ctx.moveTo(x0, 0); ctx.lineTo(x1, 0); ctx.lineTo(side ? w * 0.94 : w * 0.06, dashY);
    ctx.lineTo(x0, dashY); ctx.closePath(); ctx.fill();
  }
  ctx.fillRect(0, 0, w, h * 0.045);
  // Panel.
  const panel = ctx.createLinearGradient(0, dashY, 0, h);
  panel.addColorStop(0, "#2a333f"); panel.addColorStop(1, "#141a22");
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(0, dashY + 26);
  ctx.quadraticCurveTo(w / 2, dashY - 34, w, dashY + 26);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(140,200,220,0.25)"; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  return { dashY };
}

export { clamp, lerp, css, mix3 };
