// The chalet’s holiday sky follows local time in Vail.
(() => {
  "use strict";

  function createFireworks(canvas, stage) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const shells = [
      { start: .10, end: .23, height: .26, time: .14, hue: 39, size: 1.08 },
      { start: .82, end: .68, height: .22, time: .73, hue: 179, size: .96 },
      { start: .91, end: .83, height: .34, time: 1.52, hue: 348, size: .83 },
      { start: .26, end: .45, height: .38, time: 2.08, hue: 49, size: .63 }
    ];
    const flight = 1.04;
    const lifetime = 2.3;
    const end = shells.at(-1).time + flight + lifetime;
    let frame = 0;
    let width, height, scale;
    let seed = 31214;
    const random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
    for (const shell of shells) {
      shell.sparks = Array.from({ length: 112 }, (_, index) => {
        const angle = (index + random() * .9) / 112 * Math.PI * 2;
        const core = index % 5 === 0;
        const speed = shell.size * (core ? 80 + random() * 80 : 210 + random() * 70);
        return {
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          hue: shell.hue + (random() - .5) * 20,
          life: .85 + random() * 1.4,
          size: .48 + random() * 1.2,
          phase: random() * Math.PI * 2
        };
      });
    }

    function fit() {
      width = stage.clientWidth;
      height = stage.clientHeight;
      scale = Math.min(width / 670, height / 390);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = "round";
    }

    function dot(x, y, radius, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    function launchPoint(shell, step) {
      const progress = 1 - (1 - step) ** 1.6;
      return [
        width * (shell.start + (shell.end - shell.start) * step),
        height * (.91 - (.91 - shell.height) * progress)
      ];
    }

    function drawLaunch(shell, progress) {
      for (let index = 16; index >= 1; index--) {
        const step = progress - index / 120;
        if (step < 0) continue;
        const [x, y] = launchPoint(shell, step);
        const scatter = Math.sin(index * 1.6) * index * .27;
        dot(x + scatter * scale, y + index * .25, Math.max(.48, (1.9 - index / 14) * scale),
            `hsla(${38 + index}, 94%, 67%, ${.8 - index / 22})`);
      }
      const [x, y] = launchPoint(shell, progress);
      ctx.shadowBlur = 8;
      ctx.shadowColor = "#f9a63e";
      dot(x, y, Math.max(1.45, 2 * scale), "#fff1cb");
      ctx.shadowBlur = 0;
    }

    function drawBurst(shell, age) {
      if (age < 0 || age > lifetime) return;
      const [cx, cy] = launchPoint(shell, 1);
      const drag = (1 - Math.exp(-1.75 * age)) / 1.75;
      const gravity = (age - drag) * 82;
      const trailAge = Math.max(0, age - .105);
      const trailDrag = (1 - Math.exp(-1.75 * trailAge)) / 1.75;
      const trailGravity = (trailAge - trailDrag) * 82;
      if (age < .16) {
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(9, 36 * scale));
        glow.addColorStop(0, `rgba(255, 247, 211, ${.77 * (1 - age / .16)})`);
        glow.addColorStop(1, "rgba(255, 218, 142, 0)");
        dot(cx, cy, Math.max(9, 36 * scale), glow);
      }
      for (const spark of shell.sparks) {
        if (age >= spark.life) continue;
        const x = cx + spark.vx * drag * scale;
        const y = cy + (spark.vy * drag + gravity) * scale;
        const flicker = .82 + Math.sin(age * 27 + spark.phase) * .18;
        const alpha = (1 - age / spark.life) ** .72 * flicker;
        ctx.strokeStyle = `hsla(${spark.hue}, 95%, 69%, ${alpha * .86})`;
        ctx.lineWidth = Math.max(.72, spark.size * scale);
        ctx.beginPath();
        ctx.moveTo(cx + spark.vx * trailDrag * scale, cy + (spark.vy * trailDrag + trailGravity) * scale);
        ctx.lineTo(x, y);
        ctx.stroke();
        dot(x, y, Math.max(.65, spark.size * .8 * scale), `hsla(${spark.hue}, 97%, 88%, ${alpha})`);
      }
    }

    function clear() {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
    }

    function still() {
      fit();
      clear();
      shells.forEach((shell, index) => drawBurst(shell, .41 + index * .105));
    }

    function stop() {
      cancelAnimationFrame(frame);
      if (width && height) clear();
    }

    function play() {
      fit();
      clear();
      const start = performance.now();
      function draw(stamp) {
        const seconds = (stamp - start) / 1000;
        clear();
        for (const shell of shells) {
          const age = seconds - shell.time;
          if (age < 0) continue;
          if (age < flight) {
            drawLaunch(shell, age / flight);
          } else drawBurst(shell, age - flight);
        }
        if (seconds < end) frame = requestAnimationFrame(draw);
        else clear();
      }
      frame = requestAnimationFrame(draw);
    }

    return { still, play, stop };
  }

  const stage = document.querySelector(".holiday-sky");
  if (!stage) return;
  const santa = stage.querySelector(".holiday-santa");
  const canvas = stage.querySelector(".holiday-fireworks");
  const audio = stage.querySelector(".holiday-fireworks-audio");
  const playButton = document.querySelector(".holiday-fireworks-play");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const vailClock = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Denver", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23"
  });
  let mode = "";
  let isInView = true;
  let fireworks;
  let nextShow;

  function stopShow() {
    clearTimeout(nextShow);
    fireworks?.stop();
    audio.pause();
  }

  function queueShow(delay) {
    clearTimeout(nextShow);
    if (mode !== "fireworks" || !isInView || document.hidden || !fireworks) return;
    if (reducedMotion.matches) {
      fireworks.still();
      return;
    }
    nextShow = setTimeout(() => {
      fireworks.play();
      queueShow(35000);
    }, delay);
  }

  function updateVisibility() {
    const visible = isInView && !document.hidden;
    stage.classList.toggle("is-idle", !visible);
    if (!visible) stopShow();
    else queueShow(700);
  }

  function updateMode() {
    const now = {};
    for (const part of vailClock.formatToParts(new Date())) now[part.type] = part.value;
    const christmas = now.month === "12" && now.day === "24";
    const newYearsEve = now.month === "12" && now.day === "31" && document.body.classList.contains("night");
    const newYearsMidnight = now.month === "01" && now.day === "01" && now.hour === "00";
    const next = christmas ? "santa" : (newYearsEve || newYearsMidnight ? "fireworks" : "");
    if (next === mode) return;
    stopShow();
    mode = next;
    stage.hidden = !mode;
    santa.hidden = mode !== "santa";
    canvas.hidden = mode !== "fireworks";
    playButton.hidden = mode !== "fireworks";
    if (mode === "santa" && !santa.hasAttribute("src")) santa.src = santa.dataset.src;
    if (mode === "fireworks") {
      fireworks ||= createFireworks(canvas, stage);
    }
    updateVisibility();
  }

  playButton.addEventListener("click", () => {
    stopShow();
    // Only download the sound when someone actually asks to hear it.
    if (!audio.hasAttribute("src")) audio.src = audio.dataset.src;
    audio.currentTime = 0;
    audio.play().catch(() => {});
    if (!reducedMotion.matches) fireworks?.play();
    queueShow(35000);
  });

  if (window.IntersectionObserver) {
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === isInView) return;
      isInView = entry.isIntersecting;
      updateVisibility();
    }).observe(stage.parentElement);
  }
  document.addEventListener("visibilitychange", () => {
    updateMode();
    updateVisibility();
  });
  reducedMotion.addEventListener("change", () => {
    stopShow();
    updateVisibility();
  });
  new MutationObserver(updateMode).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", () => {
    if (mode === "fireworks" && isInView && reducedMotion.matches) fireworks?.still();
  });
  updateMode();
  setInterval(updateMode, 30000);
})();
