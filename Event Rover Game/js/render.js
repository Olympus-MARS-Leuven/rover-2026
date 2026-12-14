// Canvas setup, letterboxed scaling to the 1920x1080 design resolution, drawing helpers, logo.
const Render = (() => {
  const W = CONFIG.DESIGN_W;
  const H = CONFIG.DESIGN_H;
  let canvas = null;
  let ctx = null;
  let scale = 1, offX = 0, offY = 0;

  const logo = new Image();
  let logoOk = false;

  function init() {
    canvas = document.getElementById('game');
    ctx = canvas.getContext('2d');
    window.addEventListener('resize', resize);
    document.addEventListener('fullscreenchange', resize);
    resize();

    logo.onload = () => { logoOk = logo.naturalWidth > 0; };
    logo.onerror = () => { logoOk = false; };
    try { logo.src = 'assets/logo.png'; } catch (e) { logoOk = false; }
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, Math.floor(window.innerWidth * dpr));
    const ch = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    scale = Math.min(cw / W, ch / H);
    offX = (cw - W * scale) / 2;
    offY = (ch - H * scale) / 2;
  }

  // Clear to black (letterbox bars) and set up design coordinates, clipped.
  function begin() {
    // Catch size changes that did not fire a resize event (e.g. moving to another monitor)
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(window.innerWidth * dpr) ||
        canvas.height !== Math.floor(window.innerHeight * dpr)) resize();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offX, offY);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
  }

  function end() { ctx.restore(); }

  function font(size, opts = {}) {
    return `${opts.weight || '600'} ${size}px ${opts.mono ? CONFIG.FONT_MONO : CONFIG.FONT_UI}`;
  }

  function text(str, x, y, opts = {}) {
    let size = opts.size || 32;
    ctx.font = font(size, opts);
    // opts.maxWidth: shrink the font until the text fits (long Dutch strings)
    while (opts.maxWidth && size > 14 && ctx.measureText(String(str)).width > opts.maxWidth) {
      size -= 2;
      ctx.font = font(size, opts);
    }
    ctx.fillStyle = opts.color || CONFIG.COLORS.text;
    ctx.textAlign = opts.align || 'center';
    ctx.textBaseline = opts.baseline || 'middle';
    const prevAlpha = ctx.globalAlpha;
    if (opts.alpha != null) ctx.globalAlpha = prevAlpha * opts.alpha;
    ctx.fillText(String(str), x, y);
    ctx.globalAlpha = prevAlpha;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  function panel(x, y, w, h, opts = {}) {
    roundRect(x, y, w, h, opts.radius == null ? 12 : opts.radius);
    ctx.fillStyle = opts.fill || CONFIG.COLORS.panel;
    ctx.fill();
    if (opts.border !== false) {
      ctx.lineWidth = opts.lineWidth || 2;
      ctx.strokeStyle = opts.border || CONFIG.COLORS.panelBorder;
      ctx.stroke();
    }
  }

  // Draw the Olympus MARS logo centred at (cx, cy) inside maxW x maxH, or text if missing.
  function drawLogo(cx, cy, maxW, maxH) {
    if (logoOk) {
      const r = logo.naturalWidth / logo.naturalHeight;
      let h = maxH, w = h * r;
      if (w > maxW) { w = maxW; h = w / r; }
      try {
        ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h);
        return;
      } catch (e) { logoOk = false; }
    }
    text('OLYMPUS MARS', cx, cy, { size: Math.min(maxH * 0.5, maxW / 7), color: CONFIG.COLORS.orange, weight: '800' });
  }

  // Simple dark Mars-ish backdrop used by menu screens.
  function backdrop(time) {
    const g = ctx.createRadialGradient(W / 2, H * 1.1, 100, W / 2, H * 0.6, H * 1.1);
    g.addColorStop(0, CONFIG.COLORS.marsMid);
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Slowly drifting dust specks
    ctx.fillStyle = 'rgba(232, 105, 44, 0.25)';
    for (let i = 0; i < 60; i++) {
      const x = ((i * 337 + time * (10 + (i % 7) * 4)) % (W + 40)) - 20;
      const y = (i * 911) % H;
      ctx.fillRect(x, y, 3, 3);
    }
  }

  // Split text into lines no wider than maxW at the given font options
  function wrap(str, maxW, opts = {}) {
    ctx.font = font(opts.size || 32, opts);
    const lines = [];
    let line = '';
    for (const word of String(str).split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = word; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  return {
    init, resize, begin, end, text, wrap, font, panel, roundRect, drawLogo, backdrop, W, H,
    get ctx() { return ctx; },
    get canvas() { return canvas; },
    get scale() { return scale; },
    get logoLoaded() { return logoOk; },
  };
})();
