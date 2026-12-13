// Robotic arm: the right stick moves a target inside the reach area; a 2-segment arm
// (inverse kinematics) follows it. Cross grabs / releases items and presses switches.
const Arm = (() => {
  const A = CONFIG.ARM;
  const DEG = Math.PI / 180;

  const s = {
    tx: A.REST_X, ty: 0,     // target, rover-local (x forward, y right), relative to the mount
    gx: A.REST_X, gy: 0,     // gripper, rover-local
    held: null,              // item being carried
    hover: null,             // grabbable item under the gripper
    pressHover: false,       // a switch is under the gripper
    moving: false,           // the player is moving the arm (battery drain)
    flash: 0,                // short visual pulse after grab / release / miss
    flashColor: '#fff',
    world: { bx: 0, by: 0, ex: 0, ey: 0, gx: 0, gy: 0, tx: 0, ty: 0, dir: 0 },
  };

  function reset() {
    s.tx = A.REST_X; s.ty = 0;
    s.gx = A.REST_X; s.gy = 0;
    s.held = null; s.hover = null; s.pressHover = false; s.moving = false; s.flash = 0;
  }

  function clampTarget() {
    let d = Math.hypot(s.tx, s.ty);
    let a = Math.atan2(s.ty, s.tx);
    const maxA = A.MAX_ANGLE_DEG * DEG;
    a = Math.max(-maxA, Math.min(maxA, a));
    d = Math.max(A.MIN_REACH, Math.min(A.REACH, d));
    s.tx = Math.cos(a) * d;
    s.ty = Math.sin(a) * d;
  }

  function updateSimple(dt, c, rover) {
    // Stick moves the target in screen directions; stored rover-local so it rides along
    const h = rover.heading, cos = Math.cos(h), sin = Math.sin(h);
    const dx = c.armX * A.TARGET_SPEED * dt, dy = c.armY * A.TARGET_SPEED * dt;
    s.tx += dx * cos + dy * sin;
    s.ty += -dx * sin + dy * cos;
    clampTarget();
    const k = 1 - Math.exp(-A.FOLLOW_RATE * dt);
    s.gx += (s.tx - s.gx) * k;
    s.gy += (s.ty - s.gy) * k;
    s.moving = c.armX !== 0 || c.armY !== 0;
  }

  // ---------- shared ----------
  function localToWorld(rover, mount, lx, ly) {
    const c = Math.cos(rover.heading), sn = Math.sin(rover.heading);
    return { x: mount.x + lx * c - ly * sn, y: mount.y + lx * sn + ly * c };
  }

  // pressable(x, y): optional check for switches (missions); none in attract mode
  function update(dt, c, rover, items, pressable = () => false) {
    updateSimple(dt, c, rover);

    const mount = Rover.armMount();
    const g = localToWorld(rover, mount, s.gx, s.gy);
    const w = s.world;
    w.bx = mount.x; w.by = mount.y; w.gx = g.x; w.gy = g.y;
    const tg = localToWorld(rover, mount, s.tx, s.ty);
    w.tx = tg.x; w.ty = tg.y;
    solveIK(w);

    if (s.held) { s.held.x = w.gx; s.held.y = w.gy; }

    // What's under the gripper?
    s.hover = null;
    if (!s.held) {
      let best = A.GRAB_RADIUS;
      for (const it of items) {
        if (!it.grabbable || it.held) continue;
        const d = Math.hypot(it.x - w.gx, it.y - w.gy);
        if (d < best) { best = d; s.hover = it; }
      }
    }
    s.pressHover = !s.held && !s.hover && pressable(w.gx, w.gy);

    if (s.flash > 0) s.flash -= dt;
  }

  function solveIK(w) {
    const dx = w.gx - w.bx, dy = w.gy - w.by;
    const d = Math.max(1, Math.min(A.SEG1 + A.SEG2 - 0.01, Math.hypot(dx, dy)));
    const theta = Math.atan2(dy, dx);
    const cosA = (A.SEG1 * A.SEG1 + d * d - A.SEG2 * A.SEG2) / (2 * A.SEG1 * d);
    const a = Math.acos(Math.max(-1, Math.min(1, cosA)));
    const shoulder = theta - a;   // elbow bends to the rover's left
    w.ex = w.bx + Math.cos(shoulder) * A.SEG1;
    w.ey = w.by + Math.sin(shoulder) * A.SEG1;
    w.dir = Math.atan2(w.gy - w.ey, w.gx - w.ex);
  }

  // Cross pressed. Returns 'grab' | 'release' | 'press' | 'miss'
  function action() {
    if (s.held) {
      const item = s.held;
      s.held = null;
      item.held = false;
      item.x = s.world.gx; item.y = s.world.gy;
      pulse('#FFFFFF');
      Missions.onRelease(item);
      return 'release';
    }
    if (s.hover) {
      s.held = s.hover;
      s.held.held = true;
      s.hover = null;
      pulse(CONFIG.COLORS.good);
      Missions.onGrab(s.held);
      return 'grab';
    }
    if (Missions.onPress(s.world.gx, s.world.gy)) {
      pulse(CONFIG.COLORS.orange);
      return 'press';
    }
    pulse(CONFIG.COLORS.bad);
    return 'miss';
  }

  function pulse(color) { s.flash = 0.3; s.flashColor = color; }

  // Give the arm an item directly (the probe)
  function give(item) { s.held = item; item.held = true; }
  function drop() { if (s.held) { s.held.held = false; s.held = null; } }

  // ---------- drawing ----------
  function drawReach(ctx, rover) {
    const mount = Rover.armMount();
    const maxA = A.MAX_ANGLE_DEG * DEG;
    ctx.save();
    ctx.translate(mount.x, mount.y);
    ctx.rotate(rover.heading);
    ctx.beginPath();
    ctx.arc(0, 0, A.REACH, -maxA, maxA);
    ctx.arc(0, 0, A.MIN_REACH, maxA, -maxA, true);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.setLineDash([8, 10]);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawCrosshair(ctx, x, y) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.moveTo(x - 18, y); ctx.lineTo(x - 12, y);
    ctx.moveTo(x + 12, y); ctx.lineTo(x + 18, y);
    ctx.moveTo(x, y - 18); ctx.lineTo(x, y - 12);
    ctx.moveTo(x, y + 12); ctx.lineTo(x, y + 18);
    ctx.stroke();
  }

  function segment(ctx, x0, y0, x1, y1, width) {
    ctx.strokeStyle = '#8E8E96';
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = '#C9C9CF';
    ctx.lineWidth = width * 0.4;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }

  function draw(ctx, rover, time, drawItem) {
    const w = s.world;
    const C = CONFIG.COLORS;

    drawReach(ctx, rover);
    drawCrosshair(ctx, w.tx, w.ty);

    // Hover ring on the item that would be grabbed
    if (s.hover) {
      const pulseR = s.hover.r + 10 + Math.sin(time * 10) * 3;
      ctx.strokeStyle = C.good;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(s.hover.x, s.hover.y, pulseR, 0, Math.PI * 2); ctx.stroke();
    }

    // Shadow
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w.bx + 10, w.by + 12); ctx.lineTo(w.ex + 10, w.ey + 12); ctx.lineTo(w.gx + 10, w.gy + 12);
    ctx.stroke();

    segment(ctx, w.bx, w.by, w.ex, w.ey, 15);
    segment(ctx, w.ex, w.ey, w.gx, w.gy, 12);
    ctx.lineCap = 'butt';

    // Joints
    ctx.fillStyle = C.orange;
    ctx.beginPath(); ctx.arc(w.bx, w.by, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(w.bx, w.by, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3A3A40';
    ctx.beginPath(); ctx.arc(w.ex, w.ey, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Held item sits in the gripper
    if (s.held && drawItem) drawItem(ctx, s.held, time);

    // Gripper: palm + two fingers, colour shows state
    let color = '#D0D0D6';
    if (s.hover || s.pressHover) color = C.good;
    if (s.held) color = C.orange;
    ctx.save();
    ctx.translate(w.gx, w.gy);
    ctx.rotate(w.dir);
    const spread = s.held ? (s.held.r + 3) : 18;
    ctx.fillStyle = color;
    ctx.fillRect(-12, -spread - 4, 8, spread * 2 + 8);           // palm
    ctx.fillRect(-6, -spread - 4, 22, 6);                         // finger 1
    ctx.fillRect(-6, spread - 2, 22, 6);                          // finger 2
    ctx.restore();

    if (s.flash > 0) {
      ctx.strokeStyle = s.flashColor;
      ctx.globalAlpha = s.flash / 0.3;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(w.gx, w.gy, 30 + (0.3 - s.flash) * 120, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  return {
    state: s, reset, update, action, draw, give, drop,
  };
})();
