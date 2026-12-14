// Map generation: terrain, rocks, craters, sand, solar pads, lander.
// Static things (ground, sand, craters, rocks) are baked once per game into one big canvas;
// the lander, drop zone and solar pads are drawn live each frame.
const World = (() => {
  const WC = CONFIG.WORLD;
  const COL = CONFIG.COLORS;
  const W = WC.W, H = WC.H;

  const data = {
    rocks: [],       // solid: { x, y, r (visual), cr (collision), poly, tone }
    smallRocks: [],  // decoration only
    craters: [],     // { x, y, r }
    sand: [],        // circles { x, y, r }
    pads: [],        // solar pads { x, y, w, h }
    solids: [],      // collision circles { x, y, r } (rocks + lander)
    extraSolids: [], // temporary mission obstacles (e.g. the repair panel)
    allSolids: [],   // solids + extraSolids (what the rover collides with)
    lander: null,
    zone: null,      // drop zone next to the lander
    spawn: null,     // rover start { x, y, heading }
  };

  let terrain = null;
  let minimap = null;
  let grainTile = null;
  let rand = Math.random;

  // ---------- helpers ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rr = (a, b) => a + rand() * (b - a);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, a) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }

  // ---------- placement rules ----------
  function nearBase(x, y, clear) {
    const L = data.lander, Z = data.zone, S = data.spawn;
    return dist(x, y, L.x, L.y) < 260 + clear ||
      dist(x, y, Z.x, Z.y) < Z.r + 60 + clear ||
      dist(x, y, S.x, S.y) < 120 + clear;
  }

  function nearPad(x, y, clear) {
    return data.pads.some((p) => dist(x, y, p.x, p.y) < 130 + clear);
  }

  function inBounds(x, y, margin) {
    return x > margin && y > margin && x < W - margin && y < H - margin;
  }

  // Is (x, y) a good spot for a mission object with the given clearance?
  function isFree(x, y, clear) {
    if (!inBounds(x, y, 140 + clear)) return false;
    if (nearBase(x, y, clear) || nearPad(x, y, clear)) return false;
    if (data.rocks.some((r) => dist(x, y, r.x, r.y) < r.r + clear)) return false;
    if (data.extraSolids.some((r) => dist(x, y, r.x, r.y) < r.r + clear)) return false;
    if (data.craters.some((c) => dist(x, y, c.x, c.y) < c.r + clear)) return false;
    return true;
  }

  function placeLander() {
    const x = rr(W * 0.38, W * 0.62), y = rr(H * 0.36, H * 0.55);
    data.lander = { x, y, r: WC.LANDER_RADIUS };
    data.zone = { x, y: y + 215, r: CONFIG.MISSIONS.ZONE_RADIUS };
    data.spawn = { x: x + 300, y: y + 230, heading: -Math.PI / 2 };
  }

  function placePads() {
    for (let tries = 0; tries < 400 && data.pads.length < WC.SOLAR_PADS; tries++) {
      const x = rr(250, W - 250), y = rr(220, H - 220);
      if (dist(x, y, data.lander.x, data.lander.y) < 700) continue;
      if (data.pads.some((p) => dist(x, y, p.x, p.y) < 900)) continue;
      data.pads.push({ x, y, w: 180, h: 120 });
    }
  }

  function placeCraters(count) {
    for (let tries = 0; tries < 600 && data.craters.length < count; tries++) {
      const r = rr(70, 190);
      const x = rr(r + 100, W - r - 100), y = rr(r + 100, H - r - 100);
      if (nearBase(x, y, r + 80) || nearPad(x, y, r + 40)) continue;
      if (data.craters.some((c) => dist(x, y, c.x, c.y) < c.r + r + 60)) continue;
      data.craters.push({ x, y, r });
    }
  }

  function placeSand() {
    data.sandPatches = [];
    for (let tries = 0; tries < 300 && data.sandPatches.length < WC.SAND_PATCHES; tries++) {
      const cx = rr(200, W - 200), cy = rr(200, H - 200);
      if (nearBase(cx, cy, 200)) continue;
      const patch = { x: cx, y: cy, circles: [] };
      const n = 4 + Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) {
        const c = { x: cx + rr(-170, 170), y: cy + rr(-110, 110), r: rr(90, 190) };
        patch.circles.push(c);
        data.sand.push(c);
      }
      data.sandPatches.push(patch);
    }
  }

  function makeRockShape(r) {
    const n = 9 + Math.floor(rand() * 4);
    const poly = [];
    const start = rand() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = start + (i / n) * Math.PI * 2 + rr(-0.15, 0.15);
      const d = r * rr(0.78, 1.05);
      poly.push([Math.cos(a) * d, Math.sin(a) * d]);
    }
    // Grey or brown tone
    const grey = rand() < 0.45;
    const tone = grey
      ? { light: '#AAA6A2', base: '#6E6A66', dark: '#363331' }
      : { light: '#A58F82', base: '#6F5A4F', dark: '#3A2B24' };
    return { poly, tone };
  }

  // A rock at (x, y) if it fits; gap = free space to the other rocks
  function tryRock(x, y, r, gap) {
    if (x < r + 60 || y < r + 60 || x > W - r - 60 || y > H - r - 60) return false;
    if (nearBase(x, y, r + 140) || nearPad(x, y, r + 60)) return false;
    if (data.craters.some((c) => dist(x, y, c.x, c.y) < c.r + r + 20)) return false;
    if (data.rocks.some((o) => dist(x, y, o.x, o.y) < o.r + r + gap)) return false;
    data.rocks.push(Object.assign({ x, y, r, cr: r * 0.92 }, makeRockShape(r)));
    return true;
  }

  // Hard mode: clusters of rocks with gaps just wide enough to squeeze through
  function placeBoulderFields() {
    for (let f = 0, tries = 0; f < WC.BOULDER_FIELDS && tries < 200; tries++) {
      const cx = rr(400, W - 400), cy = rr(350, H - 350);
      if (nearBase(cx, cy, WC.FIELD_SPREAD) || nearPad(cx, cy, WC.FIELD_SPREAD)) continue;
      f++;
      let placed = 0;
      for (let k = 0; k < 80 && placed < WC.FIELD_ROCKS; k++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * WC.FIELD_SPREAD;
        const r = 26 + rand() * 30;
        if (tryRock(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, WC.FIELD_GAP)) placed++;
      }
    }
  }

  function placeRocks(hard) {
    if (hard) placeBoulderFields();
    const count = data.rocks.length + (hard ? WC.ROCKS_HARD : WC.ROCKS);
    for (let tries = 0; tries < 3000 && data.rocks.length < count; tries++) {
      const r = 24 + Math.pow(rand(), 1.6) * 40;
      tryRock(rr(r + 60, W - r - 60), rr(r + 60, H - r - 60), r, hard ? 100 : 110);
    }
    for (let tries = 0; tries < 2000 && data.smallRocks.length < WC.SMALL_ROCKS; tries++) {
      const r = rr(4, 13);
      const x = rr(20, W - 20), y = rr(20, H - 20);
      if (nearBase(x, y, 0) || nearPad(x, y, 10)) continue;
      data.smallRocks.push(Object.assign({ x, y, r }, makeRockShape(r)));
    }
  }

  // ---------- baking ----------
  function noiseLayer(ctx, gw, gh, colA, colB, alpha) {
    const small = makeCanvas(gw, gh);
    const sctx = small.getContext('2d');
    const img = sctx.createImageData(gw, gh);
    const a = hexToRgb(colA), b = hexToRgb(colB);
    for (let i = 0; i < gw * gh; i++) {
      const f = rand();
      img.data[i * 4] = a[0] + (b[0] - a[0]) * f;
      img.data[i * 4 + 1] = a[1] + (b[1] - a[1]) * f;
      img.data[i * 4 + 2] = a[2] + (b[2] - a[2]) * f;
      img.data[i * 4 + 3] = 255;
    }
    sctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, W, H);
    ctx.restore();
  }

  function makeGrainTile() {
    const size = 256;
    const c = makeCanvas(size, size);
    const cctx = c.getContext('2d');
    const img = cctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const dark = Math.random() < 0.5;
      img.data[i * 4] = dark ? 20 : 255;
      img.data[i * 4 + 1] = dark ? 8 : 215;
      img.data[i * 4 + 2] = dark ? 4 : 180;
      img.data[i * 4 + 3] = Math.random() * (dark ? 34 : 20);
    }
    cctx.putImageData(img, 0, 0);
    return c;
  }

  function polyPath(ctx, x, y, poly) {
    ctx.beginPath();
    ctx.moveTo(x + poly[0][0], y + poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(x + poly[i][0], y + poly[i][1]);
    ctx.closePath();
  }

  function drawRock(ctx, rock, shadowScale) {
    const { x, y, r, poly, tone } = rock;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = r * 0.5 * shadowScale;
    ctx.shadowOffsetX = r * 0.28 * shadowScale;
    ctx.shadowOffsetY = r * 0.34 * shadowScale;
    polyPath(ctx, x, y, poly);
    ctx.fillStyle = tone.base;
    ctx.fill();
    ctx.restore();

    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.15);
    g.addColorStop(0, tone.light);
    g.addColorStop(0.55, tone.base);
    g.addColorStop(1, tone.dark);
    polyPath(ctx, x, y, poly);
    ctx.fillStyle = g;
    ctx.fill();

    if (r > 15) {
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const cx = x + r * 0.1, cy = y + r * 0.05;
      for (const i of [0, 3, 6]) {
        if (!poly[i]) continue;
        ctx.moveTo(cx, cy);
        ctx.lineTo(x + poly[i][0] * 0.85, y + poly[i][1] * 0.85);
      }
      ctx.stroke();
    }
  }

  function drawCrater(ctx, c) {
    const { x, y, r } = c;
    // Ejecta halo
    let g = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.45);
    g.addColorStop(0, rgba(COL.craterRim, 0.2));
    g.addColorStop(1, rgba(COL.craterRim, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 1.45, 0, Math.PI * 2); ctx.fill();

    // Bowl
    g = ctx.createRadialGradient(x - r * 0.15, y - r * 0.15, r * 0.1, x, y, r);
    g.addColorStop(0, COL.craterDark);
    g.addColorStop(1, COL.groundDark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();

    // Light from the top-left: inner top-left wall in shadow, bottom-right wall lit
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    g.addColorStop(0, 'rgba(0,0,0,0.4)');
    g.addColorStop(0.55, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(255,190,140,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();

    // Rim
    ctx.lineWidth = r * 0.07;
    ctx.strokeStyle = rgba(COL.craterRim, 0.45);
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(x, y, r * 0.93, 0, Math.PI * 2); ctx.stroke();
  }

  function drawSand(ctx) {
    for (const c of data.sand) {
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r);
      g.addColorStop(0, rgba(COL.sand, 0.5));
      g.addColorStop(0.6, rgba(COL.sand, 0.35));
      g.addColorStop(1, rgba(COL.sand, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
    }
    // Wind ripples
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(120,60,30,0.13)';
    for (const p of data.sandPatches) {
      for (let i = 0; i < 7; i++) {
        const y0 = p.y + rr(-100, 100);
        const x0 = p.x + rr(-150, 60);
        const len = rr(70, 160), phase = rr(0, 6);
        ctx.beginPath();
        for (let s = 0; s <= len; s += 8) {
          const yy = y0 + Math.sin(s * 0.06 + phase) * 5;
          if (s === 0) ctx.moveTo(x0 + s, yy); else ctx.lineTo(x0 + s, yy);
        }
        ctx.stroke();
      }
    }
  }

  function drawPebbles(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgb(40,15,8)';
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < WC.PEBBLES * 0.6; i++) {
      const s = rr(1, 3.2);
      ctx.fillRect(rand() * W, rand() * H, s, s);
    }
    ctx.fillStyle = 'rgb(225,175,135)';
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < WC.PEBBLES * 0.4; i++) {
      const s = rr(1, 2.6);
      ctx.fillRect(rand() * W, rand() * H, s, s);
    }
    ctx.restore();
  }

  function drawEdges(ctx) {
    const e = 150;
    const edges = [
      [0, 0, e, 0, 0, 0, e, H],
      [W, 0, W - e, 0, W - e, 0, e, H],
      [0, 0, 0, e, 0, 0, W, e],
      [0, H, 0, H - e, 0, H - e, W, e],
    ];
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of edges) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,0.6)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry, rw, rh);
    }
  }

  function bake() {
    if (!terrain) terrain = makeCanvas(W, H);
    if (!grainTile) grainTile = makeGrainTile();
    const ctx = terrain.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;

    ctx.fillStyle = COL.ground;
    ctx.fillRect(0, 0, W, H);
    noiseLayer(ctx, 32, 20, COL.groundDark, COL.groundLight, 0.55);
    noiseLayer(ctx, 128, 80, COL.groundDark, COL.groundLight, 0.22);
    ctx.fillStyle = ctx.createPattern(grainTile, 'repeat');
    ctx.fillRect(0, 0, W, H);

    drawSand(ctx);
    for (const c of data.craters) drawCrater(ctx, c);
    drawPebbles(ctx);
    for (const r of data.smallRocks) drawRock(ctx, r, 0.6);
    for (const r of data.rocks) drawRock(ctx, r, 1);
    drawEdges(ctx);
  }

  function bakeMinimap() {
    const mw = CONFIG.HUD.MINIMAP_W;
    const mh = Math.round(mw * H / W);
    if (!minimap) minimap = makeCanvas(mw, mh);
    const ctx = minimap.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(terrain, 0, 0, mw, mh);
    const s = mw / W;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    for (const c of data.craters) {
      ctx.beginPath(); ctx.arc(c.x * s, c.y * s, c.r * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(25,18,15,0.9)';
    for (const r of data.rocks) {
      ctx.beginPath(); ctx.arc(r.x * s, r.y * s, Math.max(1.5, r.r * s), 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---------- public ----------
  function generate(seed, hard = false) {
    rand = mulberry32(seed >>> 0);
    data.rocks = []; data.smallRocks = []; data.craters = []; data.sand = []; data.pads = [];
    placeLander();
    placePads();
    placeCraters(hard ? WC.CRATERS_HARD : WC.CRATERS);
    placeSand();
    placeRocks(hard);
    data.solids = data.rocks.map((r) => ({ x: r.x, y: r.y, r: r.cr }))
      .concat([{ x: data.lander.x, y: data.lander.y, r: data.lander.r }]);
    setExtraSolids([]);
    bake();
    bakeMinimap();
  }

  function setExtraSolids(list) {
    data.extraSolids = list;
    data.allSolids = data.solids.concat(list);
  }

  // 'crater' | 'sand' | 'ground'
  function terrainAt(x, y) {
    for (const c of data.craters) {
      const dx = x - c.x, dy = y - c.y, rr2 = c.r * 0.85;
      if (dx * dx + dy * dy < rr2 * rr2) return 'crater';
    }
    for (const c of data.sand) {
      const dx = x - c.x, dy = y - c.y, rr2 = c.r * 0.75;
      if (dx * dx + dy * dy < rr2 * rr2) return 'sand';
    }
    return 'ground';
  }

  // Random free spot at a distance band from (ox, oy).
  function randomSpot(ox, oy, minD, maxD, clear, avoid = []) {
    for (let tries = 0; tries < 500; tries++) {
      const a = Math.random() * Math.PI * 2;
      const d = minD + Math.random() * (maxD - minD);
      const x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d;
      if (!isFree(x, y, clear)) continue;
      if (avoid.some((p) => dist(x, y, p.x, p.y) < p.minDist)) continue;
      return { x, y };
    }
    // Fallback: anywhere free, still keeping the distances to the other things
    for (let tries = 0; tries < 3000; tries++) {
      const x = 200 + Math.random() * (W - 400), y = 200 + Math.random() * (H - 400);
      if (isFree(x, y, clear) && !avoid.some((p) => dist(x, y, p.x, p.y) < p.minDist)) return { x, y };
    }
    for (let tries = 0; tries < 2000; tries++) {
      const x = 200 + Math.random() * (W - 400), y = 200 + Math.random() * (H - 400);
      if (isFree(x, y, clear)) return { x, y };
    }
    return { x: data.zone.x + 300, y: data.zone.y + 300 };
  }

  function renderGround(ctx, view) {
    if (!terrain) return;
    const sx = Math.max(0, Math.floor(view.x));
    const sy = Math.max(0, Math.floor(view.y));
    const sw = Math.min(W - sx, Math.ceil(view.w) + 2);
    const sh = Math.min(H - sy, Math.ceil(view.h) + 2);
    if (sw <= 0 || sh <= 0) return;
    ctx.drawImage(terrain, sx, sy, sw, sh, sx, sy, sw, sh);
  }

  function visible(view, x, y, r) {
    return x + r > view.x && x - r < view.x + view.w && y + r > view.y && y - r < view.y + view.h;
  }

  // Lightning bolt "charge here" sign, centred on (x, y), h = height
  function drawBolt(ctx, x, y, h, fill = '#FFD23F', outline = '#1A1A1A') {
    const k = h / 100;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(k, k);
    ctx.beginPath();
    ctx.moveTo(12, -50); ctx.lineTo(-30, 8); ctx.lineTo(-4, 8); ctx.lineTo(-14, 50);
    ctx.lineTo(30, -10); ctx.lineTo(4, -10); ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = outline;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }

  function drawPad(ctx, p, time, active) {
    const x = p.x - p.w / 2, y = p.y - p.h / 2;
    if (active) {
      const glow = 0.35 + 0.25 * Math.sin(time * 6);
      ctx.fillStyle = `rgba(60,217,122,${glow})`;
      Render.roundRect(x - 16, y - 16, p.w + 32, p.h + 32, 16);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + 10, y + 12, p.w, p.h);
    Render.roundRect(x, y, p.w, p.h, 6);
    ctx.fillStyle = '#8B8F96';
    ctx.fill();
    const cols = 4, rows = 3, gap = 5;
    const cw = (p.w - gap * (cols + 1)) / cols, ch = (p.h - gap * (rows + 1)) / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const cx = x + gap + i * (cw + gap), cy = y + gap + j * (ch + gap);
        const g = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
        g.addColorStop(0, '#2F5EA8');
        g.addColorStop(1, '#16305C');
        ctx.fillStyle = g;
        ctx.fillRect(cx, cy, cw, ch);
      }
    }
    // Moving glint
    const glint = ((time * 0.25) % 1.6) - 0.3;
    ctx.save();
    Render.roundRect(x, y, p.w, p.h, 6);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    const gx = x + glint * p.w;
    ctx.moveTo(gx, y); ctx.lineTo(gx + 40, y); ctx.lineTo(gx - 20, y + p.h); ctx.lineTo(gx - 60, y + p.h);
    ctx.fill();
    ctx.restore();
    // Power sign: pulses, bigger while charging
    const pulse = active ? 1.15 + 0.1 * Math.sin(time * 10) : 1 + 0.06 * Math.sin(time * 3);
    ctx.globalAlpha = 0.92;
    drawBolt(ctx, p.x, p.y, 72 * pulse, active ? COL.good : '#FFD23F');
    ctx.globalAlpha = 1;
  }

  function drawZone(ctx, z, time) {
    ctx.fillStyle = 'rgba(232,105,44,0.12)';
    ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.strokeStyle = COL.orange;
    ctx.lineWidth = 5;
    ctx.setLineDash([22, 14]);
    ctx.lineDashOffset = -time * 30;
    ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    Render.text(t('dropZone'), z.x, z.y - z.r + 28, { size: 20, weight: '800', color: COL.orange, alpha: 0.85 });
  }

  function drawLander(ctx, L, time) {
    const { x, y } = L;
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(x + 14, y + 16, 70, 0, Math.PI * 2); ctx.fill();
    // Legs + footpads
    ctx.strokeStyle = '#9A9AA0';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 45, y + Math.sin(a) * 45);
      ctx.lineTo(x + Math.cos(a) * 84, y + Math.sin(a) * 84);
      ctx.stroke();
      ctx.fillStyle = '#7A7A80';
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 86, y + Math.sin(a) * 86, 11, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineCap = 'butt';
    // Octagonal gold-foil body
    const g = ctx.createRadialGradient(x - 20, y - 25, 5, x, y, 65);
    g.addColorStop(0, '#F2D27A');
    g.addColorStop(0.6, '#C9A24A');
    g.addColorStop(1, '#7E5E22');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + i * Math.PI / 4;
      const px = x + Math.cos(a) * 60, py = y + Math.sin(a) * 60;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Top deck
    ctx.fillStyle = '#D8D8DC';
    ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COL.orange;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.stroke();
    // Antenna dish
    ctx.fillStyle = '#F0F0F0';
    ctx.beginPath(); ctx.arc(x + 14, y - 12, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#888';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Blinking beacon
    const on = Math.sin(time * 5) > 0;
    ctx.fillStyle = on ? '#FF5A2C' : '#5A1A0A';
    ctx.beginPath(); ctx.arc(x - 12, y + 10, 7, 0, Math.PI * 2); ctx.fill();
    if (on) {
      const bg = ctx.createRadialGradient(x - 12, y + 10, 2, x - 12, y + 10, 40);
      bg.addColorStop(0, 'rgba(255,90,44,0.5)');
      bg.addColorStop(1, 'rgba(255,90,44,0)');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(x - 12, y + 10, 40, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Lander, drop zone and solar pads (drawn live, under the rover).
  function renderObjects(ctx, view, time, activePad) {
    for (const p of data.pads) if (visible(view, p.x, p.y, 120)) drawPad(ctx, p, time, p === activePad);
    if (visible(view, data.zone.x, data.zone.y, data.zone.r)) drawZone(ctx, data.zone, time);
    if (visible(view, data.lander.x, data.lander.y, 110)) drawLander(ctx, data.lander, time);
  }

  return {
    W, H, data, generate, terrainAt, isFree, randomSpot, renderGround, renderObjects, setExtraSolids,
    get minimap() { return minimap; },
    drawBolt,
  };
})();
