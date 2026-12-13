# CLAUDE.md – "Pegasus Mission Control" stand game (Olympus MARS)

## 1. What we are building

A small 2D top-down browser game for the Olympus MARS electronics stand at our first event (14 Dec 2026).
Visitors (mostly KU Leuven students) take a PS4 controller and drive our rover **Pegasus** on Mars, use its robotic arm,
and complete short missions inspired by the European Rover Challenge (ERC). One turn lasts **2 minutes**.
The best scores go on a leaderboard. When nobody plays, the game runs an attract mode by itself.

The game runs fullscreen on a second monitor connected to a **Windows laptop**, in **Chrome**.

We build it tonight with Claude Code in VS Code. Keep it simple, robust and fun. A working, polished small game beats an ambitious broken one.

## 2. Hard technical rules

- Plain **HTML5 Canvas 2D + vanilla JavaScript**. No framework, no npm, no build step, no internet needed at runtime.
- Must work by **double-clicking `index.html`** (file://). So: use classic `<script src="...">` tags in a fixed order, **no ES modules** (`type="module"` breaks on file://), no `fetch()` of local files.
- All graphics drawn in code (shapes, gradients) except the logo image `assets/logo.png`. If the logo file is missing, draw the text "OLYMPUS MARS" instead. Never crash on a missing asset.
- All sounds generated with the **Web Audio API** (oscillators, noise). No audio files.
- Target **60 fps** on a normal laptop. Fixed-timestep update (dt clamped to max 50 ms).
- Canvas fills the window and scales; design resolution 1920×1080, letterboxed if the aspect ratio differs.
- Save data (leaderboard, settings) in `localStorage`, wrapped in try/catch. If storage fails, keep it in memory.
- Code comments and variable names in English. Short files, one responsibility each.

### File structure

```
index.html          canvas + script tags in order
css/style.css       black background, no scrollbars, cursor hidden
js/config.js        all tunable numbers (speeds, time, scores, colours) in one place
js/i18n.js          EN + NL strings, t(key) helper
js/input.js         Gamepad API + keyboard fallback → one "controls" object
js/audio.js         Web Audio sound effects + mute
js/world.js         map generation: terrain, rocks, craters, sand, solar pads, lander
js/rover.js         Pegasus: 4-wheel steering, crab mode, battery, collisions
js/arm.js           arm: simple mode + expert mode, grab/release, reach
js/missions.js      the 4 mission types + mission queue
js/lidar.js         lidar view overlay (raycast dots)
js/hud.js           timer, score, battery, objective, minimap, mode indicator
js/screens.js       title, how-to, countdown, results, name entry, leaderboard, attract mode
js/leaderboard.js   top 10 storage
js/main.js          game loop + state machine
assets/logo.png     Olympus MARS logo (provided by us)
```

## 3. Look and feel

- Olympus MARS branding: **orange on black**. Main orange approx `#E8692C` (adjust to match the logo), white text, dark greys for panels. Put the colours in `config.js`.
- Mars ground: reddish-brown with procedural noise/speckles, darker craters, lighter sand patches, grey/brown rocks with a soft shadow.
- Pegasus seen from above: rectangular chassis, **4 wheels at the corners that visibly turn** with the steering angle, a small mast/camera at the front, the arm mounted at the front. Orange accents.
- Clean sci-fi HUD in the corners, monospace font for numbers. Big readable text: people watch from 2 m away.
- Camera follows the rover smoothly; the world is bigger than the screen (about 4000×2500 px). Minimap in a corner.

## 4. Controls (PS4 controller, Chrome "standard" mapping)

Gamepad API indexes: buttons 0 = Cross, 1 = Circle, 2 = Square, 3 = Triangle, 4 = L1, 5 = R1, 6 = L2, 7 = R2, 8 = Share, 9 = Options, 10 = L3, 11 = R3, 12–15 = D-pad up/down/left/right. Axes 0/1 = left stick, 2/3 = right stick.
Use a dead zone of 0.15 on sticks. Read triggers as analog values (0–1).
Note: Chrome only exposes a gamepad after a button press. The title screen must say "Press X to start" and handle `gamepadconnected`/`gamepaddisconnected` (show "Controller disconnected" and pause).

| Action | PS4 | Keyboard fallback |
|---|---|---|
| Drive forward / reverse | R2 / L2 (analog) | W / S |
| Steer (4-wheel steering) | Left stick X | A / D |
| Crab walk sideways | L1 / R1 | Q / E |
| Arm target (simple mode) | Right stick | Arrow keys |
| Grab / release / press | Cross (X) | Space |
| Lidar view toggle | Square | L |
| Switch drive ⇄ arm mode (expert only) | Triangle | Tab |
| Pause / menu | Options | Esc |
| Mute | Share | M |
| Language EN/NL (title screen) | D-pad left/right | N |

### Pegasus driving model (4-wheel steering)

- Ackermann-style 4-wheel steering: front wheels turn by +angle, rear wheels by −angle, so the turning radius is small. Max wheel angle about 35°.
- Crab mode (L1/R1 held): all 4 wheels turn to the same angle (±90° max) and the rover moves sideways without rotating. Wheels should visibly rotate to that angle.
- Speed scales with the trigger; slight acceleration and friction so it feels smooth, not twitchy.
- Sand patches: max speed ×0.5. Craters: speed ×0.3 and a small screen shake. Big rocks: solid, the rover bumps off them (simple circle collision).

### Battery (like a real BMS)

- Battery 0–100 %, shown as a bar with % and a small voltage readout (e.g. maps 100 % → 54.6 V, 0 % → 39 V, like our 13S pack).
- Drains slowly over time, faster when driving and when using the arm.
- **Solar pads** on the map recharge it while the rover stands on them.
- Under 20 %: bar turns red and beeps. At 0 %: "Low power mode", speed ×0.3 until recharged. Never "game over" for battery.

## 5. Arm

The arm is mounted at the front of the rover. It reaches a circle area in front of the rover (radius about 1.5 rover lengths).

- **Simple mode (default)**: the right stick moves a target crosshair inside the reach area; the arm (2-segment drawing with inverse kinematics) follows it smoothly. Cross grabs the object under the gripper or releases the held object. The rover can drive while holding something.
- **Expert mode (option on the title screen)**: Triangle switches between DRIVE and ARM mode (shown big on the HUD). In ARM mode the rover cannot drive; left stick X rotates the arm base, right stick Y bends the shoulder, right stick X bends the elbow. Same Cross to grab. Expert mode gives **×1.5 score**.
- Holding an object slows the rover by 15 %. Only one object at a time.
- Visual feedback: gripper turns green when something grabbable is under it; short sound on grab/release.

## 6. Missions

A turn is 2:00. Missions come one after another from a queue (shuffled each game but always starting with Sample Return so new players learn grabbing). Show the current objective at the top of the screen with an arrow pointing to the target when it is off-screen. When a mission is done: "MISSION COMPLETE", points pop up, next mission starts immediately. If the queue empties before time runs out, generate a new round with harder variants.

1. **Sample return**: 2 coloured rock samples appear somewhere on the map. Grab one at a time and drop it in the lander's collection zone. 100 points per sample + speed bonus.
2. **Precise placement (probe)**: a probe appears on the rover deck (already held). Drive to a marked target circle and release the probe inside it. Score by distance to the centre: bullseye 150, inner ring 100, outer ring 50, outside = retry. Inspired by the ERC probe placement task.
3. **Navigation (waypoints)**: 3 numbered ArUco-style markers (black and white square pattern drawn in code) appear. Drive through them in order 1 → 2 → 3. Wrong order does nothing. 50 points per marker + 100 when all done. Craters are placed between markers to make it interesting.
4. **Repair panel**: a control panel with 4 coloured switches stands on the map. A sequence (3 switches, later 4) is shown. Use the arm gripper and press Cross on the switches in the right order. Wrong switch: buzz, the sequence restarts. 150 points. Inspired by the ERC maintenance task.

Final score = mission points + time bonus on the last mission, × 1.5 in expert mode. Show a breakdown on the results screen.

## 7. Lidar view

Square toggles a "LIDAR" overlay: the screen darkens to almost black, and the rover casts 360 rays (like our RPLIDAR A3) that draw orange/green dots where they hit rocks, crater edges and objects, with a slow rotating sweep line. Range about 600 px. It helps find samples in the dark. Small label "LIDAR – RPLIDAR A3 style". Keep it fast: rays against circles only.

## 8. Screens and game flow

State machine in `main.js`: ATTRACT → TITLE → HOW_TO (8 s, skippable) → COUNTDOWN (3-2-1) → PLAYING → RESULTS → NAME_ENTRY (if top 10) → LEADERBOARD → back to ATTRACT.

- **Attract mode**: an AI rover drives itself along waypoints and does fake missions, with the leaderboard and "Press X to play" blinking over it. Starts after 30 s without input on any non-playing screen.
- **Title**: logo, "Pegasus Mission Control", options: Start, Mode (Simple / Expert), Language (EN / NL). D-pad to move, Cross to select.
- **How to play**: one clear picture of the PS4 controller drawn in code with labels for the controls of the chosen mode.
- **Playing**: if no input for 20 s, pause and show "Still there?", then end the turn after 10 more seconds.
- **Results**: score breakdown, best mission, "New high score!" if any.
- **Name entry**: arcade style, up to 8 characters, D-pad up/down changes letter, left/right moves, Cross confirms. Also accept keyboard typing.
- **Leaderboard**: top 10, name, score, mode (S/E). Hidden reset: hold Share + Options for 5 s on the leaderboard screen, then confirm with Cross.

## 9. Text and languages

All visible text goes through `t(key)` in `i18n.js` with `en` and `nl` objects. Default English; language choice saved in localStorage.
Write natural Dutch (Flemish students will read it). Keep texts short. Mark the Dutch block with a comment "to be checked by a native speaker".
No educational pop-ups: the game is pure gameplay. The battery and lidar features are the only "tech" touches.

## 10. Sound (Web Audio, generated)

Low engine hum whose pitch follows speed; grab and release clicks; success chime; error buzz; low battery beep; countdown beeps; mission complete jingle; lidar sweep tick (very quiet). Master volume in `config.js`. Share = mute, with an icon on the HUD.

## 11. Robustness for the event

- Never throw on missing gamepad, missing logo or blocked localStorage.
- Debug overlay toggled with F3: fps, gamepad id, axes and buttons values, game state. Hidden by default.
- Window resize and fullscreen (F11) must work at any time.
- No `alert()`, `confirm()` or `prompt()` anywhere.

## 12. Build order (milestones)

Build in this order and stop after each milestone so we can test with the real PS4 controller. Each milestone must leave the game runnable.

1. Canvas + game loop + state machine skeleton + keyboard/gamepad input with F3 debug overlay.
2. World generation + Pegasus driving (4-wheel steering, crab mode, collisions, camera, minimap).
3. Arm in simple mode + grab/release + Sample Return mission + timer + score + results screen.
4. The other 3 missions + mission queue + objective arrow.
5. Battery + solar pads + lidar view.
6. Title, how-to, countdown, name entry, leaderboard, attract mode.
7. Expert arm mode, sounds, EN/NL, branding and polish (particles for dust, screen shake, pop-up points).
8. Final pass: tune numbers in `config.js` so a first-time player completes 2–3 missions in 2 minutes.

## 13. Event-day checklist (write this in README.md too)

- Open `index.html` in Chrome, drag the window to the second monitor, press F11. Or start Chrome in kiosk mode: `chrome.exe --kiosk "file:///C:/path/to/index.html"`.
- Connect the PS4 controller with a USB cable (no Bluetooth drop-outs, no empty battery). Press X once so Chrome sees it.
- Windows: set the screen and sleep to "Never" while plugged in; plug in the laptop charger; turn off notifications.
- Test one full turn before visitors arrive.
