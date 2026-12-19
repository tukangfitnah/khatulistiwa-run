// Khatulistiwa Run — HUD, instruments and screens.
// Compass tape, speed and altitude tapes, flight-path marker, ring
// guidance, a lit six-pack of gauges, an archipelago minimap, and the
// title / briefing / results screens. Everything is drawn, nothing loaded.

import { ISLANDS, RUNWAY, WORLD } from "./world.js";
import { clamp } from "./render.js";

const FONT = '"Segoe UI", system-ui, sans-serif';
const INK = "#eaf6ff";
const DIM = "rgba(210,232,246,0.72)";
const ACCENT = "#ffb43c";
const TEAL = "#2fd4e0";

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = "rgba(8,20,34,0.66)";
  ctx.fill();
  ctx.strokeStyle = "rgba(120,200,230,0.35)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function text(ctx, s, x, y, size, color = INK, align = "left", weight = 600) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

export function drawHud(ctx, w, h, state, t) {
  const { plane, course } = state;
  const kts = plane.speed * 1.94384;
  const feet = plane.y * 3.28084;
  const hdgDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;

  // ---- Compass tape ---------------------------------------------------------
  const tapeW = Math.min(460, w * 0.42), tapeX = w / 2 - tapeW / 2, tapeY = 16;
  panel(ctx, tapeX, tapeY, tapeW, 40, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(tapeX, tapeY, tapeW, 40, 10); ctx.clip();
  const pxPerDeg = tapeW / 90;
  for (let d = -60; d <= 60; d += 5) {
    const deg = Math.round(hdgDeg / 5) * 5 + d;
    const x = w / 2 + (deg - hdgDeg) * pxPerDeg;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? INK : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, tapeY + 26); ctx.lineTo(x, tapeY + (major ? 14 : 20)); ctx.stroke();
    if (major) {
      const label = { 0: "N", 90: "E", 180: "S", 270: "W" }[norm] || String(norm / 10).padStart(2, "0");
      text(ctx, label, x, tapeY + 9, 12, norm % 90 === 0 ? ACCENT : INK, "center", 700);
    }
  }
  // Next-ring bearing bug.
  if (state.nextRingPos) {
    const brg = Math.atan2(state.nextRingPos.x - plane.x, state.nextRingPos.z - plane.z) * 180 / Math.PI;
    let rel = ((brg - hdgDeg + 540) % 360) - 180;
    rel = clamp(rel, -44, 44);
    const x = w / 2 + rel * pxPerDeg;
    ctx.beginPath();
    ctx.moveTo(x, tapeY + 40); ctx.lineTo(x - 7, tapeY + 29); ctx.lineTo(x + 7, tapeY + 29);
    ctx.closePath(); ctx.fillStyle = ACCENT; ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(w / 2, tapeY + 40); ctx.lineTo(w / 2 - 8, tapeY + 52); ctx.lineTo(w / 2 + 8, tapeY + 52);
  ctx.closePath(); ctx.fillStyle = "#ffffff"; ctx.fill();
  text(ctx, `${String(Math.round(hdgDeg)).padStart(3, "0")}°`, w / 2, tapeY + 66, 17, INK, "center", 800);

  // ---- Speed tape (left) and altitude tape (right) --------------------------
  const tape = (x, value, step, unit, label, warn) => {
    const th = Math.min(330, h * 0.46), ty = h * 0.30;
    panel(ctx, x, ty, 86, th, 10);
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, ty, 86, th, 10); ctx.clip();
    const midY = ty + th / 2;
    const base = Math.round(value / step) * step;
    for (let k = -6; k <= 6; k++) {
      const v = base + k * step;
      const y = midY - (v - value) * (th / (step * 7));
      if (y < ty + 8 || y > ty + th - 8) continue;
      ctx.strokeStyle = DIM; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 58, y); ctx.lineTo(x + 78, y); ctx.stroke();
      text(ctx, String(v), x + 52, y, 13, DIM, "right", 600);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.roundRect(x + 4, ty + th / 2 - 19, 78, 38, 8);
    ctx.fillStyle = warn ? "rgba(190,40,32,0.9)" : "rgba(10,42,66,0.92)";
    ctx.fill();
    ctx.strokeStyle = warn ? "#ffb0a8" : TEAL; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, String(Math.round(value)), x + 43, ty + th / 2 - 2, 22, "#ffffff", "center", 800);
    text(ctx, unit, x + 43, ty + th / 2 + 24, 10, DIM, "center", 700);
    text(ctx, label, x + 43, ty - 14, 11, DIM, "center", 700);
  };
  tape(18, kts, 10, "KNOTS", "AIRSPEED", plane.stalled);
  tape(w - 104, feet, 200, "FEET", "ALTITUDE", plane.y - state.ground < 60 && plane.vy < -6);

  // Vertical speed readout under the altitude tape.
  const vsi = plane.vy * 196.85;
  text(ctx, `${vsi >= 0 ? "+" : ""}${Math.round(vsi)} fpm`, w - 61, h * 0.30 + Math.min(330, h * 0.46) + 20,
    13, Math.abs(vsi) > 900 ? "#ff9d8a" : DIM, "center", 700);

  // ---- Flight-path marker + pitch ladder ------------------------------------
  const cx = w / 2, cy = h * 0.52;
  ctx.strokeStyle = "rgba(234,246,255,0.4)";
  ctx.lineWidth = 1.4;
  for (const deg of [-20, -10, 10, 20]) {
    const y = cy - (deg - plane.pitch * 180 / Math.PI) * 6.2;
    if (y < 90 || y > h - 150) continue;
    const len = deg % 20 === 0 ? 92 : 62;
    ctx.save();
    ctx.translate(cx, y);
    ctx.rotate(-plane.roll * 0.55);
    ctx.beginPath();
    ctx.moveTo(-len, 0); ctx.lineTo(-34, 0); ctx.lineTo(-34, deg > 0 ? 7 : -7);
    ctx.moveTo(len, 0); ctx.lineTo(34, 0); ctx.lineTo(34, deg > 0 ? 7 : -7);
    ctx.stroke();
    text(ctx, String(Math.abs(deg)), -len - 8, 0, 11, DIM, "right", 600);
    text(ctx, String(Math.abs(deg)), len + 8, 0, 11, DIM, "left", 600);
    ctx.restore();
  }
  const fpmY = cy + clamp(-plane.vy * 2.4, -70, 90);
  ctx.strokeStyle = TEAL; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, fpmY, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 30, fpmY); ctx.lineTo(cx - 13, fpmY);
  ctx.moveTo(cx + 13, fpmY); ctx.lineTo(cx + 30, fpmY);
  ctx.moveTo(cx, fpmY - 24); ctx.lineTo(cx, fpmY - 13);
  ctx.stroke();

  // ---- Score block (top left) ------------------------------------------------
  panel(ctx, 18, 16, 232, 104, 12);
  const total = course ? course.rings.length : 0;
  text(ctx, course ? course.name.toUpperCase() : "FREE FLIGHT", 34, 38, 12, TEAL, "left", 800);
  text(ctx, `${state.score.toLocaleString("en-US")} pts`, 34, 66, 27, "#ffffff", "left", 800);
  if (state.combo > 1)
    text(ctx, `COMBO ×${state.combo}`, 34 + ctx.measureText(`${state.score.toLocaleString("en-US")} pts`).width + 34, 66, 15, ACCENT, "left", 800);
  text(ctx, total
    ? `Ring ${Math.min(state.nextRing + 1, total)}/${total} · ${fmtTime(state.elapsed)}`
    : `Airborne ${fmtTime(state.elapsed)}`, 34, 96, 14, DIM, "left", 600);

  // ---- Next ring guidance -----------------------------------------------------
  if (state.nextRingPos && state.phase === "fly") {
    const dx = state.nextRingPos.x - plane.x, dz = state.nextRingPos.z - plane.z;
    const dist = Math.hypot(dx, dz, state.nextRingPos.y - plane.y);
    const label = state.nextRingPos.label || "Ring";
    panel(ctx, w / 2 - 150, h - 168, 300, 46, 12);
    text(ctx, `▸ ${label} · ${dist >= 1000 ? (dist / 1000).toFixed(1) + " km" : Math.round(dist) + " m"}`,
      w / 2, h - 145, 16, ACCENT, "center", 800);
  } else if (state.phase === "land") {
    panel(ctx, w / 2 - 190, h - 168, 380, 46, 12);
    text(ctx, `▸ Land on ${RUNWAY.name} — follow the approach lights`,
      w / 2, h - 145, 15, ACCENT, "center", 800);
  }

  // ---- Fuel + throttle (bottom left) -----------------------------------------
  panel(ctx, 18, h - 92, 196, 74, 12);
  text(ctx, "FUEL", 34, h - 72, 11, DIM, "left", 800);
  ctx.beginPath(); ctx.roundRect(34, h - 62, 164, 12, 6);
  ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.fill();
  ctx.beginPath(); ctx.roundRect(34, h - 62, 164 * clamp(state.fuel, 0, 1), 12, 6);
  ctx.fillStyle = state.fuel < 0.18 ? "#ff5a4a" : "#57d98a"; ctx.fill();
  text(ctx, "THROTTLE", 34, h - 38, 11, DIM, "left", 800);
  ctx.beginPath(); ctx.roundRect(34, h - 28, 164, 10, 5);
  ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.fill();
  ctx.beginPath(); ctx.roundRect(34, h - 28, 164 * plane.throttle, 10, 5);
  ctx.fillStyle = ACCENT; ctx.fill();

  // ---- Warnings ---------------------------------------------------------------
  const warnings = [];
  if (plane.stalled) warnings.push(["STALL — nose down, add power", "#ff5a4a"]);
  if (state.fuel < 0.18 && state.phase !== "done") warnings.push(["LOW FUEL — land at Kota Pelabuhan", ACCENT]);
  if (plane.y - state.ground < 45 && plane.vy < -7 && !plane.onGround)
    warnings.push(["SINK RATE", "#ff5a4a"]);
  if (state.windLabel) warnings.push([state.windLabel, DIM]);
  warnings.forEach(([msg, color], i) => {
    const blink = color === "#ff5a4a" && (t * 2.4) % 1 < 0.45;
    if (blink) return;
    panel(ctx, w / 2 - 190, 104 + i * 40, 380, 34, 9);
    text(ctx, msg, w / 2, 121 + i * 40, 15, color, "center", 800);
  });

  // ---- Message toast ------------------------------------------------------------
  if (state.toast && t < state.toast.until) {
    const a = clamp((state.toast.until - t) / 0.5, 0, 1);
    ctx.globalAlpha = a;
    text(ctx, state.toast.text, w / 2, h * 0.30, 30, state.toast.color || "#ffffff", "center", 800);
    if (state.toast.sub)
      text(ctx, state.toast.sub, w / 2, h * 0.30 + 36, 16, DIM, "center", 600);
    ctx.globalAlpha = 1;
  }

  drawMinimap(ctx, w, h, state, t);
  if (state.view === "cockpit") drawGauges(ctx, w, h, state, t, true);
  else drawGauges(ctx, w, h, state, t, false);
}

