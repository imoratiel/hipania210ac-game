/**
 * Experience is stored as 0-100 (%), but shown as a 1-5 star level:
 * [0,20) → 1, [20,40) → 2, [40,60) → 3, [60,80) → 4, [80,100] → 5.
 * Display only: combat still uses the raw value.
 */
export const EXPERIENCE_MAX_LEVEL = 5;

export function experienceLevel(experience) {
  const exp = Math.max(0, Math.min(100, parseFloat(experience) || 0));
  return Math.min(EXPERIENCE_MAX_LEVEL, Math.floor(exp / 20) + 1);
}
