// HUD: timer, score, objective, minimap, control hints, banners, floating points.
const Hud = (() => {
  const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
  const C = CONFIG.COLORS;

  let popups = [];   // world-space floating text { text, x, y, time, color }
  const bannerState = { text: '', sub: '', time: 0, dur: 1 };

  function reset() {
    popups = [];
    bannerState.time = 0;
  }

  function popup(text, x, y, color) {
    popups.push({ text, x, y, time: 0, color: color || C.orange });
  }

  function banner(text, sub, dur) {
    bannerState.text = text;
    bannerState.sub = sub || '';
    bannerState.dur = dur || 2;
    bannerState.time = bannerState.dur;
  }

  function update(dt) {
    for (const p of popups) p.time += dt;
    popups = popups.filter((p) => p.time < CONFIG.HUD.POPUP_DURATION);
    if (bannerState.time > 0) bannerState.time -= dt;
  }

  // Inside the camera transform
  function renderWorld() {
    for (const p of popups) {
      const f = p.time / CONFIG.HUD.POPUP_DURATION;
      Render.text(p.text, p.x, p.y - f * 90, {
        size: 54 + (1 - f) * 10, weight: '900', color: p.color, alpha: 1 - f * f,
      });
    }
  }

  // ---------- screen-space pieces ----------
  function timer(timeLeft) {
    const s = Math.max(0, Math.ceil(timeLeft));
    const mmss = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const warn = s <= 10;
    Render.panel(W / 2 - 130, 18, 260, 92, { border: warn ? C.bad : C.panelBorder });
    Render.text(mmss, W / 2, 65, {
      size: 66, mono: true, weight: '700', color: warn ? C.bad : C.text,
      alpha: warn && Math.sin(timeLeft * 10) > 0.6 ? 0.6 : 1,
    });
  }

  function score(points) {
    Render.panel(W - 360, 18, 340, 92);
    Render.text(t('score'), W - 340, 64, { size: 26, weight: '700', color: C.textDim, align: 'left' });
    Render.text(points, W - 42, 65, { size: 56, weight: '700', mono: true, align: 'right' });
    if (Settings.muted) Render.text(t('muted'), W - 190, 135, { size: 24, color: C.bad, weight: '700' });
  }

  function objective(mission, holding) {
    if (!mission) return;
    const ctx = Render.ctx;
    const title = `${t(mission.titleKey)}  ${mission.progress()}`;
    const hint = mission.hint(holding);
    ctx.font = Render.font(30, { weight: '500' });
    const wHint = ctx.measureText(hint).width;
    ctx.font = Render.font(36, { weight: '800' });
    const wTitle = ctx.measureText(title).width;
    const pw = Math.max(wHint, wTitle) + 80;
    Render.panel(W / 2 - pw / 2, 122, pw, 104, { border: C.orange });
    Render.text(title, W / 2, 152, { size: 36, weight: '800', color: C.orange });
    Render.text(hint, W / 2, 196, { size: 30, weight: '500' });
  }

  function minimap(rover, view, markers, time) {
    const img = World.minimap;
    if (!img) return;
    const ctx = Render.ctx;
    const mw = img.width, mh = img.height;
    const x0 = W - mw - 24, y0 = H - mh - 24;
    const s = mw / World.W;

    Render.panel(x0 - 8, y0 - 8, mw + 16, mh + 16, { radius: 8 });
    ctx.drawImage(img, x0, y0);

    const D = World.data;
    // Solar pads
    ctx.fillStyle = '#4C86E0';
    for (const p of D.pads) ctx.fillRect(x0 + (p.x - p.w / 2) * s, y0 + (p.y - p.h / 2) * s, p.w * s, p.h * s);
    // Drop zone + lander
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x0 + D.zone.x * s, y0 + D.zone.y * s, Math.max(4, D.zone.r * s), 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#F2D27A';
    ctx.beginPath(); ctx.arc(x0 + D.lander.x * s, y0 + D.lander.y * s, 6, 0, Math.PI * 2); ctx.fill();

    // Mission markers (blinking)
    const big = Math.sin(time * 6) > 0;
    for (const m of markers) {
      ctx.fillStyle = m.color;
      ctx.beginPath(); ctx.arc(x0 + m.x * s, y0 + m.y * s, big ? 7 : 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Camera view rectangle
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0 + view.x * s, y0 + view.y * s, view.w * s, view.h * s);

    // Rover arrow
    ctx.save();
    ctx.translate(x0 + rover.x * s, y0 + rover.y * s);
    ctx.rotate(rover.heading);
    ctx.fillStyle = C.orange;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(10, 0); ctx.lineTo(-7, -7); ctx.lineTo(-3, 0); ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function hints() {
    const items = [
      ['R2 / L2', t('ctrlDrive')],
      ['L-STICK', t('ctrlSteer')],
      ['L1 / R1', t('ctrlCrab')],
      ['R-STICK', t('ctrlArm')],
      ['X', t('ctrlGrab')],
    ];
    const ctx = Render.ctx;
    let x = 24;
    const y = H - 46;
    for (const [key, label] of items) {
      ctx.font = Render.font(22, { weight: '800' });
      const kw = ctx.measureText(key).width + 20;
      ctx.font = Render.font(22, { weight: '500' });
      const lw = ctx.measureText(label).width;
      Render.panel(x, y - 20, kw + lw + 22, 40, { radius: 8 });
      Render.panel(x + 4, y - 16, kw, 32, { radius: 6, fill: C.orange, border: false });
      Render.text(key, x + 4 + kw / 2, y + 1, { size: 22, weight: '800', color: '#000' });
      Render.text(label, x + kw + 12, y + 1, { size: 22, weight: '500', align: 'left' });
      x += kw + lw + 34;
    }
  }

  function bannerRender() {
    if (bannerState.time <= 0) return;
    const ctx = Render.ctx;
    const age = bannerState.dur - bannerState.time;
    const inF = Math.min(1, age / 0.2);
    const outF = Math.min(1, bannerState.time / 0.35);
    const a = Math.min(inF, outF);
    const scale = 0.8 + 0.2 * inF;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(W / 2, H / 2 - 60);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(-W / 2, -95, W, bannerState.sub ? 190 : 150);
    Render.text(bannerState.text, 0, -20, { size: 100, weight: '900', color: C.orange });
    if (bannerState.sub) Render.text(bannerState.sub, 0, 58, { size: 48, weight: '700' });
    ctx.restore();
  }

  // Everything on top of the world while playing
  function render(info) {
    timer(info.timeLeft);
    score(info.score);
    objective(info.mission, info.holding);
    minimap(info.rover, info.view, info.markers, info.time);
    hints();
    bannerRender();
  }

  return { reset, popup, banner, update, renderWorld, render, get bannerActive() { return bannerState.time > 0; } };
})();
