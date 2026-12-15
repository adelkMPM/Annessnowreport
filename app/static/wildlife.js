// Source coordinates belong to the 1254px profile sheet. Motion is measured
// from the host's CSS travel, keeping the planted feet still as it slows.
(() => {
  "use strict";
  const species = ['dog', 'fox', 'bear', 'moose', 'deer', 'buck', 'fawn', 'mountain-lion', 'retrievers']
  const tau = 2 * Math.PI
  const profiles = new Image()
  profiles.src = new URL('alpine/profiles.webp', document.currentScript.src)
  const faces = new Image()
  faces.src = new URL('alpine/portraits.webp', document.currentScript.src)
  // Each profile has its own belly contour, hind and front leg outlines,
  // along with ground height, reach, stance fraction and cadence.
  // [left, top, right, ground, belly, hind mask, fore mask,
  //  relative height, stride length, fraction on ground, cycles/second]
  const rigs = [
    [0, 29, 403, 362, [60, 274, 153, 254, 235, 280, 318, 267],
      [61, 244, 158, 241, 121, 303, 117, 363, 56, 363],
      [233, 238, 296, 236, 295, 320, 319, 364, 244, 364], .171, 152, .63, 1.03
    ],
    [411, 49, 827, 352, [529, 280, 626, 233, 679, 244, 741, 224],
      [539, 216, 637, 216, 569, 303, 588, 352, 535, 352, 541, 288, 560, 253],
      [678, 216, 718, 218, 715, 320, 735, 354, 681, 354], .111, 153, .56, 1.55
    ],
    [838, 62, 1254, 357, [848, 264, 954, 282, 1020, 276, 1120, 249],
      [843, 224, 952, 220, 917, 317, 937, 357, 842, 357],
      [1001, 235, 1112, 230, 1091, 316, 1125, 357, 1045, 357], .225, 120, .72, .84
    ],
    [0, 415, 413, 821, [25, 632, 112, 654, 190, 655, 260, 645],
      [42, 603, 126, 602, 54, 717, 48, 788, 65, 821, 18, 821, 25, 702],
      [187, 609, 235, 609, 224, 782, 243, 821, 191, 821], .342, 174, .69, .78
    ],
    [453, 446, 818, 816, [491, 628, 568, 645, 648, 672, 704, 666],
      [490, 609, 586, 611, 500, 712, 498, 785, 513, 816, 477, 816, 471, 699, 501, 668],
      [644, 621, 683, 626, 679, 783, 694, 817, 653, 817], .229, 150, .61, 1.08
    ],
    [866, 416, 1246, 819, [902, 630, 976, 652, 1052, 676, 1111, 663],
      [901, 614, 989, 616, 917, 714, 915, 790, 932, 820, 884, 820, 885, 695, 911, 662],
      [1050, 632, 1090, 630, 1092, 788, 1109, 819, 1068, 819], .273, 158, .64, .98
    ],
    [50, 855, 351, 1213, [67, 1041, 153, 1049, 207, 1062, 255, 1044],
      [77, 1029, 161, 1030, 86, 1111, 90, 1188, 104, 1213, 66, 1213, 65, 1100, 89, 1069],
      [204, 1030, 237, 1026, 239, 1182, 256, 1214, 222, 1214], .143, 136, .56, 1.6
    ],
    [321, 875, 825, 1185, [471, 1087, 568, 1067, 673, 1077, 727, 1070],
      [488, 1020, 585, 1025, 505, 1127, 511, 1156, 538, 1186, 471, 1186, 470, 1117, 493, 1082],
      [664, 1033, 710, 1032, 702, 1155, 734, 1186, 675, 1186], .175, 233, .42, 1.94
    ],
    [826, 887, 1254, 1185, [929, 1094, 1030, 1086, 1100, 1109, 1169, 1090],
      [950, 1040, 1045, 1042, 962, 1135, 956, 1159, 981, 1186, 921, 1186, 934, 1120],
      [1098, 1061, 1144, 1052, 1148, 1153, 1175, 1186, 1114, 1186], .157, 149, .61, 1.15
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

  function prepare(r, i) {
    const [x, y, right, base, b, hind, front] = r
    const edge = [x, y, right, y, right, b[7], b[6], b[7], b[4], b[5], b[2], b[3], b[0], b[1]]
    if (i === 1) edge.push(526, 294, 464, 346, x, 346)
    if (i === 7) edge.push(450, 1137, 392, 1179, 321, 1178, 340, 1106, 410, 1076, 410, 875)
    if (i === 0) edge.push(53, 334, 0, 339)
    if (i === 8) edge.push(826, 1076)
    r.body = cut(edge, x, y, right - x, base - y)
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
    const phase = (cycle + far * (i === 7 ? .14 : .5) + front * (i === 7 ? .56 : i === 1 ? .5 : .73)) % 1
    const stance = r[9],
      swing = Math.max(0, (phase - stance) / (1 - stance))
    const lift = Math.sin(Math.PI * swing) ** 2
    const travel = r[8] * (stance / 2 - phase + swing * swing * (3 - 2 * swing))
    const up = lift * length * (i === 2 ? .13 : i === 7 ? .32 : .23)
    const finger = front + far * 2
    const foot = left + width * (front ? .58 : .39)
    if (phase < stance && a.touch[finger] === false) a.track(foot + travel, far)
    a.touch[finger] = phase < stance
    c.save()
    if (far) c.filter = 'brightness(65%)'
    const bend = (front ? -1 : 1) * length * (.045 + .21 * lift)
    const nodes = [
      [0, 0, bob],
      [.48, travel * .45 + bend, bob * .5 - up * .4],
      [.86, travel, -up],
      [1, travel, -up]
    ]
    for (let n = 0; n < 3; n++) {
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
    const bob = Math.sin(cycle * tau * (i === 7 ? 1 : 2)) * (base - top) * (i === 7 ? .045 : .012)
    if (document.body.classList.contains('is-december')) {
      a.cap.style.top = (504 + crowns[i][1] - base + bob) / 546 * 100 + '%'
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
    for (const front of [0, 1]) drawLeg(a, front, 1, cycle, bob)
    const tail = [0, 1, 7, 8].includes(i) ? [60, 536, 471, 945][
      [0, 1, 7, 8].indexOf(i)
    ] : 0
    if (tail) {
      const tilt = a.wag || Math.sin(cycle * tau * .55) * .095
      c.save()
      c.translate(tail, top + bob);
      c.transform(1, tilt, 0, 1, 0, 0)
      c.drawImage(r.body, 0, 0, tail - left, base - top, left - tail, 0, tail - left, base - top)
      c.restore()
      c.drawImage(r.body, tail - left, 0, right - tail, base - top, tail, top + bob, right - tail, base -
        top)
    } else c.drawImage(r.body, left, top + bob)
    for (const front of [0, 1]) drawLeg(a, front, 0, cycle, bob)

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
        const [x, y, size] = [
          [322, 36, 162],
          [759, 60, 141],
          [1157, 65, 190],
          [311, 410, 224],
          [750, 445, 145],
          [1156, 411, 186],
          [289, 862, 135],
          [767, 884, 118],
          [1175, 892, 151]
        ][i]
        look.style.left = (320 + x - (r[0] + r[2]) / 2 - size / 2) / 640 * 100 + '%'
        look.style.top = (504 + y - r[3]) / 546 * 100 + '%'
        look.style.width = size / 640 * 100 + '%'
        portrait(look, kind, true)

        layer.append(look)
        host.append(layer)
        return {
          i,
          j,
          shift,
          cap,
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
      for (const actor of actors) {
        actor.track = (foot, far) => {
          const local = ((leftward ? span - actor.shift - (r[2] - r[0]) : actor.shift) + foot - r[0]) * scale
          stamp(leftward ? rect.right - local : rect.left + local, rect.bottom - (height - r[3] + r[1] -
            actor.drop) * scale - (far ? 2 : -1), bounds, kind, leftward)
        }
        actor.wag = host.classList.contains('petted') ? Math.sin(now / 47) * .35 : 0
        drawAnimal(actor, distance / scale)
      }
      return true
    }
  }
  window.alpineWildlife = {
    walker,
    portrait,
    speed
  }
})()
