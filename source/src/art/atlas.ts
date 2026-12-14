/**
 * Original ink-and-wash woodland sprites.
 *
 * All coordinates are logical world pixels. The scene can rasterize these once at
 * 2x/3x, but must keep each Image's display size at the width/height declared here.
 * These functions paint transparent canvases and leave the caller's state intact.
 */
export type ArtSprite = { width: number; height: number; draw: (ctx: CanvasRenderingContext2D) => void };
type Point = readonly [number, number];
type Box = readonly [number, number, number, number];
type Trace = (ctx: CanvasRenderingContext2D) => void;

const C = {
  ink: '#0f1d24', seam: '#20323a', shadow: '#0a171e', slate: '#40545d', slateLight: '#6e8388',
  cloth: '#527075', clothLight: '#7b9290', clothDark: '#304b56', stone: '#667472', stoneLight: '#949b87',
  lichen: '#7c886a', moss: '#435d4d', paper: '#cec8a8', bone: '#bdbba1', brass: '#b49b65',
  brassDark: '#786e4d', iron: '#35434b', rust: '#986d53', leather: '#6e5844', leatherDark: '#493d34',
  cold: '#82a8b3', coldLight: '#b5c7c5', eye: '#d99d7d', lamp: '#e2bd76', lampLight: '#f0db9f'
};

function shape(ctx: CanvasRenderingContext2D, trace: Trace, fill: string | null, stroke = C.ink, width = 1) {
  ctx.beginPath(); trace(ctx);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke && width > 0) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }
}
function outline(points: readonly Point[]): Trace {
  return ctx => { ctx.moveTo(points[0][0], points[0][1]); for (const p of points.slice(1)) ctx.lineTo(p[0], p[1]); ctx.closePath(); };
}
function poly(ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string | null, stroke = C.ink, width = 1) { shape(ctx, outline(points), fill, stroke, width); }
function line(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width = 1, alpha = 1) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]);
  for (const point of points.slice(1)) ctx.lineTo(point[0], point[1]);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
}
function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string | null, stroke = '', width = 1, angle = 0) {
  shape(ctx, c => c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2), fill, stroke, width);
}
function rng(seed: number) { let value = seed >>> 0; return () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; }; }

/** Dry flecks and short engraved marks, clipped to the actual material silhouette. */
function grain(ctx: CanvasRenderingContext2D, trace: Trace, box: Box, seed: number, count: number, light = C.paper) {
  const random = rng(seed), [x, y, w, h] = box;
  ctx.save(); ctx.beginPath(); trace(ctx); ctx.clip();
  for (let i = 0; i < count; i++) {
    const px = x + random() * w, py = y + random() * h;
    ctx.globalAlpha = .1 + random() * .15;
    if (i % 3) {
      ctx.strokeStyle = light; ctx.lineWidth = .3 + random() * .35;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 1 + random() * 3.5, py - .5 - random() * 2); ctx.stroke();
    } else { ctx.fillStyle = C.ink; ctx.fillRect(px, py, .5 + random(), .45 + random() * .8); }
  }
  ctx.restore();
}
function crossHatch(ctx: CanvasRenderingContext2D, trace: Trace, box: Box, tone: string, spacing = 5, alpha = .25) {
  const [x, y, width, height] = box;
  ctx.save(); ctx.beginPath(); trace(ctx); ctx.clip(); ctx.globalAlpha = alpha;
  ctx.strokeStyle = tone; ctx.lineWidth = .55;
  for (let i = -height; i < width + height; i += spacing) {
    ctx.beginPath(); ctx.moveTo(x + i, y + height); ctx.lineTo(x + i + height * .45, y); ctx.stroke();
  }
  ctx.restore();
}
function footprint(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, opacity = .4) {
  ctx.save(); ctx.globalAlpha = opacity;
  shape(ctx, c => { c.moveTo(x - width * .5, y); c.bezierCurveTo(x - width * .36, y - height * .58, x + width * .25, y - height * .53, x + width * .5, y - 1); c.bezierCurveTo(x + width * .27, y + height * .4, x - width * .24, y + height * .39, x - width * .5, y); c.closePath(); }, C.shadow, '', 0);
  ctx.restore();
}
function moss(ctx: CanvasRenderingContext2D, points: readonly Point[], seed: number) {
  const trace = outline(points); shape(ctx, trace, C.moss, '', 0);
  grain(ctx, trace, [points[0][0] - 4, points[0][1] - 3, 35, 18], seed, 22, '#99a27e');
}

