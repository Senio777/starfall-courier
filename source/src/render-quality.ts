export interface RenderLimits {
  maxDensity?: number;
  maxPixels?: number;
  maxDimension?: number;
}

export interface RenderLayout {
  cssWidth: number;
  cssHeight: number;
  backingWidth: number;
  backingHeight: number;
  density: number;
  scaleZoom: number;
}

export function renderLayout(cssWidth: number, cssHeight: number, dpr: number, limits: RenderLimits = {}): RenderLayout {
  cssWidth = Number.isFinite(cssWidth) && cssWidth > 0 ? Math.max(1, Math.round(cssWidth)) : 1;
  cssHeight = Number.isFinite(cssHeight) && cssHeight > 0 ? Math.max(1, Math.round(cssHeight)) : 1;
  const maxDensity = validLimit(limits.maxDensity, 3);
  const maxPixels = Math.max(1, Math.floor(validLimit(limits.maxPixels, 4_000_000)));
  const maxDimension = Math.max(1, Math.floor(validLimit(limits.maxDimension, 4096)));
  const desiredDensity = Number.isFinite(dpr) && dpr > 0 ? Math.max(1, dpr) : 1;
  const longestSide = Math.max(cssWidth, cssHeight);
  const density = Math.min(
    desiredDensity,
    maxDensity,
    Math.sqrt(maxPixels / cssWidth / cssHeight),
    maxDimension / longestSide,
    maxPixels / longestSide,
  );
  // Floor keeps allocations inside the budget. Phaser tracks the resulting CSS
  // bounds; use its actual displayScale when translating pointer coordinates.
  return {
    cssWidth,
    cssHeight,
    backingWidth: Math.max(1, Math.floor(cssWidth * density)),
    backingHeight: Math.max(1, Math.floor(cssHeight * density)),
    density,
    scaleZoom: 1 / density,
  };
}

export function pointerToCss(x: number, y: number, scaleX: number, scaleY = scaleX) {
  return { x: x / scaleX, y: y / scaleY };
}

export function cameraZoom(cssWidth: number, density: number) {
  return Math.min(1.12, Math.max(.63, cssWidth / 585)) * density;
}

function validLimit(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}
