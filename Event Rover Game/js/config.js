// All tunable numbers in one place.
const CONFIG = {
  // Design resolution (letterboxed to fit the window)
  DESIGN_W: 1920,
  DESIGN_H: 1080,

  // Game loop
  FIXED_STEP: 1 / 60,      // seconds per update step
  MAX_FRAME_DT: 0.05,      // clamp a slow frame to 50 ms

  // Input
  STICK_DEADZONE: 0.15,
  TRIGGER_DEADZONE: 0.05,
  STICK_MENU_THRESHOLD: 0.6,   // stick push that counts as a D-pad press in menus
  STICK_MENU_RELEASE: 0.35,    // stick must return below this before the next press

  // Gamepad button indexes (Chrome "standard" mapping, PS4 controller)
  PAD: {
    CROSS: 0, CIRCLE: 1, SQUARE: 2, TRIANGLE: 3,
    L1: 4, R1: 5, L2: 6, R2: 7,
    SHARE: 8, OPTIONS: 9, L3: 10, R3: 11,
    UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, PS: 16, TOUCHPAD: 17,
  },
  PAD_BUTTON_NAMES: ['X', 'O', 'SQR', 'TRI', 'L1', 'R1', 'L2', 'R2',
    'SHR', 'OPT', 'L3', 'R3', 'UP', 'DN', 'LT', 'RT', 'PS', 'PAD'],

  // Timings (seconds)
  TURN_DURATION: 120,
  HOWTO_IDLE: 120,         // the how-to screen waits for X (back to attract mode only after this long idle)
  COUNTDOWN_SECONDS: 3,
  GO_FLASH_DURATION: 0.8,
  // Mission briefing card (middle of the screen) before every mission; the turn timer is stopped meanwhile
  BRIEFING: {
    DURATION: 11,            // seconds before it closes by itself (the animation loops every 6.5 s)
    SKIP_AFTER: 0.6,         // X closes it (not right away, so a late X press does not skip it)
    AFTER_COMPLETE: 1.6,     // "MISSION COMPLETE" stays alone on screen this long first
  },
  ATTRACT_IDLE: 30,        // idle on a non-playing screen -> attract mode
  PLAY_IDLE_WARN: 20,      // idle while playing -> "Still there?"
  PLAY_IDLE_END: 10,       // extra idle after the warning -> end the turn
  SCREEN_INPUT_LOCK: 1.0,  // ignore Cross for this long after entering results-like screens
  LEADERBOARD_DURATION: 15,
  TOAST_DURATION: 3,

  END_BANNER_DURATION: 1.8,  // "Time's up!" shown before the results screen
  HARD_MULTIPLIER: 1.5,      // hard mode (lidar only) score multiplier
  TIME_BONUS_PER_SECOND: 5,  // all 4 missions done: bonus per second left

  // World (px)
  WORLD: {
    W: 4000,
    H: 2500,
    CRATERS: 16,
    SAND_PATCHES: 12,
    ROCKS: 50,
    SMALL_ROCKS: 220,
    PEBBLES: 9000,
    SOLAR_PADS: 3,
    // Hard mode: a denser map with boulder fields (gaps just wide enough for the rover)
    CRATERS_HARD: 20,
    ROCKS_HARD: 70,
    BOULDER_FIELDS: 8,
    FIELD_ROCKS: 7,        // rocks per field (fewer if they do not fit)
    FIELD_SPREAD: 230,     // field radius
    FIELD_GAP: 112,        // free space between two field rocks (rover is 96 wide)
    LANDER_RADIUS: 95,     // solid
    EDGE: 70,              // rover keeps this far from the world border
  },

  CAMERA: {
    ZOOM: 1,               // >1 zooms in, <1 shows more of the map
    FOLLOW_RATE: 4,        // higher = snappier follow
    LOOKAHEAD: 0.35,       // seconds of velocity to look ahead
    OFFSET_Y: -30,         // aim a bit above the rover (timer at the top)
    SHAKE_DECAY: 7,        // per second (exponential)
    SHAKE_MAX: 18,
  },

  ROVER: {
    LENGTH: 120,
    WIDTH: 90,
    WHEELBASE: 80,             // distance front axle <-> rear axle
    MAX_SPEED: 330,            // px/s
    REVERSE_FACTOR: 1,         // reverse as fast as forward
    CRAB_SPEED_FACTOR: 0.6,
    ACCEL: 520,                // px/s^2
    BRAKE: 900,
    COAST: 380,                // friction when no throttle
    MAX_STEER_DEG: 35,         // wheel angle at low speed
    MAX_STEER_FAST_DEG: 15,    // wheel angle at full speed (keeps it from spinning out)
    MAX_CRAB_DEG: 90,
    WHEEL_TURN_RATE: 5,        // rad/s, how fast the wheels rotate to their angle
    COLLIDE_RADIUS: 48,        // two circles, front and back
    COLLIDE_OFFSET: 28,
    BOUNCE: 0.35,              // fraction of speed kept (reversed) when hitting a rock
    SAND_FACTOR: 0.5,
    CRATER_FACTOR: 0.3,
    HOLD_FACTOR: 0.85,         // carrying an object
    CRATER_SHAKE: 3,
    BUMP_SHAKE: 9,

    // Integrity (damage): rocks and craters hurt, a healthy rover earns a bonus at the end
    BUMP_DAMAGE: 14,           // % at a full-speed hit (scales with impact speed)
    CRATER_DAMAGE: 5,          // % driving into a crater at full speed (scales with speed)
    DAMAGED_BELOW: 30,         // below this % the rover limps...
    DAMAGED_SPEED: 0.75,       // ...at this fraction of its speed
    INTEGRITY_BONUS: 50,       // per completed mission, × integrity
    DAMAGE_HARD: 1.5,          // hard mode: every hit hurts more
  },

  ARM: {
    MOUNT_X: 46,           // arm base, forward of the rover centre
    SEG1: 100,             // upper arm length
    SEG2: 95,              // forearm length
    REACH: 180,            // max distance base -> gripper (about 1.5 rover lengths)
    MIN_REACH: 45,
    MAX_ANGLE_DEG: 100,    // left/right limit from straight ahead
    TARGET_SPEED: 420,     // crosshair speed, px/s
    FOLLOW_RATE: 10,       // gripper smoothing
    GRAB_RADIUS: 40,
    REST_X: 110,           // starting target, in front of the base

  },

  EFFECTS: {
    MAX_PARTICLES: 350,
    MAX_TRACKS: 700,
    TRACK_SPACING: 9,            // px of travel between track marks
    TRACK_LIFE: 14,              // seconds
    DUST_RATE: 40,               // particles/s at full speed
  },

  // Each turn is one fixed run: Sample Return first, then Probe / Navigation / Repair shuffled.
  MISSIONS: {
    COMPLETE_BANNER: 2.2,

    // Sample return
    SAMPLE_POINTS: 100,
    SAMPLE_COUNT: 3,
    SAMPLE_MIN_DIST: 600,      // from the lander
    SAMPLE_MAX_DIST: 1500,
    SAMPLE_SPACING: 600,       // min distance between samples
    SAMPLE_RADIUS: 16,
    SAMPLE_COLORS: ['#36E0D0', '#F5D547', '#C77DFF'],
    ZONE_RADIUS: 105,

    // Probe: hidden spot inside a search area, found with a signal meter. One attempt.
    PROBE_RADIUS: 13,
    PROBE_MIN_DIST: 800,       // search area distance from the rover when the mission starts
    PROBE_MAX_DIST: 1400,
    PROBE_AREA_RADIUS: 280,    // dashed search circle
    PROBE_AREA_OFFSET: 0.65,   // hidden spot lies within this fraction of the radius from the centre
    PROBE_SIGNAL_SIGMA: 110,   // signal = gaussian of the probe distance to the hidden spot
    PROBE_SIGNAL_STEPS: 12,    // meter segments
    PROBE_MAX_POINTS: 250,
    PROBE_PERFECT_DIST: 10,    // full points within this distance
    PROBE_ZERO_DIST: 130,      // 0 points from this distance

    // Navigation: numbered gates; stop inside each one, facing the arrows, so the camera reads the marker
    NAV_GATES: 3,
    NAV_GATE_WIDTH: 200,       // between the post centres (rover is 90 wide)
    NAV_POST_RADIUS: 16,
    NAV_STEP_MIN: 650,         // distance between consecutive gates
    NAV_STEP_MAX: 1050,
    NAV_SPACING: 550,          // min distance between any two gates (they never overlap)
    NAV_TURN_DEG: 60,          // gate direction varies this much from the straight line
    NAV_SCAN_DEPTH: 55,        // scan box half-length along the gate direction
    NAV_SCAN_ANGLE_DEG: 30,    // rover heading must be within this of the arrows
    NAV_SCAN_MAX_SPEED: 25,    // px/s: "stopped"
    NAV_SCAN_TIME: 1.5,        // seconds standing still for the camera lock
    NAV_POINTS: 100,
    NAV_DONE_POINTS: 100,

    // Repair: plug the right fuses into the panel, then press MASTER
    REPAIR_MIN_DIST: 650,
    REPAIR_MAX_DIST: 1200,
    FUSE_SLOTS: 3,
    FUSE_MIN_DIST: 220,        // spare fuses lie around the panel
    FUSE_MAX_DIST: 520,
    FUSE_RADIUS: 14,
    SLOT_RADIUS: 34,           // release a fuse this close to a slot to plug it in
    MASTER_PRESS_RADIUS: 30,
    FUSE_POINTS: 50,
    REPAIR_POINTS: 150,        // for pressing MASTER
    WRONG_FUSE_PENALTY: 30,
    FUSE_COLORS: ['#E8402C', '#3CD97A', '#3A8DFF', '#F5D547'],
  },

  // Hard mode: one dust storm per turn that blinds the lidar
  STORM: {
    START_MIN: 25,             // seconds into the turn
    START_MAX: 65,
    DURATION: 14,
    FADE: 2.5,                 // seconds to build up / die down
  },

  BATTERY: {
    START: 80,                 // %
    START_HARD: 45,            // hard mode: you will need a solar pad
    DRAIN_IDLE: 0.15,          // %/s always
    DRAIN_DRIVE: 0.65,         // %/s extra at full speed
    DRAIN_ARM: 0.25,           // %/s extra while moving the arm
    CHARGE_RATE: 12,           // %/s on a solar pad
    CHARGE_MAX_SPEED: 60,      // must (almost) stand still on the pad
    LOW: 20,                   // red bar + beeps below this
    LOW_POWER_EXIT: 15,        // low power mode ends once recharged to this
    LOW_POWER_FACTOR: 0.3,
    V_FULL: 54.6,              // 13S pack
    V_EMPTY: 39.0,
  },

  LIDAR: {
    RAYS: 360,
    RANGE: 600,
    SWEEP_SPEED: 3.2,          // rad/s
    SWEEP_SPEED_HARD: 3.6,     // hard mode: a point is only updated when the sweep passes (one turn ≈ 1.75 s)
    DUST_RANGE_LOSS: 0.45,     // dust storm at full strength: range × (1 - this)
    DUST_NOISE: 0.12,          // ...chance a ray returns a fake dust echo
    DUST_DROPOUT: 0.35,        // ...chance a ray returns nothing (old point stays)
    DARKNESS: 0.93,
    DARKNESS_HARD: 1.0,        // hard mode: nothing visible but the lidar
    REVEAL_RADIUS: 240,        // hard mode: mission objects fade in this close to the rover
    WIPE_DURATION: 1.6,        // hard mode: "lights out" sweep at GO
  },

  ATTRACT: {
    LIDAR_EVERY: 22,           // seconds between lidar demos
    LIDAR_FOR: 6,
    STUCK_TIME: 1.2,
  },

  LEADERBOARD: {
    SIZE: 10,
    NAME_LENGTH: 8,
    RESET_HOLD: 5,             // seconds holding Share + Options
  },
  NAME_CHARS: ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-',
  DEFAULT_NAME: 'ROVER',
  PX_PER_METER: 100,

  HUD: {
    MINIMAP_W: 340,
    POPUP_DURATION: 1.4,
  },

  // Look
  COLORS: {
    orange: '#E8692C',
    orangeDark: '#9C4219',
    text: '#FFFFFF',
    textDim: '#A8A8A8',
    panel: 'rgba(20, 20, 22, 0.88)',
    panelBorder: '#3A3A3E',
    good: '#3CD97A',
    bad: '#E8402C',
    marsDark: '#2A0F08',
    marsMid: '#5A2414',
    ground: '#7D3A22',
    groundDark: '#552414',
    groundLight: '#A0532F',
    sand: '#D39A62',
    craterDark: '#2E120A',
    craterRim: '#D28C5F',
  },
  FONT_UI: '"Segoe UI", "Helvetica Neue", Arial, sans-serif',
  FONT_MONO: 'Consolas, "Courier New", monospace',

  // Audio
  MASTER_VOLUME: 0.5,
  ENGINE_VOLUME: 0.12,
  LOW_BATTERY_BEEP_EVERY: 2.0,   // seconds
};
