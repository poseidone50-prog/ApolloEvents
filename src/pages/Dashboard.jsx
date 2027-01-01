import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Package, ShoppingCart, Users, TrendingUp, ArrowRight, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import NecBadge from "../components/NecBadge";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import StatCard from "../components/StatCard";
import {
  computeFullRevenueMetrics,
  extractContractPayments,
  matchesDateParts,
  getSaleDiscount,
  isLowStock,
} from "../utils/salesMetrics";

export default function Dashboard() {
  const [articles, setArticles] = useState([]);
  const [sales, setSales] = useState([]);
  const [returns, setReturns] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [ddts, setDdts] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [arts, sls, rets, invs, docs, conts, sups] = await Promise.all([
          base44.entities.Article.list("-updated_date", 5000),
          base44.entities.Sale.filter({ status: "closed" }, "-created_date", 5000),
          base44.entities.Return.list("-created_date", 5000),
          base44.entities.Document.filter({ type: "fattura" }, "-created_date", 5000),
          base44.entities.Document.filter({ type: "ddt" }, "-created_date", 5000),
          base44.entities.Contract.list("-created_date", 5000),
          base44.entities.Supplier.list("-created_date", 5000)
        ]);
        setArticles(arts);
        setSales(sls);
        setReturns(rets);
        setInvoices(invs);
        setDdts(docs);
        setContracts(conts);
        setSuppliers(sups);
      } catch (error) {
        console.error("Dashboard data load error:", error);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const totalArticles = articles.length;
  const totalStock = articles.reduce((sum, a) => sum + Math.max(0, Number(a.quantity) || 0), 0);
  const lowStockCount = articles.filter((a) => isLowStock(a, 3)).length;

  const now = new Date();
  const curDay = String(now.getDate());
  const curMonth = String(now.getMonth() + 1);
  const curYear = String(now.getFullYear());

  const allContractPayments = extractContractPayments(contracts);
  const pendingDdtsAll = ddts.filter((d) => !d.invoice_issued && !d.receipt_issued);

  const buildPeriod = (opts) => computeFullRevenueMetrics({
    sales: sales.filter((s) => matchesDateParts(s.closed_at || s.created_date, opts)),
    returns: returns.filter((r) => matchesDateParts(r.returned_at || r.created_date, opts)),
    invoices: invoices.filter((inv) => matchesDateParts(inv.docDate || inv.created_date, opts)),
    contractPayments: allContractPayments.filter((p) => matchesDateParts(p.date, opts)),
    pendingDdts: pendingDdtsAll.filter((d) => matchesDateParts(d.docDate || d.created_date, opts)),
  });

  const todayFull = buildPeriod({ day: curDay, month: curMonth, year: curYear });
  const monthFull = buildPeriod({ day: "", month: curMonth, year: curYear });
  const yearFull = buildPeriod({ day: "", month: "all", year: curYear });
  const todaySales = sales.filter((s) => matchesDateParts(s.closed_at || s.created_date, { day: curDay, month: curMonth, year: curYear }));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-4 border-muted border-t-secondary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 md:pb-6">
      {/* Hero */}
      <div className="text-center py-6">
        <img
          src="/logo.png?v=2"
          alt="Apollo Events"
          className="w-52 h-52 sm:w-64 sm:h-64 rounded-full object-contain mx-auto mb-4 drop-shadow-[0_10px_24px_rgba(180,115,15,0.35)]"
        />
        <h1 className="apollo-gold-title text-3xl sm:text-4xl leading-tight">
          Apollo Events
        </h1>
      </div>

      {/* Date */}
      <div className="text-center -mt-3 space-y-1">
        <span className="text-sm text-muted-foreground block">
          {format(new Date(), "EEEE d MMMM yyyy", { locale: it })}
        </span>
        <span className="text-[11px] text-muted-foreground/70 block">
          Ultimo aggiornamento: {format(new Date(), "dd/MM/yyyy", { locale: it })}
        </span>
      </div>

      {/* NEC Badge */}
      <NecBadge articles={articles} />

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={Package} label="Articoli" value={totalArticles} />
        <StatCard icon={TrendingUp} label="In Stock" value={totalStock} />
        <StatCard icon={ShoppingCart} label="Vendite Oggi" value={todaySales.length} />
        <StatCard icon={Users} label="Fornitori" value={suppliers.length} />
      </div>

      {/* Revenue today / month / year */}
      <div className="bg-card rounded-xl p-4 shadow-sm border border-border space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">Incasso Reale Oggi</p>
            <p className="text-3xl font-extrabold mt-1 text-emerald-700 dark:text-emerald-400">
              € {todayFull.totalCollected.toFixed(2)}
            </p>
          </div>
          <Link to="/history" className="text-xs text-secondary font-semibold hover:underline">
            Resoconti →
          </Link>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>Banco (Lordo): <strong className="text-foreground">€ {todayFull.pos.grossBeforeDiscount.toFixed(2)}</strong></span>
          <span className="text-rose-600 font-semibold">
            Sconti oggi: −€ {todayFull.pos.discountsTotal.toFixed(2)}
          </span>
          {todayFull.pos.returnsCount > 0 && (
            <span className="text-orange-600 font-semibold">
              Storni ({todayFull.pos.returnsCount}): −€ {todayFull.pos.returnsTotal.toFixed(2)}
            </span>
          )}
          {todayFull.invoicesCount > 0 && (
            <span className="text-purple-700 font-semibold">
              Fatture ({todayFull.invoicesCount}): +€ {todayFull.invoicesTotal.toFixed(2)}
            </span>
          )}
          {todayFull.contractsPaymentsCount > 0 && (
            <span className="text-teal-700 font-semibold">
              Contratti ({todayFull.contractsPaymentsCount}): +€ {todayFull.contractsTotal.toFixed(2)}
            </span>
          )}
          <span className="text-emerald-700 font-semibold">Contanti: € {todayFull.totalCash.toFixed(2)}</span>
          <span className="text-blue-700 font-semibold">POS: € {todayFull.totalPos.toFixed(2)}</span>
          {Math.abs(todayFull.totalBonifico) > 0.009 && (
            <span className="text-indigo-700 font-semibold">Bonifico: € {todayFull.totalBonifico.toFixed(2)}</span>
          )}
          {Math.abs(todayFull.totalUnspecified) > 0.009 && (
            <span className="text-amber-700 font-semibold">Non spec.: € {todayFull.totalUnspecified.toFixed(2)}</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border text-xs">
          <div className="bg-muted/40 rounded-lg p-2.5 space-y-0.5">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              Mese ({format(now, "MMMM", { locale: it })})
            </p>
            <p className="font-extrabold text-sm text-foreground">€ {monthFull.totalCollected.toFixed(2)}</p>
            <p className="text-[11px] text-rose-600 font-medium">Sconti: −€ {monthFull.pos.discountsTotal.toFixed(2)}</p>
            {(monthFull.invoicesCount > 0 || monthFull.contractsPaymentsCount > 0) && (
              <p className="text-[10px] text-muted-foreground">
                {monthFull.invoicesCount > 0 ? `Fatt: €${monthFull.invoicesTotal.toFixed(2)}` : ""}
                {monthFull.invoicesCount > 0 && monthFull.contractsPaymentsCount > 0 ? " · " : ""}
                {monthFull.contractsPaymentsCount > 0 ? `Contr: €${monthFull.contractsTotal.toFixed(2)}` : ""}
              </p>
            )}
          </div>
          <div className="bg-muted/40 rounded-lg p-2.5 space-y-0.5">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
              Anno {curYear}
            </p>
            <p className="font-extrabold text-sm text-foreground">€ {yearFull.totalCollected.toFixed(2)}</p>
            <p className="text-[11px] text-rose-600 font-medium">Sconti: −€ {yearFull.pos.discountsTotal.toFixed(2)}</p>
            {(yearFull.invoicesCount > 0 || yearFull.contractsPaymentsCount > 0) && (
              <p className="text-[10px] text-muted-foreground">
                {yearFull.invoicesCount > 0 ? `Fatt: €${yearFull.invoicesTotal.toFixed(2)}` : ""}
                {yearFull.invoicesCount > 0 && yearFull.contractsPaymentsCount > 0 ? " · " : ""}
                {yearFull.contractsPaymentsCount > 0 ? `Contr: €${yearFull.contractsTotal.toFixed(2)}` : ""}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Low stock alert */}
      {lowStockCount > 0 && (
        <Link to="/low-stock" className="block">
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl p-3.5 flex items-center justify-between gap-3 hover:bg-amber-100/70 transition-colors">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <p className="font-bold text-sm text-amber-950 dark:text-amber-200">
                  {lowStockCount} {lowStockCount === 1 ? "articolo sottoscorta" : "articoli sottoscorta"} (&lt; 3 pz)
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  Tocca per verificare giacenze negative, esaurite o sotto i 3 pezzi
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-amber-700 shrink-0" />
          </div>
        </Link>
      )}

      {/* Quick Actions */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Azioni Rapide</h2>
        <Link to="/pos">
          <Button className="w-full h-14 text-base font-semibold bg-secondary hover:bg-secondary/90 text-secondary-foreground rounded-xl shadow-md">
            <ShoppingCart className="w-5 h-5 mr-2" />
            Vendita a Banco
            <ArrowRight className="w-4 h-4 ml-auto" />
          </Button>
        </Link>
        <div className="grid grid-cols-2 gap-3">
          <Link to="/articles">
            <Button variant="outline" className="w-full h-12 rounded-xl">
              <Package className="w-4 h-4 mr-2" />
              Articoli
            </Button>
          </Link>
          <Link to="/suppliers">
            <Button variant="outline" className="w-full h-12 rounded-xl">
              <Users className="w-4 h-4 mr-2" />
              Fornitori
            </Button>
          </Link>
        </div>
      </div>

      {/* Recent Sales */}
      {sales.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Ultime Vendite</h2>
            <Link to="/history" className="text-xs text-secondary font-medium">Vedi tutte →</Link>
          </div>
          <div className="space-y-2">
            {sales.slice(0, 5).map((sale) => {
              const disc = getSaleDiscount(sale);
              return (
                <div key={sale.id} className="bg-card rounded-xl p-3 border border-border flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">Vendita #{sale.sale_number}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(sale.closed_at || sale.created_date).toLocaleDateString("it-IT")} - {(sale.items || []).length} articoli
                      {disc > 0.009 && (
                        <span className="ml-1.5 text-rose-600 font-semibold">· Sconto −€{disc.toFixed(2)}</span>
                      )}
                    </p>
                  </div>
                  <span className="font-bold text-sm">€ {(Number(sale.total) || 0).toFixed(2)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
