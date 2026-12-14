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
  let beepTimer = 0;         // low battery beeps
  let wasCharging = false;
  let lastSecond = 0;        // for the last-10-seconds ticks
  let lastSweep = 0;         // lidar sweep tick
  const storm = { at: Infinity, warned: false };
  let briefed = null;        // the mission whose briefing was already shown   // hard mode dust storm (seconds into the turn)

  const hooks = {
    holding: false,
    shake: (a) => Camera.addShake(a),
    bump: (k, x, y) => {
      Sound.play('bump', k);
      Effects.burst(x, y, 'debris', ['#8A7A70', '#5E4E44', '#B0A090'], 8 + Math.round(k * 8));
    },
    damageFactor: 1,
    damage: (amount) => {
      if (amount >= 1) Hud.popup(`-${Math.round(amount)}%`, Rover.state.x, Rover.state.y - 90, C.bad);
    },
  };

  // Build a fresh world and reset everything. Called at the start of the countdown
  // so the world can be shown behind the 3-2-1.
  function prepare() {
    World.generate((Math.random() * 0x7fffffff) | 0, Settings.hard);
    Rover.reset(World.data.spawn);
    if (Settings.hard) Rover.state.battery = CONFIG.BATTERY.START_HARD;
    hooks.damageFactor = Settings.hard ? CONFIG.ROVER.DAMAGE_HARD : 1;
    const S = CONFIG.STORM;
    storm.at = Settings.hard ? S.START_MIN + Math.random() * (S.START_MAX - S.START_MIN) : Infinity;
    storm.warned = false;
    Arm.reset();
    Hud.reset();
    Effects.reset();
    Missions.start();
    Arm.update(0, { armX: 0, armY: 0 }, Rover.state, Missions.items());
    Lidar.set(false);           // hard mode: the map is visible during the countdown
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
    beepTimer = 0;
    wasCharging = false;
    lastSecond = Math.ceil(timeLeft);
    briefed = Missions.current;   // its briefing was shown during the countdown
    Briefing.stop();
    game.score = 0;
    Sound.play('go');
    if (Settings.hard) {
      // Lights out: one lidar sweep turns the world dark
      Lidar.startWipe(CONFIG.LIDAR.WIPE_DURATION, true);
      Sound.play('lightsOut');
    }
  }

  // Score: mission points + time bonus (all missions done) + integrity bonus, × hard multiplier
  function timeBonus() {
    return Missions.allDone ? Math.round(timeLeft) * CONFIG.TIME_BONUS_PER_SECOND : 0;
  }

  function finish(game) {
    const completed = Missions.state.completed.slice();
    const points = Missions.points;
    const integrity = Math.round(Rover.state.integrity);
    const integrityBonus = Math.round(CONFIG.ROVER.INTEGRITY_BONUS * completed.length * integrity / 100);
    const tBonus = timeBonus();
    const multiplier = Settings.hard ? CONFIG.HARD_MULTIPLIER : 1;
    game.lastRun = {
      completed,
      points,
      allDone: Missions.allDone,
      missionCount: Missions.state.total,
      timeLeft: Math.round(timeLeft),
      timeBonus: tBonus,
      integrity,
      integrityBonus,
      hard: Settings.hard,
      multiplier,
      total: Math.round((points + tBonus + integrityBonus) * multiplier),
    };
    game.lastRun.qualifies = Leaderboard.qualifies(game.lastRun.total);
    game.lastRun.newBest = Leaderboard.isBest(game.lastRun.total);
    Lidar.set(false);
    Briefing.stop();
    Sound.setEngine(0, false);
    game.score = game.lastRun.total;
    game.setState('RESULTS');
  }

  // Hard mode: one dust storm per turn degrades the lidar for a few seconds
  function updateStorm() {
    const S = CONFIG.STORM;
    const el = CONFIG.TURN_DURATION - timeLeft - storm.at;
    if (el < 0) return;
    if (!storm.warned) {
      storm.warned = true;
      Hud.banner(t('dustStorm'), t('dustStormSub'), 2.5);
      Sound.play('storm');
    }
    Lidar.setDust(el < S.DURATION ? Math.min(1, el / S.FADE, (S.DURATION - el) / S.FADE) : 0);
  }

  function onDisconnect() {
    paused = true;
    pauseReason = 'disconnected';
  }

  // Engine hum: on only while actually driving (not paused / ending / "Still there?")
  let engineLevel = -1;
  function update(game, dt) {
    engineLevel = -1;
    step(game, dt);
    if (game.state === 'PLAYING') Sound.setEngine(Math.max(0, engineLevel), engineLevel >= 0);
  }

  function step(game, dt) {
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
      if (p.up || p.down) { pauseIndex = 1 - pauseIndex; Sound.play('click'); }
      if (p.pause) { paused = false; return; }
      if (p.confirm) {
        Sound.play('select');
        if (PAUSE_MENU[pauseIndex] === 'resume') paused = false;
        else finish(game);
      }
      return;
    }

    if (ending > 0) {
      ending -= dt;
      Hud.update(dt);
      Effects.update(dt);
      Camera.update(dt, Rover.state);
      if (ending <= 0) finish(game);
      return;
    }

    if (p.pause) { paused = true; pauseReason = 'menu'; pauseIndex = 0; return; }

    // Between missions: the timer stops while "MISSION COMPLETE" and the next briefing show
    if (Briefing.update(dt, p.confirm)) {
      Hud.update(dt);
      Effects.update(dt);
      Camera.update(dt, Rover.state);
      return;
    }

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      ending = CONFIG.END_BANNER_DURATION;
      Hud.banner(t('timeUp'), '', CONFIG.END_BANNER_DURATION);
      Sound.play('timeUp');
      return;
    }
    const sec = Math.ceil(timeLeft);
    if (sec !== lastSecond) { lastSecond = sec; if (sec <= 10) Sound.play('timeTick'); }

    const r = Rover.state;
    hooks.holding = !!Arm.state.held;
    Rover.update(dt, c, hooks);
    Arm.update(dt, c, r, Missions.items(), Missions.pressableAt);
    if (p.confirm) Sound.play(Arm.action());
    Rover.updateBattery(dt, Arm.state.moving);
    Missions.update(dt);
    if (!Missions.allDone && Missions.current && Missions.current !== briefed) {
      briefed = Missions.current;
      const done = Missions.state.completed.length;
      Briefing.start(briefed, done + 1, Missions.state.total, CONFIG.BRIEFING.AFTER_COMPLETE);
      r.v = 0;   // the rover waits
    }

    // All missions done: the turn ends early with a time bonus
    if (Missions.allDone) {
      ending = CONFIG.END_BANNER_DURATION + 1;
      Hud.banner(t('allDone'), `${t('timeBonus')} +${timeBonus()}`, ending);
      Sound.play('highScore');
      return;
    }
    updateStorm();
    Lidar.update(dt);
    Hud.update(dt);
    Effects.roverTrail(r, dt);
    Effects.update(dt);
    Camera.update(dt, r);
    game.score = Missions.points;

    // Sounds that follow the state
    engineLevel = Math.abs(r.v) / CONFIG.ROVER.MAX_SPEED;
    if (r.charging && !wasCharging) Sound.play('charge');
    wasCharging = r.charging;
    beepTimer -= dt;
    if (r.battery < CONFIG.BATTERY.LOW && !r.charging && beepTimer <= 0) {
      Sound.play('lowBattery');
      beepTimer = CONFIG.LOW_BATTERY_BEEP_EVERY;
    }
    if (Lidar.on && Lidar.sweep < lastSweep) Sound.play('lidarTick');
    lastSweep = Lidar.sweep;

    game.debugInfo = `rover x${r.x.toFixed(0)} y${r.y.toFixed(0)} v${r.v.toFixed(0)} ` +
      `wheels ${(r.af * 57.3).toFixed(0)}/${(r.ar * 57.3).toFixed(0)}deg ${r.terrain}${r.crabbing ? ' CRAB' : ''} ` +
      `bat ${r.battery.toFixed(1)}% int ${r.integrity.toFixed(0)}% ${Missions.current ? Missions.current.key : 'done'}` +
      `${Settings.hard ? ' HARD' : ''} audio ${Sound.running ? 'on' : 'locked'}`;
  }

  // Hard mode: in the dark, mission objects fade in near the rover; solar pads and the
  // drop zone stay faintly visible as beacons.
  function renderHardReveal(ctx, time) {
    const r = Rover.state;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(79,163,255,0.55)';
    for (const pad of World.data.pads) {
      ctx.strokeRect(pad.x - pad.w / 2, pad.y - pad.h / 2, pad.w, pad.h);
      ctx.globalAlpha = 0.7;
      World.drawBolt(ctx, pad.x, pad.y, 60);
      ctx.globalAlpha = 1;
    }
    const Z = World.data.zone;
    ctx.setLineDash([12, 12]);
    ctx.strokeStyle = 'rgba(232,105,44,0.6)';
    ctx.beginPath(); ctx.arc(Z.x, Z.y, Z.r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    // Three nested clips, so objects get clearer the closer they are
    const R = CONFIG.LIDAR.REVEAL_RADIUS * (1 - 0.4 * Lidar.dust);
    for (const f of [1, 0.72, 0.45]) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(r.x, r.y, R * f, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = 0.45;
      Missions.render(ctx, time);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // The world as seen by the camera (also used behind the countdown)
  function renderScene(game) {
    const ctx = Render.ctx;
    const view = Camera.view();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    Camera.apply(ctx);
    World.renderGround(ctx, view);
    Effects.renderTracks(ctx, view);
    World.renderObjects(ctx, view, game.time, Rover.state.charging ? Rover.state.pad : null);
    Missions.render(ctx, game.time);
    Effects.render(ctx, false);
    if (Settings.hard && Lidar.on) {
      Lidar.render(ctx, view, Rover.state, Missions.lidarTargets(), CONFIG.LIDAR.DARKNESS_HARD);
      renderHardReveal(ctx, game.time);
    }
    Hud.renderTargetMarker(Missions.target(Arm.state.held), game.time);
    Rover.draw(ctx);
    Arm.draw(ctx, Rover.state, game.time, Missions.drawItem);
    Effects.render(ctx, true);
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
      target: Missions.target(Arm.state.held),
      time: game.time,
      hard: Settings.hard,
      dust: Lidar.dust,
      meter: Missions.meter(),
    });

    // GO! flash
    if (game.stateTime < CONFIG.GO_FLASH_DURATION) {
      const f = game.stateTime / CONFIG.GO_FLASH_DURATION;
      Render.text(t('go'), W / 2, H / 2, { size: 260 + f * 120, weight: '900', color: C.orange, alpha: 1 - f });
    }

    Briefing.render(game.time);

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
      Render.drawLogo(W / 2, H - 120, 360, 130);
    }
  }

  return { prepare, enter, update, render, renderScene, onDisconnect, get timeLeft() { return timeLeft; } };
})();
