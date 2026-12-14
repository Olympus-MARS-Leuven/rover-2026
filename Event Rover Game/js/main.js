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
  highlightRank: -1, // leaderboard row to highlight after name entry
  toast: { text: '', time: 0 },
  lastMuteToggle: -99,
  states: {},

  toggleMute(showToast = true) {
    Settings.muted = !Settings.muted;
    Settings.save();
    Sound.applyVolume();
    this.lastMuteToggle = this.time;
    if (showToast) this.showToast(t(Settings.muted ? 'soundOff' : 'soundOn'));
    else this.toast.time = 0;
  },

  setState(name, data) {
    const next = this.states[name];
    if (!next) return;
    this.state = name;
    this.stateTime = 0;
    this.debugInfo = '';
    Input.resetIdle();
    if (name !== 'PLAYING') Sound.setEngine(0, false);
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
  // Try to start audio on any button (Chrome may only accept keyboard / mouse, see README)
  if (!Sound.running && (c.pressed.confirm || c.pressed.back || c.pressed.pause)) Sound.unlock();
  // Share mutes, except as part of the staff reset combo (Share + Options) or a typed 'M'
  const typingName = Game.state === 'NAME_ENTRY' && c.typed.length > 0;
  if (c.pressed.mute && !c.held.pause && !typingName) Game.toggleMute();

  if (c.justConnected) Game.showToast(t('padConnected'));
  if (c.justDisconnected) {
    Game.showToast(t('padDisconnected'));
    if (Game.state === 'PLAYING') Play.onDisconnect(Game);
  }

  // Staff tools (hidden leaderboard reset) take the input while active
  if (Admin.update(Game, dt)) return;

  // Idle on any non-playing screen -> attract mode
  if (Game.state !== 'PLAYING' && Game.state !== 'ATTRACT' &&
      Input.idleSeconds() >= (Game.state === 'HOW_TO' ? CONFIG.HOWTO_IDLE : CONFIG.ATTRACT_IDLE)) {
    const st = Game.states[Game.state];
    if (st.onIdleExit) st.onIdleExit(Game);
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

  Admin.render();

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
  Sound.init();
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
