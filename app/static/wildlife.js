// The painted animals. Each painting is split into a body, far legs and tail, laid over a
// skeleton (hip-knee-hock-paw and shoulder-elbow-wrist-paw) and walked with planted feet.
// Coordinates are pixels on the original 1254px sheet of paintings; every animal faces right.
(() => {
  "use strict";
  const source = new URL(document.currentScript.src);
  const asset = path => new URL('alpine/' + path + source.search, source).href;
  // box: left, top, right, ground. hind/fore: near-leg outlines. hj/fj: joints. neck: pivot, direction, length.
  // S: reach against leg length. D: share of a step the foot is down. flex: how far feet fold. parts: where each layer is.
  const rigs = {
    "dog": {"box":[0,29,403,362],"hind":[66,215,154,215,138,262,98,324,99,336,116,352,113,364,59,364],"fore":[232,221,284,221,290,322,311,346,311,364,248,364],"hj":[105,200,118,258,84,314,90,346,108,360],"fj":[280,195,256,257,278,322,285,348,304,360],"neck":[272,185,0.45,-0.9,70],"base":[75,178],"limb":24,"S":0.72,"D":0.63,"flex":[22,58],"nod":1.6,"sway":0.1,"parts":[[0,0,-6,23,415,345],[417,0,59,220,94,145],[417,147,231,226,83,140],[513,0,0,151,88,195]],"size":[601,345],"crown":[316,60,106],"pace":1.0,"wide":96},
    "fox": {"box":[411,49,827,352],"hind":[548,208,626,208,609,243,558,291,562,322,578,340,580,354,535,354,541,286,560,250],"fore":[676,207,706,207,708,318,722,340,722,354,683,354],"hj":[585,188,604,246,551,286,551,336,572,350],"fj":[714,186,693,234,701,294,705,334,722,350],"neck":[722,180,0.6,-0.8,70],"base":[572,178],"limb":13,"S":0.8,"D":0.6,"flex":[24,62],"nod":1.3,"sway":0.09,"parts":[[0,0,405,43,428,315],[430,0,536,213,88,140],[430,142,675,212,50,142],[520,0,405,143,182,210]],"size":[702,315],"crown":[770,101,68],"pace":1.2,"wide":90},
    "bear": {"box":[838,62,1254,357],"hind":[847,216,945,216,908,314,939,345,939,359,842,359],"fore":[1009,209,1093,209,1080,317,1116,345,1116,359,1033,359],"hj":[888,165,926,256,868,326,902,349,930,354],"fj":[1064,160,1028,257,1062,326,1086,349,1110,354],"neck":[1115,165,1,-0.1,80],"base":null,"limb":44,"S":0.6,"D":0.68,"flex":[16,44],"nod":2.2,"sway":0,"plant":1,"parts":[[0,0,832,56,428,307],[430,0,843,221,101,138],[430,140,1009,214,110,145]],"size":[540,307],"crown":[1161,100,99],"pace":0.78,"wide":126},
    "moose": {"box":[0,415,413,821],"hind":[38,592,122,592,112,655,88,682,62,712,48,742,44,790,65,810,65,823,18,823,25,702],"fore":[187,597,225,597,218,789,240,810,240,823,191,823],"hj":[80,570,103,650,36,702,32,794,48,816],"fj":[240,575,208,645,210,716,206,794,224,816],"neck":[250,570,0.95,-0.3,90],"base":null,"limb":17,"S":0.68,"D":0.66,"flex":[24,60],"nod":2.4,"sway":0,"parts":[[0,0,-6,409,425,418],[427,0,19,597,103,225],[532,0,186,602,56,220]],"size":[588,418],"crown":[313,516,64],"pace":0.66,"wide":172},
    "deer": {"box":[453,446,818,816],"hind":[488,603,583,603,574,655,553,680,530,700,506,718,496,742,494,792,516,808,516,818,480,818,474,705,506,669],"fore":[645,613,681,613,673,779,694,806,694,818,653,818],"hj":[508,590,550,667,487,701,485,793,501,812],"fj":[692,600,658,664,665,736,666,796,682,812],"neck":[708,600,0.6,-0.8,90],"base":null,"still":[494,662],"limb":16,"S":0.68,"D":0.62,"flex":[26,66],"nod":2.6,"sway":0,"parts":[[0,0,447,440,377,382],[379,0,473,608,110,210],[491,0,644,618,52,200]],"size":[543,382],"crown":[747,504,58],"pace":0.88,"wide":122},
    "buck": {"box":[866,416,1246,819],"hind":[901,600,989,600,987,654,966,679,943,699,922,716,916,740,915,790,932,808,932,821,884,821,885,695,911,662],"fore":[1050,610,1085,610,1088,787,1109,808,1109,821,1068,821],"hj":[920,590,962,667,897,702,896,796,914,814],"fj":[1104,600,1070,664,1076,732,1077,798,1094,814],"neck":[1120,600,0.6,-0.8,90],"base":null,"still":[906,661],"limb":16,"S":0.68,"D":0.63,"flex":[26,66],"nod":2.3,"sway":0,"parts":[[0,0,860,410,392,415],[394,0,884,605,106,215],[502,0,1049,615,62,205]],"size":[564,415],"crown":[1153,516,56],"pace":0.82,"wide":130},
    "fawn": {"box":[50,855,351,1213],"hind":[78,1018,161,1018,154,1060,131,1084,108,1103,92,1122,88,1140,90,1188,104,1203,104,1215,66,1215,65,1100,89,1069],"fore":[204,1018,234,1018,237,1184,253,1203,253,1215,222,1215],"hj":[106,1000,141,1064,76,1099,75,1189,90,1208],"fj":[253,1004,221,1060,230,1130,229,1190,242,1208],"neck":[258,1000,0.6,-0.8,80],"base":null,"still":[90,1067],"limb":15,"S":0.7,"D":0.6,"flex":[28,70],"nod":3,"sway":0,"parts":[[0,0,44,849,313,370],[315,0,64,1023,97,193],[414,0,203,1023,52,192]],"size":[466,370],"crown":[286,920,55],"pace":1.2,"wide":84},
    "mountain-lion": {"box":[321,875,825,1185],"hind":[490,1003,581,1003,562,1060,507,1126,506,1157,525,1171,525,1187,474,1187,471,1117,493,1082],"fore":[670,1004,706,1004,712,1153,733,1170,733,1187,672,1187],"hj":[527,1005,548,1078,487,1120,491,1168,512,1181],"fj":[716,1000,688,1070,692,1146,698,1170,720,1181],"neck":[715,985,0.8,-0.6,80],"base":[508,965],"limb":22,"S":0.8,"D":0.66,"flex":[22,54],"nod":1.6,"sway":0.1,"parts":[[0,0,315,869,516,322],[518,0,470,1008,110,179],[630,0,668,1009,67,178],[699,0,324,948,200,230]],"size":[899,322],"crown":[776,924,62],"pace":0.86,"wide":142},
    "retriever": {"box":[826,887,1254,1185],"hind":[951,1030,1041,1030,952,1136,951,1163,967,1175,967,1187,924,1187,934,1120],"fore":[1098,1040,1140,1040,1143,1153,1166,1172,1166,1187,1114,1187],"hj":[985,1022,1006,1084,948,1128,944,1170,962,1181],"fj":[1150,1026,1118,1090,1134,1152,1140,1172,1160,1181],"neck":[1128,1005,0.5,-0.85,75],"base":[965,1005],"limb":22,"S":0.74,"D":0.62,"flex":[22,58],"nod":1.8,"sway":0.16,"parts":[[0,0,820,881,440,310],[442,0,926,1035,112,153],[442,155,1097,1045,72,142],[556,0,825,975,157,110]],"size":[713,310],"crown":[1175,920,90],"pace":1.05,"wide":94}
  };

  const TAU = Math.PI * 2, SIZE = 720, CELL = 7;
  const clamp = v => Math.max(0, Math.min(1, v));
  const ease = v => { v = clamp(v); return v * v * (3 - 2 * v); };

  // Distance from a point to an outline; negative inside.
  function outside(points, x, y) {
    let best = 1e9, inside = false;
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const ax = points[j], ay = points[j + 1], bx = points[i], by = points[i + 1], dx = bx - ax, dy = by - ay;
      const u = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
      best = Math.min(best, Math.hypot(x - ax - dx * u, y - ay - dy * u));
      if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside ? -best : best;
  }

  // Share a point between the thigh, shin, foot and toes, softly across each joint.
  function boneShares(j, x, y, limb) {
    const bones = [];
    let total = 0;
    for (let i = 0; i < 4; i++) {
      const ax = j[2 * i], ay = j[2 * i + 1], dx = j[2 * i + 2] - ax, dy = j[2 * i + 3] - ay, len = Math.hypot(dx, dy);
      const u = clamp(((x - ax) * dx + (y - ay) * dy) / (len * len));
      bones.push({ x: ax + dx * u, y: ay + dy * u, along: total + u * len, end: total += len, len, gap: Math.hypot(x - ax - dx * u, y - ay - dy * u) });
    }
    const near = Math.min(...bones.map(b => b.gap)), out = [0, 0, 0, 0];
    let sum = 0;
    // Skin far from any one bone, such as the back of a thigh, is shared by several.
    for (const from of bones) {
      const pull = Math.exp((near - from.gap) / (3 + near * .22));
      const pass = [1, 0, 0, 0, 0];
      for (let i = 0; i < 3; i++) {
        const soft = .38 * Math.min(bones[i].len, bones[i + 1].len) + 2;
        pass[i + 1] = ease((from.along - bones[i].end + soft) / (2 * soft));
      }
      for (let i = 0; i < 4; i++) out[i] += pull * Math.max(0, pass[i] - pass[i + 1]);
      sum += pull;
    }
    // [bone, share, nearest point on the bone, how fully it turns]. The limb itself turns
    // with its bone; loose skin farther out mostly just follows along.
    return out.map((v, i) => [i, v / sum, bones[i].x, bones[i].y,
      i < 2 ? 1 - .75 * ease((bones[i].gap - limb) / 26) : 1]).filter(b => b[1] > .003);
  }

  function build(rig) {
    const legs = [rig.hind, rig.fore].map((outline, n) => {
      let top = 1e9;
      for (let i = 1; i < outline.length; i += 2) top = Math.min(top, outline[i]);
      const joints = n ? rig.fj : rig.hj;
      // Haunch and shoulder skin follows the leg gradually, and fully only below this height.
      return { outline, edge: top + 2, top: top - (n ? 16 : 14), free: joints[3] + (n ? .42 : .72) * (joints[5] - joints[3]), joints };
    });
    const [nx, ny, dx, dy, reach] = rig.neck, norm = Math.hypot(dx, dy);
    rig.meshes = rig.parts.map(([ax, ay, sx, sy, w, h], part) => {
      const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL), points = [], uv = [], index = [];
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
        const lx = w * c / cols, ly = h * r / rows, x = sx + lx, y = sy + ly;
        uv.push((ax + lx) / rig.size[0], (ay + ly) / rig.size[1]);
        const point = { x, y, head: 0, tail: 0, legs: [] };
        if (part === 0) {
          point.head = ease(((x - nx) * dx + (y - ny) * dy) / norm / reach);
          legs.forEach((leg, n) => {
            const down = ease((y - leg.top) / (leg.free - leg.top));
            const still = !n && rig.still && y < rig.still[1] ? ease((x - rig.still[0]) / 9) : 1;   // a hanging tail
            const share = still * down * (1 - ease((outside(leg.outline, x, Math.max(y, leg.edge)) - 14 * ease((y - leg.free) / 24)) / 18));
            if (share > .002) point.legs.push([n, share, boneShares(leg.joints, x, y, rig.limb)]);
          });
          const total = point.legs.reduce((s, l) => s + l[1], 0);
          if (total > 1) point.legs.forEach(l => { l[1] /= total; });
        } else if (part < 3) {
          const leg = legs[part - 1];
          point.legs.push([part - 1, ease((y - leg.top - 12) / (leg.free - leg.top)), boneShares(leg.joints, x, y, rig.limb)]);
        }
        else point.tail = Math.hypot(x - rig.base[0], y - rig.base[1]) / 100;
        points.push(point);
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

  /* One leg at one moment of the walk. The toes stay planted while the body passes over
     them, the heel peels up, then the foot folds, swings through and reaches forward. */
  function poseLeg(rig, fore, phase, body, D) {
    const j = fore ? rig.fj : rig.hj, floor = rig.box[3];
    const at = i => [j[2 * i], j[2 * i + 1]];
    const length = floor - j[1], swing = Math.max(0, (phase - D) / (1 - D));
    const ahead = swing ? -.5 + ease(swing * .96 + .04 * swing) : .5 - phase / D;
    const x = ahead * rig.reach, slope = -Math.atan2(x, length);
    const lift = swing ? Math.pow(Math.sin(Math.PI * Math.pow(swing, .8)), 1.3) * length * (fore ? .105 : .085) : 0;
    const fold = swing ? Math.sin(Math.PI * Math.pow(swing, .62)) ** 1.2 : 0;
    const peel = swing ? (1 - ease(swing / .8)) + .35 * fold : ease((phase / D - .72) / .28);
    const land = swing ? -.10 * ease((swing - .75) / .25) : -.10 * (1 - ease(phase / D / .1));
    const toeTurn = peel * (rig.plant ? .55 : .62) + land;
    const foot = rig.plant && !fore
      ? peel * .62 + fold * rig.flex[0] / 57.3
      : slope * (fore ? .95 : 1.1) + peel * (fore ? .10 : .20) + fold * rig.flex[fore] / 57.3;
    const toe = [j[8] + x, j[9] - lift];
    const rel = (a, b, angle) => turn(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1], angle);
    let r = rel(3, 4, toeTurn);
    const paw = [toe[0] + r[0], toe[1] + r[1]];
    r = rel(2, 3, foot);
    const ankle = [paw[0] + r[0], paw[1] + r[1]];
    const hip = body(j[0], j[1]);
    hip[0] += x * (fore ? .18 : .12);
    // Solve the knee or elbow from the two bone lengths, bending the way it does at rest.
    const A = Math.hypot(j[2] - j[0], j[3] - j[1]), B = Math.hypot(j[4] - j[2], j[5] - j[3]);
    const side = Math.sign((j[4] - j[0]) * (j[3] - j[1]) - (j[5] - j[1]) * (j[2] - j[0]));
    let dx = ankle[0] - hip[0], dy = ankle[1] - hip[1], d = Math.hypot(dx, dy);
    const most = (A + B) * .9985;
    if (d > most) { const k = most / d; ankle[0] = hip[0] + dx * k; ankle[1] = hip[1] + dy * k; dx *= k; dy *= k; d = most; }
    const u = (A * A - B * B + d * d) / (2 * d), v = Math.sqrt(Math.max(0, A * A - u * u)) * side;
    const knee = [hip[0] + (dx * u + dy * v) / d, hip[1] + (dy * u - dx * v) / d];
    const joints = [hip, knee, ankle, paw, [paw[0] + rel(4, 3, toeTurn)[0], paw[1] + rel(4, 3, toeTurn)[1]]];
    // Each bone as a rotation about its resting joint, then a move to its new one.
    return joints.slice(0, 4).map((p, i) => {
      const [ax, ay] = at(i), [bx, by] = at(i + 1), q = joints[i + 1];
      const a = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(by - ay, bx - ax);
      const c = Math.cos(a), s = Math.sin(a);
      return [c, s, p[0] - c * ax + s * ay, p[1] - s * ax - c * ay];
    });
  }

  // When each foot lands within the cycle: near hind, near fore, far hind, far fore.
  // A walk is an even four beats; a trot moves diagonal pairs together.
  const BEATS = { walk: [0, .23, .5, .73], trot: [0, .5, .5, 0] };
  const planted = (rig, gait) => gait === 'trot' ? .47 : rig.D;   // share of the cycle a foot is down

  function place(rig, pose) {
    const { cycle, gait = 'walk', alert = 0, wag = 0, breath = 0 } = pose, t = cycle * TAU, floor = rig.box[3], high = floor - rig.box[1];
    const mid = (rig.hj[0] + rig.fj[0]) / 2, half = (rig.fj[0] - rig.hj[0]) / 2;
    const beats = BEATS[gait], D = planted(rig, gait), amp = high * (gait === 'trot' ? .020 : .010);
    const beat = (D + 2 * beats[1]) * TAU, rump = amp * Math.cos(2 * t - D * TAU), withers = amp * Math.cos(2 * t - beat);
    const rise = (rump + withers) / 2, tilt = (withers - rump) / 2 / half, swell = breath * .006;
    const sink = (x, y) => y + rise + tilt * (x - mid) - swell * Math.max(0, floor - y);
    const nod = (Math.sin(2 * t - beat + 1) * rig.nod - alert * 7) / 57.3;
    const nx = rig.neck[0], ny = rig.neck[1], big = pose.young ? .14 : 0;   // cubs have bigger heads
    const legs = beats.map((lands, n) => poseLeg(rig, n % 2, ((cycle - lands) % 1 + 1) % 1, (x, y) => [x, sink(x, y)], D));
    // Where the crown of the head is now, for a hat.
    const [hx, hy, brim] = rig.crown, k = 1 + big, c = k * Math.cos(nod), s = k * Math.sin(nod);
    rig.hat = [nx + (hx - nx) * c - (hy - ny) * s, sink(hx, ny + (hx - nx) * s + (hy - ny) * c), brim * k, nod];
    rig.meshes.forEach((mesh, part) => {
      const { points, xy } = mesh, across = part === 1 ? 14 : part === 2 ? 7 : 0;  // far legs stand slightly ahead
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
        y = sink(x, y);
        let ox = x, oy = y;
        for (let n = 0; n < p.legs.length; n++) {
          const leg = p.legs[n], set = legs[part ? leg[0] + 2 : leg[0]], bones = leg[2];
          let lx = 0, ly = 0;
          for (let b = 0; b < bones.length; b++) {
            const [bone, part, qx, qy, full] = bones[b], m = set[bone], ux = p.x - qx, uy = p.y - qy;
            lx += part * (m[0] * qx - m[1] * qy + m[2] + ux + full * (m[0] * ux - m[1] * uy - ux));
            ly += part * (m[1] * qx + m[0] * qy + m[3] + uy + full * (m[1] * ux + m[0] * uy - uy));
          }
          ox += leg[1] * (lx - x); oy += leg[1] * (ly - y);
        }
        xy[2 * i] = ox + across; xy[2 * i + 1] = oy;
      }
    });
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
    place(rig, pose);
    const { gl, p, u, canvas } = stage, [l, t, w, h] = frame(rig), W = target.width, H = target.height;
    gl.viewport(0, SIZE - h, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform4f(stage.view, l, t, 2 / w, -2 / h);
    gl.uniform4f(stage.light, ...light);
    gl.bindTexture(gl.TEXTURE_2D, rig.texture);
    // Tail, then the far legs in shade, then the body and near legs.
    for (const part of [3, 1, 2, 0]) {
      const mesh = rig.meshes[part], far = part === 1 || part === 2;
      if (!mesh) continue;
      gl.uniform4f(stage.tint, ...(far ? [.70, .70, .77, 1] : [1, 1, 1, 0]));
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

  window.alpineWildlife = { load, draw, frame, settle, portrait, beats: BEATS, stride: (rig, gait) => rig.reach / planted(rig, gait) };
})();
