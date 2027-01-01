import { useEffect, useMemo, useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import {
  ShoppingCart, Plus, Minus, Trash2, Search, XCircle,
  RotateCcw, Flame, CreditCard, Banknote, X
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
  const [closingMethod, setClosingMethod] = useState(null); // null | "contanti" | "pos" | "storno"
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef(null);

  // Modale di conferma Storno (dal tasto STORNO dentro lo scontrino)
  const [showStornoModal, setShowStornoModal] = useState(false);
  const [returnPaymentMethod, setReturnPaymentMethod] = useState("contanti"); // "contanti" | "pos"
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

  useEffect(() => {
    loadArticles();
  }, []);

  const articleById = useMemo(() => {
    const m = new Map();
    for (const a of articles) {
      if (a.id) m.set(a.id, a);
    }
    return m;
  }, [articles]);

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

  const effectiveDiscount = Math.min(rawTotal, Math.max(0, Number(discount) || 0));
  const total = Math.max(0, rawTotal - effectiveDiscount);
  const vatTotal = rawTotal > 0 ? rawVatTotal * (total / rawTotal) : 0;

  // ── VENDITA (CONTANTI / CARTA POS) ──────────────────────────────────────
  const closeSale = async (paymentMethod) => {
    if (cart.length === 0) {
      toast.error("Lo scontrino è vuoto");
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
        discount: effectiveDiscount,
        vat_total: vatTotal,
        total,
        payment_method: paymentMethod, // "contanti" | "pos"
        status: "closed",
        closed_at: new Date().toISOString(),
      });

      const latestArticles = await base44.entities.Article.list("-updated_date", 5000);
      let wentNegativeCount = 0;
      for (const item of cart) {
        const article = latestArticles.find(a => a.id === item.article_id);
        if (article) {
          const newQty = (Number(article.quantity) || 0) - Number(item.quantity);
          if (newQty < 0) wentNegativeCount += 1;
          await base44.entities.Article.update(article.id, {
            quantity: newQty,
          });
        }
      }

      await loadArticles();

      setCart([]);
      setDiscount(0);
      const methodLabel = paymentMethod === "pos" ? "Carta / POS" : "Contanti";
      const discountNote = effectiveDiscount > 0 ? ` · Sconto −€${effectiveDiscount.toFixed(2)}` : "";
      if (wentNegativeCount > 0) {
        toast.success(
          `Vendita #${nextNum} registrata (${methodLabel}${discountNote})! ${wentNegativeCount} ${wentNegativeCount === 1 ? "articolo scaricato sottoscorta" : "articoli scaricati sottoscorta"}.`
        );
      } else {
        toast.success(`Vendita #${nextNum} registrata (${methodLabel}${discountNote})!`);
      }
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
        discount: effectiveDiscount,
        total: total,
        pieces_total: cartPieces,
        nec_total: cartNecTotal,
        payment_method: returnPaymentMethod, // "contanti" | "pos"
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
      setReturnPaymentMethod("contanti");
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
    <div className="max-w-4xl mx-auto h-[calc(100dvh-9.5rem)] md:h-[calc(100dvh-6.75rem)] min-h-[460px] flex flex-col">
      {/* SCONTRINO GRANDE CENTRATO, INTERAMENTE VISIBILE A SCHERMO INTERO */}
      <div className="flex-1 min-h-0 bg-card rounded-2xl border-2 border-border shadow-xl flex flex-col overflow-visible">
        {/* INTESTAZIONE UNICA SCONTRINO */}
        <div className="shrink-0 bg-gradient-to-r from-slate-900 to-slate-800 text-white px-4 sm:px-5 py-3 rounded-t-[14px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png?v=2"
              alt="Apollo Events"
              className="w-9 h-9 rounded-full object-contain shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-black text-lg sm:text-xl uppercase tracking-wider leading-none truncate">
                Vendita a Banco · Scontrino
              </h1>
              <p className="text-[11px] text-slate-300 font-mono mt-0.5 capitalize">
                {format(new Date(), "EEEE d MMMM yyyy · HH:mm", { locale: it })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="bg-white/10 border border-white/15 rounded-xl px-3 py-1 text-right">
              <span className="text-xs sm:text-sm font-extrabold">
                {cart.length} {cart.length === 1 ? "voce" : "voci"} · {cartPieces} pz
              </span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                disabled={Boolean(closingMethod)}
                onClick={() => {
                  if (window.confirm("Svuotare lo scontrino?")) {
                    setCart([]);
                    setDiscount(0);
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/35 border border-red-400/30 text-red-200 text-xs font-bold flex items-center gap-1 transition-colors"
                title="Svuota scontrino"
              >
                <XCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Svuota</span>
              </button>
            )}
          </div>
        </div>

        {/* SCANSIONE CODICE A BARRE INTEGRATA NELLO SCONTRINO */}
        <div className="shrink-0 px-4 sm:px-5 py-2.5 bg-muted/40 border-b border-border">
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
                placeholder="Scansiona codice a barre o cerca articolo per nome / categoria..."
                className="pl-10 h-11 rounded-xl text-sm sm:text-base bg-background shadow-sm"
                autoFocus
              />

              {showSuggestions && barcode.trim() !== "" && (
                <div className="absolute top-full left-0 right-0 mt-1.5 bg-card border border-border rounded-xl shadow-2xl z-50 overflow-hidden">
                  {suggestions.length > 0 ? (
                    <div className="max-h-64 overflow-y-auto">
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
                            className="px-4 py-2.5 hover:bg-muted cursor-pointer flex items-center justify-between gap-2 border-b border-border/50 last:border-0"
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
                                <span className={cn(
                                  "font-semibold",
                                  qty < 0 ? "text-red-600" : qty === 0 ? "text-orange-600" : qty < 3 ? "text-amber-600" : "text-emerald-600"
                                )}>
                                  · Giac: {qty} pz{qty < 0 ? " (sottoscorta)" : qty === 0 ? " (esaurito · scaricabile)" : qty < 3 ? " (scorta bassa)" : ""}
                                </span>
                              </div>
                            </div>
                            <span className="font-extrabold text-base shrink-0">€{(art.sale_price || art.price || 0).toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-3.5 text-center text-sm text-muted-foreground">
                      Nessun articolo trovato per &ldquo;{barcode}&rdquo;
                    </div>
                  )}
                </div>
              )}
            </div>
            <Button type="submit" className="h-11 px-4 sm:px-6 rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold shadow-sm shrink-0">
              <Plus className="w-4 h-4 sm:mr-1" />
              <span className="hidden sm:inline">Aggiungi</span>
            </Button>
          </form>
        </div>

        {/* ELENCO ARTICOLI (OCCUPA AUTOMATICAMENTE LO SPAZIO CENTRALE E SCORRE INTERNAMENTE) */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3 bg-gradient-to-b from-background/40 to-card">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4">
              <div className="w-14 h-14 rounded-2xl bg-muted/70 border border-border flex items-center justify-center mb-3">
                <ShoppingCart className="w-7 h-7 text-muted-foreground/60" />
              </div>
              <p className="font-bold text-base sm:text-lg text-foreground">Scontrino pronto</p>
              <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-md">
                Scansiona un codice a barre o cerca un articolo qui sopra, poi scegli <strong>Storno</strong>, <strong>Carta / POS</strong> oppure <strong>Contanti</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {cart.map(item => {
                const catArt = articleById.get(item.article_id);
                const currentStock = Number(catArt?.quantity) || 0;
                const exceedsStock = Boolean(catArt && (Number(item.quantity) || 0) > currentStock);

                return (
                  <div
                    key={item.article_id}
                    className={cn(
                      "rounded-xl border bg-background px-3.5 py-2.5 shadow-sm transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5",
                      exceedsStock ? "border-amber-400/70 bg-amber-50/30 dark:bg-amber-950/10" : "border-border hover:border-secondary/40"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-sm sm:text-base text-foreground leading-snug">
                        {item.description}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap text-xs text-muted-foreground">
                        {item.category && (
                          <span className={cn("text-[10px] font-bold px-2 py-0.2 rounded-full", CATEGORY_COLORS[item.category] || "bg-muted")}>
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
                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                          Giacenza attuale: {currentStock} pz — verrà scaricato comunque (nuova giacenza: {currentStock - (Number(item.quantity) || 0)} pz)
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.article_id, -1)}
                          className="w-8 h-8 rounded-lg bg-muted hover:bg-destructive/15 hover:text-destructive flex items-center justify-center transition-colors font-bold"
                          aria-label="Diminuisci quantità"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-black text-base w-8 text-center tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.article_id, 1)}
                          className="w-8 h-8 rounded-lg bg-muted hover:bg-secondary/20 hover:text-secondary flex items-center justify-center transition-colors font-bold"
                          aria-label="Aumenta quantità"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <span className="font-black text-lg tabular-nums text-foreground min-w-[76px] text-right">
                        €{Number(item.total).toFixed(2)}
                      </span>

                      <button
                        type="button"
                        onClick={() => removeItem(item.article_id)}
                        className="p-1.5 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                        title="Rimuovi dallo scontrino"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* FOOTER FISSO IN BASSO: TOTALI + TUTTI E 3 I TASTI SEMPRE VISIBILI */}
        <div className="shrink-0 px-4 sm:px-5 py-3 bg-muted/40 border-t border-border rounded-b-[14px] space-y-2.5">
          {/* Riga compatta: Subtotale · Sconto · IVA · TOTALE */}
          <div className="bg-card rounded-xl border border-border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
              <div>
                <span className="text-muted-foreground mr-1">Subtotale:</span>
                <span className="font-bold font-mono">€{rawTotal.toFixed(2)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground font-semibold">Sconto €</span>
                <Input
                  type="number"
                  value={discount === 0 ? "" : discount}
                  onChange={e => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0.00"
                  min="0"
                  max={rawTotal}
                  step="0.5"
                  className="w-20 h-7 text-right bg-background border-border font-mono text-xs sm:text-sm font-bold rounded-lg px-2"
                />
              </div>
              <div className="hidden sm:block">
                <span className="text-muted-foreground mr-1">IVA:</span>
                <span className="font-semibold font-mono">€{vatTotal.toFixed(2)}</span>
              </div>
              {cartNecTotal > 0 && (
                <div className="hidden md:block">
                  <span className="text-muted-foreground mr-1">NEC:</span>
                  <span className="font-semibold font-mono">{cartNecTotal.toFixed(3)} kg</span>
                </div>
              )}
            </div>

            <div className="flex items-baseline gap-2 ml-auto flex-wrap justify-end">
              {effectiveDiscount > 0 && (
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                  Sconto −€{effectiveDiscount.toFixed(2)}
                </span>
              )}
              <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Totale</span>
              <span className="font-black text-3xl sm:text-4xl tracking-tight tabular-nums text-foreground leading-none">
                €{total.toFixed(2)}
              </span>
            </div>
          </div>

          {/* TUTTI E 3 I PULSANTI AFFIANCATI E SUBITO VISIBILI: STORNO (SX) · CARTA/POS (CENTRO) · CONTANTI (DX) */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Button
              type="button"
              onClick={() => setShowStornoModal(true)}
              disabled={cart.length === 0 || Boolean(closingMethod)}
              className="h-13 sm:h-14 rounded-xl bg-amber-500 hover:bg-amber-600 text-white shadow-md flex items-center justify-center gap-2 transition-all px-2"
            >
              <RotateCcw className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
              <div className="text-left leading-tight">
                <span className="block font-black text-xs sm:text-base tracking-wide">STORNO</span>
                <span className="hidden sm:block text-[10px] font-medium text-amber-50">Ricarica +NEC</span>
              </div>
            </Button>

            <Button
              type="button"
              onClick={() => closeSale("pos")}
              disabled={cart.length === 0 || Boolean(closingMethod)}
              className="h-13 sm:h-14 rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-md flex items-center justify-center gap-2 transition-all px-2"
            >
              {closingMethod === "pos" ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <CreditCard className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
                  <div className="text-left leading-tight">
                    <span className="block font-black text-xs sm:text-base tracking-wide">CARTA / POS</span>
                    <span className="hidden sm:block text-[10px] font-medium text-blue-100">Scarica vendita</span>
                  </div>
                </>
              )}
            </Button>

            <Button
              type="button"
              onClick={() => closeSale("contanti")}
              disabled={cart.length === 0 || Boolean(closingMethod)}
              className="h-13 sm:h-14 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex items-center justify-center gap-2 transition-all px-2"
            >
              {closingMethod === "contanti" ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Banknote className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
                  <div className="text-left leading-tight">
                    <span className="block font-black text-xs sm:text-base tracking-wide">CONTANTI</span>
                    <span className="hidden sm:block text-[10px] font-medium text-emerald-100">Scarica vendita</span>
                  </div>
                </>
              )}
            </Button>
          </div>
        </div>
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
                  <h3 className="font-extrabold text-base text-foreground leading-tight">Confermi lo Storno dello Scontrino?</h3>
                  <p className="text-xs text-muted-foreground">I prodotti verranno ricaricati subito in magazzino e nel NEC</p>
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
                  <Label className="text-xs">Modalità rimborso / storno (per scala incassi)</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={returnPaymentMethod === "contanti" ? "default" : "outline"}
                      onClick={() => setReturnPaymentMethod("contanti")}
                      className={returnPaymentMethod === "contanti" ? "h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs" : "h-10 rounded-xl font-semibold text-xs"}
                    >
                      <Banknote className="w-4 h-4 mr-1.5" /> Contanti
                    </Button>
                    <Button
                      type="button"
                      variant={returnPaymentMethod === "pos" ? "default" : "outline"}
                      onClick={() => setReturnPaymentMethod("pos")}
                      className={returnPaymentMethod === "pos" ? "h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs" : "h-10 rounded-xl font-semibold text-xs"}
                    >
                      <CreditCard className="w-4 h-4 mr-1.5" /> Carta / POS
                    </Button>
                  </div>
                </div>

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
                      Sì, Conferma Storno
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
