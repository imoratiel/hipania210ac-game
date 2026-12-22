/**
 * Market pricing with slippage.
 *
 * Instantaneous mid price for a reserve r:  p(r) = clamp(base_price · base_reserve / r, min_price, max_price)
 * An order is priced over the whole reserve change it causes (the integral of p),
 * so splitting or chaining orders cannot buy cheap and sell dear at a stale snapshot.
 *
 *   buy  q: reserve R → R − q, cost   = ∫[R−q, R] p(r) dr · (1 + spread)
 *   sell q: reserve R → R + q, payout = ∫[R, R+q] p(r) dr · (1 − spread)
 *
 * Keep in sync with client/src/utils/marketPricing.js.
 */

/** ∫ clamp(k / r, pMin, pMax) dr over [r1, r2], with 0 < r1 <= r2. */
function integrateMid(k, pMin, pMax, r1, r2) {
    if (r2 <= r1) return 0;
    const rHi = k / pMax; // below rHi the price is capped at pMax
    const rLo = k / pMin; // above rLo the price is floored at pMin
    let total = 0;

    // capped segment
    const a1 = r1, a2 = Math.min(r2, rHi);
    if (a2 > a1) total += pMax * (a2 - a1);

    // curve segment
    const b1 = Math.max(r1, rHi), b2 = Math.min(r2, rLo);
    if (b2 > b1) total += k * Math.log(b2 / b1);

    // floored segment
    const c1 = Math.max(r1, rLo), c2 = r2;
    if (c2 > c1) total += pMin * (c2 - c1);

    return total;
}

function params(resource) {
    const basePrice   = parseFloat(resource.base_price);
    const baseReserve = parseFloat(resource.base_reserve);
    return {
        k:      basePrice * baseReserve,
        pMin:   parseFloat(resource.min_price),
        pMax:   parseFloat(resource.max_price),
        spread: parseFloat(resource.spread) || 0,
        reserve: Math.max(1, parseFloat(resource.current_reserve) || 0),
    };
}

/** Total gold to pay for buying `qty` units (rounded up). */
function quoteBuy(resource, qty) {
    if (!(qty > 0)) return 0;
    const { k, pMin, pMax, spread, reserve } = params(resource);
    const from = Math.max(1, reserve - qty);
    return Math.ceil(integrateMid(k, pMin, pMax, from, reserve) * (1 + spread));
}

/** Total gold received for selling `qty` units (rounded down). */
function quoteSell(resource, qty) {
    if (!(qty > 0)) return 0;
    const { k, pMin, pMax, spread, reserve } = params(resource);
    return Math.floor(integrateMid(k, pMin, pMax, reserve, reserve + qty) * (1 - spread));
}

module.exports = { integrateMid, quoteBuy, quoteSell };
