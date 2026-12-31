import { useEffect, useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import {
  ShoppingCart, Plus, Minus, Trash2, Search, XCircle,
  Calendar, RotateCcw, Flame, CreditCard, Banknote, Receipt, Barcode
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
  const [cart, setCart] = useState([]);
  const [barcode, setBarcode] = useState("");
  const [discount, setDiscount] = useState(0);
  const [closingMethod, setClosingMethod] = useState(null); // null | "contanti" | "pos"
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef(null);

  // Storno / Reso Merce state
  const [returnSearch, setReturnSearch] = useState("");
  const [showReturnSuggestions, setShowReturnSuggestions] = useState(false);
  const [returnCart, setReturnCart] = useState([]);
  const [returnReason, setReturnReason] = useState("Prodotto non utilizzato");
  const [returnReference, setReturnReference] = useState("");
  const [returnNotes, setReturnNotes] = useState("");
  const [savingReturn, setSavingReturn] = useState(false);
  const returnInputRef = useRef(null);

  const loadArticles = async () => {
    const arts = await base44.entities.Article.list("-updated_date", 5000);
    setArticles(arts);
    const map = new Map();
    arts.forEach(a => { if (a.barcode) map.set(a.barcode, a); });
    setArticleMap(map);
    return arts;
  };

  useEffect(() => {
    loadArticles();
  }, []);

  const addToCart = (article) => {
    if ((article.quantity || 0) <= 0) {
      toast.error("Articolo non disponibile in magazzino");
      return;
    }
    playBeep();
    setCart(prev => {
      const existing = prev.find(i => i.article_id === article.id);
      if (existing) {
        if (existing.quantity >= article.quantity) {
          toast.error("Quantità massima raggiunta");
          return prev;
        }
        return prev.map(i =>
          i.article_id === article.id
            ? { ...i, quantity: i.quantity + 1, total: (i.quantity + 1) * i.unit_price }
            : i
        );
      }
      return [...prev, {
        article_id: article.id,
        barcode: article.barcode,
        description: article.description || article.name,
        category: article.category || "",
        quantity: 1,
        unit_price: article.sale_price || article.price || 0,
        vat_rate: article.vat_rate || 22,
        total: article.sale_price || article.price || 0,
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
    const catalogArt = articles.find(a => a.id === articleId);
    setCart(prev =>
      prev.map(i => {
        if (i.article_id !== articleId) return i;
        const newQty = i.quantity + delta;
        if (newQty <= 0) return null;
        if (delta > 0 && catalogArt && newQty > (Number(catalogArt.quantity) || 0)) {
          toast.error("Quantità massima in magazzino raggiunta");
          return i;
        }
        return { ...i, quantity: newQty, total: newQty * i.unit_price };
      }).filter(Boolean)
    );
  };

  const removeItem = (articleId) => {
    setCart(prev => prev.filter(i => i.article_id !== articleId));
  };

  const cartPieces = cart.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  const subtotal = cart.reduce((sum, i) => sum + i.total, 0);
  const rawVatTotal = cart.reduce((sum, i) => sum + (i.total * (i.vat_rate / 100) / (1 + i.vat_rate / 100)), 0);
  const rawTotal = subtotal;

  const total = Math.max(0, rawTotal - (discount || 0));
  const vatTotal = rawTotal > 0 ? rawVatTotal * (total / rawTotal) : 0;

  const closeSale = async (paymentMethod) => {
    if (cart.length === 0) {
      toast.error("Il carrello è vuoto");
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

      for (const item of cart) {
        const article = articles.find(a => a.id === item.article_id);
        if (article) {
          await base44.entities.Article.update(article.id, {
            quantity: Math.max(0, (Number(article.quantity) || 0) - Number(item.quantity)),
          });
        }
      }

      await loadArticles();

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

  // ── LOGICA STORNO / RESO MERCE ──────────────────────────────────────────
  const addToReturnCart = (article) => {
    playBeep();
    const unitPrice = Number(article.sale_price ?? article.price ?? 0) || 0;
    const necKg = Number(article.nec_kg) || 0;
    setReturnCart(prev => {
      const existing = prev.find(i => i.article_id === article.id);
      if (existing) {
        const newQty = existing.quantity + 1;
        return prev.map(i =>
          i.article_id === article.id
            ? {
                ...i,
                quantity: newQty,
                total: newQty * i.unit_price,
                nec_total: newQty * i.nec_kg,
              }
            : i
        );
      }
      return [
        ...prev,
        {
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
        },
      ];
    });
  };

  const getReturnSuggestions = () => {
    const q = returnSearch.trim().toLowerCase();
    if (!q) return [];
    return articles.filter(a =>
      (a.description || a.name || "").toLowerCase().includes(q) ||
      (a.barcode || "").toLowerCase().includes(q) ||
      (a.category || "").toLowerCase().includes(q)
    ).slice(0, 8);
  };

  const handleReturnScan = (e) => {
    e.preventDefault();
    const code = returnSearch.trim();
    if (!code) return;

    const article = articleMap.get(code) || articles.find(a => a.barcode === code);
    if (article) {
      addToReturnCart(article);
      setReturnSearch("");
      setShowReturnSuggestions(false);
      toast.success(`${article.description || article.name} aggiunto allo storno`);
    } else {
      const matches = getReturnSuggestions();
      if (matches.length > 0) {
        addToReturnCart(matches[0]);
        setReturnSearch("");
        setShowReturnSuggestions(false);
        toast.success(`${matches[0].description || matches[0].name} aggiunto allo storno`);
      } else {
        toast.error("Articolo da stornare non trovato");
      }
    }
    returnInputRef.current?.focus();
  };

  const updateReturnQty = (articleId, delta) => {
    setReturnCart(prev =>
      prev.map(i => {
        if (i.article_id !== articleId) return i;
        const newQty = i.quantity + delta;
        if (newQty <= 0) return null;
        return {
          ...i,
          quantity: newQty,
          total: newQty * i.unit_price,
          nec_total: newQty * i.nec_kg,
        };
      }).filter(Boolean)
    );
  };

  const updateReturnPrice = (articleId, rawVal) => {
    const price = Math.max(0, parseFloat(rawVal) || 0);
    setReturnCart(prev =>
      prev.map(i =>
        i.article_id === articleId
          ? { ...i, unit_price: price, total: i.quantity * price }
          : i
      )
    );
  };

  const removeReturnItem = (articleId) => {
    setReturnCart(prev => prev.filter(i => i.article_id !== articleId));
  };

  const returnTotal = returnCart.reduce((sum, i) => sum + (Number(i.total) || 0), 0);
  const returnPieces = returnCart.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  const returnNecTotal = returnCart.reduce((sum, i) => sum + ((Number(i.nec_kg) || 0) * (Number(i.quantity) || 0)), 0);

  const confirmReturn = async () => {
    if (returnCart.length === 0) {
      toast.error("Aggiungi almeno un articolo da stornare");
      return;
    }
    setSavingReturn(true);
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
      for (const item of returnCart) {
        const art = latestArticles.find(a => a.id === item.article_id || (item.barcode && a.barcode === item.barcode));
        if (art) {
          await base44.entities.Article.update(art.id, {
            quantity: (Number(art.quantity) || 0) + (Number(item.quantity) || 0),
          });
        }
      }

      await base44.entities.Return.create({
        return_number: nextNum,
        returned_at: new Date().toISOString(),
        items: returnCart,
        total: returnTotal,
        pieces_total: returnPieces,
        nec_total: returnNecTotal,
        reason: returnReason,
        reference: returnReference.trim(),
        notes: returnNotes.trim(),
      });

      await loadArticles();

      toast.success(
        `Storno #${nextNum} registrato! Ricaricati +${returnPieces} pz (+${returnNecTotal.toFixed(3)} kg NEC) in magazzino.`
      );

      setReturnCart([]);
      setReturnReason("Prodotto non utilizzato");
      setReturnReference("");
      setReturnNotes("");
      setReturnSearch("");
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la registrazione dello storno");
    } finally {
      setSavingReturn(false);
    }
  };

  const getSuggestions = () => {
    const q = barcode.trim().toLowerCase();
    if (!q) return [];
    return articles.filter(a =>
      (a.description || a.name || "").toLowerCase().includes(q) ||
      (a.barcode || "").toLowerCase().includes(q) ||
      (a.category || "").toLowerCase().includes(q)
    ).slice(0, 8);
  };

  const suggestions = getSuggestions();
  const returnSuggestions = getReturnSuggestions();
  const availableCount = articles.filter(a => (Number(a.quantity) || 0) > 0).length;

  return (
    <div className="space-y-5 pb-24 md:pb-6">
      {/* HEADER ACCOGLIENTE */}
      <div className="bg-gradient-to-r from-card via-card to-amber-50/70 dark:to-amber-950/20 rounded-2xl border border-border px-4 sm:px-5 py-3.5 shadow-sm flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <img
            src="/logo.png?v=2"
            alt="Apollo Events"
            className="w-11 h-11 rounded-full object-contain drop-shadow-sm shrink-0"
          />
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2 leading-tight">
              Vendita a Banco
            </h1>
            <p className="text-xs text-muted-foreground">
              Cassa rapida · Scarico automatico magazzino e NEC
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium bg-background border border-border px-3 py-1.5 rounded-full text-muted-foreground flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-secondary" />
            <span className="capitalize">{format(new Date(), "EEEE d MMMM yyyy", { locale: it })}</span>
          </span>
          <span className="text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-full">
            {availableCount} articoli pronti
          </span>
        </div>
      </div>

      {/* GRIGLIA BILANCIATA: SCANSIONE + STORNO A SINISTRA (5 col), SCONTRINO GRANDE A DESTRA (7 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* COLONNA SINISTRA: AGGIUNGI PRODOTTI + RIQUADRO STORNO */}
        <div className="lg:col-span-5 space-y-5">
          {/* CARD SCANSIONE VENDITA */}
          <div className="bg-card rounded-2xl border border-border shadow-sm p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-secondary/15 text-secondary flex items-center justify-center">
                <Barcode className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-sm text-foreground leading-tight">Aggiungi Prodotto</h2>
                <p className="text-[11px] text-muted-foreground">Scansiona il codice a barre o cerca per nome</p>
              </div>
            </div>

            <form onSubmit={handleBarcodeScan} className="flex gap-2 relative">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  ref={inputRef}
                  value={barcode}
                  onChange={e => {
                    setBarcode(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                  placeholder="Codice a barre o nome articolo..."
                  className="pl-10 h-12 rounded-xl text-base bg-background shadow-sm"
                  autoFocus
                />

                {/* AUTOCOMPLETE DROPDOWN VENDITA */}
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
                              className={cn(
                                "px-4 py-3 hover:bg-muted cursor-pointer flex items-center justify-between gap-2 border-b border-border/50 last:border-0",
                                qty <= 0 && "opacity-60"
                              )}
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-sm truncate">{art.description || art.name}</p>
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap text-xs text-muted-foreground">
                                  {art.category && (
                                    <span className={cn("text-[10px] font-bold px-1.5 py-0.2 rounded-full", CATEGORY_COLORS[art.category] || "bg-muted")}>
                                      {art.category}
                                    </span>
                                  )}
                                  {art.barcode && <span className="font-mono">{art.barcode}</span>}
                                  <span className={cn("font-semibold", qty > 0 ? "text-emerald-600" : "text-destructive")}>
                                    · Giac: {qty} pz
                                  </span>
                                </div>
                              </div>
                              <span className="font-extrabold text-base shrink-0">€{(art.sale_price || art.price || 0).toFixed(2)}</span>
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
              <Button type="submit" className="h-12 px-5 rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold shadow-sm shrink-0">
                <Plus className="w-4 h-4 mr-1" /> Aggiungi
              </Button>
            </form>
          </div>

          {/* ── RIQUADRO STORNO / RESO MERCE ──────────────────────────────── */}
          <div className="rounded-2xl border-2 border-amber-500/35 bg-amber-50/40 dark:bg-amber-950/15 shadow-sm overflow-visible">
            <div className="px-4 py-3 border-b border-amber-500/20 bg-amber-500/10 rounded-t-2xl flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-extrabold text-sm text-foreground leading-tight">
                    Storno / Reso Merce
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Rientro prodotto con ricarica giacenza e NEC
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 flex items-center gap-1">
                <Flame className="w-3 h-3" /> +Giacenza &amp; +NEC
              </span>
            </div>

            <div className="p-4 space-y-3">
              <form onSubmit={handleReturnScan} className="flex gap-2 relative">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    ref={returnInputRef}
                    value={returnSearch}
                    onChange={e => {
                      setReturnSearch(e.target.value);
                      setShowReturnSuggestions(true);
                    }}
                    onFocus={() => setShowReturnSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowReturnSuggestions(false), 200)}
                    placeholder="Scansiona o cerca prodotto da stornare..."
                    className="pl-9 h-11 rounded-xl bg-background"
                  />

                  {showReturnSuggestions && returnSearch.trim() !== "" && (
                    <div className="absolute top-full left-0 right-0 mt-1.5 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
                      {returnSuggestions.length > 0 ? (
                        <div className="max-h-60 overflow-y-auto">
                          {returnSuggestions.map(art => (
                            <div
                              key={art.id}
                              onClick={() => {
                                addToReturnCart(art);
                                setReturnSearch("");
                                setShowReturnSuggestions(false);
                                returnInputRef.current?.focus();
                              }}
                              className="px-3.5 py-2.5 hover:bg-muted cursor-pointer flex items-center justify-between gap-2 border-b border-border/50 last:border-0"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-sm truncate">{art.description || art.name}</p>
                                <p className="text-xs text-muted-foreground">
                                  {art.category ? `${art.category} · ` : ""}
                                  {art.barcode ? `${art.barcode} · ` : ""}
                                  Giac: {art.quantity || 0}pz · NEC: {(Number(art.nec_kg) || 0).toFixed(3)}kg
                                </p>
                              </div>
                              <span className="font-bold text-sm shrink-0">€{(art.sale_price || art.price || 0).toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-3 text-center text-xs text-muted-foreground">
                          Nessun articolo trovato per &ldquo;{returnSearch}&rdquo;
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  className="h-11 px-3.5 rounded-xl border-amber-500/50 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 font-bold shrink-0"
                >
                  <Plus className="w-4 h-4 mr-1" /> Storna
                </Button>
              </form>

              {returnCart.length === 0 ? (
                <p className="text-xs text-center text-muted-foreground py-3 border border-dashed border-amber-500/30 rounded-xl bg-background/60">
                  Scansiona o seleziona un prodotto rientrato per ricaricarlo in magazzino e nel NEC.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                    {returnCart.map(item => (
                      <div key={item.article_id} className="bg-background rounded-xl border border-amber-500/30 p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm leading-tight">{item.description}</p>
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              {item.category && <span className="font-semibold text-amber-700 dark:text-amber-400 mr-1.5">{item.category}</span>}
                              {item.barcode && <span className="font-mono mr-1.5">{item.barcode}</span>}
                              <span>· NEC: +{(item.nec_kg * item.quantity).toFixed(3)} kg</span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeReturnItem(item.article_id)}
                            className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive shrink-0"
                            title="Rimuovi dallo storno"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateReturnQty(item.article_id, -1)}
                              className="w-7 h-7 rounded-lg bg-muted hover:bg-muted/80 flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-bold text-sm w-8 text-center">+{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateReturnQty(item.article_id, 1)}
                              className="w-7 h-7 rounded-lg bg-muted hover:bg-muted/80 flex items-center justify-center"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-xs text-muted-foreground">€</span>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.unit_price}
                              onChange={e => updateReturnPrice(item.article_id, e.target.value)}
                              className="w-20 h-8 text-right rounded-lg text-xs font-mono"
                            />
                          </div>

                          <span className="font-bold text-sm text-amber-800 dark:text-amber-300">
                            €{(Number(item.total) || 0).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Motivo storno</Label>
                      <Select value={returnReason} onValueChange={setReturnReason}>
                        <SelectTrigger className="h-9 rounded-xl bg-background text-xs">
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
                      <Label className="text-[11px] text-muted-foreground">Rif. Scontrino / Cliente</Label>
                      <Input
                        value={returnReference}
                        onChange={e => setReturnReference(e.target.value)}
                        placeholder="Opzionale"
                        className="h-9 rounded-xl bg-background text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Note (opzionale)</Label>
                      <Input
                        value={returnNotes}
                        onChange={e => setReturnNotes(e.target.value)}
                        placeholder="Dettagli sul rientro..."
                        className="h-9 rounded-xl bg-background text-xs"
                      />
                    </div>
                  </div>

                  <div className="bg-background rounded-xl border border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      <span>Ricarica: <strong className="text-emerald-600">+{returnPieces} pz</strong></span>
                      <span>NEC: <strong className="text-amber-700 dark:text-amber-400">+{returnNecTotal.toFixed(3)} kg</strong></span>
                    </div>
                    <span className="font-extrabold text-sm">
                      Storno: €{returnTotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={savingReturn}
                      onClick={() => setReturnCart([])}
                      className="rounded-xl h-11 text-xs font-semibold"
                    >
                      Svuota
                    </Button>
                    <Button
                      type="button"
                      disabled={savingReturn}
                      onClick={confirmReturn}
                      className="flex-1 h-11 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow text-xs sm:text-sm"
                    >
                      {savingReturn ? (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
                      ) : (
                        <>
                          <RotateCcw className="w-4 h-4 mr-1.5" />
                          Conferma Storno &amp; Ricarica
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* COLONNA DESTRA: SCONTRINO GRANDE, ACCOGLIENTE E INTUITIVO (7 COL) */}
        <div className="lg:col-span-7 bg-card rounded-2xl border-2 border-border shadow-xl overflow-hidden lg:sticky lg:top-20">
          {/* INTESTAZIONE SCONTRINO */}
          <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white px-5 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                <Receipt className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <h2 className="font-black text-xl uppercase tracking-wider leading-none">Scontrino</h2>
                <p className="text-xs text-slate-300 font-mono mt-1">
                  Cassa 01 · {format(new Date(), "dd/MM/yyyy HH:mm")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="bg-white/10 border border-white/15 rounded-xl px-3 py-1.5 text-right">
                <p className="text-[10px] uppercase tracking-wider text-slate-300 leading-none">Nel carrello</p>
                <p className="text-sm font-extrabold leading-tight mt-0.5">
                  {cart.length} {cart.length === 1 ? "voce" : "voci"} · {cartPieces} pz
                </p>
              </div>
            </div>
          </div>

          {/* ELENCO ARTICOLI SCONTRINO */}
          <div className="p-4 sm:p-5 min-h-[340px] max-h-[52vh] overflow-y-auto bg-gradient-to-b from-background/40 to-card">
            {cart.length === 0 ? (
              <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center px-6 py-10">
                <div className="w-16 h-16 rounded-2xl bg-muted/70 border border-border flex items-center justify-center mb-4">
                  <ShoppingCart className="w-8 h-8 text-muted-foreground/60" />
                </div>
                <p className="font-bold text-lg text-foreground">Scontrino pronto</p>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                  Scansiona un codice a barre o cerca un articolo a sinistra per aggiungerlo alla vendita.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {cart.map(item => (
                  <div
                    key={item.article_id}
                    className="rounded-xl border border-border bg-background p-3.5 sm:p-4 shadow-sm hover:border-secondary/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-base text-foreground leading-snug">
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
                        </div>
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
                          className="w-9 h-9 rounded-xl bg-muted hover:bg-destructive/15 hover:text-destructive flex items-center justify-center transition-colors font-bold"
                          aria-label="Diminuisci quantità"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-black text-lg w-10 text-center tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.article_id, 1)}
                          className="w-9 h-9 rounded-xl bg-muted hover:bg-secondary/20 hover:text-secondary flex items-center justify-center transition-colors font-bold"
                          aria-label="Aumenta quantità"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="text-right">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Subtotale riga</p>
                        <p className="font-black text-xl tabular-nums text-foreground">
                          €{Number(item.total).toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* RIEPILOGO TOTALI E PULSANTI PAGAMENTO (CONTANTI / CARTA POS) */}
          <div className="p-4 sm:p-5 bg-muted/35 border-t border-border space-y-4">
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

            {/* BOX TOTALE DA PAGARE */}
            <div className="bg-card rounded-2xl border-2 border-border px-5 py-4 flex items-center justify-between shadow-sm">
              <div>
                <span className="font-extrabold uppercase tracking-wider text-sm text-muted-foreground block">
                  Totale da Pagare
                </span>
                {discount > 0 && (
                  <span className="text-xs text-emerald-600 font-semibold">
                    Sconto applicato: −€{Number(discount).toFixed(2)}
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
      </div>
    </div>
  );
}
