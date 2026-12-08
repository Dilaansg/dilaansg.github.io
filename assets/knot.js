// ASCII knot renderer.
// Draws a tube around a trefoil knot as shaded characters, and morphs it into
// an unknot (a plain ring) when the visitor asks it to be solved.
// No libraries: a parametric curve, a z-buffer and a character ramp.

(() => {
  const stage = document.querySelector("[data-knot]");
  if (!stage) return;

  const pre = stage.querySelector("pre");
  const button = document.querySelector("[data-knot-solve]");
  const caption = document.querySelector("[data-knot-caption]");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const RAMP = " .:-=+*#%@";
  const SEGMENTS = 640;   // samples along the curve
  const SIDES = 34;       // samples around the tube
  const TUBE = 0.52;

  let cols = 0, rows = 0, cellW = 0, cellH = 0;
  let yaw = 0.6, pitch = 0.35;
  let morph = 0, morphTarget = 0;
  let dragging = false, lastX = 0, lastY = 0, idleSpin = 0.0042;

  const trefoil = (t) => [
    Math.sin(t) + 2 * Math.sin(2 * t),
    Math.cos(t) - 2 * Math.cos(2 * t),
    -Math.sin(3 * t) * 1.15,
  ];
  const ring = (t) => [3 * Math.cos(t), 3 * Math.sin(t), 0];

  const smooth = (x) => x * x * (3 - 2 * x);

  function curve(t, m) {
    const a = trefoil(t);
    const b = ring(-t + Math.PI / 2);
    const k = smooth(m);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };

  function measure() {
    const probe = document.createElement("span");
    probe.textContent = "M".repeat(20);
    probe.style.visibility = "hidden";
    pre.appendChild(probe);
    const box = probe.getBoundingClientRect();
    cellW = box.width / 20;
    cellH = parseFloat(getComputedStyle(pre).lineHeight) || box.height;
    pre.removeChild(probe);
    const rect = stage.getBoundingClientRect();
    cols = Math.max(20, Math.floor(rect.width / cellW));
    rows = Math.max(12, Math.floor(rect.height / cellH));
  }

  function frame() {
    const size = cols * rows;
    const zbuf = new Float32Array(size).fill(-Infinity);
    const lum = new Float32Array(size);

    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const light = norm([-0.45, 0.7, 0.85]);
    // characters are taller than wide; scale y so the knot keeps its shape
    const scale = Math.min(cols * cellW, rows * cellH) / 8.2;
    const cx = cols / 2, cyy = rows / 2;
    const dt = (Math.PI * 2) / SEGMENTS;

    let prev = curve(-dt, morph);
    let here = curve(0, morph);
    let up = [0, 0, 1];

    for (let i = 0; i < SEGMENTS; i++) {
      const t = i * dt;
      const next = curve(t + dt, morph);
      const tangent = norm(sub(next, prev));
      let n1 = cross(tangent, up);
      if (Math.hypot(n1[0], n1[1], n1[2]) < 1e-3) n1 = cross(tangent, [1, 0, 0]);
      n1 = norm(n1);
      const n2 = cross(tangent, n1);
      up = n2; // parallel-ish transport keeps the tube from twisting

      for (let j = 0; j < SIDES; j++) {
        const a = (j / SIDES) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const nx = n1[0] * ca + n2[0] * sa;
        const ny = n1[1] * ca + n2[1] * sa;
        const nz = n1[2] * ca + n2[2] * sa;
        let px = here[0] + nx * TUBE, py = here[1] + ny * TUBE, pz = here[2] + nz * TUBE;

        // rotate: yaw around y, then pitch around x
        let x = px * cy + pz * sy;
        let z = -px * sy + pz * cy;
        let y = py * cp - z * sp;
        z = py * sp + z * cp;
        let rnx = nx * cy + nz * sy;
        let rnz = -nx * sy + nz * cy;
        const rny = ny * cp - rnz * sp;
        rnz = ny * sp + rnz * cp;

        const persp = 7 / (7 - z);
        const sx = Math.round(cx + (x * scale * persp) / cellW);
        const syy = Math.round(cyy - (y * scale * persp) / cellH);
        if (sx < 0 || sx >= cols || syy < 0 || syy >= rows) continue;
        const idx = syy * cols + sx;
        if (z <= zbuf[idx]) continue;
        zbuf[idx] = z;
        const diffuse = Math.max(0, rnx * light[0] + rny * light[1] + rnz * light[2]);
        lum[idx] = 0.12 + diffuse * 0.88;
      }
      prev = here;
      here = next;
    }

    // build the frame as runs of spans sharing a tone class
    let html = "";
    for (let r = 0; r < rows; r++) {
      let run = "", runTone = -2;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        let ch = " ", tone = -1;
        if (zbuf[idx] !== -Infinity) {
          const l = lum[idx];
          ch = RAMP[Math.min(RAMP.length - 1, 1 + Math.floor(l * (RAMP.length - 1)))];
          tone = Math.min(5, Math.floor(l * 6));
        }
        if (tone !== runTone) {
          if (run) html += runTone < 0 ? run : `<span class="t${runTone}">${run}</span>`;
          run = "";
          runTone = tone;
        }
        run += ch;
      }
      if (run) html += runTone < 0 ? run : `<span class="t${runTone}">${run}</span>`;
      html += "\n";
    }
    pre.innerHTML = html;
  }

  function setCaption() {
    if (!caption) return;
    if (morph > 0.98) caption.textContent = "solved · unknot · (yes, the strands cheated)";
    else if (morph < 0.02) caption.textContent = "problem · trefoil knot · 3 crossings";
    else caption.textContent = "working on it…";
  }

  let visible = true, last = 0, running = false;
  const status = document.querySelector("[data-knot-status]");
  let announced = 0;
  function tick(now = performance.now()) {
    running = true;
    const k = last ? Math.min(3, (now - last) / 16.67) : 1;
    last = now;
    if (!visible && !reduceMotion) { running = false; last = 0; return; }
    if (!dragging) yaw += idleSpin * k;
    const speed = 0.018 * k;
    if (morph < morphTarget) morph = Math.min(morphTarget, morph + speed);
    else if (morph > morphTarget) morph = Math.max(morphTarget, morph - speed);
    frame();
    setCaption();
    const settled = morph === morphTarget ? morphTarget : -1;
    if (status && settled !== -1 && settled !== announced) {
      announced = settled;
      status.textContent = settled ? "Solved: the knot is now a plain ring." : "Tangled again: a trefoil knot.";
    }
    if (!reduceMotion) requestAnimationFrame(tick);
    else running = false;
  }

  function solve() {
    morphTarget = morphTarget > 0.5 ? 0 : 1;
    if (button) button.textContent = morphTarget > 0.5 ? "Tangle it again" : "Solve it";
    if (reduceMotion) {
      morph = morphTarget;
      frame();
      setCaption();
    }
  }

  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    yaw += (e.clientX - lastX) * 0.01;
    pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - lastY) * 0.01));
    lastX = e.clientX;
    lastY = e.clientY;
    if (reduceMotion) frame();
  });
  const release = () => (dragging = false);
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
  stage.addEventListener("lostpointercapture", release);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !running && !reduceMotion) requestAnimationFrame(tick);
    }).observe(stage);
  }
  if (button) button.addEventListener("click", solve);

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      measure();
      frame();
    }, 120);
  });

  const start = () => {
    measure();
    tick();
    setCaption();
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(start);
  else start();
})();
