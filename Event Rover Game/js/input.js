// Gamepad API + keyboard fallback -> one "controls" object.
//
// controls.<analog>     : continuous values, refreshed every frame by poll()
// controls.pressed.<a>  : true for one update step after the button went down
// controls.held.<a>     : true while the button is held
const Input = (() => {
  const PAD = CONFIG.PAD;

  // Edge-triggered actions and their sources
  const ACTIONS = ['confirm', 'back', 'lidar', 'modeSwitch', 'pause', 'mute', 'lang',
    'up', 'down', 'left', 'right', 'debug'];

  const KEY_ACTIONS = {
    Space: 'confirm', Enter: 'confirm', NumpadEnter: 'confirm',
    Backspace: 'back',
    KeyL: 'lidar',
    Tab: 'modeSwitch',
    Escape: 'pause',
    KeyM: 'mute',
    KeyN: 'lang',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    F3: 'debug',
  };

  const PAD_ACTIONS = {
    [PAD.CROSS]: 'confirm',
    [PAD.CIRCLE]: 'back',
    [PAD.SQUARE]: 'lidar',
    [PAD.TRIANGLE]: 'modeSwitch',
    [PAD.OPTIONS]: 'pause',
    [PAD.SHARE]: 'mute',
    [PAD.UP]: 'up',
    [PAD.DOWN]: 'down',
    [PAD.LEFT]: 'left',
    [PAD.RIGHT]: 'right',
  };

  // Keys whose browser default (scrolling, focus change, find-next) we block.
  // F11 / F5 / F12 are deliberately NOT blocked.
  const BLOCK_DEFAULT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft',
    'ArrowRight', 'F3', 'Backspace', 'Enter']);

  const controls = {
    // Combined analog values
    throttle: 0,   // -1 (reverse) .. +1 (forward)
    steer: 0,      // -1 (left) .. +1 (right)
    crab: 0,       // -1 (L1 / Q) .. +1 (R1 / E)
    armX: 0,       // right stick / arrows, -1 .. +1
    armY: 0,       // right stick / arrows, -1 (up) .. +1 (down)
    // Raw gamepad values after dead zone
    leftX: 0, leftY: 0, rightX: 0, rightY: 0, l2: 0, r2: 0,

    pressed: {},
    held: {},
    typed: [],     // letters/digits typed on the keyboard since last step

    gamepadConnected: false,
    gamepadId: '',
    gamepadMapping: '',
    rawAxes: [],
    rawButtons: [],  // analog values 0..1
    justConnected: false,
    justDisconnected: false,
  };
  for (const a of ACTIONS) { controls.pressed[a] = false; controls.held[a] = false; }

  const keysDown = new Set();
  let prevPadButtons = [];
  let padIndex = -1;
  let stickMenuLatchX = 0;
  let stickMenuLatchY = 0;
  let lastInputTime = performance.now();
  const actionLog = [];   // [{ name, time }]

  function markInput() { lastInputTime = performance.now(); }

  function press(action) {
    controls.pressed[action] = true;
    actionLog.unshift({ name: action, time: performance.now() });
    if (actionLog.length > 8) actionLog.length = 8;
    markInput();
  }

  function init() {
    window.addEventListener('keydown', (e) => {
      if (BLOCK_DEFAULT.has(e.code)) e.preventDefault();
      markInput();
      if (!e.repeat) {
        keysDown.add(e.code);
        const action = KEY_ACTIONS[e.code];
        if (action) press(action);
      }
      if (e.key && e.key.length === 1 && /[a-z0-9]/i.test(e.key)) {
        controls.typed.push(e.key.toUpperCase());
      }
    });
    window.addEventListener('keyup', (e) => { keysDown.delete(e.code); });
    window.addEventListener('blur', () => { keysDown.clear(); });

    // Polling below is the source of truth; these events only make it react faster.
    window.addEventListener('gamepadconnected', () => { markInput(); });
    window.addEventListener('gamepaddisconnected', () => { /* detected in poll() */ });
  }

  function radialDeadzone(x, y) {
    const mag = Math.hypot(x, y);
    const dz = CONFIG.STICK_DEADZONE;
    if (mag < dz) return [0, 0];
    const scaled = Math.min(1, (mag - dz) / (1 - dz));
    return [x / mag * scaled, y / mag * scaled];
  }

  function triggerValue(btn) {
    if (!btn) return 0;
    const v = typeof btn.value === 'number' ? btn.value : (btn.pressed ? 1 : 0);
    return v < CONFIG.TRIGGER_DEADZONE ? 0 : v;
  }

  function findGamepad() {
    let pads = [];
    try {
      pads = navigator.getGamepads ? navigator.getGamepads() : [];
    } catch (e) {
      return null;
    }
    let best = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (p.index === padIndex) return p;            // stick with the current one
      if (!best || (p.mapping === 'standard' && best.mapping !== 'standard')) best = p;
    }
    return best;
  }

  function clamp1(v) { return Math.max(-1, Math.min(1, v)); }
  function key(code) { return keysDown.has(code) ? 1 : 0; }

  // Call once per rendered frame, before the update steps.
  function poll() {
    const pad = findGamepad();

    // Connection changes
    if (pad && !controls.gamepadConnected) {
      controls.justConnected = true;
      prevPadButtons = [];
    } else if (!pad && controls.gamepadConnected) {
      controls.justDisconnected = true;
    }
    if (pad && pad.index !== padIndex) prevPadButtons = [];
    controls.gamepadConnected = !!pad;
    padIndex = pad ? pad.index : -1;
    controls.gamepadId = pad ? pad.id : '';
    controls.gamepadMapping = pad ? (pad.mapping || '(none)') : '';

    let lx = 0, ly = 0, rx = 0, ry = 0, l2 = 0, r2 = 0, l1 = 0, r1 = 0;
    for (const a of ACTIONS) controls.held[a] = false;

    if (pad) {
      const axes = pad.axes || [];
      const buttons = pad.buttons || [];
      controls.rawAxes = Array.from(axes);
      controls.rawButtons = Array.from(buttons, (b) => (b ? b.value : 0));

      [lx, ly] = radialDeadzone(axes[0] || 0, axes[1] || 0);
      [rx, ry] = radialDeadzone(axes[2] || 0, axes[3] || 0);
      l2 = triggerValue(buttons[PAD.L2]);
      r2 = triggerValue(buttons[PAD.R2]);
      l1 = buttons[PAD.L1] && buttons[PAD.L1].pressed ? 1 : 0;
      r1 = buttons[PAD.R1] && buttons[PAD.R1].pressed ? 1 : 0;

      // Button edges -> actions
      for (let i = 0; i < buttons.length; i++) {
        const down = !!(buttons[i] && buttons[i].pressed);
        const action = PAD_ACTIONS[i];
        if (down) {
          markInput();
          if (action) controls.held[action] = true;
          if (!prevPadButtons[i] && action) press(action);
        }
        prevPadButtons[i] = down;
      }

      // Left stick also navigates menus (with hysteresis)
      const ax = axes[0] || 0, ay = axes[1] || 0;
      const on = CONFIG.STICK_MENU_THRESHOLD, off = CONFIG.STICK_MENU_RELEASE;
      if (stickMenuLatchY === 0 && Math.abs(ay) > on) {
        stickMenuLatchY = Math.sign(ay);
        press(ay < 0 ? 'up' : 'down');
      } else if (Math.abs(ay) < off) stickMenuLatchY = 0;
      if (stickMenuLatchX === 0 && Math.abs(ax) > on) {
        stickMenuLatchX = Math.sign(ax);
        press(ax < 0 ? 'left' : 'right');
      } else if (Math.abs(ax) < off) stickMenuLatchX = 0;

      if (lx || ly || rx || ry || l2 > 0.1 || r2 > 0.1) markInput();
    } else {
      controls.rawAxes = [];
      controls.rawButtons = [];
    }

    // Raw sticks (keyboard folded in)
    controls.leftX = clamp1(lx + (key('KeyD') - key('KeyA'))); controls.leftY = ly;
    controls.rightX = clamp1(rx + (key('ArrowRight') - key('ArrowLeft')));
    controls.rightY = clamp1(ry + (key('ArrowDown') - key('ArrowUp')));
    controls.l2 = l2; controls.r2 = r2;

    // Combine gamepad and keyboard
    controls.throttle = clamp1((r2 - l2) + (key('KeyW') - key('KeyS')));
    controls.steer = clamp1(lx + (key('KeyD') - key('KeyA')));
    controls.crab = clamp1((r1 - l1) + (key('KeyE') - key('KeyQ')));
    controls.armX = clamp1(rx + (key('ArrowRight') - key('ArrowLeft')));
    controls.armY = clamp1(ry + (key('ArrowDown') - key('ArrowUp')));

    for (const code of keysDown) {
      const action = KEY_ACTIONS[code];
      if (action) controls.held[action] = true;
    }
    if (keysDown.size > 0) markInput();
  }

  // Call after each update step: one-shot flags are seen by exactly one step.
  function consume() {
    for (const a of ACTIONS) controls.pressed[a] = false;
    controls.typed.length = 0;
    controls.justConnected = false;
    controls.justDisconnected = false;
  }

  function idleSeconds() { return (performance.now() - lastInputTime) / 1000; }
  function resetIdle() { markInput(); }

  return { init, poll, consume, idleSeconds, resetIdle, controls, actionLog };
})();
