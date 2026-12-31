import { useEffect, useMemo, useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import {
  ShoppingCart, Plus, Minus, Trash2, Search, XCircle,
  Calendar, RotateCcw, Flame, CreditCard, Banknote, Receipt, Barcode, Package, X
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

const QUICK_CATEGORIES = ["Tutte", "F2 5°C", "F2 5°D", "F2 5°E", "F3 4°"];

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
  const [quickCategory, setQuickCategory] = useState("Tutte");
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

    // Controlla giacenza prima di scaricare la vendita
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

      // Ricarica giacenze (e quindi automaticamente il NEC totale e per categoria)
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

      // Salva traccia completa dello storno (visibile in Storico -> Ricerca Avanzata)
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
  const availableCount = articles.filter(a => (Number(a.quantity) || 0) > 0).length;

  const quickArticles = useMemo(() => {
    const list = quickCategory === "Tutte"
      ? articles
      : articles.filter(a => a.category === quickCategory);
    return [...list]
      .sort((a, b) => (a.description || "").localeCompare(b.description || "", "it"))
      .slice(0, 30);
  }, [articles, quickCategory]);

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
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
              Vendita a Banco
            </h1>
            <p className="text-xs text-muted-foreground">
              Cassa rapida · Vendita Contanti / POS e Storno con aggiornamento automatico magazzino e NEC
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium bg-background border border-border px-3 py-1.5 rounded-full text-muted-foreground flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-secondary" />
            <span className="capitalize">{format(new Date(), "EEEE d MMMM yyyy", { locale: it })}</span>
          </span>
          <span className="text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 px-3 py-1.5 rounded-full">
            {availableCount} articoli disponibili
          </span>
        </div>
      </div>

      {/* GRIGLIA BILANCIATA: SCANSIONE + SELEZIONE RAPIDA A SINISTRA (5 COL), SCONTRINO GRANDE A DESTRA (7 COL) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* COLONNA SINISTRA: SCANSIONE + CATALOGO RAPIDO */}
        <div className="lg:col-span-5 space-y-4">
          {/* CARD SCANSIONE / RICERCA */}
          <div className="bg-card rounded-2xl border border-border shadow-sm p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-secondary/15 text-secondary flex items-center justify-center">
                <Barcode className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-sm text-foreground leading-tight">Scansiona o Cerca Prodotto</h2>
                <p className="text-[11px] text-muted-foreground">Valido sia per vendere che per stornare un reso</p>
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
                  placeholder="Codice a barre, nome o categoria..."
                  className="pl-10 h-12 rounded-xl text-base bg-background shadow-sm"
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
                                <p className="font-semibold text-sm truncate">{art.description || art.name}</p>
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

          {/* SELEZIONE RAPIDA ARTICOLI */}
          <div className="bg-card rounded-2xl border border-border shadow-sm p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-secondary" />
                <h2 className="font-bold text-sm text-foreground">Selezione Rapida</h2>
              </div>
              <span className="text-[11px] text-muted-foreground">Tocca per inserire</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_CATEGORIES.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setQuickCategory(cat)}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-semibold border transition-all",
                    quickCategory === cat
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-background text-muted-foreground border-border hover:bg-muted"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2 max-h-[42vh] overflow-y-auto pr-0.5">
              {quickArticles.length === 0 ? (
                <p className="col-span-full text-center text-xs text-muted-foreground py-6">
                  Nessun articolo in questa categoria
                </p>
              ) : (
                quickArticles.map(art => {
                  const qty = Number(art.quantity) || 0;
                  return (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => addToCart(art)}
                      className="text-left bg-background hover:bg-muted/70 border border-border hover:border-secondary/50 rounded-xl p-2.5 transition-all flex flex-col justify-between gap-1.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-1">
                        {art.category ? (
                          <span className={cn("text-[10px] font-bold px-1.5 py-0.5 rounded-full", CATEGORY_COLORS[art.category] || "bg-muted text-muted-foreground")}>
                            {art.category}
                          </span>
                        ) : <span />}
                        <span className={cn("text-[11px] font-bold", qty > 0 ? "text-emerald-600" : "text-amber-600")}>
                          {qty} pz
                        </span>
                      </div>
                      <p className="font-semibold text-xs text-foreground line-clamp-2 leading-snug">
                        {art.description || art.name}
                      </p>
                      <p className="font-extrabold text-sm text-foreground">
                        €{(Number(art.sale_price ?? art.price) || 0).toFixed(2)}
                      </p>
                    </button>
                  );
                })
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
          <div className="p-4 sm:p-5 min-h-[340px] max-h-[50vh] overflow-y-auto bg-gradient-to-b from-background/40 to-card">
            {cart.length === 0 ? (
              <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center px-6 py-10">
                <div className="w-16 h-16 rounded-2xl bg-muted/70 border border-border flex items-center justify-center mb-4">
                  <ShoppingCart className="w-8 h-8 text-muted-foreground/60" />
                </div>
                <p className="font-bold text-lg text-foreground">Scontrino pronto</p>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                  Scansiona un codice a barre o tocca un articolo a sinistra. Poi scegli <strong>Contanti</strong>, <strong>Carta / POS</strong> oppure <strong>Storno</strong>.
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
                        "rounded-xl border bg-background p-3.5 sm:p-4 shadow-sm transition-colors",
                        exceedsStock ? "border-amber-400/70 bg-amber-50/30 dark:bg-amber-950/10" : "border-border hover:border-secondary/40"
                      )}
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
                  );
                })}
              </div>
            )}
          </div>

          {/* RIEPILOGO TOTALI E PULSANTI (CONTANTI · CARTA/POS · STORNO) */}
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
              {/* Riepilogo ricarica */}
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

              {/* Campi opzionali */}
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