function drawCourier(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 44, 83, 45, 11);
  poly(ctx, [[33, 66], [43, 67], [40, 82], [29, 83], [29, 79]], C.leatherDark);
  poly(ctx, [[47, 67], [55, 66], [59, 79], [58, 83], [47, 82]], C.leatherDark);
  line(ctx, [[30, 80], [38, 79]], C.bone, .65, .4); line(ctx, [[50, 79], [57, 80]], C.bone, .65, .35);

  const cloak = outline([[31, 38], [43, 34], [55, 39], [62, 51], [67, 73], [59, 77], [51, 75], [44, 79], [35, 75], [23, 77], [27, 55]]);
  shape(ctx, cloak, C.cloth, C.ink, 1.2);
  poly(ctx, [[44, 37], [51, 41], [56, 62], [61, 76], [50, 74], [43, 78]], C.clothDark, '', 0);
  poly(ctx, [[31, 41], [39, 38], [33, 59], [28, 72], [24, 75]], C.clothLight, '', 0);
  line(ctx, [[39, 45], [36, 60], [32, 72]], C.ink, .8, .6);
  line(ctx, [[45, 48], [45, 65], [42, 75]], '#8da29a', .75, .65);
  line(ctx, [[53, 49], [56, 67], [61, 73]], '#82958b', .6, .5);
  line(ctx, [[28, 75], [35, 73], [43, 77], [50, 73], [58, 75], [64, 72]], C.paper, .55, .7);
  grain(ctx, cloak, [23, 35, 45, 44], 401, 66, '#b4bc9f');
  crossHatch(ctx, cloak, [43, 46, 25, 32], C.ink, 5, .18);

  const hood = outline([[27, 36], [29, 24], [35, 15], [44, 10], [54, 16], [60, 27], [61, 38], [52, 47], [39, 47], [30, 42]]);
  shape(ctx, hood, C.clothDark, C.ink, 1.1);
  poly(ctx, [[29, 33], [33, 22], [43, 13], [39, 24], [35, 38], [31, 41]], C.clothLight, '', 0);
  const aperture = outline([[39, 25], [48, 24], [54, 31], [53, 40], [45, 44], [37, 39], [36, 32]]);
  shape(ctx, aperture, C.shadow, '#87988a', .75);
  poly(ctx, [[42, 28], [48, 27], [51, 32], [50, 37], [46, 41], [41, 37]], '#b6ad8d', '', 0);
  poly(ctx, [[43, 27], [48, 26], [51, 32], [46, 32], [42, 34]], '#7c806e', '', 0);
  line(ctx, [[43, 34], [46, 33]], C.ink, .85); line(ctx, [[47, 34], [49, 34]], C.ink, .8);
  line(ctx, [[39, 43], [47, 44], [55, 40]], '#bdad80', 2.2, .8);
  grain(ctx, hood, [26, 10, 36, 37], 411, 45, '#c5c5a7');

  // A leather strap and letter satchel give the silhouette a specific profession.
  line(ctx, [[31, 42], [43, 49], [59, 58]], C.leatherDark, 4.3);
  line(ctx, [[31, 41], [43, 48], [59, 57]], '#ae9367', .8, .85);
  const satchel = outline([[56, 51], [69, 53], [70, 68], [66, 73], [55, 70], [54, 58]]);
  shape(ctx, satchel, C.leather, C.ink, 1);
  poly(ctx, [[55, 53], [69, 54], [66, 61], [57, 60]], '#8d7350', C.leatherDark, .7);
  line(ctx, [[58, 64], [65, 65], [66, 70]], '#b69a6b', .65, .8);
  ctx.fillStyle = C.brass; ctx.fillRect(61, 59, 3, 4);
  grain(ctx, satchel, [54, 51, 17, 23], 416, 23);

  line(ctx, [[29, 47], [23, 53], [21, 58]], C.clothDark, 5.2);
  line(ctx, [[25, 52], [22, 56]], C.paper, 2.6, .75);
  // Exactly one small warm lantern, without a permanent large glow baked into it.
  shape(ctx, c => { c.arc(18, 55, 4, Math.PI, 0); }, null, C.brass, 1);
  poly(ctx, [[12, 57], [24, 57], [23, 71], [13, 72]], C.brassDark, C.ink, 1);
  poly(ctx, [[15, 60], [21, 60], [21, 68], [15, 69]], C.lamp, '', 0);
  line(ctx, [[17.5, 61], [17, 66], [19, 65]], C.lampLight, 1.15);
  line(ctx, [[11, 58], [24, 57]], C.paper, .75, .65);
  line(ctx, [[12, 71], [23, 71]], C.ink, 1.5);
}

