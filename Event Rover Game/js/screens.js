// Non-playing screens: attract, title, how-to, countdown, results, name entry, leaderboard.
// Milestone 1: working skeletons with real navigation; full content comes in milestone 6.
//
// Each screen: { enter(game, data), update(game, dt), render(game) }
const Screens = (() => {
  const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
  const C = CONFIG.COLORS;
  const pressed = () => Input.controls.pressed;

  function blink(time, rate = 1.6) { return Math.sin(time * Math.PI * rate) > -0.3; }

  function padStatus(y) {
    const c = Input.controls;
    Render.text(c.gamepadConnected ? t('padConnected') : t('padMissing'), W / 2, y,
      { size: 26, color: c.gamepadConnected ? C.good : C.textDim, weight: '500' });
  }

  function placeholderNote(y) {
    Render.text(t('comingSoon'), W / 2, y, { size: 22, color: C.textDim, weight: '400' });
  }

  // ---------- ATTRACT ----------
  const ATTRACT = {
    enter() {},
    update(game) {
      if (pressed().confirm || pressed().pause) game.setState('TITLE');
    },
    render(game) {
      const ctx = Render.ctx;
      Render.backdrop(game.time);
      // Placeholder "rover" circling (the AI rover arrives in milestone 6)
      const a = game.stateTime * 0.6;
      const x = W / 2 + Math.cos(a) * 520, y = H / 2 + 60 + Math.sin(a) * 240;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI);
      ctx.fillStyle = C.orange;
      ctx.fillRect(-40, -26, 80, 52);
      ctx.restore();

      Render.drawLogo(W / 2, 200, 900, 220);
      Render.text(t('gameTitle'), W / 2, 380, { size: 64, weight: '800' });
      if (blink(game.stateTime)) {
        Render.text(t('pressXToPlay'), W / 2, 900, { size: 56, color: C.orange, weight: '800' });
      }
      placeholderNote(1000);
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
      if (p.confirm) {
        const item = MENU[menuIndex];
        if (item === 'start') { game.setState('HOW_TO'); return; }
        if (item === 'mode') { Settings.expert = !Settings.expert; Settings.save(); }
        if (item === 'lang') toggleLanguage();
      }
    },
    render(game) {
      Render.backdrop(game.time);
      Render.drawLogo(W / 2, 190, 900, 220);
      Render.text(t('gameTitle'), W / 2, 370, { size: 72, weight: '800' });

      const rows = [
        t('menuStart'),
        `${t('menuMode')}:  ${Settings.expert ? t('modeExpert') : t('modeSimple')}`,
        `${t('menuLanguage')}:  ◀ ${t('langName')} ▶`,
      ];
      rows.forEach((label, i) => {
        const y = 520 + i * 105;
        const sel = i === menuIndex;
        Render.panel(W / 2 - 380, y - 40, 760, 80, {
          fill: sel ? C.orange : C.panel, border: sel ? C.orange : C.panelBorder,
        });
        Render.text(label, W / 2, y, { size: 40, weight: '700', color: sel ? '#000' : C.text });
      });

      if (blink(game.stateTime)) {
        Render.text(t('pressXToStart'), W / 2, 900, { size: 48, color: C.orange, weight: '800' });
      }
      padStatus(970);
    },
  };

  // ---------- HOW TO PLAY ----------
  const HOW_TO = {
    enter() {},
    update(game) {
      if (pressed().confirm || game.stateTime >= CONFIG.HOWTO_DURATION) game.setState('COUNTDOWN');
    },
    render(game) {
      Render.backdrop(game.time);
      Render.text(t('howToTitle'), W / 2, 140, { size: 72, weight: '800', color: C.orange });
      const rows = [
        ['R2 / L2', t('ctrlDrive')],
        ['Left stick', t('ctrlSteer')],
        ['L1 / R1', t('ctrlCrab')],
        ['Right stick', t('ctrlArm')],
        ['X', t('ctrlGrab')],
        ['□', t('ctrlLidar')],
        ['OPTIONS', t('ctrlPause')],
      ];
      rows.forEach(([btn, label], i) => {
        const y = 280 + i * 82;
        Render.text(btn, W / 2 - 40, y, { size: 40, weight: '800', align: 'right', color: C.orange });
        Render.text(label, W / 2 + 40, y, { size: 40, weight: '500', align: 'left' });
      });

      // Progress bar for the auto-advance
      const f = Math.min(1, game.stateTime / CONFIG.HOWTO_DURATION);
      Render.ctx.fillStyle = C.panelBorder;
      Render.ctx.fillRect(W / 2 - 400, 900, 800, 10);
      Render.ctx.fillStyle = C.orange;
      Render.ctx.fillRect(W / 2 - 400, 900, 800 * f, 10);
      Render.text(t('pressXToSkip'), W / 2, 960, { size: 32, color: C.textDim });
    },
  };

  // ---------- COUNTDOWN ----------
  // The new world is generated here and shown behind the numbers.
  const COUNTDOWN = {
    enter() {
      try { Play.prepare(); } catch (e) { console.error('prepare', e); }
    },
    update(game) {
      if (game.stateTime >= CONFIG.COUNTDOWN_SECONDS) game.setState('PLAYING');
    },
    render(game) {
      Play.renderScene(game);
      Render.ctx.fillStyle = 'rgba(0,0,0,0.45)';
      Render.ctx.fillRect(0, 0, W, H);
      const n = Math.max(1, CONFIG.COUNTDOWN_SECONDS - Math.floor(game.stateTime));
      const f = game.stateTime % 1;          // 0..1 within the current second
      const size = 360 * (1.25 - 0.35 * f);
      Render.text(n, W / 2, H / 2, { size, weight: '900', color: C.orange, alpha: 1 - f * 0.6, mono: true });
    },
  };

  // ---------- RESULTS ----------
  const RESULTS = {
    enter() {},
    update(game) {
      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && pressed().confirm) game.setState('NAME_ENTRY');
    },
    render(game) {
      Render.backdrop(game.time);
      const run = game.lastRun || { completed: [], points: 0, expert: false, multiplier: 1, total: 0 };
      Render.text(t('results'), W / 2, 110, { size: 88, weight: '800', color: C.orange });

      // Breakdown panel
      const px = W / 2 - 520, pw = 1040;
      const rows = run.completed.slice(0, 6);
      const ph = 92 + Math.max(1, rows.length) * 58 + (run.expert ? 58 : 0);
      Render.panel(px, 190, pw, ph);
      let y = 240;
      Render.text(`${t('missionsDone')}: ${run.completed.length}`, px + 40, y, { size: 32, weight: '700', align: 'left', color: C.textDim });
      y += 64;
      if (rows.length === 0) {
        Render.text(t('noMissions'), W / 2, y, { size: 36, weight: '500' });
        y += 58;
      }
      rows.forEach((m, i) => {
        Render.text(`${i + 1}. ${t(m.titleKey)}`, px + 40, y, { size: 36, weight: '600', align: 'left' });
        const detail = m.bonus > 0 ? `${m.points} + ${m.bonus}` : `${m.points}`;
        Render.text(detail, px + pw - 40, y, { size: 36, mono: true, weight: '700', align: 'right' });
        y += 58;
      });
      if (run.completed.length > rows.length) {
        Render.text(`+${run.completed.length - rows.length}`, px + 40, y - 20, { size: 24, align: 'left', color: C.textDim });
      }
      if (run.expert) {
        Render.text(t('expertBonus'), px + 40, y, { size: 36, weight: '600', align: 'left', color: C.orange });
        Render.text(`×${CONFIG.EXPERT_MULTIPLIER}`, px + pw - 40, y, { size: 36, mono: true, weight: '700', align: 'right', color: C.orange });
        y += 58;
      }

      // Total
      const ty = 190 + ph + 90;
      Render.text(t('total'), W / 2, ty, { size: 40, weight: '700', color: C.textDim });
      Render.text(run.total, W / 2, ty + 90, { size: 130, weight: '900', mono: true, color: C.orange });

      // Best mission
      if (run.completed.length > 0) {
        const best = run.completed.reduce((a, b) => (b.points + b.bonus > a.points + a.bonus ? b : a));
        Render.text(`${t('bestMission')}: ${t(best.titleKey)} (${best.points + best.bonus})`, W / 2, ty + 190, { size: 32, weight: '500' });
      }

      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && blink(game.stateTime)) {
        Render.text(t('pressXToContinue'), W / 2, 1020, { size: 40, color: C.orange, weight: '700' });
      }
    },
  };

  // ---------- NAME ENTRY ----------
  const NAME_ENTRY = {
    enter() {},
    update(game) {
      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && pressed().confirm) game.setState('LEADERBOARD');
    },
    render(game) {
      Render.backdrop(game.time);
      Render.text(t('newHighScore'), W / 2, 220, { size: 88, weight: '800', color: C.orange });
      Render.text(t('enterName'), W / 2, 380, { size: 48, weight: '600' });
      Render.text('_ _ _ _ _ _ _ _', W / 2, 520, { size: 72, mono: true, weight: '700' });
      placeholderNote(640);
      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && blink(game.stateTime)) {
        Render.text(t('pressXToContinue'), W / 2, 900, { size: 44, color: C.orange, weight: '700' });
      }
    },
  };

  // ---------- LEADERBOARD ----------
  const LEADERBOARD = {
    enter() {},
    update(game) {
      const done = game.stateTime >= CONFIG.LEADERBOARD_DURATION;
      if (done || (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && pressed().confirm)) game.setState('ATTRACT');
    },
    render(game) {
      Render.backdrop(game.time);
      Render.text(t('leaderboard'), W / 2, 160, { size: 96, weight: '800', color: C.orange });
      Render.text(t('noScores'), W / 2, 480, { size: 44, weight: '500', color: C.textDim });
      placeholderNote(560);
      if (game.stateTime > CONFIG.SCREEN_INPUT_LOCK && blink(game.stateTime)) {
        Render.text(t('pressXToContinue'), W / 2, 900, { size: 44, color: C.orange, weight: '700' });
      }
    },
  };

  return { ATTRACT, TITLE, HOW_TO, COUNTDOWN, RESULTS, NAME_ENTRY, LEADERBOARD };
})();
