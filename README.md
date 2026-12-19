# khatulistiwa-run

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/tukangfitnah/khatulistiwa-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/tukangfitnah/khatulistiwa-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Khatulistiwa Run — 24 rings, 6 islands, 3 courses, 4 weathers, 6 lit gauges, 1 volcano, 1 harbour landing.**

Take off from RWY 09 at Kota Pelabuhan in a teal-and-cream bush plane, thread
the glowing ring course over an equatorial archipelago — a volcano with a
crater lip, rice-terrace hills, a lighthouse rock, a mangrove delta, a coral
atoll and the port town with its cranes — then bring her home and land on the
strip. Centre hits score bullseyes and build a combo multiplier; the landing
is graded on sink rate and centreline, and the whole flight earns a medal
from C (Trade-Wind Tourist) to S (Sky Captain).

- **3 courses:** Dawn Patrol (12 rings), Archipelago Grand Tour (24 rings,
  all six islands), Night Mail (18 lit rings, follow the lighthouse home),
  plus free flight and a squall challenge.
- **4 weathers:** dawn, midday, squall (gusting crosswind), night with stars
  and a rotating lighthouse beam — switchable mid-flight with keys 1–4.
- **Real flight model:** throttle, lift fading into a stall with a warning
  horn, coordinated turns from bank, rudder, ground roll with brakes,
  touchdown scoring, fuel burn and refuelling on the runway.
- **Two cameras:** chase view with the aeroplane in frame (spinning prop,
  deflecting ailerons, nav lights and strobes) and a cockpit with a lit
  six-gauge panel and a moving yoke. HUD shows altitude, speed and heading
  on tapes and a compass, plus a flight-path marker, pitch ladder, ring
  guidance and an archipelago minimap.
- **Living world:** shaded heightfield terrain, sea with a sun-glitter path,
  port town with lit windows, harbour cranes, palms, drifting clouds, four
  traffic aeroplanes and a bird flock. Procedural engine, wind, chime and
  stall-horn audio — no files, no network.

Controls: arrows/WASD fly, Q/E rudder, Shift/Ctrl throttle, Space brake,
C camera, M mouse steering, P pause, R restart, H help.

## Run it

```sh
node main.ts            # writes game/, screenshots/ and dossier.json to /output
# or play it: serve the game folder and open it in desktop Chrome
python3 -m http.server --directory game 8080   # then http://localhost:8080
```

Screenshots are real renders of the game's own code via its deterministic
`?shot=harbour|volcano|cockpit|night` scenes.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
