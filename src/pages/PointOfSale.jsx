import { useEffect, useMemo, useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import {
  ShoppingCart, Plus, Minus, Trash2, Search, XCircle,
  Calendar, RotateCcw, Flame, CreditCard, Banknote, Receipt,
  X, History as HistoryIcon, ChevronDown, ChevronUp
} from "lucide-react";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const RETURN_REASONS = [
  "Prodotto non utilizzato",
  "Cambio articolo",
  "Reso da cliente",
  "Articolo difettoso",
  "Errore battitura",
  "Altro",
];

const CATEGORY_COLORS = {
  "F2 5°C": "bg-blue-100 text-blue-700",
  "F2 5°D": "bg-orange-100 text-orange-700",
  "F2 5°E": "bg-amber-100 text-amber-700",
  "F3 4°": "bg-red-100 text-red-700",
};

function safeFormatDate(dateStr, fmt = "dd/MM/yyyy HH:mm") {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    return format(d, fmt, { locale: it });
  } catch {
    return String(dateStr);
  }
}

const playBeep = () => {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 800;
    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.1);
  } catch {
    // Ignore if audio not supported
  }
};

export default function PointOfSale() {
  const [articles, setArticles] = useState([]);
  const [articleMap, setArticleMap] = useState(new Map());
  const [recentSales, setRecentSales] = useState([]);
  const [expandedSaleId, setExpandedSaleId] = useState(null);
  const [cart, setCart] = useState([]);
  const [barcode, setBarcode] = useState("");
  const [discount, setDiscount] = useState(0);
  const [closingMethod, setClosingMethod] = useState(null); // null | "contanti" | "pos" | "storno"
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef(null);

  // Modale di conferma Storno (dal tasto STORNO dentro lo scontrino)
  const [showStornoModal, setShowStornoModal] = useState(false);
  const [returnReason, setReturnReason] = useState("Prodotto non utilizzato");
  const [returnReference, setReturnReference] = useState("");
  const [returnNotes, setReturnNotes] = useState("");

  const loadArticles = async () => {
    const arts = await base44.entities.Article.list("-updated_date", 5000);
    setArticles(arts);
    const map = new Map();
    arts.forEach(a => { if (a.barcode) map.set(a.barcode, a); });
    setArticleMap(map);
    return arts;
  };

  const loadRecentSales = async () => {
    const sls = await base44.entities.Sale.filter({ status: "closed" }, "-created_date", 5);
    setRecentSales(sls);
    return sls;
  };

  useEffect(() => {
    loadArticles();
    loadRecentSales();
  }, []);

  const articleById = useMemo(() => {
    const m = new Map();
    for (const a of articles) {
      if (a.id) m.set(a.id, a);
    }
    return m;
  }, [articles]);

  // Aggiunge qualsiasi articolo allo scontrino (anche a giacenza 0 così può essere usato per lo STORNO;
  // la disponibilità di magazzino viene controllata al momento della vendita Contanti/POS)
  const addToCart = (article) => {
    playBeep();
    const unitPrice = Number(article.sale_price ?? article.price ?? 0) || 0;
    const necKg = Number(article.nec_kg) || 0;
    setCart(prev => {
      const existing = prev.find(i => i.article_id === article.id);
      if (existing) {
        const newQty = existing.quantity + 1;
        return prev.map(i =>
          i.article_id === article.id
            ? {
                ...i,
                quantity: newQty,
                total: newQty * i.unit_price,
                nec_total: newQty * (Number(i.nec_kg) || 0),
              }
            : i
        );
      }
      return [...prev, {
        article_id: article.id,
        barcode: article.barcode || "",
        description: article.description || article.name || "",
        category: article.category || "",
        supplier_id: article.supplier_id || "",
        supplier_name: article.supplier_name || "",
        quantity: 1,
        unit_price: unitPrice,
        vat_rate: Number(article.vat_rate) || 22,
        nec_kg: necKg,
        nec_total: necKg,
        total: unitPrice,
      }];
    });
  };

  const handleBarcodeScan = (e) => {
    e.preventDefault();
    const code = barcode.trim();
    if (!code) return;

    const article = articleMap.get(code) || articles.find(a => a.barcode === code);

    if (article) {
      addToCart(article);
      setBarcode("");
      setShowSuggestions(false);
      toast.success(`${article.description || article.name} aggiunto`);
    } else {
      const matches = getSuggestions();
      if (matches.length > 0) {
        addToCart(matches[0]);
        setBarcode("");
        setShowSuggestions(false);
        toast.success(`${matches[0].description || matches[0].name} aggiunto`);
      } else {
        toast.error("Articolo non trovato");
      }
    }
    inputRef.current?.focus();
  };

  const updateQuantity = (articleId, delta) => {
    setCart(prev =>
      prev.map(i => {
        if (i.article_id !== articleId) return i;
        const newQty = i.quantity + delta;
        if (newQty <= 0) return null;
        return {
          ...i,
          quantity: newQty,
          total: newQty * i.unit_price,
          nec_total: newQty * (Number(i.nec_kg) || 0),
        };
      }).filter(Boolean)
    );
  };

  const removeItem = (articleId) => {
    setCart(prev => prev.filter(i => i.article_id !== articleId));
  };

  const cartPieces = cart.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  const cartNecTotal = cart.reduce((sum, i) => sum + ((Number(i.nec_kg) || 0) * (Number(i.quantity) || 0)), 0);
  const subtotal = cart.reduce((sum, i) => sum + (Number(i.total) || 0), 0);
  const rawVatTotal = cart.reduce((sum, i) => sum + ((Number(i.total) || 0) * ((Number(i.vat_rate) || 22) / 100) / (1 + (Number(i.vat_rate) || 22) / 100)), 0);
  const rawTotal = subtotal;

  const total = Math.max(0, rawTotal - (discount || 0));
  const vatTotal = rawTotal > 0 ? rawVatTotal * (total / rawTotal) : 0;

  // Verifica se qualche riga supera la giacenza attuale (bloccante per vendita, consentito per storno)
  const outOfStockItems = useMemo(() => {
    return cart.filter(item => {
      const catArt = articleById.get(item.article_id);
      if (!catArt) return false;
      return (Number(item.quantity) || 0) > (Number(catArt.quantity) || 0);
    });
  }, [cart, articleById]);

  // ── VENDITA (CONTANTI / CARTA POS) ──────────────────────────────────────
  const closeSale = async (paymentMethod) => {
    if (cart.length === 0) {
      toast.error("Lo scontrino è vuoto");
      return;
    }

    if (outOfStockItems.length > 0) {
      const first = outOfStockItems[0];
      const catArt = articleById.get(first.article_id);
      toast.error(
        `"${first.description}" ha solo ${catArt?.quantity || 0} pz in magazzino. Riduci la quantità oppure usa il tasto STORNO per farlo rientrare.`
      );
      return;
    }

    setClosingMethod(paymentMethod);

    try {
      const existingSales = await base44.entities.Sale.list("-created_date", 5000);
      const todayStr = format(new Date(), "dd/MM/yyyy");

      const todaysSales = existingSales.filter(s => {
        if (!s.closed_at && !s.created_date) return false;
        return format(new Date(s.closed_at || s.created_date), "dd/MM/yyyy") === todayStr;
      });

      const dailyCount = todaysSales.length + 1;
      const dailyCountFormatted = dailyCount.toString().padStart(2, "0");
      const nextNum = `${dailyCountFormatted} del ${todayStr}`;

      await base44.entities.Sale.create({
        sale_number: nextNum,
        items: cart,
        subtotal: rawTotal,
        discount: discount,
        vat_total: vatTotal,
        total,
        payment_method: paymentMethod, // "contanti" | "pos"
        status: "closed",
        closed_at: new Date().toISOString(),
      });

      const latestArticles = await base44.entities.Article.list("-updated_date", 5000);
      for (const item of cart) {
        const article = latestArticles.find(a => a.id === item.article_id);
        if (article) {
          await base44.entities.Article.update(article.id, {
            quantity: Math.max(0, (Number(article.quantity) || 0) - Number(item.quantity)),
          });
        }
      }

      await Promise.all([loadArticles(), loadRecentSales()]);

      setCart([]);
      setDiscount(0);
      const methodLabel = paymentMethod === "pos" ? "Carta / POS" : "Contanti";
      toast.success(`Vendita #${nextNum} registrata (${methodLabel})!`);
      inputRef.current?.focus();
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la chiusura della vendita");
    } finally {
      setClosingMethod(null);
    }
  };

  // ── STORNO / RESO MERCE (DIRETTAMENTE DALLO SCONTRINO) ──────────────────
  const handleConfirmStorno = async () => {
    if (cart.length === 0) {
      toast.error("Aggiungi almeno un articolo nello scontrino da stornare");
      return;
    }

    setClosingMethod("storno");
    try {
      const existingReturns = await base44.entities.Return.list("-created_date", 5000);
      const todayStr = format(new Date(), "dd/MM/yyyy");
      const todaysReturns = existingReturns.filter(r => {
        const dt = r.returned_at || r.created_date;
        if (!dt) return false;
        const d = new Date(dt);
        if (isNaN(d.getTime())) return false;
        return format(d, "dd/MM/yyyy") === todayStr;
      });
      const nextNum = `ST-${String(todaysReturns.length + 1).padStart(2, "0")} del ${todayStr}`;

      const latestArticles = await base44.entities.Article.list("-updated_date", 5000);
      for (const item of cart) {
        const art = latestArticles.find(
          a => a.id === item.article_id || (item.barcode && a.barcode === item.barcode)
        );
        if (art) {
          await base44.entities.Article.update(art.id, {
            quantity: (Number(art.quantity) || 0) + (Number(item.quantity) || 0),
          });
        }
      }

      await base44.entities.Return.create({
        return_number: nextNum,
        returned_at: new Date().toISOString(),
        items: cart,
        subtotal: rawTotal,
        discount: discount,
        total: total,
        pieces_total: cartPieces,
        nec_total: cartNecTotal,
        reason: returnReason,
        reference: returnReference.trim(),
        notes: returnNotes.trim(),
      });

      await loadArticles();

      toast.success(
        `Storno #${nextNum} registrato! Ricaricati +${cartPieces} pz (+${cartNecTotal.toFixed(3)} kg NEC) in magazzino.`
      );

      setCart([]);
      setDiscount(0);
      setShowStornoModal(false);
      setReturnReason("Prodotto non utilizzato");
      setReturnReference("");
      setReturnNotes("");
      inputRef.current?.focus();
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la registrazione dello storno");
    } finally {
      setClosingMethod(null);
    }
  };

  const getSuggestions = () => {
    const q = barcode.trim().toLowerCase();
    if (!q) return [];
    return articles.filter(a =>
      (a.description || a.name || "").toLowerCase().includes(q) ||
      (a.barcode || "").toLowerCase().includes(q) ||
      (a.category || "").toLowerCase().includes(q)
    ).slice(0, 10);
  };

  const suggestions = getSuggestions();

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-24 md:pb-8">
      {/* HEADER ACCOGLIENTE */}
      <div className="bg-gradient-to-r from-card via-card to-amber-50/70 dark:to-amber-950/20 rounded-2xl border border-border px-4 sm:px-5 py-3.5 shadow-sm flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png?v=2"
            alt="Apollo Events"
            className="w-11 h-11 rounded-full object-contain drop-shadow-sm shrink-0"
          />
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
              Vendita a Banco
            </h1>
            <p className="text-xs text-muted-foreground">
              Cassa rapida · Vendita Contanti / POS e Storno
            </p>
          </div>
        </div>
        <span className="text-xs font-medium bg-background border border-border px-3 py-1.5 rounded-full text-muted-foreground flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-secondary" />
          <span className="capitalize">{format(new Date(), "EEEE d MMMM yyyy", { locale: it })}</span>
        </span>
      </div>

      {/* SCONTRINO GRANDE AL CENTRO PAGINA CON SCANSIONE INTEGRATA */}
      <div className="bg-card rounded-2xl border-2 border-border shadow-xl overflow-visible">
        {/* INTESTAZIONE SCONTRINO */}
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white px-5 sm:px-6 py-4 rounded-t-[14px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
              <Receipt className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <h2 className="font-black text-2xl uppercase tracking-wider leading-none">Scontrino</h2>
              <p className="text-xs text-slate-300 font-mono mt-1">
                Cassa 01 · {format(new Date(), "dd/MM/yyyy HH:mm")}
              </p>
            </div>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-xl px-3.5 py-2 text-right">
            <p className="text-[10px] uppercase tracking-wider text-slate-300 leading-none">Nel carrello</p>
            <p className="text-base font-extrabold leading-tight mt-0.5">
              {cart.length} {cart.length === 1 ? "voce" : "voci"} · {cartPieces} pz
            </p>
          </div>
        </div>

        {/* SCANSIONE CODICE A BARRE INTEGRATA NELLO SCONTRINO */}
        <div className="px-5 sm:px-6 py-4 bg-muted/40 border-b border-border">
          <form onSubmit={handleBarcodeScan} className="flex gap-2.5 relative">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <Input
                ref={inputRef}
                value={barcode}
                onChange={e => {
                  setBarcode(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                placeholder="Scansiona codice a barre o cerca articolo per nome / categoria..."
                className="pl-11 h-13 sm:h-14 rounded-xl text-base sm:text-lg bg-background shadow-sm"
                autoFocus
              />

              {showSuggestions && barcode.trim() !== "" && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-card border border-border rounded-xl shadow-2xl z-50 overflow-hidden">
                  {suggestions.length > 0 ? (
                    <div className="max-h-72 overflow-y-auto">
                      {suggestions.map(art => {
                        const qty = Number(art.quantity) || 0;
                        return (
                          <div
                            key={art.id}
                            onClick={() => {
                              addToCart(art);
                              setBarcode("");
                              setShowSuggestions(false);
                              inputRef.current?.focus();
                            }}
                            className="px-4 py-3 hover:bg-muted cursor-pointer flex items-center justify-between gap-2 border-b border-border/50 last:border-0"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-sm sm:text-base truncate">{art.description || art.name}</p>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap text-xs text-muted-foreground">
                                {art.category && (
                                  <span className={cn("text-[10px] font-bold px-1.5 py-0.2 rounded-full", CATEGORY_COLORS[art.category] || "bg-muted")}>
                                    {art.category}
                                  </span>
                                )}
                                {art.barcode && <span className="font-mono">{art.barcode}</span>}
                                <span className={cn("font-semibold", qty > 0 ? "text-emerald-600" : "text-amber-600")}>
                                  · Giac: {qty} pz{qty <= 0 ? " (solo storno)" : ""}
                                </span>
                              </div>
                            </div>
                            <span className="font-extrabold text-base sm:text-lg shrink-0">€{(art.sale_price || art.price || 0).toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-4 text-center text-sm text-muted-foreground">
                      Nessun articolo trovato per &ldquo;{barcode}&rdquo;
                    </div>
                  )}
                </div>
              )}
            </div>
            <Button type="submit" className="h-13 sm:h-14 px-5 sm:px-7 rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold text-base shadow-sm shrink-0">
              <Plus className="w-5 h-5 sm:mr-1" />
              <span className="hidden sm:inline">Aggiungi</span>
            </Button>
          </form>
        </div>

        {/* ELENCO ARTICOLI SCONTRINO */}
        <div className="p-5 sm:p-6 min-h-[320px] max-h-[52vh] overflow-y-auto bg-gradient-to-b from-background/40 to-card">
          {cart.length === 0 ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6 py-8">
              <div className="w-16 h-16 rounded-2xl bg-muted/70 border border-border flex items-center justify-center mb-4">
                <ShoppingCart className="w-8 h-8 text-muted-foreground/60" />
              </div>
              <p className="font-bold text-lg text-foreground">Scontrino pronto</p>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">
                Scansiona un codice a barre o cerca un articolo nella barra qui sopra. Poi scegli <strong>Contanti</strong>, <strong>Carta / POS</strong> oppure <strong>Storno</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.map(item => {
                const catArt = articleById.get(item.article_id);
                const currentStock = Number(catArt?.quantity) || 0;
                const exceedsStock = Boolean(catArt && (Number(item.quantity) || 0) > currentStock);

                return (
                  <div
                    key={item.article_id}
                    className={cn(
                      "rounded-xl border bg-background p-4 shadow-sm transition-colors",
                      exceedsStock ? "border-amber-400/70 bg-amber-50/30 dark:bg-amber-950/10" : "border-border hover:border-secondary/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-base sm:text-lg text-foreground leading-snug">
                          {item.description}
                        </p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap text-xs text-muted-foreground">
                          {item.category && (
                            <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full", CATEGORY_COLORS[item.category] || "bg-muted")}>
                              {item.category}
                            </span>
                          )}
                          {item.barcode && <span className="font-mono">{item.barcode}</span>}
                          <span className="font-medium text-foreground/80">
                            €{Number(item.unit_price).toFixed(2)} cad.
                          </span>
                          {(Number(item.nec_kg) || 0) > 0 && (
                            <span className="text-[11px]">
                              · NEC {((Number(item.nec_kg) || 0) * (Number(item.quantity) || 0)).toFixed(3)} kg
                            </span>
                          )}
                        </div>
                        {exceedsStock && (
                          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-1">
                            Giacenza attuale: {currentStock} pz — pronto per Storno / Reso
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item.article_id)}
                        className="p-2 rounded-xl hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors shrink-0"
                        title="Rimuovi dallo scontrino"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3 mt-3 pt-2.5 border-t border-dashed border-border">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.article_id, -1)}
                          className="w-10 h-10 rounded-xl bg-muted hover:bg-destructive/15 hover:text-destructive flex items-center justify-center transition-colors font-bold"
                          aria-label="Diminuisci quantità"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-black text-xl w-11 text-center tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.article_id, 1)}
                          className="w-10 h-10 rounded-xl bg-muted hover:bg-secondary/20 hover:text-secondary flex items-center justify-center transition-colors font-bold"
                          aria-label="Aumenta quantità"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="text-right">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Subtotale riga</p>
                        <p className="font-black text-2xl tabular-nums text-foreground">
                          €{Number(item.total).toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* RIEPILOGO TOTALI E PULSANTI (CONTANTI · CARTA/POS · STORNO) */}
        <div className="p-5 sm:p-6 bg-muted/35 border-t border-border rounded-b-[14px] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
            <div className="bg-background rounded-xl border border-border px-3.5 py-2.5 flex sm:flex-col justify-between">
              <span className="text-xs text-muted-foreground">Subtotale lordo</span>
              <span className="font-bold font-mono text-base">€{rawTotal.toFixed(2)}</span>
            </div>
            <div className="bg-background rounded-xl border border-border px-3.5 py-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">Sconto (€)</span>
              <Input
                type="number"
                value={discount === 0 ? "" : discount}
                onChange={e => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                placeholder="0.00"
                min="0"
                max={rawTotal}
                step="0.5"
                className="w-24 h-8 text-right bg-card border-border font-mono text-sm font-bold rounded-lg"
              />
            </div>
            <div className="bg-background rounded-xl border border-border px-3.5 py-2.5 flex sm:flex-col justify-between">
              <span className="text-xs text-muted-foreground">IVA compresa</span>
              <span className="font-bold font-mono text-base">€{vatTotal.toFixed(2)}</span>
            </div>
          </div>

          {/* BOX TOTALE */}
          <div className="bg-card rounded-2xl border-2 border-border px-5 py-4 flex items-center justify-between shadow-sm">
            <div>
              <span className="font-extrabold uppercase tracking-wider text-sm text-muted-foreground block">
                Totale
              </span>
              {discount > 0 && (
                <span className="text-xs text-emerald-600 font-semibold block">
                  Sconto applicato: −€{Number(discount).toFixed(2)}
                </span>
              )}
              {cartNecTotal > 0 && (
                <span className="text-[11px] text-muted-foreground block mt-0.5">
                  NEC scontrino: {cartNecTotal.toFixed(3)} kg
                </span>
              )}
            </div>
            <span className="font-black text-4xl sm:text-5xl tracking-tight tabular-nums text-foreground">
              €{total.toFixed(2)}
            </span>
          </div>

          {/* PULSANTI DI PAGAMENTO: CONTANTI & CARTA / POS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Button
              type="button"
              onClick={() => closeSale("contanti")}
              disabled={cart.length === 0 || Boolean(closingMethod)}
              className="h-16 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg flex items-center justify-center gap-3 transition-all"
            >
              {closingMethod === "contanti" ? (
                <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Banknote className="w-7 h-7 shrink-0" />
                  <div className="text-left leading-tight">
                    <span className="block font-black text-lg tracking-wide">CONTANTI</span>
                    <span className="block text-[11px] font-medium text-emerald-100">Registra e scarica</span>
                  </div>
                </>
              )}
            </Button>

            <Button
              type="button"
              onClick={() => closeSale("pos")}
              disabled={cart.length === 0 || Boolean(closingMethod)}
              className="h-16 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white shadow-lg flex items-center justify-center gap-3 transition-all"
            >
              {closingMethod === "pos" ? (
                <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <CreditCard className="w-7 h-7 shrink-0" />
                  <div className="text-left leading-tight">
                    <span className="block font-black text-lg tracking-wide">CARTA / POS</span>
                    <span className="block text-[11px] font-medium text-blue-100">Registra e scarica</span>
                  </div>
                </>
              )}
            </Button>
          </div>

          {/* TASTO STORNO / RESO INTEGRATO NELLO SCONTRINO */}
          <Button
            type="button"
            onClick={() => setShowStornoModal(true)}
            disabled={cart.length === 0 || Boolean(closingMethod)}
            className="w-full h-14 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white shadow-md flex items-center justify-center gap-3 transition-all"
          >
            <RotateCcw className="w-6 h-6 shrink-0" />
            <div className="text-left leading-tight">
              <span className="block font-black text-base tracking-wide">STORNO / RESO MERCE</span>
              <span className="block text-[11px] font-medium text-amber-50">
                Ricarica giacenza (+{cartPieces} pz) e NEC (+{cartNecTotal.toFixed(3)} kg) · Salva in Ricerca
              </span>
            </div>
          </Button>

          {cart.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              disabled={Boolean(closingMethod)}
              className="w-full h-10 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive font-semibold text-sm"
              onClick={() => {
                if (window.confirm("Svuotare lo scontrino?")) {
                  setCart([]);
                  setDiscount(0);
                }
              }}
            >
              <XCircle className="w-4 h-4 mr-1.5" />
              Annulla e svuota scontrino
            </Button>
          )}
        </div>
      </div>

      {/* ULTIME 5 VENDITE EFFETTUATE SOTTO LO SCONTRINO */}
      <div className="bg-card rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border bg-muted/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HistoryIcon className="w-4 h-4 text-secondary" />
            <h2 className="font-bold text-sm uppercase tracking-wider text-foreground">
              Ultime 5 Vendite Effettuate
            </h2>
          </div>
          <span className="text-xs text-muted-foreground">
            {recentSales.length} {recentSales.length === 1 ? "vendita" : "vendite"}
          </span>
        </div>

        {recentSales.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-8">
            Nessuna vendita registrata finora
          </p>
        ) : (
          <div className="divide-y divide-border">
            {recentSales.map(sale => {
              const isOpen = expandedSaleId === sale.id;
              const pm = (sale.payment_method || "").toLowerCase();
              const isPos = pm === "pos" || pm === "carta";
              const isCash = pm === "contanti" || pm === "cash";

              return (
                <div key={sale.id}>
                  <button
                    type="button"
                    onClick={() => setExpandedSaleId(isOpen ? null : sale.id)}
                    className="w-full px-5 py-3.5 text-left hover:bg-muted/40 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-foreground">
                          Vendita #{sale.sale_number || "—"}
                        </span>
                        {isPos && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200">
                            <CreditCard className="w-3 h-3" /> Carta / POS
                          </span>
                        )}
                        {isCash && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
                            <Banknote className="w-3 h-3" /> Contanti
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {safeFormatDate(sale.closed_at || sale.created_date)} · {(sale.items || []).length} {(sale.items || []).length === 1 ? "articolo" : "articoli"}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-extrabold text-base tabular-nums text-foreground">
                        €{(Number(sale.total) || 0).toFixed(2)}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-4 pt-2 bg-muted/20 border-t border-border/60 space-y-1.5">
                      {(sale.items || []).map((it, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs sm:text-sm">
                          <span className="text-foreground truncate pr-3">
                            <strong className="mr-1.5">{it.quantity}×</strong>
                            {it.description}
                          </span>
                          <span className="font-semibold tabular-nums shrink-0">
                            €{(Number(it.total) || 0).toFixed(2)}
                          </span>
                        </div>
                      ))}
                      {Number(sale.discount) > 0 && (
                        <div className="flex justify-between text-xs text-emerald-700 pt-1 border-t border-border/60">
                          <span>Sconto applicato</span>
                          <span>−€{Number(sale.discount).toFixed(2)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODALE CONFERMA STORNO */}
      {showStornoModal && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4"
          onClick={() => !closingMethod && setShowStornoModal(false)}
        >
          <div
            className="bg-card w-full sm:max-w-md rounded-2xl border border-border shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/25 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-foreground leading-tight">Conferma Storno / Reso</h3>
                  <p className="text-xs text-muted-foreground">I prodotti rientreranno subito in magazzino</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !closingMethod && setShowStornoModal(false)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Pezzi ricaricati in giacenza:</span>
                  <span className="font-extrabold text-emerald-600">+{cartPieces} pz</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-600" /> NEC ricaricato:
                  </span>
                  <span className="font-extrabold text-amber-700 dark:text-amber-400">+{cartNecTotal.toFixed(3)} kg</span>
                </div>
                <div className="flex justify-between border-t border-amber-500/25 pt-1.5">
                  <span className="font-semibold">Totale Stornato:</span>
                  <span className="font-black text-base">€{total.toFixed(2)}</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs">Motivo dello storno</Label>
                  <Select value={returnReason} onValueChange={setReturnReason}>
                    <SelectTrigger className="rounded-xl h-10 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RETURN_REASONS.map(r => (
                        <SelectItem key={r} value={r}>{r}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Rif. Scontrino / Cliente (opzionale)</Label>
                  <Input
                    value={returnReference}
                    onChange={e => setReturnReference(e.target.value)}
                    placeholder="es. Scontrino #03 o nome cliente"
                    className="rounded-xl h-10 bg-background"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Note aggiuntive (opzionale)</Label>
                  <Input
                    value={returnNotes}
                    onChange={e => setReturnNotes(e.target.value)}
                    placeholder="Eventuali dettagli sul reso..."
                    className="rounded-xl h-10 bg-background"
                  />
                </div>
              </div>

              <div className="flex gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={Boolean(closingMethod)}
                  onClick={() => setShowStornoModal(false)}
                  className="flex-1 h-12 rounded-xl font-semibold"
                >
                  Annulla
                </Button>
                <Button
                  type="button"
                  disabled={Boolean(closingMethod)}
                  onClick={handleConfirmStorno}
                  className="flex-[2] h-12 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold shadow-lg"
                >
                  {closingMethod === "storno" ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4 mr-1.5" />
                      Conferma Storno
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