function drawMoth(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 29, 47, 45, 10, .62);
  const left = outline([[27, 23], [17, 13], [4, 9], [7, 20], [3, 29], [10, 34], [9, 44], [18, 41], [27, 32]]);
  const right = outline([[31, 23], [41, 12], [54, 8], [51, 21], [56, 29], [48, 35], [49, 43], [40, 40], [31, 31]]);
  shape(ctx, left, '#7b727a', C.ink, 1); shape(ctx, right, '#6b6a75', C.ink, 1);
  poly(ctx, [[7, 12], [19, 19], [25, 26], [10, 22]], '#9d918d', '', 0);
  poly(ctx, [[52, 12], [40, 19], [33, 27], [49, 22]], '#92918e', '', 0);
  for (const flip of [-1, 1]) {
    const x = (offset: number) => 29 + offset * flip;
    line(ctx, [[x(2), 26], [x(12), 24], [x(22), 15]], '#383e4b', .8);
    line(ctx, [[x(4), 29], [x(16), 29], [x(23), 27]], '#3a404b', .8);
    line(ctx, [[x(3), 31], [x(13), 34], [x(17), 40]], '#333d47', .75);
    line(ctx, [[x(12), 25], [x(12), 20]], '#c5b6a4', .5, .8);
    line(ctx, [[x(16), 29], [x(19), 33]], '#c5b6a4', .5, .65);
  }
  grain(ctx, left, [3, 8, 24, 38], 92, 48, '#d1bca7'); grain(ctx, right, [31, 8, 25, 38], 95, 48, '#c2b6aa');
  // Broad, interrupted wing edges survive phone-size rendering. This is light
  // catching dry wing scales, with no surrounding glow or full bright outline.
  line(ctx, [[25, 23], [17, 14], [5, 10], [8, 20]], '#c2b5a8', 1.35, .86);
  line(ctx, [[10, 34], [10, 42], [17, 40]], '#adafa2', 1.1, .72);
  line(ctx, [[33, 23], [42, 14], [53, 9]], '#b8b7ad', 1.25, .8);
  line(ctx, [[55, 29], [48, 35], [49, 42]], '#9ba9a2', 1.05, .72);
  const body = outline([[26, 19], [31, 18], [34, 27], [32, 42], [29, 48], [26, 40], [24, 28]]);
  shape(ctx, body, '#344652', C.ink, .9);
  line(ctx, [[28, 21], [28, 39], [29, 45]], '#a2a99e', .8, .7);
  for (let y = 29; y < 43; y += 4) line(ctx, [[26, y], [31, y + 1]], C.ink, .65, .85);
  line(ctx, [[26, 20], [22, 14], [21, 9]], '#b8b7a6', .8);
  line(ctx, [[31, 20], [35, 14], [38, 9]], '#b8b7a6', .8);
  line(ctx, [[25, 25], [27, 24]], C.eye, 1.5); line(ctx, [[31, 24], [33, 25]], C.eye, 1.5);
}

function drawBeetle(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 34, 56, 57, 15, .72);
  for (const flip of [-1, 1]) {
    const x = (offset: number) => 33 + offset * flip;
    for (const [y, reach, lift] of [[24, 23, -9], [34, 27, 1], [44, 24, 12]]) {
      line(ctx, [[x(16), y], [x(reach), y + lift * .6], [x(reach + 4), y + lift]], C.ink, 3);
      line(ctx, [[x(16), y - 1], [x(reach), y + lift * .6 - 1], [x(reach + 3), y + lift - 1]], '#a4b09a', 1.55);
    }
  }
  const shell = (side: -1 | 1): Trace => c => {
    const x = (offset: number) => 33 + offset * side;
    c.moveTo(33, 14); c.bezierCurveTo(x(15), 11, x(24), 24, x(22), 37);
    c.bezierCurveTo(x(20), 48, x(11), 57, 33, 56); c.closePath();
  };
  shape(ctx, shell(-1), '#87937c', C.ink, 1.3); shape(ctx, shell(1), '#62786a', C.ink, 1.3);
  // A shallow, matte left ridge separates the whole body from blue-green soil.
  // Keep it broad enough to read at ~30 CSS pixels, rather than adding sparkle.
  ctx.save(); ctx.beginPath(); shell(-1)(ctx); ctx.clip();
  poly(ctx, [[28, 14], [19, 19], [14, 29], [15, 40], [18, 44], [18, 29], [23, 21], [30, 18]], '#b2b99a', '', 0);
  ctx.restore();
  for (const side of [-1, 1] as const) {
    const trace = shell(side); grain(ctx, trace, [9, 14, 48, 43], 212 + side, 80, '#c6c1a2');
    crossHatch(ctx, trace, [13, 24, 42, 34], C.ink, 4.5, .18);
    for (let i = 0; i < 3; i++) {
      const offset = 7 + i * 5;
      shape(ctx, c => { c.moveTo(33 + side * offset, 19 + i * 2); c.quadraticCurveTo(33 + side * (offset + 6), 35, 33 + side * (offset - 2), 49 - i * 3); }, null, '#9ea88a', .6);
    }
  }
  shape(ctx, c => { c.moveTo(30, 15); c.bezierCurveTo(18, 14, 10, 27, 12, 38); }, null, '#d0cfaa', 1.55);
  shape(ctx, c => { c.moveTo(54, 29); c.bezierCurveTo(57, 41, 47, 52, 38, 55); }, null, '#a8b69d', 1.25);
  line(ctx, [[33, 16], [32, 36], [33, 55]], '#1a3033', 1.5);
  const head = outline([[22, 18], [25, 10], [33, 7], [42, 12], [45, 20], [36, 24], [27, 23]]);
  shape(ctx, head, '#728676', C.ink, 1);
  poly(ctx, [[24, 12], [30, 8], [34, 9], [28, 17]], '#9a9f80', '', 0);
  line(ctx, [[25, 14], [22, 7], [18, 5]], '#aab09b', 1);
  line(ctx, [[40, 14], [43, 7], [48, 6]], '#9aa99a', 1);
  line(ctx, [[26, 18], [29, 17]], C.eye, 1.4); line(ctx, [[37, 17], [40, 18]], C.eye, 1.4);
  poly(ctx, [[28, 8], [29, 3], [33, 6], [36, 3], [38, 9]], C.bone, C.ink, .7);
}

