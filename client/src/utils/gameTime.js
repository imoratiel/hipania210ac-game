/**
 * Game time in words. 1 turn = 1 game day; years of 365 days, months of 365/12.
 * Shows at most two units: "2 años y 3 meses", "1 mes y 17 días", "12 días".
 */
export function formatGameSpan(days) {
  const d = Math.max(0, Math.floor(Number(days) || 0));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const years  = Math.floor(d / 365);
  const rest   = d % 365;
  const months = Math.floor(rest / (365 / 12));
  const dd     = rest - Math.floor(months * 365 / 12);
  const parts = years > 0
    ? [plural(years, 'año', 'años'), months > 0 ? plural(months, 'mes', 'meses') : null]
    : months > 0
      ? [plural(months, 'mes', 'meses'), dd > 0 ? plural(dd, 'día', 'días') : null]
      : [plural(dd, 'día', 'días')];
  return parts.filter(Boolean).join(' y ');
}
