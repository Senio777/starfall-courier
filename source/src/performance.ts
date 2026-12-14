/** Rendering adapts; simulation and collision counts never depend on quality. */
export type FrameBudget = { meanMs: number; slow: number; steady: number; reduced: boolean };
export const createFrameBudget = (): FrameBudget => ({ meanMs: 1000 / 30, slow: 0, steady: 0, reduced: false });
export function observeFrame(budget: FrameBudget, deltaMs: number, active: boolean) {
  if (!active || !Number.isFinite(deltaMs) || deltaMs <= 0) return;
  const dt = Math.min(120, deltaMs);
  budget.meanMs += (dt - budget.meanMs) * .04;
  if (budget.meanMs > 43) { budget.slow += dt / 1000; budget.steady = 0; }
  else if (budget.meanMs < 37) { budget.steady += dt / 1000; budget.slow = 0; }
  else { budget.slow = Math.max(0, budget.slow - dt / 2000); budget.steady = 0; }
  if (budget.slow >= 1.5) budget.reduced = true;
  if (budget.steady >= 8) budget.reduced = false;
}
export function effectBudget(budget: FrameBudget, reducedMotion: boolean) {
  if (reducedMotion) return { sparks: 0, pulls: 0, rings: 6, lightning: 10, ambient: 6 };
  return budget.reduced
    ? { sparks: 24, pulls: 12, rings: 6, lightning: 10, ambient: 8 }
    : { sparks: 56, pulls: 30, rings: 10, lightning: 16, ambient: 14 };
}
