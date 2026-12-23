// Source coordinates belong to the 1254px profile sheet. Motion is measured
// from the host's CSS travel, keeping the planted feet still as it slows.
(() => {
  "use strict";
  const species = ['dog', 'fox', 'bear', 'moose', 'deer', 'buck', 'fawn', 'mountain-lion', 'retrievers']
  const tau = 2 * Math.PI
  const profiles = new Image()
  const profileSheet = new URL('alpine/profiles.webp', document.currentScript.src)
  // Only the dog and the retrievers walk from this 620 KB sheet. Fetch it on their first visit.
  function load() {
    if (!profiles.src) profiles.src = profileSheet
    return profiles.decode().catch(() => {})
  }
  const faces = new Image()
  faces.src = new URL('alpine/portraits.webp', document.currentScript.src)
  // Each profile has its own belly contour, hind and front leg outlines,
  // along with ground height, reach, stance fraction and cadence.
  // [left, top, right, ground, belly, hind mask, fore mask,
  //  relative height, stride length, fraction on ground, cycles/second]
  const rigs = [
    [0, 29, 403, 362, [60, 243, 153, 256, 235, 285, 318, 267],
      [66, 215, 154, 215, 138, 262, 98, 324, 99, 336, 116, 352, 113, 362, 59, 362],
      [232, 221, 284, 221, 290, 322, 311, 346, 311, 362, 248, 362], .171, 152, .63, 1.03
    ],
    [411, 49, 827, 352, [529, 280, 626, 233, 679, 244, 741, 224],
      [548, 208, 626, 208, 609, 243, 558, 291, 562, 322, 578, 352, 535, 352, 541, 286, 560, 250],
      [676, 207, 706, 207, 708, 318, 722, 352, 683, 352], .111, 153, .56, 1.55
    ],
    [838, 62, 1254, 357, [848, 233, 954, 270, 1020, 276, 1140, 236],
      [847, 216, 945, 216, 908, 314, 939, 357, 842, 357],
      [1009, 209, 1093, 209, 1080, 317, 1116, 357, 1033, 357], .225, 120, .72, .84
    ],
    [0, 415, 413, 821, [25, 616, 112, 651, 190, 667, 260, 645],
      [38, 592, 122, 592, 49, 718, 44, 790, 65, 821, 18, 821, 25, 702],
      [187, 597, 225, 597, 218, 789, 240, 821, 191, 821], .342, 174, .69, .78
    ],
    [453, 446, 818, 816, [491, 628, 568, 645, 648, 672, 704, 666],
      [488, 603, 583, 603, 494, 714, 494, 792, 516, 816, 480, 816, 474, 705, 506, 669],
      [645, 613, 681, 613, 673, 779, 694, 817, 653, 817], .229, 150, .61, 1.08
    ],
    [866, 416, 1246, 819, [902, 630, 976, 652, 1052, 676, 1111, 663],
      [901, 600, 989, 600, 917, 714, 915, 790, 932, 820, 884, 820, 885, 695, 911, 662],
      [1050, 610, 1085, 610, 1088, 787, 1109, 819, 1068, 819], .273, 158, .64, .98
    ],
    [50, 855, 351, 1213, [67, 1041, 153, 1049, 207, 1062, 255, 1044],
      [78, 1018, 161, 1018, 86, 1111, 90, 1188, 104, 1213, 66, 1213, 65, 1100, 89, 1069],
      [204, 1018, 234, 1018, 237, 1184, 253, 1214, 222, 1214], .143, 136, .56, 1.6
    ],
    [321, 875, 825, 1185, [471, 1087, 568, 1081, 673, 1086, 727, 1070],
      [490, 1003, 581, 1003, 562, 1060, 507, 1126, 506, 1157, 525, 1171, 525, 1185, 474, 1185, 471, 1117, 493, 1082],
      [670, 1004, 706, 1004, 712, 1153, 733, 1170, 733, 1185, 672, 1185], .175, 267, .5, 1.55
    ],
    [826, 887, 1254, 1185, [929, 1094, 1030, 1086, 1100, 1109, 1169, 1090],
      [951, 1030, 1041, 1030, 952, 1136, 951, 1163, 967, 1185, 924, 1185, 934, 1120],
      [1098, 1040, 1140, 1040, 1143, 1153, 1166, 1185, 1114, 1185], .157, 149, .61, 1.15
    ]
  ]

  function path(points) {
    const p = new Path2D()
    for (let i = 0; i < points.length; i += 2) p.lineTo(points[i], points[i + 1])
    p.closePath()
    return p
  }

  function cut(points, x, y, w, h) {
    const image = document.createElement('canvas')
    image.width = w;
    image.height = h
    const c = image.getContext('2d')
    c.translate(-x, -y);
    c.clip(path(points));
    c.drawImage(profiles, 0, 0)
    return image
  }

  // Neck hinge, underside of jaw and portrait placement, in original pixels.
  const heads = [
    [251, 158, 292, 36, 168], [715, 161, 742, 61, 133],
    [1112, 198, 1145, 59, 185], [273, 650, 280, 414, 227],
    [716, 556, 736, 449, 137], [1120, 563, 1145, 417, 184],
    [252, 968, 273, 861, 134], [729, 982, 744, 884, 124],
    [1122, 993, 1162, 889, 157]
  ]
  const smooth = t => t * t * (3 - 2 * t)
  const clamp = t => Math.max(0, Math.min(1, t))
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')

  function prepare(r, i) {
    const [x, y, right, base, b, hind, front] = r
    const edge = [x, y, right, y, right, b[7], b[6], b[7], b[4], b[5], b[2], b[3], b[0], b[1]]
    if (i === 1) edge.push(526, 294, 464, 346, x, 346)
    if (i === 7) {
      // The tail passes behind both legs. Keep the flank rounded even at full extension.
      edge.splice(4, edge.length - 4, right, 1060, 741, 1060, 716, 1075,
        691, 1071, 662, 1078, 584, 1075, 558, 1063, 535, 1062, 509, 1052,
        489, 1031, 487, 997, 507, 950, 506, y)
      r.tail = cut([324,1107, 395,1094, 440,1016, 480,957, 527,945, 515,977,
        492,1012, 476,1078, 450,1134, 386,1180, 324,1175], x, y, right - x, base - y)
    }
    if (i === 0) edge.push(53, 334, 0, 339)
    if (i === 8) edge.push(826, 1076)
    r.body = cut(edge, x, y, right - x, base - y)
    // Keep the shoulder intact as the nose arcs back toward the chest.
    const [hinge, jaw] = heads[i]
    const seam = [hinge - 12, y, hinge, jaw - 48, hinge + 36, jaw - 9, right, jaw + 12]
    if (i === 3 || i === 5) seam.splice(0, 2, hinge - 100, y, hinge - 100, jaw - (i === 3 ? 140 : 112), hinge, jaw - (i === 3 ? 128 : 101))
    r.head = cut([...seam, right, y], x, y, right - x, base - y)
    const torso = r.body.getContext('2d')
    torso.globalCompositeOperation = 'destination-out'
    torso.fill(path([...seam, right, y]))
    r.legs = [hind, front].map(points => {
      const start = points[1],
        left = Math.min(...points.filter((_, j) => !(j % 2))) - 2
      const width = Math.max(...points.filter((_, j) => !(j % 2))) - left + 2
      return {
        image: cut(points, left, start, width, base - start),
        left,
        start,
        width,
        length: base - start
      }
    })
  }

  function drawLeg(a, front, far, cycle, bob) {
    const {
      i,
      c
    } = a, r = rigs[i], leg = r.legs[front]
    const {
      image,
      start,
      length,
      left,
      width
    } = leg
    const phase = (cycle + far * (i === 7 ? .18 : .5) + front * (i === 7 ? .59 : i === 1 ? .58 : .74)) % 1
    const stance = r[9],
      swing = Math.max(0, (phase - stance) / (1 - stance))
    const lift = Math.sin(Math.PI * swing) ** 2 * (1 - a.rest)
    const travel = r[8] * (stance / 2 - phase + smooth(swing)) * (1 - a.rest)
      + (far ? -1 : 1) * (front ? 1 : -1) * a.rest * length * .075
    const up = lift * length * (i === 2 ? .13 : i === 7 ? .245 : .205)
    const finger = front + far * 2
    const foot = left + width * (front ? .58 : .39)
    if (a.rest < .1 && phase < stance && a.touch[finger] === false) a.track(foot + travel, far)
    a.touch[finger] = phase < stance
    c.save()
    if (far) c.filter = 'brightness(65%)'
    // Elbows fold back, knees reach forward. The heel leads the toe off
    // the snow, then the paw stretches forward just before contact.
    const bend = (i === 7 && !front ? Math.max(0, -travel) * .10 : 0) + (front ? -1 : 1) * length * lift * (i === 7 ? .125 : .13)
    const heel = length * lift * (.19 - .33 * swing)
    const nodes = [
      [0, 0, bob],
      [.35, travel * .31 + bend, bob * .7 - up * .23],
      [.68, travel * (i === 7 && !front ? .61 : .72) - heel, bob * .32 - up * .76],
      [.88, travel, -up],
      [1, travel + heel * .34, -up]
    ]
    for (let n = 0; n < nodes.length - 1; n++) {
      const [u, dx, dy] = nodes[n], [v, ex, ey] = nodes[n + 1]
      const h = (v - u) * length
      c.save()
      c.translate(left + dx, start + u * length + dy - far * 3)
      c.transform(1, 0, (ex - dx) / h, 1 + (ey - dy) / h, 0, 0)
      c.drawImage(image, 0, u * length, width, h + 1, 0, 0, width, h + 1)
      c.restore()
    }
    c.restore()
  }

  function drawAnimal(a, distance) {
    const {
      i,
      j,
      c
    } = a, r = rigs[i]
    const [left, top, right, base] = r
    const cycle = distance / r[8] + j * .37
    const step = cycle * tau
    const motion = 1 - a.rest
    const bob = Math.sin(step * (i === 7 ? 1 : 2) - .6) * (base - top)
      * (i === 7 ? .024 : i === 2 ? .007 : .012) * motion + a.breath
    const pitch = Math.sin(step + .5) * (i === 7 ? .052 : .018) * motion
    const [hinge, jaw] = heads[i]
    const neckY = bob + pitch * (hinge - (left + right) * .5)
    const yaw = a.turn * Math.PI / 2
    const reveal = smooth(clamp((a.turn - .21) / .36))
    const profile = 1 - smooth(clamp((a.turn - .38) / .28))
    a.look.style.opacity = reveal
    a.look.style.transform = 'translate(' + (Math.cos(yaw) * 26) + '%,' +
      (neckY / heads[i][4] * 100 - Math.sin(2*yaw) * 5) + '%) perspective(140px) rotateY(' +
      (76 * (1 - a.turn)) + 'deg) rotate(' + a.tilt + 'deg)'
    if (document.body.classList.contains('is-december')) {
      a.cap.style.opacity = 1 - reveal
      a.cap.style.top = (504 + crowns[i][1] - base + neckY) / 546 * 100 + '%'
      a.cap.style.left = (320 + hinge + (crowns[i][0] - hinge) * Math.cos(yaw) - (left + right) / 2) / 640 * 100 + '%'
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, 640, 546)
    c.translate(320 - (left + right) / 2, 504 - base)
    const center = (left + right) * .5
    const shade = c.createRadialGradient(center, base, 0, center, base, 198)
    shade.addColorStop(0, '#24305a88');
    shade.addColorStop(1, '#24305a00')
    c.save();
    c.translate(0, base * .91);
    c.scale(1, .09)
    c.fillStyle = shade;
    c.fillRect(center - 202, base - 200, 404, 400);
    c.restore()
    const offset = front => bob + pitch * (r.legs[front].left + r.legs[front].width / 2 - center)
    if (r.tail) {
      c.save()
      c.translate(502, 973 + bob + pitch * (502 - center))
      c.rotate(.18 + motion * (.25 + .13 * Math.sin(step - .6)) + a.wag)
      c.drawImage(r.tail, left - 502, top - 973)
      c.restore()
    }
    for (const front of [0, 1]) drawLeg(a, front, 1, cycle, offset(front))
    c.save()
    c.transform(1, pitch, 0, 1, 0, -center * pitch)
    const tail = [60, 536, 0, 0, 0, 0, 0, 0, 945][i]
    if (tail) {
      // Each section of the tail follows the previous one with a lag.
      const count = 4
      const slice = (tail - left) / count
      let dy = 0
      for (let n = 0; n < count; n++) {
        const slope = a.wag + Math.sin(step * .55 - n * .32) * .10 * motion
        c.save()
        c.translate(tail - slice * n, top + bob + dy)
        c.transform(1, slope, 0, 1, 0, 0)
        const sx = Math.max(0, tail - left - slice * (n + 1))
        c.drawImage(r.body, sx, 0, slice + .6, base - top, -slice, 0, slice + .6, base - top)
        c.restore()
        dy -= slope * slice
      }
      c.drawImage(r.body, tail - left, 0, right - tail, base - top, tail, top + bob, right - tail, base -
        top)
    } else c.drawImage(r.body, left, top + bob)
    c.restore()
    if (profile > 0) {
      c.save()
      c.globalAlpha = profile
      c.translate(hinge, jaw + neckY)
      c.rotate(-Math.sin(yaw * 2) * .13)
      c.scale(.21 + .79 * Math.cos(yaw), 1)
      c.drawImage(r.head, left - hinge, top - jaw)
      c.restore()
    }
    for (const front of [0, 1]) drawLeg(a, front, 0, cycle, offset(front))

  }

  function indexOf(kind) {
    return species.indexOf(kind === 'cub' ? 'bear' : kind)
  }

  // Profile crown x, brim y and width in sprite pixels, then portrait
  // brim y and width as percentages. Leave the antlers visible.
  const crowns = [
    [316, 60, 106, 14, 51], [770, 101, 68, 23, 38],
    [1161, 100, 99, 19, 47], [313, 516, 64, 38, 30],
    [747, 504, 58, 34, 34], [1153, 516, 56, 39, 31],
    [286, 920, 55, 30, 35], [776, 924, 62, 16, 43],
    [1175, 920, 90, 12, 50]
  ]

  function hat(parent, x, y, width) {
    const cap = document.createElement('span')
    cap.className = 'winter-cap'
    cap.style.left = x + '%'
    cap.style.top = y + '%'
    cap.style.width = width + '%'
    parent.append(cap)
    return cap
  }

  function portrait(host, kind, single = false) {
    const i = indexOf(kind)
    if (i < 0) return
    const art = document.createElement('span')
    art.className = 'portrait-group'
    for (let n = 0; n < (i === 8 && !single ? 2 : 1); n++) {
      const face = document.createElement('span')
      face.className = 'wild-face'
      face.style.backgroundPosition = (i % 3 * 50) + '% ' + (Math.floor(i / 3) * 50) + '%'
      const eyes = document.createElement('span')
      eyes.className = 'lids'
      const [height, spacing] = [
        [28, 23],
        [40, 18],
        [34, 23],
        [58, 17],
        [44, 25],
        [51, 23],
        [39, 23],
        [31, 23],
        [22, 26]
      ][i]
      eyes.style.top = height + '%'
      eyes.style.width = spacing + '%'
      face.append(eyes)
      hat(face, 50, crowns[i][3], crowns[i][4])
      art.append(face)
    }
    const mount = () => {
      host.prepend(art)
      host.classList.add('portrait-ready')
    }
    if (faces.naturalWidth) mount()
    else faces.addEventListener('load', mount, {
      once: true
    })
  }

  function speed(kind) {
    const r = rigs[indexOf(kind)]
    return r[8] * r[10] / (kind === 'retrievers' ? 800 : r[2] - r[0])
  }

  function walker(host, kind, leftward, stamp) {
    load()
    const i = indexOf(kind)
    const r = rigs[i]
    let actors
    const count = i === 8 ? 2 : 1
    const span = count === 2 ? 800 : r[2] - r[0]
    const height = r[3] - r[1] + (count === 2 ? 58 : 0)

    function mount() {
      if (!r.body) prepare(r, i)
      host.classList.add('painted')
      host.style.aspectRatio = span + '/' + height
      actors = Array.from({
        length: count
      }, (_, j) => {
        const layer = document.createElement('span')
        layer.className = 'wild-profile'
        const shift = count === 2 ? (j ? 0 : span - (r[2] - r[0])) : 0
        const drop = j ? 58 : 0
        layer.style.left = (shift - 320 + (r[2] - r[0]) / 2) / span * 100 + '%'
        layer.style.top = (drop + r[3] - r[1] - 504) / height * 100 + '%'
        layer.style.width = 640 / span * 100 + '%'
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 546
        layer.append(canvas)
        const [cx, cy, brim] = crowns[i]
        const cap = hat(layer, (320 + cx - (r[0] + r[2]) / 2) / 640 * 100,
          (504 + cy - r[3]) / 546 * 100, brim / 640 * 100)
        const look = document.createElement('span')
        look.className = 'turn-head'
        const [, , x, y, size] = heads[i]
        look.style.left = (320 + x - (r[0] + r[2]) / 2 - size / 2) / 640 * 100 + '%'
        look.style.top = (504 + y - r[3]) / 546 * 100 + '%'
        look.style.width = size / 640 * 100 + '%'
        look.style.setProperty('--collar', [56,53,58,74,62,64,57,54,56][i] + '%')
        portrait(look, kind, true)

        layer.append(look)
        host.append(layer)
        return {
          i,
          j,
          shift,
          cap, look, progress: 0,
          drop,
          c: canvas.getContext('2d'),
          touch: []
        }
      })
    }
    return (rect, bounds, distance, now) => {
      if (!profiles.naturalWidth || !faces.naturalWidth) return false
      if (!actors) mount()
      const scale = rect.width / span
      const looking = host.classList.contains('is-looking')
      for (const actor of actors) {
        const elapsed = Math.min(60, now - (actor.last || now))
        actor.last = now
        if (looking !== actor.looking) {
          actor.looking = looking
          actor.since = now
        }
        const age = now - actor.since
        const slow = i === 2 || i === 3
        if (reduced.matches) actor.progress = Number(looking)
        else if (!looking || age >= actor.j * 125) {
          actor.progress = clamp(actor.progress + elapsed / (looking ? (slow ? 630 : 490) : -365))
        }
        actor.turn = smooth(actor.progress)
        actor.rest = smooth(clamp(actor.progress * 1.8))
        actor.breath = reduced.matches ? 0 : Math.sin(age / 540) * actor.rest * 2.2
        const angle = i === 0 || i === 8 ? 9 : i === 1 || i === 6 ? 6 : 3
        actor.tilt = reduced.matches ? 0 : (actor.j ? -1 : 1) * actor.turn *
          (angle * Math.exp(-(((age - 930 - actor.j * 240) / 410) ** 2)) + actor.breath * .7)
        actor.track = (foot, far) => {
          const local = ((leftward ? span - actor.shift - (r[2] - r[0]) : actor.shift) + foot - r[0]) * scale
          stamp(leftward ? rect.right - local : rect.left + local, rect.bottom - (height - r[3] + r[1] -
            actor.drop) * scale - (far ? 2 : -1), bounds, kind, leftward)
        }
        actor.wag = host.classList.contains('petted') ? Math.sin(now / 87) * (i === 7 ? .08 : .27) : 0
        drawAnimal(actor, distance / scale)
      }
      return true
    }
  }
  window.alpineWildlife = {
    load,
    walker,
    portrait,
    speed
  }
})()
