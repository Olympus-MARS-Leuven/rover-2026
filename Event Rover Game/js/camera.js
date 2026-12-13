// Smooth follow camera with look-ahead, world clamping and screen shake.
const Camera = (() => {
  const K = CONFIG.CAMERA;
  const cam = { x: 0, y: 0, shake: 0, sx: 0, sy: 0 };

  const viewW = () => CONFIG.DESIGN_W / K.ZOOM;
  const viewH = () => CONFIG.DESIGN_H / K.ZOOM;

  function clampToWorld() {
    const hw = viewW() / 2, hh = viewH() / 2;
    cam.x = World.W > hw * 2 ? Math.max(hw, Math.min(World.W - hw, cam.x)) : World.W / 2;
    cam.y = World.H > hh * 2 ? Math.max(hh, Math.min(World.H - hh, cam.y)) : World.H / 2;
  }

  function snap(target) {
    cam.x = target.x;
    cam.y = target.y + K.OFFSET_Y;
    cam.shake = 0;
    clampToWorld();
  }

  function update(dt, target) {
    const tx = target.x + (target.vx || 0) * K.LOOKAHEAD;
    const ty = target.y + K.OFFSET_Y + (target.vy || 0) * K.LOOKAHEAD;
    const k = 1 - Math.exp(-K.FOLLOW_RATE * dt);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    clampToWorld();

    cam.shake *= Math.exp(-K.SHAKE_DECAY * dt);
    if (cam.shake < 0.2) cam.shake = 0;
    cam.sx = (Math.random() * 2 - 1) * cam.shake;
    cam.sy = (Math.random() * 2 - 1) * cam.shake;
  }

  function addShake(amount) {
    cam.shake = Math.min(K.SHAKE_MAX, Math.max(cam.shake, amount));
  }

  // Visible world rectangle
  function view() {
    const w = viewW(), h = viewH();
    return { x: cam.x - w / 2 - cam.sx, y: cam.y - h / 2 - cam.sy, w, h };
  }

  // Set up world coordinates on the context (call ctx.restore() after drawing).
  function apply(ctx) {
    ctx.save();
    ctx.translate(CONFIG.DESIGN_W / 2, CONFIG.DESIGN_H / 2);
    ctx.scale(K.ZOOM, K.ZOOM);
    ctx.translate(-cam.x + cam.sx, -cam.y + cam.sy);
  }

  function worldToScreen(x, y) {
    return {
      x: (x - cam.x + cam.sx) * K.ZOOM + CONFIG.DESIGN_W / 2,
      y: (y - cam.y + cam.sy) * K.ZOOM + CONFIG.DESIGN_H / 2,
    };
  }

  return { snap, update, addShake, view, apply, worldToScreen, state: cam };
})();