function drawWisp(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 27, 53, 32, 9, .55);
  const shroud: Trace = c => {
    c.moveTo(30, 5); c.bezierCurveTo(22, 8, 10, 13, 12, 25); c.lineTo(7, 37); c.lineTo(17, 34);
    c.quadraticCurveTo(14, 46, 8, 54); c.lineTo(21, 48); c.lineTo(23, 59); c.lineTo(30, 48);
    c.lineTo(35, 54); c.lineTo(37, 41); c.lineTo(46, 38); c.lineTo(40, 28);
    c.bezierCurveTo(45, 17, 39, 9, 30, 5); c.closePath();
  };
  ctx.save(); ctx.globalAlpha = .74; shape(ctx, shroud, '#638996', '#a7beb9', .8); ctx.restore();
  poly(ctx, [[28, 8], [19, 18], [20, 31], [16, 44], [24, 39], [24, 53], [29, 40], [29, 24]], '#97b5b6', '', 0);
  poly(ctx, [[32, 15], [39, 23], [34, 35], [37, 41], [29, 42], [27, 31]], '#36556c', '', 0);
  line(ctx, [[21, 19], [18, 28], [21, 35], [19, 42]], '#c6d5c9', .7, .75);
  line(ctx, [[32, 11], [36, 18], [35, 25]], '#b2c5c2', .65, .65);
  line(ctx, [[22, 24], [26, 25]], '#efd2ac', 1.5); line(ctx, [[31, 25], [35, 23]], '#efd2ac', 1.5);
  poly(ctx, [[27, 30], [30, 30], [28, 36]], '#244151', '', 0);
  grain(ctx, shroud, [7, 6, 40, 54], 321, 90, '#dde5d1');
}

function drawSpitter(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 38, 67, 61, 15, .68);
  for (const side of [-1, 1]) {
    const x = (offset: number) => 37 + offset * side;
    poly(ctx, [[x(11), 49], [x(19), 57], [x(25), 66], [x(18), 67], [x(10), 60]], '#435c50', C.ink, .9);
    line(ctx, [[x(14), 54], [x(18), 60], [x(23), 64]], '#b9bea0', 1.2, .9);
  }
  const body = outline([[29, 22], [42, 19], [54, 31], [53, 49], [44, 62], [30, 65], [20, 53], [20, 36]]);
  shape(ctx, body, '#64715c', C.ink, 1.2);
  poly(ctx, [[38, 24], [48, 29], [46, 44], [40, 58], [30, 63], [36, 46]], '#3a564d', '', 0);
  grain(ctx, body, [19, 20, 37, 47], 674, 88, '#c3b996');
  // Dry overlapping seed-pod scales replace the old round mushroom cap.
  const scales: [Point[], string][] = [
    [[[7, 28], [20, 13], [30, 14], [23, 35]], '#79685c'],
    [[[22, 16], [34, 5], [42, 12], [41, 35], [29, 35]], '#9b8870'],
    [[[38, 12], [51, 10], [64, 22], [52, 38], [39, 34]], '#776f60'],
    [[[11, 29], [25, 24], [32, 39], [18, 42]], '#5b6152'],
    [[[42, 31], [60, 26], [67, 36], [51, 45]], '#545e52']
  ];
  scales.forEach(([points, tone], i) => { const trace = outline(points); shape(ctx, trace, tone, C.ink, .9); grain(ctx, trace, [5, 5, 62, 42], 700 + i, 25); });
  line(ctx, [[10, 26], [23, 17], [27, 17]], '#baaa8b', .8, .8);
  line(ctx, [[30, 16], [35, 9], [39, 13]], '#c4b28c', .75, .7);
  line(ctx, [[46, 16], [52, 15], [59, 22]], '#a9a285', .7, .65);
  line(ctx, [[8, 27], [20, 14], [28, 14]], '#c8ba98', 1.3, .86);
  line(ctx, [[30, 10], [34, 6], [42, 12]], '#d0bfa0', 1.25, .84);
  line(ctx, [[51, 11], [63, 22], [61, 27]], '#b5b39a', 1.1, .8);
  line(ctx, [[22, 38], [21, 51], [29, 62]], '#a7b49a', 1.2, .82);
  poly(ctx, [[24, 39], [29, 36], [32, 42], [27, 44]], '#d5c49a', C.ink, .6);
  poly(ctx, [[42, 38], [48, 37], [48, 43], [43, 43]], '#cbb990', C.ink, .6);
  line(ctx, [[27, 40], [29, 41]], '#8f4e39', 1.2); line(ctx, [[44, 40], [47, 40]], '#8f4e39', 1.2);
  poly(ctx, [[31, 48], [43, 46], [50, 56], [46, 63], [29, 65], [24, 58]], '#9d9c75', C.ink, 1);
  poly(ctx, [[30, 52], [42, 51], [47, 57], [43, 61], [29, 61], [27, 58]], '#1d373a', '#c0b48b', .9);
  line(ctx, [[31, 56], [41, 55]], '#647c6c', .9, .8);
  line(ctx, [[28, 64], [34, 62], [45, 63]], '#c0b58f', .6, .8);
}

