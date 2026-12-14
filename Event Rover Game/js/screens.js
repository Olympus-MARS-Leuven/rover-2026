// Non-playing screens: attract, title, how-to, countdown, results, name entry, leaderboard.
//
// Each screen: { enter(game), update(game, dt), render(game), onIdleExit?(game) }
const Screens = (() => {
  const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
  const C = CONFIG.COLORS;
  const LB = CONFIG.LEADERBOARD;
  const pressed = () => Input.controls.pressed;

  function blink(time, rate = 1.6) { return Math.sin(time * Math.PI * rate) > -0.3; }

  function padStatus(y) {
    const c = Input.controls;
    Render.text(c.gamepadConnected ? t('padConnected') : t('padMissing'), W / 2, y,
      { size: 26, color: c.gamepadConnected ? C.good : C.textDim, weight: '500' });
  }

  // Leaderboard table; highlight = rank index to blink, or -1
  function drawTable(x, y, w, rows, opts = {}) {
    const list = Leaderboard.list().slice(0, rows);
    const rowH = opts.rowH || 62;
    const size = opts.size || 38;
    if (list.length === 0) {
      Render.text(t('noScores'), x + w / 2, y + rowH, { size: size * 0.85, weight: '500', color: C.textDim });
      return;
    }
    list.forEach((e, i) => {
      const ry = y + i * rowH;
      const hl = i === opts.highlight;
      if (hl && blink(opts.time || 0, 3)) {
        Render.panel(x - 10, ry - rowH / 2 + 4, w + 20, rowH - 8, { fill: 'rgba(232,105,44,0.35)', border: C.orange, radius: 8 });
      }
      const col = i === 0 ? C.orange : C.text;
      Render.text(`${i + 1}.`, x + 60, ry, { size, mono: true, weight: '700', align: 'right', color: C.textDim });
      Render.text(e.name, x + 90, ry, { size, mono: true, weight: '700', align: 'left', color: col });
      Render.text(e.score, x + w - 90, ry, { size, mono: true, weight: '800', align: 'right', color: col });
      Render.text(e.mode, x + w - 20, ry, { size: size * 0.7, mono: true, weight: '700', align: 'right', color: e.mode === 'H' ? C.orange : C.textDim });
    });
  }

  // ---------- ATTRACT ----------
  const ATTRACT = {
    enter() { Attract.enter(); },
    update(game, dt) {
      if (pressed().confirm || pressed().pause) { Attract.leave(); Sound.play('select'); game.setState('TITLE'); return; }
      Attract.update(dt);
    },
    render(game) {
      const ctx = Render.ctx;
      Attract.renderScene(game.time);

      // Vignette so the overlay text reads well
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(0,0,0,0.6)');
      g.addColorStop(0.3, 'rgba(0,0,0,0)');
      g.addColorStop(0.75, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.7)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      Render.drawLogo(170, 140, 240, 220);
      Render.text(t('gameTitle'), 320, 110, { size: 56, weight: '900', align: 'left' });
      Render.text(t('attractSub'), 322, 170, { size: 30, weight: '500', align: 'left', color: C.orange });

      Render.panel(W - 620, 260, 580, 540, { fill: 'rgba(15,15,18,0.82)' });
      Render.text(t('leaderboard'), W - 330, 310, { size: 44, weight: '900', color: C.orange });
      drawTable(W - 600, 380, 540, 7, { size: 32, rowH: 56 });

      if (blink(game.stateTime)) {
        Render.text(t('pressXToPlay'), W / 2, 960, { size: 72, color: C.orange, weight: '900' });
      }
    },
  };

  // ---------- TITLE ----------
  const MENU = ['start', 'mode', 'lang'];
  let menuIndex = 0;

  const TITLE = {
    enter() { menuIndex = 0; },
    update(game) {
      const p = pressed();
      if (p.up) menuIndex = (menuIndex + MENU.length - 1) % MENU.length;
      if (p.down) menuIndex = (menuIndex + 1) % MENU.length;
      if (p.left || p.right || p.lang) toggleLanguage();
      if (p.up || p.down || p.left || p.right || p.lang) Sound.play('click');
      if (p.confirm) {
        Sound.play('select');
        const item = MENU[menuIndex];
        if (item === 'start') { game.setState('HOW_TO'); return; }
        if (item === 'mode') { Settings.hard = !Settings.hard; Settings.save(); }
        if (item === 'lang') toggleLanguage();
      }
    },
    render(game) {
      Render.backdrop(game.time);
      Render.drawLogo(W / 2, 190, 900, 220);
      Render.text(t('gameTitle'), W / 2, 370, { size: 72, weight: '800' });

      const best = Leaderboard.list()[0];
      if (best) {
        Render.text(`${t('bestScore')}: ${best.name}  ${best.score}`, W / 2, 438, { size: 30, weight: '600', color: C.textDim });
      }

      const rows = [
        t('menuStart'),
        `${t('menuMode')}:  ${Settings.hard ? t('modeHard') : t('modeNormal')}`,
        `${t('menuLanguage')}:  ◀ ${t('langName')} ▶`,
      ];
      rows.forEach((label, i) => {
        const y = 540 + i * 105;
        const sel = i === menuIndex;
        Render.panel(W / 2 - 380, y - 40, 760, 80, {
          fill: sel ? C.orange : C.panel, border: sel ? C.orange : C.panelBorder,
        });
        Render.text(label, W / 2, y, { size: 40, weight: '700', color: sel ? '#000' : C.text });
      });

      if (blink(game.stateTime)) {
        Render.text(t('pressXToStart'), W / 2, 910, { size: 48, color: C.orange, weight: '800' });
      }
      padStatus(975);
    },
  };

  // ---------- HOW TO PLAY: PS4 controller drawn in code ----------
  // Controller-local coordinates (origin at the centre); drawn scaled at PAD_X/PAD_Y.
  const PAD_X = W / 2, PAD_Y = 600, PAD_S = 1.45;
  const PAD_POINTS = {
    L2: [-186, -151], L1: [-184, -123], R2: [186, -151], R1: [184, -123],
    SHARE: [-92, -86], OPTIONS: [92, -86],
    DPAD: [-130, -40], LSTICK: [-70, 32], RSTICK: [70, 32],
    TRI: [130, -76], SQR: [94, -40], CIR: [166, -40], X: [130, -4],
  };

  function padLabels() {
    const left = [
      ['L2', t('ctrlReverse')],
      ['L1', t('ctrlCrabLeft')],
      ['SHARE', t('ctrlMute')],
      ['LSTICK', t('ctrlSteer')],
    ];
    const right = [
      ['R2', t('ctrlForward')],
      ['R1', t('ctrlCrabRight')],
      ['OPTIONS', t('ctrlPause')],
    ];
    right.push(['X', t('ctrlGrabPress')], ['RSTICK', t('ctrlArm')]);
    return { left, right };
  }

  function padToScreen([x, y]) { return [PAD_X + x * PAD_S, PAD_Y + y * PAD_S]; }

  function drawController(ctx, time) {
    ctx.save();
    ctx.translate(PAD_X, PAD_Y);
    ctx.scale(PAD_S, PAD_S);

    // Shoulder buttons
    const shoulder = (x, y, w, h, label) => {
      Render.roundRect(x, y, w, h, 8);
      ctx.fillStyle = '#3A3A42';
      ctx.fill();
      Render.text(label, x + w / 2, y + h / 2 + 1, { size: 14, weight: '800', color: '#ddd' });
    };
    shoulder(-190, -164, 96, 26, 'L2');
    shoulder(94, -164, 96, 26, 'R2');
    shoulder(-188, -134, 92, 22, 'L1');
    shoulder(96, -134, 92, 22, 'R1');

    // Body + grips
    ctx.fillStyle = '#26262C';
    ctx.strokeStyle = '#4A4A55';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-170, -112);
    ctx.lineTo(170, -112);
    ctx.quadraticCurveTo(212, -110, 222, -60);
    ctx.lineTo(250, 120);
    ctx.quadraticCurveTo(255, 175, 205, 178);
    ctx.quadraticCurveTo(170, 178, 150, 135);
    ctx.lineTo(118, 78);
    ctx.lineTo(-118, 78);
    ctx.lineTo(-150, 135);
    ctx.quadraticCurveTo(-170, 178, -205, 178);
    ctx.quadraticCurveTo(-255, 175, -250, 120);
    ctx.lineTo(-222, -60);
    ctx.quadraticCurveTo(-212, -110, -170, -112);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Touchpad + light bar
    Render.roundRect(-70, -108, 140, 78, 10);
    ctx.fillStyle = '#1B1B20';
    ctx.fill();
    ctx.strokeStyle = '#3C3C46';
    ctx.stroke();
    ctx.fillStyle = C.orange;
    ctx.fillRect(-40, -114, 80, 4);

    // Share / Options
    for (const [x, y] of [PAD_POINTS.SHARE, PAD_POINTS.OPTIONS]) {
      Render.roundRect(x - 7, y - 13, 14, 26, 6);
      ctx.fillStyle = '#444';
      ctx.fill();
    }

    // D-pad
    const [dx, dy] = PAD_POINTS.DPAD;
    ctx.fillStyle = '#3A3A42';
    ctx.fillRect(dx - 12, dy - 38, 24, 76);
    ctx.fillRect(dx - 38, dy - 12, 76, 24);

    // Sticks
    for (const [x, y] of [PAD_POINTS.LSTICK, PAD_POINTS.RSTICK]) {
      ctx.fillStyle = '#15151A';
      ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3A3A42';
      ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#555';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.stroke();
    }

    // Face buttons with their symbols
    const face = (key, color, drawSymbol) => {
      const [x, y] = PAD_POINTS[key];
      ctx.fillStyle = '#15151A';
      ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      drawSymbol(x, y);
      ctx.stroke();
    };
    face('TRI', '#3CD9A0', (x, y) => { ctx.moveTo(x, y - 9); ctx.lineTo(x + 8, y + 6); ctx.lineTo(x - 8, y + 6); ctx.closePath(); });
    face('CIR', '#E8402C', (x, y) => { ctx.arc(x, y, 8, 0, Math.PI * 2); });
    face('SQR', '#E86FB8', (x, y) => { ctx.rect(x - 7, y - 7, 14, 14); });
    face('X', '#6FA8E8', (x, y) => { ctx.moveTo(x - 7, y - 7); ctx.lineTo(x + 7, y + 7); ctx.moveTo(x + 7, y - 7); ctx.lineTo(x - 7, y + 7); });

    ctx.restore();

    // Labels with leader lines
    const { left, right } = padLabels();
    const place = (list, side) => {
      const x = side === 'L' ? PAD_X - 430 : PAD_X + 430;
      // Each label level with its control, pushed down to keep 70 px between labels
      const sorted = list.map(([key, text]) => ({ key, text, py: padToScreen(PAD_POINTS[key])[1] }))
        .sort((a, b) => a.py - b.py);
      let prevY = -Infinity;
      for (const l of sorted) { l.ly = Math.max(l.py, prevY + 70); prevY = l.ly; }
      sorted.forEach(({ key, text, ly }, i) => {
        const [px, py] = padToScreen(PAD_POINTS[key]);
        const pulse = 0.6 + 0.4 * Math.sin(time * 3 + i);
        ctx.strokeStyle = `rgba(232,105,44,${pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + (side === 'L' ? 12 : -12), ly);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = C.orange;
        ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
        Render.text(text, x + (side === 'L' ? 0 : 0), ly, {
          size: 34, weight: '700', align: side === 'L' ? 'right' : 'left',
        });
      });
    };
    place(left, 'L');
    place(right, 'R');
  }

  const HOW_TO = {
    enter() {},
    update(game) {
      // No timer: players take the time they need, then press X
      if (game.stateTime > 0.4 && pressed().confirm) {
        Sound.play('select');
        game.setState('COUNTDOWN');
      }
    },
    render(game) {
      Render.backdrop(game.time);
      Render.text(t('howToTitle'), W / 2, 90, { size: 72, weight: '900', color: C.orange });
      Render.text(t('howToGoal'), W / 2, 168, {
        size: 36, weight: '600',
      });
      Render.text(Settings.hard ? `${t('modeHard')} – ${t('hardHowTo')}` : t('modeNormal'), W / 2, 222, {
        size: 28, weight: '800', color: Settings.hard ? C.orange : C.textDim,
      });
      drawController(Render.ctx, game.time);

      Render.panel(W / 2 - 330, 992, 660, 66, { border: C.orange });
      Render.text(t('pressXWhenReady'), W / 2, 1026, {
        size: 34, weight: '800', color: C.orange, alpha: Math.sin(game.time * 4) > -0.3 ? 1 : 0.55,
      });
    },
  };

  // ---------- COUNTDOWN ----------
  // The new world is generated here and shown behind the numbers.
  let beeped = 0;
  let countdownTime = 0;   // runs only once the first mission briefing is closed
  const COUNTDOWN = {
    enter() {
      try { Play.prepare(); } catch (e) { console.error('prepare', e); }
      beeped = 0;
      countdownTime = 0;
      // First mission briefing, then 3-2-1
      Briefing.start(Missions.current, 1, Missions.state.total);
    },
    update(game, dt) {
      if (Briefing.update(dt, pressed().confirm)) return;
      countdownTime += dt;
      if (countdownTime >= CONFIG.COUNTDOWN_SECONDS) { game.setState('PLAYING'); return; }
      // One beep at the start of every number
      if (countdownTime >= beeped) { beeped++; Sound.play('countdown'); }
    },
    render(game) {
      Play.renderScene(game);
      Render.ctx.fillStyle = 'rgba(0,0,0,0.45)';
      Render.ctx.fillRect(0, 0, W, H);
      if (Briefing.active) { Briefing.render(game.time); return; }
      const n = Math.max(1, CONFIG.COUNTDOWN_SECONDS - Math.floor(countdownTime));
      const f = countdownTime % 1;          // 0..1 within the current second
      const size = 360 * (1.25 - 0.35 * f);
      Render.text(n, W / 2, H / 2, { size, weight: '900', color: C.orange, alpha: 1 - f * 0.6, mono: true });
      if (Settings.hard) {
        // Hard mode: the map is visible only now
        Render.panel(W / 2 - 520, H - 190, 1040, 100, { border: C.good });
        Render.text(t('hardCountdown'), W / 2, H - 140, {
          size: 40, weight: '800', color: C.good, alpha: Math.sin(game.stateTime * 6) > -0.4 ? 1 : 0.6,
        });
      }
    },
  };

  // ---------- RESULTS ----------
  let fanfare = false;
  const RESULTS = {
    enter(game) {
      fanfare = !!(game.lastRun && game.lastRun.newBest);
    },
    update(game) {
      if (fanfare && game.stateTime > 0.4) { fanfare = false; Sound.play('highScore'); }
      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && pressed().confirm) {
        Sound.play('select');
        const run = game.lastRun;
        game.highlightRank = -1;
        game.setState(run && run.qualifies ? 'NAME_ENTRY' : 'LEADERBOARD');
      }
    },
    render(game) {
      Render.backdrop(game.time);
      const run = game.lastRun || {
        completed: [], points: 0, hard: false, multiplier: 1, total: 0, missionCount: 4,
        allDone: false, timeBonus: 0, timeLeft: 0, integrity: 100, integrityBonus: 0,
      };
      Render.text(t('results'), W / 2, 100, { size: 88, weight: '800', color: C.orange });
      Render.drawLogo(170, 110, 240, 150);

      // Breakdown rows: [label, value, color]
      const rows = run.completed.map((m, i) => [`${i + 1}. ${t(m.titleKey)}`, `${m.points}`, C.text]);
      if (rows.length === 0) rows.push([t('noMissions'), '0', C.textDim]);
      if (run.allDone) rows.push([`${t('timeBonus')} (${run.timeLeft} s)`, `+${run.timeBonus}`, C.good]);
      rows.push([`${t('integrityBonus')} (${run.integrity}%)`, `+${run.integrityBonus}`, run.integrity > 60 ? C.good : C.orange]);
      if (run.hard) rows.push([t('hardBonus'), `×${run.multiplier}`, C.orange]);

      const px = W / 2 - 520, pw = 1040, RH = 52;
      const ph = 84 + rows.length * RH;
      Render.panel(px, 180, pw, ph);
      let y = 226;
      Render.text(`${t('missionsDone')}: ${run.completed.length}/${run.missionCount}`, px + 40, y, {
        size: 32, weight: '700', align: 'left', color: run.allDone ? C.good : C.textDim,
      });
      y += 60;
      for (const [label, value, color] of rows) {
        Render.text(label, px + 40, y, { size: 34, weight: '600', align: 'left', color });
        Render.text(value, px + pw - 40, y, { size: 34, mono: true, weight: '700', align: 'right', color });
        y += RH;
      }

      // Total
      const ty = 180 + ph + 60;
      Render.text(t('total'), W / 2, ty, { size: 40, weight: '700', color: C.textDim });
      Render.text(run.total, W / 2, ty + 82, { size: 120, weight: '900', mono: true, color: C.orange });

      if (run.newBest) {
        const k = 1 + 0.06 * Math.sin(game.stateTime * 8);
        Render.text(t('newHighScore'), W / 2, ty + 178, { size: 60 * k, weight: '900', color: C.good });
      } else if (run.qualifies) {
        Render.text(t('top10'), W / 2, ty + 178, { size: 50, weight: '900', color: C.good });
      }

      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && blink(game.stateTime)) {
        Render.text(t('pressXToContinue'), W / 2, 1030, { size: 40, color: C.orange, weight: '700' });
      }
    },
  };

  // ---------- NAME ENTRY (arcade style) ----------
  const CHARS = CONFIG.NAME_CHARS;
  const name = { slots: [], cursor: 0, repeat: 0 };

  function nameString() {
    return name.slots.map((i) => CHARS[i]).join('').trim().replace(/\s+/g, ' ');
  }

  function saveName(game) {
    const run = game.lastRun;
    if (!run || run.saved) return;
    run.saved = true;
    game.highlightRank = Leaderboard.add(nameString() || CONFIG.DEFAULT_NAME, run.total, run.hard ? 'H' : 'N');
  }

  const NAME_ENTRY = {
    enter() {
      name.slots = new Array(LB.NAME_LENGTH).fill(0);
      name.slots[0] = 1;   // 'A'
      name.cursor = 0;
    },
    update(game, dt) {
      const c = Input.controls;
      const p = c.pressed;
      const n = CHARS.length;
      // Holding up/down scrolls through the letters
      if (c.held.up || c.held.down) {
        name.repeat += dt;
        if (name.repeat > 0.45) {
          name.repeat -= 0.09;
          const d = c.held.up ? 1 : n - 1;
          name.slots[name.cursor] = (name.slots[name.cursor] + d) % n;
        }
      } else {
        name.repeat = 0;
      }
      if (c.typed.length > 0) {
        // Keyboard typing (W/A/S/D also send directions: ignore those this step)
        for (const ch of c.typed) {
          const k = CHARS.indexOf(ch);
          if (k < 0) continue;
          name.slots[name.cursor] = k;
          name.cursor = Math.min(LB.NAME_LENGTH - 1, name.cursor + 1);
        }
      } else {
        if (p.up || p.down || p.left || p.right) Sound.play('click');
        if (p.up) name.slots[name.cursor] = (name.slots[name.cursor] + 1) % n;
        if (p.down) name.slots[name.cursor] = (name.slots[name.cursor] + n - 1) % n;
        if (p.left) name.cursor = Math.max(0, name.cursor - 1);
        if (p.right) name.cursor = Math.min(LB.NAME_LENGTH - 1, name.cursor + 1);
      }
      if (p.back) {
        if (name.slots[name.cursor] === 0 && name.cursor > 0) name.cursor--;
        name.slots[name.cursor] = 0;
      }
      if (game.stateTime > 0.6 && p.confirm) {
        Sound.play('select');
        saveName(game);
        game.setState('LEADERBOARD');
      }
    },
    onIdleExit(game) { saveName(game); },
    render(game) {
      const ctx = Render.ctx;
      const run = game.lastRun || { total: 0 };
      Render.backdrop(game.time);
      Render.text(run.newBest ? t('newHighScore') : t('top10'), W / 2, 150, { size: 88, weight: '900', color: C.orange });
      Render.text(`${t('score')}  ${run.total}`, W / 2, 260, { size: 56, weight: '700', mono: true });
      Render.text(t('enterName'), W / 2, 360, { size: 44, weight: '600' });

      const bw = 110, gap = 16;
      const x0 = W / 2 - (LB.NAME_LENGTH * bw + (LB.NAME_LENGTH - 1) * gap) / 2;
      for (let i = 0; i < LB.NAME_LENGTH; i++) {
        const x = x0 + i * (bw + gap), y = 450;
        const sel = i === name.cursor;
        Render.panel(x, y, bw, 150, { fill: sel ? 'rgba(232,105,44,0.25)' : C.panel, border: sel ? C.orange : C.panelBorder, lineWidth: sel ? 4 : 2 });
        const ch = CHARS[name.slots[i]];
        Render.text(ch === ' ' ? '_' : ch, x + bw / 2, y + 78, {
          size: 96, mono: true, weight: '800', color: ch === ' ' ? C.textDim : C.text,
          alpha: sel && !blink(game.stateTime, 2.5) ? 0.4 : 1,
        });
        if (sel) {
          ctx.fillStyle = C.orange;
          ctx.beginPath(); ctx.moveTo(x + bw / 2, y - 40); ctx.lineTo(x + bw / 2 - 22, y - 14); ctx.lineTo(x + bw / 2 + 22, y - 14); ctx.fill();
          ctx.beginPath(); ctx.moveTo(x + bw / 2, y + 190); ctx.lineTo(x + bw / 2 - 22, y + 164); ctx.lineTo(x + bw / 2 + 22, y + 164); ctx.fill();
        }
      }
      Render.text(t('nameHelp'), W / 2, 760, { size: 36, weight: '600', color: C.textDim });
      Render.text(t('nameHelpKeys'), W / 2, 815, { size: 26, weight: '500', color: C.textDim });
      if (game.stateTime > 0.6 && blink(game.stateTime)) {
        Render.text(t('pressXToSave'), W / 2, 940, { size: 48, weight: '800', color: C.orange });
      }
    },
  };

  // ---------- LEADERBOARD ----------
  // (The hidden reset lives in admin.js and works on every non-playing screen.)
  const LEADERBOARD = {
    enter() {},
    update(game) {
      const done = game.stateTime >= CONFIG.LEADERBOARD_DURATION;
      if (done || (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && Input.controls.pressed.confirm)) {
        if (!done) Sound.play('select');
        game.setState('ATTRACT');
      }
    },
    render(game) {
      Render.backdrop(game.time);
      Render.text(t('leaderboard'), W / 2, 110, { size: 96, weight: '900', color: C.orange });
      Render.panel(W / 2 - 520, 190, 1040, 680);
      drawTable(W / 2 - 480, 250, 960, LB.SIZE, { highlight: game.highlightRank, time: game.time, size: 40, rowH: 64 });
      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && blink(game.stateTime)) {
        Render.text(t('pressXToContinue'), W / 2, 960, { size: 40, color: C.orange, weight: '700' });
      }
    },
  };

  return { ATTRACT, TITLE, HOW_TO, COUNTDOWN, RESULTS, NAME_ENTRY, LEADERBOARD };
})();
