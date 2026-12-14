// Pegasus: 4-wheel steering, crab mode, terrain effects, collisions, drawing.
//
// Kinematics: a bicycle model with both axles steered.
//   front wheels at angle af, rear at ar (relative to the chassis)
//   slip angle  beta  = atan((tan af + tan ar) / 2)
//   yaw rate    omega = v * cos(beta) * (tan af - tan ar) / wheelbase
// 4-wheel steering (ar = -af) turns on the spot-ish; crab (af = ar) slides without rotating.
const Rover = (() => {
  const R = CONFIG.ROVER;
  const DEG = Math.PI / 180;
  const TAN_LIMIT = 89 * DEG;

  const s = {
    x: 0, y: 0, heading: 0,
    v: 0,            // signed speed along the travel direction
    vx: 0, vy: 0,    // world velocity
    af: 0, ar: 0,    // current front / rear wheel angles
    crabbing: false,
    terrain: 'ground',
    odo: 0,          // distance travelled, animates the treads
    speedFactor: 1,  // battery low power mode slow-down
    battery: 100,    // %
    integrity: 100,  // % (damage from rocks and craters)
    damaged: false,  // limping below DAMAGED_BELOW
    lowPower: false,
    charging: false,
    pad: null,       // solar pad the rover stands on
  };

  function reset(spawn) {
    s.x = spawn.x; s.y = spawn.y; s.heading = spawn.heading;
    s.v = 0; s.vx = 0; s.vy = 0; s.af = 0; s.ar = 0;
    s.crabbing = false; s.terrain = 'ground'; s.odo = 0; s.speedFactor = 1;
    s.battery = CONFIG.BATTERY.START; s.integrity = 100; s.damaged = false; s.lowPower = false; s.charging = false; s.pad = null;
  }

  // ---------- battery (BMS-like) ----------
  function padUnder() {
    return World.data.pads.find((p) =>
      Math.abs(s.x - p.x) < p.w / 2 + 10 && Math.abs(s.y - p.y) < p.h / 2 + 10) || null;
  }

  function updateBattery(dt, armMoving) {
    const B = CONFIG.BATTERY;
    s.pad = padUnder();
    s.charging = !!s.pad && Math.abs(s.v) < B.CHARGE_MAX_SPEED && s.battery < 100;
    if (s.charging) {
      s.battery = Math.min(100, s.battery + B.CHARGE_RATE * dt);
    } else {
      const drain = B.DRAIN_IDLE + B.DRAIN_DRIVE * Math.min(1, Math.abs(s.v) / R.MAX_SPEED) +
        (armMoving ? B.DRAIN_ARM : 0);
      s.battery = Math.max(0, s.battery - drain * dt);
    }
    if (s.battery <= 0) s.lowPower = true;
    else if (s.battery >= B.LOW_POWER_EXIT) s.lowPower = false;
    s.damaged = s.integrity < R.DAMAGED_BELOW;
    s.speedFactor = (s.lowPower ? B.LOW_POWER_FACTOR : 1) * (s.damaged ? R.DAMAGED_SPEED : 1);
  }

  function voltage() {
    const B = CONFIG.BATTERY;
    return B.V_EMPTY + (B.V_FULL - B.V_EMPTY) * s.battery / 100;
  }

  function approach(cur, target, maxDelta) {
    if (cur < target) return Math.min(target, cur + maxDelta);
    return Math.max(target, cur - maxDelta);
  }

  // Wheel angle and speed targets from the controls
  function targets(c, maxSpeed) {
    if (c.crab !== 0) {
      // Crab: desired velocity in the rover frame (forward, lateral)
      const fwd = c.throttle, lat = c.crab * R.CRAB_SPEED_FACTOR;
      const mag = Math.min(1, Math.hypot(fwd, lat));
      const maxA = R.MAX_CRAB_DEG * DEG;
      let angle, sign;
      if (fwd >= 0) { angle = Math.atan2(lat, fwd); sign = 1; }
      else { angle = Math.atan2(-lat, -fwd); sign = -1; }
      angle = Math.max(-maxA, Math.min(maxA, angle));
      return { tf: angle, tr: angle, speed: sign * mag * maxSpeed, crab: true };
    }
    const frac = Math.min(1, Math.abs(s.v) / R.MAX_SPEED);
    const maxSteer = (R.MAX_STEER_DEG + (R.MAX_STEER_FAST_DEG - R.MAX_STEER_DEG) * frac) * DEG;
    const delta = c.steer * maxSteer;
    const speed = c.throttle * maxSpeed * (c.throttle < 0 ? R.REVERSE_FACTOR : 1);
    return { tf: delta, tr: -delta, speed, crab: false };
  }

  function damage(amount, hooks) {
    amount *= hooks.damageFactor || 1;
    if (amount < 0.5) return;
    s.integrity = Math.max(0, s.integrity - amount);
    if (hooks.damage) hooks.damage(amount);
  }

  // hooks: { holding, shake(amount), bump?(k, x, y), damage?(amount) }
  function update(dt, c, hooks) {
    const prevTerrain = s.terrain;
    s.terrain = World.terrainAt(s.x, s.y);
    if (s.terrain === 'crater' && prevTerrain !== 'crater') {
      damage(R.CRATER_DAMAGE * Math.min(1, Math.abs(s.v) / R.MAX_SPEED), hooks);
    }
    let maxSpeed = R.MAX_SPEED * s.speedFactor;
    if (s.terrain === 'sand') maxSpeed *= R.SAND_FACTOR;
    if (s.terrain === 'crater') maxSpeed *= R.CRATER_FACTOR;
    if (hooks.holding) maxSpeed *= R.HOLD_FACTOR;

    const tg = targets(c, maxSpeed);
    s.crabbing = tg.crab;

    // Wheels rotate towards their target angles at a limited rate
    const turn = R.WHEEL_TURN_RATE * dt;
    s.af = approach(s.af, tg.tf, turn);
    s.ar = approach(s.ar, tg.tr, turn);

    // Don't push hard until the wheels point the right way
    const align = Math.max(0, Math.min(Math.cos(s.af - tg.tf), Math.cos(s.ar - tg.tr)));
    const targetSpeed = tg.speed * align * align;

    let rate;
    if (targetSpeed === 0) rate = R.COAST;
    else if (s.v !== 0 && Math.sign(targetSpeed) !== Math.sign(s.v)) rate = R.BRAKE;
    else if (Math.abs(targetSpeed) < Math.abs(s.v)) rate = R.BRAKE;
    else rate = R.ACCEL;
    s.v = approach(s.v, targetSpeed, rate * dt);

    // Kinematics
    const tf = Math.tan(Math.max(-TAN_LIMIT, Math.min(TAN_LIMIT, s.af)));
    const tr = Math.tan(Math.max(-TAN_LIMIT, Math.min(TAN_LIMIT, s.ar)));
    const beta = Math.atan((tf + tr) / 2);
    const omega = s.v * Math.cos(beta) * (tf - tr) / R.WHEELBASE;
    s.heading += omega * dt;
    const dir = s.heading + beta;
    s.vx = s.v * Math.cos(dir);
    s.vy = s.v * Math.sin(dir);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.odo += s.v * dt;

    if (s.terrain === 'crater' && Math.abs(s.v) > 30) {
      hooks.shake(R.CRATER_SHAKE * Math.min(1, Math.abs(s.v) / 80));
    }

    collide(hooks);
  }

  function collide(hooks) {
    const fx = Math.cos(s.heading), fy = Math.sin(s.heading);
    let bumped = 0;
    for (const off of [R.COLLIDE_OFFSET, -R.COLLIDE_OFFSET]) {
      for (const o of World.data.allSolids) {
        const cx = s.x + fx * off, cy = s.y + fy * off;
        const dx = cx - o.x, dy = cy - o.y;
        const minD = o.r + R.COLLIDE_RADIUS;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD) continue;
        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d, ny = dy / d;
        s.x += nx * (minD - d);
        s.y += ny * (minD - d);
        const vn = s.vx * nx + s.vy * ny;
        if (vn < -20) bumped = Math.max(bumped, -vn);
      }
    }

    // World border
    const e = CONFIG.WORLD.EDGE;
    const bx = Math.max(e, Math.min(World.W - e, s.x));
    const by = Math.max(e, Math.min(World.H - e, s.y));
    if (bx !== s.x || by !== s.y) {
      const nx = bx - s.x, ny = by - s.y;
      if (s.vx * nx + s.vy * ny < -20) bumped = Math.max(bumped, Math.abs(s.v));
      s.x = bx; s.y = by;
    }

    if (bumped > 0) {
      const k = Math.min(1, bumped / R.MAX_SPEED + 0.3);
      const dir = s.v >= 0 ? 1 : -1;
      s.v = -s.v * R.BOUNCE;
      hooks.shake(R.BUMP_SHAKE * k);
      damage(R.BUMP_DAMAGE * Math.min(1, bumped / R.MAX_SPEED), hooks);
      if (hooks.bump) hooks.bump(k, s.x + fx * 60 * dir, s.y + fy * 60 * dir);
    }
  }

  // Arm base position in world coordinates
  function armMount() {
    return {
      x: s.x + Math.cos(s.heading) * CONFIG.ARM.MOUNT_X,
      y: s.y + Math.sin(s.heading) * CONFIG.ARM.MOUNT_X,
    };
  }

  // ---------- drawing ----------
  function drawWheel(ctx, wx, wy, angle) {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(angle);
    ctx.fillStyle = '#161616';
    Render.roundRect(-16, -9, 32, 18, 4);
    ctx.fill();
    // Treads scroll with the distance travelled
    ctx.strokeStyle = '#3A3A3A';
    ctx.lineWidth = 2;
    const off = ((s.odo % 7) + 7) % 7;
    ctx.beginPath();
    for (let tx = -16 + off; tx < 16; tx += 7) {
      ctx.moveTo(tx, -9); ctx.lineTo(tx, 9);
    }
    ctx.stroke();
    ctx.fillStyle = '#6A6A70';
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }

  // p: any pose { x, y, heading, af, ar } (default: the rover itself; briefings draw a mini one)
  function draw(ctx, p = s) {
    const C = CONFIG.COLORS;
    const hl = R.LENGTH / 2, hw = R.WIDTH / 2;
    const wx = R.WHEELBASE / 2, wy = hw - 8;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.heading);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    Render.roundRect(-hl + 8, -hw + 10, R.LENGTH, R.WIDTH, 12);
    ctx.fill();

    // Suspension arms to the wheels
    ctx.strokeStyle = '#55555B';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-wx, -wy); ctx.lineTo(wx, -wy);
    ctx.moveTo(-wx, wy); ctx.lineTo(wx, wy);
    ctx.stroke();

    drawWheel(ctx, wx, -wy, p.af || 0);
    drawWheel(ctx, wx, wy, p.af || 0);
    drawWheel(ctx, -wx, -wy, p.ar || 0);
    drawWheel(ctx, -wx, wy, p.ar || 0);

    // Chassis
    ctx.fillStyle = '#2D2D32';
    Render.roundRect(-48, -27, 96, 54, 8);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Solar panel on the back deck
    ctx.fillStyle = '#1D3A6B';
    ctx.fillRect(-44, -22, 42, 44);
    ctx.strokeStyle = 'rgba(160,190,230,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 3; i++) { ctx.moveTo(-44 + i * 14, -22); ctx.lineTo(-44 + i * 14, 22); }
    for (let j = 1; j < 4; j++) { ctx.moveTo(-44, -22 + j * 11); ctx.lineTo(-2, -22 + j * 11); }
    ctx.stroke();

    // Electronics box
    ctx.fillStyle = '#44444A';
    ctx.fillRect(4, -18, 30, 36);

    // Orange accents
    ctx.fillStyle = C.orange;
    ctx.fillRect(-48, -27, 96, 5);
    ctx.fillRect(-48, 22, 96, 5);
    ctx.fillRect(42, -22, 6, 44);

    // Mast + camera (front-left)
    ctx.fillStyle = '#DADADF';
    ctx.beginPath(); ctx.arc(28, -15, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.fillRect(32, -19, 7, 8);
    ctx.fillStyle = '#4FC3F7';
    ctx.fillRect(37, -17, 2, 4);

    ctx.restore();
  }

  return { state: s, reset, update, updateBattery, voltage, draw, armMount };
})();