function drawMinimap(ctx, w, h, state, t) {
  const size = Math.min(196, h * 0.27), x = w - size - 18, y = 16;
  panel(ctx, x, y, size, size, 12);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 12); ctx.clip();
  ctx.fillStyle = "#0d3550";
  ctx.fillRect(x, y, size, size);
  const toMap = (wx, wz) => [
    x + ((wx + WORLD / 2) / WORLD) * size,
    y + ((wz + WORLD / 2) / WORLD) * size,
  ];
  for (const isl of ISLANDS) {
    const [mx, my] = toMap(isl.x, isl.z);
    const r = (isl.r / WORLD) * size;
    ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fillStyle = isl.kind === "volcano" ? "#7a6a58" : isl.kind === "atoll" ? "#e6d9ae" : "#4d8a52";
    ctx.fill();
    if (isl.kind === "volcano") {
      ctx.beginPath(); ctx.arc(mx, my, r * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = "#c2543a"; ctx.fill();
    }
  }
  // Runway tick.
  const [rx0, ry0] = toMap(RUNWAY.x - RUNWAY.length / 2, RUNWAY.z);
  const [rx1] = toMap(RUNWAY.x + RUNWAY.length / 2, RUNWAY.z);
  ctx.strokeStyle = "#f2f5f7"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(rx1, ry0); ctx.stroke();
  // Course line + rings.
  if (state.course) {
    ctx.strokeStyle = "rgba(255,180,60,0.55)"; ctx.lineWidth = 1.4;
    ctx.beginPath();
    state.course.rings.forEach((ring, i) => {
      const [mx, my] = toMap(ring.x, ring.z);
      i ? ctx.lineTo(mx, my) : ctx.moveTo(mx, my);
    });
    ctx.stroke();
    state.course.rings.forEach((ring, i) => {
      const [mx, my] = toMap(ring.x, ring.z);
      ctx.beginPath(); ctx.arc(mx, my, i === state.nextRing ? 4.6 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = i < state.nextRing ? "#57d98a" : i === state.nextRing ? ACCENT : "#9fd8ea";
      ctx.fill();
    });
  }
  // Traffic.
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  for (const tr of state.traffic || []) {
    const [mx, my] = toMap(tr.x, tr.z);
    ctx.fillRect(mx - 1.6, my - 1.6, 3.2, 3.2);
  }
  // Player arrow.
  const [px, py] = toMap(state.plane.x, state.plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.4, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.4, 6);
  ctx.closePath();
  ctx.fillStyle = "#ffffff"; ctx.fill();
  ctx.strokeStyle = "#0a2a42"; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();
  ctx.restore();
  text(ctx, "KEPULAUAN KHATULISTIWA", x + size / 2, y + size + 13, 10, DIM, "center", 800);
}

// Six lit gauges: airspeed, attitude, altimeter, heading, VSI, throttle.
function drawGauges(ctx, w, h, state, t, cockpit) {
  const plane = state.plane;
  const r = cockpit ? Math.min(58, h * 0.082) : Math.min(40, h * 0.058);
  const gap = r * 2.28;
  const startX = w / 2 - gap * 2.5;
  const cy = cockpit ? h * 0.885 : h - r - 16;
  if (!cockpit) panel(ctx, startX - r - 16, cy - r - 14, gap * 5 + r * 2 + 32, r * 2 + 30, 16);

  const gauge = (i, label, draw) => {
    const gx = startX + i * gap;
    ctx.beginPath(); ctx.arc(gx, cy, r, 0, Math.PI * 2);
    const face = ctx.createRadialGradient(gx, cy - r * 0.3, r * 0.1, gx, cy, r);
    face.addColorStop(0, "#1d2c3c"); face.addColorStop(1, "#0a141f");
    ctx.fillStyle = face; ctx.fill();
    ctx.strokeStyle = "rgba(150,215,240,0.55)"; ctx.lineWidth = 2; ctx.stroke();
    // Backlight glow.
    ctx.beginPath(); ctx.arc(gx, cy, r - 3, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,190,110,0.20)"; ctx.lineWidth = 4; ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.arc(gx, cy, r - 4, 0, Math.PI * 2); ctx.clip();
    draw(gx, cy);
    ctx.restore();
    text(ctx, label, gx, cy + r * 0.78, Math.max(8, r * 0.2), DIM, "center", 800);
  };
  const needle = (gx, gy, angle, color = ACCENT, len = 0.78) => {
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, r * 0.07);
    ctx.beginPath();
    ctx.moveTo(gx - Math.cos(angle) * r * 0.16, gy - Math.sin(angle) * r * 0.16);
    ctx.lineTo(gx + Math.cos(angle) * r * len, gy + Math.sin(angle) * r * len);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(gx, gy, r * 0.1, 0, Math.PI * 2);
    ctx.fillStyle = "#e8f2f8"; ctx.fill();
  };
  const ticks = (gx, gy, n, a0, a1, labels) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      const major = i % 2 === 0;
      ctx.strokeStyle = major ? INK : DIM; ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * r * 0.8, gy + Math.sin(a) * r * 0.8);
      ctx.lineTo(gx + Math.cos(a) * r * (major ? 0.66 : 0.72), gy + Math.sin(a) * r * (major ? 0.66 : 0.72));
      ctx.stroke();
      if (labels && labels[i] !== undefined)
        text(ctx, labels[i], gx + Math.cos(a) * r * 0.5, gy + Math.sin(a) * r * 0.5,
          Math.max(9, r * 0.26), INK, "center", 700);
    }
  };

  const kts = plane.speed * 1.94384;
  gauge(0, "KNOTS", (gx, gy) => {
    ticks(gx, gy, 12, Math.PI * 0.75, Math.PI * 2.25,
      { 0: "0", 2: "40", 4: "80", 6: "120", 8: "160", 10: "200", 12: "240" });
    // Green arc + stall band.
    ctx.strokeStyle = "#57d98a"; ctx.lineWidth = r * 0.09;
    ctx.beginPath(); ctx.arc(gx, gy, r * 0.86, Math.PI * 0.75 + (55 / 240) * Math.PI * 1.5,
      Math.PI * 0.75 + (165 / 240) * Math.PI * 1.5); ctx.stroke();
    ctx.strokeStyle = "#ff5a4a";
    ctx.beginPath(); ctx.arc(gx, gy, r * 0.86, Math.PI * 0.75, Math.PI * 0.75 + (52 / 240) * Math.PI * 1.5); ctx.stroke();
    needle(gx, gy, Math.PI * 0.75 + clamp(kts, 0, 240) / 240 * Math.PI * 1.5);
  });
  gauge(1, "ATTITUDE", (gx, gy) => {
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(-plane.roll);
    const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.5;
    ctx.fillStyle = "#3d7ab8";
    ctx.fillRect(-r, -r + pitchPx, r * 2, r - pitchPx);
    ctx.fillStyle = "#8a6a44";
    ctx.fillRect(-r, pitchPx, r * 2, r);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-r, pitchPx); ctx.lineTo(r, pitchPx); ctx.stroke();
    ctx.restore();
    // Fixed aeroplane symbol.
    ctx.strokeStyle = ACCENT; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gx - r * 0.55, gy); ctx.lineTo(gx - r * 0.16, gy); ctx.lineTo(gx - r * 0.16, gy + r * 0.14);
    ctx.moveTo(gx + r * 0.55, gy); ctx.lineTo(gx + r * 0.16, gy); ctx.lineTo(gx + r * 0.16, gy + r * 0.14);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(gx, gy, 3, 0, Math.PI * 2); ctx.fillStyle = ACCENT; ctx.fill();
  });
  gauge(2, "ALT FT", (gx, gy) => {
    ticks(gx, gy, 10, -Math.PI / 2, Math.PI * 1.5,
      { 0: "0", 1: "1", 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9" });
    const feet = plane.y * 3.28084;
    needle(gx, gy, -Math.PI / 2 + (feet % 1000) / 1000 * Math.PI * 2, "#ffffff", 0.8);
    needle(gx, gy, -Math.PI / 2 + (feet % 10000) / 10000 * Math.PI * 2, ACCENT, 0.52);
    text(ctx, String(Math.round(feet)), gx, gy + r * 0.42, Math.max(9, r * 0.26), TEAL, "center", 800);
  });
  gauge(3, "HEADING", (gx, gy) => {
    const hdg = plane.heading;
    for (let d = 0; d < 360; d += 30) {
      const a = -Math.PI / 2 + (d * Math.PI / 180) - hdg;
      const label = { 0: "N", 90: "E", 180: "S", 270: "W" }[d];
      if (!label) { ctx.strokeStyle = DIM; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(gx + Math.cos(a) * r * 0.8, gy + Math.sin(a) * r * 0.8); ctx.lineTo(gx + Math.cos(a) * r * 0.92, gy + Math.sin(a) * r * 0.92); ctx.stroke(); continue; }
      text(ctx, label, gx + Math.cos(a) * r * 0.62, gy + Math.sin(a) * r * 0.62,
        Math.max(10, r * 0.3), d % 90 === 0 ? ACCENT : INK, "center", 800);
      ctx.strokeStyle = DIM; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * r * 0.82, gy + Math.sin(a) * r * 0.82);
      ctx.lineTo(gx + Math.cos(a) * r * 0.92, gy + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(gx, gy - r * 0.34); ctx.lineTo(gx - r * 0.13, gy + r * 0.2);
    ctx.lineTo(gx, gy + r * 0.08); ctx.lineTo(gx + r * 0.13, gy + r * 0.2);
    ctx.closePath(); ctx.fillStyle = "#ffffff"; ctx.fill();
  });
  gauge(4, "VSI", (gx, gy) => {
    ticks(gx, gy, 8, Math.PI * 0.85, Math.PI * 2.15,
      { 0: "-2", 2: "-1", 4: "0", 6: "1", 8: "2" });
    const vsi = clamp(plane.vy * 196.85 / 1000, -2, 2);
    needle(gx, gy, Math.PI * 1.5 + (vsi / 2) * Math.PI * 0.65, "#ffffff");
  });
  gauge(5, "POWER", (gx, gy) => {
    ticks(gx, gy, 10, Math.PI * 0.75, Math.PI * 2.25, {});
    ctx.strokeStyle = "#57d98a"; ctx.lineWidth = r * 0.09;
    ctx.beginPath(); ctx.arc(gx, gy, r * 0.86, Math.PI * 0.75, Math.PI * 0.75 + plane.throttle * Math.PI * 1.5);
    ctx.stroke();
    needle(gx, gy, Math.PI * 0.75 + plane.throttle * Math.PI * 1.5);
    text(ctx, `${Math.round(plane.throttle * 100)}%`, gx, gy + r * 0.42,
      Math.max(10, r * 0.3), TEAL, "center", 800);
  });

  if (cockpit) {
    // Yoke that rolls and pushes with the controls.
    const yx = w / 2, yy = h * 0.965;
    ctx.save();
    ctx.translate(yx, yy + plane.elevator * 14);
    ctx.rotate(-plane.roll * 0.7);
    ctx.strokeStyle = "#10161e"; ctx.lineWidth = 13; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-86, -26); ctx.quadraticCurveTo(-40, 6, 0, 4);
    ctx.quadraticCurveTo(40, 6, 86, -26);
    ctx.stroke();
    ctx.strokeStyle = "#2c3947"; ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-86, -26); ctx.quadraticCurveTo(-40, 6, 0, 4);
    ctx.quadraticCurveTo(40, 6, 86, -26);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 4, 17, 0, Math.PI * 2);
    ctx.fillStyle = "#1c2733"; ctx.fill();
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, "KR", 0, 4, 13, TEAL, "center", 800);
    ctx.restore();
  }
}

