/**
 * Shared helpers for accurate sales, discounts, returns, invoices,
 * contract deposits/balances, pending DDTs, and real net revenue calculations.
 */

export function normalizePaymentMethod(pm) {
  const v = String(pm || "").toLowerCase().trim();
  if (v === "pos" || v === "carta") return "pos";
  if (v === "contanti" || v === "cash") return "contanti";
  if (v === "bonifico" || v === "bank" || v === "transfer" || v === "assegno") return "bonifico";
  return "unspecified";
}

export function formatPaymentMethodLabel(pm) {
  const norm = normalizePaymentMethod(pm);
  if (norm === "contanti") return "Contanti";
  if (norm === "pos") return "Carta / POS";
  if (norm === "bonifico") return "Bonifico";
  return "Non spec.";
}

export function parseLocalDateParts(dateStr) {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (isoDateOnly) {
    return {
      year: Number(isoDateOnly[1]),
      month: Number(isoDateOnly[2]),
      day: Number(isoDateOnly[3]),
    };
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  };
}

export function matchesDateParts(dateStr, { day = "", month = "all", year = "all" }) {
  const hasFilter = Boolean(day || month !== "all" || year !== "all");
  if (!hasFilter) return true;
  const parts = parseLocalDateParts(dateStr);
  if (!parts) return false;
  if (day && String(parts.day) !== String(Number(day))) return false;
  if (month !== "all" && String(parts.month) !== String(month)) return false;
  if (year !== "all" && String(parts.year) !== String(year)) return false;
  return true;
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
    if (rawSubtotal > 0 && total === 0 && explicit > rawSubtotal) {
      return Number(rawSubtotal.toFixed(2));
    }
    return Number(explicit.toFixed(2));
  }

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

export function extractContractPayments(contracts = []) {
  const payments = [];
  for (const c of contracts) {
    if (!c) continue;
    const deps = Array.isArray(c.deposits) ? c.deposits : [];
    if (deps.length > 0) {
      deps.forEach((d, idx) => {
        const amt = Number(d?.amount) || 0;
        if (amt <= 0) return;
        payments.push({
          id: `${c.id || "c"}-dep-${idx}`,
          contract_id: c.id || "",
          contract_number: c.contract_number || "",
          customer_name: c.customer_name || "",
          event_location: c.event_location || "",
          date: d.date || c.contract_date || c.created_date || "",
          amount: amt,
          payment_method: d.payment_method || "",
          is_balance: idx > 0 && idx === deps.length - 1,
        });
      });
    } else if ((Number(c.deposit) || 0) > 0) {
      payments.push({
        id: `${c.id || "c"}-dep-legacy`,
        contract_id: c.id || "",
        contract_number: c.contract_number || "",
        customer_name: c.customer_name || "",
        event_location: c.event_location || "",
        date: c.contract_date || c.created_date || "",
        amount: Number(c.deposit) || 0,
        payment_method: "",
        is_balance: false,
      });
    }
  }
  return payments;
}

export function computeRevenueMetrics(salesList = [], returnsList = []) {
  let salesCount = 0;
  let discountedSalesCount = 0;
  let grossBeforeDiscount = 0;
  let discountsTotal = 0;
  let salesCollected = 0;
  let salesCash = 0;
  let salesPos = 0;
  let salesBonifico = 0;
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
    else if (pm === "bonifico") salesBonifico += total;
    else salesUnspecified += total;
  }

  let returnsCount = 0;
  let returnsTotal = 0;
  let returnsCash = 0;
  let returnsPos = 0;
  let returnsBonifico = 0;
  let returnsUnspecified = 0;

  for (const r of returnsList) {
    const total = Number(r.total) || 0;
    const pm = normalizePaymentMethod(r.payment_method);

    returnsCount += 1;
    returnsTotal += total;

    if (pm === "contanti") returnsCash += total;
    else if (pm === "pos") returnsPos += total;
    else if (pm === "bonifico") returnsBonifico += total;
    else returnsUnspecified += total;
  }

  const netCollected = salesCollected - returnsTotal;
  const netCash = salesCash - returnsCash;
  const netPos = salesPos - returnsPos;
  const netBonifico = salesBonifico - returnsBonifico;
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
    salesBonifico,
    salesUnspecified,
    returnsCount,
    returnsTotal,
    returnsCash,
    returnsPos,
    returnsBonifico,
    returnsUnspecified,
    netCollected,
    netCash,
    netPos,
    netBonifico,
    netUnspecified,
    avgDiscountPct,
  };
}

export function computeFullRevenueMetrics({
  sales = [],
  returns = [],
  invoices = [],
  contractPayments = [],
  pendingDdts = [],
} = {}) {
  const pos = computeRevenueMetrics(sales, returns);

  let invoicesCount = 0;
  let invoicesTotal = 0;
  let invoicesCash = 0;
  let invoicesPos = 0;
  let invoicesBonifico = 0;
  let invoicesUnspecified = 0;

  for (const inv of invoices) {
    const amt = Number(inv.total) || 0;
    const pm = normalizePaymentMethod(inv.payment_method);
    invoicesCount += 1;
    invoicesTotal += amt;
    if (pm === "contanti") invoicesCash += amt;
    else if (pm === "pos") invoicesPos += amt;
    else if (pm === "bonifico") invoicesBonifico += amt;
    else invoicesUnspecified += amt;
  }

  let contractsPaymentsCount = 0;
  let contractsTotal = 0;
  let contractsCash = 0;
  let contractsPos = 0;
  let contractsBonifico = 0;
  let contractsUnspecified = 0;

  for (const p of contractPayments) {
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    const pm = normalizePaymentMethod(p.payment_method);
    contractsPaymentsCount += 1;
    contractsTotal += amt;
    if (pm === "contanti") contractsCash += amt;
    else if (pm === "pos") contractsPos += amt;
    else if (pm === "bonifico") contractsBonifico += amt;
    else contractsUnspecified += amt;
  }

  const pendingDdtsCount = pendingDdts.length;
  const pendingDdtsTotal = pendingDdts.reduce((sum, d) => sum + (Number(d.total) || 0), 0);

  const totalCollected = pos.netCollected + invoicesTotal + contractsTotal;
  const totalCash = pos.netCash + invoicesCash + contractsCash;
  const totalPos = pos.netPos + invoicesPos + contractsPos;
  const totalBonifico = pos.netBonifico + invoicesBonifico + contractsBonifico;
  const totalUnspecified = pos.netUnspecified + invoicesUnspecified + contractsUnspecified;

  return {
    pos,
    invoicesCount,
    invoicesTotal,
    invoicesCash,
    invoicesPos,
    invoicesBonifico,
    invoicesUnspecified,
    contractsPaymentsCount,
    contractsTotal,
    contractsCash,
    contractsPos,
    contractsBonifico,
    contractsUnspecified,
    pendingDdtsCount,
    pendingDdtsTotal,
    totalCollected,
    totalCash,
    totalPos,
    totalBonifico,
    totalUnspecified,
  };
}

export function isLowStock(article, threshold = 3) {
  return (Number(article?.quantity) || 0) < threshold;
}
