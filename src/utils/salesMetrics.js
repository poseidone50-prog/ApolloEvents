/**
 * Shared helpers for accurate sales, discounts, returns, and real net revenue calculations.
 */

export function normalizePaymentMethod(pm) {
  const v = String(pm || "").toLowerCase().trim();
  if (v === "pos" || v === "carta") return "pos";
  if (v === "contanti" || v === "cash") return "contanti";
  return "unspecified";
}

export function getSaleItemsSum(sale) {
  return (sale?.items || []).reduce((sum, item) => sum + (Number(item.total) || 0), 0);
}

export function getSaleDiscount(sale) {
  if (!sale) return 0;
  const total = Number(sale.total) || 0;
  const itemsSum = getSaleItemsSum(sale);
  const rawSubtotal = Number(sale.subtotal) || itemsSum;

  if (sale.discount !== undefined && sale.discount !== null && sale.discount !== "") {
    const explicit = Math.max(0, Number(sale.discount) || 0);
    // Guard against any legacy sale where discount exceeded subtotal and total was clamped to 0
    if (rawSubtotal > 0 && total === 0 && explicit > rawSubtotal) {
      return Number(rawSubtotal.toFixed(2));
    }
    return Number(explicit.toFixed(2));
  }

  // Fallback for legacy sales without an explicit discount field
  const inferred = rawSubtotal - total;
  return inferred > 0.009 ? Number(inferred.toFixed(2)) : 0;
}

export function getSaleSubtotal(sale) {
  if (!sale) return 0;
  const total = Number(sale.total) || 0;
  const discount = getSaleDiscount(sale);
  const itemsSum = getSaleItemsSum(sale);
  const storedSubtotal = Number(sale.subtotal) || 0;

  if (storedSubtotal > 0) {
    return Number(Math.max(storedSubtotal, total + discount).toFixed(2));
  }
  if (itemsSum > 0) {
    return Number(Math.max(itemsSum, total + discount).toFixed(2));
  }
  return Number((total + discount).toFixed(2));
}

export function computeRevenueMetrics(salesList = [], returnsList = []) {
  let salesCount = 0;
  let discountedSalesCount = 0;
  let grossBeforeDiscount = 0;
  let discountsTotal = 0;
  let salesCollected = 0;
  let salesCash = 0;
  let salesPos = 0;
  let salesUnspecified = 0;

  for (const s of salesList) {
    const total = Number(s.total) || 0;
    const discount = getSaleDiscount(s);
    const subtotal = getSaleSubtotal(s);
    const pm = normalizePaymentMethod(s.payment_method);

    salesCount += 1;
    if (discount > 0.009) discountedSalesCount += 1;
    grossBeforeDiscount += subtotal;
    discountsTotal += discount;
    salesCollected += total;

    if (pm === "contanti") salesCash += total;
    else if (pm === "pos") salesPos += total;
    else salesUnspecified += total;
  }

  let returnsCount = 0;
  let returnsTotal = 0;
  let returnsCash = 0;
  let returnsPos = 0;
  let returnsUnspecified = 0;

  for (const r of returnsList) {
    const total = Number(r.total) || 0;
    const pm = normalizePaymentMethod(r.payment_method);

    returnsCount += 1;
    returnsTotal += total;

    if (pm === "contanti") returnsCash += total;
    else if (pm === "pos") returnsPos += total;
    else returnsUnspecified += total;
  }

  const netCollected = salesCollected - returnsTotal;
  const netCash = salesCash - returnsCash;
  const netPos = salesPos - returnsPos;
  const netUnspecified = salesUnspecified - returnsUnspecified;
  const avgDiscountPct = grossBeforeDiscount > 0 ? (discountsTotal / grossBeforeDiscount) * 100 : 0;

  return {
    salesCount,
    discountedSalesCount,
    grossBeforeDiscount,
    discountsTotal,
    salesCollected,
    salesCash,
    salesPos,
    salesUnspecified,
    returnsCount,
    returnsTotal,
    returnsCash,
    returnsPos,
    returnsUnspecified,
    netCollected,
    netCash,
    netPos,
    netUnspecified,
    avgDiscountPct,
  };
}

export function isLowStock(article, threshold = 3) {
  return (Number(article?.quantity) || 0) < threshold;
}
