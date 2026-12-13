// Game loop (fixed timestep) + state machine.
//
// Flow: ATTRACT -> TITLE -> HOW_TO -> COUNTDOWN -> PLAYING -> RESULTS -> NAME_ENTRY -> LEADERBOARD -> ATTRACT
const Game = {
  state: '',
  stateTime: 0,   // seconds since entering the current state
  time: 0,        // total seconds since start
  score: 0,
  lastRun: null,  // results of the last turn (set by Play)
  debugInfo: '',  // extra line for the F3 overlay
  toast: { text: '', time: 0 },
  states: {},

  setState(name, data) {
    const next = this.states[name];
    if (!next) return;
    this.state = name;
    this.stateTime = 0;
    this.debugInfo = '';
    Input.resetIdle();
    try { next.enter(this, data); } catch (e) { console.error('enter ' + name, e); }
  },

  showToast(text) {
    this.toast.text = text;
    this.toast.time = CONFIG.TOAST_DURATION;
  },
};

// ---------- Global update / render ----------
function updateGame(dt) {
  const c = Input.controls;
  Game.time += dt;
  Game.stateTime += dt;
  if (Game.toast.time > 0) Game.toast.time -= dt;

  if (c.pressed.debug) Debug.toggle();
  if (c.pressed.mute) { Settings.muted = !Settings.muted; Settings.save(); }

  if (c.justConnected) Game.showToast(t('padConnected'));
  if (c.justDisconnected) {
    Game.showToast(t('padDisconnected'));
    if (Game.state === 'PLAYING') Play.onDisconnect(Game);
  }

  // Idle on any non-playing screen -> attract mode
  if (Game.state !== 'PLAYING' && Game.state !== 'ATTRACT' &&
      Input.idleSeconds() >= CONFIG.ATTRACT_IDLE) {
    Game.setState('ATTRACT');
    return;
  }

  Game.states[Game.state].update(Game, dt);
}

function renderGame() {
  Render.begin();
  try {
    Game.states[Game.state].render(Game);
  } catch (e) {
    console.error('render ' + Game.state, e);
  }

  if (Game.toast.time > 0) {
    const a = Math.min(1, Game.toast.time);
    const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
    Render.ctx.globalAlpha = a;
    Render.panel(W / 2 - 360, H - 110, 720, 70, { border: CONFIG.COLORS.orange });
    Render.text(Game.toast.text, W / 2, H - 75, { size: 32, weight: '700' });
    Render.ctx.globalAlpha = 1;
  }

  Debug.render(Game);
  Render.end();
}

// ---------- Boot + fixed-timestep loop ----------
(function boot() {
  Game.states = Object.assign({}, Screens, { PLAYING: Play });
  Input.init();
  Render.init();
  Game.setState('TITLE');

  const STEP = CONFIG.FIXED_STEP;
  let last = performance.now();
  let acc = 0;

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, CONFIG.MAX_FRAME_DT);
    Debug.frame(dt);

    try {
      Input.poll();
      acc += dt;
      while (acc >= STEP) {
        updateGame(STEP);
        Input.consume();
        acc -= STEP;
      }
    } catch (e) {
      console.error('update', e);
      Input.consume();
      acc = 0;
    }

    renderGame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
