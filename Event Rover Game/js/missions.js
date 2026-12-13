// Missions + mission queue.
// Milestone 3: Sample Return only. The other 3 types plug into TYPES in milestone 4.
//
// A mission object: { key, titleKey, elapsed, items[], progress(), hint(holding),
//                     update(dt), onGrab(item), onRelease(item), markers(), done }
const Missions = (() => {
  const M = CONFIG.MISSIONS;

  const s = {
    queue: [],
    round: 1,
    current: null,
    completed: [],   // { key, titleKey, points, bonus }
    points: 0,
    parked: 0,       // samples parked in the drop zone so far (slot counter)
  };
  let leftovers = [];   // delivered items from finished missions, still drawn

  // Points earned inside the current mission (paid as they happen)
  function award(points, x, y) {
    s.points += points;
    s.current.earned += points;
    Hud.popup(`+${points}`, x, y);
  }

  function complete(bonus) {
    const m = s.current;
    s.points += bonus;
    m.done = true;
    s.completed.push({ key: m.key, titleKey: m.titleKey, points: m.earned, bonus });
    const total = m.earned + bonus;
    Hud.banner(t('missionComplete'), bonus > 0 ? `+${total}  (${t('speedBonus')} +${bonus})` : `+${total}`, M.COMPLETE_BANNER);
    next();
  }

  function speedBonus(elapsed) {
    return Math.round(M.SPEED_BONUS_MAX * Math.max(0, 1 - elapsed / M.SPEED_BONUS_TIME));
  }

  // ---------- Sample Return ----------
  function createSampleReturn(round) {
    const count = round === 1 ? M.SAMPLE_COUNT : M.SAMPLE_COUNT_HARD;
    const maxD = round === 1 ? M.SAMPLE_MAX_DIST : M.SAMPLE_MAX_DIST_HARD;
    const L = World.data.lander;
    const items = [];
    const avoid = [];
    for (let i = 0; i < count; i++) {
      const p = World.randomSpot(L.x, L.y, M.SAMPLE_MIN_DIST, maxD, 50, avoid);
      avoid.push({ x: p.x, y: p.y, minDist: 700 });
      items.push({
        type: 'sample', x: p.x, y: p.y, r: M.SAMPLE_RADIUS,
        color: M.SAMPLE_COLORS[i % M.SAMPLE_COLORS.length],
        grabbable: true, held: false, delivered: false,
        seed: Math.random() * 10,
      });
    }

    const m = {
      key: 'sample', titleKey: 'missionSample',
      elapsed: 0, earned: 0, done: false, items,
      delivered: 0, count,

      progress() { return `${this.delivered}/${this.count}`; },
      hint(holding) { return holding && holding.type === 'sample' ? t('hintDeliver') : t('hintFindSample'); },
      update(dt) { this.elapsed += dt; },
      onGrab() {},
      onRelease(item) {
        const Z = World.data.zone;
        if (item.type !== 'sample' || Math.hypot(item.x - Z.x, item.y - Z.y) > Z.r) return;
        // Delivered: park it inside the zone
        item.delivered = true;
        item.grabbable = false;
        const slot = s.parked++;
        const a = slot * 2.4 + 0.6;
        const d = Z.r * (0.3 + 0.12 * (slot % 4));
        item.x = Z.x + Math.cos(a) * d;
        item.y = Z.y + Math.sin(a) * d;
        this.delivered++;
        award(M.SAMPLE_POINTS, item.x, item.y - 30);
        if (this.delivered >= this.count) complete(speedBonus(this.elapsed));
      },
      markers() {
        return items.filter((it) => !it.delivered).map((it) => ({ x: it.x, y: it.y, color: it.color }));
      },
    };
    return m;
  }

  const TYPES = { sample: createSampleReturn };

  function buildQueue() {
    // Milestone 4 adds the other types (shuffled, Sample Return always first in round 1)
    return ['sample'];
  }

  function next() {
    if (s.current) {
      leftovers = leftovers.concat(s.current.items.filter((it) => it.delivered)).slice(-8);
    }
    if (s.queue.length === 0) {
      if (s.current) s.round++;
      s.queue = buildQueue();
    }
    const type = s.queue.shift();
    s.current = TYPES[type](s.round);
  }

  function start() {
    s.queue = [];
    s.round = 1;
    s.current = null;
    s.completed = [];
    s.points = 0;
    s.parked = 0;
    leftovers = [];
    next();
  }

  function update(dt) { if (s.current) s.current.update(dt); }
  function onGrab(item) { if (s.current) s.current.onGrab(item); }
  function onRelease(item) { if (s.current) s.current.onRelease(item); }

  // Grabbable / interactive items of the current mission
  function items() { return s.current ? s.current.items : []; }

  // ---------- drawing ----------
  function drawSample(ctx, it, time) {
    const { x, y, r } = it;
    if (!it.delivered && !it.held) {
      // Pulsing glow so it can be spotted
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

  function drawItem(ctx, it, time) {
    if (it.type === 'sample') drawSample(ctx, it, time);
  }

  function render(ctx, time) {
    for (const it of leftovers) drawItem(ctx, it, time);
    for (const it of items()) if (!it.held) drawItem(ctx, it, time);
  }

  function markers() { return s.current ? s.current.markers() : []; }

  return {
    state: s, start, update, onGrab, onRelease, items, render, drawItem, markers,
    get current() { return s.current; },
    get points() { return s.points; },
  };
})();
