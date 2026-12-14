// The 4 missions, played as one fixed run per turn:
// Sample Return first (it teaches grabbing), then Probe / Navigation / Repair in random order.
// When all 4 are done the turn ends early with a time bonus (see Play).
//
// A mission object:
//   key, titleKey, elapsed, earned, done, items[]
//   start()                 called once when it becomes the current mission
//   update(dt)
//   progress()              short text like "1/3"
//   hint(holding)           one line telling the player what to do
//   target(holding)         {x, y} for the objective arrow, or null
//   onGrab(item), onRelease(item)
//   onPress(x, y)           Cross with an empty gripper: true if it did something
//   pressableAt(x, y)       true if Cross would press something there (gripper turns green)
//   render(ctx, time)       mission things on the ground (under the rover)
//   markers()               minimap dots [{x, y, color}]
//   lidarTargets()          extra circles the lidar sees [{x, y, r}]
//   hudDots                 optional [{color, state}] shown in the objective panel
//   meter()                 optional {label, value 0..1, steps} shown under the objective
const Missions = (() => {
  const M = CONFIG.MISSIONS;
  const C = CONFIG.COLORS;
  const DEG = Math.PI / 180;

  const s = {
    queue: [],
    current: null,
    completed: [],   // { key, titleKey, points }
    points: 0,
    parked: 0,       // samples parked in the drop zone so far (slot counter)
    allDone: false,
    total: 0,        // missions in the run
  };
  let leftovers = [];   // delivered samples / placed probes from finished missions, still drawn

  // ---------- shared helpers ----------
  function award(points, x, y) {
    if (points <= 0) return;
    s.points += points;
    s.current.earned += points;
    Hud.popup(`+${points}`, x, y);
    Sound.play('score');
    Effects.burst(x, y + 40, 'sparkle', [C.orange, '#FFD27A', '#FFFFFF'], 18);
  }

  // Lose points (the total never goes below 0; a mission's own points can)
  function penalize(points, x, y, text) {
    const lost = Math.min(points, s.points);
    s.points -= lost;
    s.current.earned -= lost;
    Hud.popup(lost > 0 ? `${text}  -${lost}` : text, x, y, C.bad);
    Sound.play('error');
  }

  function complete() {
    const m = s.current;
    m.done = true;
    s.completed.push({ key: m.key, titleKey: m.titleKey, points: m.earned });
    Hud.banner(t('missionComplete'), `+${m.earned}`, M.COMPLETE_BANNER);
    Sound.play('complete');
    Effects.burst(Rover.state.x, Rover.state.y, 'confetti', [C.orange, C.good, '#4FA3FF', '#FFD23F', '#FFFFFF'], 60);
    next();
  }

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  // Does the segment a-b pass through a crater?
  function crossesCrater(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    return World.data.craters.some((c) => {
      const f = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2));
      const px = a.x + dx * f, py = a.y + dy * f;
      return f > 0.15 && f < 0.85 && dist(px, py, c.x, c.y) < c.r * 0.9;
    });
  }

  function nearestTo(list, x, y) {
    let best = null, bd = Infinity;
    for (const it of list) {
      const d = dist(it.x, it.y, x, y);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  // Base mission with no-op hooks
  function base(key, titleKey) {
    return {
      key, titleKey, elapsed: 0, earned: 0, done: false, items: [],
      start() {}, update(dt) { this.elapsed += dt; },
      progress() { return ''; }, hint() { return ''; }, target() { return null; },
      onGrab() {}, onRelease() {}, onPress() { return false; }, pressableAt() { return false; },
      render() {}, markers() { return []; }, lidarTargets() { return []; }, meter() { return null; },
    };
  }

  // ---------- 1. Sample Return ----------
  function createSampleReturn() {
    const m = base('sample', 'missionSample');
    const L = World.data.lander;
    const avoid = [];
    for (let i = 0; i < M.SAMPLE_COUNT; i++) {
      const p = World.randomSpot(L.x, L.y, M.SAMPLE_MIN_DIST, M.SAMPLE_MAX_DIST, 50, avoid);
      avoid.push({ x: p.x, y: p.y, minDist: M.SAMPLE_SPACING });
      m.items.push({
        type: 'sample', x: p.x, y: p.y, r: M.SAMPLE_RADIUS,
        color: M.SAMPLE_COLORS[i % M.SAMPLE_COLORS.length],
        grabbable: true, held: false, delivered: false, seed: Math.random() * 10,
      });
    }
    m.delivered = 0;
    m.count = M.SAMPLE_COUNT;

    m.progress = function () { return `${this.delivered}/${this.count}`; };
    m.hint = function (holding) {
      return holding && holding.type === 'sample' ? t('hintDeliver') : t('hintFindSample');
    };
    m.target = function (holding) {
      if (holding && holding.type === 'sample') return World.data.zone;
      return nearestTo(this.items.filter((it) => !it.delivered && !it.held), Rover.state.x, Rover.state.y);
    };
    m.onRelease = function (item) {
      const Z = World.data.zone;
      if (item.type !== 'sample' || dist(item.x, item.y, Z.x, Z.y) > Z.r) return;
      item.delivered = true;
      item.grabbable = false;
      const slot = s.parked++;
      const a = slot * 2.4 + 0.6;
      const d = Z.r * (0.3 + 0.12 * (slot % 4));
      item.x = Z.x + Math.cos(a) * d;
      item.y = Z.y + Math.sin(a) * d;
      this.delivered++;
      award(M.SAMPLE_POINTS, item.x, item.y - 30);
      if (this.delivered >= this.count) complete();
    };
    m.markers = function () {
      return this.items.filter((it) => !it.delivered).map((it) => ({ x: it.x, y: it.y, color: it.color }));
    };
    return m;
  }

  // ---------- 2. Probe: find the hidden spot with the signal meter ----------
  function createProbe() {
    const m = base('probe', 'missionProbe');
    const rv = Rover.state;
    const R = M.PROBE_AREA_RADIUS;
    const c = World.randomSpot(rv.x, rv.y, M.PROBE_MIN_DIST, M.PROBE_MAX_DIST, R * 0.45);
    m.area = { x: c.x, y: c.y, r: R };
    // Hidden spot on free ground somewhere inside the area
    m.spot = { x: c.x, y: c.y };
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * R * M.PROBE_AREA_OFFSET;
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      if (World.isFree(x, y, 30)) { m.spot = { x, y }; break; }
    }
    m.probe = { type: 'probe', x: rv.x, y: rv.y, r: M.PROBE_RADIUS, grabbable: true, held: false };
    m.items.push(m.probe);
    m.signal = 0;
    m.beep = 0;

    m.start = function () { Arm.give(this.probe); };
    m.inArea = function (x, y, extra = 0) { return dist(x, y, this.area.x, this.area.y) <= this.area.r + extra; };
    m.hint = function (holding) {
      if (holding !== this.probe) return t('hintProbeRegrab');
      return this.inArea(this.probe.x, this.probe.y) ? t('hintProbeSearch') : t('hintProbe');
    };
    m.target = function (holding) { return holding === this.probe ? this.area : this.probe; };
    m.update = function (dt) {
      this.elapsed += dt;
      const p = this.probe;
      this.signal = 0;
      if (!p.held || !this.inArea(p.x, p.y, 150)) return;
      const d = dist(p.x, p.y, this.spot.x, this.spot.y);
      const sg = M.PROBE_SIGNAL_SIGMA;
      this.signal = Math.exp(-(d * d) / (2 * sg * sg));
      // Metal-detector beeps: faster and higher when closer
      this.beep -= dt;
      if (this.signal > 0.04 && this.beep <= 0) {
        Sound.play('signal', this.signal);
        this.beep = 0.95 - 0.85 * this.signal;
      }
    };
    m.meter = function () {
      return this.probe.held && this.inArea(this.probe.x, this.probe.y, 150)
        ? { label: t('signal'), value: this.signal, steps: M.PROBE_SIGNAL_STEPS } : null;
    };
    m.onRelease = function (item) {
      if (item !== this.probe) return;
      if (!this.inArea(item.x, item.y, 20)) {         // outside the area: not an attempt
        Hud.popup(t('probeOutside'), item.x, item.y - 40, C.bad);
        return;
      }
      // One attempt only: score by distance to the hidden spot
      const d = dist(item.x, item.y, this.spot.x, this.spot.y);
      const f = clamp01((M.PROBE_ZERO_DIST - d) / (M.PROBE_ZERO_DIST - M.PROBE_PERFECT_DIST));
      const pts = Math.round(M.PROBE_MAX_POINTS * f);
      item.grabbable = false;
      item.placed = true;
      item.delivered = true;   // stays visible after the mission
      Hud.popup(t('probeOff').replace('{n}', Math.round(d)), this.spot.x, this.spot.y + 50, f > 0.6 ? C.good : C.text);
      if (pts > 0) award(pts, this.spot.x, this.spot.y - 60);
      else Hud.popup(t('probeTooFar'), this.spot.x, this.spot.y - 60, C.bad);
      complete();
    };
    m.render = function (ctx, time) {
      const { x, y, r } = this.area;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.save();
      ctx.setLineDash([18, 12]);
      ctx.lineDashOffset = -time * 20;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      Render.text(t('searchArea'), x, y - r - 22, { size: 24, weight: '800', color: 'rgba(255,255,255,0.8)' });
      // Signal rings around the held probe
      const p = this.probe;
      if (p.held && this.signal > 0.04) {
        const ph = (time * (1 + this.signal * 4)) % 1;
        ctx.strokeStyle = `rgba(60,217,122,${(1 - ph) * (0.3 + this.signal * 0.6)})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, 16 + ph * 50, 0, Math.PI * 2); ctx.stroke();
      }
      if (!p.held && !p.placed) {
        ctx.strokeStyle = C.good;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, 26 + Math.sin(time * 6) * 4, 0, Math.PI * 2); ctx.stroke();
      }
    };
    m.markers = function () {
      const list = [{ x: this.area.x, y: this.area.y, color: '#FFFFFF' }];
      if (!this.probe.held) list.push({ x: this.probe.x, y: this.probe.y, color: C.good });
      return list;
    };
    return m;
  }

  // ---------- 3. Navigation: gates + camera marker scan ----------
  // Like the ERC navigation task: drive to each numbered gate in order, stop inside it facing
  // the arrows, and hold still while the mast camera detects the ArUco marker (OpenCV style).
  function arucoPattern(id) {
    // Deterministic 4x4 pattern per marker id (5..11 white cells)
    let seed = (id * 2654435761) >>> 0;
    for (;;) {
      const bits = [];
      for (let i = 0; i < 16; i++) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        bits.push((seed >>> 16) & 1);
      }
      const ones = bits.reduce((a, b) => a + b, 0);
      if (ones >= 5 && ones <= 11) return bits;
    }
  }

  // Does a gate fit here? Posts and the whole gate area must be free, far from other gates.
  function gateFits(x, y, dir, gates, spacing, loose = false) {
    const half = M.NAV_GATE_WIDTH / 2;
    // loose: less free room around the gate (last resort on very crowded hard-mode maps)
    if (!World.isFree(x, y, half + (loose ? 14 : 60))) return false;
    const px = -Math.sin(dir) * half, py = Math.cos(dir) * half;
    if (!World.isFree(x + px, y + py, M.NAV_POST_RADIUS + (loose ? 15 : 30))) return false;
    if (!World.isFree(x - px, y - py, M.NAV_POST_RADIUS + (loose ? 15 : 30))) return false;
    return gates.every((g) => dist(x, y, g.x, g.y) >= spacing);
  }

  // Next gate position: a distance band from the previous one, preferring a crater in between.
  // Gates never overlap: every candidate keeps NAV_SPACING to all gates (relaxed only down to
  // gate width + 150 in the very last fallback).
  function placeGate(prev, gates) {
    for (let pass = 0; pass < 4; pass++) {
      const minD = M.NAV_STEP_MIN * (1 - pass * 0.2), maxD = M.NAV_STEP_MAX * (1 + pass * 0.5);
      let fallback = null;
      for (let tries = 0; tries < 250; tries++) {
        const a = Math.random() * Math.PI * 2;
        const d = minD + Math.random() * (maxD - minD);
        const x = prev.x + Math.cos(a) * d, y = prev.y + Math.sin(a) * d;
        const dir = a + (Math.random() * 2 - 1) * M.NAV_TURN_DEG * DEG;
        if (!gateFits(x, y, dir, gates, M.NAV_SPACING)) continue;
        const cand = { x, y, dir };
        if (gates.length > 0 && crossesCrater(prev, cand)) return cand;
        if (!fallback) fallback = cand;
        if (tries > 120) break;
      }
      if (fallback) return fallback;
    }
    // Last resort: anywhere on the map
    for (const [spacing, loose] of [[M.NAV_SPACING, false], [M.NAV_GATE_WIDTH + 150, false], [M.NAV_GATE_WIDTH + 150, true]]) {
      for (let tries = 0; tries < 4000; tries++) {
        const x = 250 + Math.random() * (World.W - 500), y = 250 + Math.random() * (World.H - 500);
        const dir = Math.random() * Math.PI * 2;
        if (gateFits(x, y, dir, gates, spacing, loose)) return { x, y, dir };
      }
    }
    return null;
  }

  function createNavigation() {
    const m = base('nav', 'missionNav');
    const half = M.NAV_GATE_WIDTH / 2;
    const firstId = 10 + Math.floor(Math.random() * 80);
    m.gates = [];
    let prev = { x: Rover.state.x, y: Rover.state.y };
    // Keep the first gate away from the rover's start position too
    const blocker = { x: prev.x, y: prev.y };
    for (let k = 0; k < M.NAV_GATES; k++) {
      const spot = placeGate(prev, m.gates.length ? m.gates : [blocker]);
      if (!spot) break;
      const px = -Math.sin(spot.dir) * half, py = Math.cos(spot.dir) * half;
      const id = firstId + k * 7;
      m.gates.push({
        x: spot.x, y: spot.y, dir: spot.dir, num: k + 1, id, bits: arucoPattern(id),
        posts: [{ x: spot.x + px, y: spot.y + py, r: M.NAV_POST_RADIUS }, { x: spot.x - px, y: spot.y - py, r: M.NAV_POST_RADIUS }],
        scan: 0, done: false,
      });
      prev = spot;
    }
    m.nextIndex = 0;
    m.hintCooldown = 0;

    // Rover position relative to a gate: along = through-direction, lat = sideways
    m.rel = function (g) {
      const rv = Rover.state;
      const dx = rv.x - g.x, dy = rv.y - g.y;
      const c = Math.cos(g.dir), sn = Math.sin(g.dir);
      return { along: dx * c + dy * sn, lat: -dx * sn + dy * c };
    };
    m.inBox = function (g) {
      const { along, lat } = this.rel(g);
      return Math.abs(along) < M.NAV_SCAN_DEPTH && Math.abs(lat) < half - 30;
    };
    m.facing = function (g) {
      let d = Rover.state.heading - g.dir;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      return Math.abs(d) < M.NAV_SCAN_ANGLE_DEG * DEG;
    };

    m.start = function () {
      World.setExtraSolids([].concat(...this.gates.map((g) => g.posts)));
    };
    m.progress = function () { return `${this.nextIndex}/${this.gates.length}`; };
    m.hint = function () {
      const g = this.gates[this.nextIndex];
      if (g && this.inBox(g)) {
        if (!this.facing(g)) return t('hintNavFace');
        if (Math.abs(Rover.state.v) > M.NAV_SCAN_MAX_SPEED) return t('hintNavStop');
        return t('hintNavScan');
      }
      return t('hintNav').replace('{n}', this.nextIndex + 1);
    };
    m.target = function () { return this.gates[this.nextIndex] || null; };
    m.meter = function () {
      const g = this.gates[this.nextIndex];
      return g && this.inBox(g) ? { label: t('cameraLock'), value: g.scan, steps: 10 } : null;
    };
    m.update = function (dt) {
      this.elapsed += dt;
      const g = this.gates[this.nextIndex];
      if (!g) { complete(); return; }
      const scanning = this.inBox(g) && this.facing(g) && Math.abs(Rover.state.v) <= M.NAV_SCAN_MAX_SPEED;
      if (scanning) {
        const before = g.scan;
        g.scan = Math.min(1, g.scan + dt / M.NAV_SCAN_TIME);
        if (Math.floor(before * 5) !== Math.floor(g.scan * 5)) Sound.play('signal', g.scan);
      } else {
        g.scan = Math.max(0, g.scan - dt / 0.6);   // lock is lost when the rover moves
      }
      if (g.scan >= 1) {
        g.done = true;
        this.nextIndex++;
        Hud.popup(`ID ${g.id} ✓`, g.x, g.y - 120, C.good);
        award(M.NAV_POINTS, g.x, g.y - 60);
        if (this.nextIndex >= this.gates.length) {
          award(M.NAV_DONE_POINTS, g.x, g.y - 180);
          complete();
        }
      }
    };
    m.render = function (ctx, time) {
      // Dotted path between gates
      ctx.save();
      ctx.setLineDash([6, 16]);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      this.gates.forEach((g, i) => (i === 0 ? ctx.moveTo(g.x, g.y) : ctx.lineTo(g.x, g.y)));
      ctx.stroke();
      ctx.restore();
      this.gates.forEach((g, i) => drawGate(ctx, g, i === this.nextIndex, time));
    };
    m.markers = function () {
      return this.gates.filter((g) => !g.done).map((g, i) => ({ x: g.x, y: g.y, color: i === 0 ? C.orange : '#FFFFFF' }));
    };
    m.lidarTargets = function () { return World.data.extraSolids; };
    return m;
  }

  function drawAruco(ctx, x, y, size, bits) {
    const cell = size / 6;
    const pad = Math.max(3, size / 10);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x - size / 2 - pad, y - size / 2 - pad, size + pad * 2, size + pad * 2);
    ctx.fillStyle = '#000';
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 16; i++) {
      if (!bits[i]) continue;
      ctx.fillRect(x - size / 2 + cell * (1 + (i % 4)), y - size / 2 + cell * (1 + Math.floor(i / 4)), cell + 0.5, cell + 0.5);
    }
  }

  function drawGate(ctx, g, isNext, time) {
    const col = g.done ? C.good : (isNext ? C.orange : 'rgba(255,255,255,0.45)');
    const half = M.NAV_GATE_WIDTH / 2;
    const a = g.posts[0];
    const c = Math.cos(g.dir), sn = Math.sin(g.dir);

    // Scan box on the ground (where to stop)
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.dir);
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 20;
    ctx.lineWidth = isNext ? 4 : 2;
    ctx.strokeStyle = col;
    ctx.fillStyle = g.done ? 'rgba(60,217,122,0.12)' : (isNext ? 'rgba(232,105,44,0.10)' : 'rgba(255,255,255,0.04)');
    ctx.beginPath();
    ctx.rect(-M.NAV_SCAN_DEPTH, -(half - 30), M.NAV_SCAN_DEPTH * 2, (half - 30) * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    // Direction chevrons (approach side)
    if (!g.done) {
      ctx.strokeStyle = col;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      const shift = isNext ? (time * 50) % 45 : 0;
      for (let k = 0; k < 3; k++) {
        const cx = -M.NAV_SCAN_DEPTH - 140 + k * 45 + shift;
        ctx.globalAlpha = (isNext ? 0.9 : 0.5) * Math.min(1, (cx + M.NAV_SCAN_DEPTH + 150) / 60);
        ctx.beginPath(); ctx.moveTo(cx - 12, -20); ctx.lineTo(cx + 8, 0); ctx.lineTo(cx - 12, 20); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Posts
    for (const p of g.posts) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.arc(p.x + 5, p.y + 6, p.r + 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2A2A2E';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill();
    }
    // Marker board ahead of the box, facing the rover (what the mast camera reads)
    const bx = g.x + c * (M.NAV_SCAN_DEPTH + 60), by = g.y + sn * (M.NAV_SCAN_DEPTH + 60);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(g.dir + Math.PI / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-26, -20, 60, 50);
    ctx.globalAlpha = g.done ? 0.55 : 1;
    drawAruco(ctx, 0, 0, 40, g.bits);
    ctx.globalAlpha = 1;
    // Detection overlay (green quad + id), like the rover's OpenCV pipeline
    if (g.scan > 0 || g.done) {
      const k = g.done ? 1 : g.scan;
      ctx.strokeStyle = C.good;
      ctx.lineWidth = 3;
      const r = 32 + (1 - k) * 14;
      ctx.strokeRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = C.good;
      for (const [sx, sy] of [[-r, -r], [r, -r], [r, r], [-r, r]]) ctx.fillRect(sx - 4, sy - 4, 8, 8);
      if (!g.done) {
        ctx.beginPath();
        ctx.arc(0, 0, r + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        ctx.stroke();
      }
    }
    ctx.restore();
    if (g.scan > 0 || g.done) {
      // Detected id, drawn upright above the marker
      const label = g.done ? `id=${g.id} ✓` : `id=${g.scan > 0.6 ? g.id : '?'}`;
      Render.text(label, bx, by - 66, { size: 22, weight: '800', mono: true, color: C.good });
    }

    // Number tag
    ctx.fillStyle = g.done ? C.good : (isNext ? C.orange : '#555');
    ctx.beginPath(); ctx.arc(a.x, a.y - 40, 20, 0, Math.PI * 2); ctx.fill();
    Render.text(g.done ? '✓' : g.num, a.x, a.y - 39, { size: 26, weight: '900', color: '#fff' });
  }

  // ---------- 4. Repair: swap the blown fuses, then press MASTER ----------
  function createRepair() {
    const m = base('repair', 'missionRepair');
    const rv = Rover.state;
    const p = World.randomSpot(rv.x, rv.y, M.REPAIR_MIN_DIST, M.REPAIR_MAX_DIST, 200);
    m.panel = { x: p.x, y: p.y, w: 300, h: 92 };
    const colors = shuffle(M.FUSE_COLORS.slice());
    const slotColors = colors.slice(0, M.FUSE_SLOTS);
    m.slots = slotColors.map((color, i) => ({ x: p.x - 112 + i * 70, y: p.y + 10, color, fuse: null }));
    m.master = { x: p.x + 112, y: p.y + 10 };
    m.errorFlash = 0;

    // Spare fuses: the right ones + decoys (a wrong colour, and a blown one of a needed colour)
    const kinds = slotColors.map((color) => ({ color, blown: false }));
    kinds.push({ color: colors[M.FUSE_SLOTS % colors.length], blown: false });
    kinds.push({ color: slotColors[Math.floor(Math.random() * slotColors.length)], blown: true });
    const avoid = [{ x: p.x, y: p.y, minDist: M.FUSE_MIN_DIST }];
    for (const k of shuffle(kinds)) {
      const q = World.randomSpot(p.x, p.y, M.FUSE_MIN_DIST, M.FUSE_MAX_DIST, 40, avoid);
      avoid.push({ x: q.x, y: q.y, minDist: 140 });
      m.items.push({
        type: 'fuse', x: q.x, y: q.y, r: M.FUSE_RADIUS, color: k.color, blown: k.blown,
        grabbable: true, held: false, plugged: false, angle: Math.random() * Math.PI,
      });
    }

    m.filled = function () { return this.slots.filter((sl) => sl.fuse).length; };
    m.ready = function () { return this.filled() === this.slots.length; };
    m.start = function () {
      World.setExtraSolids([-105, -35, 35, 105].map((dx) => ({ x: this.panel.x + dx, y: this.panel.y, r: 46 })));
    };
    m.progress = function () { return `${this.filled()}/${this.slots.length}`; };
    m.hint = function (holding) {
      if (holding && holding.type === 'fuse') return t('hintFusePlug');
      if (this.ready()) return t('hintMaster');
      return t('hintFuseFind');
    };
    m.target = function (holding) {
      if ((holding && holding.type === 'fuse') || this.ready()) return this.panel;
      const rv2 = Rover.state;
      if (dist(rv2.x, rv2.y, this.panel.x, this.panel.y) > 700) return this.panel;
      return nearestTo(this.items.filter((it) => !it.plugged && !it.held), rv2.x, rv2.y) || this.panel;
    };
    Object.defineProperty(m, 'hudDots', {
      get() { return this.slots.map((sl) => ({ color: sl.color, state: sl.fuse ? 'done' : 'todo' })); },
    });
    m.onRelease = function (item) {
      if (item.type !== 'fuse') return;
      const slot = nearestTo(this.slots.filter((sl) => !sl.fuse), item.x, item.y);
      if (!slot || dist(item.x, item.y, slot.x, slot.y) > M.SLOT_RADIUS) return;   // dropped on the ground
      if (item.color === slot.color && !item.blown) {
        item.x = slot.x; item.y = slot.y;
        item.plugged = true;
        item.grabbable = false;
        slot.fuse = item;
        award(M.FUSE_POINTS, slot.x, slot.y - 80);
        if (this.ready()) Sound.play('charge');
        return;
      }
      // Wrong fuse: it pops out towards the rover, penalty
      this.errorFlash = 0.6;
      const rv2 = Rover.state;
      const a = Math.atan2(rv2.y - this.panel.y, rv2.x - this.panel.x);
      item.x = slot.x + Math.cos(a) * 95;
      item.y = slot.y + Math.sin(a) * 95;
      penalize(M.WRONG_FUSE_PENALTY, slot.x, slot.y - 80, t(item.blown ? 'fuseBlown' : 'fuseWrong'));
    };
    m.pressableAt = function (x, y) { return dist(x, y, this.master.x, this.master.y) < M.MASTER_PRESS_RADIUS; };
    m.onPress = function (x, y) {
      if (!this.pressableAt(x, y)) return false;
      if (!this.ready()) {
        Hud.popup(t('fuseFirst'), this.master.x, this.master.y - 80, C.bad);
        Sound.play('error');
        this.errorFlash = 0.4;
        return true;
      }
      award(M.REPAIR_POINTS, this.panel.x, this.panel.y - 90);
      complete();
      return true;
    };
    m.update = function (dt) {
      this.elapsed += dt;
      if (this.errorFlash > 0) this.errorFlash -= dt;
    };
    m.render = function (ctx, time) {
      const P = this.panel;
      const x = P.x - P.w / 2, y = P.y - P.h / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(x + 10, y + 14, P.w, P.h);
      Render.roundRect(x, y, P.w, P.h, 8);
      ctx.fillStyle = this.errorFlash > 0 && Math.sin(time * 40) > 0 ? '#5A1A14' : '#3A3B40';
      ctx.fill();
      ctx.strokeStyle = '#1C1C1F';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = C.orange;
      ctx.fillRect(x, y, P.w, 10);
      // Status LED text
      const ready = this.ready();
      Render.text(ready ? 'READY' : 'FAULT', x + 14, y + 26, {
        size: 14, weight: '900', mono: true, align: 'left',
        color: ready ? C.good : (Math.sin(time * 6) > 0 ? C.bad : '#7A2A20'),
      });
      // Fuse slots: socket in the needed colour
      for (const sl of this.slots) {
        ctx.fillStyle = '#18181B';
        Render.roundRect(sl.x - 26, sl.y - 14, 52, 28, 5);
        ctx.fill();
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = 4;
        ctx.stroke();
        if (sl.fuse) drawFuse(ctx, { x: sl.x, y: sl.y, color: sl.fuse.color, blown: false, angle: 0 }, time);
        else {
          ctx.fillStyle = sl.color;
          ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 4);
          ctx.fillRect(sl.x - 6, sl.y - 6, 12, 12);
          ctx.globalAlpha = 1;
        }
      }
      // MASTER button
      const mb = this.master;
      ctx.fillStyle = '#202024';
      ctx.beginPath(); ctx.arc(mb.x, mb.y, 25, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = ready ? (Math.sin(time * 8) > 0 ? C.good : '#1E7A44') : '#6A6A70';
      ctx.beginPath(); ctx.arc(mb.x, mb.y, 19, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(mb.x - 6, mb.y - 6, 5, 0, Math.PI * 2); ctx.fill();
      Render.text('MASTER', mb.x, y + 26, { size: 13, weight: '900', mono: true, color: '#BBB' });
      if (ready) {
        const g = ctx.createRadialGradient(mb.x, mb.y, 6, mb.x, mb.y, 55);
        g.addColorStop(0, 'rgba(60,217,122,0.5)');
        g.addColorStop(1, 'rgba(60,217,122,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(mb.x, mb.y, 55, 0, Math.PI * 2); ctx.fill();
      }
    };
    m.markers = function () {
      const list = [{ x: this.panel.x, y: this.panel.y, color: '#F5D547' }];
      for (const it of this.items) if (!it.plugged && !it.held) list.push({ x: it.x, y: it.y, color: it.color });
      return list;
    };
    m.lidarTargets = function () { return World.data.extraSolids; };
    return m;
  }

  // ---------- run ----------
  const TYPES = { sample: createSampleReturn, probe: createProbe, nav: createNavigation, repair: createRepair };

  function next() {
    if (s.current) {
      leftovers = leftovers.concat(s.current.items.filter((it) => it.delivered)).slice(-8);
    }
    Arm.drop();
    World.setExtraSolids([]);
    if (s.queue.length === 0) {
      s.current = null;
      s.allDone = true;
      return;
    }
    s.current = TYPES[s.queue.shift()]();
    s.current.start();
  }

  function start() {
    s.queue = ['sample'].concat(shuffle(['probe', 'nav', 'repair']));
    s.total = s.queue.length;
    s.current = null;
    s.completed = [];
    s.points = 0;
    s.parked = 0;
    s.allDone = false;
    leftovers = [];
    next();
  }

  const cur = () => s.current;
  function update(dt) { if (cur()) cur().update(dt); }
  function onGrab(item) { if (cur()) cur().onGrab(item); }
  function onRelease(item) { if (cur()) cur().onRelease(item); }
  function onPress(x, y) { return cur() ? cur().onPress(x, y) : false; }
  function pressableAt(x, y) { return cur() ? cur().pressableAt(x, y) : false; }
  function target(holding) { return cur() ? cur().target(holding) : null; }
  function items() { return cur() ? cur().items : []; }
  function markers() { return cur() ? cur().markers() : []; }
  function meter() { return cur() ? cur().meter() : null; }

  function lidarTargets() {
    const list = [];
    for (const it of items()) if (!it.held) list.push(it);
    for (const it of leftovers) list.push(it);
    if (cur()) for (const o of cur().lidarTargets()) list.push(o);
    return list;
  }

  // ---------- drawing ----------
  function drawSample(ctx, it, time) {
    const { x, y, r } = it;
    if (!it.delivered && !it.held) {
      const pr = r + 14 + Math.sin(time * 4 + it.seed) * 5;
      const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, pr + 14);
      g.addColorStop(0, it.color + '88');
      g.addColorStop(1, it.color + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, pr + 14, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(x + 4, y + 5, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = it.color;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + it.seed;
      const d = r * (0.85 + 0.15 * Math.sin(i * 2.3 + it.seed));
      if (i === 0) ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      else ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.28, 0, Math.PI * 2); ctx.fill();
  }

  function drawProbe(ctx, it) {
    const { x, y, r } = it;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(x + 4, y + 5, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#EDEDF0';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r - 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  }

  // Cartridge fuse: metal caps + coloured body. A blown one has a scorched, cracked middle.
  function drawFuse(ctx, it, time) {
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.angle || 0);
    if (!it.plugged && !it.held && it.type === 'fuse') {
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
      g.addColorStop(0, it.color + '66');
      g.addColorStop(1, it.color + '00');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(time * 4) * 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(-17, -6, 38, 16);
    }
    ctx.fillStyle = '#B8B8C0';
    ctx.fillRect(-21, -8, 8, 16);
    ctx.fillRect(13, -8, 8, 16);
    ctx.fillStyle = it.color;
    ctx.fillRect(-13, -7, 26, 14);
    if (it.blown) {
      ctx.fillStyle = '#1A1210';
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 7, 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-11, -6); ctx.lineTo(-3, 1); ctx.lineTo(3, -3); ctx.lineTo(11, 6); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(-13, -7, 26, 4);
    }
    ctx.restore();
  }

  function drawItem(ctx, it, time) {
    if (it.type === 'sample') drawSample(ctx, it, time);
    else if (it.type === 'probe') drawProbe(ctx, it, time);
    else if (it.type === 'fuse' && !it.plugged) drawFuse(ctx, it, time);
  }

  function render(ctx, time) {
    if (cur()) cur().render(ctx, time);
    for (const it of leftovers) drawItem(ctx, it, time);
    for (const it of items()) if (!it.held) drawItem(ctx, it, time);
  }

  return {
    state: s, start, update, onGrab, onRelease, onPress, pressableAt, target,
    items, render, drawItem, drawAruco, arucoPattern, markers, lidarTargets, meter,
    get current() { return s.current; },
    get points() { return s.points; },
    _create: (type) => TYPES[type](),   // tests only: build a mission without starting it
    get allDone() { return s.allDone; },
  };
})();
