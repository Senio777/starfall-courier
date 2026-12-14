/** Presentation timing; all combat systems receive the same scaled delta. */
export type FeelClock = { stop: number; cooldown: number; scale: number };
export const createFeelClock = (): FeelClock => ({ stop: 0, cooldown: 0, scale: 1 });
/** Phaser applies camera.zoom in Shake and camera.zoomX/Y in its matrix. */
export function shakeIntensity(pixels: number, cssWidth: number, cssHeight: number, zoom: number, zoomX = zoom, zoomY = zoom) {
  const size = (value: number) => Number.isFinite(value) && value > 0 ? value : 1;
  const amount = Number.isFinite(pixels) ? Math.max(0, pixels) : 0;
  return {
    x: amount / (size(cssWidth) * size(zoom) * size(zoomX)),
    y: amount / (size(cssHeight) * size(zoom) * size(zoomY)),
  };
}
export function requestHitStop(clock: FeelClock, reduced: boolean) {
  if (reduced || clock.cooldown > 0) return false;
  clock.stop = .05; clock.cooldown = .14;
  return true;
}
export function advanceFeel(clock: FeelClock, realDelta: number, hp: number, active: boolean, reduced: boolean) {
  if (!active) { clock.scale = 0; return 0; }
  const dt = Math.min(.05, Math.max(0, Number.isFinite(realDelta) ? realDelta : 0));
  const stopped = !reduced ? Math.min(dt, clock.stop) : 0;
  clock.stop = reduced ? 0 : Math.max(0, clock.stop - dt);
  clock.cooldown = Math.max(0, clock.cooldown - dt);
  const slowed = hp === 1 ? .85 : 1;
  const result = (stopped * .05 + (dt - stopped)) * slowed;
  clock.scale = dt > 0 ? result / dt : slowed;
  return result;
}

export function battleIntensity(enemies: { x: number; y: number; kind: string }[], player: { x: number; y: number; hp: number }, hostileShots: number) {
  let pressure = 0;
  for (const enemy of enemies) {
    const proximity = Math.max(0, 1 - Math.hypot(enemy.x - player.x, enemy.y - player.y) / 340);
    pressure += proximity * (enemy.kind === 'boss' ? .55 : .085);
  }
  return Math.min(1, pressure + Math.min(.25, hostileShots * .018) + (player.hp === 1 ? .15 : 0));
}

export class TouchFeedback {
  private pickupAt = -Infinity;
  pulse(kind: 'pickup' | 'hit', enabled: boolean, vibrate: ((duration: number) => unknown) | undefined, now: number) {
    if (!enabled || !vibrate || !Number.isFinite(now)) return false;
    if (kind === 'pickup' && now - this.pickupAt < 150) return false;
    try {
      const accepted = vibrate(15);
      if (kind === 'pickup') this.pickupAt = now;
      return accepted !== false;
    } catch { return false; }
  }
}
