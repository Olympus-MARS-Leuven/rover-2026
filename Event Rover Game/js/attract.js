// Attract mode: an AI-driven Pegasus roams a fresh map, visits waypoints, the lander and
// solar pads, waves its arm and shows the lidar now and then. Screens.ATTRACT draws the
// leaderboard and "Press X to play" over it.
const Attract = (() => {
  const AC = CONFIG.ATTRACT;
  const ai = {
    target: null,
    phase: 'drive',    // 'drive' | 'work' | 'unstick'
    phaseTime: 0,
    stuckTime: 0,
    unstickSteer: 1,
    visits: 0,
    lidarTimer: 0,
    time: 0,
  };
  const noShake = { holding: false, shake() {} };

  function pickTarget() {
    const r = Rover.state;
    ai.visits++;
    if (ai.visits % 4 === 0) return { x: World.data.zone.x, y: World.data.zone.y, radius: 90 };
    if (ai.visits % 4 === 2 && World.data.pads.length) {
      const p = World.data.pads[Math.floor(Math.random() * World.data.pads.length)];
      return { x: p.x, y: p.y, radius: 50 };
    }
    // Stay in the middle of the map so the camera never stops at an edge
    // (the rover would end up behind the leaderboard panel)
    const mx = CONFIG.DESIGN_W / 2 + 150, my = CONFIG.DESIGN_H / 2 + 150;
    let p = null;
    for (let i = 0; i < 30; i++) {
      p = World.randomSpot(r.x, r.y, 500, 1200, 100);
      if (p.x > mx && p.x < World.W - mx && p.y > my && p.y < World.H - my) break;
    }
    return { x: p.x, y: p.y, radius: 130 };
  }

  function enter() {
    World.generate((Math.random() * 0x7fffffff) | 0);
    Rover.reset(World.data.spawn);
    Arm.reset();
    Effects.reset();
    Lidar.set(false);
    Camera.snap(Rover.state);
    ai.visits = 0;
    ai.target = pickTarget();
    ai.phase = 'drive';
    ai.phaseTime = 0;
    ai.stuckTime = 0;
    ai.lidarTimer = 0;
    ai.time = 0;
  }

  function wrap(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // Fake controls for the rover and arm
  function think(dt) {
    const r = Rover.state;
    const ctl = { throttle: 0, steer: 0, crab: 0, armX: 0, armY: 0 };
    ai.phaseTime += dt;

    if (ai.phase === 'work') {
      // Stand still, sweep the arm around, a little crab shuffle
      ctl.armX = Math.sin(ai.time * 2.2) * 0.8;
      ctl.armY = Math.cos(ai.time * 1.4) * 0.6;
      if (ai.phaseTime > 1.2 && ai.phaseTime < 2.0) ctl.crab = ai.visits % 2 ? 1 : -1;
      if (ai.phaseTime > 3.2) { ai.phase = 'drive'; ai.phaseTime = 0; ai.target = pickTarget(); }
      return ctl;
    }

    if (ai.phase === 'unstick') {
      ctl.throttle = -0.7;
      ctl.steer = ai.unstickSteer;
      if (ai.phaseTime > 1.0) { ai.phase = 'drive'; ai.phaseTime = 0; ai.stuckTime = 0; }
      return ctl;
    }

    // Drive towards the target
    const dx = ai.target.x - r.x, dy = ai.target.y - r.y;
    const d = Math.hypot(dx, dy);
    if (d < ai.target.radius) { ai.phase = 'work'; ai.phaseTime = 0; return ctl; }
    const err = wrap(Math.atan2(dy, dx) - r.heading);
    ctl.steer = Math.max(-1, Math.min(1, err * 2));

    // Steer around solids just ahead
    const fx = Math.cos(r.heading), fy = Math.sin(r.heading);
    let closest = Infinity;
    for (const o of World.data.allSolids) {
      const rx = o.x - r.x, ry = o.y - r.y;
      const ahead = rx * fx + ry * fy;
      const lat = -rx * fy + ry * fx;   // > 0: obstacle on the right
      if (ahead > 0 && ahead < 280 && Math.abs(lat) < o.r + 75 && ahead < closest) {
        closest = ahead;
        ctl.steer = lat > 0 ? -1 : 1;
      }
    }

    ctl.throttle = Math.abs(err) > 1.2 ? 0.4 : (d > 300 ? 0.8 : 0.45);

    // Stuck detection
    if (Math.abs(r.v) < 20) ai.stuckTime += dt; else ai.stuckTime = 0;
    if (ai.stuckTime > AC.STUCK_TIME) {
      ai.phase = 'unstick';
      ai.phaseTime = 0;
      ai.unstickSteer = Math.random() < 0.5 ? -1 : 1;
    }
    return ctl;
  }

  function update(dt) {
    ai.time += dt;
    const ctl = think(dt);
    Rover.update(dt, ctl, noShake);
    Arm.update(dt, ctl, Rover.state, []);

    // Lidar demo every so often
    ai.lidarTimer += dt;
    const cycle = ai.lidarTimer % AC.LIDAR_EVERY;
    Lidar.set(cycle > AC.LIDAR_EVERY - AC.LIDAR_FOR);
    Lidar.update(dt);
    Effects.roverTrail(Rover.state, dt);
    Effects.update(dt);
    Camera.update(dt, Rover.state);
  }

  function renderScene(time) {
    const ctx = Render.ctx;
    const view = Camera.view();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, CONFIG.DESIGN_W, CONFIG.DESIGN_H);
    Camera.apply(ctx);
    World.renderGround(ctx, view);
    Effects.renderTracks(ctx, view);
    World.renderObjects(ctx, view, time, null);
    Effects.render(ctx, false);
    Lidar.render(ctx, view, Rover.state, []);
    Rover.draw(ctx);
    Arm.draw(ctx, Rover.state, time, null);
    Effects.render(ctx, true);
    ctx.restore();
  }

  function leave() { Lidar.set(false); }

  return { enter, update, renderScene, leave };
})();
