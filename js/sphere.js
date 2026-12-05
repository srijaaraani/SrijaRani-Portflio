/* =========================================================================
   PARTICLE SPHERE BACKGROUND
   A slowly turning sphere of short dashes in soft teal. It glides after
   the cursor (with a calm, delayed "drag"), particles near the pointer get
   gently pushed away, and it fades as you scroll past the hero.
   ========================================================================= */
(function () {
  const canvas = document.getElementById("sphere");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Palettes (teal family). Dark mode uses lighter teals so they read on charcoal.
  const THEMES = {
    light: {
      colors: [[75, 107, 124], [102, 136, 152], [138, 170, 184], [176, 201, 211]],
      grey: [134, 140, 145],
      alpha: [0.063, 0.28], greyAlpha: [0.028, 0.1],
      glow: ["125,156,171", "160,190,203", "200,218,225"],
    },
    dark: {
      colors: [[150, 182, 196], [125, 158, 173], [100, 133, 149], [78, 108, 123]],
      grey: [120, 130, 136],
      alpha: [0.07, 0.3], greyAlpha: [0.03, 0.11],
      glow: ["94,133,152", "70,104,120", "40,60,70"],
    },
  };
  let theme = THEMES[document.documentElement.dataset.theme] || THEMES.light;
  const COLORS = theme.colors;
  const ALPHA_STEPS = 7;

  let W = 0, H = 0, DPR = 1;
  let pts = [];      // sphere points
  let field = [];    // ambient dashes around the page
  let R = 200;
  let base = { x: 0, y: 0 };
  const center = { x: 0, y: 0 };
  const mouse = { x: -9999, y: -9999, tx: 0, ty: 0, active: false };
  let rotY = 0, rotX = -0.35;
  let tiltX = 0, tiltY = 0;
  let t = 0;
  let running = true;
  let narrowDim = 1;
  let followed = false;               // has the sphere started following a mouse?
  const lastFollow = { x: 0, y: 0 };  // where it rests when the pointer leaves // particles are softer on small screens so text stays readable

  // Pre-built colour strings per (colour, alpha) bucket; rebuilt when the theme changes
  const styles = [];
  const greyStyles = [];
  function buildStyles() {
    for (let c = 0; c < theme.colors.length; c++) {
      styles[c] = [];
      for (let a = 0; a < ALPHA_STEPS; a++) {
        const alpha = theme.alpha[0] + (a / (ALPHA_STEPS - 1)) * theme.alpha[1];
        styles[c][a] = `rgba(${theme.colors[c].join(",")},${alpha.toFixed(3)})`;
      }
    }
    for (let a = 0; a < ALPHA_STEPS; a++) {
      const alpha = theme.greyAlpha[0] + (a / (ALPHA_STEPS - 1)) * theme.greyAlpha[1];
      greyStyles[a] = `rgba(${theme.grey.join(",")},${alpha.toFixed(3)})`;
    }
  }
  buildStyles();
  window.addEventListener("themechange", (e) => {
    theme = THEMES[e.detail] || THEMES.light;
    buildStyles();
  });
  const buckets = Array.from({ length: COLORS.length * ALPHA_STEPS }, () => []);
  const greyBuckets = Array.from({ length: ALPHA_STEPS }, () => []);

  function layout() {
    const narrow = W < 860;
    narrowDim = narrow ? 0.62 : 1;
    R = narrow ? Math.min(W * 0.8, H * 0.52) : Math.min(W * 0.42, H * 0.68);
    base.x = narrow ? W * 0.6 : W * 0.68;
    base.y = narrow ? H * 0.32 : H * 0.42;
    if (!center.x) { center.x = base.x; center.y = base.y; }
  }

  function build() {
    const area = W * H;
    const n = Math.round(Math.min(1300, Math.max(700, area / 950)));
    pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      pts.push({
        x: Math.cos(th) * r,
        y,
        z: Math.sin(th) * r,
        ph: Math.random() * Math.PI * 2,
        len: 0.6 + Math.random() * 0.8,
        ox: 0, oy: 0,
        c: 0,
      });
    }
    // ambient field
    const m = Math.round(Math.min(140, Math.max(50, area / 12000)));
    field = [];
    for (let i = 0; i < m; i++) {
      field.push({
        x: Math.random() * W,
        y: Math.random() * H,
        vx: (Math.random() - 0.5) * 0.04,
        vy: (Math.random() - 0.5) * 0.04,
        len: 0.6 + Math.random() * 0.8,
        a: Math.random(),
        ox: 0, oy: 0,
      });
    }
  }

  function resize() {
    const prevW = W, prevH = H;
    DPR = Math.min(window.devicePixelRatio || 1, 1.25);
    W = window.innerWidth;
    H = window.innerHeight;
    // Mobile browsers change height when the address bar slides; don't rebuild for that.
    const rebuild = !pts.length || W !== prevW || Math.abs(H - prevH) > 160;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    layout();
    if (rebuild) build();
  }

  function onPointer(e) {
    mouse.tx = e.clientX;
    mouse.ty = e.clientY;
    if (!mouse.active) { mouse.x = mouse.tx; mouse.y = mouse.ty; }
    mouse.active = true;
  }
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("pointerdown", onPointer, { passive: true });
  document.addEventListener("pointerleave", () => (mouse.active = false));
  window.addEventListener("blur", () => (mouse.active = false));

  const FRAME_MS = 1000 / 60; // smooth on every screen, capped so 120/144Hz screens don't double the work
  let last = 0;
  // frame-rate independent easing: "k" is the per-frame amount at 60fps
  let f = 1;
  const ease = (k) => 1 - Math.pow(1 - k, f);

  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    // smooth while you are on the page; ~10fps when another window has focus
    const budget = document.hasFocus() ? FRAME_MS : 100;
    if (now - last < budget - 2) return;
    f = last ? Math.min(4, (now - last) / 16.667) : 1;
    last = now;
    t += (reduceMotion ? 0.001 : 0.0065) * f;

    const hp = window.__heroProgress || 0;           // 0 at top → 1 after hero
    // keep a soft presence below the hero (softer still on phones)
    const fade = (1 - hp * (narrowDim < 1 ? 0.75 : 0.62)) * narrowDim;

    // ease mouse + centre (the "drag" feel)
    mouse.x += (mouse.tx - mouse.x) * ease(0.08);
    mouse.y += (mouse.ty - mouse.y) * ease(0.08);
    // The sphere glides after the cursor. Without a mouse (touch screens)
    // it drifts slowly around its resting spot instead.
    let targetX, targetY;
    if (followed && !reduceMotion) {
      // drift ~55% of the way toward the cursor, never all the way
      targetX = base.x + (lastFollow.x - base.x) * 0.55;
      targetY = base.y - hp * H * 0.3 + (lastFollow.y - base.y) * 0.55;
    } else {
      targetX = base.x + Math.sin(t * 0.35) * R * 0.15;
      targetY = base.y - hp * H * 0.3 + Math.cos(t * 0.28) * R * 0.1;
    }
    if (mouse.active) { lastFollow.x = mouse.x; lastFollow.y = mouse.y; followed = true; }
    // low easing = a soft, weighted glide (~1.5s to settle)
    center.x += (targetX - center.x) * ease(0.018);
    center.y += (targetY - center.y) * ease(0.018);
    // gentle, ever-present float (on top of everything else)
    const floatX = Math.sin(t * 0.9) * R * 0.025 + Math.sin(t * 0.37) * R * 0.02;
    const floatY = Math.cos(t * 0.7) * R * 0.03;
    const cx = center.x + floatX, cy = center.y + floatY;

    // tilt toward the cursor
    const tx = mouse.active ? ((mouse.y / H) - 0.5) * 0.35 : 0;
    const ty = mouse.active ? ((mouse.x / W) - 0.5) * 0.45 : 0;
    tiltX += (tx - tiltX) * ease(0.012);
    tiltY += (ty - tiltY) * ease(0.012);
    rotY += (reduceMotion ? 0.0003 : 0.0013) * f;

    const ay = rotY + tiltY, ax = rotX + tiltX;
    const cY = Math.cos(ay), sY = Math.sin(ay);
    const cX = Math.cos(ax), sX = Math.sin(ax);
    const radius = R * (1 - hp * 0.12);
    const fov = radius * 3.2;
    const repelR = Math.min(190, Math.max(90, radius * 0.28));
    const repelR2 = repelR * repelR;

    const kp = ease(0.06), kq = ease(0.06);
    for (const b of buckets) b.length = 0;
    for (const b of greyBuckets) b.length = 0;

    // --- sphere ---
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      // liquid surface: a few slow, overlapping waves that morph the shape
      const breathe = 1
        + Math.sin(p.x * 2.6 + t * 1.1) * Math.cos(p.y * 2.1 - t * 0.8) * 0.055
        + Math.sin(p.z * 3.3 - t * 0.9 + p.y * 1.7) * 0.035
        + Math.sin(t * 1.4 + p.ph) * 0.012;
      // rotate around Y then X
      let x = p.x * cY - p.z * sY;
      let z = p.x * sY + p.z * cY;
      let y = p.y * cX - z * sX;
      z = p.y * sX + z * cX;
      x *= radius * breathe; y *= radius * breathe; z *= radius * breathe;

      const s = fov / (fov - z);
      let sx = cx + x * s;
      let sy = cy + y * s;

      // pointer repulsion with springy return
      let pushX = 0, pushY = 0;
      if (mouse.active && !reduceMotion) {
        const dx = sx - mouse.x, dy = sy - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < repelR2) {
          const d = Math.sqrt(d2) || 1;
          const k = (1 - d / repelR);
          const force = k * k * 26;
          pushX = (dx / d) * force;
          pushY = (dy / d) * force;
        }
      }
      p.ox += (pushX - p.ox) * kp;
      p.oy += (pushY - p.oy) * kp;
      sx += p.ox; sy += p.oy;

      // depth 0 (back) → 1 (front)
      const depth = (z / radius + 1) / 2;
      // dash points outward from the centre
      let rx = sx - cx, ry = sy - cy;
      const rl = Math.hypot(rx, ry) || 1;
      rx /= rl; ry /= rl;
      // 0 at the centre → 1 at the rim: dots in the middle, long strokes outside
      const edge = Math.min(1, rl / radius);
      const len = (0.3 + Math.pow(edge, 2.4) * 11) * p.len;

      // colour: latitude + slow wave, so the gradient drifts over time
      const wave = (Math.sin(p.y * 2.2 + t * 0.6) + 1) / 2;
      const ci = Math.min(COLORS.length - 1, Math.max(0, Math.floor((0.95 - depth * 0.7 - wave * 0.3) * COLORS.length)));
      const ai = Math.min(ALPHA_STEPS - 1, Math.max(0, Math.floor((0.22 + 0.78 * depth) * fade * ALPHA_STEPS)));
      const bucket = buckets[Math.max(0, ci) * ALPHA_STEPS + ai];
      bucket.push(sx - rx * len * 0.5, sy - ry * len * 0.5, sx + rx * len * 0.5, sy + ry * len * 0.5);
    }

    // --- ambient field (grey dashes, tinted teal near the cursor) ---
    for (let i = 0; i < field.length; i++) {
      const q = field[i];
      if (!reduceMotion) {
        q.x += q.vx * f; q.y += q.vy * f;
        if (q.x < -10) q.x = W + 10; else if (q.x > W + 10) q.x = -10;
        if (q.y < -10) q.y = H + 10; else if (q.y > H + 10) q.y = -10;
      }
      let sx = q.x, sy = q.y;
      let pushX = 0, pushY = 0, near = 0;
      if (mouse.active && !reduceMotion) {
        const dx = sx - mouse.x, dy = sy - mouse.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 220) {
          near = 1 - d / 220;
          pushX = (dx / d) * near * near * 18;
          pushY = (dy / d) * near * near * 18;
        }
      }
      q.ox += (pushX - q.ox) * kq;
      q.oy += (pushY - q.oy) * kq;
      sx += q.ox; sy += q.oy;

      let rx = sx - center.x, ry = sy - center.y;
      const rl = Math.hypot(rx, ry) || 1;
      rx /= rl; ry /= rl;
      const len = 3.2 * q.len;
      const b = near > 0.15
        ? buckets[1 * ALPHA_STEPS + Math.min(ALPHA_STEPS - 1, Math.floor(near * ALPHA_STEPS))]
        : greyBuckets[Math.min(ALPHA_STEPS - 1, Math.floor((0.3 + q.a * 0.7) * fade * ALPHA_STEPS))];
      b.push(sx - rx * len * 0.5, sy - ry * len * 0.5, sx + rx * len * 0.5, sy + ry * len * 0.5);
    }

    // --- draw ---
    ctx.clearRect(0, 0, W, H);

    // soft pastel-teal glow behind the sphere (slowly breathing)
    const gr = radius * (1.35 + Math.sin(t * 0.7) * 0.06);
    const gx = center.x + Math.cos(t * 0.4) * radius * 0.12;
    const gy = center.y + Math.sin(t * 0.5) * radius * 0.1;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, `rgba(${theme.glow[0]},${(0.09 * fade).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(${theme.glow[1]},${(0.05 * fade).toFixed(3)})`);
    g.addColorStop(1, `rgba(${theme.glow[2]},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);

    ctx.lineCap = "round";
    ctx.lineWidth = 1.5;

    for (let a = 0; a < ALPHA_STEPS; a++) {
      const b = greyBuckets[a];
      if (!b.length) continue;
      ctx.strokeStyle = greyStyles[a];
      ctx.beginPath();
      for (let k = 0; k < b.length; k += 4) { ctx.moveTo(b[k], b[k + 1]); ctx.lineTo(b[k + 2], b[k + 3]); }
      ctx.stroke();
    }
    // back-to-front so the front dashes sit on top
    for (let a = 0; a < ALPHA_STEPS; a++) {
      for (let c = COLORS.length - 1; c >= 0; c--) {
        const b = buckets[c * ALPHA_STEPS + a];
        if (!b.length) continue;
        ctx.strokeStyle = styles[c][a];
        ctx.lineWidth = 1.1 + a * 0.08;
        ctx.beginPath();
        for (let k = 0; k < b.length; k += 4) { ctx.moveTo(b[k], b[k + 1]); ctx.lineTo(b[k + 2], b[k + 3]); }
        ctx.stroke();
      }
    }
  }

  document.addEventListener("visibilitychange", () => {
    const vis = !document.hidden;
    if (vis && !running) { running = true; last = 0; requestAnimationFrame(frame); }
    else if (!vis) running = false;
  });

  let rt;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(resize, 120);
  });

  resize();
  requestAnimationFrame(frame);
})();
