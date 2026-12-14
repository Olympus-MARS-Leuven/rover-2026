// Lidar view (hard mode, and the attract-mode demo): the world goes dark and 360 rays from the rover draw dots where they hit
// rocks / crater rims (orange) or mission objects (green), with a rotating sweep line.
// Two modes:
//  - demo (attract): every ray is cast every frame, dots just fade behind the sweep line.
//  - scan (hard mode, like a real spinning lidar): a ray is only measured when the sweep line passes over it.
//    The point stays where it was seen in the world until the next pass, so new obstacles show up late
//    and a dust storm can add noise / drop-outs.
// Rays are tested against circles only, so it stays fast.
const Lidar = (() => {
  const L = CONFIG.LIDAR;
  const TWO_PI = Math.PI * 2;
  const N = L.RAYS;
  let on = false;
  let scanMode = false;
  let sweep = 0;          // 0..2π
  let sweepTotal = 0;     // unwrapped angle (counts the rays already measured)
  let scannedIdx = 0;     // last measured ray (unwrapped index)
  let clock = 0;
  let dust = 0;           // 0..1 dust storm strength (scan mode)
  // "Lights out" intro: one fast sweep turns the world dark behind the sweep line
  const wipe = { active: false, t: 0, dur: 1, start: 0 };
  // Scan mode point cloud, one slot per ray. kind: 0 none, 1 terrain, 2 mission object, 3 dust noise
  const cloud = { x: new Float32Array(N), y: new Float32Array(N), t: new Float64Array(N), kind: new Uint8Array(N) };

  function toggle() { on = !on; }
  function set(value) { on = !!value; wipe.active = false; scanMode = false; dust = 0; }
  function setDust(k) { dust = Math.max(0, Math.min(1, k)); }
  function speed() { return scanMode ? L.SWEEP_SPEED_HARD : L.SWEEP_SPEED; }

  function startWipe(duration, scan = false) {
    on = true;
    scanMode = scan;
    dust = 0;
    wipe.active = true;
    wipe.t = 0;
    wipe.dur = duration;
    wipe.start = -Math.PI / 2;   // starts pointing up
    sweep = sweepTotal = wipe.start;
    scannedIdx = Math.floor(sweepTotal / TWO_PI * N);
    cloud.kind.fill(0);
  }
  function wipeFraction() {
    if (!wipe.active) return 1;
    const f = Math.min(1, wipe.t / wipe.dur);
    return 1 - (1 - f) * (1 - f);   // ease out
  }
  function update(dt) {
    if (!on) return;
    clock += dt;
    if (wipe.active) {
      wipe.t += dt;
      sweepTotal = wipe.start + wipeFraction() * TWO_PI;
      if (wipe.t >= wipe.dur) wipe.active = false;
    } else {
      sweepTotal += speed() * dt;
    }
    sweep = ((sweepTotal % TWO_PI) + TWO_PI) % TWO_PI;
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

  // One ray: { d, isObj } (d >= range means no return)
  const hit = { d: 0, isObj: false };
  function cast(ox, oy, dx, dy, terrain, objs, range) {
    hit.d = range; hit.isObj = false;
    for (const c of terrain) {
      const d = rayCircle(ox, oy, dx, dy, c);
      if (d < hit.d) hit.d = d;
    }
    for (const c of objs) {
      const d = rayCircle(ox, oy, dx, dy, c);
      if (d < hit.d) { hit.d = d; hit.isObj = true; }
    }
    return hit;
  }

  function range() { return L.RANGE * (1 - L.DUST_RANGE_LOSS * dust); }

  // Scan mode: measure the rays the sweep line passed since the last call, from where the rover is now
  function scan(ox, oy, terrain, objs) {
    const target = Math.floor(sweepTotal / TWO_PI * N);
    const n = Math.min(N, target - scannedIdx);
    const R = range();
    for (let k = 1; k <= n; k++) {
      const i = (((scannedIdx + k) % N) + N) % N;
      if (dust > 0 && Math.random() < L.DUST_DROPOUT * dust) continue;   // no return: the old point stays
      const a = (i / N) * TWO_PI;
      const dx = Math.cos(a), dy = Math.sin(a);
      cloud.t[i] = clock;
      if (dust > 0 && Math.random() < L.DUST_NOISE * dust) {
        // Dust grain echo: a fake point somewhere in front of the rover
        const d = 70 + Math.random() * (R - 70);
        cloud.x[i] = ox + dx * d; cloud.y[i] = oy + dy * d; cloud.kind[i] = 3;
        continue;
      }
      const h = cast(ox, oy, dx, dy, terrain, objs, R);
      if (h.d >= R) { cloud.kind[i] = 0; continue; }
      cloud.x[i] = ox + dx * h.d; cloud.y[i] = oy + dy * h.d;
      cloud.kind[i] = h.isObj ? 2 : 1;
    }
    scannedIdx = Math.max(scannedIdx, target);
  }

  // Dots are batched into a few fade levels per colour (one fill per level) to keep it cheap
  const LEVELS = 8;
  const COLORS = [CONFIG.COLORS.orange, CONFIG.COLORS.good, '#C9A27E'];
  const SIZES = [5, 7, 4];
  const buckets = [];
  for (let k = 0; k < LEVELS * 3; k++) buckets.push([]);
  function drawBuckets(ctx, minAlpha) {
    for (let k = 0; k < buckets.length; k++) {
      const pts = buckets[k];
      if (!pts.length) continue;
      const kind = Math.floor(k / LEVELS);
      const size = SIZES[kind];
      ctx.globalAlpha = Math.max(minAlpha, 1 - (k % LEVELS) / LEVELS);
      ctx.fillStyle = COLORS[kind];
      ctx.beginPath();
      for (let j = 0; j < pts.length; j += 2) ctx.rect(pts[j] - size / 2, pts[j + 1] - size / 2, size, size);
      ctx.fill();
      pts.length = 0;
    }
    ctx.globalAlpha = 1;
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
      ctx.arc(ox, oy, big, wipe.start, sweepTotal);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(view.x - 20, view.y - 20, view.w + 40, view.h + 40);
    }

    const terrain = nearby(World.data.allSolids, ox, oy).concat(nearby(World.data.craters, ox, oy));
    const objs = nearby(objects, ox, oy);
    const R = scanMode ? range() : L.RANGE;

    // Range ring
    ctx.strokeStyle = dust > 0.05 ? `rgba(201,162,126,${0.18 + 0.3 * dust})` : 'rgba(232,105,44,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ox, oy, R, 0, TWO_PI); ctx.stroke();

    if (scanMode) {
      scan(ox, oy, terrain, objs);
      // Points fade with the time since they were measured (one turn of the sweep = oldest)
      const period = TWO_PI / L.SWEEP_SPEED_HARD;
      for (let i = 0; i < N; i++) {
        const kind = cloud.kind[i];
        if (!kind) continue;
        const age = Math.max(0, Math.min(0.999, (clock - cloud.t[i]) / period));
        buckets[(kind - 1) * LEVELS + Math.floor(age * LEVELS)].push(cloud.x[i], cloud.y[i]);
      }
      drawBuckets(ctx, 0.3);
      if (dust > 0.05) drawDust(ctx, ox, oy, R);
    } else {
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TWO_PI;
        const h = cast(ox, oy, Math.cos(a), Math.sin(a), terrain, objs, L.RANGE);
        if (h.d >= L.RANGE) continue;
        const age = ((sweep - a) % TWO_PI + TWO_PI) % TWO_PI;   // 0 = just swept
        const level = Math.min(LEVELS - 1, Math.floor(age / TWO_PI * LEVELS));
        buckets[level + (h.isObj ? LEVELS : 0)].push(ox + Math.cos(a) * h.d, oy + Math.sin(a) * h.d);
      }
      drawBuckets(ctx, 0.18);
    }

    // Sweep line with a fading wedge behind it
    const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, R);
    g.addColorStop(0, 'rgba(60,217,122,0.25)');
    g.addColorStop(1, 'rgba(60,217,122,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, R, sweep - 0.4, sweep);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,217,122,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + Math.cos(sweep) * R, oy + Math.sin(sweep) * R);
    ctx.stroke();

    if (wipe.active) drawWipe(ctx, view, ox, oy);
  }

  // Dust storm: drifting grains around the rover
  function drawDust(ctx, ox, oy, R) {
    ctx.fillStyle = `rgba(201,162,126,${0.08 * dust})`;
    ctx.beginPath(); ctx.arc(ox, oy, R + 200, 0, TWO_PI); ctx.fill();
    ctx.fillStyle = 'rgba(214,180,140,0.5)';
    ctx.beginPath();
    const n = Math.round(90 * dust);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TWO_PI, d = Math.random() * (R + 200);
      ctx.rect(ox + Math.cos(a) * d, oy + Math.sin(a) * d, 3, 3);
    }
    ctx.fill();
  }

  // Long bright scan line across the whole screen + glow while the lights go out
  function drawWipe(ctx, view, ox, oy) {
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

  return {
    toggle, set, setDust, startWipe, update, render,
    get on() { return on; }, get sweep() { return sweep; }, get wiping() { return wipe.active; }, get dust() { return dust; },
  };
})();
