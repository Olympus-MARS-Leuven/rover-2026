// Staff tools: hidden leaderboard reset, available on every screen except while playing
// (title, attract, how-to, results, name entry, leaderboard).
// Hold Share + Options (keyboard: M + Esc) for a few seconds, then X = delete all scores, O = cancel.
const Admin = (() => {
  const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
  const C = CONFIG.COLORS;
  const LB = CONFIG.LEADERBOARD;
  const s = { hold: 0, confirm: false, confirmTime: 0 };

  // Returns true when it used the input this step (the current screen must not react).
  function update(game, dt) {
    const c = Input.controls;
    const p = c.pressed;
    if (game.state === 'PLAYING') { s.hold = 0; s.confirm = false; return false; }

    if (s.confirm) {
      s.confirmTime += dt;
      Input.resetIdle();   // don't drop into attract mode while the question is open
      if (p.confirm) {
        Leaderboard.reset();
        game.highlightRank = -1;
        s.confirm = false;
        Sound.play('error');
        game.showToast(t('resetDone'));
      } else if (p.back || s.confirmTime > 15) {
        s.confirm = false;
        Sound.play('click');
      }
      return true;
    }

    if (c.held.mute && c.held.pause) {
      if (s.hold === 0 && game.time - game.lastMuteToggle < 1.5) game.toggleMute(false);  // Share was part of the combo
      s.hold += dt;
      game.stateTime = Math.min(game.stateTime, 2);   // stay on the current screen
      if (s.hold >= LB.RESET_HOLD) {
        s.confirm = true;
        s.confirmTime = 0;
        s.hold = 0;
        Sound.play('select');
      }
      return true;
    }
    s.hold = 0;
    return false;
  }

  function render() {
    const ctx = Render.ctx;
    // Progress bar, only visible to someone who knows the combo
    if (s.hold > 0.8) {
      const f = Math.min(1, s.hold / LB.RESET_HOLD);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(W / 2 - 210, H - 30, 420, 16);
      ctx.fillStyle = C.bad;
      ctx.fillRect(W / 2 - 206, H - 26, 412 * f, 8);
    }
    if (s.confirm) {
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(0, 0, W, H);
      Render.panel(W / 2 - 560, H / 2 - 160, 1120, 320, { border: C.bad, lineWidth: 4 });
      Render.text(t('resetConfirm'), W / 2, H / 2 - 60, { size: 60, weight: '900', color: C.bad });
      Render.text(`${Leaderboard.list().length} / ${LB.SIZE}`, W / 2, H / 2 + 5, { size: 30, mono: true, color: C.textDim });
      Render.text(t('resetConfirmHelp'), W / 2, H / 2 + 70, { size: 36, weight: '600' });
    }
  }

  return { update, render };
})();
