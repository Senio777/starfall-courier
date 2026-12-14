import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { shakeIntensity } from '../src/feel.ts';

const require = createRequire(import.meta.url);
// Exercise Phaser's installed camera effect and matrix, rather than asserting
// the normalization formula against a duplicate of itself.
const Shake = require('phaser/src/cameras/2d/effects/Shake');
const TransformMatrix = require('phaser/src/gameobjects/components/TransformMatrix');

test('actual Phaser shake stays at the requested CSS displacement across phone sizes and Retina densities', () => {
  const random = Math.random;
  Math.random = () => 1; // Maximum positive displacement before effect completion.
  try {
    for (const [width, height] of [[430, 932], [390, 844], [320, 568]]) {
      for (const density of [1, 2, 3]) {
        const zoom = Math.min(1.12, Math.max(.63, width / 585)) * density;
        for (const pixels of [2, 5]) {
          const camera = {
            width: width * density, height: height * density,
            zoom, zoomX: zoom, zoomY: zoom, roundPixels: false,
            matrix: new TransformMatrix(), scene: {}, emit() {}
          };
          camera.matrix.applyITRS(0, 0, 0, zoom, zoom);
          const effect = new Shake(camera);
          effect.start(80, shakeIntensity(pixels, width, height, zoom), true);
          effect.update(0, 1); effect.preRender();
          const x = camera.matrix.tx / density, y = camera.matrix.ty / density;
          assert.ok(Math.abs(x - pixels) < .00001, `${width}px / DPR${density}: requested ${pixels}px, got ${x}px X`);
          assert.ok(Math.abs(y - pixels) < .00001, `${width}px / DPR${density}: requested ${pixels}px, got ${y}px Y`);
          effect.update(100, 100);
          assert.equal(effect.isRunning, false, 'short shake finishes rather than retaining displacement');
        }
      }
    }
  } finally { Math.random = random; }
});

test('nonuniform camera matrix scales are normalized independently for both axes', () => {
  const random = Math.random; Math.random = () => 1;
  try {
    const density = 3, width = 430, height = 932, pixels = 5;
    const camera = { width: width * density, height: height * density, zoom: 2, zoomX: 1.5, zoomY: 2.5, roundPixels: false, matrix: new TransformMatrix(), scene: {}, emit() {} };
    camera.matrix.applyITRS(0, 0, 0, camera.zoomX, camera.zoomY);
    const effect = new Shake(camera);
    effect.start(150, shakeIntensity(pixels, width, height, camera.zoom, camera.zoomX, camera.zoomY), true);
    effect.update(0, 1); effect.preRender();
    assert.ok(Math.abs(camera.matrix.tx / density - pixels) < .00001);
    assert.ok(Math.abs(camera.matrix.ty / density - pixels) < .00001);
  } finally { Math.random = random; }
});
