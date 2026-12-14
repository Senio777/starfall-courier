/** Original starlight and ink marks, baked at the same density as the atlas. */
import { experienceTint } from '../simulation';

type Mark = { width: number; height: number; draw: (ctx: CanvasRenderingContext2D) => void };
const polygon = (c: CanvasRenderingContext2D, points: number[][], fill: string) => {
  c.beginPath(); points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.closePath(); c.fillStyle = fill; c.fill();
};
const tint = (value: number) => `#${value.toString(16).padStart(6, '0')}`;
const starlight = (color: string, cargo = false): Mark => ({ width: 40, height: 40, draw(c) {
  // Only collectibles use a breathing halo; decoration has neither this shape
  // nor this brightness. The four long points read as light rather than ore.
  const halo = c.createRadialGradient(20, 19, 3, 20, 19, 19);
  halo.addColorStop(0, `${color}80`); halo.addColorStop(.48, `${color}30`); halo.addColorStop(1, `${color}00`);
  c.fillStyle = halo; c.fillRect(0, 0, 40, 40);
  if (cargo) {
    // Cargo retains a clear letter silhouette, with a little star above it.
    // Its closed envelope cannot be mistaken for a coloured experience star.
    c.fillStyle = '#07151a66'; c.fillRect(8, 31, 26, 4);
    polygon(c, [[7, 15], [33, 15], [33, 33], [7, 33]], '#a58f60');
    polygon(c, [[8, 16], [20, 25], [32, 16]], '#dec893');
    polygon(c, [[8, 32], [18, 24], [20, 26], [22, 24], [32, 32]], '#bea776');
    c.strokeStyle = '#e8d5a5'; c.lineWidth = 1.1; c.strokeRect(7, 15, 26, 18);
    c.strokeStyle = '#665b42'; c.lineWidth = .8;
    c.beginPath(); c.moveTo(8, 17); c.lineTo(20, 26); c.lineTo(32, 17); c.stroke();
    polygon(c, [[20, 2], [22, 8], [28, 10], [22, 12], [20, 18], [18, 12], [12, 10], [18, 8]], '#f0d58e');
    polygon(c, [[20, 6], [21.5, 10], [20, 14], [18.5, 10]], '#fff3cb');
    return;
  }
  c.fillStyle = '#07151a55'; c.beginPath(); c.ellipse(20, 35, 9, 2, 0, 0, Math.PI * 2); c.fill();
  polygon(c, [[20, 2], [24, 14], [35, 19], [24, 23], [20, 36], [16, 23], [5, 19], [16, 14]], color);
  // A few dry flat planes retain the tier colour; no glossy gem reflections.
  polygon(c, [[20, 2], [20, 19], [5, 19], [16, 14]], '#f0f1d747');
  polygon(c, [[20, 19], [24, 23], [20, 36]], '#132b3440');
  c.strokeStyle = '#fff2d6d9'; c.lineWidth = .9;
  c.beginPath(); c.moveTo(20, 2); c.lineTo(16, 14); c.lineTo(5, 19); c.stroke();
  polygon(c, [[20, 13], [22.5, 18.5], [20, 25], [17.5, 18.5]], '#fff5d5');
  c.fillStyle = '#fffbe5'; c.fillRect(19.4, 15.5, 1.2, 6);
} });

export const EFFECT_SPRITES: Record<string, Mark> = {
  'cargo-token': starlight('#d8bc80', true),
  bullet: { width: 24, height: 24, draw(c) {
    polygon(c, [[3, 12], [17, 9], [22, 12], [17, 15]], '#eee5c2');
    c.fillStyle = '#fff8df'; c.fillRect(16, 11, 5, 2);
  } },
  spore: { width: 28, height: 28, draw(c) {
    polygon(c, [[5, 10], [12, 4], [22, 9], [23, 18], [16, 24], [6, 20]], '#a57470');
    polygon(c, [[5, 10], [12, 4], [14, 13], [6, 20]], '#d8a58a');
    c.strokeStyle = '#e0b59c'; c.lineWidth = .8; c.beginPath(); c.moveTo(9, 12); c.lineTo(19, 16); c.moveTo(13, 8); c.lineTo(13, 20); c.stroke();
  } },
  dot: { width: 8, height: 8, draw(c) {
    polygon(c, [[4, 0], [6, 3], [8, 4], [5, 6], [4, 8], [2, 5], [0, 4], [3, 2]], '#ffffff');
  } }
};
for (const [xp, name] of [[1, 'common'], [2, 'green'], [4, 'blue'], [7, 'violet'], [11, 'orange'], [16, 'red']] as const) {
  EFFECT_SPRITES[`resource-${name}`] = starlight(tint(experienceTint(xp)));
}
