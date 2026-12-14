import test from 'node:test';
import assert from 'node:assert/strict';
import { renderLayout, pointerToCss, cameraZoom } from '../src/render-quality.ts';

test('a portrait Retina phone gets native backing pixels without changing the CSS viewport', () => {
  const layout = renderLayout(393, 852, 3);
  assert.equal(layout.backingWidth, 1179);
  assert.equal(layout.backingHeight, 2556);
  assert.equal(layout.density, 3);
  assert.equal(layout.backingWidth * layout.scaleZoom, 393);
  assert.equal(layout.backingHeight * layout.scaleZoom, 852);
});

test('rotation recalculates dimensions while preserving the same density and pixel budget', () => {
  const layout = renderLayout(852, 393, 3);
  assert.equal(layout.backingWidth, 2556);
  assert.equal(layout.backingHeight, 1179);
  assert.equal(layout.density, 3);
});

test('large displays stay inside the backing pixel and texture dimension limits', () => {
  for (const [width, height, dpr] of [[1024, 1366, 2], [7680, 4320, 2], [393, 852, 20]]) {
    const layout = renderLayout(width, height, dpr);
    assert.ok(layout.backingWidth * layout.backingHeight <= 4_000_000);
    assert.ok(layout.backingWidth <= 4096);
    assert.ok(layout.backingHeight <= 4096);
    assert.ok(layout.density <= 3);
    assert.ok(layout.backingWidth > 0 && layout.backingHeight > 0);
  }
});

test('camera framing and joystick motion are invariant when rendering at higher density', () => {
  const layout = renderLayout(390, 844, 3);
  const zoom = cameraZoom(layout.cssWidth, layout.density);
  assert.ok(Math.abs(layout.backingWidth / zoom - 585) < .00001);
  assert.deepEqual(pointerToCss(300, 900, 3), { x: 100, y: 300 });
  const origin = pointerToCss(300, 900, 3);
  const moved = pointerToCss(393, 900, 3);
  assert.equal(moved.x - origin.x, 31, 'a 31 CSS pixel drag must still reach the joystick rim');
});

test('pointer mapping uses the actual display scale for separately rounded canvas dimensions', () => {
  assert.deepEqual(pointerToCss(400, 900, 2, 3), { x: 200, y: 300 });
});

test('invalid transient viewport sizes do not produce a zero or non-finite canvas', () => {
  const layout = renderLayout(0, Number.NaN, Number.POSITIVE_INFINITY);
  assert.equal(layout.cssWidth, 1);
  assert.equal(layout.cssHeight, 1);
  assert.equal(layout.backingWidth, 1);
  assert.equal(layout.backingHeight, 1);
  assert.equal(layout.density, 1);
});

test('a performance cap can lower density without changing touch or world coordinates', () => {
  const layout = renderLayout(390, 844, 3, { maxDensity: 2 });
  assert.equal(layout.backingWidth, 780);
  assert.equal(layout.backingHeight, 1688);
  assert.equal(layout.density, 2);
  assert.deepEqual(pointerToCss(200, 600, layout.density), { x: 100, y: 300 });
});
