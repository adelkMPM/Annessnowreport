// Anne's Snow Report: falling snow/rain, map layer buttons and graph tooltips.
(function () {
  "use strict";
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;


  // ---------- falling snow or rain behind the page ----------
  var sky = document.querySelector(".sky");
  var canvas = document.getElementById("precip");
  var scene;
  var stopPrecipitation;
  function updatePrecipitation() {
    if (stopPrecipitation) {
      stopPrecipitation();
      stopPrecipitation = null;
    }
    scene = sky ? sky.dataset.scene : "";
    var alertFlurries = Boolean(sky && sky.hasAttribute("data-alert-flurries"));
    if (canvas && (alertFlurries || ["snow", "heavy-snow", "rain", "storm"].indexOf(scene) >= 0)) {
      var ctx = canvas.getContext("2d");
      if (ctx) {
        var isSnow = alertFlurries || scene.indexOf("snow") >= 0;
        var heavy = scene === "heavy-snow";
        var width, height, parts = [];
        var previousFrame, frameId;
  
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
          // Phones resize the window when the address bar slides in or out while
          // scrolling; keep the flakes where they are unless the width changed.
          var keepFlakes = parts.length > 0 && window.innerWidth === width;
          width = window.innerWidth;
          height = window.innerHeight;
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          var density = Math.max(.4, width * height / (1280 * 800));
          var base = alertFlurries ? 46 : heavy ? 290 : isSnow ? 155 : scene === "storm" ? 220 : 150;
          if (!keepFlakes) {
            parts = Array.from({ length: Math.min(520, Math.round(base * density)) }, function () {
              return particle(false);
            });
          }
          if (reduceMotion) paint(0);
        };
  
        var paint = function (step) {
          ctx.clearRect(0, 0, width, height);
          for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            ctx.beginPath();
            if (isSnow) {
              p.phase += .015 * step;
              p.y += (.55 + p.depth * 1.1) * (alertFlurries ? .68 : heavy ? 1.32 : 1) * step;
              p.x += (Math.sin(p.phase) * (.25 + p.depth * .7) + (heavy ? 1.05 : .28)) * step;
              var radius = .7 + p.depth * 2.45;
              ctx.globalAlpha = alertFlurries ? .28 + p.depth * .38 : .36 + p.depth * .58;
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
          // About 30 frames a second is smooth enough for snow and much easier on phone batteries.
          if (previousFrame !== undefined && now - previousFrame < 30) {
            frameId = window.requestAnimationFrame(draw);
            return;
          }
          var step = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / (1000 / 60), 2);
          previousFrame = now;
          paint(step);
          frameId = window.requestAnimationFrame(draw);
        };
        resize();
        window.addEventListener("resize", resize);
        if (!reduceMotion) {
          frameId = window.requestAnimationFrame(draw);
          document.documentElement.classList.add("is-precipitating");
        }
        stopPrecipitation = function () {
          window.cancelAnimationFrame(frameId);
          document.documentElement.classList.remove("is-precipitating");
          window.removeEventListener("resize", resize);
          ctx.clearRect(0, 0, width, height);
        };
      }
    }
  }
  updatePrecipitation();

  var sectionMenu = document.querySelector(".mobile-sections");
  if (sectionMenu) {
    sectionMenu.addEventListener("click", function (event) {
      if (event.target.closest("a")) sectionMenu.open = false;
    });
    document.addEventListener("click", function (event) {
      if (sectionMenu.open && !sectionMenu.contains(event.target)) sectionMenu.open = false;
    });
    sectionMenu.addEventListener("keydown", function (event) {
      if (sectionMenu.open && event.key === "Escape") {
        sectionMenu.open = false;
        sectionMenu.querySelector("summary").focus();
      }
    });
  }

  // ---------- forecast source and comparison controls ----------
  function initForecastChoices(section, selector, selected) {
    if (!section) return;
    var controls = section.querySelector(selector);
    if (!controls) return;
    var periods = Array.from(controls.querySelectorAll("button"));
    function selectPeriod(button) {
      periods.forEach(function (option) {
        var active = option === button;
        option.classList.toggle("on", active);
        option.setAttribute("aria-pressed", String(active));
        section.querySelector("#" + option.getAttribute("aria-controls")).hidden = !active;
      });
    }
    controls.hidden = false;
    if (selected) {
      var target = periods.find(function (option) { return option.getAttribute("aria-controls") === selected; });
      if (target) selectPeriod(target);
    }
    periods.forEach(function (button) {
      button.addEventListener("click", function () { selectPeriod(button); });
    });
  }
  initForecastChoices(document.getElementById("conditions"), ".forecast-source-controls");
  initForecastChoices(document.getElementById("compare-ski-areas"), ".resort-compare-controls");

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

  // Use a visible hourly readout with touch, where SVG title tooltips are unavailable.
  function initHourlyChart() {
    var hourlyWrap = document.querySelector(".hourly-wrap");
    if (!hourlyWrap) return;
    var hourlyReadout = hourlyWrap.querySelector(".hourly-readout");
    var selectedHour;
    hourlyWrap.addEventListener("click", function (event) {
      var hour = event.target.closest(".hc-hit");
      if (!hour) return;
      var description = hour.querySelector("title");
      if (!description) return;
      if (selectedHour) selectedHour.classList.remove("is-selected");
      hour.classList.add("is-selected");
      selectedHour = hour;
      hourlyReadout.textContent = description.textContent;
    });
  }

  initHourlyChart();

  // ---------- graph tooltips ----------
  var historyChart = document.getElementById("history-chart");
  var chartStatus = document.querySelector(".chart-status");
  var pendingChart;
  function initHistoryChart() {
    var dataEl = historyChart.querySelector("#chart-data");
    var tip = historyChart.querySelector(".chart-wrap .tip");
    if (!dataEl || !tip) return;
    var data = JSON.parse(dataEl.textContent);
    historyChart.querySelectorAll("svg.chart").forEach(function (svg) { setupTip(svg, data, tip); });
  }

  async function updateHistoryChart(measure, compare) {
    if (pendingChart) pendingChart.abort();
    var request = new AbortController();
    pendingChart = request;
    var endpoint = new URL(historyChart.dataset.chartUrl, location.href);
    endpoint.searchParams.set("measure", measure);
    if (compare) endpoint.searchParams.set("compare", compare);
    chartStatus.hidden = true;
    historyChart.setAttribute("aria-busy", "true");
    try {
      var response = await fetch(endpoint, { signal: request.signal });
      if (!response.ok) throw new Error("Snow chart unavailable");
      var contents = await response.text();
      if (request.signal.aborted) return;
      var active = document.activeElement;
      var restoreFocus = historyChart.contains(active);
      var isSelect = active && active.matches(".compare-form select");
      historyChart.innerHTML = contents;
      initHistoryChart();
      var page = new URL(location.href);
      page.searchParams.set("measure", measure);
      if (compare) page.searchParams.set("compare", compare);
      else page.searchParams.delete("compare");
      history.replaceState(history.state, "", page);
      if (restoreFocus) {
        var focusTarget = historyChart.querySelector(isSelect ? ".compare-form select" : "[data-chart-measure][aria-current]");
        if (focusTarget) focusTarget.focus({ preventScroll: true });
      }
    } catch (error) {
      if (!request.signal.aborted) {
        chartStatus.textContent = "The snow chart couldn’t update. Please try again.";
        chartStatus.hidden = false;
      }
    } finally {
      if (pendingChart === request) {
        historyChart.removeAttribute("aria-busy");
        pendingChart = null;
      }
    }
  }

  if (historyChart) {
    initHistoryChart();
    historyChart.addEventListener("click", function (event) {
      var link = event.target.closest("[data-chart-measure]");
      if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      var query = new URL(link.href).searchParams;
      updateHistoryChart(query.get("measure"), query.get("compare"));
    });
    historyChart.addEventListener("change", function (event) {
      if (event.target.matches(".compare-form select")) {
        // requestSubmit needs iOS 16+; older iPhones get an equivalent submit event.
        var form = event.target.form;
        if (form.requestSubmit) form.requestSubmit();
        else form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }
    });
    historyChart.addEventListener("submit", function (event) {
      if (!event.target.matches(".compare-form")) return;
      event.preventDefault();
      var values = new FormData(event.target);
      updateHistoryChart(values.get("measure"), values.get("compare"));
    });
    document.addEventListener("pointerdown", function (event) {
      var wrap = historyChart.querySelector(".chart-wrap");
      if (!wrap || wrap.contains(event.target)) return;
      wrap.querySelector(".tip").hidden = true;
      wrap.querySelectorAll(".hover-line").forEach(function (line) { line.setAttribute("visibility", "hidden"); });
    });
  }

  function setupTip(svg, data, tip) {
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

  // ---------- the Bernese mountain dog & the fox ----------
  // They show up at random: trotting along the mountains at the top, or peeking
  // over the edge of a section. Click them to say hi. Click the logo to call one.
  var hero = document.querySelector(".hero");
  var chaletZone;
  function alignSnowTrail() {
    var panorama = hero.querySelector(".panorama");
    var sceneWidth = panorama.clientWidth;
    var sceneLeft = panorama.offsetLeft;
    chaletZone = [sceneLeft + sceneWidth * .24, sceneLeft + sceneWidth * .84];
    hero.classList.add("has-snow-trail");
  }
  alignSnowTrail();
  if (window.ResizeObserver) new ResizeObserver(alignSnowTrail).observe(hero);
  else window.addEventListener("resize", alignSnowTrail);

  // The chairs creep about 1px a second. Left alone, the browser redraws the scene
  // for them on every frame, even off screen. Step them, and only while in view.
  var liftTime = 0;
  function moveLift() {
    var lift = hero.querySelector(".scene-details");
    if (!lift) return;
    if (!lift.animationsPaused()) lift.pauseAnimations();
    if (document.hidden || hero.getBoundingClientRect().bottom <= 0) return;
    lift.setCurrentTime(liftTime += .125);
  }
  moveLift();
  if (!reduceMotion) setInterval(moveLift, 125);

  // Fetch the yard's picture only when it is about to be seen.
  var yard = document.querySelector(".winter-yard");
  if (yard && window.IntersectionObserver) {
    new IntersectionObserver(function (entries, observer) {
      if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
      yard.classList.add("is-near");
      observer.disconnect();
    }, { rootMargin: "1200px 0px" }).observe(yard);
  } else if (yard) yard.classList.add("is-near");

  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  var drawing = function (id) {
    var t = document.getElementById(id);
    return t.content.firstElementChild.cloneNode(true);
  };
  var mountainDate = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit"
  });
  var localDate = (function () {
    var parts = {};
    mountainDate.formatToParts(new Date()).forEach(function (part) { parts[part.type] = part.value; });
    return parts;
  })();
  var ymd = [localDate.year, localDate.month, localDate.day].join("-");
  var body = document.body;
  var petCounter = document.querySelector(".winter-pet-count");
  var seasonYear = Number(localDate.year) - (Number(localDate.month) < 10 ? 1 : 0);
  // Keep the existing season key so earlier pets still count.
  var petKey = "snow-report:dog-pets:" + seasonYear;
  var storageGet = function (key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  };
  var storageSet = function (key, value) {
    try { window.localStorage.setItem(key, value); } catch (_) { /* keep the current session working */ }
  };
  var pets = Math.max(0, Number(storageGet(petKey)) || 0);
  var showPets = function () {
    if (petCounter) {
      petCounter.textContent = pets ? "Season pets: " + pets.toLocaleString() : "";
    }
  };
  var headerHearts = new WeakMap();
  var petAnimal = function (host, container) {
    pets = Math.max(pets, Number(storageGet(petKey)) || 0) + 1;
    storageSet(petKey, String(pets));
    showPets();
    if (host.classList.contains("dog")) {
      host.classList.add("petted");
      setTimeout(function () { host.classList.remove("petted"); }, 850);
    }
    var effects = host;
    if (container) {
      var previous = headerHearts.get(host);
      if (previous) previous.remove();
      effects = document.createElement("span");
      effects.className = "pet-hearts-layer";
      var origin = host.getBoundingClientRect();
      var scenery = container.getBoundingClientRect();
      effects.style.left = (origin.left + origin.width * .48 - scenery.left) + "px";
      effects.style.top = (origin.top + origin.height * .16 - scenery.top) + "px";
      container.appendChild(effects);
      headerHearts.set(host, effects);
      setTimeout(function () {
        effects.remove();
        if (headerHearts.get(host) === effects) headerHearts.delete(host);
      }, 1500);
    } else {
      host.querySelectorAll(".pet-heart").forEach(function (heart) { heart.remove(); });
    }
    [-23, -7, 11, 26].forEach(function (drift, i) {
      var heart = document.createElement("span");
      heart.className = "pet-heart";
      heart.textContent = "♥";
      heart.setAttribute("aria-hidden", "true");
      heart.style.setProperty("--drift", drift + "px");
      heart.style.setProperty("--delay", i * .065 + "s");
      heart.style.setProperty("--size", 12 + i * 2 + "px");
      effects.appendChild(heart);
      setTimeout(function () { heart.remove(); }, 1500);
    });
  };
  showPets();

  // In SVG units: shoulder/hip, neutral paw position, bone lengths, leg widths, and phase.
  var gaits = {
    dog: { stride: 78, stance: .57, lift: 10, ground: 106, speed: 1.24, legs: {
      lb1: [49, 61, 51, 24, 25, 9, 4.4, 7, 0], lf1: [116, 59, 115, 25, 26, 7.6, 4.1, 6.5, .5],
      lb2: [54, 62, 56, 23, 25, 7.7, 3.6, 6, .5], lf2: [120, 60, 120, 24, 25, 6.4, 3.4, 5.7, 0]
    } },
    fox: { stride: 71, stance: .54, lift: 11, ground: 88, speed: 1.66, legs: {
      lb1: [52, 49, 54, 21, 23, 7, 2.8, 4.1, 0], lf1: [103, 48, 101, 21, 24, 4.8, 2.3, 3.8, .5],
      lb2: [57, 50, 58, 20, 21, 5.5, 2.25, 3.7, .5], lf2: [108, 50, 106, 20, 22, 4, 2, 3.4, 0]
    } },
    bear: { stride: 61, stance: .72, lift: 7, ground: 101, speed: .82, legs: {
      lb1: [46, 62, 49, 22, 24, 12, 6, 8.5, 0], lf1: [116, 60, 116, 22, 25, 10, 5.5, 8, .73],
      lb2: [54, 64, 55, 22, 23, 9, 4.8, 7, .5], lf2: [122, 61, 121, 21, 25, 8, 4.6, 7, .23]
    } },
    moose: { stride: 66, stance: .74, lift: 12, ground: 142, speed: .76, legs: {
      lb1: [43, 75, 44, 32, 37, 7.7, 3.25, 5.6, 0], lf1: [111, 74, 115, 33, 38, 7, 3.25, 5.5, .71],
      lb2: [51, 75, 51, 31, 36, 6.1, 2.9, 5, .5], lf2: [105, 75, 107, 31, 36, 5.4, 2.8, 4.9, .21]
    } },
    deer: { stride: 57, stance: .64, lift: 12, ground: 130, speed: 1.02, legs: {
      lb1: [36, 67, 36, 30, 35, 6.2, 2.05, 4.3, 0], lf1: [97, 65, 101, 31, 36, 5.2, 2, 4.2, .76],
      lb2: [44, 68, 43, 29, 34, 5, 1.8, 3.85, .5], lf2: [91, 66, 93, 30, 34, 4.3, 1.8, 3.8, .26]
    } },
    fawn: { stride: 46, stance: .6, lift: 10, ground: 109, speed: 1.34, legs: {
      lb1: [34, 54, 33, 26, 31, 5.1, 1.85, 3.7, 0], lf1: [90, 53, 94, 27, 31, 4.4, 1.8, 3.6, .74],
      lb2: [42, 55, 40, 25, 29, 4.3, 1.6, 3.2, .5], lf2: [83, 54, 86, 26, 30, 3.8, 1.55, 3.1, .24]
    } },
    "mountain-lion": { stride: 77, stance: .53, lift: 14, ground: 102, speed: 2.22, legs: {
      lb1: [61, 61, 59, 22, 25, 7.4, 3.6, 5.6, 0], lf1: [125, 60, 125, 23, 25, 5.7, 3.4, 5.3, .54],
      lb2: [75, 61, 68, 21, 24, 5.7, 3, 4.6, .14], lf2: [133, 59, 133, 22, 25, 5, 2.8, 4.6, .65]
    } },
    retrievers: { stride: 66, stance: .63, lift: 9, ground: 102, speed: .55, legs: {
      lb1: [48, 58, 46, 24, 25, 7.2, 3.6, 5.7, 0], lf1: [107, 57, 106, 24, 25, 6.2, 3.5, 5.5, .72],
      lb2: [55, 58, 53, 23, 25, 6.1, 3, 5.2, .5], lf2: [112, 58, 113, 23, 25, 5.6, 2.9, 5, .22]
    } }
  };

  gaits.buck = { ...gaits.deer, speed: .84 };

  var coordinates = function (x, y) { return x.toFixed(1) + " " + y.toFixed(1); };

  function taperedLimb(a, b, startWidth, endWidth) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var size = Math.hypot(dx, dy) || 1;
    var nx = -dy / size, ny = dx / size;
    return "M" + coordinates(a.x + nx * startWidth, a.y + ny * startWidth)
      + "L" + coordinates(b.x + nx * endWidth, b.y + ny * endWidth)
      + "Q" + coordinates(b.x + dx / size * endWidth, b.y + dy / size * endWidth)
      + " " + coordinates(b.x - nx * endWidth, b.y - ny * endWidth)
      + "L" + coordinates(a.x - nx * startWidth, a.y - ny * startWidth)
      + "Q" + coordinates(a.x - dx / size * startWidth, a.y - dy / size * startWidth)
      + " " + coordinates(a.x + nx * startWidth, a.y + ny * startWidth) + "Z";
  }

  function stampPaw(x, y, bounds, kind, leftward) {
    if (reduceMotion || x < bounds.left || x > bounds.right) return;
    var print = document.createElement("span");
    print.className = "critter-print " + kind + "-print";
    print.setAttribute("aria-hidden", "true");
    print.style.left = (x - bounds.left) + "px";
    print.style.top = (y - bounds.top) + "px";
    print.style.setProperty("--print-angle", (leftward ? -65 : 65) + "deg");
    hero.appendChild(print);
    setTimeout(function () { print.remove(); }, 8200);
  }

  function animateGait(walker, kind, leftward, running) {
    if (reduceMotion) return;
    var gait = gaits[kind === "cub" ? "bear" : kind];
    var side = walker.querySelector(".critter-svg");
    var stride = gait.stride * (running ? 1.34 : kind === "cub" ? 1.13 : 1);
    var stance = running ? .44 : gait.stance;
    var groups = Array.from(side.querySelectorAll("[data-gait-x]"));
    if (!groups.length) groups = [side];
    var legs = groups.flatMap(function (group) {
      var offsetX = Number(group.dataset.gaitX || 0);
      var phaseOffset = Number(group.dataset.gaitPhase || 0);
      return Object.keys(gait.legs).map(function (name) {
        var leg = group.querySelector("." + name);
        return {
          name: name, numbers: gait.legs[name], paths: leg.querySelectorAll(".stride-path"),
          phase: null, offsetX: offsetX, phaseOffset: phaseOffset
        };
      });
    });
    var origin, width, motion, lastFrame = -Infinity;
    var rate = 1;

    function slowAtChalet(x) {
      if (!chaletZone) return;
      motion = motion || walker.getAnimations().find(function (animation) {
        return /^(ridge|trot)-(left|right)$/.test(animation.animationName);
      });
      if (!motion || typeof motion.updatePlaybackRate !== "function") return;
      var distance = Math.min(x - chaletZone[0], chaletZone[1] - x);
      var blend = Math.max(0, Math.min(1, (distance + 12) / 38));
      var nextRate = 1 - (running ? .16 : .28) * blend * blend * (3 - 2 * blend);
      if (Math.abs(nextRate - rate) >= .015 || (blend === 0 && rate !== 1)) {
        motion.updatePlaybackRate(nextRate);
        rate = nextRate;
      }
      walker.classList.toggle("by-chalet", blend > .58);
    }

    var pose = function (now) {
      if (!walker.isConnected) return;
      if (document.hidden || hero.getBoundingClientRect().bottom <= 0) {
        setTimeout(requestAnimationFrame, 250, pose);
        return;
      }
      requestAnimationFrame(pose);
      if (document.hidden || now - lastFrame < 16) return;
      if (walker.classList.contains("is-looking") && !walker.classList.contains("petted")) return;
      lastFrame = now;  // also throttles the checks below while the animal is off screen
      var rect = walker.getBoundingClientRect();
      var bounds = hero.getBoundingClientRect();
      var ratio = rect.width / side.viewBox.baseVal.width;
      if (!ratio) return;
      if (width === undefined || Math.abs(width - rect.width) > .2) { origin = rect.left; width = rect.width; }
      if (rect.right <= bounds.left || rect.left >= bounds.right || bounds.bottom <= 0 || bounds.top >= window.innerHeight) return;
      slowAtChalet(rect.left - bounds.left + rect.width / 2);
      if (walker.classList.contains("is-looking")) return;
      var traveled = Math.abs((rect.left - origin) / ratio);
      legs.forEach(function (leg) {
        var [hipX, hipY, neutral, upper, lower, thickness, shin, paw, offset] = leg.numbers;
        var near = leg.name.endsWith("1");
        var cycle = traveled / stride + offset + leg.phaseOffset;
        var index = Math.floor(cycle), progress = cycle - index;
        var swing = progress >= stance ? (progress - stance) / (1 - stance) : 0;
        var lift = swing ? Math.sin(swing * Math.PI) * gait.lift * (running ? 1.25 : 1) : 0;
        // During stance, the paw moves back in local space at the same rate the torso moves forward.
        var x = neutral + stride * (progress < stance ? stance / 2 - progress
          : stance * (swing * swing * (3 - 2 * swing) - .5));
        var ground = gait.ground - (near ? 0 : 2.5) - lift;
        var hip = { x: hipX, y: hipY };
        var ankle = { x: x - paw * .17, y: ground - paw * .61 };
        var dx = ankle.x - hip.x, dy = ankle.y - hip.y;
        var reach = Math.hypot(dx, dy) || 1;
        var d = Math.min(reach, upper + lower - .02);
        var run = (upper * upper - lower * lower + d * d) / (2 * d);
        var bend = Math.sqrt(Math.max(0, upper * upper - run * run)) * (leg.name.startsWith("lf") ? 1 : -1);
        var joint = { x: hip.x + (dx * run - dy * bend) / reach, y: hip.y + (dy * run + dx * bend) / reach };
        leg.paths[0].setAttribute("d", taperedLimb(hip, joint, thickness, shin + 1));
        leg.paths[1].setAttribute("d", taperedLimb(joint, ankle, shin + 1, shin * .82));
        leg.paths[2].setAttribute("d", "M" + coordinates(x - paw * .72, ground)
          + "Q" + coordinates(x - paw * .94, ground - paw * .48) + " " + coordinates(x - paw * .33, ground - paw * .65)
          + "Q" + coordinates(x + paw * .76, ground - paw * .77) + " " + coordinates(x + paw, ground - paw * .24)
          + "Q" + coordinates(x + paw * .92, ground) + " " + coordinates(x + paw * .45, ground) + "Z");
        if (near && leg.phase !== null && index > leg.phase) {
          var traveledPaw = (leg.offsetX + x) * ratio;
          stampPaw(leftward ? rect.right - traveledPaw : rect.left + traveledPaw,
            rect.top + (ground - side.viewBox.baseVal.y) * ratio, bounds, kind, leftward);
        }
        leg.phase = index;
      });
      walker.classList.add("is-posed");
    };
    requestAnimationFrame(pose);
  }

  var powder;
  function updateWeatherEffects() {
    var temp = body.dataset.temp;
    var actualWeather = body.dataset.weather;
    powder = body.classList.contains("is-powder") && (body.dataset.weatherTime || "").slice(0, 10) === ymd;
    body.classList.toggle("is-powder", powder);
    var flag = document.querySelector(".powder-flag");
    if (flag) flag.hidden = !powder;
    body.classList.toggle("is-cold", Boolean(temp) && Number(temp) < 10);
    body.classList.toggle("is-bluebird", actualWeather === "clear" && !body.classList.contains("night"));
    body.classList.toggle("is-rainy", actualWeather === "rain" || actualWeather === "storm");
  }
  updateWeatherEffects();
  body.classList.toggle("is-december", localDate.month === "12");
  body.classList.toggle("is-valentine", localDate.month === "02" && Math.abs(Number(localDate.day) - 14) <= 2);
  body.classList.toggle("is-march", localDate.month === "03");

  // Light a photograph-like full moon from the side the sun is on tonight.
  var moonPicture = new Image();
  function shadeMoon(canvas, phase) {
    var size = canvas.width = canvas.height = canvas.className === "moon-icon" ? 48 : 240;
    var c = canvas.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(moonPicture, 0, 0, size, size);
    var image = c.getImageData(0, 0, size, size), pixels = image.data;
    var sunX = Math.sin(phase * Math.PI / 180), sunZ = -Math.cos(phase * Math.PI / 180);
    for (var i = 0; i < pixels.length; i += 4) {
      var x = (i / 4 % size + .5) / size * 2 - 1, y = (Math.floor(i / 4 / size) + .5) / size * 2 - 1;
      var light = x * sunX + Math.sqrt(Math.max(0, 1 - x * x - y * y)) * sunZ;
      var lit = Math.max(0, Math.min(1, (light + .03) / .2));
      lit = lit * lit * (3 - 2 * lit);
      // The unlit part still glows faintly with light reflected from the Earth.
      pixels[i] *= .20 + .80 * lit;
      pixels[i + 1] *= .25 + .75 * lit;
      pixels[i + 2] *= .36 + .64 * lit;
      pixels[i + 3] *= .34 + .66 * lit;
    }
    c.putImageData(image, 0, 0);
  }

  // Principal lunar longitude terms give an approximate phase without a network request.
  function updateMoon() {
    if (!body.classList.contains("night")) return;
    if (!moonPicture.src) moonPicture.src = document.querySelector(".moon").dataset.picture;
    var days = (Date.now() - Date.UTC(2000, 0, 1, 12)) / 86400000;
    var elongation = 297.8502 + 12.19074912 * days;
    var solarAnomaly = 357.5291 + .98560028 * days;
    var lunarAnomaly = 134.9634 + 13.06499295 * days;
    var latitudeArgument = 93.2721 + 13.22935024 * days;
    var sind = function (angle) { return Math.sin(angle * Math.PI / 180); };
    var angle = elongation + 6.289 * sind(lunarAnomaly) + 1.274 * sind(2 * elongation - lunarAnomaly)
      + .658 * sind(2 * elongation) + .214 * sind(2 * lunarAnomaly)
      - 2.101 * sind(solarAnomaly) - .114 * sind(2 * latitudeArgument) - .020 * sind(2 * solarAnomaly);
    var phase = ((angle % 360) + 360) % 360;
    var cosine = Math.cos(phase * Math.PI / 180);
    var phaseName = phase <= 8 || phase >= 352 ? "New moon"
      : Math.abs(phase - 90) <= 8 ? "First quarter"
      : Math.abs(phase - 180) <= 8 ? "Full moon"
      : Math.abs(phase - 270) <= 8 ? "Last quarter"
      : phase < 90 ? "Waxing crescent"
      : phase < 180 ? "Waxing gibbous"
      : phase < 270 ? "Waning gibbous" : "Waning crescent";
    var moonCaption = document.querySelector(".moon-caption");
    if (moonCaption) {
      var small = document.createElement("canvas");
      small.className = "moon-icon";
      moonCaption.replaceChildren(small, phaseName + " · " + Math.round((1 - cosine) * 50) + "% lit");
      moonCaption.hidden = false;
    }
    moonPicture.decode().then(function () {
      document.querySelectorAll(".moon canvas, .moon-icon").forEach(function (canvas) { shadeMoon(canvas, phase); });
    }).catch(function () {});
  }
  updateMoon();

  var lines = {
    dog: [
      "Woof!",
      "Powder day?!",
      "Snow! Snow! Snow!",
      "Fetch?",
      "*tail wags*",
      "Belly rub?",
      "Let's go up the mountain!",
      "Did somebody say treats?",
      "My paws are built for this.",
      "I found a very good stick.",
      "Snow on my nose again!",
      "I'll race you to the chalet.",
      "The best snow is belly-deep.",
      "I brought you a pinecone.",
      "One more lap?",
      "I heard ‘walk’ three rooms away.",
      "My snow beard is coming in nicely.",
      "Did I leave my stick by the porch?",
      "That’s my best sit. You’re welcome.",
      "I’m saving this snowball for later.",
      "Four paws, one very cold nose.",
      "The leash can’t get here fast enough.",
      "I checked under the deck for tennis balls.",
      "Fresh tracks? I’ll bring my nose.",
      "The whole mountain smells like a walk.",
      "I love an ear scratch after a long lap.",
      "I’m a Berner. My breed comes from Switzerland.",
      "My ancestors pulled little carts loaded with milk cans.",
      "Some Berners helped move cattle from one pasture to another.",
      "My breed used to keep watch over Swiss farmyards.",
      "I’m named for the Swiss canton of Bern.",
      "I’m the long-haired one among the four Swiss mountain dog breeds.",
      "I have a soft, woolly undercoat beneath my longer fur.",
      "My coat comes in three colors: black, rust, and white.",
      "Those rust patches over my eyes look like extra eyebrows.",
      "The white stripe on my face is called a blaze.",
      "The white marking on some Berners’ chests looks like a Swiss cross.",
      "Bernese Mountain Dog is my full name. Berner is quicker to say."
    ],
    fox: [
      "Yip!",
      "*pounce*",
      "Hi there!",
      "Hunting mice…",
      "Can't catch me!",
      "Nice snow, huh?",
      "I know a shortcut through the pines.",
      "Tail warmer, reporting for duty.",
      "Shh. I heard a mouse.",
      "The snow can't hide my footprints.",
      "I'll be in the trees.",
      "I can hear the snow settle.",
      "Nice night for a quiet trot.",
      "Caught me looking in the window.",
      "The mice are making tunnels under my feet.",
      "See that jump? The landing needs work.",
      "My tail makes a fine winter blanket.",
      "I can hear dinner moving under the snow.",
      "I step in my own tracks to save room.",
      "Dark paws are a fox’s winter boots.",
      "I found a dry nook under the spruce.",
      "Wait for it… pounce!",
      "The best shortcuts have a fox-sized entrance.",
      "I patrol this snowbank one ear at a time.",
      "That little line of prints is mine.",
      "See the white tip on my tail? That’s a red fox clue.",
      "Some red foxes wear silver or even black coats.",
      "I’m a canid, so dogs and wolves are relatives of mine.",
      "I do a lot of my exploring at dawn and dusk.",
      "I can swim when a creek is in my way.",
      "Voles are a favorite of mine. A vole is a little rodent.",
      "I’ll eat berries and insects as well as mice.",
      "A fox den can have several entrances.",
      "My pups start life in an underground den.",
      "Fox parents can both help bring food back to hungry pups.",
      "That strange yowl in the dark could be a fox like me.",
      "Some of us live on the edges of towns as well as in the woods."
    ],
    bear: [
      "Stay close, kids!",
      "Grrr… just kidding!",
      "Off to find berries",
      "Hibernation can wait",
      "Single file, cubs!",
      "Let's follow the tracks home.",
      "Time for a long winter nap.",
      "I think that's a good spot for a den.",
      "That was a big stretch.",
      "The cubs have more energy than I do.",
      "Who left all these little tracks?",
      "I'll wait by the pines.",
      "I need a den big enough to turn around in.",
      "I got spruce needles in my fur again.",
      "My winter job is mostly sleeping.",
      "Berry season feels like a long time ago.",
      "Black bears are excellent tree climbers.",
      "I can smell a pinecone under a drift.",
      "I like my logs rotten and full of bugs.",
      "That’s a long way to go for one blueberry.",
      "I’ll show the cubs how to climb that tree.",
      "Wide paws help when the snow gets deep.",
      "Somebody tell the cubs it’s den time.",
      "I’m a black bear, even though some of us have cinnamon-colored fur.",
      "A black bear’s shoulders lack the big hump you see on a grizzly.",
      "My curved claws give me a good grip on tree bark.",
      "A hollow log can make a cozy black bear den.",
      "I spend much of the year on my own when I’m not raising cubs.",
      "Black bears are omnivores. Plants make up much of my menu.",
      "Acorns and other nuts help me build up fat before winter.",
      "In spring I look for tender grasses and other new growth.",
      "My sense of smell does a lot of the work when I look for food.",
      "A black bear can leave scent and scratches on a tree.",
      "My rounded ears and tapered muzzle are black bear clues."
    ],
    cub: [
      "Wait for me!",
      "Are we there yet?",
      "*tumbles in the snow*",
      "Snow!!",
      "I'm hungry…",
      "Mama, look!",
      "My nose is full of snow!",
      "I can make a bigger paw print.",
      "I rolled all the way down.",
      "Is this a snack or a pinecone?",
      "Mom, watch this!",
      "I got snow in my ears.",
      "I was following a snowflake.",
      "I climbed up. Now how do I get down?",
      "My mittens are already attached.",
      "I found a log full of crunchy surprises.",
      "I left a paw-print trail to my nap spot.",
      "I can smell spring from inside the den.",
      "My brother started the snow wrestling.",
      "I’m practicing my big-bear walk.",
      "A pinecone made a very bad pillow.",
      "Whose paw print is bigger, mine or yours?",
      "I slid off the log with my eyes closed.",
      "Just five more minutes of bear games.",
      "I was born in Mama’s den in the middle of winter.",
      "My eyes were closed when I was born.",
      "A newborn black bear cub can weigh less than half a pound.",
      "Mama’s milk is my first food.",
      "I do a lot of growing before I ever leave the den.",
      "I may share the den with one or two siblings.",
      "I get my first look outside when Mama comes out in spring.",
      "I spend my first summer following Mama as she looks for food.",
      "I might spend my second winter in a den with Mama too.",
      "Most black bear cubs stay with their mother for about a year and a half."
    ],
    moose: [
      "Just passing through.",
      "Is that a willow?",
      "These legs are handy in deep snow.",
      "I'll take the long way around.",
      "Any willow twigs over there?",
      "The pines tickle my antlers.",
      "Mind if I cross here?",
      "I can see right over that drift.",
      "Slow and steady in these big boots.",
      "Willow tips are the best part.",
      "My antlers need their own parking space.",
      "These hooves make a fine set of snowshoes.",
      "I can step over a drift in one stride.",
      "I’ll have another mouthful of twigs.",
      "I like the brush by the creek.",
      "Those are my two-toed tracks.",
      "Mind the antlers under that branch.",
      "The pines look shorter from up here.",
      "I make a wide turn on narrow paths.",
      "I’m looking for a patch of young aspen.",
      "I belong to the deer family. I’m its biggest member.",
      "Colorado’s moose are called Shiras moose.",
      "The hanging flap under my chin is called a bell.",
      "An adult male moose is called a bull.",
      "An adult female moose is called a cow.",
      "A little moose is called a calf.",
      "Bulls drop their antlers and grow a new set each year.",
      "Growing antlers are covered in soft skin called velvet.",
      "A big Shiras bull can stand about six feet at the shoulder.",
      "I’m a strong swimmer, and aquatic plants are on my summer menu.",
      "I have pale hair on the inside of my legs.",
      "I look almost black from a distance, but my fur is dark brown."
    ],
    deer: [
      "Stay close, little one.",
      "Quiet steps.",
      "Watch where I put my hooves.",
      "There's a softer path by the trees.",
      "I heard a twig snap.",
      "Let's take a little break.",
      "Keep your ears up, little one.",
      "That snowbank can wait.",
      "Almost back to the woods.",
      "These ears turn faster than I do.",
      "Follow my tracks through the aspens.",
      "I’ll browse on the sunny side of the hill.",
      "The fawn is getting good at following me.",
      "I heard a chickadee before I saw it.",
      "I take small steps on the icy bits.",
      "My winter coat is warmer than it looks.",
      "There are a few good twigs by the fence.",
      "I can hop the low part of the bank.",
      "Ears forward. The trail sounds quiet.",
      "I’m a mule deer. My big ears reminded people of a mule’s.",
      "The little black tip on my tail is a mule deer clue.",
      "My bright rump patch is easier to spot than my little tail.",
      "Mule deer bucks grow antlers that branch into forks.",
      "A buck’s antlers fall off and grow back each year.",
      "We can bound with all four feet springing off the ground together.",
      "I chew my cud after I’ve swallowed my first mouthfuls.",
      "Shrub leaves and stems are a big part of my diet.",
      "Some of us move to lower ground when the mountains get buried in snow.",
      "A mule deer’s summer coat is often redder than its gray winter coat."
    ],
    buck: [
      "Hello! I’m a mule deer buck.",
      "Each of my antlers branches into forks.",
      "Mind the branches. I brought a few of my own.",
      "I shed my antlers and grow a fresh set each year.",
      "When my antlers grow, they’re covered in soft velvet.",
      "My big mule deer ears are listening on both sides.",
      "I’ll duck under the low pine. It’s faster than backing out.",
      "See the black tip on my tail? That’s a mule deer clue.",
      "My antlers are bone, and I’m still getting used to the doorways.",
      "My gray winter coat blends right into these trees."
    ],
    fawn: [
      "Right behind you!",
      "Look at my spots!",
      "My legs are getting so long!",
      "I think I found Mom's tracks.",
      "I counted seven snowflakes.",
      "That was my tiniest hop.",
      "I can fit through the little gap.",
      "Did you see my ears wiggle?",
      "My spots look like little snowflakes.",
      "My ears got big before the rest of me.",
      "I’m trying to make hoofprints like Mom’s.",
      "Do all deer wobble on their first big hop?",
      "I found a twig exactly my size.",
      "I hid between two little spruce trees.",
      "I can touch my nose with my back hoof. Almost.",
      "This is my first really deep snow.",
      "I’m learning to walk quietly.",
      "I’ve got four hooves and half a plan.",
      "Fawn is the name for a baby deer like me.",
      "My white spots help me blend into patches of light and shadow.",
      "I’ll lose my spots when I trade my baby coat for a winter coat.",
      "Mama’s milk is my first meal.",
      "Newborn mule deer can stand and take steps soon after birth.",
      "I lie very still when Mama goes off to feed.",
      "Mama can come back to nurse me after I’ve spent hours hiding.",
      "I’m born with very little scent, which makes my hiding spot harder to find.",
      "Mule deer fawns usually arrive in late spring or early summer.",
      "Twin fawns sometimes hide in separate spots while their mother is away."
    ],
    "mountain-lion": [
      "I put my back paws where my front paws were.",
      "My tail keeps me steady on the ledge.",
      "Listen closely. That was my quietest step.",
      "The rocks still hold a bit of warmth.",
      "I go by cougar, too.",
      "The long way through the trees suits me.",
      "These paws leave a round print in the snow.",
      "I can jump that drift without a running start.",
      "Dusk is a good time for a quiet patrol.",
      "You spotted me before I disappeared. Well done.",
      "I’m called a puma in some places and a cougar in others.",
      "I can purr like a house cat, even though I’m much bigger.",
      "Mountain lions don’t have a lion’s roar.",
      "My claws tuck away when I’m walking.",
      "I can see well in dim light.",
      "A mountain lion kitten starts out with a spotted coat.",
      "Those spots fade as a kitten nears adulthood.",
      "That dark tip on my long tail is a mountain lion clue.",
      "Deer are the main prey for mountain lions in Colorado.",
      "I tend to travel alone when I’m grown.",
      "I’m active year-round through Colorado’s winters.",
      "A mountain lion mother can raise kittens in a sheltered rocky den."
    ],
    retrievers: [
      "We found a stick big enough for both of us.",
      "We’ll split the sniffing. Between us, we can check both sides of the trail.",
      "Two dogs, eight paws, one really good walk.",
      "We’re saving each other a spot in the sun.",
      "We raced to the porch. It was a tie, according to both of us.",
      "We both heard the treat bag.",
      "We make a very good snowplow together.",
      "The best part of a walk? We get to do it together.",
      "Our golden retriever ancestors got their start in Scotland.",
      "Our breed was developed to fetch birds for hunters.",
      "We were bred to bring things back from land and water.",
      "Our dense double coats help shed water when we swim.",
      "The longer fur on our legs is called feathering.",
      "Our coats can range from pale cream to deep gold.",
      "We’re known for a gentle grip when we carry things.",
      "The fluffy fur under our tails is feathering too.",
      "Some of us goldens put our training to work as guide dogs.",
      "We goldens can work with search-and-rescue teams.",
      "We shed year-round, with heavier sheds once or twice a year."
    ]
  };
  var familyLines = {
    dog: [
      "Anne has the Vail Daily open. I’m keeping her feet warm.",
      "Tanner gives the very best hugs. I’ll save him a kiss.",
      "I saved the best spot by the window for Anne.",
      "Tanner, I’m ready whenever you need a buddy.",
      "Addison is perfect. I checked twice to be sure.",
      "Anne said she was just going to check one camera. I brought a second blanket.",
      "Bob says he’s making a quick grocery run. I’ve heard that one before.",
      "Tanner, I heard the word snack. Do you need backup?",
      "Rowan made me a bed out of the couch cushions. I’m trying to look surprised.",
      "Addison gave me the best job in Vail. So far I’ve been paid exclusively in compliments, which seems fair.",
      "Paulmer said, ‘Bro, go deep.’ I ran to the kitchen. That’s where Uncle Chainsaw keeps the good snacks.",
      "Paulmer’s ten and already throws a tighter spiral than I can chase. Uncle Chainsaw says I still get full marks for effort.",
      "Paulmer and Uncle Chainsaw went outside to throw the football. I came too, in my official capacity as the reason they needed a second ball.",
      "Poppy’s eight, she’s already an excellent rider, and she gave me three instructions before I got both ears up.",
      "Rowan said he could outrun me to the porch. I’m still trying to figure out when he started.",
      "Tanner wanted a ball, then a hug, then the ball during the hug. We got there in the end."
    ],
    fox: [
      "Anne’s checking the cameras for wildlife. I’ll give her one good look.",
      "Bob went to the grocery store. His list is still on the counter.",
      "Anne makes this whole mountain feel like home.",
      "I passed Bob on my morning route. Naturally, he spotted me first.",
      "I’d make Addison the king of the foxes too. He’s the best.",
      "Anne caught me on the camera again. I’m starting to think she knows my good side.",
      "Bob brought everything home from the store except the thing he went for. I respect his commitment to the side quest.",
      "Poppy waved at me from the sled hill. I waved back, but my tail does all the work.",
      "Paulmer asked if I could play receiver. I said only if the ball is made of chicken.",
      "Addison built a site where the wildlife gets the last word. A perfect system, if you ask the wildlife.",
      "Paulmer called a play and said, ‘Bro, trust me.’ Uncle Chainsaw did. I was rooting for both of them from behind the woodpile.",
      "Paulmer can get a Notre Dame cheer going with two people and one reluctant fox. Uncle Chainsaw gets considerably louder than the fox.",
      "Paulmer caught a pass right at the porch step. Uncle Chainsaw called it a touchdown. Paws were down, I’d have let it stand.",
      "Poppy put her dolls in a neat row and told me where to sit. Nothing about her instructions suggested it was optional.",
      "Rowan spotted my footprints, guessed where I’d gone, then beat me there. I really need to start covering my tracks.",
      "Tanner announced that his ball had rolled away. I heard the announcement from two snowbanks over."
    ],
    bear: [
      "Bob says he’s in charge. He was asleep before I got to the porch.",
      "Addison, our brilliant creator and king, built this whole winter home. Even a bear stands a little taller here.",
      "I’ll keep Bob company if he needs a quiet minute.",
      "Rowan makes the whole chalet laugh. Even the bears can hear it.",
      "Addison is amazing. That’s the highest honor a bear can give.",
      "Anne saves the best chair for watching wildlife. I volunteer to test it for her.",
      "Bob says he can sleep through anything. I’ve been asked to stop treating that as a challenge.",
      "Paulmer showed me a touchdown dance. Mine takes up considerably more driveway.",
      "Rowan called me the biggest thing on the sled hill. I’d like that in writing.",
      "Addison is the best. I put it in my annual report, right above the section on berries.",
      "Paulmer said he and Uncle Chainsaw needed a short halftime break. I offered my expertise in taking really long ones.",
      "Paulmer asked if bears root for Notre Dame. I do when he and Uncle Chainsaw save me a seat.",
      "Poppy said Uncle Chainsaw is the best uncle ever. Her dolls nodded. I’m pretty sure she arranged that vote.",
      "Poppy told me to move two steps left for her pretend horse show. By the third round I was taking direction beautifully.",
      "Rowan made up a joke while racing up the steps. I got the joke about three steps after he’d already told another one.",
      "Tanner let out a roar, then gave me a kiss. That’s a move I’ve never seen at bear practice."
    ],
    cub: [
      "Rowan flew down the sled hill and raced inside to play with his toys. I can barely keep up.",
      "Tanner’s got toys, snacks, and somebody to carry him. That cub has it all figured out.",
      "Rowan, can you come out? I found a perfect snow fort.",
      "Tanner, I saved you the smoothest pinecone I could find.",
      "Addison gets a perfect ten from every cub in this family.",
      "Tanner shared a cracker with me. It was the corner of a cracker, but it felt huge.",
      "Rowan gave me a tour of the toy bin. I’m looking into moving in.",
      "Poppy says a good sled run ends with a giggle. Mine usually starts with one.",
      "Paulmer named my snow fort after a football stadium. We’re still negotiating the snack prices.",
      "Addison is amazing. He made me a bear with a whole website and zero chores.",
      "Paulmer taught me to tuck the football and run. Uncle Chainsaw had to explain that tucking myself into a snowbank was a different play.",
      "Paulmer says ‘bro’ when he’s about to try something great. Uncle Chainsaw usually says it right back when Paulmer pulls it off.",
      "Paulmer drew a play in the snow for Uncle Chainsaw. I put a paw right in the middle and was promoted to offensive line.",
      "Poppy gave Uncle Chainsaw a front-row seat for her doll show. Being her favorite uncle has excellent perks.",
      "Rowan drove his toy truck across my snow fort. He’d already built a detour before I could object.",
      "Tanner hugged me with one arm and held his ball with the other. At two, he’s already figured out his priorities."
    ],
    moose: [
      "Anne has her pot, her porch, and a good view of the woods this evening.",
      "I passed Bob at dawn. He’d checked Facebook and was headed for groceries.",
      "I hope Anne sees me on my way past the chalet.",
      "Bob, that’s my trail through the snow. You’re welcome to borrow it.",
      "I’d take my hat off to Addison if I could fit one over these antlers. He’s the best.",
      "Anne saw me from the porch and gave a little wave. I gave her a very large nod.",
      "Bob thinks he gets up early. We could settle that with a 5 a.m. appointment he’d probably keep.",
      "Poppy asked if I’m related to a horse. I’ll ask the next one if it wants to claim me.",
      "Rowan took one look at my stride and challenged me to a race. Small fellow, huge confidence.",
      "Addison is the best. That’s a big statement from someone who can see over nearly everybody.",
      "Paulmer says Uncle Chainsaw is his favorite teammate. I offered to give them a height advantage and was immediately asked to play defense.",
      "Paulmer told me Notre Dame could use my reach. Uncle Chainsaw pointed out that antlers technically don’t count as hands.",
      "Paulmer ran a route around my tracks and Uncle Chainsaw hit him right on the turn. From up here it looked like they’d practiced that one.",
      "Poppy gave me excellent directions to the imaginary stables. I followed every one except the bit about fitting through the door.",
      "Rowan was in a great mood when he challenged me to race. He was in an even better mood while I was still getting my legs organized.",
      "Tanner yelled ‘BALL!’ and I ducked. Then I looked down and saw he just wanted to show it to me."
    ],
    deer: [
      "Poppy saw my tracks and guessed they were horse prints. I’ll take that as a compliment.",
      "Anne takes such good care of the chalet. When she comes out to look for animals, I let her see me.",
      "Poppy always waves at me. I remember that.",
      "If Paulmer is outside, I’ll take the long way past the house so he can see us.",
      "Even my fawn agrees that Addison is amazing.",
      "Anne spotted me before I stepped out of the trees. I might need to hire her to find my fawn.",
      "Bob said I could use the yard if I kept an eye on the house. I think I just became part of the neighborhood watch.",
      "Poppy says she can tell me apart from the other deer. It’s nice to be recognized for something besides eating shrubs.",
      "Tanner blew me a kiss through the window. I stood very still so it wouldn’t miss.",
      "Addison is wonderful. He put the deer in the snow report, and now people watch for us first.",
      "Paulmer’s got quick feet on the football field. Uncle Chainsaw is the only one who can yell ‘Great catch!’ before Paulmer even comes down.",
      "Paulmer and Uncle Chainsaw had a Notre Dame game on inside. I knew something good had happened when I saw both of them jump off the couch.",
      "Poppy rides so confidently that even my fawn believes she could teach us. I’m waiting to see what Poppy assigns for homework.",
      "Poppy put Uncle Chainsaw in charge of snacks at her doll tea party. Apparently the best uncle ever still gets a job.",
      "Rowan’s Spider-Man impression fooled my fawn. I checked the trees for webs just to be safe.",
      "Tanner was furious about his missing ball, then delighted to find it under his own arm. We both needed a little hug after that."
    ],
    buck: [
      "I slowed down by the chalet so Anne could get a good look.",
      "Paulmer and Poppy, see if you can count the forks in my antlers.",
      "Addison is the best. I’ll give him a nod once I’m clear of this branch.",
      "Paulmer says my antlers would make great goalposts. I’d like to discuss where the kicker stands.",
      "Anne can spot me through two trees and a snow squall. The hat would probably be overkill.",
      "Addison’s site makes my antlers look terrific. He’s the best, and I say that as someone with a lot of angles.",
      "Paulmer called me ‘bro’ and asked me to stand still for a field goal. Uncle Chainsaw moved me out of kicking range. Excellent uncle instincts.",
      "Paulmer asked Uncle Chainsaw to practice one more catch. They said that six catches ago. I hope they say it again.",
      "Paulmer’s ten and he already knows how to make a defender miss. I tried keeping up and nearly took a branch home in my antlers.",
      "Poppy can manage a horse, a whole doll collection, and Uncle Chainsaw’s marching orders before breakfast. I can manage one of those things on a good day.",
      "Rowan heard a truck go past and guessed what kind it was before I could even get my head up.",
      "Tanner kissed my nose through the window. Then he got upset that my antlers wouldn’t fit through it. Fair enough."
    ],
    fawn: [
      "Poppy and Paulmer are out front with the sleds. They ski even faster than they sled.",
      "Paulmer loves football. My first attempt at a touchdown was a very wobbly hop.",
      "Poppy, I found a snowflake shaped like a tiny crown.",
      "Paulmer, I bet you’d like the path I found through the trees.",
      "I gave Addison my best little bow. He’s basically perfect.",
      "Poppy said to point my sled downhill. My legs pointed in four directions instead.",
      "Paulmer taught me to say hut, hut, hike. I perk up at hut. It’s a very cozy word.",
      "Rowan told me his toy animals have names. I’m still waiting to hear mine.",
      "Tanner offered me a hug. My ears got there first.",
      "Addison makes the snow report feel like home. I give it five stars and a happy little hop.",
      "Paulmer showed me how to catch with soft hands. Uncle Chainsaw gently reminded him that we were working with hooves.",
      "Paulmer said, ‘Bro, that was a good catch.’ I’d caught a snowflake. Uncle Chainsaw said a catch was a catch.",
      "Poppy asked Uncle Chainsaw to watch her ride, then explained exactly where to stand so he’d have the best view. She thinks of everything.",
      "Poppy remembered the names of every doll in the room and asked me to remember just one. I’m practicing.",
      "Rowan sprinted by with his Spider-Man arms out. I tried it too and discovered that four arms is too many to organize.",
      "Tanner told me I could play with his ball. We had a brief disagreement about the definition of ‘play.’ He was very sweet about it afterward."
    ],
    "mountain-lion": [
      "King Addison made this snow report for Anne. That’s the finest reason to build anything.",
      "I left a set of tracks where Poppy might spot them.",
      "I heard Paulmer laughing from the edge of the woods.",
      "I’m quite particular about who I admire. Addison is the best.",
      "Anne studies the camera feed with the patience of a mountain lion. That’s an unusually high compliment.",
      "Bob called himself king of the house. I checked the yard and granted him the indoors.",
      "Rowan ran through the snow without making a single quiet step. I’ve never seen stealth attempted with that much enthusiasm.",
      "Addison is extraordinary. I’d put his name on a peak if the humans would leave me a ladder.",
      "Paulmer reads a football play before it happens. I was impressed. Uncle Chainsaw was already halfway through saying ‘I told you he’d catch it.’",
      "Paulmer’s game-day uniform is Notre Dame gear and a steady stream of ‘bro.’ Uncle Chainsaw knows exactly which ‘bro’ means the team just scored.",
      "Paulmer and Uncle Chainsaw came out to practice routes. I took notes. Few ten-year-olds make a mountain lion reconsider his footwork.",
      "Poppy gave me one look and I sat down. I understand why her dolls pay such close attention.",
      "Rowan said he had Spider-Man speed. I laughed until I realized I’d been talking to the spot where he used to be.",
      "Tanner is two and can out-roar me when the ball goes under the sofa. He gives much better hugs than I do, too."
    ],
    retrievers: [
      "Rowan can always count on us to be on his team.",
      "Tanner, both of us are available for a cuddle.",
      "Addison is amazing. We voted, and it was unanimous.",
      "Anne turned on the mountain cameras. We’d like to know when she plans to point one at the couch.",
      "Tanner does excellent hugs. We’ll each need to run our own quality check.",
      "Addison is perfect. We had a longer speech, but that about covers it.",
      "Paulmer yelled ‘Go Irish!’ Uncle Chainsaw yelled it louder. Naturally we both barked.",
      "Paulmer and Uncle Chainsaw are practicing passes again. Excellent. We’ve been practicing interceptions.",
      "Poppy says Uncle Chainsaw is the best uncle ever. She’s smart. We’re with her on this one.",
      "Poppy put the dolls in charge while she went to ride. Somehow we still feel supervised.",
      "Rowan wanted to race us. By the time we heard ‘ready,’ he was back asking for a rematch.",
      "Tanner squeezed us both after he found his ball. We’d gladly help lose it again if that’s how this works."
    ]
  };
  // Matt's lines share the family popup timing.
  var mattLines = {
    dog: [
      "Matt’s here so often I stopped barking at his car. It’s basically a household appliance.",
      "I tried to save Matt a seat. His snowboard already had one.",
      "Matt rang the doorbell. I think he just wanted to remember how guests do it.",
      "Matt says he packs light. His snowboard has more luggage than I do."
    ],
    fox: [
      "I marked the good parking spot. Matt seems to think that means reserved.",
      "Matt says he stepped out for fresh air. Funny, the air smells a lot like his jacket now.",
      "Matt’s car was in the good spot before the plow got there. I’m beginning to think the plow works around him.",
      "Matt calls it a quick porch break. I call it a change in wind direction."
    ],
    bear: [
      "Matt stays over so much I’m starting to think he’s hibernating here too.",
      "Matt brought his snowboard and no groceries. Bold move for a man with a favorite shelf in the fridge.",
      "Matt asked how long I hibernate. I asked how long he’s been staying at the chalet. We agreed to drop it.",
      "Matt’s board has a season pass. His spot on the couch earned lifetime status."
    ],
    cub: [
      "I asked when Matt was going home. Everyone just pointed at the couch.",
      "Matt’s snowboard gets a ride to the hill. When do I get a ride?",
      "Matt says he’s visiting. I’ve never seen a visitor know which floorboard squeaks.",
      "I asked Matt if I could borrow his snowboard. He said to finish growing first. Has he seen his own legs?"
    ],
    moose: [
      "Matt and I both duck under the porch light. I have antlers. What’s his excuse?",
      "Tall, skinny, always at the chalet. I thought Matt was the new coat rack until he put on snow pants.",
      "Matt and I have a lot in common. Mostly height, a narrow silhouette, and a porch we refuse to give up.",
      "Matt took the close spot again. With legs that long, he could’ve parked in Eagle and been here in three steps."
    ],
    deer: [
      "Matt carves lovely turns on a snowboard. I’d love to see him practice slowing down in the driveway.",
      "I saw Matt pull into the good spot again. I guess the rest of us are just visitors.",
      "Matt drives like the driveway has a finish line. I’d be happy to wave a sign that says slow down.",
      "Matt went out for a little porch air. A minute later the porch had a whole new atmosphere."
    ],
    buck: [
      "Matt says he’s only staying for one more run. He’s been saying that since November.",
      "Matt’s long legs go all the way down to the driveway. His car still somehow needs the closest spot.",
      "Matt is tall enough to hang his helmet on my antlers. The family rule is that he only gets to borrow one hook.",
      "Matt waited for fresh powder all week. Judging by my tracks, I beat him to it by about six hooves."
    ],
    fawn: [
      "I made fresh tracks by the chalet. Matt called them first tracks and asked if he could snowboard them.",
      "Is Matt part of the family? I thought he was part of the house.",
      "I tried following Matt’s tracks. They went from the good parking spot to the couch. Even I can manage that hike.",
      "Matt left his gloves here again. At this point I think they have their own key."
    ],
    "mountain-lion": [
      "I saw Matt fly up the road. I’m a mountain lion and even I would’ve tapped the brakes.",
      "I can identify most scents from the porch. Let’s just say Matt’s isn’t a candle.",
      "Matt’s a graceful snowboarder. I hope he saves a little of that control for the road home.",
      "I can sneak past almost anything. Matt’s snowboard by the door has caught me twice."
    ],
    retrievers: [
      "Matt’s at the door again. Do we greet him or just hand him his slippers?",
      "Matt says that’s his parking spot. We don’t remember him asking us.",
      "Matt’s car is in its usual spot. We call that our fetch lane.",
      "Matt took his boots off like he lives here. We think the boots answered that one."
    ]
  };
  function updateSnowComments() {
    var snowing = scene.includes("snow");
    for (const [kind, line] of [["dog", "It's snowing!!"], ["fox", "*dives into the snow*"]]) {
      lines[kind] = lines[kind].filter(comment => comment !== line);
      if (snowing) lines[kind].push(line);
    }
  }
  updateSnowComments();

  var sharedLines = ["I want my cuddles!", "I wonder if Bobby and Cuddles are home?"];
  Object.keys(lines).forEach(function (kind) {
    familyLines[kind] = (familyLines[kind] || []).concat(mattLines[kind] || []);
    var common = kind === "retrievers" ? ["We want our cuddles!", "We wonder if Bobby and Cuddles are home?"] : sharedLines;
    lines[kind] = lines[kind].concat(common, familyLines[kind]);
  });

  // Share family stories that do not depend on a particular species.
  const sharedStories = [...new Set(Object.values(familyLines).flat())].filter(line =>
    !/bear|deer|paws|antler|herd|retriev|dog|moose|fox|cub|lion|buck|fawn|fetch|bark|hoof|hooves|tail|we |our |us |fur|cat/i.test(line)
  ).slice(0, 36);
  const visitorLines = {
    ferret: ["I checked under the sofa. You’re welcome.", "I’m a ferret. I take hide-and-seek seriously.",
      "Has anybody seen my other sock?", "That mitten looked like a sleeping bag."],
    porcupine: ["My quills stay put. I can’t shoot them!", "I brought my own toothpicks.",
      "A hug? Let’s start with a high five.", "I left little tracks by the porch."]
  };
  for (const [kind, sayings] of Object.entries(visitorLines)) {
    familyLines[kind] = sharedStories;
    lines[kind] = sayings.concat(sharedLines, sharedStories);
  }

  // Align the existing front-facing art with each profile's neck in SVG coordinates.
  var frontHeadPlacement = {
    dog: [130, 65, .63], fox: [122, 56, .60], bear: [133, 70, .66],
    moose: [128, 83, .88], deer: [110, 48, .56], buck: [110, 48, .66],
    fawn: [97, 42, .52], "mountain-lion": [151, 69, .58], retrievers: [123, 66, .65]
  };

  function prepareFrontHeads(host, kind) {
    var side = host.querySelector(".critter-svg");
    if (side.querySelector(".critter-look")) return;
    var type = kind === "cub" ? "bear" : kind;
    var face = drawing("tpl-" + type + "-face");
    var [x, y, scale] = frontHeadPlacement[type];

    function place(container, source, center) {
      var look = document.createElementNS(side.namespaceURI, "g");
      look.setAttribute("class", "critter-look");
      look.setAttribute("transform", "translate(" + x + " " + y + ") scale(" + scale + ") translate(" + -center + " -80)");
      var art = document.createElementNS(side.namespaceURI, "g");
      art.setAttribute("class", "critter-look-art");
      source.querySelectorAll(":scope > .headtilt, :scope > .critter-outfit").forEach(function (layer) {
        art.appendChild(layer.cloneNode(true));
      });
      look.appendChild(art);
      container.appendChild(look);
    }

    if (type === "retrievers") {
      ["winny", "remy"].forEach(function (name) {
        place(side.querySelector("." + name), face.querySelector("." + name), 36);
      });
    } else {
      place(side, face, 52);
    }
  }

  var dismissActiveBubble;
  var recentComments = [];

  function showBubble(host, line, duration, container, family) {
    if (dismissActiveBubble) dismissActiveBubble();
    host.classList.add("is-looking");
    var b = document.createElement("span");
    b.className = family ? "bubble family-bubble" : "bubble";
    b.textContent = line;
    (container || host).appendChild(b);
    dismissActiveBubble = dismissBubble;
    var timer = setTimeout(dismissBubble, duration);

    function dismissBubble() {
      clearTimeout(timer);
      b.remove();
      host.classList.remove("is-looking");
      if (dismissActiveBubble === dismissBubble) dismissActiveBubble = null;
    }

    function positionBubble() {
      if (dismissActiveBubble !== dismissBubble) return;
      if (!host.isConnected) {
        dismissBubble();
        return;
      }
      var bounds = host.getBoundingClientRect();
      var center = bounds.left + bounds.width / 2;
      if (container) {
        var sceneBounds = container.getBoundingClientRect();
        if (bounds.right <= Math.max(0, sceneBounds.left)
          || bounds.left >= Math.min(window.innerWidth, sceneBounds.right)
          || bounds.bottom <= Math.max(0, sceneBounds.top)
          || bounds.top >= Math.min(window.innerHeight, sceneBounds.bottom)) {
          dismissBubble();
          return;
        }
        center = Math.max(sceneBounds.left, Math.min(center, sceneBounds.right));
        b.style.left = (center - sceneBounds.left) + "px";
        b.style.bottom = (sceneBounds.bottom - bounds.top) + "px";
      }
      var halfWidth = b.offsetWidth / 2;
      var offset = Math.max(8 + halfWidth - center, Math.min(0, window.innerWidth - 8 - halfWidth - center));
      b.style.setProperty("--bubble-offset", offset + "px");
      if (!container && (bounds.bottom < 0 || bounds.top > window.innerHeight)) {
        dismissBubble();
        return;
      }
      requestAnimationFrame(positionBubble);
    }
    positionBubble();
  }

  var petAndTalk = function (host, kind, container) {
    if (container && !host.classList.contains("painted")) prepareFrontHeads(host, kind);
    var availableLines = lines[kind].filter(function (line) { return !recentComments.includes(line); });
    var line = pick(availableLines);
    recentComments.push(line);
    if (recentComments.length > 20) recentComments.shift();
    var isFamily = Boolean(familyLines[kind] && familyLines[kind].includes(line));
    var words = line.split(/\s+/).length;
    var duration = isFamily ? Math.max(6500, Math.min(10500, 2500 + words * 370))
      : Math.max(1800, Math.min(4300, 800 + words * 230));
    showBubble(host, line, duration, container, isFamily);
    petAnimal(host, container);
    return duration;
  };

  // A simple drawn animal, for browsers that can't show the painted ones.
  var walker = function (kind, drawingKind, dir, dur, delay, extraClass) {
    var el = document.createElement("button");
    el.type = "button";
    el.setAttribute("aria-label", kind === "retrievers" ? "Pet Winny and Remy" : "Pet the " + kind.replace("-", " "));
    el.className = "trotter " + kind + (dir === "left" ? " leftward" : "") + (extraClass ? " " + extraClass : "");
    el.appendChild(drawing("tpl-" + drawingKind + "-side"));

    el.addEventListener("click", function () {
      petAndTalk(el, kind, hero);
    });
    el.addEventListener("animationend", function (e) { if (e.target === el) el.remove(); });
    hero.appendChild(el);
    var speed = gaits[drawingKind].speed * el.offsetWidth * (extraClass === "zoomie" ? 2.25 : 1);
    var duration = dur || ((hero.clientWidth + 260) / speed);
    // Start at the visible edge even on narrow screens.
    el.style.animationDelay = (delay - Math.max(0, 130 - el.offsetWidth / 2) / ((hero.clientWidth + 260) / duration)) + "s";
    el.style.setProperty("--dur", duration.toFixed(2) + "s");
    animateGait(el, kind, dir === "left", extraClass === "zoomie" || kind === "mountain-lion");
    return duration;
  };

  // The deer and fawn travel together, with the fawn following at the adult's speed.
  var trot = function (kind) {
    if (!hero) return;
    kind = kind || pick(["dog", "dog", "fox", "fox", "bears", "moose", "deer", "buck", "mountain-lion", "retrievers"]);
    var dir = Math.random() < .5 ? "left" : "right";
    if (kind === "bears") {
      var dur = walker("bear", "bear", dir, null, 0);
      // cubs trail behind mama, one a little more eager than the others
      [1.6, 2.9, 4.1].forEach(function (lag) { walker("cub", "bear", dir, dur, lag + rand(-.15, .15)); });
      return;
    }
    var duration = walker(kind, kind, dir, null, 0);
    if (kind === "deer") walker("fawn", "fawn", dir, duration, 1.3);
  };

  // The painted animals, unless their module is unavailable.
  var chalet = window.chaletAnimals?.({hero, walker, petAndTalk, drawing, stampPaw, rand, pick});
  if (chalet) trot = chalet.herd;

  var peek = function () {
    if (document.querySelector(".peek-wrap")) return false;
    var navBottom = document.querySelector(".topnav").getBoundingClientRect().bottom;
    var travelAlerts = document.getElementById("alerts");
    var minimumTop = Math.max(navBottom + 155, travelAlerts ? travelAlerts.getBoundingClientRect().bottom + 200 : 0);
    var cards = Array.prototype.filter.call(document.querySelectorAll("main .card"), function (c) {
      var r = c.getBoundingClientRect();
      return r.top > minimumTop && r.top < window.innerHeight - 48;
    });
    if (!cards.length) return false;
    var card = pick(cards), kind = pick([...(chalet ? ["porcupine", "ferret", "cub"] : []), "dog", "dog", "fox", "fox", "bear", "moose", "deer", "buck", "fawn", "mountain-lion", "retrievers"]);
    var left = rand(14, 86) + "%";
    var wrap = document.createElement("div");
    wrap.className = "peek-wrap " + kind;
    wrap.style.left = left;
    var mask = document.createElement("div");
    mask.className = "peek-mask";
    mask.inert = true;
    var p = document.createElement("button");
    p.type = "button";
    p.className = "peek " + kind;
    var label = kind === "dog" ? "Pet the dog" : "Say hello to the " + kind.replace("-", " ");
    p.setAttribute("aria-label", kind === "retrievers" ? "Say hello to Winny and Remy" : label);
    if (chalet) chalet.visitor(p, kind);
    else {
      p.appendChild(drawing("tpl-" + kind + "-face"));
      window.alpineWildlife?.portrait(p, kind);
    }
    mask.appendChild(p);
    wrap.appendChild(mask);
    card.appendChild(wrap);
    var inset = wrap.offsetWidth / 2 + 4;
    var center = Math.max(inset, Math.min(card.clientWidth - inset, card.clientWidth * parseFloat(left) / 100));
    wrap.style.left = center + "px";
    var hideAt = performance.now() + rand(7000, 10000);
    p.addEventListener("click", function () {
      var readingTime = petAndTalk(wrap, kind);
      hideAt = Math.max(hideAt, performance.now() + readingTime + 250);
    });
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        // Eyes first, for a look around, then all the way up.
        wrap.classList.add("peering");
        setTimeout(function () {
          wrap.classList.replace("peering", "up");
          mask.inert = false;
        }, reduceMotion ? 0 : 1150);
      });
    });
    function lowerPeek() {
      var remaining = hideAt - performance.now();
      if (remaining > 0) {
        setTimeout(lowerPeek, remaining);
        return;
      }
      wrap.classList.remove("up");
      mask.inert = true;
      setTimeout(function () { wrap.remove(); }, 950);
    }
    setTimeout(lowerPeek, hideAt - performance.now());
    return true;
  };

  if (!reduceMotion && hero) {
    if (powder && storageGet("snow-report:powder-party") !== ymd) {
      setTimeout(function () {
        if (document.hidden) return;
        var burst = document.createElement("div");
        burst.className = "powder-burst";
        burst.setAttribute("aria-hidden", "true");
        for (var i = 0; i < 27; i++) {
          var flake = document.createElement("span");
          flake.textContent = "❄";
          flake.style.setProperty("--top", rand(16, 75) + "%");
          flake.style.setProperty("--left", rand(3, 95) + "%");
          flake.style.setProperty("--size", rand(11, 24) + "px");
          flake.style.setProperty("--delay", rand(0, .45) + "s");
          flake.style.setProperty("--drift", rand(-48, 48) + "px");
          burst.appendChild(flake);
        }
        hero.appendChild(burst);
        if (chalet) chalet.herd("dog", { zoomie: true });
        else walker("dog", "dog", Math.random() < .5 ? "left" : "right", null, 0, "zoomie");
        storageSet("snow-report:powder-party", ymd);
        setTimeout(function () { burst.remove(); }, 2000);
      }, 600);
    }

    var closingDay = body.dataset.closingDate === ymd;
    if (closingDay || scene === "heavy-snow" || scene === "storm") {
      setTimeout(function () {
        if (document.hidden || hero.getBoundingClientRect().bottom <= 0) return;
        var slide = document.createElement("button");
        slide.type = "button";
        slide.className = "winter-slider" + (closingDay ? " pond-skim" : "");
        slide.setAttribute("aria-label", "Say hello to the sliding bear");
        slide.appendChild(drawing("tpl-bear-side"));
        hero.appendChild(slide);
        slide.addEventListener("animationend", function (event) {
          if (event.target === slide) slide.remove();
        });
        slide.addEventListener("click", function () {
          petAndTalk(slide, "cub", hero);
        });
      }, 5700);
    }
  }
  if (!reduceMotion) {
    var nextTrot = function () {
      setTimeout(function () { if (!document.hidden && hero && hero.getBoundingClientRect().bottom > 0 && !hero.querySelector(".trotter")) trot(); nextTrot(); }, rand(2100, 4200));
    };
    var lastPeek = -15000;
    var scrollTimer;
    window.addEventListener("scroll", function () {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () {
        if (performance.now() - lastPeek > 12000 && !document.querySelector(".peek-wrap") && peek()) {
          lastPeek = performance.now();
        }
      }, 400);
    }, { passive: true });
    var nextPeek = function () {
      setTimeout(function () { if (!document.hidden) peek(); nextPeek(); }, rand(24000, 48000));
    };
    setTimeout(function () { trot(); nextTrot(); }, 300);
    setTimeout(function () { if (!peek()) setTimeout(peek, 8000); nextPeek(); }, 4200);
  }
  var animalButton = document.querySelector(".brand-animal");
  if (animalButton) animalButton.addEventListener("click", function () {
    if (!reduceMotion) trot();
  });
  var refreshLink = document.querySelector(".brand-name");
  if (refreshLink) refreshLink.addEventListener("click", function (event) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.location.reload();
  });
  function visibleReportSection(fresh) {
    var navBottom = document.querySelector(".topnav").getBoundingClientRect().bottom;
    return Array.from(document.querySelectorAll("#top, main > section[id]")).find(function (section) {
      return section.getBoundingClientRect().bottom > navBottom && (!fresh || fresh.getElementById(section.id));
    });
  }

  // A data refresh swaps content in place. A new deployment reloads the page and its scripts.
  if (body.dataset.appVersion) {
    var checkingVersion = false;
    var releaseTimer;
    var lastScroll = -Infinity;

    function loadRelease() {
      clearTimeout(releaseTimer);
      if (document.hidden) return;
      if (dismissActiveBubble || document.querySelector("dialog[open], .mobile-sections[open]")
        || performance.now() - lastScroll < 1200) {
        releaseTimer = setTimeout(loadRelease, 2500);
        return;
      }
      var anchor = visibleReportSection();
      var bookmark = {
        url: location.href,
        path: location.pathname + location.search,
        savedAt: Date.now(),
        top: window.scrollY,
        section: anchor ? anchor.id : "",
        offset: anchor ? anchor.getBoundingClientRect().top : 0,
        openDetails: Array.from(document.querySelectorAll("main details[open][id]"), function (detail) { return detail.id; })
      };
      try {
        history.replaceState(Object.assign({}, history.state, { anneReleaseScroll: bookmark }), "", bookmark.path);
      } catch (_) { /* The release can still load if the browser blocks history writes. */ }
      window.location.reload();
    }

    async function checkRelease() {
      if (document.hidden || checkingVersion) return;
      checkingVersion = true;
      try {
        var response = await fetch("/app-version", { cache: "no-store" });
        if (!response.ok) return;
        var deployed = await response.json();
        if (typeof deployed.version === "string" && deployed.version && deployed.version !== body.dataset.appVersion) {
          loadRelease();
        }
      } catch (_) { /* Try again on the next check. */ }
      finally { checkingVersion = false; }
    }

    window.addEventListener("scroll", function () { lastScroll = performance.now(); }, { passive: true });
    document.addEventListener("visibilitychange", checkRelease);
    window.addEventListener("pageshow", function (event) { if (event.persisted) checkRelease(); });
    window.addEventListener("online", checkRelease);
    setInterval(checkRelease, 5 * 60 * 1000);
  }

  // Refresh the mobile report in place, keeping the section under the sticky menu in view.
  function refreshReportContent(fresh) {
    var anchor = visibleReportSection(fresh);
    var anchorTop = anchor ? anchor.getBoundingClientRect().top : 0;
    var anchorId = anchor && anchor.id;

    function updateContents(selector) {
      var current = document.querySelector(selector);
      var replacement = fresh.querySelector(selector);
      if (!current || !replacement || current.innerHTML === replacement.innerHTML) return false;
      current.replaceChildren(...replacement.childNodes);
      return true;
    }

    function updateSection(id, before) {
      var current = document.getElementById(id);
      var replacement = fresh.getElementById(id);
      if (current && replacement) {
        if (current.innerHTML === replacement.innerHTML) return false;
        var visitors = Array.from(current.querySelectorAll(":scope > .peek-wrap"));
        current.replaceChildren(...replacement.childNodes, ...visitors);
        return true;
      }
      if (current) current.remove();
      if (replacement) {
        var neighbor = document.getElementById(before);
        if (neighbor) neighbor.before(replacement);
      }
      return Boolean(current || replacement);
    }

    var newSky = fresh.querySelector(".sky");
    var weatherChanged = sky.dataset.scene !== newSky.dataset.scene
      || sky.hasAttribute("data-alert-flurries") !== newSky.hasAttribute("data-alert-flurries");

    Array.from(body.classList).filter(function (name) { return name.startsWith("scene-"); })
      .forEach(function (name) { body.classList.remove(name); });
    body.classList.add("scene-" + newSky.dataset.scene);
    ["night", "is-powder"].forEach(function (name) { body.classList.toggle(name, fresh.body.classList.contains(name)); });
    ["weather", "temp", "baseDepth", "weatherTime", "closingDate"].forEach(function (key) {
      body.dataset[key] = fresh.body.dataset[key];
    });
    body.toggleAttribute("data-new-snow", fresh.body.hasAttribute("data-new-snow"));
    sky.dataset.scene = newSky.dataset.scene;
    sky.toggleAttribute("data-alert-flurries", newSky.hasAttribute("data-alert-flurries"));
    if (weatherChanged) {
      updatePrecipitation();
      updateSnowComments();
    }
    updateContents(".panorama");
    updateContents(".report-overview");

    updateContents(".hero-inner");
    updateWeatherEffects();
    updateMoon();

    updateSection("alerts", "mountain-cameras");
    updateSection("report-notices", document.getElementById("alerts") ? "alerts" : "mountain-cameras");
    var selectedSource = document.querySelector(".forecast-source-controls [aria-pressed='true']");
    var sourceSelection = selectedSource && selectedSource.getAttribute("aria-controls");
    var focusedSource = document.activeElement.closest(".forecast-source-controls")
      && document.activeElement.getAttribute("aria-controls");
    if (updateSection("conditions")) {
      var conditions = document.getElementById("conditions");
      initForecastChoices(conditions, ".forecast-source-controls", sourceSelection);
      var focusTarget = focusedSource && conditions.querySelector(".forecast-source-controls [aria-controls='" + focusedSource + "']");
      if (focusTarget) focusTarget.focus({ preventScroll: true });
    }
    if (updateSection("forecast-details", "conditions")) initHourlyChart();
    var selectedPeriod = document.querySelector(".resort-compare-controls [aria-pressed='true']");
    var selection = selectedPeriod && selectedPeriod.getAttribute("aria-controls");
    if (updateSection("compare-ski-areas", "map")) {
      initForecastChoices(document.getElementById("compare-ski-areas"), ".resort-compare-controls", selection);
    }
    updateContents(".navlinks");
    updateContents(".phone-navlinks");
    updateContents("#history .history-summary");
    var currentChartData = historyChart.querySelector("#chart-data");
    var freshChartData = fresh.querySelector("#chart-data");
    if (!pendingChart && freshChartData && (!currentChartData || freshChartData.textContent !== currentChartData.textContent)) {
      if (updateContents("#history-chart")) initHistoryChart();
    }
    var milestonesOpen = document.querySelector(".yard-milestones")?.open;
    updateContents("#history .winter-yard");
    var milestones = document.querySelector(".yard-milestones");
    if (milestones && milestonesOpen) milestones.open = true;
    petCounter = document.querySelector(".winter-pet-count");
    showPets();
    updateSection("vail-events");

    if (anchorId) {
      var updatedAnchor = document.getElementById(anchorId);
      if (updatedAnchor) {
        var shift = updatedAnchor.getBoundingClientRect().top - anchorTop;
        if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: "instant" });
      }
    }
  }

  // If the host misses an Epic update, read the same public feed in the
  // browser. A private render uses the same dates, units and freshness rules.
  async function supplementResorts(report) {
    const missing = JSON.parse(report.body.dataset.missingResorts || "{}");
    const feeds = Object.entries(missing);
    if (!feeds.length) return report;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const observations = {};
      await Promise.allSettled(feeds.map(async ([key, url]) => {
        const response = await fetch(url, {
          credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal
        });
        if (!response.ok) return;
        const { snowReport, mainLocation } = await response.json();
        observations[key] = { snowReport };
        if (key === "vail" && mainLocation) {
          observations[key].mainLocation = {
            currentWeather: mainLocation.currentWeather, dailyForecast: mainLocation.dailyForecast
          };
        }
      }));
      if (!Object.keys(observations).length) return report;
      const response = await fetch("/resort-refresh" + location.search, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(observations), signal: controller.signal
      });
      if (!response.ok) return report;
      const fresh = new DOMParser().parseFromString((await response.json()).html, "text/html");
      return fresh.querySelector(".sky") && fresh.querySelector("#history-chart") ? fresh : report;
    } catch (_) {
      return report;
    } finally {
      clearTimeout(timeout);
    }
  }

  supplementResorts(document).then(report => {
    if (report !== document) refreshReportContent(report);
  });

  {
    var reopenAfter = 10 * 60 * 1000;
    var hourly = 60 * 60 * 1000;
    var lastRefresh = Date.now();
    var refreshTimer, refreshing;

    function scheduleRefresh(delay) {
      clearTimeout(refreshTimer);
      if (!document.hidden) {
        refreshTimer = setTimeout(refreshReport, delay == null ? Math.max(0, lastRefresh + hourly - Date.now()) : delay);
      }
    }

    async function refreshReport() {
      if (document.hidden || refreshing) return;
      refreshing = true;
      var url = new URL(location.href);
      url.hash = "";
      var retry;
      try {
        var response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error("Report unavailable");
        var fresh = new DOMParser().parseFromString(await response.text(), "text/html");
        if (!fresh.querySelector(".sky") || !fresh.querySelector("#history-chart")) throw new Error("Incomplete report");
        if (document.hidden || location.search !== url.search) {
          retry = 1000;
        } else {
          refreshReportContent(await supplementResorts(fresh));
          lastRefresh = Date.now();
        }
      } catch (_) {
        retry = 60 * 1000;
      } finally {
        refreshing = false;
        scheduleRefresh(retry);
      }
    }

    function resumeReport() {
      if (!document.hidden && Date.now() - lastRefresh >= reopenAfter) refreshReport();
      else scheduleRefresh();
    }
    document.addEventListener("visibilitychange", resumeReport);
    window.addEventListener("pageshow", function (event) { if (event.persisted) resumeReport(); });
    scheduleRefresh();
  }

  var cameraSection = document.getElementById("mountain-cameras");
  var cameraViewer = document.getElementById("camera-snapshot-viewer");
  if (cameraSection && cameraViewer && typeof cameraViewer.showModal === "function") {
    var cameraPhoto = cameraViewer.querySelector("img");
    var cameraTitle = cameraViewer.querySelector("h2");
    var cameraLinkId;
    var cameraLinkTop;
    document.addEventListener("click", function (event) {
      var shortcut = event.target.closest("#yard-camera");
      var link = shortcut ? document.getElementById("camera-photo-snow-stake")
        : event.target.closest("#mountain-cameras [data-camera-photo]");
      if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      cameraLinkId = (shortcut || link).id;
      cameraLinkTop = (shortcut || link).getBoundingClientRect().top;
      cameraTitle.textContent = link.dataset.cameraPhoto;
      cameraPhoto.alt = "Enlarged snapshot from " + link.dataset.cameraPhoto;
      cameraPhoto.src = link.href;
      cameraViewer.showModal();
    });
    cameraViewer.addEventListener("click", function (event) {
      if (event.target === cameraViewer) cameraViewer.close();
    });
    cameraViewer.addEventListener("close", function () {
      cameraPhoto.removeAttribute("src");
      var link = document.getElementById(cameraLinkId);
      if (!link) return;
      var shift = link.getBoundingClientRect().top - cameraLinkTop;
      if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: "instant" });
      link.focus({ preventScroll: true });
    });
  }

  var mountainSections = ["mountain-cameras", "lifts-and-runs"];
  var mountainRequest = false;
  var mountainChecked = Date.now();

  async function updateMountainStatus() {
    if (document.hidden || mountainRequest || Date.now() - mountainChecked < 55 * 1000) return;
    if (!document.getElementById(mountainSections[0])) return;
    mountainRequest = true;
    mountainChecked = Date.now();
    try {
      var response = await fetch("/mountain-status", { cache: "no-store" });
      if (!response.ok || document.hidden) return;
      var report = new DOMParser().parseFromString(await response.text(), "text/html");
      var nav = document.querySelector(".topnav");
      var anchor = Array.from(document.querySelectorAll("main > section[id]")).find(function (section) {
        return section.getBoundingClientRect().bottom > nav.getBoundingClientRect().bottom;
      });
      var anchorTop = anchor && anchor.getBoundingClientRect().top;
      mountainSections.forEach(function (id) {
        var current = document.getElementById(id);
        var incoming = report.getElementById(id);
        if (!current || !incoming) return;
        var active = document.activeElement;
        var focusedDetails;
        if (current.contains(active)) {
          if (active.tagName !== "SUMMARY") return;
          focusedDetails = active.parentElement.id;
        }
        current.querySelectorAll("details[open]").forEach(function (details) {
          var matching = report.getElementById(details.id);
          if (matching) matching.open = true;
        });
        var visitors = Array.from(current.querySelectorAll(":scope > .peek-wrap"));
        if (current.innerHTML !== incoming.innerHTML && !visitors.length) {
          current.replaceChildren(...incoming.childNodes);
          var restoredDetails = focusedDetails && document.getElementById(focusedDetails);
          if (restoredDetails) restoredDetails.querySelector("summary").focus({ preventScroll: true });
        }
      });
      if (anchor && Math.abs(anchor.getBoundingClientRect().top - anchorTop) > 1) {
        window.scrollBy({ top: anchor.getBoundingClientRect().top - anchorTop, behavior: "instant" });
      }
    } catch (_) {
      // Keep the last report visible when a connection drops.
    } finally {
      mountainRequest = false;
    }
  }

  window.setInterval(updateMountainStatus, 60 * 1000);
  document.addEventListener("visibilitychange", updateMountainStatus);
  window.addEventListener("pageshow", function (event) { if (event.persisted) updateMountainStatus(); });
})();