function drawBoss(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 61, 121, 100, 23, .67);
  const mantle = outline([[43, 43], [56, 33], [72, 39], [85, 56], [93, 81], [112, 115], [96, 111], [87, 124], [76, 117], [62, 129], [51, 119], [38, 126], [30, 115], [13, 119], [27, 90], [32, 62]]);
  shape(ctx, mantle, '#3b505e', C.ink, 1.4);
  poly(ctx, [[48, 42], [55, 47], [47, 80], [40, 115], [30, 119], [25, 112], [35, 78]], '#697d7c', '', 0);
  poly(ctx, [[64, 43], [77, 53], [78, 86], [92, 117], [80, 115], [65, 127], [57, 113]], '#253d50', '', 0);
  poly(ctx, [[42, 59], [47, 63], [35, 100], [24, 116], [19, 116]], '#4c656a', '', 0);
  line(ctx, [[52, 58], [50, 84], [46, 113]], '#b0b6a0', .8, .58);
  line(ctx, [[69, 64], [70, 92], [79, 116]], '#879e99', .8, .5);
  line(ctx, [[78, 72], [84, 97], [98, 113]], '#9da68d', .7, .35);
  line(ctx, [[29, 113], [38, 123], [49, 116], [62, 126], [76, 115], [87, 122], [96, 109]], '#a2ab94', .7, .6);
  grain(ctx, mantle, [12, 34, 102, 95], 881, 190, '#b8bca5');
  crossHatch(ctx, mantle, [51, 46, 62, 80], C.ink, 5, .3);
  line(ctx, [[43, 44], [33, 63], [29, 89], [16, 116], [28, 113]], '#b2b5a1', 1.5, .81);
  line(ctx, [[78, 46], [86, 59], [94, 83]], '#93a79d', 1.25, .76);
  line(ctx, [[95, 91], [110, 114], [97, 110], [87, 122]], '#98a99c', 1.25, .72);

  // Antlers are asymmetrical branches with broken bark, rather than a smooth crown.
  const branches: Point[][] = [
    [[46, 49], [34, 34], [26, 19], [22, 7]], [[31, 28], [16, 20], [10, 10]],
    [[24, 16], [32, 10], [34, 3]], [[38, 39], [17, 37], [8, 31]],
    [[72, 45], [84, 30], [91, 14], [95, 3]], [[86, 26], [102, 19], [111, 10]],
    [[92, 14], [86, 8], [85, 2]], [[79, 36], [100, 36], [112, 28]]
  ];
  for (const points of branches) { line(ctx, points, C.ink, 5.6); line(ctx, points, '#858c7b', 3.1); line(ctx, points, '#b4b49c', .7, .65); }
  const cowl = outline([[38, 43], [44, 29], [57, 23], [74, 30], [83, 46], [78, 68], [67, 82], [46, 72]]);
  shape(ctx, cowl, '#263c4b', C.ink, 1.2);
  grain(ctx, cowl, [36, 22, 48, 61], 899, 69, '#aab3a0');
  const mask = outline([[49, 38], [61, 32], [74, 40], [70, 59], [64, 78], [56, 83], [48, 64], [45, 50]]);
  shape(ctx, mask, C.bone, C.ink, 1);
  poly(ctx, [[62, 35], [72, 41], [65, 59], [63, 76], [58, 80], [58, 53]], '#858c7d', '', 0);
  poly(ctx, [[47, 49], [55, 51], [55, 57], [49, 55]], '#21333e', '', 0);
  poly(ctx, [[62, 51], [71, 48], [68, 55], [62, 57]], '#21333e', '', 0);
  line(ctx, [[49, 52], [54, 54]], C.eye, 1.1); line(ctx, [[63, 54], [68, 51]], C.eye, 1.1);
  poly(ctx, [[58, 58], [62, 67], [56, 69]], '#49564f', '', 0);
  line(ctx, [[55, 74], [60, 76], [64, 72]], '#46544d', .8);
  line(ctx, [[51, 39], [51, 46], [48, 49]], '#ece0b9', .7, .75);
  grain(ctx, mask, [45, 32, 30, 51], 903, 51, '#e0d8ba');
  // A weathered seal hangs from a cord on the cloak.
  line(ctx, [[50, 78], [54, 95], [62, 99], [71, 90]], C.brassDark, 1.1);
  poly(ctx, [[56, 96], [62, 92], [68, 96], [67, 103], [60, 106], [55, 102]], '#91825e', C.ink, .8);
  line(ctx, [[62, 96], [59, 101], [64, 100]], C.paper, .7, .8);
}