// ---- Screens ------------------------------------------------------------------
export function drawTitle(ctx, w, h, state, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(4,14,28,0.18)");
  grad.addColorStop(0.62, "rgba(4,14,28,0.34)");
  grad.addColorStop(1, "rgba(4,14,28,0.78)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  text(ctx, "KHATULISTIWA RUN", w / 2, h * 0.155, Math.min(74, w * 0.058), "#ffffff", "center", 900);
  text(ctx, "24 RINGS · 6 ISLANDS · 1 VOLCANO · 1 HARBOUR LANDING",
    w / 2, h * 0.155 + 52, 16, ACCENT, "center", 800);
  text(ctx, "Thread the glowing gates over an equatorial archipelago, then bring her home to Kota Pelabuhan.",
    w / 2, h * 0.155 + 84, 16, DIM, "center", 600);

  // Course cards.
  const cards = state.courses;
  const cardW = Math.min(330, w * 0.28), cardH = 158, gap = 22;
  const totalW = cardW * cards.length + gap * (cards.length - 1);
  const startX = w / 2 - totalW / 2, cardY = h * 0.40;
  state.cardRects = cards.map((course, i) => {
    const x = startX + i * (cardW + gap);
    const selected = i === state.selectedCourse;
    ctx.beginPath(); ctx.roundRect(x, cardY, cardW, cardH, 16);
    ctx.fillStyle = selected ? "rgba(10,52,78,0.92)" : "rgba(8,24,42,0.82)";
    ctx.fill();
    ctx.strokeStyle = selected ? ACCENT : "rgba(120,200,230,0.4)";
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();
    text(ctx, `${i + 1}`, x + 30, cardY + 34, 15, ACCENT, "center", 900);
    text(ctx, course.name, x + 52, cardY + 34, 21, "#ffffff", "left", 800);
    text(ctx, `${course.rings.length} rings · ${course.weatherLabel}`, x + 24, cardY + 66, 14, TEAL, "left", 700);
    wrapText(ctx, course.brief, x + 24, cardY + 94, cardW - 48, 19, 14, DIM);
    const best = state.best[course.id];
    text(ctx, best ? `Best ${best.score.toLocaleString("en-US")} pts · ${fmtTime(best.time)}` : "No time set yet",
      x + 24, cardY + cardH - 22, 13, best ? ACCENT : DIM, "left", 700);
    return { x, y: cardY, w: cardW, h: cardH };
  });

  const by = cardY + cardH + 34;
  text(ctx, "Weather  [1-4 on the cards' course]      Free flight  [F]      Squall challenge  [X]",
    w / 2, by, 14, DIM, "center", 600);
  const pulse = 0.82 + 0.18 * Math.sin(t * 3.2);
  ctx.globalAlpha = pulse;
  text(ctx, "PRESS ENTER OR CLICK A COURSE TO FLY", w / 2, by + 42, 22, "#ffffff", "center", 900);
  ctx.globalAlpha = 1;
  text(ctx, "Arrows/WASD fly · Shift/Ctrl throttle · Space brake · C camera · M mouse steer · P pause · H help",
    w / 2, h - 30, 14, DIM, "center", 600);
}

function wrapText(ctx, s, x, y, maxW, lineH, size, color) {
  ctx.font = `600 ${size}px ${FONT}`;
  const words = s.split(" ");
  let line = "", yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, yy, size, color, "left", 600);
      line = word; yy += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, yy, size, color, "left", 600);
}

