# CLAUDE.md – "Pegasus Mission Control" stand game (Olympus MARS)

## 1. What we are building

A small 2D top-down browser game for the Olympus MARS electronics stand at our first event (14 Dec 2026).
Visitors (mostly KU Leuven students) take a PS4 controller and drive our rover **Pegasus** on Mars, use its robotic arm,
and complete short missions inspired by the European Rover Challenge (ERC). One turn lasts **2 minutes**.
The best scores go on a leaderboard. When nobody plays, the game runs an attract mode by itself.

The game runs fullscreen on a second monitor connected to a **Windows laptop**, in **Chrome**.

Keep it simple, robust and fun. A working, polished small game beats an ambitious broken one.
The score must be **hard to get**: few players should finish all 4 missions in one turn.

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
start-game.bat      launcher: Chrome kiosk, own profile, sound allowed
css/style.css       black background, no scrollbars, cursor hidden
js/config.js        all tunable numbers (speeds, time, scores, colours) in one place
js/storage.js       safe localStorage wrapper + Settings (lang, hard, muted)
js/i18n.js          EN + NL strings, t(key) helper
js/audio.js         Web Audio sound effects + engine hum + mute
js/input.js         Gamepad API + keyboard fallback → one "controls" object
js/render.js        canvas scaling, drawing helpers, logo
js/debug.js         F3 overlay
js/world.js         map generation: terrain, rocks, craters, sand, solar pads, lander
js/camera.js        follow camera + screen shake
js/rover.js         Pegasus: 4-wheel steering, crab mode, battery, integrity, collisions
js/arm.js           arm: inverse kinematics, grab / release / press
js/lidar.js         lidar: scan point cloud + dust storm (hard mode), simple demo (attract)
js/effects.js       wheel tracks, dust, particles
js/missions.js      the 4 missions, one fixed run per turn
js/hud.js           timer, score, battery, integrity, objective (left column), signal meter, minimap
js/briefing.js      mission briefing card (timer stopped, X skips)
js/briefanim.js     looping mini-animations on the briefing cards (one scene per mission)
js/play.js          the PLAYING state (turn logic, scoring, hard-mode rendering)
js/leaderboard.js   top 10 storage
js/attract.js       AI rover for attract mode
js/screens.js       title, how-to, countdown, results, name entry, leaderboard, attract
js/admin.js         hidden staff leaderboard reset (works on every non-playing screen)
js/main.js          game loop + state machine
assets/logo.png     Olympus MARS logo (provided by us)
poster/             A4 stand poster, illustrated (poster.html#en / #nl → Pegasus-poster-en/nl.pdf)
```

## 3. Look and feel

- Olympus MARS branding: **orange on black**. Main orange approx `#E8692C`, white text, dark greys for panels. Colours in `config.js`.
- Mars ground: reddish-brown with procedural noise/speckles, darker craters, lighter sand patches, grey/brown rocks with a soft shadow.
- Pegasus seen from above: rectangular chassis, **4 wheels at the corners that visibly turn** with the steering angle, a small mast/camera at the front, the arm mounted at the front. Orange accents.
- Clean sci-fi HUD in the corners, monospace font for numbers. Big readable text: people watch from 2 m away.
- Camera follows the rover smoothly; the world is bigger than the screen (4000×2500 px). Minimap in a corner.
- Polish: dust and wheel tracks, screen shake on bumps, pop-up points, confetti on mission complete.

## 4. Controls (PS4 controller, Chrome "standard" mapping)

Gamepad API indexes: buttons 0 = Cross, 1 = Circle, 2 = Square, 3 = Triangle, 4 = L1, 5 = R1, 6 = L2, 7 = R2, 8 = Share, 9 = Options, 10 = L3, 11 = R3, 12–15 = D-pad up/down/left/right. Axes 0/1 = left stick, 2/3 = right stick.
Dead zone 0.15 on sticks. Triggers read as analog values (0–1).
Chrome only exposes a gamepad after a button press: the title screen says "Press X to start"; handle `gamepadconnected`/`gamepaddisconnected` (show "Controller disconnected" and pause).

| Action | PS4 | Keyboard fallback |
|---|---|---|
| Drive forward / reverse | R2 / L2 (analog) | W / S |
| Steer (4-wheel steering) | Left stick X | A / D |
| Crab walk sideways | L1 / R1 | Q / E |
| Move the arm target | Right stick | Arrow keys |
| Grab / release / press | Cross (X) | Space |
| Pause / menu | Options | Esc |
| Mute | Share | M |
| Language EN/NL (title screen) | D-pad left/right | N |

Square and Triangle are not used (no lidar toggle, no arm mode: removed on purpose to keep the controls simple).

### Pegasus driving model (4-wheel steering)

- 4-wheel steering: front wheels turn by +angle, rear wheels by −angle (small turning radius). Max wheel angle 35° at low speed, less at full speed.
- Crab mode (L1/R1 held): all 4 wheels turn to the same angle (±90° max), the rover moves sideways without rotating.
- Speed scales with the trigger; acceleration and friction so it feels smooth. Reverse is as fast as forward.
- Sand: max speed ×0.5. Craters: speed ×0.3 and a small screen shake. Big rocks: solid, the rover bumps off them.

### Battery (like a real BMS)

- 0–100 %, bar with % and a voltage readout (100 % → 54.6 V, 0 % → 39 V, like our 13S pack).
- Starts at 80 % (45 % in hard mode). Drains over time, faster when driving and when moving the arm.
- **Solar pads** recharge it while the rover stands still on them. They show a pulsing power (bolt) sign, also on the minimap and in hard mode.
- Under 20 %: red bar and beeps. At 0 %: "Low power mode", speed ×0.3 until recharged to 15 %. Never game over for battery.
- Low or empty: a big blinking warning panel in the top middle ("go and charge") and a blue arrow with a bolt to the nearest solar pad (a blue ring around it when it is on screen). While charging: a green "CHARGING – stay still" panel.

### Integrity (damage)

- Starts at 100 %. Hitting a rock costs up to 14 % (scales with impact speed); driving into a crater up to 5 %. ×1.5 in hard mode.
- Below 30 %: "DAMAGED – SLOW", speed ×0.75.
- End of turn: integrity bonus = 50 per completed mission × integrity (so standing still earns nothing).

## 5. Arm

Mounted at the front of the rover, reaches an area in front of it (about 1.5 rover lengths).
The right stick moves a target crosshair inside the reach area; the 2-segment arm (inverse kinematics) follows it.
Cross grabs the object under the gripper, releases the held object, or presses a button. The rover can drive while holding something (15 % slower). One object at a time.
The gripper turns green when something grabbable/pressable is under it; short sound on grab/release.
(An "expert" joint-by-joint arm mode was tried and removed: players could just line up with the rover instead.)

## 6. Missions – one fixed run per turn

A turn is 2:00. Every turn is the same run of 4 missions: **Sample Return first** (teaches grabbing), then Probe, Navigation and Repair in random order. No second round. Finishing all 4 ends the turn early with a **time bonus** (5 points per second left). **Briefings:** before every mission the timer stops and a big card in the middle shows a looping mini-animation of the mission (`briefanim.js`: Pegasus doing it, X presses shown as a popping X button) above 3 short step captions that light up in sync (`briefing.js`, `CONFIG.BRIEFING`). Keep the captions to a few words: people should get it in seconds. The first card comes during the countdown, the next ones after "MISSION COMPLETE". It closes after 11 s or with X. During play the current objective is a compact panel in the left column (under battery/integrity), so it never hides the samples; an arrow at the screen edge points to the target when it is off-screen. "MISSION COMPLETE" + points pop-up when one is done.

1. **Sample return**: 3 coloured samples around the lander (6–15 m). Grab one at a time, drop it in the lander's drop zone. 100 per sample.
2. **Probe search**: the probe starts in the gripper. A dashed search area is shown; the exact spot is hidden inside it. A signal meter + metal-detector beeps (faster/higher when the probe is closer) guide the player. Release the probe where the signal is strongest. **One attempt**: up to 250 points, falling to 0 at 1.3 m from the spot. Releasing outside the area is not an attempt.
3. **Navigation (gates + camera lock)**: 3 numbered gates, placed so they never overlap (always at least 5.5 m apart, posts never in rocks or craters). Each gate has a dashed scan box, chevrons showing the direction, and an ArUco board just past it (like the ERC markers). Drive into the box **facing the chevrons**, stop (speed under 25 px/s) and hold still 1.5 s: the camera reads the marker (green OpenCV-style detection box, `id=`), like our rover's real ArUco detection. Moving, or facing the wrong way, makes the lock decay. 100 per gate + 100 when all 3 are done.
4. **Repair panel (fuse swap)**: the panel has 3 coloured fuse slots and a MASTER button. Spare fuses lie 2–5 m around it, including a wrong-colour decoy and a **blown** fuse (scorched) of a needed colour. Carry the right fuse to the matching slot and release it there; then press MASTER. 50 per fuse + 150 for MASTER, −30 per wrong/blown fuse plugged in.

Penalties come off the total score (never below 0).
Final score = mission points + time bonus + integrity bonus, × 1.5 in hard mode. The results screen shows the breakdown.

## 7. Hard mode (lidar only)

Chosen on the title screen (MODE: NORMAL / HARD ×1.5). Hard mode must really be harder, so the ×1.5 is earned:
- **Lidar only.** The world is visible behind the countdown; at GO a lidar sweep turns everything dark. The rover has 360 rays (like our RPLIDAR A3): orange dots on rocks and crater rims, green dots on mission objects. Range 600 px, rays against circles only (fast).
- **Realistic scan.** A ray is only measured when the rotating sweep line passes over it (one turn ≈ 1.75 s, `LIDAR.SWEEP_SPEED_HARD`). The point stays where it was seen in the world and fades until the next pass. So a new obstacle appears late: at full speed you can drive into a rock you have not "seen" yet. Slower driving = safer.
- **Denser map.** 20 craters instead of 16, 70 scattered rocks instead of 50, plus 8 boulder fields with gaps just wide enough for the rover (`WORLD.*_HARD`, `BOULDER_FIELDS`). Every gap is either passable or clearly closed.
- **Dust storm.** Once per turn (25–65 s in, 14 s long): "DUST STORM!" banner and wind sound. Lidar range drops by up to 45 %, rays drop out (old points stay) or return fake dust echoes, drifting dust is drawn, and objects only show up closer (`STORM`, `LIDAR.DUST_*`).
- **Fragile rover.** Rock and crater damage ×1.5 (`ROVER.DAMAGE_HARD`), so the integrity bonus is harder to keep.
- Mission objects (samples, fuses, panel colours, gates, search area) fade in near the rover (`LIDAR.REVEAL_RADIUS`). Solar pads (bolt sign) and the drop zone stay faintly outlined. The minimap shows no terrain, only markers. Battery starts at 45 %. Leaderboard mode letter: H (hard) / N (normal).
- If hard mode still out-scores normal too easily, lower `HARD_MULTIPLIER` in `config.js`.

## 8. Screens and game flow

State machine in `main.js`: ATTRACT → TITLE → HOW_TO (no timer, X when ready) → COUNTDOWN (first mission briefing, then 3-2-1) → PLAYING → RESULTS → NAME_ENTRY (if top 10) → LEADERBOARD → back to ATTRACT.

- **Attract mode**: an AI rover drives itself along waypoints (with a lidar demo now and then), with the leaderboard and "Press X to play" blinking over it. Starts after 30 s without input on any non-playing screen.
- **Title**: logo, "Pegasus Mission Control", options: Start, Mode (Normal / Hard), Language (EN / NL). D-pad to move, Cross to select.
- **How to play**: the PS4 controller drawn in code with labels for the controls. No timer: players press X when ready (back to attract mode only after 2 min idle, `HOWTO_IDLE`).
- **Playing**: if no input for 20 s, pause and show "Still there?", then end the turn after 10 more seconds.
- **Results**: per-mission points, time bonus, integrity bonus, hard multiplier, total, "New high score!".
- **Name entry**: arcade style, up to 8 characters, D-pad up/down changes letter, left/right moves, Cross confirms. Keyboard typing too.
- **Leaderboard**: top 10, name, score, mode (N/H). One line per name: entering a name that is already on the list replaces its line if the new score is higher (otherwise the old best stays). Hidden reset (`admin.js`): on **any screen except during play** (title, attract, leaderboard…), hold Share + Options (keyboard M + Esc) for 5 s, then Cross deletes, Circle cancels. The mute toggle caused by starting the hold is undone.

## 9. Text and languages

All visible text goes through `t(key)` in `i18n.js` with `en` and `nl` objects. Default English; language choice saved in localStorage.
Natural Dutch (Flemish students will read it). Short texts. The Dutch block is marked "to be checked by a native speaker".
No educational pop-ups: pure gameplay. Battery, integrity and lidar are the only "tech" touches.

## 10. Sound (Web Audio, generated)

Engine hum whose pitch follows speed; grab/release clicks; success chime; error buzz; bump crash; low battery beep; countdown beeps; mission complete jingle; probe signal beeps; quiet lidar sweep tick in hard mode. Master volume in `config.js`. Share = mute, with an icon on the HUD.
Chrome needs a key press/click before audio starts; `start-game.bat` passes `--autoplay-policy=no-user-gesture-required`.

## 11. Robustness for the event

- Never throw on missing gamepad, missing logo or blocked localStorage.
- Debug overlay toggled with F3: fps, gamepad id, axes and buttons values, game state, audio state. Hidden by default.
- Window resize and fullscreen (F11) must work at any time.
- No `alert()`, `confirm()` or `prompt()` anywhere.

## 12. Build history

Milestones 1–8 (skeleton → driving → arm + sample return → missions → battery/lidar → screens → sound/polish → tuning) are done.
Redesign after play-testing (done): expert arm mode removed, hard mode = lidar only, harder missions (probe search, gates with camera lock, fuse swap), fixed 4-mission run with time bonus, rover integrity. Hard mode made really harder: realistic lidar scan, denser map with boulder fields, dust storm, ×1.5 damage.
First-player feedback (done): how-to screen waits for X, mission briefings with the timer stopped, objective panel moved to the left column, reverse as fast as forward, one leaderboard line per name, printable stand poster (EN + NL).
Clarity pass (done): briefing cards show a looping animation of the mission (`briefanim.js`) with 3 short captions instead of text; a big low/empty battery warning in the top middle with a blue arrow (or ring) to the nearest solar pad, and "CHARGING – stay still" while charging; the handout became an illustrated poster.
Test changes with a real PS4 controller before the event.

## 13. Event-day checklist (also in README.md)

- Double-click `start-game.bat` (Chrome kiosk, sound allowed, own profile; exit with Alt+F4). Make the stand monitor the main display first, or use `start-game.bat window` + F11.
- Connect the PS4 controller with a **USB cable** (no Bluetooth drop-outs, no empty battery). Press X once so Chrome sees it.
- Windows: set the screen and sleep to "Never" while plugged in; plug in the laptop charger; turn off notifications.
- Reset the leaderboard, then test one full turn before visitors arrive.
- Print `poster/Pegasus-poster-en.pdf` and `-nl.pdf` (colour) and put them up at the stand.
