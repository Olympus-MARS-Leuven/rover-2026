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
  HOWTO_DURATION: 8,
  COUNTDOWN_SECONDS: 3,
  GO_FLASH_DURATION: 0.8,
  ATTRACT_IDLE: 30,        // idle on a non-playing screen -> attract mode
  PLAY_IDLE_WARN: 20,      // idle while playing -> "Still there?"
  PLAY_IDLE_END: 10,       // extra idle after the warning -> end the turn
  SCREEN_INPUT_LOCK: 1.0,  // ignore Cross for this long after entering results-like screens
  LEADERBOARD_DURATION: 15,
  TOAST_DURATION: 3,

  END_BANNER_DURATION: 1.8,  // "Time's up!" shown before the results screen
  EXPERT_MULTIPLIER: 1.5,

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
    LANDER_RADIUS: 95,     // solid
    EDGE: 70,              // rover keeps this far from the world border
  },

  CAMERA: {
    ZOOM: 1,               // >1 zooms in, <1 shows more of the map
    FOLLOW_RATE: 4,        // higher = snappier follow
    LOOKAHEAD: 0.35,       // seconds of velocity to look ahead
    OFFSET_Y: -80,         // aim above the rover: the top HUD covers part of the screen
    SHAKE_DECAY: 7,        // per second (exponential)
    SHAKE_MAX: 18,
  },

  ROVER: {
    LENGTH: 120,
    WIDTH: 90,
    WHEELBASE: 80,             // distance front axle <-> rear axle
    MAX_SPEED: 330,            // px/s
    REVERSE_FACTOR: 0.6,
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
    GRAB_RADIUS: 36,
    REST_X: 110,           // starting target, in front of the base
  },

  MISSIONS: {
    SAMPLE_POINTS: 100,
    SAMPLE_COUNT: 2,
    SAMPLE_COUNT_HARD: 3,      // from the second round on
    SAMPLE_MIN_DIST: 650,      // from the lander
    SAMPLE_MAX_DIST: 1500,
    SAMPLE_MAX_DIST_HARD: 1900,
    SAMPLE_RADIUS: 16,
    SAMPLE_COLORS: ['#36E0D0', '#F5D547', '#C77DFF'],
    SPEED_BONUS_MAX: 100,      // bonus when done instantly...
    SPEED_BONUS_TIME: 75,      // ...falling to 0 after this many seconds
    ZONE_RADIUS: 105,
    COMPLETE_BANNER: 2.2,
  },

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

  // Audio (used from milestone 7)
  MASTER_VOLUME: 0.5,
};