function drawLantern(ctx: CanvasRenderingContext2D) {
  shape(ctx, c => { c.moveTo(18, 14); c.bezierCurveTo(15, 4, 30, 1, 31, 10); c.quadraticCurveTo(31, 14, 29, 16); }, null, C.brassDark, 2.4);
  shape(ctx, c => { c.moveTo(19, 13); c.bezierCurveTo(18, 7, 27, 5, 29, 10); }, null, C.paper, .7);
  poly(ctx, [[12, 18], [36, 18], [40, 24], [37, 53], [10, 53], [8, 24]], C.brassDark, C.ink, 1.3);
  poly(ctx, [[15, 24], [33, 24], [32, 48], [15, 48]], '#c09e5f', C.ink, .8);
  poly(ctx, [[17, 26], [30, 26], [29, 46], [18, 46]], '#e6c57e', '', 0);
  poly(ctx, [[23, 30], [26, 36], [24, 43], [21, 40], [22, 35]], C.lampLight, '', 0);
  line(ctx, [[23, 25], [23, 48]], '#786d4e', .85);
  line(ctx, [[14, 24], [15, 49]], '#e3d0a1', .7, .8);
  poly(ctx, [[8, 18], [39, 18], [42, 23], [7, 23]], C.iron, C.ink, 1);
  poly(ctx, [[10, 51], [38, 51], [41, 56], [7, 56]], C.iron, C.ink, 1);
  line(ctx, [[10, 19], [36, 19]], '#abb299', .7, .7);
  line(ctx, [[11, 53], [35, 53]], '#a29c7c', .8, .7);
  grain(ctx, outline([[8, 18], [40, 18], [38, 55], [8, 55]]), [8, 18, 33, 38], 544, 39, '#d7c594');
}

function drawBeacon(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 50, 126, 93, 14);
  const foundation = outline([[8, 117], [26, 108], [75, 108], [92, 117], [87, 130], [14, 130]]);
  shape(ctx, foundation, '#4e6260', C.ink, 1.2);
  poly(ctx, [[14, 116], [27, 111], [75, 111], [86, 116], [78, 122], [21, 122]], '#7e8879', '#243a3c', .8);
  poly(ctx, [[21, 106], [35, 99], [68, 99], [81, 106], [76, 115], [23, 115]], '#758073', C.ink, 1);
  const shaft = outline([[29, 48], [39, 41], [65, 43], [73, 51], [69, 104], [63, 109], [35, 107], [27, 102]]);
  shape(ctx, shaft, '#657671', C.ink, 1.1);
  poly(ctx, [[29, 50], [39, 44], [40, 106], [34, 106], [29, 101]], '#a0a48b', '', 0);
  poly(ctx, [[62, 45], [71, 51], [68, 104], [63, 108], [59, 105]], '#3f5755', '', 0);
  line(ctx, [[31, 64], [45, 64], [47, 65], [68, 65]], '#253e3e', .7, .8);
  line(ctx, [[28, 84], [44, 85], [46, 84], [70, 85]], '#2c4341', .7, .8);
  line(ctx, [[44, 64], [43, 84]], '#2b4341', .75, .8); line(ctx, [[56, 84], [55, 105]], '#2a4341', .8);
  line(ctx, [[34, 51], [35, 60]], '#d0c7a1', .7, .55);
  const chamber = outline([[26, 29], [37, 24], [67, 25], [76, 31], [73, 67], [28, 67]]);
  shape(ctx, chamber, '#253d43', C.ink, 1.1);
  poly(ctx, [[33, 30], [67, 30], [67, 64], [33, 64]], '#152b34', '#74857a', 1);
  // The separate lantern texture fits this aperture at x=50,y=49.
  line(ctx, [[30, 30], [30, 65]], '#b2b99d', 1.1, .7); line(ctx, [[71, 31], [71, 66]], '#708478', .9, .7);
  poly(ctx, [[18, 29], [27, 17], [49, 5], [60, 9], [82, 25], [83, 32]], '#4b6268', C.ink, 1.2);
  poly(ctx, [[23, 26], [49, 8], [57, 11], [39, 26]], '#8c9a92', '', 0);
  poly(ctx, [[54, 9], [77, 25], [59, 27], [49, 18]], '#344e59', '', 0);
  line(ctx, [[21, 28], [81, 29]], '#b1b29a', 1, .8);
  line(ctx, [[37, 23], [49, 14], [64, 24]], '#b7b79a', .6, .6);
  grain(ctx, shaft, [26, 44, 49, 65], 1003, 160, '#c8c3a1');
  grain(ctx, foundation, [8, 108, 84, 24], 1006, 67, '#c5bea0');
  moss(ctx, [[12, 120], [25, 117], [31, 121], [26, 126], [16, 127]], 333);
  moss(ctx, [[57, 91], [65, 89], [69, 93], [66, 99], [61, 97]], 338);
  line(ctx, [[47, 91], [52, 94], [49, 99], [52, 104]], '#243d3d', .65);
  poly(ctx, [[45, 75], [50, 71], [56, 75], [54, 80], [47, 81]], '#9b997a', '#314746', .6);
}

