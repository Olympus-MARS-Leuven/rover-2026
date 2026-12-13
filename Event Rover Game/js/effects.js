// Visual polish: wheel tracks, dust behind the wheels, bursts (debris, sparkles, confetti).
const Effects = (() => {
  const E = CONFIG.EFFECTS;
  const R = CONFIG.ROVER;
  let parts = [];     // { x, y, vx, vy, life, max, size, grow, color, alpha, top, rect, rot, spin }
  let tracks = [];    // { x, y, t }
  let trackAcc = 0;
  let dustAcc = 0;
  let clock = 0;

  function reset() {
    parts = [];
    tracks = [];
    trackAcc = 0;
    dustAcc = 0;
  }

  function spawn(p) {
    if (parts.length >= E.MAX_PARTICLES) parts.shift();
    parts.push(p);
  }

  function wheelPositions(r) {
    const c = Math.cos(r.heading), s = Math.sin(r.heading);
    const wx = R.WHEELBASE / 2, wy = R.WIDTH / 2 - 8;
    return [[wx, -wy], [wx, wy], [-wx, -wy], [-wx, wy]].map(([lx, ly]) => [r.x + lx * c - ly * s, r.y + lx * s + ly * c]);
  }

  // Tracks + dust for a moving rover
  function roverTrail(r, dt) {
    const speed = Math.abs(r.v);
    const wheels = wheelPositions(r);

    trackAcc += speed * dt;
    while (trackAcc > E.TRACK_SPACING) {
      trackAcc -= E.TRACK_SPACING;
      for (const [x, y] of wheels) tracks.push({ x, y, t: clock });
    }
    if (tracks.length > E.MAX_TRACKS) tracks.splice(0, tracks.length - E.MAX_TRACKS);

    if (speed < 30) return;
    const terrainK = r.terrain === 'sand' ? 2.2 : (r.terrain === 'crater' ? 1.6 : 1);
    dustAcc += E.DUST_RATE * Math.min(1, speed / R.MAX_SPEED) * terrainK * dt;
    const color = r.terrain === 'sand' ? '#D9A06C' : '#A8603C';
    while (dustAcc >= 1) {
      dustAcc -= 1;
      const [x, y] = wheels[Math.floor(Math.random() * 4)];
      spawn({
        x, y,
        vx: -r.vx * 0.15 + (Math.random() - 0.5) * 40,
        vy: -r.vy * 0.15 + (Math.random() - 0.5) * 40,
        life: 0.9, max: 0.9, size: 5 + Math.random() * 5, grow: 18,
        color, alpha: 0.45,
      });
    }
  }

  // Burst of particles: kind 'debris' | 'sparkle' | 'confetti'
  function burst(x, y, kind, colors, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (kind === 'confetti' ? 180 : 120) * (0.4 + Math.random());
      const life = kind === 'confetti' ? 1.4 : 0.7;
      spawn({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life, max: life,
        size: kind === 'debris' ? 3 + Math.random() * 3 : 4 + Math.random() * 4,
        grow: 0,
        color: colors[i % colors.length], alpha: 1,
        top: kind !== 'debris', rect: kind === 'confetti',
        rot: Math.random() * 6, spin: (Math.random() - 0.5) * 12,
      });
    }
  }

  function update(dt) {
    clock += dt;
    for (const p of parts) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.exp(-2.5 * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.size += p.grow * dt;
      p.life -= dt;
      if (p.rot != null) p.rot += p.spin * dt;
    }
    parts = parts.filter((p) => p.life > 0);
    while (tracks.length && clock - tracks[0].t > E.TRACK_LIFE) tracks.shift();
  }

  // Under everything except the ground
  function renderTracks(ctx, view) {
    ctx.fillStyle = 'rgb(45,18,8)';
    for (const tr of tracks) {
      if (tr.x < view.x - 10 || tr.y < view.y - 10 || tr.x > view.x + view.w + 10 || tr.y > view.y + view.h + 10) continue;
      ctx.globalAlpha = 0.28 * (1 - (clock - tr.t) / E.TRACK_LIFE);
      ctx.fillRect(tr.x - 3, tr.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
  }

  // top = false: dust under the rover; top = true: sparkles/confetti above everything
  function render(ctx, top) {
    for (const p of parts) {
      if (!!p.top !== top) continue;
      ctx.globalAlpha = p.alpha * Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      if (p.rect) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  return { reset, roverTrail, burst, update, renderTracks, render };
})();
