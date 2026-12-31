import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Package, ShoppingCart, Users, TrendingUp, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import NecBadge from "../components/NecBadge";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import StatCard from "../components/StatCard";

export default function Dashboard() {
  const [articles, setArticles] = useState([]);
  const [sales, setSales] = useState([]);
  const [returns, setReturns] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [arts, sls, rets, sups] = await Promise.all([
          base44.entities.Article.list("-updated_date", 5000),
          base44.entities.Sale.filter({ status: "closed" }, "-created_date", 5000),
          base44.entities.Return.list("-created_date", 5000),
          base44.entities.Supplier.list("-created_date", 5000)
        ]);
        setArticles(arts);
        setSales(sls);
        setReturns(rets);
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
  const totalStock = articles.reduce((sum, a) => sum + (a.quantity || 0), 0);
  const todayStr = new Date().toDateString();
  const todaySales = sales.filter((s) => {
    const d = new Date(s.closed_at || s.created_date);
    return !isNaN(d.getTime()) && d.toDateString() === todayStr;
  });
  const todayReturns = returns.filter((r) => {
    const d = new Date(r.returned_at || r.created_date);
    return !isNaN(d.getTime()) && d.toDateString() === todayStr;
  });
  const todayGrossRevenue = todaySales.reduce((sum, s) => sum + (Number(s.total) || 0), 0);
  const todayReturnsTotal = todayReturns.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const todayRevenue = todayGrossRevenue - todayReturnsTotal;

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

      {/* Revenue today */}
      <div className="bg-card rounded-xl p-4 shadow-sm border border-border">
        <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">Incasso Oggi (Netto)</p>
        <p className="text-3xl font-extrabold mt-1">€ {todayRevenue.toFixed(2)}</p>
        {todayReturns.length > 0 && (
          <p className="text-xs text-muted-foreground mt-1">
            Vendite: € {todayGrossRevenue.toFixed(2)} · Storni ({todayReturns.length}):{" "}
            <span className="text-orange-600 font-semibold">−€ {todayReturnsTotal.toFixed(2)}</span>
          </p>
        )}
      </div>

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
            {sales.slice(0, 5).map((sale) => (
              <div key={sale.id} className="bg-card rounded-xl p-3 border border-border flex items-center justify-between">
                <div>
                  <p className="font-semibold text-sm">Vendita #{sale.sale_number}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(sale.closed_at || sale.created_date).toLocaleDateString("it-IT")} - {(sale.items || []).length} articoli
                  </p>
                </div>
                <span className="font-bold text-sm">€ {(sale.total || 0).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
