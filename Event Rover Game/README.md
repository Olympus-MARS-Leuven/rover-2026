# Pegasus Mission Control – Olympus MARS stand game

A 2-minute browser game: drive our rover **Pegasus** on Mars with a PS4 controller, use the robotic arm and complete ERC-style missions. The best scores go on a top 10. When nobody plays, an attract mode runs by itself.

No install, no internet: open `index.html` in Chrome.

## Event-day checklist

- **Double-click `start-game.bat`** (recommended). It opens the game fullscreen in Chrome (kiosk mode) with sound allowed.
  Exit with **Alt+F4**. In kiosk mode Chrome opens on the main screen: before starting, set the second monitor as the main display
  (Windows Settings → Display → "Make this my main display"), or use `start-game.bat window`, drag the window over and press F11.
  The launcher uses its own Chrome profile, so it works even when Chrome is already open; the leaderboard is stored in that
  profile, so always start the game with the launcher.
- Or simply open `index.html` in Chrome, drag the window to the second monitor and press **F11**.
- **Sound**: Chrome only starts audio after a key press or mouse click on the page; a controller button may not be enough.
  With `start-game.bat` sound works straight away. Otherwise click once in the game window or press a key.
  Press F3: the last line says `audio on` when sound works.
- Connect the PS4 controller with a **USB cable** (no Bluetooth drop-outs, no empty battery). Press X once so Chrome sees it.
- Windows: set screen and sleep to **Never** while plugged in; plug in the laptop charger; turn off notifications.
- **Test one full turn before visitors arrive.**
- Print the A4 posters for the stand (best in colour): `poster/Pegasus-poster-en.pdf` and `poster/Pegasus-poster-nl.pdf`.

## Controls

| Action | PS4 | Keyboard |
|---|---|---|
| Drive forward / reverse (same speed) | R2 / L2 | W / S |
| Steer (4-wheel steering) | Left stick | A / D |
| Crab sideways | L1 / R1 | Q / E |
| Move the arm | Right stick | Arrow keys |
| Grab / release / press | X | Space |
| Pause | Options | Esc |
| Mute | Share | M |
| Language (title screen) | D-pad ◀ ▶ | N |
| Debug overlay | – | F3 |

## How a turn works

One turn = 2:00 and one fixed run of 4 missions: **Sample Return** first, then the other 3 in random order.
The how-to screen (controller) has no timer: press X when ready. Before each mission **the timer stops** and a card
explains the mission in 3 steps (closes after 9 s, or press X to skip). During play the objective is in the left column.
Few players finish all 4; finishing early gives a time bonus.

1. **Sample Return** – bring 3 samples, one at a time, to the drop zone at the lander. 100 each.
2. **Probe search** – the probe is already in the gripper. The exact spot is hidden inside a search area: a signal meter
   and beeps (faster = closer) guide you. Drop the probe where the signal is strongest. **One try**: up to 250 points by distance.
3. **Navigation** – 3 numbered gates, each with an ArUco marker board (like the ERC). Drive into the dashed box of the
   next gate **facing the chevrons**, stop and hold still 1.5 s so the rover's camera can read the marker (CAMERA meter,
   green detection box). 100 per gate + 100 for all 3. Gates never overlap.
4. **Repair panel** – the panel needs 3 fuses (coloured slots). Spare fuses lie around it, including a wrong colour and a
   **blown** one (scorched). Carry the right ones to the matching slot, then press **MASTER**. 50 per fuse + 150,
   −30 for each wrong fuse.

**Score** = mission points + time bonus (5 per second left, only if all 4 are done)
+ integrity bonus (50 per completed mission × rover integrity), × 1.5 in hard mode.

**Integrity**: hitting rocks and driving into craters damages the rover (harder hit = more damage). Below 30 % it is slower.

**Hard mode** (MODE on the title screen, ×1.5): lidar only. The screen stays dark; rocks and crater rims appear as lidar
dots, mission objects fade in only near the rover, solar pads and the drop zone stay faintly outlined.
During the countdown the whole map is visible ("memorise the map"); at GO a lidar sweep turns the lights out.
- Like a real spinning lidar, a point only updates when the sweep line passes over it, so obstacles show up late:
  drive too fast and you hit rocks you have not seen yet.
- More craters and rocks, plus boulder fields with gaps just wide enough for the rover.
- One **dust storm** per turn: shorter lidar range, missing and fake points for ~14 s.
- Damage ×1.5, and the battery starts at 45 %, so you will need a solar pad.
The leaderboard shows H (hard) or N (normal). Too easy still? Lower `HARD_MULTIPLIER` in `js/config.js`.

## Staff tricks

- **F3**: debug overlay (fps, controller id, raw axes/buttons, game state).
- **Reset the leaderboard**: on any screen except during a turn (e.g. the title screen right after starting), hold
  **Share + Options** (or M + Esc) for 5 s, then X to delete or O to cancel.
- All tunable numbers (speeds, times, scores, battery drain, colours, volume) are in `js/config.js`.
  Useful ones: `TURN_DURATION`, `TIME_BONUS_PER_SECOND`, `ROVER.MAX_SPEED`, `ROVER.BUMP_DAMAGE`, `ARM.GRAB_RADIUS`,
  `BATTERY.START` / `START_HARD`, `MISSIONS.*`, `LIDAR.REVEAL_RADIUS`, `MASTER_VOLUME`.
- Scores and settings are saved in the browser (localStorage). Clearing Chrome's site data erases them.

## Files

```
index.html            canvas + script tags (order matters, no modules: works from file://)
css/style.css
js/config.js          all tunable numbers
js/storage.js         safe localStorage wrapper + settings
js/i18n.js            EN + NL texts (Dutch to be checked by a native speaker)
js/audio.js           Web Audio sound effects, engine hum, mute
js/input.js           gamepad + keyboard -> one controls object
js/render.js          canvas scaling, drawing helpers, logo
js/debug.js           F3 overlay
js/world.js           map generation (terrain, rocks, craters, sand, solar pads, lander)
js/camera.js          follow camera + screen shake
js/rover.js           Pegasus driving model, collisions, battery, integrity
js/arm.js             robotic arm (IK), grab / release / press
js/lidar.js           lidar: scan point cloud + dust storm (hard mode), simple demo (attract)
js/effects.js         wheel tracks, dust, debris / sparkle / confetti particles
js/missions.js        the 4 missions (one fixed run per turn)
js/hud.js             timer, score, battery, integrity, objective + arrow, signal meter, minimap
js/briefing.js        mission briefing card (timer stopped, X skips)
js/briefanim.js       looping mini-animations on the briefing cards
js/play.js            the PLAYING state
js/leaderboard.js     top 10 (one line per name, best score kept)
js/attract.js         AI rover for attract mode
js/screens.js         title, how-to, countdown, results, name entry, leaderboard, attract
js/admin.js           hidden staff leaderboard reset (any non-playing screen)
js/main.js            game loop + state machine
assets/logo.png
```

## Posters

`poster/poster.html` is the source of the A4 stand posters (controller, 4 illustrated missions, tips; white background for printing, Olympus MARS orange,
all drawings are inline SVG). To change the text, edit the
`TEXT` block at the bottom, then rebuild the PDFs (Chrome must be closed or use a separate profile):

```
"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --allow-file-access-from-files --no-pdf-header-footer --print-to-pdf="%CD%\poster\Pegasus-poster-en.pdf" "file:///%CD:\=/%/poster/poster.html#en"
```

(same with `nl`). Or open `poster.html#nl` in Chrome and print to PDF (A4, no margins, background graphics on).
