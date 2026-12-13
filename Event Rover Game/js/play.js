// PLAYING state: one 2-minute turn. Wires world, rover, arm, missions, camera and HUD together,
// and handles pause, "Still there?" and controller disconnects.
const Play = (() => {
  const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
  const C = CONFIG.COLORS;
  const PAUSE_MENU = ['resume', 'endTurn'];

  let prepared = false;
  let timeLeft = 0;
  let ending = 0;            // > 0 while the "Time's up" banner shows
  let paused = false;
  let pauseReason = '';      // 'menu' | 'disconnected'
  let pauseIndex = 0;
  let stillThere = false;

  const hooks = {
    holding: false,
    shake: (a) => Camera.addShake(a),
  };

  // Build a fresh world and reset everything. Called at the start of the countdown
  // so the world can be shown behind the 3-2-1.
  function prepare() {
    World.generate((Math.random() * 0x7fffffff) | 0);
    Rover.reset(World.data.spawn);
    Arm.reset();
    Hud.reset();
    Missions.start();
    Arm.update(0, { armX: 0, armY: 0 }, Rover.state, Missions.items());
    Camera.snap(Rover.state);
    prepared = true;
  }

  function enter(game) {
    if (!prepared) prepare();
    prepared = false;
    timeLeft = CONFIG.TURN_DURATION;
    ending = 0;
    paused = false;
    stillThere = false;
    game.score = 0;
  }

  function finish(game) {
    const completed = Missions.state.completed.slice();
    const points = Missions.points;
    const multiplier = Settings.expert ? CONFIG.EXPERT_MULTIPLIER : 1;
    game.lastRun = {
      completed,
      points,
      expert: Settings.expert,
      multiplier,
      total: Math.round(points * multiplier),
    };
    game.score = game.lastRun.total;
    game.setState('RESULTS');
  }

  function onDisconnect() {
    paused = true;
    pauseReason = 'disconnected';
  }

  function update(game, dt) {
    const c = Input.controls;
    const p = c.pressed;

    // Idle: "Still there?" after 20 s, end the turn 10 s later (also while paused)
    const idle = Input.idleSeconds();
    if (idle >= CONFIG.PLAY_IDLE_WARN + CONFIG.PLAY_IDLE_END) { finish(game); return; }
    if (idle >= CONFIG.PLAY_IDLE_WARN) { stillThere = true; return; }
    if (stillThere) { stillThere = false; return; }   // swallow the wake-up press

    if (paused) {
      if (pauseReason === 'disconnected') {
        if (p.confirm || p.pause) paused = false;
        return;
      }
      if (p.up || p.down) pauseIndex = 1 - pauseIndex;
      if (p.pause) { paused = false; return; }
      if (p.confirm) {
        if (PAUSE_MENU[pauseIndex] === 'resume') paused = false;
        else finish(game);
      }
      return;
    }

    if (ending > 0) {
      ending -= dt;
      Hud.update(dt);
      Camera.update(dt, Rover.state);
      if (ending <= 0) finish(game);
      return;
    }

    if (p.pause) { paused = true; pauseReason = 'menu'; pauseIndex = 0; return; }

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      ending = CONFIG.END_BANNER_DURATION;
      Hud.banner(t('timeUp'), '', CONFIG.END_BANNER_DURATION);
      return;
    }

    hooks.holding = !!Arm.state.held;
    Rover.update(dt, c, hooks);
    Arm.update(dt, c, Rover.state, Missions.items());
    if (p.confirm) Arm.action();
    Missions.update(dt);
    Hud.update(dt);
    Camera.update(dt, Rover.state);
    game.score = Missions.points;

    const r = Rover.state;
    game.debugInfo = `rover x${r.x.toFixed(0)} y${r.y.toFixed(0)} v${r.v.toFixed(0)} ` +
      `wheels ${(r.af * 57.3).toFixed(0)}/${(r.ar * 57.3).toFixed(0)}deg ${r.terrain}${r.crabbing ? ' CRAB' : ''}`;
  }

  // The world as seen by the camera (also used behind the countdown)
  function renderScene(game) {
    const ctx = Render.ctx;
    const view = Camera.view();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    Camera.apply(ctx);
    World.renderGround(ctx, view);
    World.renderObjects(ctx, view, game.time);
    Missions.render(ctx, game.time);
    Rover.draw(ctx);
    Arm.draw(ctx, Rover.state, game.time, Missions.drawItem);
    Hud.renderWorld(ctx);
    ctx.restore();
  }

  function render(game) {
    const ctx = Render.ctx;
    renderScene(game);

    Hud.render({
      timeLeft,
      score: Missions.points,
      mission: Missions.current,
      holding: Arm.state.held,
      rover: Rover.state,
      view: Camera.view(),
      markers: Missions.markers(),
      time: game.time,
    });

    // GO! flash
    if (game.stateTime < CONFIG.GO_FLASH_DURATION) {
      const f = game.stateTime / CONFIG.GO_FLASH_DURATION;
      Render.text(t('go'), W / 2, H / 2, { size: 260 + f * 120, weight: '900', color: C.orange, alpha: 1 - f });
    }

    // Overlays
    if (paused || stillThere) {
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(0, 0, W, H);
    }
    if (stillThere) {
      const left = Math.max(0, CONFIG.PLAY_IDLE_WARN + CONFIG.PLAY_IDLE_END - Input.idleSeconds());
      Render.text(t('stillThere'), W / 2, H / 2 - 80, { size: 110, weight: '800', color: C.orange });
      Render.text(t('stillThereSub'), W / 2, H / 2 + 40, { size: 44 });
      Render.text(Math.ceil(left), W / 2, H / 2 + 160, { size: 80, mono: true, weight: '700' });
    } else if (paused && pauseReason === 'disconnected') {
      Render.text(t('padDisconnected'), W / 2, H / 2 - 60, { size: 96, weight: '800', color: C.bad });
      Render.text(t('padReconnect'), W / 2, H / 2 + 50, { size: 44 });
    } else if (paused) {
      Render.text(t('paused'), W / 2, H / 2 - 160, { size: 110, weight: '800', color: C.orange });
      PAUSE_MENU.forEach((key, i) => {
        const y = H / 2 + i * 110;
        const sel = i === pauseIndex;
        Render.panel(W / 2 - 300, y - 40, 600, 80, { fill: sel ? C.orange : C.panel, border: sel ? C.orange : C.panelBorder });
        Render.text(t(key), W / 2, y, { size: 42, weight: '700', color: sel ? '#000' : C.text });
      });
    }
  }

  return { prepare, enter, update, render, renderScene, onDisconnect };
})();