export function drawHelp(ctx, w, h) {
  ctx.fillStyle = "rgba(4,12,24,0.72)";
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(720, w * 0.86), bh = Math.min(560, h * 0.86);
  const x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 18);
  text(ctx, "HOW TO FLY", w / 2, y + 44, 28, "#ffffff", "center", 900);
  const rows = [
    ["↑ / W  ·  ↓ / S", "Pitch — nose down / nose up (stick)"],
    ["← →  ·  A D", "Bank and turn"],
    ["Q / E", "Rudder"],
    ["Shift / Ctrl", "Throttle up / down  (also + / −)"],
    ["Space", "Wheel brakes on the ground, airbrake in flight"],
    ["C", "Chase ⇄ cockpit camera"],
    ["M", "Mouse steering on/off — move to bank and pitch"],
    ["1 · 2 · 3 · 4", "Weather: dawn, midday, squall, night"],
    ["P / Esc", "Pause"],
    ["R", "Restart the course"],
    ["H", "This help"],
  ];
  rows.forEach(([key, what], i) => {
    const ry = y + 96 + i * 34;
    text(ctx, key, x + 56, ry, 16, ACCENT, "left", 800);
    text(ctx, what, x + 250, ry, 16, INK, "left", 600);
  });
  text(ctx, "Fly through the amber ring — centre hits score a bullseye and build your combo.",
    w / 2, y + bh - 66, 15, DIM, "center", 600);
  text(ctx, "After the last ring, land on RWY 09: gentle sink, on the centreline, then brake to a stop.",
    w / 2, y + bh - 40, 15, DIM, "center", 600);
}

