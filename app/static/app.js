// Anne's Snow Report: falling snow/rain, map layer buttons and graph tooltips.
(function () {
  "use strict";
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- falling snow or rain behind the page ----------
  var sky = document.querySelector(".sky");
  var canvas = document.getElementById("precip");
  var scene = sky ? sky.dataset.scene : "";
  if (canvas && ["snow", "heavy-snow", "rain", "storm"].indexOf(scene) >= 0) {
    var ctx = canvas.getContext("2d");
    if (ctx) {
      var isSnow = scene.indexOf("snow") >= 0;
      var heavy = scene === "heavy-snow";
      var width, height, parts = [];
      var previousFrame;

      var particle = function (entering) {
        var x = Math.random() * width;
        var y = entering ? -20 : Math.random() * height;
        if (isSnow) {
          // Distant snow drifts slowly. Only the nearest flakes show crystal arms.
          var depth = Math.random() ** 2;
          return { x: x, y: y, depth: depth, phase: Math.random() * Math.PI * 2 };
        }
        return { x: x + Math.random() * width * .2, y: y,
                 len: Math.random() * 14 + 12, speed: Math.random() * 6 + 11,
                 opacity: Math.random() * .25 + .25 };
      };

      var resize = function () {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        var density = Math.max(.4, width * height / (1280 * 800));
        var base = heavy ? 290 : isSnow ? 155 : scene === "storm" ? 220 : 150;
        parts = Array.from({ length: Math.min(520, Math.round(base * density)) }, function () {
          return particle(false);
        });
        if (reduceMotion) paint(0);
      };

      var paint = function (step) {
        ctx.clearRect(0, 0, width, height);
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          ctx.beginPath();
          if (isSnow) {
            p.phase += .015 * step;
            p.y += (.55 + p.depth * 1.1) * (heavy ? 1.32 : 1) * step;
            p.x += (Math.sin(p.phase) * (.25 + p.depth * .7) + (heavy ? 1.05 : .28)) * step;
            var radius = .7 + p.depth * 2.45;
            ctx.globalAlpha = .36 + p.depth * .58;
            if (p.depth > .82) {
              ctx.strokeStyle = "#f5fbff";
              ctx.lineWidth = .85;
              for (var arm = 0; arm < 3; arm++) {
                var angle = p.phase / 3 + arm * Math.PI / 3;
                var dx = Math.cos(angle) * (radius + 1);
                var dy = Math.sin(angle) * (radius + 1);
                ctx.moveTo(p.x - dx, p.y - dy);
                ctx.lineTo(p.x + dx, p.y + dy);
              }
              ctx.stroke();
            } else {
              ctx.fillStyle = "#f6fbff";
              ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            p.y += p.speed * step;
            p.x -= p.speed * .18 * step;
            ctx.globalAlpha = p.opacity;
            ctx.strokeStyle = "#e0f2fe";
            ctx.lineWidth = 1.1;
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + p.len * .18, p.y - p.len);
            ctx.stroke();
          }
          if (p.y > height + 20 || p.x > width + 40 || p.x < -40) parts[i] = particle(true);
        }
        ctx.globalAlpha = 1;
      };

      var draw = function (now) {
        var step = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / (1000 / 60), 2);
        previousFrame = now;
        paint(step);
        window.requestAnimationFrame(draw);
      };
      resize();
      window.addEventListener("resize", resize);
      if (!reduceMotion) window.requestAnimationFrame(draw);
    }
  }

  // ---------- side-by-side forecast periods ----------
  var comparison = document.getElementById("compare-ski-areas");
  if (comparison) {
    var controls = comparison.querySelector(".resort-compare-controls");
    if (controls) {
      var periods = Array.from(controls.querySelectorAll("button"));
      controls.hidden = false;
      periods.forEach(function (button) {
        button.addEventListener("click", function () {
          periods.forEach(function (option) {
            var active = option === button;
            option.classList.toggle("on", active);
            option.setAttribute("aria-pressed", String(active));
            document.getElementById(option.getAttribute("aria-controls")).hidden = !active;
          });
        });
      });
    }
  }

  // ---------- snow map layer buttons ----------
  var notes = {
    radar: "What's falling right now, updated every few minutes. Blank means nothing is falling. Press ▶ to replay the last hour.",
    snowcover: "Estimated snow depth on the ground (weather model). Press ▶ to see how it changes over the coming days.",
    snowAccu: "How much new snow is expected. Drag the timeline at the bottom of the map to pick a day."
  };
  var frame = document.getElementById("snow-map");
  var buttons = document.querySelectorAll(".map-tabs button");
  Array.prototype.forEach.call(buttons, function (b) {
    b.addEventListener("click", function () {
      Array.prototype.forEach.call(buttons, function (x) { x.classList.remove("on"); });
      b.classList.add("on");
      frame.src = frame.src
        .replace(/overlay=[^&]+/, "overlay=" + b.dataset.overlay)
        .replace(/product=[^&]+/, "product=" + b.dataset.product);
      document.getElementById("map-note").textContent = notes[b.dataset.overlay];
    });
  });

  // ---------- graph tooltips ----------
  var dataEl = document.getElementById("chart-data");
  Array.prototype.forEach.call(document.querySelectorAll("svg.chart"), function (svg) { if (dataEl) setupTip(svg); });
  function setupTip(svg) {
    var data = JSON.parse(dataEl.textContent);
    var tip = document.querySelector(".chart-wrap .tip");
    var guide = svg.querySelector(".hover-line");
    var left = +svg.dataset.left, plotW = +svg.dataset.plotWidth, width = +svg.dataset.width, days = +svg.dataset.days;
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var dayLabel = function (i) {  // season day 0 = Oct 1 (non-leap calendar)
      var d = new Date(Date.UTC(2001, 9, 1) + i * 86400000);
      return months[d.getUTCMonth()] + " " + d.getUTCDate();
    };
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

    var show = function (clientX) {
      var rect = svg.getBoundingClientRect();
      var scale = rect.width / width;
      var x = (clientX - rect.left) / scale;
      var i = Math.round((x - left) / plotW * (days - 1));
      if (i < 0 || i >= days) { hide(); return; }
      var gx = left + i * plotW / (days - 1);
      guide.setAttribute("x1", gx); guide.setAttribute("x2", gx); guide.setAttribute("visibility", "visible");
      var html = "<b>" + dayLabel(i) + "</b>";
      data.lines.forEach(function (l) {
        var v = l.values[i];
        html += '<div><i style="background:' + esc(l.color) + '"></i><span>' + esc(l.label) + "</span><span>" +
                (v === null || v === undefined ? "–" : v + "″") + "</span></div>";
      });
      tip.innerHTML = html;
      tip.hidden = false;
      var px = gx * scale;
      var tw = tip.offsetWidth;
      tip.style.left = (px + 14 + tw > rect.width ? Math.max(0, px - 14 - tw) : px + 14) + "px";
    };
    var hide = function () { tip.hidden = true; guide.setAttribute("visibility", "hidden"); };
    svg.addEventListener("pointermove", function (e) { show(e.clientX); });
    svg.addEventListener("pointerdown", function (e) { show(e.clientX); });
    svg.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") hide(); });
    // on phones: tapping anywhere outside the graph closes the tooltip
    document.addEventListener("pointerdown", function (e) { if (!svg.contains(e.target)) hide(); });
  }

  // ---------- the Bernese mountain dog & the fox ----------
  // They show up at random: trotting along the mountains at the top, or peeking
  // over the edge of a section. Click them to say hi. Click the snowflake logo to call one.
  var hero = document.querySelector(".hero");
  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  var drawing = function (id) {
    var t = document.getElementById(id);
    return t.content.firstElementChild.cloneNode(true);
  };
  var lines = {
    dog: ["Woof!", "Powder day?!", "Snow! Snow! Snow!", "Fetch?", "*tail wags*", "Belly rub?", "Let's go up the mountain!"],
    fox: ["Yip!", "*pounce*", "Hi there!", "Hunting mice…", "Can't catch me!", "Nice snow, huh?"],
    bear: ["Stay close, kids!", "Grrr… just kidding!", "Off to find berries", "Hibernation can wait", "Single file, cubs!"],
    cub: ["Wait for me!", "Are we there yet?", "*tumbles in the snow*", "Snow!!", "I'm hungry…", "Mama, look!"]
  };
  if (scene.indexOf("snow") >= 0) {
    lines.dog.push("It's snowing!!");
    lines.fox.push("*dives into the snow*");
  }

  var say = function (host, kind) {
    var b = document.createElement("div");
    b.className = "bubble";
    b.textContent = pick(lines[kind]);
    host.appendChild(b);
    setTimeout(function () { b.remove(); }, 1800);
  };

  // one animal walking across the skyline
  var walker = function (kind, drawingKind, dir, bottom, dur, delay) {
    var el = document.createElement("div");
    el.className = "trotter " + kind + (dir === "left" ? " leftward" : "");
    el.appendChild(drawing("tpl-" + drawingKind + "-side"));
    el.style.bottom = bottom + "px";
    el.style.setProperty("--dur", dur + "s");
    el.style.animationDelay = delay + "s";
    el.addEventListener("click", function () {
      var old = el.querySelector(".bubble");
      if (old) old.remove();
      say(el, kind);
      el.classList.remove("happy");
      void el.offsetWidth;  // restart the hop
      el.classList.add("happy");
    });
    el.addEventListener("animationend", function (e) { if (e.target === el) el.remove(); });
    hero.appendChild(el);
  };

  // dog or fox most of the time; now and then the whole bear family
  var trot = function (kind) {
    if (!hero) return;
    kind = kind || (Math.random() < .2 ? "bears" : pick(["dog", "fox"]));
    var dir = Math.random() < .5 ? "left" : "right";
    var bottom = rand(48, 70);
    if (kind === "bears") {
      var dur = rand(20, 24);
      walker("bear", "bear", dir, bottom, dur, 0);
      // cubs trail behind mama, one a little more eager than the others
      [1.6, 2.9, 4.1].forEach(function (lag) { walker("cub", "bear", dir, bottom - 2, dur, lag + rand(-.15, .15)); });
      return;
    }
    walker(kind, kind, dir, bottom, kind === "fox" ? rand(8, 11) : rand(13, 17), 0);
  };

  var peek = function () {
    var cards = Array.prototype.filter.call(document.querySelectorAll("main .card"), function (c) {
      var r = c.getBoundingClientRect();
      return r.top > 120 && r.top < window.innerHeight - 140;
    });
    if (!cards.length) return false;
    var card = pick(cards), kind = pick(["dog", "fox"]);
    var left = rand(14, 86) + "%";
    var wrap = document.createElement("div");
    wrap.className = "peek-wrap";
    wrap.style.left = left;
    var p = document.createElement("div");
    p.className = "peek " + kind;
    p.appendChild(drawing("tpl-" + kind + "-face"));
    wrap.appendChild(p);
    card.appendChild(wrap);
    p.addEventListener("click", function () {
      // the peek window clips its contents, so the bubble gets its own holder just above it
      var holder = document.createElement("div");
      holder.className = "bubble-holder";
      holder.style.left = left;
      card.appendChild(holder);
      say(holder, kind);
      setTimeout(function () { holder.remove(); }, 1900);
    });
    requestAnimationFrame(function () { requestAnimationFrame(function () { wrap.classList.add("up"); }); });
    setTimeout(function () {
      wrap.classList.remove("up");
      setTimeout(function () { wrap.remove(); }, 800);
    }, rand(5500, 8500));
    return true;
  };

  if (!reduceMotion) {
    var nextTrot = function () {
      setTimeout(function () { if (!document.hidden) trot(); nextTrot(); }, rand(20000, 42000));
    };
    var nextPeek = function () {
      setTimeout(function () { if (!document.hidden) peek(); nextPeek(); }, rand(24000, 48000));
    };
    setTimeout(function () { trot(); nextTrot(); }, rand(2500, 6000));
    setTimeout(function () { if (!peek()) setTimeout(peek, 8000); nextPeek(); }, rand(9000, 16000));
  }
  var flake = document.querySelector(".brand .icon");
  if (flake) flake.addEventListener("click", function (e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
    trot();
  });
  // for testing: window.snowCritters.trot() / .peek()
  window.snowCritters = { trot: trot, peek: peek };
})();