function drawPostbox(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 45, 96, 71, 12);
  poly(ctx, [[29, 56], [37, 56], [36, 95], [29, 97], [26, 93]], '#78684d', C.ink, 1.2);
  poly(ctx, [[56, 55], [63, 55], [64, 95], [56, 95]], '#4d5142', C.ink, 1.2);
  line(ctx, [[31, 62], [32, 91]], '#c1aa7b', .8, .7); line(ctx, [[58, 62], [60, 89]], '#a6976d', .65, .5);
  line(ctx, [[29, 78], [61, 78]], '#3d463d', 4.3);
  const box = outline([[19, 32], [25, 23], [59, 22], [72, 30], [72, 60], [66, 67], [22, 66], [17, 59]]);
  shape(ctx, box, '#5f766e', C.ink, 1.3);
  poly(ctx, [[20, 33], [29, 26], [60, 25], [69, 31], [62, 37], [20, 38]], '#9d9d79', '#324944', .8);
  poly(ctx, [[63, 36], [71, 31], [71, 58], [65, 65], [63, 56]], '#334e4c', '', 0);
  line(ctx, [[25, 42], [58, 42]], '#1d3738', 2.1);
  line(ctx, [[25, 41], [57, 41]], '#c5c29a', .7, .8);
  poly(ctx, [[29, 49], [54, 48], [55, 60], [30, 61]], '#7d8974', '#b1ad88', .7);
  line(ctx, [[30, 49], [42, 55], [53, 49]], '#d3c99e', .8, .85);
  line(ctx, [[30, 59], [37, 54]], '#3c5550', .65); line(ctx, [[54, 58], [47, 54]], '#3c5550', .65);
  grain(ctx, box, [17, 23, 56, 45], 1113, 104, '#d0c39a');
  moss(ctx, [[19, 58], [25, 56], [29, 58], [27, 64], [22, 65]], 667);
  line(ctx, [[66, 30], [67, 17], [76, 19], [74, 26], [67, 25]], '#96845c', 1.8);
}

function drawSpring(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 68, 109, 122, 17);
  // Worn stone coping with individual cuts; the water is an ink wash, not a glossy disk.
  const basin = outline([[17, 81], [31, 71], [56, 67], [87, 69], [109, 78], [119, 91], [112, 105], [91, 112], [49, 114], [24, 104], [14, 92]]);
  shape(ctx, basin, '#667976', C.ink, 1.2);
  poly(ctx, [[18, 87], [32, 77], [57, 73], [85, 75], [106, 83], [110, 91], [99, 101], [77, 107], [45, 106], [26, 99]], '#334f55', '#9aab9b', 1);
  const water = outline([[28, 86], [43, 80], [64, 78], [88, 81], [100, 88], [99, 96], [80, 102], [49, 101], [32, 95]]);
  shape(ctx, water, '#3b626d', '#1a3b45', .8);
  poly(ctx, [[34, 86], [57, 81], [81, 83], [91, 88], [61, 88], [43, 93], [31, 92]], '#72959a', '', 0);
  for (let i = 0; i < 5; i++) line(ctx, [[37 + i * 3, 87 + i * 3], [54 + i * 6, 88 + i * 2]], '#bfd0bf', .65, .28 + i * .04);
  line(ctx, [[25, 99], [27, 107]], '#243f40', .8); line(ctx, [[45, 105], [44, 113]], '#243f40', .8);
  line(ctx, [[77, 106], [77, 113]], '#243f40', .8); line(ctx, [[104, 99], [108, 106]], '#243f40', .8);
  grain(ctx, basin, [14, 67, 105, 48], 1208, 160, '#c9c6aa');
  moss(ctx, [[16, 91], [22, 88], [29, 93], [27, 101], [20, 101]], 143);
  moss(ctx, [[87, 107], [97, 101], [107, 104], [100, 110], [90, 113]], 147);

  // A tiny cloth shelter and a tea shelf make this a place to stop, rather than a UI object.
  line(ctx, [[24, 30], [23, 76]], C.ink, 4); line(ctx, [[104, 28], [106, 77]], C.ink, 4);
  line(ctx, [[24, 30], [23, 75]], '#877b5c', 2.2); line(ctx, [[104, 29], [106, 77]], '#877b5c', 2.2);
  const canopy = outline([[20, 30], [34, 19], [65, 16], [93, 19], [111, 29], [105, 43], [92, 41], [78, 46], [60, 42], [43, 45], [24, 41]]);
  shape(ctx, canopy, '#72817b', C.ink, 1);
  poly(ctx, [[23, 30], [42, 21], [65, 19], [59, 42], [43, 44], [25, 39]], '#9ca38b', '', 0);
  poly(ctx, [[66, 18], [92, 21], [108, 30], [103, 41], [91, 39], [78, 44]], '#4d686c', '', 0);
  line(ctx, [[23, 31], [46, 29], [65, 20], [84, 29], [107, 31]], '#c9c1a0', .7, .7);
  grain(ctx, canopy, [20, 16, 91, 31], 1218, 100, '#dad2ae');
  line(ctx, [[25, 29], [17, 46]], '#2b4143', .8); line(ctx, [[105, 30], [114, 47]], '#2b4143', .8);
  poly(ctx, [[9, 61], [36, 61], [42, 66], [39, 70], [10, 69]], '#7e7557', C.ink, .9);
  line(ctx, [[13, 70], [13, 81]], C.leatherDark, 3); line(ctx, [[34, 70], [35, 79]], C.leatherDark, 3);
  poly(ctx, [[18, 51], [29, 51], [28, 62], [20, 63]], '#c5bda0', C.ink, .8);
  shape(ctx, c => { c.moveTo(29, 53); c.bezierCurveTo(38, 51, 37, 61, 29, 60); }, null, '#b7b49a', 1.4);
  line(ctx, [[20, 54], [27, 54]], '#566e67', .8);
  shape(ctx, c => { c.moveTo(23, 46); c.bezierCurveTo(17, 41, 27, 38, 22, 32); }, null, '#d3d8bd', .7);
  line(ctx, [[101, 48], [103, 61]], '#b7ad80', .8);
  oval(ctx, 104, 60, 6, 8, '#a29d78', C.ink, .8, -.12);
  shape(ctx, c => { c.arc(105, 58, 5, -.9, 2.4); }, null, '#e1d5a7', 1);
}

