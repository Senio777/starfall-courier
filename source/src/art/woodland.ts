/**
 * Original matte woodland plate. Draw once into a CanvasTexture whose backing
 * store is larger than the logical world, then display at logical world size.
 * All coordinates below are authored against the 1200 × 1400 game map.
 */
type Point = { x: number; y: number };
type Trail = { a: Point; b: Point; c: Point; d: Point; width: number; side?: boolean };

const GATE = { x: 600, y: 720 };
const CLEARINGS = [GATE, { x: 295, y: 365 }, { x: 946, y: 556 }, { x: 535, y: 1150 }, { x: 450, y: 600 }, { x: 770, y: 950 }];
const TRAILS: Trail[] = [
  { a: GATE, b: { x: 569, y: 590 }, c: { x: 365, y: 520 }, d: CLEARINGS[1], width: 28 },
  { a: GATE, b: { x: 729, y: 696 }, c: { x: 811, y: 535 }, d: CLEARINGS[2], width: 28 },
  { a: GATE, b: { x: 667, y: 879 }, c: { x: 509, y: 983 }, d: CLEARINGS[3], width: 30 },
  { a: { x: 505, y: 600 }, b: { x: 479, y: 608 }, c: { x: 455, y: 622 }, d: CLEARINGS[4], width: 15, side: true },
  { a: { x: 610, y: 937 }, b: { x: 657, y: 916 }, c: { x: 726, y: 975 }, d: CLEARINGS[5], width: 15, side: true }
];

function curve(trail: Trail, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * trail.a.x + 3 * u * u * t * trail.b.x + 3 * u * t * t * trail.c.x + t * t * t * trail.d.x,
    y: u * u * u * trail.a.y + 3 * u * u * t * trail.b.y + 3 * u * t * t * trail.c.y + t * t * t * trail.d.y
  };
}

