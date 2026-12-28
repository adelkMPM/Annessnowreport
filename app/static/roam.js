// Animals cross the snow from one side to the other. Every step covers exactly the ground
// the feet push back, so paws stay planted at any size or speed.
(() => {
  "use strict";
  const source = new URL(document.currentScript.src);
  window.chaletAnimals = function ({ hero, walker, petAndTalk, drawing, stampPaw, rand, pick }) {
    const paintings = window.alpineWildlife;
    if (!hero || !paintings) return null;
    const scenery = hero.querySelector(".panorama");
    const clamp = v => Math.max(0, Math.min(1, v));

    // Two visitors have no painting, so theirs are rendered walk cycles.
    // step: share of the picture's width covered by each frame. floor: where the paws stand.
    const rendered = {
      porcupine: { w: 336, h: 182, count: 28, step: .00465, fps: 32, wide: 82, faces: -1, floor: .957 },
      ferret: { w: 300, h: 139, count: 19, step: .01357, fps: 22, wide: 70, faces: 1, floor: .972 },
    };
    function sheet(kind) {
      const film = rendered[kind];
      return film.ready ||= (async () => {
        film.image = new Image();
        film.image.src = new URL("alpine/wild/" + kind + ".webp" + source.search, source).href;
        await film.image.decode();
        return film;
      })().catch(error => { film.ready = null; throw error; });
    }

    // Families travel together. behind: gap from the leader, in adult body lengths. near: steps toward the viewer.
    const families = {
      bear: [{ kind: "bear" }, { kind: "cub", behind: .92, near: 7 }, { kind: "cub", behind: 1.5, near: 1, size: .92 }],
      deer: [{ kind: "deer" }, { kind: "fawn", behind: .98, near: 6 }],
      retrievers: [{ kind: "retrievers", name: "Winny" }, { kind: "retrievers", name: "Remy", behind: .8, near: 7, size: .96, light: 1.13 }],
    };

    /** Match the painting's light: red, green, blue, colourfulness, then shadow strength. */
    function light(x, tone) {
      const { classList } = document.body, night = classList.contains("night");
      const fair = classList.contains("scene-clear") || classList.contains("scene-partly");
      const dusk = !night && /dusk/.test(scenery.querySelector(".chalet-view")?.src || "");
      let [r, g, b, colour, shadow] = night ? (fair ? [.50, .58, .82, .82, .42] : [.47, .51, .60, .72, .32])
        : dusk ? [.88, .80, .93, 1, .34] : fair ? [1, 1, 1, 1, .34] : [.80, .84, .90, .84, .26];
      if (night || dusk) {
        // Lamplight spills from the front door across the snow.
        const glow = .6 * Math.exp(-(((x - 505) / 120) ** 2));
        r += (.98 - r) * glow; g += (.82 - g) * glow; b += (.66 - b) * glow; colour += (1 - colour) * glow;
      }
      return [[r * tone, g * tone, b * tone, colour], shadow];
    }

    function visitor(member, leftward) {
      const button = document.createElement("button"), body = document.createElement("span");
      button.type = "button";
      button.className = "trotter painted roamer " + member.kind;
      button.setAttribute("aria-label", "Pet " + (member.name || "the " + member.kind.replace("-", " ")));
      body.className = "roamer-body";
      if (leftward !== (member.art.faces === -1)) body.style.transform = "scaleX(-1)";
      member.canvas = document.createElement("canvas");
      member.hat = document.createElement("span");
      member.hat.className = "wild-gear";
      body.append(member.canvas, member.hat);
      button.append(body);
      button.onclick = () => petAndTalk(button, member.kind, hero);
      hero.append(button);
      return Object.assign(member, { button, cycle: Math.random(), alert: 0 });
    }

    function cross(members, { leftward, depth, gait, hurry, rest, slope }) {
      members.forEach(member => visitor(member, leftward));
      const [lead] = members;
      let last = 0, travelled = 0, pace = 1, stopAt = null, resting = 0, clock = 0;

      function frame(now) {
        if (!lead.button.isConnected) return;
        const box = hero.getBoundingClientRect();
        if (document.hidden || box.bottom < 0 || box.top > innerHeight) {
          setTimeout(requestAnimationFrame, 250, frame);
          return;
        }
        requestAnimationFrame(frame);
        const dt = last ? Math.min(.05, (now - last) / 1000) : 0;
        last = now;
        clock += dt;
        const view = scenery.getBoundingClientRect(), unit = view.width / 768;
        const near = (leftward ? box.right - view.left : view.left - box.left) / unit;  // where the crossing starts
        const across = box.width / unit;
        const grow = (1 + .88 * clamp((980 - view.width) / 590)) * (.68 + .32 * depth);
        for (const m of members) {
          m.wide = (m.art.wide * (m.kind === "cub" ? .60 : 1)) * (m.size || 1) * grow;
          const full = m.art.box ? m.art.box[2] - m.art.box[0] : m.art.w;
          m.scale = m.wide / full;
          m.step = (m.art.box ? paintings.stride(m.art, gait) : m.art.step * m.art.w * m.art.count) * m.scale;
          m.gap = (m.behind || 0) * lead.wide;
        }

        // Pause for a visitor, or now and then just to look around. Finish the step first.
        const looked = members.some(m => m.button.classList.contains("is-looking"));
        if (rest && !resting && travelled > rest.at * across) resting = clock + rest.time;
        const pause = looked || clock < resting;
        if (pause) {
          stopAt ??= Math.ceil((lead.cycle + .12) * 2) / 2 + .07;
          pace = Math.min(pace, Math.max(.07, clamp((stopAt - lead.cycle) / .32)));
        } else {
          stopAt = null;
          pace = Math.min(1, pace + dt * 1.5);
        }
        const still = pause && lead.cycle >= stopAt;
        const speed = (lead.art.pace || lead.art.fps / lead.art.count) * lead.step * (gait === "trot" ? 1.5 : 1) * hurry;
        const advance = still ? 0 : dt * speed * pace;
        travelled += advance;

        let gone = true;
        for (const m of members) {
          const along = travelled - m.gap - lead.wide * .55;
          const x = leftward ? near - along : along - near;                 // in the picture's own units
          const progress = clamp(along / across);
          const y = 353 + depth * 91 + (m.near || 0) * grow + slope * Math.sin(Math.PI * progress);
          const before = m.cycle;
          m.cycle += advance / m.step;
          m.alert = clamp(m.alert + dt * (still ? 1.7 : -2.2));
          const calm = m.alert * m.alert * (3 - 2 * m.alert);
          const [tint, shadow] = light(x, m.light || 1);
          const px = view.left - box.left + x * unit, py = view.top - box.top + y * unit;
          const dpr = Math.min(3, devicePixelRatio || 1);
          const [l, t, w, h] = m.art.box ? paintings.frame(m.art) : [0, 0, m.art.w, m.art.h];
          const wide = w * m.scale * unit, high = wide * h / w;
          if (Math.abs(m.canvas.width - wide * dpr) > 2) {
            m.canvas.width = Math.round(wide * dpr); m.canvas.height = Math.round(high * dpr);
          }
          let floor;
          if (m.art.box) {
            const wags = m.kind === "dog" || m.kind === "retrievers";
            paintings.draw(m.art, m.canvas, { cycle: m.cycle, gait, alert: calm, young: m.kind === "cub",
              wag: wags ? calm * .17 * Math.sin(clock * 12 + (m.behind || 0)) : 0, breath: calm * Math.sin(clock * 2.3) }, tint, shadow);
            floor = (m.art.box[3] - t) / h;
            const [hx, hy, brim, tip] = m.art.hat;
            Object.assign(m.hat.style, { left: 100 * (hx - l) / w + "%", top: 100 * (hy - t) / h + "%", width: 100 * brim / w + "%", rotate: tip + "rad" });
          } else {
            const c = m.canvas.getContext("2d"), n = Math.floor(m.cycle * m.art.count) % m.art.count;
            c.clearRect(0, 0, m.canvas.width, m.canvas.height);
            c.imageSmoothingQuality = "high";
            c.drawImage(m.art.image, n % 6 * w, Math.floor(n / 6) * h, w, h, 0, 0, m.canvas.width, m.canvas.height);
            c.globalCompositeOperation = "source-atop";                     // night and cloud light
            c.fillStyle = `rgba(${tint[0] * 40 | 0},${tint[1] * 48 | 0},${tint[2] * 84 | 0},${(1 - (tint[0] + tint[1] + tint[2]) / 3) * 1.05})`;
            c.fillRect(0, 0, m.canvas.width, m.canvas.height);
            floor = m.art.floor;
            paintings.settle(c, m.canvas.width, m.canvas.height * floor, 3 * m.canvas.width / w, shadow,
              [m.canvas.width * .34, m.canvas.width * .70], m.canvas.width * .4);
          }
          Object.assign(m.button.style, { width: wide + "px", height: high + "px", zIndex: 2 + Math.round((m.near || 0) / 3), visibility: "visible",
            transform: `translate(${px - wide / 2}px,${py - high * floor}px)` });
          if (px + wide / 2 > 0 && px - wide / 2 < box.width || along < across) gone = false;
          prints(m, before, px, py, unit, box);
        }
        if (gone) members.forEach(m => m.button.remove());
      }

      // Leave a print where each foot comes down.
      function prints(m, before, px, py, unit, box) {
        const beats = m.art.box ? paintings.beats[gait] : [0, .5];
        beats.forEach((beat, n) => {
          if (Math.floor(m.cycle - beat) <= Math.floor(before - beat)) return;
          let ahead = (n % 2 ? .2 : -.2) * m.wide;
          if (m.art.box) {
            const { box: [l, , r], hj, fj, reach } = m.art;
            ahead = ((n % 2 ? fj : hj)[8] + reach / 2 - (l + r) / 2) * m.scale;
          }
          stampPaw(box.left + px + (leftward ? -1 : 1) * ahead * unit, box.top + py - (n > 1 ? 3 : 0), box, m.kind, leftward);
        });
      }
      requestAnimationFrame(frame);
    }

    const cast = ["dog", "fox", "bear", "moose", "deer", "buck", "mountain-lion", "retrievers", "porcupine", "ferret"];
    let previous, waiting = false;
    async function herd(forced, { zoomie = false } = {}) {
      if (waiting || hero.querySelectorAll(".trotter").length >= 4) return;
      const kind = forced || pick((previous ? cast : ["fox", "dog", "deer", "moose"]).filter(k => k !== previous));
      const leftward = Math.random() < .5;
      previous = kind;
      waiting = true;
      try {
        const members = await Promise.all((families[kind] || [{ kind }]).map(async member => (
          { ...member, art: await (rendered[member.kind] ? sheet(member.kind) : paintings.load(member.kind)) }
        )));
        const quick = zoomie || Math.random() < ({ fox: .5, dog: .35, retrievers: .45 }[kind] || 0);
        cross(members, {
          leftward, slope: rand(-6, 6), depth: rand(.45, .95),
          gait: quick ? "trot" : "walk", hurry: (zoomie ? 1.55 : 1) * rand(.94, 1.06),
          rest: !quick && Math.random() < .5 ? { at: rand(.35, .7), time: rand(2.2, 3.8) } : null,
        });
      } catch (_) {
        // Without WebGL or the painting, keep the simple drawn animals.
        if (!rendered[kind] && !document.hidden) walker(kind, kind, leftward ? "left" : "right", null, 0);
      } finally {
        waiting = false;
      }
    }

    /** Fill a tile visitor's button with its portrait. */
    function portrait(button, kind) {
      if (!rendered[kind]) {
        button.appendChild(drawing("tpl-" + (kind === "cub" ? "bear" : kind) + "-face"));
        paintings.portrait(button, kind);
        return;
      }
      const face = new Image();
      face.src = new URL("alpine/wild/" + kind + "-face.webp" + source.search, source).href;
      face.alt = "";
      button.classList.add("visiting");
      button.append(face);
      face.onerror = () => button.closest(".peek-wrap")?.remove();
    }

    return { herd, visitor: portrait };
  };
})();
