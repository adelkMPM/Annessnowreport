// The painted animals. Each painting is split into a body, far legs and tail, laid over a
// skeleton (hip-knee-hock-paw and shoulder-elbow-wrist-paw) and walked with planted feet.
// Coordinates are pixels on the original 1254px sheet of paintings; every animal faces right.
(() => {
  "use strict";
  const source = new URL(document.currentScript.src);
  const asset = path => new URL('alpine/' + path + source.search, source).href;
  // box: left, top, right, ground. hj/fj: hip-knee-hock-paw-toe and shoulder-elbow-wrist-paw-toe.
  // S: reach against leg length. D: share of a step the foot is down. lift: how high it swings. neck: pivot, direction,
  // length. parts: where the body, hind leg, foreleg and tail sit in the picture, and where they belong.
  const rigs = {
    "deer": {"box":[453,446,818,816],"hj":[532,602,551,646,487,703,486,794,503,812],"fj":[681,606,668,658,671,733,670,795,684,812],"parts":[[0,0,465,442,356,235],[358,0,471,587,109,231],[469,0,647,599,52,220]],"size":[521,235],"neck":[708,600,0.6,-0.8,90],"crown":[747,504,58],"S":0.66,"D":0.62,"nod":2.6,"lift":0.13,"pace":0.88,"wide":122},
    "buck": {"box":[866,416,1246,819],"hj":[944,602,963,646,899,703,898,794,915,812],"fj":[1091,607,1078,659,1081,734,1080,796,1094,813],"parts":[[0,0,878,412,371,267],[373,0,884,587,108,231],[483,0,1057,600,52,220]],"size":[535,267],"neck":[1120,600,0.6,-0.8,90],"crown":[1153,516,56],"S":0.64,"D":0.63,"nod":2.3,"lift":0.12,"pace":0.82,"wide":130},
    "fawn": {"box":[50,855,351,1213],"hj":[121,1006,141,1045,79,1104,79,1190,95,1207],"fj":[236,1006,226,1056,231,1122,230,1190,244,1207],"parts":[[0,0,57,852,298,221],[300,0,65,996,101,218],[403,0,207,1002,49,212]],"size":[452,221],"neck":[258,1000,0.6,-0.8,80],"crown":[286,920,55],"S":0.7,"D":0.6,"nod":3,"lift":0.15,"pace":1.2,"wide":84},
    "moose": {"box":[0,415,413,821],"hj":[82,582,98,634,38,702,33,795,50,815],"fj":[222,584,216,644,212,728,207,795,224,815],"parts":[[0,0,25,411,394,252],[396,0,20,568,104,254],[502,0,194,576,54,246]],"size":[556,254],"neck":[250,570,0.95,-0.3,90],"crown":[313,516,64],"S":0.64,"D":0.66,"nod":2.4,"lift":0.12,"pace":0.66,"wide":172},
    "dog": {"box":[0,29,403,362],"hj":[115,194,125,248,84,314,89,346,107,359],"fj":[272,196,261,252,275,325,284,347,303,359],"parts":[[0,0,42,21,364,259],[366,0,63,174,107,191],[475,0,234,186,82,181],[559,0,0,151,88,195]],"size":[647,259],"base":[75,178],"neck":[272,185,0.45,-0.9,70],"crown":[316,60,106],"S":0.66,"D":0.63,"nod":1.6,"lift":0.13,"sway":0.1,"pace":1.05,"wide":96},
    "fox": {"box":[411,49,827,352],"hj":[592,186,602,232,551,286,554,336,573,347],"fj":[707,190,700,240,701,300,705,336,721,347],"parts":[[0,0,527,47,305,201],[307,0,541,175,92,178],[401,0,681,184,51,169],[454,0,405,143,182,210]],"size":[636,210],"base":[572,178],"neck":[722,180,0.6,-0.8,70],"crown":[770,101,68],"S":0.72,"D":0.6,"nod":1.3,"lift":0.14,"sway":0.09,"pace":1.25,"wide":90},
    "bear": {"box":[838,62,1254,357],"hj":[898,180,917,248,874,330,905,350,928,354],"fj":[1068,176,1057,246,1070,325,1085,348,1110,354],"parts":[[0,0,836,60,418,220],[420,0,846,158,108,201],[530,0,1016,162,105,198]],"size":[635,220],"neck":[1115,165,1,-0.1,80],"crown":[1161,100,99],"S":0.6,"D":0.67,"nod":2.2,"lift":0.1,"plant":1,"pace":0.8,"wide":126},
    "mountain-lion": {"box":[321,875,825,1185],"hj":[532,1004,547,1054,486,1122,492,1168,515,1181],"fj":[703,1000,693,1060,695,1140,702,1168,724,1181],"parts":[[0,0,472,872,358,209],[360,0,469,989,113,198],[475,0,665,992,74,195],[551,0,324,948,200,230]],"size":[751,230],"base":[508,965],"neck":[715,985,0.8,-0.6,80],"crown":[776,924,62],"S":0.74,"D":0.65,"nod":1.6,"lift":0.11,"sway":0.1,"pace":0.9,"wide":142},
    "retriever": {"box":[826,887,1254,1185],"hj":[989,1020,1003,1072,950,1126,947,1168,962,1180],"fj":[1140,1034,1128,1090,1134,1150,1141,1170,1160,1180],"parts":[[0,0,927,882,327,230],[329,0,928,1009,111,178],[442,0,1103,1026,69,161],[442,163,825,975,157,110]],"size":[599,273],"base":[965,1005],"neck":[1128,1005,0.5,-0.85,75],"crown":[1175,920,90],"S":0.68,"D":0.62,"nod":1.8,"lift":0.13,"sway":0.16,"pace":1.05,"wide":94}
  };

  const TAU = Math.PI * 2, SIZE = 720;
  const clamp = v => Math.max(0, Math.min(1, v));
  const ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };

  /* Each part is a grid of points. The thigh, shin and foot are solid: a point past a joint turns
     with it completely, and only a narrow band across the joint bends. That keeps a leg as thick as
     it was painted. The top of each leg is faded, and lies over the finished body. */
  function build(rig) {
    const [nx, ny, dx, dy, reach] = rig.neck, norm = Math.hypot(dx, dy);
    rig.meshes = rig.parts.map(([ax, ay, sx, sy, w, h], part) => {
      const limb = part === 1 || part === 2, cell = limb ? 5 : 9;
      const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell), points = [], uv = [], index = [];
      const j = part === 1 ? rig.hj : rig.fj, length = rig.box[3] - j[1];
      // Across each joint: the direction down the leg, and half the width of the bend.
      const bends = [[part === 1 ? .16 : 0, .062], [0, .034], [0, .022]].map(([lean, band], n) => {
        const at = 2 * n + 2, one = Math.hypot(j[at] - j[at - 2], j[at + 1] - j[at - 1]), two = Math.hypot(j[at + 2] - j[at], j[at + 3] - j[at + 1]);
        let ux = (j[at] - j[at - 2]) / one + (j[at + 2] - j[at]) / two, uy = (j[at + 1] - j[at - 1]) / one + (j[at + 3] - j[at + 1]) / two;
        if (!n) { ux = lean; uy = 1; }
        const size = Math.hypot(ux, uy);
        return [j[at], j[at + 1], ux / size, uy / size, band * length];
      });
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
        const lx = w * c / cols, ly = h * r / rows, x = sx + lx, y = sy + ly;
        uv.push((ax + lx) / rig.size[0], (ay + ly) / rig.size[1]);
        points.push({ x, y, head: part ? 0 : ease(((x - nx) * dx + (y - ny) * dy) / norm / reach),
          tail: part === 3 ? Math.hypot(x - rig.base[0], y - rig.base[1]) / 100 : 0,
          bend: limb && bends.map(([jx, jy, ux, uy, band]) => ease((((x - jx) * ux + (y - jy) * uy) / band + 1) / 2)) });
        if (r < rows && c < cols) {
          const a = r * (cols + 1) + c, b = a + cols + 1;
          index.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
      return { points, uv: new Float32Array(uv), index: new Uint16Array(index), xy: new Float32Array(points.length * 2) };
    });
    rig.reach = rig.S * (rig.box[3] - rig.hj[1]);   // how far a planted foot travels under the body
  }

  const turn = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

  // The painted stance sits a little behind the middle of a stride, and far legs a little ahead of near ones.
  const LEAD = [.05, .02], AHEAD = [.045, -.012];
  /** Where a foot first touches down: near hind, near fore, far hind, far fore. */
  const landing = (rig, n) => {
    const fore = n % 2, j = fore ? rig.fj : rig.hj;
    return j[8] + rig.reach / 2 + (LEAD[fore] + (n > 1 ? AHEAD[fore] : 0)) * (rig.box[3] - j[1]);
  };

  /* One leg at one moment. The toes are planted while the body passes over them, then the heel peels
     up and the foot swings through. The hip and paw are known; the joints between fold together, as
     tendons make them do, by however much the leg must shorten to span that distance. */
  function poseLeg(rig, fore, phase, sink, D) {
    const j = fore ? rig.fj : rig.hj, length = rig.box[3] - j[1], flat = rig.plant && !fore;
    const swing = Math.max(0, (phase - D) / (1 - D));
    const ahead = swing ? -.5 + ease(swing) : .5 - phase / D, x = ahead * rig.reach + LEAD[fore] * length;
    const rise = swing ? Math.sin(Math.PI * Math.pow(swing, .72)) ** 1.25 * length * rig.lift * (fore ? 1.12 : .86) : 0;
    const peel = swing ? 1 - ease(swing / .62) : ease((phase / D - .74) / .26);
    const land = swing ? ease((swing - .72) / .28) : 1 - ease(phase / D / .12);
    const roll = peel * (flat ? .70 : .62) - land * .16;   // how far the toes or sole tip forward
    const bone = i => [j[2 * i + 2] - j[2 * i], j[2 * i + 3] - j[2 * i + 1]];
    const last = flat ? 1 : 2;                              // bears walk on the whole sole
    const from = 2 * last + 2, back = turn(j[from] - j[8], j[from + 1] - j[9], roll);
    const px = j[8] + x + back[0], py = j[9] - rise + back[1];
    let hx = j[0] + x * (fore ? .10 : .06), hy = sink(j[0], j[1]);
    const side = fore ? -1 : 1, first = bone(0), second = bone(1), third = bone(2);
    const span = fold => {
      const a = side * fold, b = flat ? 0 : a - side * (fore ? 1.35 * Math.max(0, fold) : fold);
      const s = turn(second[0], second[1], a), f = flat ? [0, 0] : turn(third[0], third[1], b);
      return [first[0] + s[0] + f[0], first[1] + s[1] + f[1], a, b];
    };
    let need = Math.hypot(px - hx, py - hy), low = fore ? -.22 : -.42, high = 1.5;
    const most = Math.hypot(...span(low).slice(0, 2));
    if (need > most) {                                      // at full stretch the shoulder or hip follows
      const k = 1 - most / need;
      hx += (px - hx) * k; hy += (py - hy) * k; need = most;
    }
    for (let i = 0; i < 16; i++) {
      const fold = (low + high) / 2, s = span(fold);
      if (Math.hypot(s[0], s[1]) > need) low = fold; else high = fold;
    }
    const [sx, sy, a, b] = span(low), lead = Math.atan2(py - hy, px - hx) - Math.atan2(sy, sx);
    // Turns at the hip, then at each joint relative to the bone above it.
    const turns = flat ? [lead, a, roll - lead - a, 0] : [lead, a, b - a, roll - lead - b];
    return { hx: hx - j[0], hy: hy - j[1], turns, j };
  }

  // When each foot lands within the cycle: near hind, near fore, far hind, far fore.
  // A walk is an even four beats; a trot moves diagonal pairs together.
  const BEATS = { walk: [0, .24, .5, .74], trot: [0, .5, .5, 0] };
  const planted = (rig, gait) => gait === 'trot' ? .47 : rig.D;   // share of the cycle a foot is down

  function place(rig, pose) {
    const { cycle, gait = 'walk', alert = 0, wag = 0, breath = 0 } = pose, t = cycle * TAU, floor = rig.box[3], high = floor - rig.box[1];
    const mid = (rig.hj[0] + rig.fj[0]) / 2, half = (rig.fj[0] - rig.hj[0]) / 2;
    const beats = BEATS[gait], D = planted(rig, gait), amp = high * (gait === 'trot' ? .016 : .008);
    const beat = (D + 2 * beats[1]) * TAU, rump = amp * Math.cos(2 * t - D * TAU), withers = amp * Math.cos(2 * t - beat);
    const rise = (rump + withers) / 2, tilt = (withers - rump) / 2 / half, swell = breath * .006;
    const sink = (x, y) => y + rise + tilt * (x - mid) - swell * Math.max(0, floor - y);
    const nod = (Math.sin(2 * t - beat + 1) * rig.nod - alert * 7) / 57.3;
    const nx = rig.neck[0], ny = rig.neck[1], big = pose.young ? .14 : 0;   // cubs have bigger heads
    // Where the crown of the head is now, for a hat.
    const [hx, hy, brim] = rig.crown, k = 1 + big, cn = k * Math.cos(nod), sn = k * Math.sin(nod);
    rig.hat = [nx + (hx - nx) * cn - (hy - ny) * sn, sink(hx, ny + (hx - nx) * sn + (hy - ny) * cn), brim * k, nod];
    const legs = beats.map((lands, n) => poseLeg(rig, n % 2, ((cycle - lands) % 1 + 1) % 1, sink, D));
    /** Move one part's points. Far legs are the same paintings, standing slightly ahead. */
    return (part, far) => {
      const { points, xy } = rig.meshes[part], limb = part === 1 || part === 2;
      if (limb) {
        const { hx, hy, turns, j } = legs[part - 1 + (far ? 2 : 0)], across = hx + (far ? AHEAD[part - 1] * (floor - j[1]) : 0);
        for (let i = 0; i < points.length; i++) {
          const p = points[i];
          let x = p.x, y = p.y;
          for (let n = 3; n >= 0; n--) {
            const a = turns[n] * (n ? p.bend[n - 1] : 1);
            if (!a) continue;
            const c = Math.cos(a), s = Math.sin(a), ux = x - j[2 * n], uy = y - j[2 * n + 1];
            x = j[2 * n] + ux * c - uy * s; y = j[2 * n + 1] + ux * s + uy * c;
          }
          xy[2 * i] = x + across; xy[2 * i + 1] = y + hy;
        }
        return;
      }
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        let x = p.x, y = p.y;
        if (p.head) {
          const a = nod * p.head, k = 1 + big * p.head, c = k * Math.cos(a), s = k * Math.sin(a), ux = x - nx, uy = y - ny;
          x = nx + ux * c - uy * s; y = ny + ux * s + uy * c;
        } else if (part === 3) {
          const a = (rig.sway * Math.sin(t - p.tail * 1.5) + wag) * Math.min(1.3, p.tail * 1.2);
          const c = Math.cos(a), s = Math.sin(a), ux = x - rig.base[0], uy = y - rig.base[1];
          x = rig.base[0] + ux * c - uy * s; y = rig.base[1] + ux * s + uy * c;
        }
        xy[2 * i] = x; xy[2 * i + 1] = sink(x, y);
      }
    };
  }

  // One small WebGL surface draws every animal; each visitor copies its picture from it.
  let stage;
  function surface() {
    if (stage !== undefined) return stage;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) return stage = null;
    canvas.addEventListener('webglcontextlost', () => { stage = undefined; });
    const program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, 'attribute vec2 p,u;uniform vec4 v;varying vec2 t;varying float h;void main(){t=u;h=p.y;gl_Position=vec4((p-v.xy)*v.zw+vec2(-1.,1.),0.,1.);}'],
      [gl.FRAGMENT_SHADER, 'precision mediump float;uniform sampler2D s;uniform vec4 k,l;uniform vec2 g;varying vec2 t;varying highp float h;void main(){vec4 c=texture2D(s,t);float d=mix(1.,smoothstep(g.x,g.y,h)*.35+.65,k.a);vec3 r=mix(vec3(dot(c.rgb,vec3(.3,.59,.11))),c.rgb,l.a);gl_FragColor=vec4(r*k.rgb*l.rgb*d,c.a);}'],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return stage = null;
    gl.useProgram(program);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const at = name => gl.getUniformLocation(program, name);
    return stage = { canvas, gl, program, view: at('v'), tint: at('k'), light: at('l'), shade: at('g'),
      p: gl.getAttribLocation(program, 'p'), u: gl.getAttribLocation(program, 'u') };
  }

  function upload(rig) {
    const { gl } = stage;
    rig.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, rig.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rig.image);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    for (const mesh of rig.meshes) {
      mesh.vu = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vu); gl.bufferData(gl.ARRAY_BUFFER, mesh.uv, gl.STATIC_DRAW);
      mesh.vi = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.vi); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
      mesh.vp = gl.createBuffer();
    }
    rig.stage = stage;
  }

  // Room around the painting for a reaching paw, a swaying tail and a lifted head.
  const PAD = 34;
  const frame = rig => [rig.box[0] - PAD, rig.box[1] - PAD, rig.box[2] - rig.box[0] + 2 * PAD, rig.box[3] - rig.box[1] + 2 * PAD];

  /** Draw one animal, facing right, into a 2D canvas. light: red, green, blue, colourfulness. */
  function draw(rig, target, pose, light = [1, 1, 1, 1], shadow = .3) {
    if (!surface()) return false;
    if (rig.stage !== stage) upload(rig);
    const move = place(rig, pose);
    const { gl, p, u, canvas } = stage, [l, t, w, h] = frame(rig), W = target.width, H = target.height;
    gl.viewport(0, SIZE - h, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(stage.view, l, t, 2 / w, -2 / h);
    gl.uniform4f(stage.light, ...light);
    gl.bindTexture(gl.TEXTURE_2D, rig.texture);
    // Tail, then the far legs in shade, then the body, then the near legs over it.
    for (const [part, far] of [[3], [1, true], [2, true], [0], [1], [2]]) {
      const mesh = rig.meshes[part];
      if (!mesh) continue;
      move(part, far);
      gl.uniform4f(stage.tint, ...(far ? [.77, .75, .79, 1] : [1, 1, 1, 0]));
      gl.uniform2f(stage.shade, part === 1 ? rig.hj[3] : rig.fj[3], rig.box[3]);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vp); gl.bufferData(gl.ARRAY_BUFFER, mesh.xy, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vu); gl.enableVertexAttribArray(u); gl.vertexAttribPointer(u, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.vi);
      gl.drawElements(gl.TRIANGLES, mesh.index.length, gl.UNSIGNED_SHORT, 0);
    }
    const c = target.getContext('2d'), k = W / w, floor = (rig.box[3] - t) * k;
    c.clearRect(0, 0, W, H);
    c.imageSmoothingQuality = 'high';
    c.drawImage(canvas, 0, 0, w, h, 0, 0, W, H);
    settle(c, W, floor, 5 * k, shadow, [(rig.hj[6] - l) * k, (rig.fj[6] - l) * k], (rig.fj[0] - rig.hj[0]) * k);
    return true;
  }

  /** Sink the paws a touch into the snow and lay a soft shadow under the animal. */
  function settle(c, width, floor, depth, strength, feet, length) {
    const snow = c.createLinearGradient(0, floor - depth, 0, floor);
    snow.addColorStop(0, '#0000'); snow.addColorStop(1, '#000a');
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = snow; c.fillRect(0, floor - depth, width, c.canvas.height);
    c.globalCompositeOperation = 'destination-over';
    for (const [x, rx, ry, a] of [[feet[0], length * .30, length * .045, 1], [feet[1], length * .30, length * .045, 1],
      [(feet[0] + feet[1]) / 2, length * .92, length * .085, .75]]) {
      c.save(); c.translate(x, floor - depth * .3); c.scale(1, ry / rx);
      const shade = c.createRadialGradient(0, 0, 0, 0, 0, rx);
      shade.addColorStop(0, `rgba(18,34,66,${strength * a})`); shade.addColorStop(.5, `rgba(18,34,66,${strength * a * .55})`); shade.addColorStop(1, 'rgba(18,34,66,0)');
      c.fillStyle = shade; c.fillRect(-rx, -rx, 2 * rx, 2 * rx); c.restore();
    }
    c.globalCompositeOperation = 'source-over';
  }

  /** The rig for an animal once its painting has arrived. */
  function load(kind) {
    const rig = rigs[{ cub: 'bear', retrievers: 'retriever' }[kind] || kind];
    if (!rig) return Promise.reject(new Error('No painting of ' + kind));
    return rig.ready ||= new Promise((done, fail) => {
      if (!surface()) return fail(new Error('No WebGL'));
      rig.image = new Image();
      rig.image.src = asset('wild/' + (rig === rigs.retriever ? 'retriever' : kind === 'cub' ? 'bear' : kind) + '.webp');
      rig.image.decode().then(() => { build(rig); done(rig); }, fail);
    }).catch(error => { rig.ready = null; throw error; });
  }

  // Front-facing portraits for the tiles: hat brim height and width, then eye height and spacing, in percent.
  const faces = {
    dog: [14, 51, 28, 23], fox: [23, 38, 40, 18], bear: [19, 47, 34, 23], moose: [38, 30, 58, 17], deer: [34, 34, 44, 25],
    buck: [39, 31, 51, 23], fawn: [30, 35, 39, 23], 'mountain-lion': [16, 43, 31, 23], retrievers: [12, 50, 22, 26]
  };
  const picture = new Image();
  picture.src = new URL('alpine/portraits.webp', source).href;   // the same address the stylesheet uses

  function portrait(host, kind) {
    const face = kind === 'cub' ? 'bear' : kind, i = Object.keys(faces).indexOf(face);
    if (i < 0) return;
    const [brim, wide, height, spacing] = faces[face], group = document.createElement('span');
    group.className = 'portrait-group';
    host.style.setProperty('--peer', 88 - height + '%');   // first rise: just the eyes
    for (let n = 0; n < (face === 'retrievers' ? 2 : 1); n++) {
      const art = document.createElement('span'), eyes = document.createElement('span'), cap = document.createElement('span');
      art.className = 'wild-face';
      art.style.backgroundPosition = (i % 3 * 50) + '% ' + (Math.floor(i / 3) * 50) + '%';
      eyes.className = 'lids';
      eyes.style.top = height + '%'; eyes.style.width = spacing + '%';
      cap.className = 'winter-cap';
      cap.style.left = '50%'; cap.style.top = brim + '%'; cap.style.width = wide + '%';
      art.append(eyes, cap);
      group.append(art);
    }
    const mount = () => { host.prepend(group); host.classList.add('portrait-ready'); };
    if (picture.naturalWidth) mount();
    else picture.addEventListener('load', mount, { once: true });
  }

  window.alpineWildlife = { load, draw, frame, settle, portrait, landing, beats: BEATS, stride: (rig, gait) => rig.reach / planted(rig, gait) };
})();