function drawObservatory(ctx: CanvasRenderingContext2D) {
  footprint(ctx, 68, 116, 121, 16);
  const base = outline([[11, 103], [29, 94], [58, 89], [91, 93], [120, 104], [121, 113], [100, 125], [59, 130], [25, 122], [11, 114]]);
  shape(ctx, base, '#586b6f', C.ink, 1.2);
  poly(ctx, [[16, 103], [33, 97], [59, 93], [87, 97], [115, 105], [97, 115], [59, 120], [29, 114]], '#87918a', '#2a454c', .8);
  line(ctx, [[17, 107], [30, 116], [58, 123], [99, 118], [117, 109]], '#b1b09a', .7, .6);
  line(ctx, [[49, 94], [51, 104], [40, 110], [42, 118]], '#3a5052', .7);
  line(ctx, [[90, 97], [82, 109], [89, 117]], '#3a5052', .7);
  grain(ctx, base, [10, 89, 113, 42], 1409, 140, '#c4bea0');
  moss(ctx, [[14, 112], [28, 114], [33, 122], [24, 123], [16, 118]], 872);

  poly(ctx, [[56, 78], [66, 72], [75, 77], [85, 112], [76, 115], [65, 91], [54, 113], [47, 111]], C.iron, C.ink, 1.1);
  line(ctx, [[58, 81], [51, 108]], '#b6aa82', 1, .7); line(ctx, [[72, 81], [81, 110]], '#b6aa82', 1, .6);
  poly(ctx, [[58, 80], [72, 79], [74, 88], [56, 89]], '#8d845e', C.ink, .8);
  // Nested instrument circles are thin metal rails with engraved ticks, never glossy fill.
  ctx.save(); ctx.translate(65, 47); ctx.rotate(-.22);
  oval(ctx, 0, 0, 31, 36, null, '#1a303a', 4.8);
  oval(ctx, 0, 0, 31, 36, null, C.brass, 2.2);
  oval(ctx, -1, -1, 28, 33, null, '#c6bc94', .65);
  oval(ctx, 0, 0, 17, 34, null, '#8b8c73', 1.5, .28);
  oval(ctx, 0, 0, 31, 10, null, '#b4ad88', 1.4, -.14);
  line(ctx, [[-29, -6], [28, 7]], '#c6ba8c', 1.2);
  line(ctx, [[-4, -35], [4, 35]], '#596d6b', 1.5);
  for (let i = 0; i < 24; i++) {
    const a = i * Math.PI / 12, outer = i % 3 ? 1 : 1.03;
    line(ctx, [[Math.cos(a) * 28, Math.sin(a) * 33], [Math.cos(a) * 30.2 * outer, Math.sin(a) * 35.2 * outer]], '#d1c49a', .5, .8);
  }
  poly(ctx, [[-10, 2], [-1, -15], [5, -3], [15, -5], [4, 3], [1, 17], [-3, 7]], '#a7b6aa', '#344c53', .65);
  oval(ctx, 0, 0, 3, 3.3, '#d8c691', C.ink, .7);
  ctx.restore();
  line(ctx, [[65, 8], [66, 1]], C.brass, 1); line(ctx, [[61, 5], [70, 5]], C.brass, .8);
  // A battered folio, its tiny strokes intentionally non-verbal.
  poly(ctx, [[92, 97], [106, 95], [120, 98], [119, 112], [105, 109], [92, 112]], '#c5bb96', C.ink, .9);
  poly(ctx, [[94, 99], [105, 98], [106, 107], [94, 109]], '#dfd0a8', '', 0);
  line(ctx, [[106, 98], [105, 109]], '#897e5c', .8);
  for (let i = 0; i < 3; i++) { line(ctx, [[96, 101 + i * 2.2], [102, 100.5 + i * 2.2]], '#8b8969', .45); line(ctx, [[109, 101 + i * 2.1], [117, 102 + i * 2.1]], '#8b8969', .45); }
}

function sprite(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): ArtSprite {
  return { width, height, draw: ctx => { ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; draw(ctx); ctx.restore(); } };
}

export const ART_SPRITES: Record<string, ArtSprite> = {
  courier: sprite(88, 96, drawCourier),
  moth: sprite(58, 58, drawMoth),
  beetle: sprite(66, 66, drawBeetle),
  wisp: sprite(54, 62, drawWisp),
  spitter: sprite(74, 78, drawSpitter),
  boss: sprite(120, 136, drawBoss),
  lantern: sprite(48, 62, drawLantern),
  beacon: sprite(100, 150, drawBeacon),
  postbox: sprite(90, 110, drawPostbox),
  'site-spring': sprite(136, 128, drawSpring),
  'site-observatory': sprite(136, 136, drawObservatory)
};
