# Flight Simulator — Kavalan

A Microsoft Flight Simulator–style flight simulator that runs entirely in the
browser as a static site (GitHub Pages ready, no build step). Three.js is
loaded from CDN via an import map; everything else is hand-written ES modules.

## Features

- **MSFS-style World Map menu** — live 3D airport behind the UI, aircraft
  selection cards, clickable departure map, time-of-day slider and weather
  presets, loading screen with tips.
- **Three aircraft** with individual flight models and geometry-built models:
  Airbus A320neo, Boeing 737-800, Cessna 172 Skyhawk. Animated flaps,
  ailerons, spoilers, elevator, rudder, retracting gear (jets), spinning
  fans/propeller, nav/strobe/beacon lights and landing lights.
- **Procedural world** — noise terrain with mountains, coast and lake,
  vertex-coloured fields/forest/rock/snow, water, a full international
  airport (marked runway 36/18, taxiways, terminal with jet bridges, control
  tower, hangars, parked airliners, approach lights, PAPI, windsock), a city,
  thousands of trees, a second hilltop airfield (North Field 04), AI traffic,
  drifting clouds, rain, stars, and a sun/sky/fog model driven by time of day.
- **Flight model** — lift/drag/thrust/weight with density altitude, flap
  configurations, ground effect, stall with nose-drop, overspeed, gear/flap
  speed limits, ground handling with nose-wheel steering, brakes and parking
  brake, spoilers, elevator trim, fuel burn, hard-landing/crash detection and
  touchdown quality callouts.
- **Glass cockpit** — PFD with attitude, speed/altitude tapes (Vmo/stall
  bands), heading strip, flight-director bars and FMA; ND with compass rose,
  range rings, coastline, waypoints and heading bug; engine N1/RPM panel,
  gear/flap/trim/fuel readouts, stall & GPWS warnings.
- **Autopilot** — HDG / ALT / SPD modes from an FCU panel (`Z` to engage).
- **Cameras** — cockpit (with instrument panel), chase, external orbit, wing,
  tower and flyby. Mouse drag to look/orbit, wheel to zoom, optional mouse
  yoke (`Y`).
- **Sound** — procedural WebAudio engine, wind, warnings and touchdown thump
  (`M` to mute). Starts on first interaction.
- **Starts** — Runway 36, Runway 18, Gate A3 apron (taxi out), 5 NM final
  approach, in-the-air cruise, North Field 04.
- **Weather presets** — Clear, Scattered, Broken, Overcast, Rain,
  Thunderstorm, each with its own wind, cloud base, fog and turbulence.

## Controls

| Action | Keys |
| --- | --- |
| Pitch (push / pull) | `↑` / `↓` or `W` / `S` |
| Roll | `←` / `→` or `A` / `D` |
| Rudder / nose-wheel steering | `Q` / `E` |
| Throttle | `Shift` / `Ctrl` (or `1` idle … `4` TOGA) |
| Flaps extend / retract | `F` / `Shift+F` |
| Landing gear | `G` |
| Wheel brakes (hold) / parking brake | `B` / `Shift+B` |
| Spoilers | `/` |
| Elevator trim | `Home` / `End` |
| Autopilot master | `Z` |
| Camera views | `C` (cockpit · chase · orbit · wing · tower · flyby) |
| Look / orbit · zoom | drag mouse · wheel |
| Mouse yoke | `Y` |
| Lights | `L` |
| Sim rate 1×/2×/4× | `T` |
| Sound | `M` |
| Pause | `Esc` / `P` |
| Reset flight | `R` |
| Help | `H` |

Takeoff in an airliner: full throttle (`Shift` or `4`), rotate at Vr
(140 kt A320 / 145 kt 737) with a gentle pull, gear up (`G`) once climbing,
flaps up (`Shift+F`) above ~185 kt.

## Architecture

Static ES modules, no bundler. `index.html` holds the menu/HUD DOM and CSS;
Three.js 0.160 is pinned from unpkg in the import map.

| File | Responsibility |
| --- | --- |
| `js/config.js` | Aircraft specs, weather presets, starts, waypoints, math helpers |
| `js/state.js` | Single shared mutable simulation state `S` |
| `js/world.js` | Terrain heightfield, airport/city/trees/clouds, sky/sun/fog environment |
| `js/aircraft.js` | Parametric aircraft model builder + surface/light animation |
| `js/physics.js` | Flight dynamics, ground handling, autopilot, warnings, starts |
| `js/instruments.js` | PFD and ND canvas rendering |
| `js/audio.js` | Procedural WebAudio engine/wind/warnings |
| `js/main.js` | Menu wiring, input, cameras, HUD, main loop, debug hook |

Coordinates: metres, `+x` east, `+z` south (north = `-z`), heading 360° = `-z`.
Physics runs at a fixed 60 Hz; rendering is decoupled. Pixel ratio is capped
and vegetation/city/lights use instancing for performance.

### Debug / testing hook

`window.__sim` exposes `{ S, snapshot(), start(startId, aircraftId),
step(seconds, scriptFn) }`. URL parameters help testing and deep links:
`?aircraft=a320|b737|c172`, `?start=rwy36|rwy18|gate|final|cruise|north`,
`?weather=clear|scattered|broken|overcast|rain|storm`, `?tod=18.2`,
`?autostart=<start>`, `?camera=0..5`, and `?autotest=takeoff|landing` which
flies a scripted profile and writes the resulting state into `#debug-out`.

## Deployment

Push to `main`; the existing Jekyll GitHub Pages workflow publishes the repo
root as-is. All paths are relative, so it also works from any static host or a
local server (`python3 -m http.server`).

## Known limitations vs. real MSFS

This is a stylised homage, not a study-level sim: one fictional region instead
of the whole Earth, procedural terrain instead of photogrammetry, simplified
systems (no FMS/MCDU, hydraulics or failures), a point-mass flight model with
tuned stability rather than per-surface aerodynamics, no ATC, and WebAudio
synthesis instead of recorded sound. It aims to capture the look, flow and
feel of MSFS in a single static page.
