// Khatulistiwa Run — game logic.
// Take off from RWY 09 at Kota Pelabuhan, thread the ring course over six
// islands, then land back on the strip. Flight model: throttle, lift that
// fades into a stall, coordinated turns from bank, rudder, wind and gusts,
// ground roll with brakes, touchdown scoring by sink rate and centreline.
// Three courses, four weathers, traffic, birds, fuel, combo scoring and
// medals. Deterministic ?shot= scenes feed the entry screenshots.

import { COURSES, WEATHERS, RUNWAY, groundHeight } from "./world.js";
import { drawScene, drawPlayerPlane, clamp } from "./render.js";
import { drawHud, drawTitle, drawHelp, drawResults, drawPause, fmtTime } from "./hud.js";
import { Sound } from "./audio.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
if (!ctx) document.getElementById("fallback").style.display = "grid";

let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener("resize", resize);
resize();

const params = new URLSearchParams(location.search);
const shot = params.get("shot");

const sound = new Sound();
const best = {};
try {
  Object.assign(best, JSON.parse(localStorage.getItem("khatulistiwa-best") || "{}"));
} catch { /* private mode: bests just do not persist */ }

const state = {
  mode: "title",               // title | fly | results
  phase: "fly",                // fly | land | done
  paused: false,
  help: false,
  view: "chase",
  courses: COURSES.map((c) => ({ ...c, weatherLabel: WEATHERS[c.weather].label })),
  selectedCourse: 1,
  course: null,
  weather: WEATHERS.day,
  weatherKey: "day",
  rings: [],
  nextRing: 0,
  nextRingPos: null,
  score: 0,
  combo: 1,
  comboTimer: 0,
  elapsed: 0,
  fuel: 1,
  ground: 0,
  toast: null,
  result: null,
  best,
  cardRects: [],
  mouseSteer: false,
  windLabel: "",
  traffic: [],
  birds: { x: 2600, y: 300, z: 900 },
  plane: null,
  ringHits: 0,
  bullseyes: 0,
  touchdown: null,
  stallBeep: 0,
  freeFlight: false,
};

function freshPlane(airborne = false) {
  return {
    x: airborne ? -900 : RUNWAY.x - RUNWAY.length / 2 + 120,
    y: airborne ? 430 : RUNWAY.elev + 2.4,
    z: RUNWAY.z,
    heading: Math.PI / 2,
    pitch: 0, roll: 0,
    speed: airborne ? 58 : 0,
    vy: 0,
    throttle: airborne ? 0.72 : 0,
    aileron: 0, elevator: 0, rudder: 0,
    stalled: false,
    onGround: !airborne,
    airborneOnce: airborne,
  };
}
state.plane = freshPlane(true);

function makeTraffic() {
  const routes = [
    { cx: 1500, cz: 1900, r: 2100, y: 520, speed: 0.021, tone: "#f2e6d8" },
    { cx: -2600, cz: -2400, r: 2900, y: 880, speed: -0.016, tone: "#dcebf4" },
    { cx: 3600, cz: -1800, r: 1700, y: 640, speed: 0.026, tone: "#f6dcc8" },
    { cx: -1400, cz: 1400, r: 2600, y: 720, speed: -0.019, tone: "#e4f0e2" },
  ];
  return routes.map((route, i) => ({ ...route, phase: i * 1.7, x: 0, z: 0, bank: 0 }));
}
state.traffic = makeTraffic();

function toast(text, sub = "", color = "#ffffff", seconds = 2.6) {
  state.toast = { text, sub, color, until: performance.now() / 1000 + seconds };
}

function startCourse(index, weatherOverride = null, freeFlight = false) {
  const course = COURSES[index];
  state.course = freeFlight ? null : course;
  state.freeFlight = freeFlight;
  state.weatherKey = weatherOverride || course.weather;
  state.weather = WEATHERS[state.weatherKey];
  state.rings = freeFlight ? [] : course.rings;
  state.nextRing = 0;
  state.nextRingPos = state.rings[0] || null;
  state.phase = "fly";
  state.score = 0;
  state.combo = 1;
  state.comboTimer = 0;
  state.elapsed = 0;
  state.fuel = 1;
  state.ringHits = 0;
  state.bullseyes = 0;
  state.touchdown = null;
  state.result = null;
  state.paused = false;
  state.help = false;
  state.plane = freshPlane(false);
  state.mode = "fly";
  toast(freeFlight ? "Free flight" : course.name,
    freeFlight ? "Explore the archipelago — land anywhere flat, refuel on RWY 09"
      : `${course.rings.length} rings · ${state.weather.label} · full throttle (Shift) and rotate at 55 kt`,
    "#ffffff", 3.6);
}

