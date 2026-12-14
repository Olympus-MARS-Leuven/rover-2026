// Looping mini animations for the mission briefing cards: a small rover shows the mission in ~6 s,
// so players get it at a glance instead of reading. Scene units are 1000 × 300, scaled into the card.
// Each scene has keyframes (rover pose + gripper), events (X presses, pop-ups) and 3 step start times
// that light up the matching caption under the animation.
const BriefAnim = (() => {
  const C = CONFIG.COLORS;
  const A = CONFIG.ARM;
  const LOOP = 6.5;
  const SW = 1000, SH = 300;
  const REST = A.MOUNT_X + A.REST_X;   // gripper distance in front of the rover centre
  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  const lerp = (a, b, k) => a + (b - a) * k;
  const within = (t, a, b) => t >= a && t < b;

  // ---------- keyframes ----------
  // { t, x, y, h, g: [gx, gy] (rover frame) | w: [wx, wy] (scene) }. Missing values repeat the previous key.
  function prep(keys) {
    let last = null;
    for (const k of keys) {
      if (k.x == null) Object.assign(k, { x: last.x, y: last.y, h: last.h });
      if (k.w) {
        const dx = k.w[0] - k.x, dy = k.w[1] - k.y, c = Math.cos(k.h), s = Math.sin(k.h);
        k.g = [dx * c + dy * s, -dx * s + dy * c];
      }
      if (!k.g) k.g = last ? last.g.slice() : [REST, 0];
      last = k;
    }
    return keys;
  }

  function pose(keys, t) {
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
    const k = b === a ? 0 : ease((t - a.t) / (b.t - a.t));
    const p = {
      x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), heading: lerp(a.h, b.h, k),
      gx: lerp(a.g[0], b.g[0], k), gy: lerp(a.g[1], b.g[1], k),
    };
    const moving = k > 0 && k < 1;
    p.af = moving ? clamp((b.h - a.h) * 1.5, -0.5, 0.5) : 0;
    p.ar = -p.af;
    const c = Math.cos(p.heading), s = Math.sin(p.heading);
    p.wx = p.x + p.gx * c - p.gy * s;
    p.wy = p.y + p.gx * s + p.gy * c;
    p.mx = p.x + A.MOUNT_X * c;
    p.my = p.y + A.MOUNT_X * s;
    return p;
  }

  // ---------- drawing helpers ----------
  function ground(ctx) {
    const g = ctx.createLinearGradient(0, 0, SW, SH);
    g.addColorStop(0, '#9C5634');
    g.addColorStop(1, '#7E4127');
    ctx.fillStyle = g;
    Render.roundRect(0, 0, SW, SH, 18);
    ctx.fill();
    // A few fixed pebbles and sand patches
    ctx.fillStyle = 'rgba(214,150,100,0.18)';
    for (const [x, y, r] of [[160, 60, 70], [520, 250, 90], [900, 40, 60]]) {
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.55, 0.3, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(60,30,20,0.45)';
    for (let i = 0; i < 40; i++) {
      const x = (i * 263) % SW, y = (i * 151 + 37) % SH;
      ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, TAU); ctx.fill();
    }
  }

  // 2-segment arm from the mount to the gripper target (simple IK, elbow to the left)
  function arm(ctx, p, holding) {
    const L1 = A.SEG1, L2 = A.SEG2;
    const dx = p.wx - p.mx, dy = p.wy - p.my;
    const d = clamp(Math.hypot(dx, dy), 30, L1 + L2 - 1);
    const base = Math.atan2(dy, dx);
    const a1 = base - Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const ex = p.mx + Math.cos(a1) * L1, ey = p.my + Math.sin(a1) * L1;
    const gx = p.mx + Math.cos(base) * d, gy = p.my + Math.sin(base) * d;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 14;
    ctx.beginPath(); ctx.moveTo(p.mx + 8, p.my + 10); ctx.lineTo(ex + 8, ey + 10); ctx.lineTo(gx + 8, gy + 10); ctx.stroke();
    for (const [x0, y0, x1, y1, w] of [[p.mx, p.my, ex, ey, 15], [ex, ey, gx, gy, 12]]) {
      ctx.strokeStyle = '#1E1E22'; ctx.lineWidth = w + 4;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = '#B9B9C0'; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.fillStyle = C.orange;
    ctx.beginPath(); ctx.arc(p.mx, p.my, 12, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3A3A40';
    ctx.beginPath(); ctx.arc(ex, ey, 9, 0, TAU); ctx.fill();
    // Gripper
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(Math.atan2(gy - ey, gx - ex));
    const spread = holding ? 19 : 17;
    ctx.fillStyle = holding ? C.orange : '#D0D0D6';
    ctx.fillRect(-12, -spread - 4, 8, spread * 2 + 8);
    ctx.fillRect(-6, -spread - 4, 22, 6);
    ctx.fillRect(-6, spread - 2, 22, 6);
    ctx.restore();
  }

  // Big X button that pops when the player should press it
  function xButton(ctx, x, y, r, alpha = 1) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(x + 2, y + 3, r, 0, TAU); ctx.fill();
    ctx.fillStyle = C.orange;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(3, r * 0.2);
    const k = r * 0.42;
    ctx.beginPath(); ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k); ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k); ctx.stroke();
    ctx.restore();
  }
  function press(ctx, t, t0, x, y) {
    if (!within(t, t0 - 0.35, t0 + 0.5)) return;
    const k = (t - t0 + 0.35) / 0.85;
    const pop = t < t0 ? 1 + 0.15 * Math.sin(t * 30) : 1.25 - 0.25 * ease((t - t0) / 0.5);
    xButton(ctx, x, y - 70, 26 * pop, 1 - Math.max(0, k - 0.8) * 5);
    if (t >= t0) {
      ctx.strokeStyle = `rgba(255,255,255,${1 - (t - t0) / 0.5})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, 20 + (t - t0) * 90, 0, TAU); ctx.stroke();
    }
  }
  function popup(ctx, t, t0, x, y, text) {
    if (t < t0) return;
    const k = Math.min(1, (t - t0) / 1.2);
    Render.text(text, x, y - 30 - k * 40, { size: 40, weight: '900', color: C.good, alpha: 1 - Math.max(0, k - 0.7) / 0.3 });
  }
  function check(ctx, x, y, r) {
    ctx.fillStyle = C.good;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = r * 0.25;
    ctx.beginPath(); ctx.moveTo(x - r * 0.45, y); ctx.lineTo(x - r * 0.1, y + r * 0.35); ctx.lineTo(x + r * 0.5, y - r * 0.35); ctx.stroke();
  }
  function cross(ctx, x, y, r, time) {
    ctx.strokeStyle = C.bad;
    ctx.lineWidth = 6;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 6);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r * 0.7, y - r * 0.7); ctx.lineTo(x + r * 0.7, y + r * 0.7); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  function trail(ctx, pts, time) {
    ctx.save();
    ctx.setLineDash([10, 12]);
    ctx.lineDashOffset = -time * 40;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.restore();
  }
  const item = (ctx, it, time) => Missions.drawItem(ctx, it, time);
  const sample = (x, y, extra) => Object.assign({ type: 'sample', x, y, r: 16, color: '#B36BFF', seed: 1.3 }, extra);
  const fuse = (x, y, color, blown) => ({ type: 'fuse', x, y, color, blown, angle: 0 });

  function lander(ctx, x, y) {
    ctx.strokeStyle = '#55555B';
    ctx.lineWidth = 6;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 62, y + Math.sin(a) * 62); ctx.stroke();
    }
    ctx.fillStyle = '#C9A44A';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + Math.PI / 8;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * 46, y + Math.sin(a) * 46);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#E8E8EE';
    ctx.beginPath(); ctx.arc(x, y, 24, 0, TAU); ctx.fill();
    ctx.strokeStyle = C.orange; ctx.lineWidth = 4; ctx.stroke();
  }
  function dashedCircle(ctx, x, y, r, color, time) {
    ctx.save();
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -time * 20;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // ---------- scenes ----------
  const SCENES = {
    // 1 drive to the sample, 2 grab it, 3 drop it in the zone
    sample: {
      steps: [0, 1.9, 4.0],
      keys: prep([
        { t: 0, x: 110, y: 215, h: -0.25 },
        { t: 1.8, x: 300, y: 150, h: -0.12 },
        { t: 2.1 },
        { t: 2.7, w: [470, 128] },
        { t: 3.1 },
        { t: 3.6, g: [REST, 0] },
        { t: 5.0, x: 600, y: 150, h: 0 },
        { t: 5.3, w: [765, 150] },
        { t: LOOP },
      ]),
      draw(ctx, t, p, time) {
        trail(ctx, [[110, 215], [300, 150], [600, 150]], time);
        dashedCircle(ctx, 765, 150, 58, C.orange, time);
        lander(ctx, 895, 150);
        const held = within(t, 2.85, 5.4);
        if (t < 2.85) item(ctx, sample(470, 128), time);
        if (t >= 5.4) item(ctx, sample(765, 150, { delivered: true }), time);
        Rover.draw(ctx, p);
        if (held) item(ctx, sample(p.wx, p.wy, { held: true }), time);
        arm(ctx, p, held);
        press(ctx, t, 2.8, p.wx, p.wy);
        press(ctx, t, 5.35, p.wx, p.wy);
        popup(ctx, t, 5.45, 765, 150, '+100');
      },
    },

    // 1 drive into the search area, 2 follow the signal, 3 drop where it is strongest
    probe: {
      steps: [0, 1.6, 4.3],
      keys: prep([
        { t: 0, x: 130, y: 170, h: -0.05 },
        { t: 1.6, x: 400, y: 150, h: 0 },
        { t: 2.6, x: 470, y: 105, h: -0.15 },
        { t: 3.4, x: 455, y: 160, h: 0.1 },
        { t: 4.3, x: 534, y: 120, h: 0 },
        { t: LOOP },
      ]),
      draw(ctx, t, p, time) {
        const AX = 640, AY = 150, AR = 125, SX = 690, SY = 120;
        dashedCircle(ctx, AX, AY, AR, '#FFD23F', time);
        const dropped = t >= 4.7;
        // Signal strength: only inside the area, stronger closer to the hidden spot
        const inArea = Math.hypot(p.wx - AX, p.wy - AY) < AR;
        const sig = dropped ? 1 : inArea ? clamp(1 - Math.hypot(p.wx - SX, p.wy - SY) / 200, 0.05, 1) : 0;
        Rover.draw(ctx, p);
        if (!dropped) {
          if (sig > 0) {
            const period = 0.9 - 0.7 * sig;
            const ph = (time % period) / period;
            ctx.strokeStyle = `rgba(255,210,63,${1 - ph})`;
            ctx.lineWidth = 4;
            ctx.beginPath(); ctx.arc(p.wx, p.wy, 18 + ph * 50, 0, TAU); ctx.stroke();
          }
          item(ctx, { type: 'probe', x: p.wx, y: p.wy, r: 14 }, time);
        } else {
          item(ctx, { type: 'probe', x: SX, y: SY, r: 14 }, time);
          ctx.strokeStyle = C.good;
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(SX, SY, 30 + Math.sin(time * 8) * 4, 0, TAU); ctx.stroke();
        }
        arm(ctx, p, !dropped);
        press(ctx, t, 4.65, p.wx, p.wy);
        popup(ctx, t, 4.8, SX, SY - 20, '+250');
        // SIGNAL meter in the corner
        Render.panel(24, 22, 300, 64, { border: C.good, radius: 10 });
        Render.text(t2('signal'), 44, 54, { size: 24, weight: '800', color: C.good, align: 'left' });
        const lit = Math.round(sig * 10);
        for (let i = 0; i < 10; i++) {
          const k = i / 9;
          ctx.fillStyle = i < lit ? `hsl(${120 * k}, 80%, 55%)` : '#2A2A2E';
          const h = 12 + 26 * k;
          ctx.fillRect(160 + i * 15, 76 - h, 11, h);
        }
      },
    },

    // 1 drive into the gate, 2 stop facing the arrows, 3 hold still while the camera reads the marker
    nav: {
      steps: [0, 2.0, 2.9],
      keys: prep([
        { t: 0, x: 120, y: 195, h: -0.12, g: [100, 0] },
        { t: 1.2, x: 380, y: 155, h: 0 },
        { t: 2.2, x: 600, y: 150, h: 0 },
        { t: LOOP },
      ]),
      draw(ctx, t, p, time) {
        const GX = 600, GY = 150, BX = 745;
        // Scan box + chevrons
        ctx.save();
        ctx.setLineDash([12, 10]);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 3;
        ctx.strokeRect(GX - 75, GY - 75, 150, 150);
        ctx.restore();
        for (let i = 0; i < 3; i++) {
          const x = 400 + i * 40;
          ctx.strokeStyle = `rgba(232,105,44,${0.4 + 0.6 * ((Math.floor(time * 4) - i) % 3 === 0 ? 1 : 0.3)})`;
          ctx.lineWidth = 8;
          ctx.beginPath(); ctx.moveTo(x, GY - 26); ctx.lineTo(x + 22, GY); ctx.lineTo(x, GY + 26); ctx.stroke();
        }
        // Posts with the gate number
        for (const py of [GY - 105, GY + 105]) {
          ctx.fillStyle = '#1E1E22';
          ctx.beginPath(); ctx.arc(GX, py, 16, 0, TAU); ctx.fill();
          ctx.strokeStyle = C.orange; ctx.lineWidth = 5; ctx.stroke();
        }
        ctx.fillStyle = C.orange;
        ctx.beginPath(); ctx.arc(GX + 34, GY - 118, 17, 0, TAU); ctx.fill();
        Render.text('1', GX + 34, GY - 116, { size: 24, weight: '900', color: '#fff' });
        // Marker board
        Missions.drawAruco(ctx, BX, GY, 64, Missions.arucoPattern(23));

        const scan = clamp((t - 2.9) / 1.7, 0, 1);
        if (scan > 0) {
          // Camera view cone from the mast to the board
          const c = Math.cos(p.heading), s = Math.sin(p.heading);
          const cx = p.x + 32 * c + 15 * s, cy = p.y + 32 * s - 15 * c;
          ctx.fillStyle = 'rgba(60,217,122,0.18)';
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(BX - 4, GY - 48); ctx.lineTo(BX - 4, GY + 48); ctx.closePath(); ctx.fill();
        }
        Rover.draw(ctx, p);   // arm stays folded (not used here)
        // STOP sign while the rover brakes
        if (within(t, 1.9, 2.9)) {
          const k = 1 + 0.1 * Math.sin(time * 14);
          ctx.save();
          ctx.translate(GX - 150, GY - 95);
          ctx.scale(k, k);
          ctx.fillStyle = C.bad;
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4 + Math.PI / 8;
            ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 40, Math.sin(a) * 40);
          }
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
          Render.text('STOP', 0, 2, { size: 22, weight: '900', color: '#fff' });
          ctx.restore();
        }
        if (scan > 0) {
          // CAMERA bar above the rover, then the green detection box
          Render.panel(24, 22, 320, 64, { border: C.good, radius: 10 });
          Render.text(t2('cameraLock'), 44, 54, { size: 24, weight: '800', color: C.good, align: 'left' });
          for (let i = 0; i < 10; i++) {
            ctx.fillStyle = i < Math.round(scan * 10) ? C.good : '#2A2A2E';
            ctx.fillRect(166 + i * 16, 38, 12, 32);
          }
          if (scan >= 1) {
            ctx.strokeStyle = C.good;
            ctx.lineWidth = 4;
            ctx.strokeRect(BX - 42, GY - 42, 84, 84);
            Render.text('id=23', BX, GY - 58, { size: 20, weight: '800', mono: true, color: C.good });
            check(ctx, BX + 52, GY + 52, 20);
            popup(ctx, t, 4.7, BX, GY - 70, '+100');
          }
        }
      },
    },

    // 1 take a fuse of the right colour (not the burnt one), 2 release it on its slot, 3 press MASTER
    repair: {
      steps: [0, 2.2, 4.3],
      keys: prep([
        { t: 0, x: 140, y: 170, h: -0.3 },
        { t: 1.4, x: 290, y: 100, h: -0.03 },
        { t: 1.6 },
        { t: 1.9, w: [440, 95] },
        { t: 2.3, g: [REST, 0] },
        { t: 3.6, x: 640, y: 130, h: 0 },
        { t: 3.9, w: [830, 130] },
        { t: 4.3, g: [REST, 0] },
        { t: 4.9, x: 650, y: 200, h: 0.2 },
        { t: 5.3, w: [830, 240] },
        { t: 5.7, g: [REST, 0] },
        { t: LOOP },
      ]),
      draw(ctx, t, p, time) {
        const BLUE = '#3A8DFF', YELLOW = '#F5D547', RED = '#E8402C';
        const plugged = t >= 4.0, done = t >= 5.4;
        // Panel: 3 slots + MASTER
        ctx.fillStyle = '#2A2A2E';
        Render.roundRect(770, 34, 120, 236, 10); ctx.fill();
        ctx.strokeStyle = done ? C.good : C.orange; ctx.lineWidth = 4; ctx.stroke();
        for (const [y, col, full] of [[75, YELLOW, true], [130, BLUE, plugged], [185, RED, true]]) {
          ctx.strokeStyle = col; ctx.lineWidth = 4;
          ctx.strokeRect(800, y - 18, 60, 36);
          if (full) item(ctx, { type: 'fuse', x: 830, y, color: col, blown: false, angle: 0, plugged: false, held: true }, time);
        }
        ctx.fillStyle = done ? C.good : C.bad;
        ctx.beginPath(); ctx.arc(830, 240, 20, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
        // Spare fuses: the right one + a burnt one (crossed out)
        const held = within(t, 2.0, 4.0);
        if (t < 2.0) item(ctx, fuse(440, 95, BLUE, false), time);
        item(ctx, fuse(440, 215, BLUE, true), time);
        cross(ctx, 440, 215, 30, time);
        Rover.draw(ctx, p);
        if (held) item(ctx, Object.assign(fuse(p.wx, p.wy, BLUE, false), { held: true }), time);
        arm(ctx, p, held);
        press(ctx, t, 1.95, p.wx, p.wy);
        press(ctx, t, 3.95, p.wx, p.wy);
        press(ctx, t, 5.35, p.wx, p.wy);
        if (plugged) check(ctx, 900, 130, 14);
        if (done) popup(ctx, t, 5.45, 690, 125, '+150');
      },
    },
  };

  // Text from the game strings (t() is the global i18n helper)
  const t2 = (key) => t(key);

  // Which of the 3 steps is playing at time t (0..2)
  function step(key, time) {
    const sc = SCENES[key];
    if (!sc) return 0;
    const tt = time % LOOP;
    let i = 0;
    while (i < sc.steps.length - 1 && tt >= sc.steps[i + 1]) i++;
    return i;
  }

  // Draw the scene for mission key into the box (x, y, w, h), at animation time `time`
  function draw(ctx, key, time, x, y, w, h) {
    const sc = SCENES[key];
    if (!sc) return;
    const tt = time % LOOP;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(w / SW, h / SH);
    ctx.beginPath(); Render.roundRect(0, 0, SW, SH, 18); ctx.clip();
    ground(ctx);
    sc.draw(ctx, tt, pose(sc.keys, tt), time);
    ctx.restore();
  }

  return { draw, step, xButton, LOOP };
})();
