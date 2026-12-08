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
    var isSnow = scene.indexOf("snow") >= 0;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W, H, parts = [];
    var area = function () { return (window.innerWidth * window.innerHeight) / (1280 * 800); };
    var count = Math.round((scene === "heavy-snow" ? 360 : isSnow ? 190 : scene === "storm" ? 220 : 150) * Math.max(.45, area()));

    var resize = function () {
      W = canvas.width = window.innerWidth * dpr;
      H = canvas.height = window.innerHeight * dpr;
    };
    var make = function (top) {
      var y = top ? -20 : Math.random() * H;
      if (isSnow) {
        var r = (Math.random() * 2.8 + 1.1) * dpr;
        return { x: Math.random() * W, y: y, r: r, vy: (r / dpr) * .35 + .25, phase: Math.random() * 6.3,
                 sway: Math.random() * .8 + .3, o: Math.random() * .45 + .55 };
      }
      return { x: Math.random() * W * 1.2, y: y, len: (Math.random() * 14 + 12) * dpr,
               vy: (Math.random() * 6 + 11) * dpr, o: Math.random() * .25 + .25 };
    };
    resize();
    window.addEventListener("resize", resize);
    for (var i = 0; i < count; i++) parts.push(make(false));

    var heavy = scene === "heavy-snow";
    var draw = function () {
      ctx.clearRect(0, 0, W, H);
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        if (isSnow) {
          p.phase += .012;
          p.y += p.vy * dpr * (heavy ? 1.5 : 1);
          p.x += (Math.sin(p.phase) * p.sway + (heavy ? .6 : .15)) * dpr;
          ctx.globalAlpha = p.o;
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, 6.283);
          ctx.fill();
        } else {
          p.y += p.vy;
          p.x -= p.vy * .18;
          ctx.globalAlpha = p.o;
          ctx.strokeStyle = "#e0f2fe";
          ctx.lineWidth = 1.1 * dpr;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.len * .18, p.y - p.len);
          ctx.stroke();
        }
        if (p.y > H + 20 || p.x > W + 40 || p.x < -40) parts[j] = make(true);
      }
      if (!reduceMotion) window.requestAnimationFrame(draw);
    };
    draw();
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
  var svg = document.querySelector("svg.chart");
  if (dataEl && svg) {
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
  }
})();