// ---- Input -------------------------------------------------------------------
const keys = new Set();
let mouseX = 0, mouseY = 0;
window.addEventListener("keydown", (e) => {
  sound.ensure();
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (e.repeat) { keys.add(k); return; }
  keys.add(k);
  handleKey(k);
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("mousemove", (e) => {
  mouseX = (e.clientX / W) * 2 - 1;
  mouseY = (e.clientY / H) * 2 - 1;
});
canvas.addEventListener("click", (e) => {
  sound.ensure();
  if (state.mode === "title") {
    const hit = state.cardRects.findIndex((r) =>
      e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h);
    if (hit >= 0) { state.selectedCourse = hit; sound.click(); startCourse(hit); }
  }
});

function handleKey(k) {
  if (state.mode === "title") {
    if (k === "1" || k === "2" || k === "3") state.selectedCourse = Number(k) - 1;
    else if (k === "enter" || k === " ") startCourse(state.selectedCourse);
    else if (k === "f") startCourse(state.selectedCourse, null, true);
    else if (k === "x") startCourse(state.selectedCourse, "storm");
    else if (k === "h") state.help = !state.help;
    return;
  }
  if (state.mode === "results") {
    if (k === "enter") startCourse(state.selectedCourse, state.weatherKey, state.freeFlight);
    else if (k === "escape") { state.mode = "title"; state.plane = freshPlane(true); }
    return;
  }
  // Flying.
  if (k === "c") { state.view = state.view === "chase" ? "cockpit" : "chase"; sound.click(); }
  else if (k === "m") { state.mouseSteer = !state.mouseSteer; toast(state.mouseSteer ? "Mouse steering on" : "Mouse steering off", "", "#ffffff", 1.4); }
  else if (k === "p" || k === "escape") state.paused = !state.paused;
  else if (k === "h") state.help = !state.help;
  else if (k === "r") startCourse(state.selectedCourse, state.weatherKey, state.freeFlight);
  else if (k === "n") { sound.muted = !sound.muted; toast(sound.muted ? "Sound off" : "Sound on", "", "#ffffff", 1.2); }
  else if (["1", "2", "3", "4"].includes(k)) {
    state.weatherKey = ["dawn", "day", "storm", "night"][Number(k) - 1];
    state.weather = WEATHERS[state.weatherKey];
    toast(state.weather.label, "", "#ffffff", 1.4);
  }
}

// ---- Flight model --------------------------------------------------------------
function stepFlight(dt, t) {
  const p = state.plane;
  const up = keys.has("arrowup") || keys.has("w");
  const down = keys.has("arrowdown") || keys.has("s");
  const left = keys.has("arrowleft") || keys.has("a");
  const right = keys.has("arrowright") || keys.has("d");
  let pitchIn = (down ? 1 : 0) - (up ? 1 : 0);       // stick back = nose up
  let rollIn = (right ? 1 : 0) - (left ? 1 : 0);
  if (state.mouseSteer) {
    rollIn = clamp(mouseX * 1.6, -1, 1);
    pitchIn = clamp(-mouseY * 1.4, -1, 1);
  }
  p.aileron += (rollIn - p.aileron) * Math.min(1, dt * 7);
  p.elevator += (pitchIn - p.elevator) * Math.min(1, dt * 7);
  p.rudder = (keys.has("e") ? 1 : 0) - (keys.has("q") ? 1 : 0);

  if (keys.has("shift") || keys.has("+") || keys.has("=")) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (keys.has("control") || keys.has("-")) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
  const braking = keys.has(" ");

  state.ground = Math.max(groundHeight(p.x, p.z), -2);
  const groundY = Math.max(state.ground, 0) + 2.4;
  const wasGround = p.onGround;
  p.onGround = p.y <= groundY + 0.05 && p.vy <= 0.5;

  // Wind: steady trade wind from the east plus gusts in a squall.
  const gust = Math.sin(t * 0.9) * Math.sin(t * 0.37 + 2) * state.weather.gust;
  const windX = -(state.weather.wind + gust);
  const windZ = Math.sin(t * 0.23) * state.weather.gust * 0.6;
  state.windLabel = state.weatherKey === "storm"
    ? `Squall gusts ${Math.round((state.weather.wind + Math.abs(gust)) * 1.94)} kt` : "";

  const stallSpeed = 26;                                // m/s ≈ 50 kt
  p.stalled = !p.onGround && p.speed < stallSpeed && p.airborneOnce;

  if (p.onGround) {
    // Ground roll: thrust, drag, brakes, steering with rudder/aileron.
    const accel = p.throttle * 7.5 - p.speed * 0.045 - (braking ? 6.5 : 0);
    p.speed = Math.max(0, p.speed + accel * dt);
    p.heading += (p.rudder * 0.5 + p.aileron * 0.22) * dt * clamp(p.speed / 14, 0, 1);
    p.roll += (0 - p.roll) * Math.min(1, dt * 5);
    p.pitch += ((p.speed > 24 ? p.elevator * 0.16 : 0) - p.pitch) * Math.min(1, dt * 4);
    p.vy = 0;
    p.y = groundY;
    if (p.speed > 29 && p.elevator > 0.25) {
      p.onGround = false;
      p.airborneOnce = true;
      p.vy = 3.2;
      toast("Airborne", state.course ? `First ring: ${state.rings[0].label}` : "Climb away — the islands are yours",
        "#ffffff", 2.2);
    }
    // Refuel while stopped on the runway.
    if (p.speed < 1 && onRunway(p)) state.fuel = Math.min(1, state.fuel + dt * 0.25);
    // Rollout finish: stopped on the runway after the course.
    if (state.phase === "land" && p.speed < 1.2 && onRunway(p) && state.touchdown) finishCourse(true);
    if (state.freeFlight && p.speed < 1.2 && state.touchdown && state.elapsed > 20) {
      // Free flight just keeps going; nothing to finish.
    }
  } else {
    // Airborne: pitch/roll dynamics, energy exchange, lift and stall.
    const authority = clamp(p.speed / 42, 0.25, 1.25);
    p.pitch = clamp(p.pitch + p.elevator * 0.85 * authority * dt, -0.85, 0.85);
    if (p.stalled) p.pitch = clamp(p.pitch - dt * 0.55, -0.85, 0.85); // nose drops
    const targetRoll = p.aileron * 1.05;
    p.roll += (targetRoll - p.roll) * Math.min(1, dt * 3.4);
    // Coordinated turn from bank + rudder.
    const turnRate = (Math.tan(clamp(p.roll, -1.1, 1.1)) * 9.81) / Math.max(24, p.speed)
      + p.rudder * 0.14 * authority;
    p.heading += turnRate * dt;

    const thrust = p.throttle * 11.5 * (state.fuel > 0 ? 1 : 0);
    const drag = 0.0038 * p.speed * p.speed + Math.abs(p.roll) * 1.1 + (braking ? 4.5 : 0);
    const gravityAlong = -Math.sin(p.pitch) * 9.81;
    p.speed = clamp(p.speed + (thrust - drag + gravityAlong) * dt, 8, 118);

    const liftK = clamp((p.speed - stallSpeed * 0.72) / (stallSpeed * 0.9), 0, 1.25);
    const targetVy = Math.sin(p.pitch) * p.speed * liftK
      - (p.stalled ? 7.5 : 0)
      - Math.max(0, Math.abs(p.roll) - 0.7) * 6;
    p.vy += (targetVy - p.vy) * Math.min(1, dt * 2.6);
  }

  // Integrate position (airspeed vector + wind).
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  p.x += (fx * p.speed * Math.cos(p.pitch) + windX * (p.onGround ? 0 : 1)) * dt;
  p.z += (fz * p.speed * Math.cos(p.pitch) + windZ * (p.onGround ? 0 : 1)) * dt;
  if (!p.onGround) p.y += p.vy * dt;
  // Soft world edge: nudge the nose back toward the archipelago.
  const edge = 6800;
  if (Math.abs(p.x) > edge || Math.abs(p.z) > edge) {
    const home = Math.atan2(-p.x, -p.z);
    let rel = ((home - p.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    p.heading += clamp(rel, -1, 1) * dt * 0.35;
  }

  // Fuel burn.
  if (p.throttle > 0.02 && !p.onGround) state.fuel = Math.max(0, state.fuel - dt * (0.0016 + p.throttle * 0.0034));
  if (state.fuel <= 0) p.throttle = Math.max(0, p.throttle - dt * 0.4);

  // Touchdown / crash.
  if (!wasGround && p.y <= groundY && p.airborneOnce) {
    const sink = -p.vy;
    const onRwy = onRunway(p);
    const overWater = state.ground < 0.5;
    p.y = groundY;
    if (sink > 9 || Math.abs(p.roll) > 0.75 || (overWater && sink > 4.5)) {
      crash(overWater ? "You ditched in the lagoon." : "That arrival bent the aeroplane.");
      return;
    }
    sound.thump(sink > 4);
    if (state.phase === "land" || state.freeFlight) {
      const centreOff = Math.abs(p.z - RUNWAY.z);
      state.touchdown = { sink, centreOff, speed: p.speed, onRunway: onRwy };
      if (onRwy) {
        const quality = sink < 1.2 ? "Butter-smooth touchdown" : sink < 2.6 ? "Firm but fair"
          : sink < 4.5 ? "Heavy arrival" : "That one rattled the rivets";
        toast(quality, `Sink ${Math.round(sink * 197)} fpm · ${centreOff < 6 ? "on the centreline" : `${Math.round(centreOff)} m off centre`} — brake to a stop (Space)`,
          "#ffffff", 3.4);
      } else {
        toast("Down — but not on the runway", "Taxi or take off again and land on RWY 09", "#ffb43c", 3.2);
      }
    }
    p.vy = 0;
    p.onGround = true;
  }
  if (p.stalled && t - state.stallBeep > 0.85) {
    state.stallBeep = t;
    sound.stallHorn();
  }

  // Combo decay.
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 1;
  }

  checkRings(dt);
  state.elapsed += dt;
}

function onRunway(p) {
  return Math.abs(p.x - RUNWAY.x) < RUNWAY.length / 2 + 30
    && Math.abs(p.z - RUNWAY.z) < RUNWAY.width / 2 + 14
    && p.y < RUNWAY.elev + 26;
}

function checkRings() {
  if (state.phase !== "fly" || !state.rings.length) return;
  const ring = state.rings[state.nextRing];
  if (!ring) return;
  const p = state.plane;
  const dist = Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z);
  if (dist < ring.r) {
    const bullseye = dist < ring.r * 0.42;
    const gained = (bullseye ? 300 : 150) * state.combo;
    state.score += gained;
    state.ringHits++;
    if (bullseye) state.bullseyes++;
    sound.ring(bullseye, state.combo);
    toast(bullseye ? `BULLSEYE +${gained}` : `Ring ${state.nextRing + 1} +${gained}`,
      state.combo > 1 ? `Combo ×${state.combo} — keep the chain alive` : ring.label,
      bullseye ? "#ffd166" : "#ffffff", 1.9);
    state.combo = Math.min(8, state.combo + 1);
    state.comboTimer = 26;
    state.nextRing++;
    state.nextRingPos = state.rings[state.nextRing] || null;
    if (state.nextRing >= state.rings.length) {
      state.phase = "land";
      toast("Course complete — bring her home", `Land on ${RUNWAY.name}`, "#ffd166", 3.6);
    }
  }
}

function medalFor(score, rings) {
  const par = rings * 330;
  if (score >= par) return { letter: "S", label: "SKY CAPTAIN", color: "#ffd166" };
  if (score >= par * 0.72) return { letter: "A", label: "ARCHIPELAGO ACE", color: "#cfe3ee" };
  if (score >= par * 0.45) return { letter: "B", label: "ISLAND HOPPER", color: "#e0a878" };
  return { letter: "C", label: "TRADE-WIND TOURIST", color: "#9fd8ea" };
}

function finishCourse(landed) {
  const td = state.touchdown || { sink: 3, centreOff: 20, speed: 30 };
  let landingBonus = 0;
  if (landed) {
    landingBonus = Math.round(
      clamp(900 - td.sink * 130, 80, 900) + clamp(500 - td.centreOff * 22, 0, 500));
    state.score += landingBonus;
  }
  const timeBonus = Math.max(0, Math.round(1400 - state.elapsed * 2.2));
  state.score += timeBonus;
  const rings = state.rings.length;
  const medal = medalFor(state.score, rings);
  state.result = {
    title: landed ? "Home safe" : "Course over",
    subtitle: `${state.course ? state.course.name : "Free flight"} · ${state.weather.label}`,
    medal,
    rows: [
      ["Rings threaded", `${state.ringHits} / ${rings}`],
      ["Bullseyes", String(state.bullseyes)],
      ["Landing bonus", landed ? `+${landingBonus.toLocaleString("en-US")}` : "—"],
      ["Time bonus", `+${timeBonus.toLocaleString("en-US")}`],
      ["Flight time", fmtTime(state.elapsed)],
      ["Final score", `${state.score.toLocaleString("en-US")} pts`],
    ],
  };
  if (state.course) {
    const prev = best[state.course.id];
    if (!prev || state.score > prev.score) {
      best[state.course.id] = { score: state.score, time: state.elapsed };
      try { localStorage.setItem("khatulistiwa-best", JSON.stringify(best)); } catch { /* ignore */ }
    }
  }
  state.phase = "done";
  state.mode = "results";
  sound.fanfare();
}

function crash(reason) {
  sound.crash();
  state.result = {
    title: "Down in the islands",
    subtitle: reason,
    medal: null,
    rows: [
      ["Rings threaded", `${state.ringHits} / ${state.rings.length}`],
      ["Bullseyes", String(state.bullseyes)],
      ["Flight time", fmtTime(state.elapsed)],
      ["Score kept", `${state.score.toLocaleString("en-US")} pts`],
      ["Tip", "55 kt to rotate · gentle sink to land"],
    ],
  };
  state.phase = "done";
  state.mode = "results";
}

// ---- Traffic & birds -------------------------------------------------------------
function stepAmbient(dt, t) {
  for (const tr of state.traffic) {
    const a = tr.phase + t * tr.speed;
    tr.x = tr.cx + Math.sin(a) * tr.r;
    tr.z = tr.cz + Math.cos(a) * tr.r;
    tr.y = tr.y + Math.sin(t * 0.4 + tr.phase) * 0.12;
    tr.bank = tr.speed > 0 ? -0.32 : 0.32;
  }
  const b = state.birds;
  b.x = 2600 + Math.sin(t * 0.045) * 1500;
  b.z = 900 + Math.cos(t * 0.038) * 1300;
  b.y = 300 + Math.sin(t * 0.21) * 60;
}

// Title-screen attract mode: the plane cruises the harbour circuit.
function attract(t) {
  const p = state.plane;
  const a = t * 0.055;
  p.x = 900 + Math.sin(a) * 2600;
  p.z = 1500 + Math.cos(a) * 2100;
  p.y = 470 + Math.sin(t * 0.3) * 55;
  p.heading = Math.atan2(Math.cos(a) * 2600, -Math.sin(a) * 2100);
  p.roll = -0.38;
  p.pitch = 0.03;
  p.speed = 62;
  p.throttle = 0.74;
  p.vy = Math.cos(t * 0.3) * 4;
  p.aileron = -0.4; p.elevator = 0.1; p.rudder = 0;
  p.onGround = false; p.airborneOnce = true; p.stalled = false;
  state.ground = groundHeight(p.x, p.z);
  state.course = COURSES[state.selectedCourse];
  state.rings = state.course.rings;
  state.nextRing = 0;
  state.nextRingPos = state.rings[0];
  state.weatherKey = state.course.weather;
  state.weather = WEATHERS[state.weatherKey];
}

// ---- Deterministic screenshot scenes ----------------------------------------------
function setupShot(name) {
  const place = (x, y, z, heading, pitch, roll, speed, throttle) => {
    state.plane = {
      ...freshPlane(true), x, y, z, heading, pitch, roll, speed, throttle,
      vy: Math.sin(pitch) * speed * 0.7, aileron: roll * 0.8, elevator: pitch * 1.6,
      rudder: 0, stalled: false, onGround: false, airborneOnce: true,
    };
  };
  state.mode = "fly";
  state.phase = "fly";
  state.elapsed = 96.4;
  state.fuel = 0.78;
  if (name === "title") {
    state.mode = "title";
    state.selectedCourse = 1;
    attract(38);
  } else if (name === "volcano") {
    // Banking toward the crater ring at dawn, harbour behind.
    state.course = COURSES[1]; state.rings = COURSES[1].rings;
    state.nextRing = 11; state.nextRingPos = COURSES[1].rings[11];
    state.weatherKey = "dawn"; state.weather = WEATHERS.dawn;
    state.score = 4250; state.combo = 4;
    place(-620, 1080, -620, Math.atan2(-2600 + 620, -2400 + 620) - 0.17, 0.01, -0.34, 66, 0.8);
  } else if (name === "cockpit") {
    // Cockpit on final approach over the harbour, runway and PAPI ahead.
    state.course = COURSES[0]; state.rings = COURSES[0].rings;
    state.nextRing = 12; state.nextRingPos = null; state.phase = "land";
    state.weatherKey = "day"; state.weather = WEATHERS.day;
    state.view = "cockpit";
    state.score = 2680; state.combo = 2;
    place(60, 185, RUNWAY.z, Math.PI / 2, -0.05, 0.04, 34, 0.42);
  } else if (name === "night") {
    // Night mail over the lighthouse, lit ring ahead.
    state.course = COURSES[2]; state.rings = COURSES[2].rings;
    state.nextRing = 4; state.nextRingPos = COURSES[2].rings[4];
    state.weatherKey = "night"; state.weather = WEATHERS.night;
    state.score = 1950; state.combo = 3;
    place(3920, 510, -2280, Math.atan2(3600 - 3920, -3100 + 2280) - 0.2, 0.01, 0.28, 60, 0.76);
  } else { // harbour — chase view over the port toward the first rings
    state.course = COURSES[1]; state.rings = COURSES[1].rings;
    state.nextRing = 0; state.nextRingPos = COURSES[1].rings[0];
    state.weatherKey = "day"; state.weather = WEATHERS.day;
    state.score = 600; state.combo = 2;
    place(1420, 400, 2500, Math.atan2(2400 - 1420, 2650 - 2500) - 0.21, 0.02, 0.28, 64, 0.82);
  }
  state.ground = groundHeight(state.plane.x, state.plane.z);
  stepAmbient(0, 120);
}

// ---- Main loop ----------------------------------------------------------------------
let last = performance.now() / 1000;
let simT = shot ? 120 : 0;
function frame() {
  const now = performance.now() / 1000;
  let dt = Math.min(0.05, now - last);
  last = now;
  if (shot) dt = 0;                       // frozen scene for screenshots
  else simT += dt;

  if (state.mode === "title") attract(simT);
  else if (state.mode === "fly" && !state.paused && !state.help && dt > 0) {
    stepFlight(dt, simT);
  }
  if (dt > 0) stepAmbient(dt, simT);
  sound.update(state.plane, state.mode === "fly");

  drawScene(ctx, W, H, state, simT);
  drawPlayerPlane(ctx, W, H, state.plane, simT, state.view);
  if (state.mode === "title") {
    drawTitle(ctx, W, H, state, simT);
  } else {
    drawHud(ctx, W, H, state, now);
    if (state.mode === "results" && state.result) drawResults(ctx, W, H, state, now);
    if (state.paused) drawPause(ctx, W, H);
  }
  if (state.help) drawHelp(ctx, W, H);
  if (!shot) requestAnimationFrame(frame);
}
if (shot) setupShot(shot);
requestAnimationFrame(frame);
