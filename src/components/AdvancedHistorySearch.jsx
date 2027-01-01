import { useMemo, useState } from "react";
import {
  Search, SlidersHorizontal, X, RotateCcw, Package, ShoppingCart,
  PackagePlus, Truck, ScrollText, Users, UserCheck, FileText,
  Edit, Trash2, Mail, FileDown, ArrowUpDown, History as HistoryIcon,
  CreditCard, Banknote, Tag, AlertTriangle
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { getSaleDiscount, getSaleSubtotal, normalizePaymentMethod, formatPaymentMethodLabel } from "../utils/salesMetrics";

const STANDARD_CATEGORIES = ["F2 5°C", "F2 5°D", "F2 5°E", "F3 4°"];

const CATEGORY_COLORS = {
  "F2 5°C": "bg-blue-100 text-blue-700 border-blue-200",
  "F2 5°D": "bg-orange-100 text-orange-700 border-orange-200",
  "F2 5°E": "bg-amber-100 text-amber-700 border-amber-200",
  "F3 4°": "bg-red-100 text-red-700 border-red-200",
};

const TYPE_META = {
  article:  { label: "Articolo",       plural: "Articoli",              icon: Package,     badge: "bg-indigo-100 text-indigo-700 border-indigo-200" },
  sale:     { label: "Vendita",        plural: "Vendite",               icon: ShoppingCart,badge: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  return:   { label: "Merce Stornata", plural: "Merce Stornata / Resi", icon: RotateCcw,   badge: "bg-orange-100 text-orange-800 border-orange-300" },
  purchase: { label: "Acquisto",       plural: "Acquisti",              icon: PackagePlus, badge: "bg-amber-100 text-amber-800 border-amber-200" },
  ddt:      { label: "DDT",       plural: "DDT",       icon: Truck,       badge: "bg-sky-100 text-sky-700 border-sky-200" },
  invoice:  { label: "Fattura",   plural: "Fatture",   icon: FileText,    badge: "bg-purple-100 text-purple-700 border-purple-200" },
  contract: { label: "Contratto", plural: "Contratti", icon: ScrollText,  badge: "bg-rose-100 text-rose-700 border-rose-200" },
  supplier: { label: "Fornitore", plural: "Fornitori", icon: Users,       badge: "bg-slate-200 text-slate-700 border-slate-300" },
  customer: { label: "Cliente",   plural: "Clienti",   icon: UserCheck,   badge: "bg-teal-100 text-teal-700 border-teal-200" },
};

const MONTHS = [
  { value: "1", label: "Gennaio" }, { value: "2", label: "Febbraio" },
  { value: "3", label: "Marzo" }, { value: "4", label: "Aprile" },
  { value: "5", label: "Maggio" }, { value: "6", label: "Giugno" },
  { value: "7", label: "Luglio" }, { value: "8", label: "Agosto" },
  { value: "9", label: "Settembre" }, { value: "10", label: "Ottobre" },
  { value: "11", label: "Novembre" }, { value: "12", label: "Dicembre" },
];

const YEARS = Array.from({ length: 2036 - 2019 }, (_, i) => String(2020 + i));

const SEARCH_FIELD_PLACEHOLDERS = {
  all: "Cerca ovunque: descrizione, categoria, codice, fornitore, cliente, N°...",
  description: "Cerca per descrizione articolo (es. batteria, fontana, razzo...)...",
  category: "Cerca per categoria (es. F2 5°C, F2 5°D, F3 4°...)...",
  barcode: "Cerca per codice a barre / codice articolo...",
  supplier: "Cerca per nome fornitore o azienda...",
  customer: "Cerca per cliente o destinatario...",
  number: "Cerca per numero ricevuta, fattura, DDT o contratto...",
  notes_location: "Cerca per luogo evento, città, causale o note...",
};

function norm(val) {
  return String(val ?? "").toLowerCase().trim();
}

function toValidDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

function matchesDateFilters(dateStr, { dateFrom, dateTo, month, year }) {
  const hasDateFilter = Boolean(dateFrom || dateTo || month !== "all" || year !== "all");
  if (!hasDateFilter) return true;
  const d = toValidDate(dateStr);
  if (!d) return false;

  if (dateFrom) {
    const from = new Date(`${dateFrom}T00:00:00`);
    if (d < from) return false;
  }
  if (dateTo) {
    const to = new Date(`${dateTo}T23:59:59.999`);
    if (d > to) return false;
  }
  if (month !== "all" && String(d.getMonth() + 1) !== month) return false;
  if (year !== "all" && String(d.getFullYear()) !== year) return false;
  return true;
}

function matchesAmountFilters(amount, { minAmount, maxAmount }) {
  const hasMin = minAmount !== "" && !isNaN(parseFloat(minAmount));
  const hasMax = maxAmount !== "" && !isNaN(parseFloat(maxAmount));
  if (!hasMin && !hasMax) return true;
  const val = Number(amount);
  if (isNaN(val)) return false;
  if (hasMin && val < parseFloat(minAmount)) return false;
  if (hasMax && val > parseFloat(maxAmount)) return false;
  return true;
}

export default function AdvancedHistorySearch({
  articles = [],
  sales = [],
  returns = [],
  purchases = [],
  ddts = [],
  invoices = [],
  contracts = [],
  suppliers = [],
  customers = [],
  safeFormatDate,
  SaleCard,
  ReturnCard,
  PurchaseCard,
  DdtCard,
  onEditArticle,
  onDeleteSale,
  onEditSale,
  onPrintSale,
  onDeleteReturn,
  onPrintReturn,
  onDeletePurchase,
  onEditPurchase,
  onPrintPurchase,
  onDeleteDdt,
  onEditDdt,
  onEmitInvoiceForDdt,
  onEmitReceiptForDdt,
  onPrintDdt,
  onDownloadContractPdf,
  onSendContractPdfEmail,
  onEditContract,
  onDeleteContract,
}) {
  // Primary filters
  const [scope, setScope] = useState("all");
  const [searchField, setSearchField] = useState("all");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedArticleId, setSelectedArticleId] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all"); // all | contanti | pos | unspecified
  const [discountFilter, setDiscountFilter] = useState("all"); // all | discounted | no_discount

  // Advanced collapsible filters
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [month, setMonth] = useState("all");
  const [year, setYear] = useState("all");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [stockFilter, setStockFilter] = useState("all");
  const [ddtStatus, setDdtStatus] = useState("all");
  const [sortBy, setSortBy] = useState("date_desc");

  // Quick type pill filter (when scope === "all")
  const [pillType, setPillType] = useState("all");

  // Lookup maps to resolve article category/supplier inside Sale/Purchase/DDT/Invoice items
  const articleLookups = useMemo(() => {
    const byId = new Map();
    const byBarcode = new Map();
    const byDesc = new Map();
    for (const a of articles) {
      if (a.id) byId.set(a.id, a);
      if (a.barcode && a.barcode.trim()) byBarcode.set(norm(a.barcode), a);
      if (a.description && a.description.trim()) byDesc.set(norm(a.description), a);
    }
    return { byId, byBarcode, byDesc };
  }, [articles]);

  const resolveCatalogArticle = (item) => {
    if (!item) return null;
    if (item.article_id && articleLookups.byId.has(item.article_id)) {
      return articleLookups.byId.get(item.article_id);
    }
    if (item.barcode && articleLookups.byBarcode.has(norm(item.barcode))) {
      return articleLookups.byBarcode.get(norm(item.barcode));
    }
    if (item.description && articleLookups.byDesc.has(norm(item.description))) {
      return articleLookups.byDesc.get(norm(item.description));
    }
    return null;
  };

  // All available categories (standard + any custom in DB)
  const availableCategories = useMemo(() => {
    const set = new Set(STANDARD_CATEGORIES);
    for (const a of articles) {
      if (a.category && String(a.category).trim()) {
        set.add(String(a.category).trim());
      }
    }
    return Array.from(set);
  }, [articles]);

  // Sorted articles for dropdown
  const sortedArticlesForSelect = useMemo(() => {
    return [...articles]
      .filter(a => a && a.id)
      .sort((a, b) => (a.description || "").localeCompare(b.description || "", "it"));
  }, [articles]);

  // Sorted suppliers for dropdown
  const sortedSuppliersForSelect = useMemo(() => {
    return [...suppliers]
      .filter(s => s && s.id)
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "it"));
  }, [suppliers]);

  const selectedArticleObj = useMemo(
    () => (selectedArticleId !== "all" ? articleLookups.byId.get(selectedArticleId) || null : null),
    [selectedArticleId, articleLookups]
  );

  const selectedSupplierObj = useMemo(
    () => (supplierFilter !== "all" ? suppliers.find(s => s.id === supplierFilter) || null : null),
    [supplierFilter, suppliers]
  );

  const advancedFilterCount = useMemo(() => {
    let count = 0;
    if (dateFrom) count++;
    if (dateTo) count++;
    if (month !== "all") count++;
    if (year !== "all") count++;
    if (minAmount !== "") count++;
    if (maxAmount !== "") count++;
    if (stockFilter !== "all") count++;
    if (ddtStatus !== "all") count++;
    if (discountFilter !== "all") count++;
    return count;
  }, [dateFrom, dateTo, month, year, minAmount, maxAmount, stockFilter, ddtStatus, discountFilter]);

  const hasAnyFilter = useMemo(() => {
    return Boolean(
      scope !== "all" ||
      query.trim() ||
      categoryFilter !== "all" ||
      selectedArticleId !== "all" ||
      supplierFilter !== "all" ||
      paymentFilter !== "all" ||
      discountFilter !== "all" ||
      advancedFilterCount > 0
    );
  }, [scope, query, categoryFilter, selectedArticleId, supplierFilter, paymentFilter, discountFilter, advancedFilterCount]);

  const resetAllFilters = () => {
    setScope("all");
    setSearchField("all");
    setQuery("");
    setCategoryFilter("all");
    setSelectedArticleId("all");
    setSupplierFilter("all");
    setPaymentFilter("all");
    setDiscountFilter("all");
    setDateFrom("");
    setDateTo("");
    setMonth("all");
    setYear("all");
    setMinAmount("");
    setMaxAmount("");
    setStockFilter("all");
    setDdtStatus("all");
    setSortBy("date_desc");
    setPillType("all");
  };

  // Helper: does a line item inside a Sale/Purchase/DDT/Invoice match item-level filters?
  const itemMatchesSelectedArticle = (item) => {
    if (!selectedArticleObj) return true;
    const catArt = resolveCatalogArticle(item);
    if (catArt && catArt.id === selectedArticleObj.id) return true;
    if (item.article_id && item.article_id === selectedArticleObj.id) return true;
    if (selectedArticleObj.barcode && item.barcode && norm(item.barcode) === norm(selectedArticleObj.barcode)) return true;
    if (selectedArticleObj.description && item.description && norm(item.description) === norm(selectedArticleObj.description)) return true;
    return false;
  };

  const itemMatchesCategory = (item) => {
    if (categoryFilter === "all") return true;
    if (item.category && item.category === categoryFilter) return true;
    const catArt = resolveCatalogArticle(item);
    return Boolean(catArt && catArt.category === categoryFilter);
  };

  const itemMatchesSupplier = (item) => {
    if (!selectedSupplierObj) return true;
    const catArt = resolveCatalogArticle(item);
    if (!catArt) return false;
    return (
      catArt.supplier_id === selectedSupplierObj.id ||
      (catArt.supplier_name && norm(catArt.supplier_name) === norm(selectedSupplierObj.name))
    );
  };

  const itemMatchesQuery = (item, q, field) => {
    if (!q) return true;
    const catArt = resolveCatalogArticle(item);
    const desc = norm(item.description || catArt?.description);
    const barc = norm(item.barcode || catArt?.barcode);
    const cat = norm(item.category || catArt?.category);
    const sup = norm(catArt?.supplier_name);

    if (field === "description") return desc.includes(q);
    if (field === "barcode") return barc.includes(q);
    if (field === "category") return cat.includes(q);
    if (field === "supplier") return sup.includes(q);
    if (field === "all") return desc.includes(q) || barc.includes(q) || cat.includes(q) || sup.includes(q);
    return false;
  };

  // Compute all filtered results
  const { allMatches, countsByType, summary } = useMemo(() => {
    if (!hasAnyFilter) {
      return {
        allMatches: [],
        countsByType: {},
        summary: {
          docTotal: 0,
          salesCount: 0, discountedSalesCount: 0,
          salesSubtotal: 0, salesDiscountTotal: 0,
          salesTotal: 0, salesCashTotal: 0, salesPosTotal: 0, salesUnspecifiedTotal: 0,
          returnsCount: 0, returnsTotal: 0, returnsCashTotal: 0, returnsPosTotal: 0, returnsUnspecifiedTotal: 0,
          netRevenue: 0, netCash: 0, netPos: 0, netUnspecified: 0,
          purchasesTotal: 0,
          soldQty: 0, purchasedQty: 0, returnedQty: 0, returnedNec: 0,
          stockQty: 0, stockNec: 0,
        },
      };
    }

    const q = norm(query);
    const dateOpts = { dateFrom, dateTo, month, year };
    const amtOpts = { minAmount, maxAmount };
    const hasDateFilter = Boolean(dateFrom || dateTo || month !== "all" || year !== "all");
    const hasAmountFilter = Boolean(minAmount !== "" || maxAmount !== "");
    const hasItemConstraint = Boolean(categoryFilter !== "all" || selectedArticleObj);

    const includeType = (type) => {
      if (paymentFilter !== "all" && type !== "sale" && type !== "return" && type !== "invoice") return false;
      if (discountFilter !== "all" && type !== "sale") return false;
      if (scope === "all") return true;
      // Quando si cercano le Vendite, includiamo sia le Vendite che gli Storni per mostrare storico completo e incasso netto reale
      if (scope === "sale") return type === "sale" || type === "return";
      return scope === type;
    };
    const results = [];

    // 1. ARTICOLI
    if (includeType("article") && ddtStatus === "all") {
      for (const a of articles) {
        if (categoryFilter !== "all" && a.category !== categoryFilter) continue;
        if (selectedArticleObj && a.id !== selectedArticleObj.id) continue;
        if (selectedSupplierObj) {
          const supMatch =
            a.supplier_id === selectedSupplierObj.id ||
            (a.supplier_name && norm(a.supplier_name) === norm(selectedSupplierObj.name));
          if (!supMatch) continue;
        }
        const qty = Number(a.quantity) || 0;
        if (stockFilter === "in_stock" && qty <= 0) continue;
        if (stockFilter === "negative" && qty >= 0) continue;
        if (stockFilter === "out_of_stock" && qty !== 0) continue;
        if (stockFilter === "under_3" && qty >= 3) continue;
        if (stockFilter === "low_stock" && (qty <= 0 || qty > 5)) continue;

        if (hasAmountFilter && !matchesAmountFilters(a.sale_price, amtOpts) && !matchesAmountFilters(a.purchase_price, amtOpts)) {
          continue;
        }
        if (hasDateFilter && !matchesDateFilters(a.updated_date || a.created_date, dateOpts)) continue;

        if (q) {
          const desc = norm(a.description);
          const barc = norm(a.barcode);
          const cat = norm(a.category);
          const sup = norm(a.supplier_name);
          let ok = false;
          if (searchField === "all") ok = desc.includes(q) || barc.includes(q) || cat.includes(q) || sup.includes(q);
          else if (searchField === "description") ok = desc.includes(q);
          else if (searchField === "category") ok = cat.includes(q);
          else if (searchField === "barcode") ok = barc.includes(q);
          else if (searchField === "supplier") ok = sup.includes(q);
          if (!ok) continue;
        }

        results.push({
          ...a,
          _type: "article",
          _sortDate: a.updated_date || a.created_date || "",
          _sortAmount: Number(a.sale_price) || 0,
          _sortAlpha: a.description || "",
          _sortStock: qty,
        });
      }
    }

    // 2. VENDITE
    if (includeType("sale") && stockFilter === "all" && ddtStatus === "all") {
      for (const s of sales) {
        const sDate = s.closed_at || s.created_date;
        if (!matchesDateFilters(sDate, dateOpts)) continue;
        if (!matchesAmountFilters(s.total, amtOpts)) continue;

        const pm = normalizePaymentMethod(s.payment_method);
        const isPos = pm === "pos";
        const isCash = pm === "contanti";
        if (paymentFilter !== "all" && pm !== paymentFilter) continue;

        const saleDisc = getSaleDiscount(s);
        if (discountFilter === "discounted" && saleDisc <= 0.009) continue;
        if (discountFilter === "no_discount" && saleDisc > 0.009) continue;

        const items = s.items || [];
        // Check item-level dropdown constraints
        const matchingItems = items.filter(it =>
          itemMatchesSelectedArticle(it) &&
          itemMatchesCategory(it) &&
          itemMatchesSupplier(it)
        );
        if ((hasItemConstraint || selectedSupplierObj) && matchingItems.length === 0) continue;

        const pmSearchStr = `${isPos ? "carta pos bancomat" : isCash ? "contanti cash" : ""} ${saleDisc > 0.009 ? "sconto scontato" : ""}`.trim();
        if (q) {
          const numMatch = norm(s.sale_number).includes(q);
          const pmMatch = pmSearchStr.includes(q);
          const itemMatch = items.some(it => itemMatchesQuery(it, q, searchField));
          let ok = false;
          if (searchField === "all") ok = numMatch || pmMatch || itemMatch;
          else if (searchField === "number") ok = numMatch;
          else if (["description", "barcode", "category", "supplier"].includes(searchField)) ok = itemMatch;
          if (!ok) continue;
        }

        // Items that match BOTH dropdowns AND query (for quantity calculation & highlight)
        const qtyRelevantItems = matchingItems.filter(it =>
          !q || !["description", "barcode", "category", "supplier", "all"].includes(searchField)
            ? true
            : (searchField === "all" && (norm(s.sale_number).includes(q) || pmSearchStr.includes(q)) && !hasItemConstraint)
              ? true
              : itemMatchesQuery(it, q, searchField)
        );
        const matchedQty = qtyRelevantItems.reduce((acc, it) => acc + (Number(it.quantity) || 0), 0);

        results.push({
          ...s,
          _type: "sale",
          _matchedQty: matchedQty,
          _matchedItemsCount: qtyRelevantItems.length,
          _sortDate: sDate || "",
          _sortAmount: Number(s.total) || 0,
          _sortAlpha: `Vendita #${s.sale_number || ""}`,
          _sortStock: 0,
        });
      }
    }

    // 2B. MERCE STORNATA / RESI
    if (includeType("return") && stockFilter === "all" && ddtStatus === "all") {
      for (const ret of returns) {
        const rDate = ret.returned_at || ret.created_date;
        if (!matchesDateFilters(rDate, dateOpts)) continue;
        if (!matchesAmountFilters(ret.total, amtOpts)) continue;

        const pm = normalizePaymentMethod(ret.payment_method);
        const isPos = pm === "pos";
        const isCash = pm === "contanti";
        if (paymentFilter !== "all" && pm !== paymentFilter) continue;

        const items = ret.items || [];
        const matchingItems = items.filter(it =>
          itemMatchesSelectedArticle(it) &&
          itemMatchesCategory(it) &&
          itemMatchesSupplier(it)
        );
        if ((hasItemConstraint || selectedSupplierObj) && matchingItems.length === 0) continue;

        const pmSearchStr = isPos ? "carta pos bancomat" : isCash ? "contanti cash" : "";
        if (q) {
          const numMatch = norm(ret.return_number).includes(q);
          const refMatch = norm(ret.reference).includes(q);
          const pmMatch = pmSearchStr.includes(q) || "storno reso".includes(q);
          const noteMatch = norm(ret.reason).includes(q) || norm(ret.notes).includes(q) || refMatch;
          const itemMatch = items.some(it => itemMatchesQuery(it, q, searchField));
          let ok = false;
          if (searchField === "all") ok = numMatch || pmMatch || noteMatch || itemMatch;
          else if (searchField === "number") ok = numMatch || refMatch;
          else if (searchField === "customer") ok = refMatch;
          else if (searchField === "notes_location") ok = noteMatch;
          else if (["description", "barcode", "category", "supplier"].includes(searchField)) ok = itemMatch;
          if (!ok) continue;
        }

        const qtyRelevantItems = matchingItems.filter(it =>
          !q || !["description", "barcode", "category", "supplier", "all"].includes(searchField)
            ? true
            : (searchField === "all" && (norm(ret.return_number).includes(q) || norm(ret.reason).includes(q) || norm(ret.reference).includes(q) || pmSearchStr.includes(q) || "storno reso".includes(q)) && !hasItemConstraint)
              ? true
              : itemMatchesQuery(it, q, searchField)
        );
        const matchedQty = qtyRelevantItems.reduce((acc, it) => acc + (Number(it.quantity) || 0), 0);
        const matchedNec = qtyRelevantItems.reduce((acc, it) => {
          const catArt = resolveCatalogArticle(it);
          const nec = Number(it.nec_kg ?? catArt?.nec_kg ?? 0) || 0;
          return acc + nec * (Number(it.quantity) || 0);
        }, 0);

        results.push({
          ...ret,
          _type: "return",
          _matchedQty: matchedQty,
          _matchedNec: matchedNec,
          _sortDate: rDate || "",
          _sortAmount: Number(ret.total) || 0,
          _sortAlpha: `Storno #${ret.return_number || ""}`,
          _sortStock: 0,
        });
      }
    }

    // 3. ACQUISTI
    if (includeType("purchase") && stockFilter === "all" && ddtStatus === "all") {
      for (const p of purchases) {
        const pDate = p.invoice_date || p.created_date;
        if (!matchesDateFilters(pDate, dateOpts)) continue;
        if (!matchesAmountFilters(p.total, amtOpts)) continue;

        const items = p.items || [];
        if (selectedSupplierObj) {
          const headerSupMatch =
            p.supplier_id === selectedSupplierObj.id ||
            (p.supplier_name && norm(p.supplier_name) === norm(selectedSupplierObj.name));
          const anyItemSupMatch = items.some(it => itemMatchesSupplier(it));
          if (!headerSupMatch && !anyItemSupMatch) continue;
        }

        const matchingItems = items.filter(it =>
          itemMatchesSelectedArticle(it) && itemMatchesCategory(it)
        );
        if (hasItemConstraint && matchingItems.length === 0) continue;

        if (q) {
          const supMatch = norm(p.supplier_name).includes(q);
          const numMatch = norm(p.invoice_number).includes(q);
          const noteMatch = norm(p.notes).includes(q);
          const itemMatch = items.some(it => itemMatchesQuery(it, q, searchField));
          let ok = false;
          if (searchField === "all") ok = supMatch || numMatch || noteMatch || itemMatch;
          else if (searchField === "supplier") ok = supMatch || itemMatch;
          else if (searchField === "number") ok = numMatch;
          else if (searchField === "notes_location") ok = noteMatch;
          else if (["description", "barcode", "category"].includes(searchField)) ok = itemMatch;
          if (!ok) continue;
        }

        const qtyRelevantItems = matchingItems.filter(it =>
          !q || !["description", "barcode", "category", "all"].includes(searchField)
            ? true
            : (searchField === "all" && (norm(p.supplier_name).includes(q) || norm(p.invoice_number).includes(q)) && !hasItemConstraint)
              ? true
              : itemMatchesQuery(it, q, searchField)
        );
        const matchedQty = qtyRelevantItems.reduce((acc, it) => acc + (Number(it.quantity) || 0), 0);

        results.push({
          ...p,
          _type: "purchase",
          _matchedQty: matchedQty,
          _matchedItemsCount: qtyRelevantItems.length,
          _sortDate: pDate || "",
          _sortAmount: Number(p.total) || 0,
          _sortAlpha: p.supplier_name || p.invoice_number || "",
          _sortStock: 0,
        });
      }
    }

    // 4. DDT
    if (includeType("ddt") && stockFilter === "all") {
      for (const d of ddts) {
        const dDate = d.docDate || d.created_date;
        if (!matchesDateFilters(dDate, dateOpts)) continue;
        if (!matchesAmountFilters(d.total, amtOpts)) continue;

        if (ddtStatus === "pending" && (d.invoice_issued || d.receipt_issued)) continue;
        if (ddtStatus === "billed" && !d.invoice_issued && !d.receipt_issued) continue;

        const items = d.items || [];
        const matchingItems = items.filter(it =>
          itemMatchesSelectedArticle(it) &&
          itemMatchesCategory(it) &&
          itemMatchesSupplier(it)
        );
        if ((hasItemConstraint || selectedSupplierObj) && matchingItems.length === 0) continue;

        if (q) {
          const numMatch = norm(d.docNumber).includes(q);
          const custMatch = norm(d.customer?.name).includes(q) || norm(d.customer?.destination).includes(q);
          const noteMatch = norm(d.notes).includes(q) || norm(d.causale).includes(q) || norm(d.vettore).includes(q) || norm(d.customer?.city).includes(q);
          const itemMatch = items.some(it => itemMatchesQuery(it, q, searchField));
          let ok = false;
          if (searchField === "all") ok = numMatch || custMatch || noteMatch || itemMatch;
          else if (searchField === "number") ok = numMatch;
          else if (searchField === "customer") ok = custMatch;
          else if (searchField === "notes_location") ok = noteMatch;
          else if (["description", "barcode", "category", "supplier"].includes(searchField)) ok = itemMatch;
          if (!ok) continue;
        }

        results.push({
          ...d,
          _type: "ddt",
          _sortDate: dDate || "",
          _sortAmount: Number(d.total) || 0,
          _sortAlpha: `DDT ${d.docNumber || ""} ${d.customer?.name || ""}`,
          _sortStock: 0,
        });
      }
    }

    // 5. FATTURE EMESSE
    if (includeType("invoice") && stockFilter === "all" && ddtStatus === "all") {
      for (const inv of invoices) {
        const iDate = inv.docDate || inv.created_date;
        if (!matchesDateFilters(iDate, dateOpts)) continue;
        if (!matchesAmountFilters(inv.total, amtOpts)) continue;

        const invPm = normalizePaymentMethod(inv.payment_method);
        if (paymentFilter !== "all" && invPm !== paymentFilter) continue;

        const items = inv.items || [];
        const matchingItems = items.filter(it =>
          itemMatchesSelectedArticle(it) &&
          itemMatchesCategory(it) &&
          itemMatchesSupplier(it)
        );
        if ((hasItemConstraint || selectedSupplierObj) && matchingItems.length === 0) continue;

        if (q) {
          const numMatch = norm(inv.docNumber).includes(q);
          const custMatch = norm(inv.customer?.name).includes(q);
          const noteMatch = norm(inv.notes).includes(q) || norm(inv.customer?.city).includes(q);
          const itemMatch = items.some(it => itemMatchesQuery(it, q, searchField));
          let ok = false;
          if (searchField === "all") ok = numMatch || custMatch || noteMatch || itemMatch;
          else if (searchField === "number") ok = numMatch;
          else if (searchField === "customer") ok = custMatch;
          else if (searchField === "notes_location") ok = noteMatch;
          else if (["description", "barcode", "category", "supplier"].includes(searchField)) ok = itemMatch;
          if (!ok) continue;
        }

        results.push({
          ...inv,
          _type: "invoice",
          _sortDate: iDate || "",
          _sortAmount: Number(inv.total) || 0,
          _sortAlpha: `Fattura ${inv.docNumber || ""} ${inv.customer?.name || ""}`,
          _sortStock: 0,
        });
      }
    }

    // 6. CONTRATTI
    if (includeType("contract") && !hasItemConstraint && !selectedSupplierObj && stockFilter === "all" && ddtStatus === "all") {
      for (const c of contracts) {
        const cDate = c.contract_date || c.event_date || c.created_date;
        if (!matchesDateFilters(cDate, dateOpts)) continue;
        if (!matchesAmountFilters(c.total, amtOpts)) continue;

        if (q) {
          const custMatch = norm(c.customer_name).includes(q) || norm(c.customer_email).includes(q) || norm(c.customer_phone).includes(q);
          const numMatch = norm(c.contract_number).includes(q);
          const locMatch = norm(c.event_location).includes(q) || norm(c.notes).includes(q);
          const descMatch = (c.items || []).some(it => norm(it.description).includes(q));
          let ok = false;
          if (searchField === "all") ok = custMatch || numMatch || locMatch || descMatch;
          else if (searchField === "customer") ok = custMatch;
          else if (searchField === "number") ok = numMatch;
          else if (searchField === "notes_location") ok = locMatch;
          else if (searchField === "description") ok = descMatch;
          if (!ok) continue;
        }

        results.push({
          ...c,
          _type: "contract",
          _sortDate: cDate || "",
          _sortAmount: Number(c.total) || 0,
          _sortAlpha: c.customer_name || c.contract_number || "",
          _sortStock: 0,
        });
      }
    }

    // 7. FORNITORI
    if (includeType("supplier") && !hasItemConstraint && !hasDateFilter && !hasAmountFilter && stockFilter === "all" && ddtStatus === "all") {
      for (const sup of suppliers) {
        if (selectedSupplierObj && sup.id !== selectedSupplierObj.id) continue;
        if (q) {
          const nameMatch = norm(sup.name).includes(q) || norm(sup.company).includes(q) || norm(sup.vat_number).includes(q);
          const locMatch = norm(sup.city).includes(q) || norm(sup.address).includes(q) || norm(sup.phone).includes(q) || norm(sup.email).includes(q);
          let ok = false;
          if (searchField === "all") ok = nameMatch || locMatch;
          else if (searchField === "supplier") ok = nameMatch;
          else if (searchField === "notes_location") ok = locMatch;
          if (!ok) continue;
        }

        results.push({
          ...sup,
          _type: "supplier",
          _sortDate: sup.updated_date || sup.created_date || "",
          _sortAmount: 0,
          _sortAlpha: sup.name || sup.company || "",
          _sortStock: 0,
        });
      }
    }

    // 8. CLIENTI
    if (includeType("customer") && !hasItemConstraint && !selectedSupplierObj && !hasDateFilter && !hasAmountFilter && stockFilter === "all" && ddtStatus === "all") {
      for (const cust of customers) {
        if (q) {
          const nameMatch = norm(cust.name).includes(q) || norm(cust.vat).includes(q) || norm(cust.fiscal).includes(q);
          const locMatch = norm(cust.city).includes(q) || norm(cust.address).includes(q) || norm(cust.phone).includes(q) || norm(cust.email).includes(q);
          let ok = false;
          if (searchField === "all") ok = nameMatch || locMatch;
          else if (searchField === "customer") ok = nameMatch;
          else if (searchField === "notes_location") ok = locMatch;
          if (!ok) continue;
        }

        results.push({
          ...cust,
          _type: "customer",
          _sortDate: cust.updated_date || cust.created_date || "",
          _sortAmount: 0,
          _sortAlpha: cust.name || "",
          _sortStock: 0,
        });
      }
    }

    // Sort results
    results.sort((a, b) => {
      if (sortBy === "date_desc") return (b._sortDate || "").localeCompare(a._sortDate || "");
      if (sortBy === "date_asc") return (a._sortDate || "").localeCompare(b._sortDate || "");
      if (sortBy === "amount_desc") return (b._sortAmount || 0) - (a._sortAmount || 0);
      if (sortBy === "amount_asc") return (a._sortAmount || 0) - (b._sortAmount || 0);
      if (sortBy === "alpha_asc") return (a._sortAlpha || "").localeCompare(b._sortAlpha || "", "it");
      if (sortBy === "stock_desc") return (b._sortStock || 0) - (a._sortStock || 0);
      if (sortBy === "stock_asc") return (a._sortStock || 0) - (b._sortStock || 0);
      return 0;
    });

    // Counts by type
    const counts = {};
    for (const r of results) {
      counts[r._type] = (counts[r._type] || 0) + 1;
    }

    // Summary stats (incassi reali al netto di sconti e storni)
    const sum = {
      docTotal: 0,
      salesCount: 0,
      discountedSalesCount: 0,
      salesSubtotal: 0,
      salesDiscountTotal: 0,
      salesTotal: 0,
      salesCashTotal: 0,
      salesPosTotal: 0,
      salesUnspecifiedTotal: 0,
      returnsCount: 0,
      returnsTotal: 0,
      returnsCashTotal: 0,
      returnsPosTotal: 0,
      returnsUnspecifiedTotal: 0,
      netRevenue: 0,
      netCash: 0,
      netPos: 0,
      netUnspecified: 0,
      purchasesTotal: 0,
      soldQty: 0,
      purchasedQty: 0,
      returnedQty: 0,
      returnedNec: 0,
      stockQty: 0,
      stockNec: 0,
    };
    for (const r of results) {
      if (r._type === "sale") {
        const t = Number(r.total) || 0;
        const disc = getSaleDiscount(r);
        const sub = getSaleSubtotal(r);
        const pm = norm(r.payment_method);
        sum.salesCount += 1;
        if (disc > 0.009) sum.discountedSalesCount += 1;
        sum.salesSubtotal += sub;
        sum.salesDiscountTotal += disc;
        sum.salesTotal += t;
        if (pm === "contanti" || pm === "cash") sum.salesCashTotal += t;
        else if (pm === "pos" || pm === "carta") sum.salesPosTotal += t;
        else sum.salesUnspecifiedTotal += t;
        sum.docTotal += t;
        sum.soldQty += Number(r._matchedQty) || 0;
      } else if (r._type === "return") {
        const t = Number(r.total) || 0;
        const pm = norm(r.payment_method);
        sum.returnsCount += 1;
        sum.returnsTotal += t;
        if (pm === "contanti" || pm === "cash") sum.returnsCashTotal += t;
        else if (pm === "pos" || pm === "carta") sum.returnsPosTotal += t;
        else sum.returnsUnspecifiedTotal += t;
        sum.docTotal -= t;
        sum.returnedQty += Number(r._matchedQty) || 0;
        sum.returnedNec += Number(r._matchedNec) || 0;
      } else if (r._type === "purchase") {
        sum.purchasesTotal += Number(r.total) || 0;
        sum.docTotal += Number(r.total) || 0;
        sum.purchasedQty += Number(r._matchedQty) || 0;
      } else if (r._type === "ddt" || r._type === "invoice" || r._type === "contract") {
        sum.docTotal += Number(r.total) || 0;
      } else if (r._type === "article") {
        const posQty = Math.max(0, Number(r.quantity) || 0);
        sum.stockQty += Number(r.quantity) || 0;
        sum.stockNec += (Number(r.nec_kg) || 0) * posQty;
      }
    }
    sum.netRevenue = sum.salesTotal - sum.returnsTotal;
    sum.netCash = sum.salesCashTotal - sum.returnsCashTotal;
    sum.netPos = sum.salesPosTotal - sum.returnsPosTotal;
    sum.netUnspecified = sum.salesUnspecifiedTotal - sum.returnsUnspecifiedTotal;

    return { allMatches: results, countsByType: counts, summary: sum };
  }, [
    hasAnyFilter, scope, searchField, query, categoryFilter, selectedArticleObj, selectedSupplierObj, paymentFilter, discountFilter,
    dateFrom, dateTo, month, year, minAmount, maxAmount, stockFilter, ddtStatus, sortBy,
    articles, sales, returns, purchases, ddts, invoices, contracts, suppliers, customers, articleLookups
  ]);

  // Apply quick pill filter (enabled for "all" and "sale" which combines sales + returns)
  const visibleResults = useMemo(() => {
    if (pillType === "all" || (scope !== "all" && scope !== "sale")) return allMatches;
    return allMatches.filter(r => r._type === pillType);
  }, [allMatches, pillType, scope]);

  const inspectArticleMovements = (article) => {
    setScope("all");
    setPillType("all");
    setSelectedArticleId(article.id);
    setCategoryFilter("all");
    setPaymentFilter("all");
    setQuery("");
  };

  return (
    <div className="space-y-3">
      {/* PANNELLO RICERCA AVANZATA */}
      <div className="bg-card rounded-2xl border border-border shadow-sm p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-secondary" />
            <h2 className="font-bold text-sm uppercase tracking-wider text-foreground">Ricerca Avanzata</h2>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={showAdvanced ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowAdvanced(v => !v)}
              className="rounded-xl h-8 text-xs font-semibold"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
              Date, Importi & Ordine
              {advancedFilterCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                  {advancedFilterCount}
                </span>
              )}
            </Button>
            {hasAnyFilter && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetAllFilters}
                className="rounded-xl h-8 text-xs text-muted-foreground hover:text-destructive"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" /> Azzera
              </Button>
            )}
          </div>
        </div>

        {/* Riga 1: Barra di ricerca testo */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={SEARCH_FIELD_PLACEHOLDERS[searchField] || SEARCH_FIELD_PLACEHOLDERS.all}
            className="pl-9 pr-9 rounded-xl h-11 text-sm bg-background"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Cancella testo"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Riga 2: Tendine Principali (Cosa cercare + Campo di ricerca) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Cosa cercare</Label>
            <Select value={scope} onValueChange={(v) => { setScope(v); setPillType("all"); }}>
              <SelectTrigger className="rounded-xl h-10 bg-background">
                <SelectValue placeholder="Seleziona sezione..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tutto (Ricerca Globale)</SelectItem>
                <SelectItem value="article">Articoli (Magazzino)</SelectItem>
                <SelectItem value="sale">Vendite (Scontrini + Storni)</SelectItem>
                <SelectItem value="return">Solo Merce Stornata / Resi</SelectItem>
                <SelectItem value="purchase">Acquisti (Fatture Fornitori)</SelectItem>
                <SelectItem value="ddt">DDT (Documenti di Trasporto)</SelectItem>
                <SelectItem value="invoice">Fatture Emesse</SelectItem>
                <SelectItem value="contract">Contratti Eventi</SelectItem>
                <SelectItem value="supplier">Fornitori</SelectItem>
                <SelectItem value="customer">Clienti</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Cerca testo in</Label>
            <Select value={searchField} onValueChange={setSearchField}>
              <SelectTrigger className="rounded-xl h-10 bg-background">
                <SelectValue placeholder="Campo..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tutti i campi</SelectItem>
                <SelectItem value="description">Descrizione articolo</SelectItem>
                <SelectItem value="category">Categoria articolo</SelectItem>
                <SelectItem value="barcode">Codice / Barcode</SelectItem>
                <SelectItem value="supplier">Fornitore</SelectItem>
                <SelectItem value="customer">Cliente / Destinatario</SelectItem>
                <SelectItem value="number">Numero documento / ricevuta</SelectItem>
                <SelectItem value="notes_location">Luogo evento / Città / Note</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Riga 3: Tendine Filtro Rapido (Categoria, Articolo, Fornitore, Pagamento) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Categoria Articolo</Label>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="rounded-xl h-10 bg-background">
                <SelectValue placeholder="Tutte le categorie" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tutte le categorie</SelectItem>
                {availableCategories.map(cat => (
                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Articolo (Descrizione)</Label>
            <Select value={selectedArticleId} onValueChange={setSelectedArticleId}>
              <SelectTrigger className="rounded-xl h-10 bg-background">
                <SelectValue placeholder="Tutti gli articoli" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="all">Tutti gli articoli ({sortedArticlesForSelect.length})</SelectItem>
                {sortedArticlesForSelect.map(a => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.description}{a.category ? ` [${a.category}]` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Fornitore</Label>
            <Select value={supplierFilter} onValueChange={setSupplierFilter}>
              <SelectTrigger className="rounded-xl h-10 bg-background">
                <SelectValue placeholder="Tutti i fornitori" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="all">Tutti i fornitori</SelectItem>
                {sortedSuppliersForSelect.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}{s.company ? ` – ${s.company}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Pagamento</Label>
            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger className="rounded-xl h-10 bg-background">
                <SelectValue placeholder="Tutti i pagamenti" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tutti i pagamenti</SelectItem>
                <SelectItem value="contanti">Contanti</SelectItem>
                <SelectItem value="pos">Carta / POS</SelectItem>
                <SelectItem value="bonifico">Bonifico</SelectItem>
                <SelectItem value="unspecified">Non specificato</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Sezione Espandibile: Date, Importi, Giacenza, Stato DDT, Ordinamento */}
        {showAdvanced && (
          <div className="border-t border-border pt-3 space-y-3">
            {/* Intervallo Date + Mese/Anno */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Dal</Label>
                <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="rounded-xl h-9 bg-background text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Al</Label>
                <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="rounded-xl h-9 bg-background text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Mese</Label>
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger className="rounded-xl h-9 bg-background text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tutti i mesi</SelectItem>
                    {MONTHS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Anno</Label>
                <Select value={year} onValueChange={setYear}>
                  <SelectTrigger className="rounded-xl h-9 bg-background text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tutti gli anni</SelectItem>
                    {YEARS.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Importi, Giacenza, Sconto, Stato DDT, Ordinamento */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Importo Min (€)</Label>
                <Input type="number" step="0.01" min="0" placeholder="0.00" value={minAmount} onChange={e => setMinAmount(e.target.value)} className="rounded-xl h-9 bg-background text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Importo Max (€)</Label>
                <Input type="number" step="0.01" min="0" placeholder="∞" value={maxAmount} onChange={e => setMaxAmount(e.target.value)} className="rounded-xl h-9 bg-background text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Sconti Vendite</Label>
                <Select value={discountFilter} onValueChange={setDiscountFilter}>
                  <SelectTrigger className="rounded-xl h-9 bg-background text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tutte</SelectItem>
                    <SelectItem value="discounted">Solo con sconto</SelectItem>
                    <SelectItem value="no_discount">Senza sconto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Giacenza Articoli</Label>
                <Select value={stockFilter} onValueChange={setStockFilter}>
                  <SelectTrigger className="rounded-xl h-9 bg-background text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tutte</SelectItem>
                    <SelectItem value="under_3">Sottoscorta / &lt; 3 pz</SelectItem>
                    <SelectItem value="negative">Sottoscorta (&lt; 0)</SelectItem>
                    <SelectItem value="out_of_stock">Esauriti (0)</SelectItem>
                    <SelectItem value="low_stock">Scorta bassa (1–5)</SelectItem>
                    <SelectItem value="in_stock">Disponibili (&gt; 0)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground">Stato DDT</Label>
                <Select value={ddtStatus} onValueChange={setDdtStatus}>
                  <SelectTrigger className="rounded-xl h-9 bg-background text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tutti</SelectItem>
                    <SelectItem value="pending">Da fatturare/scontrinare</SelectItem>
                    <SelectItem value="billed">Già fatturati/scontrinati</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <ArrowUpDown className="w-3 h-3" /> Ordina per
                </Label>
                <Select value={sortBy} onValueChange={setSortBy}>
                  <SelectTrigger className="rounded-xl h-9 bg-background text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="date_desc">Più recenti</SelectItem>
                    <SelectItem value="date_asc">Meno recenti</SelectItem>
                    <SelectItem value="amount_desc">Importo / Prezzo ↓</SelectItem>
                    <SelectItem value="amount_asc">Importo / Prezzo ↑</SelectItem>
                    <SelectItem value="alpha_asc">Alfabetico (A → Z)</SelectItem>
                    <SelectItem value="stock_desc">Giacenza ↓</SelectItem>
                    <SelectItem value="stock_asc">Giacenza ↑</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* STATO INIZIALE (nessun filtro attivo) */}
      {!hasAnyFilter && (
        <div className="bg-card/60 rounded-2xl border border-dashed border-border p-6 text-center space-y-3">
          <p className="text-sm font-medium text-foreground">
            Usa la barra di ricerca o le tendine qui sopra per cercare in tutto il gestionale
          </p>
          <p className="text-xs text-muted-foreground">
            Puoi filtrare <strong>Articoli</strong>, <strong>Vendite</strong>, <strong>Merce Stornata / Resi</strong>, <strong>Acquisti</strong>, <strong>DDT</strong>, <strong>Fatture</strong>, <strong>Contratti</strong>, <strong>Fornitori</strong> e <strong>Clienti</strong> per categoria, descrizione, codice, fornitore, periodo o importo.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => setScope("article")}>
              <Package className="w-3.5 h-3.5 mr-1 text-indigo-600" /> Tutti gli Articoli ({articles.length})
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => setScope("sale")}>
              <ShoppingCart className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Tutte le Vendite ({sales.length})
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => { setScope("sale"); setPaymentFilter("contanti"); }}>
              <Banknote className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Vendite Contanti
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => { setScope("sale"); setPaymentFilter("pos"); }}>
              <CreditCard className="w-3.5 h-3.5 mr-1 text-blue-600" /> Vendite Carta / POS
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => { setScope("sale"); setDiscountFilter("discounted"); }}>
              <Tag className="w-3.5 h-3.5 mr-1 text-rose-600" /> Vendite con Sconto
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => { setScope("article"); setStockFilter("under_3"); setSortBy("stock_asc"); }}>
              <AlertTriangle className="w-3.5 h-3.5 mr-1 text-amber-600" /> Sottoscorta (&lt; 3 pz)
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => setScope("return")}>
              <RotateCcw className="w-3.5 h-3.5 mr-1 text-orange-600" /> Merce Stornata / Resi ({returns.length})
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => setScope("purchase")}>
              <PackagePlus className="w-3.5 h-3.5 mr-1 text-amber-600" /> Tutti gli Acquisti ({purchases.length})
            </Button>
            <Button variant="outline" size="sm" className="rounded-xl text-xs" onClick={() => setScope("ddt")}>
              <Truck className="w-3.5 h-3.5 mr-1 text-sky-600" /> Tutti i DDT ({ddts.length})
            </Button>
          </div>
        </div>
      )}

      {/* RISULTATI */}
      {hasAnyFilter && (
        <>
          {/* Pillole conteggio per tipo (quando in ricerca globale o vendite+storni) */}
          {(scope === "all" || scope === "sale") && allMatches.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPillType("all")}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-semibold border transition-all",
                  pillType === "all"
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "bg-card text-muted-foreground border-border hover:bg-muted"
                )}
              >
                Tutti ({allMatches.length})
              </button>
              {Object.entries(TYPE_META).map(([typeKey, meta]) => {
                const count = countsByType[typeKey] || 0;
                if (count === 0) return null;
                const Icon = meta.icon;
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => setPillType(pillType === typeKey ? "all" : typeKey)}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-xs font-semibold border transition-all flex items-center gap-1",
                      pillType === typeKey
                        ? "bg-secondary text-secondary-foreground border-secondary shadow-sm"
                        : "bg-card text-foreground border-border hover:bg-muted"
                    )}
                  >
                    <Icon className="w-3 h-3" />
                    {meta.plural} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Barra Riepilogo Numerico */}
          <div className="bg-card rounded-xl p-3 border border-border flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="font-semibold text-foreground">
              {visibleResults.length} {visibleResults.length === 1 ? "risultato trovato" : "risultati trovati"}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
              {summary.stockQty > 0 && (
                <span>
                  Stock: <strong className="text-foreground">{summary.stockQty} pz</strong>
                  {summary.stockNec > 0 && <> · NEC: <strong className="text-foreground">{summary.stockNec.toFixed(2)} kg</strong></>}
                </span>
              )}
              {summary.salesCount > 0 && (
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span>
                    Incasso Reale: <strong className="text-emerald-600">€{summary.netRevenue.toFixed(2)}</strong>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    · Lordo: <strong className="text-foreground">€{summary.salesSubtotal.toFixed(2)}</strong>
                  </span>
                  <span className="text-xs text-rose-600 font-semibold">
                    · Sconti: −€{summary.salesDiscountTotal.toFixed(2)}
                    {summary.discountedSalesCount > 0 ? ` (${summary.discountedSalesCount})` : ""}
                  </span>
                  {summary.returnsCount > 0 && (
                    <span className="text-xs text-orange-600 font-semibold">
                      · Storni: −€{summary.returnsTotal.toFixed(2)}
                    </span>
                  )}
                  {(summary.salesCashTotal > 0 || summary.returnsCashTotal > 0) && (
                    <span className="text-xs text-emerald-700 font-semibold">· Contanti: €{summary.netCash.toFixed(2)}</span>
                  )}
                  {(summary.salesPosTotal > 0 || summary.returnsPosTotal > 0) && (
                    <span className="text-xs text-blue-700 font-semibold">· POS: €{summary.netPos.toFixed(2)}</span>
                  )}
                  {Math.abs(summary.netUnspecified) > 0.009 && (
                    <span className="text-xs text-muted-foreground font-semibold">· Non spec.: €{summary.netUnspecified.toFixed(2)}</span>
                  )}
                  {summary.soldQty > 0 && (
                    <span className="text-xs">
                      · Pz netti: <strong>{summary.soldQty - summary.returnedQty}</strong>
                    </span>
                  )}
                </span>
              )}
              {summary.salesCount === 0 && (summary.returnsTotal > 0 || summary.returnedQty > 0) && (
                <span>
                  Stornati: <strong className="text-orange-600">−€{summary.returnsTotal.toFixed(2)}</strong>
                  {summary.returnedQty > 0 && <> (+{summary.returnedQty} pz · +{summary.returnedNec.toFixed(3)} kg NEC)</>}
                </span>
              )}
              {summary.purchasesTotal > 0 && (
                <span>
                  Acquisti: <strong className="text-amber-700">€{summary.purchasesTotal.toFixed(2)}</strong>
                  {summary.purchasedQty > 0 && <> ({summary.purchasedQty} pz)</>}
                </span>
              )}
              {summary.docTotal > 0 && summary.salesCount === 0 && summary.purchasesTotal === 0 && summary.returnsCount === 0 && (
                <span>Totale: <strong className="text-foreground">€{summary.docTotal.toFixed(2)}</strong></span>
              )}
            </div>
          </div>

          {visibleResults.length === 0 ? (
            <div className="bg-card rounded-2xl border border-border p-8 text-center space-y-2">
              <p className="text-muted-foreground font-medium">Nessun risultato trovato con i filtri selezionati</p>
              <Button variant="outline" size="sm" onClick={resetAllFilters} className="rounded-xl">
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Azzera filtri
              </Button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleResults.map((item) => {
                const meta = TYPE_META[item._type];
                const TypeBadge = meta ? (
                  <span className={cn("inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border", meta.badge)}>
                    <meta.icon className="w-2.5 h-2.5" />
                    {meta.label}
                  </span>
                ) : null;

                // ARTICOLO
                if (item._type === "article") {
                  return (
                    <div key={`art-${item.id}`} className="bg-card rounded-xl p-4 border border-border shadow-sm space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            {TypeBadge}
                            {item.category && (
                              <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full border", CATEGORY_COLORS[item.category] || "bg-muted text-muted-foreground border-border")}>
                                {item.category}
                              </span>
                            )}
                            {item.barcode && <span className="text-xs text-muted-foreground font-mono">{item.barcode}</span>}
                          </div>
                          <p className="font-semibold text-sm">{item.description}</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-muted-foreground">
                            {item.supplier_name && <span>Forn: <strong className="text-foreground">{item.supplier_name}</strong></span>}
                            <span>Acq: €{(Number(item.purchase_price) || 0).toFixed(2)}</span>
                            <span className="font-semibold text-foreground">Vend: €{(Number(item.sale_price) || 0).toFixed(2)}</span>
                            <span>IVA: {item.vat_rate || 22}%</span>
                            <span>NEC: {(Number(item.nec_kg) || 0).toFixed(3)} kg</span>
                            <span className={cn("font-bold", (Number(item.quantity) || 0) <= 0 ? "text-destructive" : "text-emerald-600")}>
                              Giacenza: {Number(item.quantity) || 0}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs rounded-lg"
                            onClick={() => inspectArticleMovements(item)}
                            title="Vedi vendite, acquisti e DDT di questo articolo"
                          >
                            <HistoryIcon className="w-3.5 h-3.5 mr-1" /> Movimenti
                          </Button>
                          {onEditArticle && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 text-xs rounded-lg"
                              onClick={() => onEditArticle(item)}
                              title="Modifica articolo"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                // VENDITA
                if (item._type === "sale") {
                  return (
                    <div key={`sale-${item.id}`} className="space-y-1">
                      <div className="flex items-center justify-between px-1">
                        {TypeBadge}
                        {(categoryFilter !== "all" || selectedArticleObj) && item._matchedQty > 0 && (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            Q.tà corrispondente: {item._matchedQty} pz
                          </span>
                        )}
                      </div>
                      <SaleCard
                        sale={item}
                        onDelete={onDeleteSale}
                        onEdit={onEditSale}
                        onPrint={onPrintSale}
                      />
                    </div>
                  );
                }

                // MERCE STORNATA / RESO
                if (item._type === "return" && ReturnCard) {
                  return (
                    <div key={`ret-${item.id}`} className="space-y-1">
                      <div className="flex items-center justify-between px-1">
                        {TypeBadge}
                        {(categoryFilter !== "all" || selectedArticleObj) && item._matchedQty > 0 && (
                          <span className="text-[11px] font-semibold text-orange-700">
                            Rientrati: +{item._matchedQty} pz (+{item._matchedNec.toFixed(3)} kg NEC)
                          </span>
                        )}
                      </div>
                      <ReturnCard
                        ret={item}
                        onDelete={onDeleteReturn}
                        onPrint={onPrintReturn}
                      />
                    </div>
                  );
                }

                // ACQUISTO
                if (item._type === "purchase") {
                  return (
                    <div key={`pur-${item.id}`} className="space-y-1">
                      <div className="flex items-center justify-between px-1">
                        {TypeBadge}
                        {(categoryFilter !== "all" || selectedArticleObj) && item._matchedQty > 0 && (
                          <span className="text-[11px] font-semibold text-amber-700">
                            Q.tà corrispondente: {item._matchedQty} pz
                          </span>
                        )}
                      </div>
                      <PurchaseCard
                        purchase={item}
                        onDelete={onDeletePurchase}
                        onEdit={onEditPurchase}
                        onPrint={onPrintPurchase}
                      />
                    </div>
                  );
                }

                // DDT
                if (item._type === "ddt") {
                  return (
                    <div key={`ddt-${item.id}`} className="space-y-1">
                      <div className="px-1">{TypeBadge}</div>
                      <DdtCard
                        ddt={item}
                        onDelete={onDeleteDdt}
                        onEdit={onEditDdt}
                        onEmitInvoice={onEmitInvoiceForDdt}
                        onEmitReceipt={onEmitReceiptForDdt}
                        onPrint={onPrintDdt}
                      />
                    </div>
                  );
                }

                // FATTURA EMESSA
                if (item._type === "invoice") {
                  return (
                    <div key={`inv-${item.id}`} className="bg-card rounded-xl border border-border shadow-sm p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="mb-1 flex items-center gap-1.5 flex-wrap">
                            {TypeBadge}
                            {item.payment_method && (
                              <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200">
                                {formatPaymentMethodLabel(item.payment_method)}
                              </span>
                            )}
                          </div>
                          <p className="font-semibold">Fattura N° {item.docNumber || "—"}</p>
                          <p className="text-xs text-muted-foreground">
                            {safeFormatDate(item.docDate || item.created_date)} · Cliente: {item.customer?.name || "—"} · {(item.items || []).length} articoli
                          </p>
                        </div>
                        <span className="font-bold">€{(Number(item.total) || 0).toFixed(2)}</span>
                      </div>
                      {item.notes && <p className="text-xs text-muted-foreground whitespace-pre-line border-t border-border pt-2">{item.notes}</p>}
                    </div>
                  );
                }

                // CONTRATTO
                if (item._type === "contract") {
                  return (
                    <div key={`con-${item.id}`} className="bg-card rounded-xl border border-border shadow-sm p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="mb-1">{TypeBadge}</div>
                          <p className="font-semibold">{item.customer_name}</p>
                          <p className="text-xs text-muted-foreground">
                            N° {item.contract_number || "—"} · {item.contract_date ? safeFormatDate(item.contract_date) : ""}
                          </p>
                          {item.event_location && (
                            <p className="text-xs text-muted-foreground">
                              {item.event_location}{item.event_date ? ` – ${safeFormatDate(item.event_date)}` : ""}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="font-bold">€{(Number(item.total) || 0).toFixed(2)}</p>
                          <p className="text-xs text-muted-foreground">Acc: €{(Number(item.deposit) || 0).toFixed(2)}</p>
                          <div className="flex gap-1 mt-2 flex-wrap justify-end">
                            <Button size="sm" variant="outline" onClick={() => onDownloadContractPdf(item)} title="Scarica PDF a Colori">
                              <FileDown className="w-3 h-3 mr-1" /> PDF
                            </Button>
                            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => onSendContractPdfEmail(item)} title="Invia in PDF a Colori via Email">
                              <Mail className="w-3 h-3 mr-1" /> Invia PDF
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => onEditContract(item)}><Edit className="w-3 h-3" /></Button>
                            <Button size="sm" variant="destructive" onClick={() => onDeleteContract(item)}><Trash2 className="w-3 h-3" /></Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                // FORNITORE
                if (item._type === "supplier") {
                  return (
                    <div key={`sup-${item.id}`} className="bg-card rounded-xl border border-border shadow-sm p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="mb-1">{TypeBadge}</div>
                          <p className="font-semibold">{item.name}</p>
                          {item.company && <p className="text-xs text-muted-foreground">{item.company}</p>}
                          <p className="text-xs text-muted-foreground">
                            {[item.city, item.phone, item.email].filter(Boolean).join(" · ") || "—"}
                          </p>
                          {item.vat_number && <p className="text-xs text-muted-foreground">P.IVA: {item.vat_number}</p>}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs rounded-lg shrink-0"
                          onClick={() => { setScope("all"); setPillType("all"); setSupplierFilter(item.id); setQuery(""); }}
                        >
                          Vedi Storico
                        </Button>
                      </div>
                    </div>
                  );
                }

                // CLIENTE
                if (item._type === "customer") {
                  return (
                    <div key={`cust-${item.id}`} className="bg-card rounded-xl border border-border shadow-sm p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="mb-1">{TypeBadge}</div>
                          <p className="font-semibold">{item.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {[item.address, item.city, item.phone, item.email].filter(Boolean).join(" · ") || "—"}
                          </p>
                          {(item.vat || item.fiscal) && (
                            <p className="text-xs text-muted-foreground">
                              {item.vat ? `P.IVA: ${item.vat}` : ""}{item.vat && item.fiscal ? " · " : ""}{item.fiscal ? `C.F.: ${item.fiscal}` : ""}
                            </p>
                          )}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs rounded-lg shrink-0"
                          onClick={() => { setScope("all"); setPillType("all"); setSearchField("customer"); setQuery(item.name || ""); }}
                        >
                          Cerca Documenti
                        </Button>
                      </div>
                    </div>
                  );
                }

                return null;
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
