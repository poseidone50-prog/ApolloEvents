import { useEffect, useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import {
  ShoppingCart, Plus, Minus, Trash2, Check, Search, XCircle,
  Calendar, RotateCcw, Flame
} from "lucide-react";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

const RETURN_REASONS = [
  "Prodotto non utilizzato",
  "Cambio articolo",
  "Reso da cliente",
  "Articolo difettoso",
  "Errore battitura",
  "Altro",
];

const playBeep = () => {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 800; // 800Hz beep
    gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime); // Low volume
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.1); // 100ms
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
  const [closing, setClosing] = useState(false);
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

    // O(1) Lookup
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
        return { ...i, quantity: newQty, total: newQty * i.unit_price };
      }).filter(Boolean)
    );
  };

  const removeItem = (articleId) => {
    setCart(prev => prev.filter(i => i.article_id !== articleId));
  };

  const subtotal = cart.reduce((sum, i) => sum + i.total, 0);
  const rawVatTotal = cart.reduce((sum, i) => sum + (i.total * (i.vat_rate / 100) / (1 + i.vat_rate / 100)), 0);
  const rawTotal = subtotal;

  const total = Math.max(0, rawTotal - (discount || 0));
  const vatTotal = rawTotal > 0 ? rawVatTotal * (total / rawTotal) : 0;

  const closeSale = async () => {
    if (cart.length === 0) {
      toast.error("Il carrello è vuoto");
      return;
    }
    setClosing(true);

    try {
      const existingSales = await base44.entities.Sale.list("-created_date", 5000);
      const todayStr = format(new Date(), "dd/MM/yyyy");

      const todaysSales = existingSales.filter(s => {
        if (!s.closed_at && !s.created_date) return false;
        return format(new Date(s.closed_at || s.created_date), "dd/MM/yyyy") === todayStr;
      });

      const dailyCount = todaysSales.length + 1;
      const dailyCountFormatted = dailyCount.toString().padStart(2, '0');
      const nextNum = `${dailyCountFormatted} del ${todayStr}`;

      await base44.entities.Sale.create({
        sale_number: nextNum,
        items: cart,
        subtotal: rawTotal,
        discount: discount,
        vat_total: vatTotal,
        total,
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
      toast.success(`Vendita #${nextNum} completata!`);
      inputRef.current?.focus();
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la chiusura della vendita");
    } finally {
      setClosing(false);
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

      // Ricarica giacenze (e quindi automaticamente il NEC totale e per categoria)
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
      (a.barcode || "").toLowerCase().includes(q)
    ).slice(0, 8);
  };

  const suggestions = getSuggestions();
  const returnSuggestions = getReturnSuggestions();

  return (
    <div className="space-y-4 pb-24 md:pb-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
          <ShoppingCart className="w-6 h-6 text-secondary" />
          Vendita a Banco
        </h1>
        <span className="text-sm text-muted-foreground flex items-center gap-1">
          <Calendar className="w-4 h-4" />
          {format(new Date(), "dd/MM/yyyy", { locale: it })}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: SCAN VENDITA + RIQUADRO STORNO / RESO MERCE */}
        <div className="lg:col-span-7 space-y-5">
          {/* BARRA SCANSIONE VENDITA */}
          <form onSubmit={handleBarcodeScan} className="flex gap-2 relative">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                ref={inputRef}
                value={barcode}
                onChange={e => {
                  setBarcode(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
                placeholder="Scansiona codice a barre o cerca per nome..."
                className="pl-10 h-14 rounded-xl text-lg shadow-sm"
                autoFocus
              />

              {/* AUTOCOMPLETE DROPDOWN VENDITA */}
              {showSuggestions && barcode.trim() !== "" && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
                  {suggestions.length > 0 ? (
                    <div className="max-h-64 overflow-y-auto">
                      {suggestions.map(art => (
                        <div
                          key={art.id}
                          onClick={() => {
                            addToCart(art);
                            setBarcode("");
                            setShowSuggestions(false);
                            inputRef.current?.focus();
                          }}
                          className="px-4 py-3 hover:bg-muted cursor-pointer flex items-center justify-between border-b border-border/50 last:border-0"
                        >
                          <div>
                            <p className="font-semibold text-sm">{art.description || art.name}</p>
                            <p className="text-xs text-muted-foreground">{art.barcode} · Giac: {art.quantity || 0}pz</p>
                          </div>
                          <span className="font-bold">€{(art.sale_price || art.price || 0).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 text-center text-sm text-muted-foreground">
                      Nessun articolo trovato per &ldquo;{barcode}&rdquo;
                    </div>
                  )}
                </div>
              )}
            </div>
            <Button type="submit" className="h-14 px-6 sm:px-8 rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground text-base sm:text-lg shadow-sm font-bold">
              Aggiungi
            </Button>
          </form>

          {/* ── RIQUADRO STORNO / RESO MERCE ──────────────────────────────── */}
          <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/15 shadow-sm overflow-visible">
            <div className="px-4 py-3 border-b border-amber-500/25 bg-amber-500/10 rounded-t-2xl flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-extrabold text-sm sm:text-base text-foreground leading-tight">
                    Storno / Reso Merce
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Rientro articolo in magazzino con ricarica automatica di giacenza e NEC
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 flex items-center gap-1">
                <Flame className="w-3 h-3" /> +Giacenza &amp; +NEC
              </span>
            </div>

            <div className="p-4 space-y-3">
              {/* Ricerca / Scansione articolo da stornare */}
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
                    placeholder="Scansiona barcode o cerca prodotto da stornare..."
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
                  className="h-11 px-4 rounded-xl border-amber-500/50 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 font-bold shrink-0"
                >
                  <Plus className="w-4 h-4 mr-1" /> Storna
                </Button>
              </form>

              {/* Lista articoli nello storno */}
              {returnCart.length === 0 ? (
                <p className="text-xs text-center text-muted-foreground py-3 border border-dashed border-amber-500/30 rounded-xl bg-background/50">
                  Scansiona o seleziona un prodotto rientrato per ricaricarlo in magazzino (giacenza + NEC) e registrarlo nello storico resi.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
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
                            <span className="text-xs text-muted-foreground">Rimborso cad. €</span>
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

                  {/* Dettagli storno (Motivo, Rif, Note) */}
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
                      <Label className="text-[11px] text-muted-foreground">Rif. Scontrino / Cliente (opzionale)</Label>
                      <Input
                        value={returnReference}
                        onChange={e => setReturnReference(e.target.value)}
                        placeholder="es. Scontrino #03 o nome cliente"
                        className="h-9 rounded-xl bg-background text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-[11px] text-muted-foreground">Note (opzionale)</Label>
                      <Input
                        value={returnNotes}
                        onChange={e => setReturnNotes(e.target.value)}
                        placeholder="Dettagli aggiuntivi sul rientro..."
                        className="h-9 rounded-xl bg-background text-xs"
                      />
                    </div>
                  </div>

                  {/* Riepilogo e conferma storno */}
                  <div className="bg-background rounded-xl border border-amber-500/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      <span>Ricarica: <strong className="text-emerald-600">+{returnPieces} pz</strong></span>
                      <span>NEC: <strong className="text-amber-700 dark:text-amber-400">+{returnNecTotal.toFixed(3)} kg</strong></span>
                    </div>
                    <span className="font-extrabold text-sm">
                      Totale Storno: €{returnTotal.toFixed(2)}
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
                      className="flex-1 h-11 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shadow"
                    >
                      {savingReturn ? (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
                      ) : (
                        <>
                          <RotateCcw className="w-4 h-4 mr-1.5" />
                          Conferma Storno &amp; Ricarica Magazzino
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: RECEIPT */}
        <div className="lg:col-span-5 bg-card rounded-2xl border border-border shadow-md overflow-hidden lg:sticky lg:top-20">
          <div className="bg-muted p-4 border-b border-border text-center">
            <h2 className="font-black text-xl uppercase tracking-wider text-card-foreground">Scontrino</h2>
            <p className="text-xs text-muted-foreground font-mono mt-1">Cassa 01 · {format(new Date(), "dd/MM/yy HH:mm")}</p>
          </div>

          <div className="p-4 min-h-[300px] max-h-[50vh] overflow-y-auto">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center opacity-50 py-12">
                <ShoppingCart className="w-12 h-12 mb-3 mx-auto" />
                <p>Nessun articolo<br/>nello scontrino</p>
              </div>
            ) : (
              <div className="space-y-4">
                {cart.map(item => (
                  <div key={item.article_id} className="group relative pr-8">
                    <div className="flex justify-between items-start font-mono text-sm border-b border-dotted border-border pb-2">
                      <div className="pr-4">
                        <p className="font-bold truncate max-w-[180px]" title={item.description}>{item.description}</p>
                        <p className="text-xs text-muted-foreground flex gap-3 mt-1 items-center">
                          <span>{item.quantity} x €{item.unit_price.toFixed(2)}</span>
                          <span className="flex items-center gap-1 bg-muted rounded-md px-1 py-0.5">
                            <button onClick={() => updateQuantity(item.article_id, -1)} className="hover:text-destructive"><Minus className="w-3 h-3"/></button>
                            <span>q.tà</span>
                            <button onClick={() => updateQuantity(item.article_id, 1)} className="hover:text-primary"><Plus className="w-3 h-3"/></button>
                          </span>
                        </p>
                      </div>
                      <span className="font-bold text-right pt-0.5">€{item.total.toFixed(2)}</span>
                    </div>
                    <button
                      onClick={() => removeItem(item.article_id)}
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-destructive/10 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* TOTAL & ACTIONS */}
          <div className="p-4 bg-muted/30 border-t border-border">
            <div className="flex justify-between items-center mb-3 font-mono text-sm">
              <span className="text-muted-foreground">SUBTOTALE LORDO</span>
              <span className="text-muted-foreground">€{rawTotal.toFixed(2)}</span>
            </div>

            <div className="flex justify-between items-center mb-3 font-mono text-sm">
              <span className="text-muted-foreground font-semibold">SCONTO (€)</span>
              <Input
                  type="number"
                  value={discount === 0 ? '' : discount}
                  onChange={e => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0.00"
                  min="0"
                  max={rawTotal}
                  step="0.5"
                  className="w-24 h-8 text-right bg-background border-border shadow-inner font-mono text-sm"
              />
            </div>

            <div className="flex justify-between items-center mb-4 font-mono text-sm pt-2 border-t border-dashed border-border/50">
              <span className="text-muted-foreground">IVA COMPRESA RAPPORTATA</span>
              <span className="text-muted-foreground">€{vatTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between items-end mb-6">
              <span className="font-bold uppercase text-xl">Totale</span>
              <span className="font-black text-4xl">€{total.toFixed(2)}</span>
            </div>

            <div className="flex gap-3">
               <Button
                variant="outline"
                disabled={cart.length === 0}
                className="flex-1 h-14 rounded-xl text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive font-bold"
                onClick={() => {
                  if (window.confirm("Svuotare lo scontrino?")) setCart([]);
                }}
              >
                <XCircle className="w-5 h-5 mr-2" />
                Annulla
              </Button>
              <Button
                onClick={closeSale}
                disabled={cart.length === 0 || closing}
                className="flex-[2] h-14 rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground text-lg font-black shadow-lg"
              >
                {closing ? (
                  <div className="w-5 h-5 border-2 border-secondary-foreground/30 border-t-secondary-foreground rounded-full animate-spin mx-auto" />
                ) : (
                  <>
                    <Check className="w-6 h-6 mr-2" />
                    PAGA
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
