// Market pricing with slippage. Mirror of server/src/logic/marketPricing.js — keep both in sync.
// An order is priced over the reserve change it causes (integral of the mid price).

function integrateMid(k, pMin, pMax, r1, r2) {
  if (r2 <= r1) return 0;
  const rHi = k / pMax;
  const rLo = k / pMin;
  let total = 0;
  const a2 = Math.min(r2, rHi);
  if (a2 > r1) total += pMax * (a2 - r1);
  const b1 = Math.max(r1, rHi), b2 = Math.min(r2, rLo);
  if (b2 > b1) total += k * Math.log(b2 / b1);
  const c1 = Math.max(r1, rLo);
  if (r2 > c1) total += pMin * (r2 - c1);
  return total;
}

function params(resource) {
  return {
    k: parseFloat(resource.base_price) * parseFloat(resource.base_reserve),
    pMin: parseFloat(resource.min_price),
    pMax: parseFloat(resource.max_price),
    spread: parseFloat(resource.spread) || 0,
    reserve: Math.max(1, parseFloat(resource.current_reserve) || 0),
  };
}

export function quoteBuy(resource, qty) {
  if (!resource || !(qty > 0)) return 0;
  const { k, pMin, pMax, spread, reserve } = params(resource);
  return Math.ceil(integrateMid(k, pMin, pMax, Math.max(1, reserve - qty), reserve) * (1 + spread));
}

export function quoteSell(resource, qty) {
  if (!resource || !(qty > 0)) return 0;
  const { k, pMin, pMax, spread, reserve } = params(resource);
  return Math.floor(integrateMid(k, pMin, pMax, reserve, reserve + qty) * (1 - spread));
}
