// F3 debug overlay: fps, game state, gamepad id, raw axes/buttons, mapped controls.
const Debug = (() => {
  let visible = false;
  let fps = 0;
  let frames = 0;
  let fpsTimer = 0;

  function toggle() { visible = !visible; }

  function frame(dt) {
    frames++;
    fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      fps = Math.round(frames / fpsTimer);
      frames = 0;
      fpsTimer = 0;
    }
  }

  function fmt(v) { return (v >= 0 ? '+' : '') + v.toFixed(2); }

  function bar(ctx, x, y, w, h, value, min) {
    // value in [min..1], min = -1 for sticks, 0 for triggers
    ctx.fillStyle = '#222';
    ctx.fillRect(x, y, w, h);
    const zero = min < 0 ? x + w / 2 : x;
    const end = min < 0 ? x + w / 2 + value * w / 2 : x + value * w;
    ctx.fillStyle = CONFIG.COLORS.orange;
    ctx.fillRect(Math.min(zero, end), y, Math.abs(end - zero), h);
  }

  function render(game) {
    if (!visible) return;
    const ctx = Render.ctx;
    const c = Input.controls;
    const C = CONFIG.COLORS;
    const x0 = 20, y0 = 20, w = 760;
    const line = 26;
    let y = y0 + 22;

    const axisRows = Math.ceil(Math.max(4, c.rawAxes.length) / 2);
    const buttonRows = Math.ceil(Math.max(18, c.rawButtons.length) / 9);
    const h = 386 + axisRows * line + buttonRows * 48;
    Render.panel(x0, y0, w, h, { fill: 'rgba(0,0,0,0.82)', border: C.orange, radius: 8 });
    const txt = (s, x, yy, color) => Render.text(s, x, yy,
      { size: 20, mono: true, align: 'left', weight: '400', color: color || C.text });

    txt(`FPS ${fps}   STATE ${game.state} (${game.stateTime.toFixed(1)} s)   IDLE ${Input.idleSeconds().toFixed(1)} s`, x0 + 16, y, C.orange);
    y += line;
    txt(`Canvas ${Render.canvas.width}x${Render.canvas.height}  scale ${Render.scale.toFixed(3)}  logo ${Render.logoLoaded ? 'ok' : 'missing'}`, x0 + 16, y);
    y += line;
    txt(`Lang ${Settings.lang}  Expert ${Settings.expert}  Muted ${Settings.muted}`, x0 + 16, y);
    y += line + 6;

    // Gamepad identity
    if (c.gamepadConnected) {
      const id = c.gamepadId.length > 62 ? c.gamepadId.slice(0, 62) + '…' : c.gamepadId;
      txt(`PAD ${id}`, x0 + 16, y, C.good);
      y += line;
      txt(`mapping: ${c.gamepadMapping}${c.gamepadMapping !== 'standard' ? '  <-- NOT STANDARD' : ''}`,
        x0 + 16, y, c.gamepadMapping === 'standard' ? C.textDim : C.bad);
    } else {
      txt('PAD none (press a button on the controller)', x0 + 16, y, C.bad);
      y += line;
      txt('', x0 + 16, y);
    }
    y += line + 6;

    // Raw axes
    const axes = c.rawAxes;
    for (let i = 0; i < Math.max(4, axes.length); i++) {
      const v = axes[i] || 0;
      const col = i % 2, row = Math.floor(i / 2);
      const ax = x0 + 16 + col * 370, ay = y + row * line;
      txt(`axis${i} ${fmt(v)}`, ax, ay);
      bar(ctx, ax + 150, ay - 7, 190, 14, Math.max(-1, Math.min(1, v)), -1);
    }
    y += Math.ceil(Math.max(4, axes.length) / 2) * line + 8;

    // Raw buttons as a grid of boxes
    const btns = c.rawButtons;
    const n = Math.max(18, btns.length);
    const bw = 78, bh = 44;
    for (let i = 0; i < n; i++) {
      const v = btns[i] || 0;
      const bx = x0 + 16 + (i % 9) * (bw + 4);
      const by = y + Math.floor(i / 9) * (bh + 4);
      ctx.fillStyle = v > 0.5 ? C.orange : (v > 0 ? C.orangeDark : '#1c1c1c');
      ctx.fillRect(bx, by, bw, bh);
      const name = CONFIG.PAD_BUTTON_NAMES[i] || '';
      Render.text(`${i} ${name}`, bx + bw / 2, by + 14, { size: 15, mono: true, weight: '400' });
      Render.text(v.toFixed(2), bx + bw / 2, by + 32, { size: 15, mono: true, weight: '400' });
    }
    y += Math.ceil(n / 9) * (bh + 4) + 18;

    // Mapped controls
    const mapped = [
      ['throttle', c.throttle, -1], ['steer', c.steer, -1], ['crab', c.crab, -1],
      ['armX', c.armX, -1], ['armY', c.armY, -1], ['R2', c.r2, 0], ['L2', c.l2, 0],
    ];
    mapped.forEach(([name, v, min], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const ax = x0 + 16 + col * 370, ay = y + row * line;
      txt(`${name.padEnd(8)} ${fmt(v)}`, ax, ay, C.textDim);
      bar(ctx, ax + 190, ay - 7, 150, 14, v, min);
    });
    y += Math.ceil(mapped.length / 2) * line + 6;

    const held = Object.keys(c.held).filter((k) => c.held[k]).join(' ');
    txt(`held: ${held || '-'}`, x0 + 16, y, C.textDim);
    y += line;
    const log = Input.actionLog.slice(0, 6).map((a) => a.name).join(' < ');
    txt(`last: ${log || '-'}`, x0 + 16, y, C.textDim);
    y += line;
    txt(game.debugInfo || '', x0 + 16, y, C.orange);
  }

  return { toggle, frame, render, get visible() { return visible; } };
})();
