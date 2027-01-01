import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import {
  AlertTriangle, ArrowLeft, Search, Printer, Edit, Package, RefreshCw, Plus
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ArticleForm from "../components/ArticleForm";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { format } from "date-fns";
import { it } from "date-fns/locale";

const STANDARD_CATEGORIES = ["F2 5°C", "F2 5°D", "F2 5°E", "F3 4°"];

const CATEGORY_COLORS = {
  "F2 5°C": "bg-blue-100 text-blue-700 border-blue-200",
  "F2 5°D": "bg-orange-100 text-orange-700 border-orange-200",
  "F2 5°E": "bg-amber-100 text-amber-700 border-amber-200",
  "F3 4°": "bg-red-100 text-red-700 border-red-200",
};

export default function LowStock() {
  const [articles, setArticles] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingArticle, setEditingArticle] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  const [statusFilter, setStatusFilter] = useState("all"); // all | negative | zero | low
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [sortBy, setSortBy] = useState("qty_asc"); // qty_asc | alpha | supplier | category

  const loadData = async () => {
    setLoading(true);
    try {
      const [arts, sups] = await Promise.all([
        base44.entities.Article.list("-updated_date", 5000),
        base44.entities.Supplier.list("-created_date", 5000),
      ]);
      setArticles(arts);
      setSuppliers(sups);
    } catch (err) {
      console.error(err);
      toast.error("Errore nel caricamento degli articoli");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const lowStockAll = useMemo(() => {
    return articles.filter(a => (Number(a.quantity) || 0) < 3);
  }, [articles]);

  const counts = useMemo(() => {
    let negative = 0;
    let zero = 0;
    let low = 0;
    for (const a of lowStockAll) {
      const q = Number(a.quantity) || 0;
      if (q < 0) negative++;
      else if (q === 0) zero++;
      else low++;
    }
    return { total: lowStockAll.length, negative, zero, low };
  }, [lowStockAll]);

  const availableCategories = useMemo(() => {
    const set = new Set(STANDARD_CATEGORIES);
    for (const a of lowStockAll) {
      if (a.category && String(a.category).trim()) set.add(String(a.category).trim());
    }
    return Array.from(set);
  }, [lowStockAll]);

  const sortedSuppliers = useMemo(() => {
    return [...suppliers]
      .filter(s => s && s.id)
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "it"));
  }, [suppliers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = lowStockAll.filter(a => {
      const qty = Number(a.quantity) || 0;
      if (statusFilter === "negative" && qty >= 0) return false;
      if (statusFilter === "zero" && qty !== 0) return false;
      if (statusFilter === "low" && (qty <= 0 || qty >= 3)) return false;

      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
      if (supplierFilter !== "all") {
        const supObj = suppliers.find(s => s.id === supplierFilter);
        const matchSup =
          a.supplier_id === supplierFilter ||
          (supObj && a.supplier_name && a.supplier_name.toLowerCase() === (supObj.name || "").toLowerCase());
        if (!matchSup) return false;
      }

      if (q) {
        const ok =
          (a.description || "").toLowerCase().includes(q) ||
          (a.barcode || "").toLowerCase().includes(q) ||
          (a.supplier_name || "").toLowerCase().includes(q) ||
          (a.category || "").toLowerCase().includes(q);
        if (!ok) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "qty_asc") {
        const diff = (Number(a.quantity) || 0) - (Number(b.quantity) || 0);
        if (diff !== 0) return diff;
        return (a.description || "").localeCompare(b.description || "", "it");
      }
      if (sortBy === "alpha") {
        return (a.description || "").localeCompare(b.description || "", "it");
      }
      if (sortBy === "supplier") {
        const sDiff = (a.supplier_name || "zzz").localeCompare(b.supplier_name || "zzz", "it");
        if (sDiff !== 0) return sDiff;
        return (a.description || "").localeCompare(b.description || "", "it");
      }
      if (sortBy === "category") {
        const cDiff = (a.category || "zzz").localeCompare(b.category || "zzz", "it");
        if (cDiff !== 0) return cDiff;
        return (Number(a.quantity) || 0) - (Number(b.quantity) || 0);
      }
      return 0;
    });

    return list;
  }, [lowStockAll, statusFilter, categoryFilter, supplierFilter, suppliers, search, sortBy]);

  const handleQuickAdjust = async (article, delta) => {
    setUpdatingId(article.id);
    try {
      const nextQty = (Number(article.quantity) || 0) + delta;
      await base44.entities.Article.update(article.id, { quantity: nextQty });
      setArticles(prev => prev.map(a => a.id === article.id ? { ...a, quantity: nextQty } : a));
      toast.success(`${article.description}: giacenza aggiornata a ${nextQty} pz`);
    } catch (err) {
      console.error(err);
      toast.error("Errore nell'aggiornamento della giacenza");
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-8 h-8 border-4 border-muted border-t-secondary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-20 md:pb-6 print:pb-0">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link to="/history">
            <Button variant="outline" size="sm" className="rounded-xl shrink-0">
              <ArrowLeft className="w-4 h-4 mr-1" /> Storico
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2 truncate">
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-500 shrink-0" />
              Articoli Sottoscorta (&lt; 3 pz)
            </h1>
            <p className="text-xs text-muted-foreground">
              Tutti gli articoli con giacenza negativa (sottoscorta), esauriti (0) o con meno di 3 pezzi in magazzino
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={loadData} className="rounded-xl">
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Aggiorna
          </Button>
          <Button
            size="sm"
            onClick={() => window.print()}
            disabled={filtered.length === 0}
            className="rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold"
          >
            <Printer className="w-3.5 h-3.5 mr-1" /> Stampa Elenco
          </Button>
        </div>
      </div>

      {/* KPI CARDS CLICCABILI */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 print:hidden">
        <button
          type="button"
          onClick={() => setStatusFilter("all")}
          className={cn(
            "text-left rounded-xl p-3 border transition-all",
            statusFilter === "all"
              ? "bg-slate-900 text-white border-slate-900 shadow-md"
              : "bg-card border-border hover:bg-muted/60"
          )}
        >
          <p className={cn("text-[11px] font-semibold uppercase tracking-wider", statusFilter === "all" ? "text-slate-300" : "text-muted-foreground")}>
            Tutti (&lt; 3 pz)
          </p>
          <p className="text-2xl font-black mt-0.5 tabular-nums">{counts.total}</p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === "negative" ? "all" : "negative")}
          className={cn(
            "text-left rounded-xl p-3 border transition-all",
            statusFilter === "negative"
              ? "bg-red-600 text-white border-red-600 shadow-md"
              : "bg-card border-red-200 dark:border-red-900/60 hover:bg-red-50/50 dark:hover:bg-red-950/20"
          )}
        >
          <p className={cn("text-[11px] font-semibold uppercase tracking-wider", statusFilter === "negative" ? "text-red-100" : "text-red-600")}>
            Sottoscorta (&lt; 0)
          </p>
          <p className={cn("text-2xl font-black mt-0.5 tabular-nums", statusFilter !== "negative" && "text-red-600")}>
            {counts.negative}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === "zero" ? "all" : "zero")}
          className={cn(
            "text-left rounded-xl p-3 border transition-all",
            statusFilter === "zero"
              ? "bg-orange-600 text-white border-orange-600 shadow-md"
              : "bg-card border-orange-200 dark:border-orange-900/60 hover:bg-orange-50/50 dark:hover:bg-orange-950/20"
          )}
        >
          <p className={cn("text-[11px] font-semibold uppercase tracking-wider", statusFilter === "zero" ? "text-orange-100" : "text-orange-600")}>
            Esauriti (0 pz)
          </p>
          <p className={cn("text-2xl font-black mt-0.5 tabular-nums", statusFilter !== "zero" && "text-orange-600")}>
            {counts.zero}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === "low" ? "all" : "low")}
          className={cn(
            "text-left rounded-xl p-3 border transition-all",
            statusFilter === "low"
              ? "bg-amber-500 text-white border-amber-500 shadow-md"
              : "bg-card border-amber-200 dark:border-amber-900/60 hover:bg-amber-50/50 dark:hover:bg-amber-950/20"
          )}
        >
          <p className={cn("text-[11px] font-semibold uppercase tracking-wider", statusFilter === "low" ? "text-amber-50" : "text-amber-700 dark:text-amber-400")}>
            Scorta Bassa (1–2)
          </p>
          <p className={cn("text-2xl font-black mt-0.5 tabular-nums", statusFilter !== "low" && "text-amber-600")}>
            {counts.low}
          </p>
        </button>
      </div>

      {/* FILTRI */}
      <div className="bg-card rounded-2xl border border-border p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 print:hidden">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Cerca descrizione, codice, fornitore..."
            className="pl-9 rounded-xl h-10 bg-background"
          />
        </div>

        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="rounded-xl h-10 bg-background">
            <SelectValue placeholder="Categoria" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tutte le categorie</SelectItem>
            {availableCategories.map(cat => (
              <SelectItem key={cat} value={cat}>{cat}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={supplierFilter} onValueChange={setSupplierFilter}>
          <SelectTrigger className="rounded-xl h-10 bg-background">
            <SelectValue placeholder="Fornitore" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value="all">Tutti i fornitori</SelectItem>
            {sortedSuppliers.map(s => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}{s.company ? ` – ${s.company}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={sortBy} onValueChange={setSortBy}>
          <SelectTrigger className="rounded-xl h-10 bg-background">
            <SelectValue placeholder="Ordina per" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="qty_asc">Giacenza crescente (più urgenti)</SelectItem>
            <SelectItem value="supplier">Fornitore (A → Z)</SelectItem>
            <SelectItem value="category">Categoria</SelectItem>
            <SelectItem value="alpha">Descrizione (A → Z)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ELENCO SCHERMO */}
      <div className="print:hidden space-y-2">
        {filtered.length === 0 ? (
          <div className="bg-card rounded-2xl border border-border p-10 text-center space-y-2">
            <Package className="w-12 h-12 mx-auto text-emerald-500/60" />
            <p className="font-bold text-foreground">
              {lowStockAll.length === 0
                ? "Ottimo! Nessun articolo è sottoscorta o sotto i 3 pezzi."
                : "Nessun articolo trovato con questi filtri."}
            </p>
            {lowStockAll.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl mt-2"
                onClick={() => {
                  setStatusFilter("all");
                  setSearch("");
                  setCategoryFilter("all");
                  setSupplierFilter("all");
                }}
              >
                Mostra tutti ({lowStockAll.length})
              </Button>
            )}
          </div>
        ) : (
          filtered.map(article => {
            const qty = Number(article.quantity) || 0;
            const isNeg = qty < 0;
            const isZero = qty === 0;
            return (
              <div
                key={article.id}
                className={cn(
                  "bg-card rounded-xl p-4 border shadow-sm transition-colors",
                  isNeg
                    ? "border-red-400/80 bg-red-50/30 dark:bg-red-950/10"
                    : isZero
                      ? "border-orange-300/80 bg-orange-50/20 dark:bg-orange-950/10"
                      : "border-amber-300/70"
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span
                        className={cn(
                          "text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border",
                          isNeg
                            ? "bg-red-100 text-red-700 border-red-300"
                            : isZero
                              ? "bg-orange-100 text-orange-800 border-orange-300"
                              : "bg-amber-100 text-amber-800 border-amber-300"
                        )}
                      >
                        {isNeg ? "Sottoscorta" : isZero ? "Esaurito" : "Scorta Bassa"}
                      </span>
                      {article.category && (
                        <span className={cn("text-[11px] font-bold px-2 py-0.5 rounded-full border", CATEGORY_COLORS[article.category] || "bg-muted text-muted-foreground border-border")}>
                          {article.category}
                        </span>
                      )}
                      {article.barcode && (
                        <span className="text-xs text-muted-foreground font-mono">{article.barcode}</span>
                      )}
                    </div>
                    <p className="font-bold text-sm sm:text-base text-foreground">{article.description}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-muted-foreground">
                      {article.supplier_name && (
                        <span>Fornitore: <strong className="text-foreground">{article.supplier_name}</strong></span>
                      )}
                      <span>Acq: €{(Number(article.purchase_price) || 0).toFixed(2)}</span>
                      <span>Vend: <strong className="text-foreground">€{(Number(article.sale_price) || 0).toFixed(2)}</strong></span>
                      <span>NEC: {(Number(article.nec_kg) || 0).toFixed(3)} kg</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <div
                      className={cn(
                        "px-3 py-1.5 rounded-xl font-black text-base tabular-nums border text-center min-w-[78px]",
                        isNeg
                          ? "bg-red-600 text-white border-red-700"
                          : isZero
                            ? "bg-orange-500 text-white border-orange-600"
                            : "bg-amber-100 text-amber-900 border-amber-300"
                      )}
                    >
                      {qty} pz
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={updatingId === article.id}
                      onClick={() => handleQuickAdjust(article, 1)}
                      className="h-9 rounded-xl text-xs font-bold"
                      title="Aggiungi +1 pezzo in magazzino"
                    >
                      <Plus className="w-3.5 h-3.5 mr-0.5" /> 1 pz
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingArticle(article)}
                      className="h-9 rounded-xl text-xs font-semibold"
                      title="Modifica articolo e giacenza"
                    >
                      <Edit className="w-3.5 h-3.5 mr-1" /> Modifica
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* VERSIONE STAMPABILE */}
      <div className="hidden print:block text-black">
        <div className="flex justify-between items-start border-b-2 border-black pb-3 mb-4">
          <div className="flex items-center gap-3">
            <img src="/logo.png?v=2" alt="Apollo Events" className="h-12 w-12 object-contain" />
            <div>
              <p className="font-extrabold text-lg">Apollo Events</p>
              <p className="text-xs text-gray-600">Elenco Articoli Sottoscorta / Scorta Bassa (&lt; 3 pz)</p>
            </div>
          </div>
          <div className="text-right text-xs text-gray-600">
            <p className="font-bold text-black">Data: {format(new Date(), "dd/MM/yyyy HH:mm", { locale: it })}</p>
            <p>Totale articoli: {filtered.length}</p>
          </div>
        </div>

        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="border-b-2 border-black">
              <th className="text-left py-1.5 pr-2">Stato</th>
              <th className="text-left py-1.5 pr-2">Descrizione</th>
              <th className="text-left py-1.5 pr-2">Barcode</th>
              <th className="text-left py-1.5 pr-2">Cat.</th>
              <th className="text-left py-1.5 pr-2">Fornitore</th>
              <th className="text-right py-1.5 pr-2">Acq. €</th>
              <th className="text-right py-1.5">Giacenza</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(a => {
              const qty = Number(a.quantity) || 0;
              return (
                <tr key={a.id} className="border-b border-gray-300">
                  <td className="py-1.5 pr-2 font-bold">
                    {qty < 0 ? "SOTTOSCORTA" : qty === 0 ? "ESAURITO" : "BASSA"}
                  </td>
                  <td className="py-1.5 pr-2 font-medium">{a.description}</td>
                  <td className="py-1.5 pr-2 font-mono">{a.barcode || "—"}</td>
                  <td className="py-1.5 pr-2">{a.category || "—"}</td>
                  <td className="py-1.5 pr-2">{a.supplier_name || "—"}</td>
                  <td className="py-1.5 pr-2 text-right">€{(Number(a.purchase_price) || 0).toFixed(2)}</td>
                  <td className="py-1.5 text-right font-bold">{qty} pz</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editingArticle && (
        <ArticleForm
          article={editingArticle}
          onClose={() => setEditingArticle(null)}
          onSave={() => {
            setEditingArticle(null);
            loadData();
          }}
        />
      )}
    </div>
  );
}