export function drawResults(ctx, w, h, state, t) {
  ctx.fillStyle = "rgba(4,12,24,0.55)";
  ctx.fillRect(0, 0, w, h);
  const bw = Math.min(620, w * 0.88), bh = 470;
  const x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 20);
  const r = state.result;
  text(ctx, r.title, w / 2, y + 52, 34, "#ffffff", "center", 900);
  text(ctx, r.subtitle, w / 2, y + 92, 16, DIM, "center", 600);
  // Medal.
  if (r.medal) {
    const mx = w / 2, my = y + 152;
    ctx.beginPath(); ctx.arc(mx, my, 34, 0, Math.PI * 2);
    ctx.fillStyle = r.medal.color; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, r.medal.letter, mx, my + 1, 30, "#20303f", "center", 900);
    text(ctx, r.medal.label, mx, my + 56, 14, r.medal.color, "center", 800);
  }
  const rows = r.rows;
  rows.forEach(([label, value], i) => {
    const ry = y + 238 + i * 32;
    text(ctx, label, x + 70, ry, 16, DIM, "left", 600);
    text(ctx, value, x + bw - 70, ry, 16, INK, "right", 800);
  });
  const pulse = 0.82 + 0.18 * Math.sin(t * 3.2);
  ctx.globalAlpha = pulse;
  text(ctx, "ENTER — fly again      ESC — course menu", w / 2, y + bh - 34, 16, "#ffffff", "center", 800);
  ctx.globalAlpha = 1;
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = "rgba(4,12,24,0.55)";
  ctx.fillRect(0, 0, w, h);
  text(ctx, "PAUSED", w / 2, h / 2 - 26, 44, "#ffffff", "center", 900);
  text(ctx, "P or Esc to resume · R to restart · H for help", w / 2, h / 2 + 24, 16, DIM, "center", 600);
}
