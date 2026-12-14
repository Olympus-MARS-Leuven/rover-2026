// HUD: timer, score, objective, minimap, control hints, banners, floating points.
const Hud = (() => {
  const W = CONFIG.DESIGN_W, H = CONFIG.DESIGN_H;
  const C = CONFIG.COLORS;

  let popups = [];   // world-space floating text { text, x, y, time, color }
  const bannerState = { text: '', sub: '', time: 0, dur: 1 };
  let lastMission = null;
  let missionFlash = 0;  // objective panel pulses when a new mission starts

  function reset() {
    popups = [];
    bannerState.time = 0;
    lastMission = null;
    missionFlash = 0;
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
    if (missionFlash > 0) missionFlash -= dt;
  }

  // Bouncing chevron above an on-screen target (inside the camera transform)
  function renderTargetMarker(target, time) {
    if (!target) return;
    const sp = Camera.worldToScreen(target.x, target.y);
    if (!onScreen(sp)) return;
    const ctx = Render.ctx;
    const y = target.y - (target.r || 30) - 46 - Math.abs(Math.sin(time * 4)) * 14;
    ctx.fillStyle = C.orange;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(target.x - 18, y - 16); ctx.lineTo(target.x + 18, y - 16); ctx.lineTo(target.x, y + 6);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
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
    speaker(W - 52, 140, Settings.muted);
    if (Settings.muted) Render.text(t('muted'), W - 84, 141, { size: 24, color: C.bad, weight: '700', align: 'right' });
  }

  // Small speaker icon (Share = mute)
  function speaker(x, y, muted) {
    const ctx = Render.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = muted ? C.bad : C.text;
    ctx.beginPath();
    ctx.moveTo(-13, -5); ctx.lineTo(-6, -5); ctx.lineTo(2, -12); ctx.lineTo(2, 12); ctx.lineTo(-6, 5); ctx.lineTo(-13, 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = muted ? C.bad : C.text;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (muted) {
      ctx.moveTo(7, -6); ctx.lineTo(17, 6);
      ctx.moveTo(17, -6); ctx.lineTo(7, 6);
    } else {
      ctx.arc(3, 0, 8, -0.8, 0.8);
      ctx.moveTo(3 + 14 * Math.cos(-0.8), 14 * Math.sin(-0.8));
      ctx.arc(3, 0, 14, -0.8, 0.8);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Rover integrity (damage from rocks and craters)
  function integrity(rover, y, time) {
    const R = CONFIG.ROVER;
    const pct = rover.integrity;
    const ctx = Render.ctx;
    const col = pct > 60 ? C.good : (pct >= R.DAMAGED_BELOW ? C.orange : C.bad);
    const top = y - 22;
    Render.panel(20, top, 380, 56, { border: rover.damaged ? C.bad : C.panelBorder });
    Render.text(rover.damaged ? t('damaged') : t('integrity'), 40, top + 28, {
      size: 20, weight: '800', color: rover.damaged ? C.bad : C.textDim, align: 'left',
      alpha: rover.damaged && Math.sin(time * 6) < -0.3 ? 0.4 : 1,
    });
    if (!rover.damaged) {   // the "DAMAGED – SLOW" label needs the space
      const bx = 196, bw = 120;
      ctx.fillStyle = '#222';
      ctx.fillRect(bx, top + 18, bw, 20);
      ctx.fillStyle = col;
      ctx.fillRect(bx + 2, top + 20, (bw - 4) * pct / 100, 16);
    }
    Render.text(`${Math.round(pct)}%`, 380, top + 29, { size: 26, mono: true, weight: '800', align: 'right' });
    return y + 66;
  }

  // Signal meter under the objective (probe search)
  function meterRender(m, time) {
    if (!m) return;
    const ctx = Render.ctx;
    const pw = 560, x0 = W / 2 - pw / 2, y0 = 238;
    Render.panel(x0, y0, pw, 58, { border: C.good });
    Render.text(m.label, x0 + 22, y0 + 30, { size: 24, weight: '800', color: C.good, align: 'left' });
    const n = m.steps, lit = Math.round(m.value * n);
    const bx = x0 + 150, bw = pw - 172, gap = 4, cw = (bw - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const on = i < lit;
      const k = i / (n - 1);
      ctx.fillStyle = on ? `hsl(${120 - 120 * (1 - k)}, 80%, ${50 + 10 * Math.sin(time * 10 * m.value)}%)` : '#2A2A2E';
      const h = 14 + 20 * k;
      ctx.fillRect(bx + i * (cw + gap), y0 + 46 - h, cw, h);
    }
  }

  function objective(mission, holding) {
    if (!mission) return;
    if (mission !== lastMission) { lastMission = mission; missionFlash = 2.5; }
    const ctx = Render.ctx;
    const title = `${t(mission.titleKey)}  ${mission.progress()}`;
    const hint = mission.hint(holding);
    const dots = mission.hudDots || [];
    ctx.font = Render.font(30, { weight: '500' });
    const wHint = ctx.measureText(hint).width;
    ctx.font = Render.font(36, { weight: '800' });
    const extra = dots.length ? dots.length * 44 + 20 : 0;
    const wTitle = ctx.measureText(title).width + extra;
    const pw = Math.max(wHint, wTitle) + 80;

    ctx.save();
    if (missionFlash > 0) {
      const k = 1 + 0.06 * Math.max(0, Math.sin(missionFlash * 8)) * (missionFlash / 2.5);
      ctx.translate(W / 2, 174);
      ctx.scale(k, k);
      ctx.translate(-W / 2, -174);
    }
    Render.panel(W / 2 - pw / 2, 122, pw, 104, {
      border: C.orange, lineWidth: missionFlash > 0 && Math.sin(missionFlash * 12) > 0 ? 6 : 2,
    });
    const titleX = W / 2 - extra / 2;
    Render.text(title, titleX, 152, { size: 36, weight: '800', color: C.orange });
    // Sequence dots (repair panel)
    ctx.font = Render.font(36, { weight: '800' });
    let dx = titleX + ctx.measureText(title).width / 2 + 40;
    for (const d of dots) {
      ctx.globalAlpha = d.state === 'done' ? 0.3 : 1;
      ctx.fillStyle = d.color;
      ctx.fillRect(dx - 15, 137, 30, 30);
      ctx.globalAlpha = 1;
      if (d.state === 'next') {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.strokeRect(dx - 19, 133, 38, 38);
      }
      dx += 44;
    }
    Render.text(hint, W / 2, 196, { size: 30, weight: '500' });
    ctx.restore();
  }

  // Safe area for the arrow: below the top HUD, above the hint bar
  const SAFE = { x0: 70, x1: W - 70, y0: 290, y1: H - 120 };
  function onScreen(p) { return p.x > SAFE.x0 && p.x < SAFE.x1 && p.y > SAFE.y0 && p.y < SAFE.y1; }

  // Arrow at the screen edge pointing to an off-screen target, with the distance
  function arrow(target, rover, time) {
    if (!target) return;
    const tp = Camera.worldToScreen(target.x, target.y);
    if (onScreen(tp)) return;
    const rp = Camera.worldToScreen(rover.x, rover.y);
    const ang = Math.atan2(tp.y - rp.y, tp.x - rp.x);
    // Walk from the rover towards the target until the safe-area edge
    const cx = (SAFE.x0 + SAFE.x1) / 2, cy = (SAFE.y0 + SAFE.y1) / 2;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const hw = (SAFE.x1 - SAFE.x0) / 2, hh = (SAFE.y1 - SAFE.y0) / 2;
    const k = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
    const ax = cx + dx * k * 0.98, ay = cy + dy * k * 0.98;
    const pulse = 1 + Math.sin(time * 6) * 0.08;

    const ctx = Render.ctx;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = C.orange;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(34, 0); ctx.lineTo(-22, -28); ctx.lineTo(-10, 0); ctx.lineTo(-22, 28);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();

    const meters = Math.round(Math.hypot(target.x - rover.x, target.y - rover.y) / CONFIG.PX_PER_METER);
    Render.text(`${meters} m`, ax - dx * 62, ay - dy * 52, { size: 28, weight: '800', mono: true });
  }

  function battery(rover, time) {
    const B = CONFIG.BATTERY;
    const pct = rover.battery;
    const low = pct < B.LOW;
    const ctx = Render.ctx;
    Render.panel(20, 18, 380, 92, { border: low ? C.bad : C.panelBorder });
    Render.text(t('battery'), 40, 44, { size: 22, weight: '700', color: C.textDim, align: 'left' });
    Render.text(`${Rover.voltage().toFixed(1)} V`, 380, 44, { size: 24, mono: true, weight: '700', align: 'right', color: C.textDim });
    // Bar
    const bx = 40, by = 64, bw = 250, bh = 28;
    ctx.fillStyle = '#222';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#555';
    ctx.fillRect(bx + bw, by + 8, 6, bh - 16);   // terminal nub
    const blink = low && !rover.charging && Math.sin(time * 8) > 0;
    ctx.fillStyle = rover.charging ? C.good : (low ? (blink ? '#7A1E14' : C.bad) : C.orange);
    ctx.fillRect(bx + 2, by + 2, (bw - 4) * pct / 100, bh - 4);
    Render.text(`${Math.round(pct)}%`, 380, 79, { size: 30, mono: true, weight: '800', align: 'right' });

    // Status line(s) in their own panel so they read well on any ground
    let lines = [];
    if (rover.charging) {
      lines = [[`⚡ ${t('charging')}`, 28, C.good, 1]];
    } else if (rover.lowPower) {
      lines = [[t('lowPower'), 28, C.bad, Math.sin(time * 6) > -0.3 ? 1 : 0.4], [t('findSolarPad'), 22, C.text, 1]];
    } else if (low) {
      lines = [[t('lowBattery'), 22, C.bad, blink ? 0.6 : 1]];
    }
    let y = 136;
    if (lines.length) {
      const h = lines.length * 36 + 12;
      Render.panel(20, 116, 380, h, { border: lines[0][2] });
      y = 116 + 6 + 18;
      for (const [text, size, color, alpha] of lines) {
        Render.text(text, 36, y, { size, weight: '800', color, align: 'left', alpha });
        y += 36;
      }
      y += 26;
    }
    return y;
  }

  function lidarLabel(y, hard, dust, time) {
    if (!hard) return;
    if (dust > 0.05) {
      const blink = Math.floor(time * 3) % 2 === 0;
      Render.panel(20, y - 22, 380, 44, { border: blink ? C.orange : C.panelBorder });
      Render.text(t('dustLabel'), 36, y, { size: 19, weight: '800', color: blink ? C.orange : C.text, align: 'left' });
      return;
    }
    Render.panel(20, y - 22, 380, 44, { border: C.good });
    Render.text(t('hardLabel'), 40, y, { size: 22, weight: '800', color: C.good, align: 'left' });
  }

  function minimap(rover, view, markers, time, hard) {
    const img = World.minimap;
    if (!img) return;
    const ctx = Render.ctx;
    const mw = img.width, mh = img.height;
    const x0 = W - mw - 24, y0 = H - mh - 24;
    const s = mw / World.W;

    Render.panel(x0 - 8, y0 - 8, mw + 16, mh + 16, { radius: 8 });
    if (hard) {
      // Hard mode: no terrain on the map, only what the lidar would know
      ctx.fillStyle = '#0A0A0C';
      ctx.fillRect(x0, y0, mw, mh);
    } else {
      ctx.drawImage(img, x0, y0);
    }

    const D = World.data;
    // Solar pads
    ctx.fillStyle = '#4C86E0';
    for (const p of D.pads) {
      ctx.fillRect(x0 + (p.x - p.w / 2) * s, y0 + (p.y - p.h / 2) * s, p.w * s, p.h * s);
      World.drawBolt(ctx, x0 + p.x * s, y0 + p.y * s, 14);
      ctx.fillStyle = '#4C86E0';
    }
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

  function hintItems() {
    return [
      ['R2 / L2', t('ctrlDrive')],
      ['L-STICK', t('ctrlSteer')],
      ['L1 / R1', t('ctrlCrab')],
      ['R-STICK', t('ctrlArm')],
      ['X', t('ctrlGrabPress')],
    ];
  }

  function hints(info) {
    const items = hintItems();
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
      const glyph = key.length === 1 && key.charCodeAt(0) > 127;   // □ renders small: draw it bigger
      Render.text(key, x + 4 + kw / 2, y + (glyph ? 0 : 1), { size: glyph ? 34 : 22, weight: '800', color: '#000' });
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
    let y = battery(info.rover, info.time);
    y = integrity(info.rover, y, info.time);
    lidarLabel(y, info.hard, info.dust || 0, info.time);
    objective(info.mission, info.holding);
    meterRender(info.meter, info.time);
    arrow(info.target, info.rover, info.time);
    minimap(info.rover, info.view, info.markers, info.time, info.hard);
    hints(info);
    bannerRender();
  }

  return {
    reset, popup, banner, update, renderWorld, renderTargetMarker, render,
    get bannerActive() { return bannerState.time > 0; },
  };
})();
