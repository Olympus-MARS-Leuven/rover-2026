// Lidar view (hard mode, and the attract-mode demo): the world goes dark and 360 rays from the rover draw dots where they hit
// rocks / crater rims (orange) or mission objects (green), with a rotating sweep line.
// Rays are tested against circles only, so it stays fast.
const Lidar = (() => {
  const L = CONFIG.LIDAR;
  const TWO_PI = Math.PI * 2;
  let on = false;
  let sweep = 0;
  // "Lights out" intro: one fast sweep turns the world dark behind the sweep line
  const wipe = { active: false, t: 0, dur: 1, start: 0 };

  function toggle() { on = !on; }
  function set(value) { on = !!value; wipe.active = false; }
  function startWipe(duration) {
    on = true;
    wipe.active = true;
    wipe.t = 0;
    wipe.dur = duration;
    wipe.start = -Math.PI / 2;   // starts pointing up
    sweep = wipe.start;
  }
  function wipeFraction() {
    if (!wipe.active) return 1;
    const f = Math.min(1, wipe.t / wipe.dur);
    return 1 - (1 - f) * (1 - f);   // ease out
  }
  function update(dt) {
    if (!on) return;
    if (wipe.active) {
      wipe.t += dt;
      sweep = wipe.start + wipeFraction() * TWO_PI;
      if (wipe.t >= wipe.dur) wipe.active = false;
      return;
    }
    sweep = (sweep + L.SWEEP_SPEED * dt) % TWO_PI;
  }

  // Distance along the ray (ox, oy) + t * (dx, dy) to the circle, or Infinity.
  // From inside the circle it returns the exit point (crater rims seen from inside).
  function rayCircle(ox, oy, dx, dy, c) {
    const fx = ox - c.x, fy = oy - c.y;
    const b = fx * dx + fy * dy;
    const cc = fx * fx + fy * fy - c.r * c.r;
    const disc = b * b - cc;
    if (disc < 0) return Infinity;
    const sq = Math.sqrt(disc);
    let tt = -b - sq;
    if (tt < 0) tt = -b + sq;
    return tt > 0 ? tt : Infinity;
  }

  function nearby(list, ox, oy) {
    return list.filter((c) => Math.hypot(c.x - ox, c.y - oy) < L.RANGE + c.r);
  }

  // Draw in world coordinates (inside the camera transform), before the rover.
  function render(ctx, view, origin, objects, darkness = L.DARKNESS) {
    if (!on) return;
    const ox = origin.x, oy = origin.y;
    ctx.fillStyle = `rgba(0,0,0,${darkness})`;
    if (wipe.active) {
      // Darkness only in the part already swept
      const big = Math.hypot(view.w, view.h) + 200;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, big, wipe.start, sweep);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(view.x - 20, view.y - 20, view.w + 40, view.h + 40);
    }

    const terrain = nearby(World.data.allSolids, ox, oy).concat(nearby(World.data.craters, ox, oy));
    const objs = nearby(objects, ox, oy);

    // Range ring
    ctx.strokeStyle = 'rgba(232,105,44,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ox, oy, L.RANGE, 0, TWO_PI); ctx.stroke();

    // Rays. Dots are batched into a few fade levels (one fill per level) to keep it cheap.
    const LEVELS = 8;
    const buckets = [];
    for (let k = 0; k < LEVELS * 2; k++) buckets.push([]);
    for (let i = 0; i < L.RAYS; i++) {
      const a = (i / L.RAYS) * TWO_PI;
      const dx = Math.cos(a), dy = Math.sin(a);
      let best = L.RANGE, isObj = false;
      for (const c of terrain) {
        const d = rayCircle(ox, oy, dx, dy, c);
        if (d < best) best = d;
      }
      for (const c of objs) {
        const d = rayCircle(ox, oy, dx, dy, c);
        if (d < best) { best = d; isObj = true; }
      }
      if (best >= L.RANGE) continue;
      const age = ((sweep - a) % TWO_PI + TWO_PI) % TWO_PI;   // 0 = just swept
      const level = Math.min(LEVELS - 1, Math.floor(age / TWO_PI * LEVELS));
      buckets[level + (isObj ? LEVELS : 0)].push(ox + dx * best, oy + dy * best);
    }
    for (let k = 0; k < buckets.length; k++) {
      const pts = buckets[k];
      if (!pts.length) continue;
      const isObj = k >= LEVELS;
      const size = isObj ? 7 : 5;
      ctx.globalAlpha = Math.max(0.18, 1 - (k % LEVELS) / LEVELS);
      ctx.fillStyle = isObj ? CONFIG.COLORS.good : CONFIG.COLORS.orange;
      ctx.beginPath();
      for (let j = 0; j < pts.length; j += 2) ctx.rect(pts[j] - size / 2, pts[j + 1] - size / 2, size, size);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Sweep line with a fading wedge behind it
    const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, L.RANGE);
    g.addColorStop(0, 'rgba(60,217,122,0.25)');
    g.addColorStop(1, 'rgba(60,217,122,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, L.RANGE, sweep - 0.4, sweep);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,217,122,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(sweep) * L.RANGE, oy + Math.sin(sweep) * L.RANGE);
    ctx.stroke();

    if (wipe.active) {
      // Long bright scan line across the whole screen + glow while the lights go out
      const big = Math.hypot(view.w, view.h) + 200;
      const ex = ox + Math.cos(sweep) * big, ey = oy + Math.sin(sweep) * big;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(60,217,122,0.25)';
      ctx.lineWidth = 26;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = 'rgba(160,255,200,0.95)';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.lineCap = 'butt';
      // Expanding ring from the rover
      const f = wipeFraction();
      ctx.strokeStyle = `rgba(60,217,122,${0.6 * (1 - f)})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(ox, oy, 60 + f * big * 0.6, 0, TWO_PI); ctx.stroke();
    }
  }

  return {
    toggle, set, startWipe, update, render,
    get on() { return on; }, get sweep() { return sweep; }, get wiping() { return wipe.active; },
  };
})();
