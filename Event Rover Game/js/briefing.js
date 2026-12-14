// Mission briefing card: shown big in the middle of the screen before each mission, while the turn
// timer is stopped, so first-time players know exactly what to do. Closes by itself or with X.
// Used by the countdown (first mission) and by Play (every next mission).
const Briefing = (() => {
  const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
  const C = CONFIG.COLORS;
  const B = CONFIG.BRIEFING;
  const LINES = 3;
  const s = { mission: null, number: 1, total: 4, delay: 0, t: 0, active: false };

  // delay: seconds to wait first (the "MISSION COMPLETE" banner shows alone meanwhile)
  function start(mission, number, total, delay = 0) {
    s.mission = mission;
    s.number = number;
    s.total = total;
    s.delay = delay;
    s.t = 0;
    s.active = !!mission;
  }

  function stop() { s.active = false; }

  // Returns true while the briefing holds the game (timer stopped)
  function update(dt, skipPressed) {
    if (!s.active) return false;
    if (s.delay > 0) { s.delay -= dt; return true; }
    s.t += dt;
    if ((skipPressed && s.t > B.SKIP_AFTER) || s.t >= B.DURATION) {
      s.active = false;
      Sound.play('select');
    }
    return true;
  }

  function key(suffix) {
    const k = s.mission.key;
    return `brief${k[0].toUpperCase()}${k.slice(1)}${suffix}`;
  }

  // Caption with control icons: "[X]" = X button, "[R2]" / "[RS]" = small key chips
  const CHIPS = { R2: 'R2', RS: 'R-STICK' };
  function richText(str, x, y, size, maxW, color) {
    const ctx = Render.ctx;
    const parts = str.split(/(\[[A-Z0-9]+\])/).filter(Boolean);
    let fs = size, width = 0;
    const measure = () => {
      ctx.font = Render.font(fs, { weight: '800' });
      return parts.reduce((w, part) => {
        const tok = part.match(/^\[([A-Z0-9]+)\]$/);
        if (!tok) return w + ctx.measureText(part).width;
        if (tok[1] === 'X') return w + fs * 1.3;
        ctx.font = Render.font(fs * 0.62, { weight: '900' });
        const cw = ctx.measureText(CHIPS[tok[1]] || tok[1]).width + fs * 0.6;
        ctx.font = Render.font(fs, { weight: '800' });
        return w + cw;
      }, 0);
    };
    width = measure();
    while (width > maxW && fs > 18) { fs -= 2; width = measure(); }
    let cx = x - width / 2;
    for (const part of parts) {
      const tok = part.match(/^\[([A-Z0-9]+)\]$/);
      if (!tok) {
        Render.text(part, cx, y, { size: fs, weight: '800', color, align: 'left' });
        ctx.font = Render.font(fs, { weight: '800' });
        cx += ctx.measureText(part).width;
      } else if (tok[1] === 'X') {
        BriefAnim.xButton(ctx, cx + fs * 0.65, y, fs * 0.55);
        cx += fs * 1.3;
      } else {
        const label = CHIPS[tok[1]] || tok[1];
        ctx.font = Render.font(fs * 0.62, { weight: '900' });
        const cw = ctx.measureText(label).width + fs * 0.4;
        Render.panel(cx + fs * 0.1, y - fs * 0.48, cw, fs * 0.96, { fill: '#3A3A40', border: '#5A5A60', radius: 6 });
        Render.text(label, cx + fs * 0.1 + cw / 2, y + 1, { size: fs * 0.62, weight: '900', color: '#fff' });
        cx += cw + fs * 0.2;
      }
    }
  }

  function render(time) {
    if (!s.active || s.delay > 0 || !s.mission) return;
    const ctx = Render.ctx;
    const a = Math.min(1, s.t / 0.25);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);

    const pw = 1340, ph = 760, x0 = W / 2 - pw / 2, y0 = (H - ph) / 2;
    Render.panel(x0, y0, pw, ph, { border: C.orange, lineWidth: 4 });
    Render.text(`${t('missionWord')} ${s.number} / ${s.total}`, W / 2, y0 + 40, { size: 26, weight: '800', color: C.textDim });
    Render.text(t(s.mission.titleKey), W / 2, y0 + 92, { size: 62, weight: '900', color: C.orange });
    Render.text(t(key('Pts')), W / 2, y0 + 142, { size: 28, weight: '800', color: C.good });

    // The animation (starts with the card)
    const ax = x0 + 50, ay = y0 + 172, aw = pw - 100, ah = aw * 0.3;
    BriefAnim.draw(ctx, s.mission.key, s.t, ax, ay, aw, ah);

    // 3 steps under it; the one playing in the animation lights up
    const cur = BriefAnim.step(s.mission.key, s.t);
    const cy = ay + ah + 24, cw = (aw - 40) / 3, chH = 92;
    for (let i = 0; i < LINES; i++) {
      const cx = ax + i * (cw + 20);
      const on = i === cur;
      ctx.globalAlpha = a * (on ? 1 : 0.45);
      Render.panel(cx, cy, cw, chH, { fill: on ? '#2A1A10' : C.panel, border: on ? C.orange : C.panelBorder, lineWidth: on ? 4 : 2 });
      ctx.fillStyle = on ? C.orange : '#555';
      ctx.beginPath(); ctx.arc(cx + 34, cy + chH / 2, 20, 0, Math.PI * 2); ctx.fill();
      Render.text(i + 1, cx + 34, cy + chH / 2 + 2, { size: 24, weight: '900', color: on ? '#000' : '#ddd' });
      richText(t(key(i + 1)), cx + 34 + (cw - 34) / 2 + 6, cy + chH / 2, 30, cw - 90, on ? C.text : C.textDim);
    }
    ctx.globalAlpha = a;

    // Time left before it closes by itself + skip hint
    const f = Math.max(0, 1 - s.t / B.DURATION);
    ctx.fillStyle = C.panelBorder;
    ctx.fillRect(x0 + 50, y0 + ph - 62, pw - 100, 8);
    ctx.fillStyle = C.orange;
    ctx.fillRect(x0 + 50, y0 + ph - 62, (pw - 100) * f, 8);
    Render.text(t('briefStart'), W / 2, y0 + ph - 28, {
      size: 28, weight: '800', color: C.text, alpha: Math.sin(time * 5) > -0.3 ? 1 : 0.55,
    });
    ctx.restore();
  }

  return { start, stop, update, render, get active() { return s.active; } };
})();