/** No DOM, network, random global state or gameplay mutation is needed. */
export function renderWoodland(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  let seed = 0x701ab3;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const between = (min: number, max: number) => min + random() * (max - min);
  const pick = <T>(values: readonly T[]): T => values[Math.floor(random() * values.length)];
  const line = (points: Point[], color: string, stroke = 1) => {
    if (points.length < 2) return;
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.strokeStyle = color; ctx.lineWidth = stroke; ctx.stroke();
  };
  const polygon = (points: Point[], color: string, stroke?: string, strokeWidth = 1) => {
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = strokeWidth; ctx.stroke(); }
  };
  const trailSamples = TRAILS.flatMap(trail => Array.from({ length: 32 }, (_, i) => curve(trail, i / 31)));
  const nearTrail = (x: number, y: number, distance: number) => trailSamples.some(point => (point.x - x) ** 2 + (point.y - y) ** 2 < distance * distance);
  const nearClearing = (x: number, y: number, distance: number) => CLEARINGS.some(point => ((point.x - x) / 1.15) ** 2 + ((point.y - y) / .78) ** 2 < distance * distance);

  ctx.save();
  ctx.scale(width / 1200, height / 1400);
  ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  ctx.fillStyle = '#19272a'; ctx.fillRect(0, 0, 1200, 1400);

  // Broad illumination is continuous. Small, broken dry-brush marks supply
  // ground variation without any large polygon patch or visible tiled edge.
  const groundLight = ctx.createLinearGradient(0, 0, 1000, 1500);
  groundLight.addColorStop(0, '#29403740');
  groundLight.addColorStop(.42, '#21352d08');
  groundLight.addColorStop(1, '#0d1b2540');
  ctx.fillStyle = groundLight; ctx.fillRect(0, 0, 1200, 1400);
  for (let i = 0; i < 1250; i++) {
    const x = between(-20, 1220), y = between(-20, 1420), length = between(3, 19);
    const bend = between(-2, 3);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + length * .45, y + bend, x + length, y - between(.3, 1.6));
    ctx.strokeStyle = pick(['#6e7b4f0b', '#7f876c0d', '#071a211c', '#6973610b']);
    ctx.lineWidth = between(.6, 2.7); ctx.stroke();
  }

  // Fine paper-like stipple. Individual marks remain small and low contrast;
  // none is enlarged into an obvious "texture tile".
  for (let i = 0; i < 3400; i++) {
    const x = random() * 1200, y = random() * 1400;
    ctx.fillStyle = i % 4 ? 'rgba(4,14,19,.10)' : 'rgba(178,185,155,.045)';
    ctx.fillRect(x, y, between(.45, 1.4), between(.35, 1.1));
  }

  // The eastern burn has a genuine winding bank, with shallow angular stone
  // shelves and sparse broken reflections. It is scenery, never an obstacle.
  const river: Point[] = [];
  for (let y = -40; y <= 1440; y += 34) river.push({ x: 1112 + Math.sin(y / 151) * 34 + Math.sin(y / 62) * 8, y });
  polygon([
    ...river.map(point => ({ x: point.x - 62, y: point.y })),
    ...river.slice().reverse().map(point => ({ x: point.x + 80, y: point.y }))
  ], '#101f28');
  line(river.map(point => ({ x: point.x - 63, y: point.y })), '#334140', 4);
  line(river.map(point => ({ x: point.x - 58, y: point.y })), '#64726847', 1);
  for (let i = 0; i < 125; i++) {
    const y = random() * 1400, x = 1112 + Math.sin(y / 151) * 34 + Math.sin(y / 62) * 8;
    const u = between(-45, 67), length = between(4, 28);
    line([{ x: x + u - length * .5, y }, { x: x + u + length * .5, y: y - between(.3, 1.5) }], i % 6 === 0 ? '#7c918239' : '#4a67713d', between(.5, 1));
  }

  // Exposed earth fades through small pigment marks. It has no enclosing
  // geometric silhouette: the player should read a place, not a cut-out tile.
  CLEARINGS.forEach((point, i) => {
    const rx = i === 0 ? 98 : 79, ry = i === 0 ? 60 : 45;
    for (let n = 0; n < 360; n++) {
      const a = random() * Math.PI * 2, radius = Math.sqrt(random());
      const x = point.x + Math.cos(a) * rx * radius;
      const y = point.y + 12 + Math.sin(a) * ry * radius;
      const opacity = (1 - radius) * .14 + .025;
      line([{ x, y }, { x: x + between(2, 9), y: y - between(.2, 1.1) }], `rgba(142,139,100,${opacity})`, between(.6, 1.9));
    }
  });

  // A restrained palette and a ragged edge give trails the quality of worn
  // gravel. A single straight green ribbon was what made the old map plastic.
  for (const trail of TRAILS) {
    const edges: Point[][] = [[], []];
    for (let i = 0; i < 100; i++) {
      const t = i / 99, point = curve(trail, t);
      const next = curve(trail, Math.min(1, t + .01)), previous = curve(trail, Math.max(0, t - .01));
      const angle = Math.atan2(next.y - previous.y, next.x - previous.x);
      for (let side = 0; side < 2; side++) {
        const offset = trail.width * between(.43, .57) * (side ? 1 : -1);
        edges[side].push({ x: point.x - Math.sin(angle) * offset, y: point.y + Math.cos(angle) * offset });
      }
    }
    polygon([...edges[0], ...edges[1].reverse()], trail.side ? '#66664a32' : '#69694d49');
    for (let i = 0; i < (trail.side ? 140 : 380); i++) {
      const t = between(.03, .97), point = curve(trail, t), next = curve(trail, Math.min(1, t + .012));
      const angle = Math.atan2(next.y - point.y, next.x - point.x), side = between(-1, 1);
      const distance = trail.width * .56 * side;
      const x = point.x - Math.sin(angle) * distance, y = point.y + Math.cos(angle) * distance;
      line([{ x, y }, { x: x + Math.cos(angle) * between(1.1, 4.8), y: y + Math.sin(angle) * between(1.1, 4.8) }], i % 4 ? '#b7aa773d' : '#0c1c2152', between(.5, 1.1));
      if (i % 6 === 0) {
        const edge = trail.width * between(.5, .72) * (side < 0 ? -1 : 1);
        const ex = point.x - Math.sin(angle) * edge, ey = point.y + Math.cos(angle) * edge;
        polygon([{ x: ex, y: ey }, { x: ex + 3, y: ey - 1.5 }, { x: ex + 5, y: ey + .7 }, { x: ex + 1, y: ey + 2 }], '#777d6366');
      }
    }
  }

  // Dry undergrowth uses directional blades and narrow leaf shapes. It is
  // intentionally quieter in traversable clearings and along the main trails.
  for (let i = 0; i < 470; i++) {
    const x = random() * 1040, y = random() * 1400;
    if (nearClearing(x, y, 82) || nearTrail(x, y, 26)) continue;
    const h = between(3, 11), lean = between(-5, 5);
    line([{ x: x - 3, y }, { x: x - 4 + lean, y: y - h * .7 }, { x: x - 2 + lean, y: y - h }], pick(['#54625270', '#6c755b57', '#41595080', '#67756666']), .7);
    line([{ x: x + 1, y }, { x: x + 3 + lean, y: y - h * .9 }], '#7f8b694f', .6);
  }

  const fern = (x: number, y: number, length: number, angle: number) => {
    const dx = Math.cos(angle), dy = Math.sin(angle), px = -dy, py = dx;
    const end = { x: x + dx * length, y: y + dy * length };
    line([{ x, y }, end], '#7d88624d', .7);
    for (let n = 1; n <= 5; n++) {
      const t = n / 6, bx = x + dx * length * t, by = y + dy * length * t;
      const leaf = length * .24 * (1 - t * .75);
      for (const side of [-1, 1]) polygon([
        { x: bx, y: by },
        { x: bx + px * leaf * side + dx * leaf * .18, y: by + py * leaf * side + dy * leaf * .18 },
        { x: bx + dx * leaf * .9, y: by + dy * leaf * .9 }
      ], n % 2 ? '#59694d80' : '#71816064');
    }
  };
  for (let i = 0; i < 70; i++) {
    const x = between(30, 1025), y = between(20, 1380);
    if (nearClearing(x, y, 85) || nearTrail(x, y, 35)) continue;
    const direction = between(-Math.PI * .95, -.15);
    fern(x, y, between(14, 24), direction);
    if (i % 3 === 0) fern(x, y, between(11, 18), direction + .72);
  }

  const rock = (x: number, y: number, size: number) => {
    polygon([{ x: x - size * .7, y: y + size * .23 }, { x: x + size * .72, y: y + size * .13 }, { x: x + size * .95, y: y + size * .54 }, { x: x - size * .4, y: y + size * .68 }], '#091b227a');
    const shape = [
      { x: x - size * .7, y: y + size * .12 }, { x: x - size * .45, y: y - size * .43 },
      { x: x + size * .32, y: y - size * .57 }, { x: x + size * .78, y: y - size * .05 },
      { x: x + size * .42, y: y + size * .37 }, { x: x - size * .39, y: y + size * .46 }
    ];
    polygon(shape, '#40504d');
    polygon([shape[0], shape[1], shape[2], { x: x + size * .05, y: y + size * .06 }], '#59645b');
    line([shape[1], shape[2], { x: x + size * .58, y: y - size * .22 }], '#8b8f735c', .75);
    line([{ x: x - size * .13, y: y - size * .1 }, { x: x + size * .09, y: y + size * .24 }], '#1c33386e', .65);
    if (size > 12) line([{ x: x - size * .44, y: y - size * .18 }, { x: x - size * .1, y: y - size * .29 }], '#8b966d6b', 1.2);
  };
  for (let i = 0; i < 100; i++) {
    const x = between(20, 1035), y = between(20, 1380);
    if (nearClearing(x, y, 85) || nearTrail(x, y, 36)) continue;
    rock(x, y, between(4, i % 5 === 0 ? 18 : 9));
  }

  // Oblique spruce, viewed from above but with visible height and trunk.
  // Each bough sweeps out and down; its many uneven short needles break the
  // silhouette. There is no radial star, regular cone or glossy round crown.
  const pine = (x: number, y: number, height: number, variant: number) => {
    const lean = height * between(-.09, .025), trunk = height * .029;
    // The same upper-left light direction is used by foliage, rocks and bark.
    // Several broken narrow shapes make a cast shadow rather than a dark disc.
    for (let n = 0; n < 5; n++) {
      const p = n / 5, width = height * (.23 - p * .025);
      polygon([
        { x: x - width * .7 + p * height * .49, y: y - 4 + p * height * .23 },
        { x: x + width * .6 + p * height * .49, y: y - 3 + p * height * .23 },
        { x: x + height * (.72 + p * .06), y: y + height * (.30 + p * .06) },
        { x: x + height * (.57 + p * .07), y: y + height * (.38 + p * .05) }
      ], n % 2 ? '#06171c16' : '#06171c23');
    }
    for (let i = 0; i < 35; i++) {
      const px = x + between(-height * .32, height * .36), py = y + between(-height * .09, height * .13);
      line([{ x: px, y: py }, { x: px + between(2, 6), y: py - 1 }], i % 3 ? '#0b1c2459' : '#6d71553d', .8);
    }
    polygon([
      { x: x - trunk, y: y + 2 }, { x: x + lean - trunk * .38, y: y - height * .91 },
      { x: x + lean + trunk * .30, y: y - height * .91 }, { x: x + trunk, y: y + 2 }
    ], '#6a6850');
    line([{ x: x - trunk * .55, y: y - 1 }, { x: x + lean - trunk * .18, y: y - height * .83 }], '#a39c714f', .75);
    line([{ x: x - trunk * .15, y: y - height * .12 }, { x: x + trunk * .65, y: y + 3 }, { x: x + height * .08, y: y + height * .04 }], '#26332a', 1.7);
    line([{ x: x - height * .07, y: y + height * .04 }, { x: x - trunk, y: y - 1 }], '#7f7d594d', .8);

    const palettes = variant % 3 === 0
      ? ['#243e35', '#2d493c', '#355141', '#405b47']
      : variant % 3 === 1
        ? ['#233c36', '#2d463c', '#365044', '#435d4b']
        : ['#263c32', '#314839', '#3b5040', '#485c47'];
    // Branch mass is asymmetrical. Individual boughs use an arched centreline
    // with independently jittered serrations instead of repeated triangles.
    const bough = (root: Point, end: Point, thickness: number, shade: number, lit: boolean) => {
      const control = { x: root.x + (end.x - root.x) * .58, y: root.y + thickness * 1.9 };
      const at = (t: number): Point => ({
        x: (1 - t) ** 2 * root.x + 2 * (1 - t) * t * control.x + t * t * end.x,
        y: (1 - t) ** 2 * root.y + 2 * (1 - t) * t * control.y + t * t * end.y
      });
      const edgeA: Point[] = [], edgeB: Point[] = [];
      for (let n = 0; n <= 10; n++) {
        const t = n / 10, p = at(t), r = thickness * (1 - t * .92);
        edgeA.push({ x: p.x + between(-.35, .35) * r, y: p.y - r * between(.35, .8) });
        edgeB.push({ x: p.x + between(-.8, .8) * r, y: p.y + r * between(.5, 1.5) });
      }
      polygon([...edgeA, ...edgeB.reverse()], palettes[shade]);
      const front = at(.25), mid = at(.58), tip = at(.92);
      line([front, mid, tip], lit ? '#81937245' : '#657e6352', .72);
      for (let n = 1; n <= 12; n++) {
        const t = n / 13, p = at(t), needle = thickness * between(.7, 1.65) * (1 - t * .63);
        const side = Math.sign(end.x - root.x);
        line([
          { x: p.x - side * needle * .6, y: p.y - needle * .47 }, p,
          { x: p.x + side * needle * .83, y: p.y + needle * .7 }
        ], n % 3 === 0 && lit ? '#9da78458' : lit ? '#758b6857' : '#46634d6e', between(.48, .75));
      }
      // Sparse outer tips stay fine and readable at a two-times backing scale.
      for (let n = 0; n < 3; n++) {
        const p = at(.74 + n * .075), direction = Math.sign(end.x - root.x);
        line([p, { x: p.x + direction * thickness * between(.8, 1.8), y: p.y + thickness * between(-.6, .45) }], lit ? '#87997768' : '#526f5557', .55);
      }
    };
    for (let tier = 0; tier < 9; tier++) {
      const t = tier / 9, py = y - height * (.22 + t * .73);
      const px = x + lean * (.15 + t * .85);
      const span = height * (.32 * (1 - t) ** .77 + .014);
      const thickness = height * (.048 - t * .029);
      const left = { x: px - span * between(.83, 1.12), y: py + height * between(.018, .058) };
      const right = { x: px + span * between(.78, 1.02), y: py + height * between(.025, .075) };
      const shade = Math.min(3, Math.floor(tier / 3) + 1);
      bough({ x: px + 1, y: py - thickness * .85 }, right, thickness, Math.max(0, shade - 1), false);
      bough({ x: px - 1, y: py - thickness * 1.3 }, left, thickness * .91, shade, true);
      if (tier % 2 === 0 && tier < 7) {
        bough({ x: px, y: py - thickness * .45 }, { x: px + span * between(-.2, .25), y: py + height * .08 }, thickness * .65, shade, false);
      }
    }
    const top = { x: x + lean, y: y - height };
    line([{ x: top.x + 1, y: top.y + height * .1 }, top], '#687f5d', .8);
    for (let i = 0; i < 5; i++) {
      const py = top.y + height * (.025 + i * .012), half = height * (.009 + i * .007);
      line([{ x: top.x - half, y: py + height * .018 }, { x: top.x, y: py }, { x: top.x + half * .8, y: py + height * .025 }], i % 2 ? '#526d50' : '#728764', .65);
    }
  };
  const trees: (Point & { height: number })[] = [];
  const addTree = (x: number, y: number, height: number, relaxed = false) => {
    // Test the projected crown as well as the trunk, so a tall tree cannot
    // inadvertently cover a destination or the gravel route above its base.
    if (nearClearing(x, y, relaxed ? 68 : 96) || nearClearing(x, y - height * .55, relaxed ? 66 : 85)) return;
    if (nearTrail(x, y, height * .25 + 23) || nearTrail(x, y - height * .53, height * .28 + 19)) return;
    if (trees.some(tree => (tree.x - x) ** 2 + ((tree.y - y) * .9) ** 2 < Math.min(tree.height, height) ** 2 * .11)) return;
    trees.push({ x, y, height });
  };
  // Purposeful groves enter the first view, frame the small post station and
  // leave breathing space along every fork. Smaller saplings sit at their feet.
  for (const grove of [
    { x: 324, y: 695, size: 122 }, { x: 332, y: 872, size: 137 },
    { x: 838, y: 794, size: 139 }, { x: 889, y: 1110, size: 129 },
    { x: 735, y: 441, size: 132 }, { x: 188, y: 1044, size: 136 },
    { x: 380, y: 1260, size: 120 }, { x: 790, y: 230, size: 132 }
  ]) {
    for (let i = 0; i < 4; i++) {
      const offsetX = i === 0 ? 0 : between(-47, 48), offsetY = i === 0 ? 0 : between(-23, 43);
      addTree(grove.x + offsetX, grove.y + offsetY, grove.size * (i === 0 ? 1 : between(.51, .87)), true);
    }
  }
  for (let i = 0; i < 70; i++) {
    const edge = i % 4;
    const x = edge === 0 ? between(5, 166) : edge === 1 ? between(942, 1022) : between(80, 1000);
    const y = edge === 2 ? between(60, 180) : edge === 3 ? between(1270, 1440) : between(90, 1390);
    addTree(x, y, between(86, 152));
  }
  trees.sort((a, b) => a.y - b.y);
  trees.forEach((tree, i) => {
    pine(tree.x, tree.y, tree.height, i);
    // Low fern sprays and scattered litter make each tree belong to its soil.
    for (let n = 0; n < 3; n++) {
      const px = tree.x + between(-tree.height * .35, tree.height * .38), py = tree.y + between(2, 15);
      fern(px, py, between(11, 20), between(-2.8, -.3));
    }
  });

  // A few splintered fallen branches carry the same thin ink language as the
  // tree ribs; warm bark is a restrained counterpoint to the cool vegetation.
  for (let i = 0; i < 36; i++) {
    const x = between(35, 1010), y = between(25, 1380);
    if (nearClearing(x, y, 100) || nearTrail(x, y, 35)) continue;
    const length = between(9, 29), angle = between(-.8, .8);
    const end = { x: x + Math.cos(angle) * length, y: y + Math.sin(angle) * length };
    line([{ x: x + 2, y: y + 2 }, { x: end.x + 2, y: end.y + 2 }], '#0b1d2480', 3);
    line([{ x, y }, end], '#7d765650', 1.4);
    if (i % 2) line([{ x: x + length * .5, y: y + Math.sin(angle) * length * .5 }, { x: x + length * .54, y: y - 5 }], '#7d765650', 1);
  }
  ctx.restore();
}
