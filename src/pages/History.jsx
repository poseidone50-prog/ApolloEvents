import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import {
  History as HistoryIcon, ShoppingCart, Truck, ChevronDown, ChevronUp,
  Trash2, Edit, ScrollText, Search, FileText, PackagePlus, Printer, Mail, FileDown,
  CreditCard, Banknote, Tag, AlertTriangle, Calendar, CalendarDays, CalendarRange,
  Landmark, X
} from "lucide-react";
import ContractEditModal from "../components/ContractEditModal";
import ContractEmailModal from "../components/ContractEmailModal";
import { generateContractColorPdf, buildContractEmailContent } from "../utils/contractPdf";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import SaleEditModal from "../components/SaleEditModal";
import PurchaseEditModal from "../components/PurchaseEditModal";
import DDTEditModal from "../components/DDTEditModal";
import ArticleForm from "../components/ArticleForm";
import AdvancedHistorySearch from "../components/AdvancedHistorySearch";
import {
  getSaleDiscount,
  getSaleSubtotal,
  extractContractPayments,
  computeFullRevenueMetrics,
  matchesDateParts,
  normalizePaymentMethod,
  formatPaymentMethodLabel,
  isLowStock,
} from "../utils/salesMetrics";
import { cn } from "@/lib/utils";

const LOGO = "/logo.png?v=2";
const years = Array.from({ length: 2036 - 2019 }, (_, i) => String(2020 + i));
const months = [
  { value: "1", label: "Gennaio" }, { value: "2", label: "Febbraio" },
  { value: "3", label: "Marzo" }, { value: "4", label: "Aprile" },
  { value: "5", label: "Maggio" }, { value: "6", label: "Giugno" },
  { value: "7", label: "Luglio" }, { value: "8", label: "Agosto" },
  { value: "9", label: "Settembre" }, { value: "10", label: "Ottobre" },
  { value: "11", label: "Novembre" }, { value: "12", label: "Dicembre" },
];

function safeFormatDate(dateStr, fmt = "dd/MM/yyyy") {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    return format(d, fmt, { locale: it });
  } catch {
    return String(dateStr);
  }
}

function DateFilters({ day, month, year, setDay, setMonth, setYear }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      <Input type="number" placeholder="Giorno" min={1} max={31} value={day} onChange={e => setDay(e.target.value)} className="rounded-xl" />
      <Select value={month} onValueChange={setMonth}>
        <SelectTrigger className="rounded-xl"><SelectValue placeholder="Mese" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Tutti i mesi</SelectItem>
          {months.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={year} onValueChange={setYear}>
        <SelectTrigger className="rounded-xl"><SelectValue placeholder="Anno" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Tutti gli anni</SelectItem>
          {years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function filterByDate(items, dateField, day, month, year) {
  return items.filter(item => {
    const d = new Date(item[dateField] || item.created_date);
    if (isNaN(d.getTime())) return true;
    if (day && String(d.getDate()) !== day) return false;
    if (month !== "all" && String(d.getMonth() + 1) !== month) return false;
    if (year !== "all" && String(d.getFullYear()) !== year) return false;
    return true;
  });
}

function SaleCard({ sale, onDelete, onEdit, onPrint }) {
  const [open, setOpen] = useState(false);
  const pm = (sale.payment_method || "").toLowerCase();
  const isPos = pm === "pos" || pm === "carta";
  const isCash = pm === "contanti" || pm === "cash";
  const saleTotal = Number(sale.total) || 0;
  const saleDiscount = getSaleDiscount(sale);
  const saleSubtotal = getSaleSubtotal(sale);
  const hasDiscount = saleDiscount > 0.009;

  return (
    <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full p-4 text-left">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold">Vendita #{sale.sale_number}</p>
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
              {hasDiscount && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                  <Tag className="w-2.5 h-2.5" /> Sconto −€{saleDiscount.toFixed(2)}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{safeFormatDate(sale.closed_at || sale.created_date, "dd/MM/yyyy HH:mm")} · {(sale.items || []).length} articoli</p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              {hasDiscount && (
                <span className="block text-[11px] text-muted-foreground line-through leading-none">
                  €{saleSubtotal.toFixed(2)}
                </span>
              )}
              <span className="font-bold text-foreground">€{saleTotal.toFixed(2)}</span>
            </div>
            {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
        </div>
      </button>
      {open && (
        <div className="border-t border-border px-4 py-3 space-y-2">
          {(sale.items || []).map((item, idx) => (
            <div key={idx} className="flex items-center justify-between text-sm">
              <div>
                <p className="font-medium">{item.description}</p>
                <p className="text-xs text-muted-foreground">{item.barcode} · {item.quantity}x €{(Number(item.unit_price) || 0).toFixed(2)}</p>
              </div>
              <span className="font-semibold">€{(Number(item.total) || 0).toFixed(2)}</span>
            </div>
          ))}
          {hasDiscount && (
            <>
              <div className="border-t border-border pt-2 flex justify-between text-sm">
                <span className="text-muted-foreground">Subtotale (lordo)</span>
                <span>€{saleSubtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-rose-600">
                <span>Sconto applicato</span>
                <span>−€{saleDiscount.toFixed(2)}</span>
              </div>
            </>
          )}
          <div className={cn("flex justify-between text-sm", !hasDiscount && "border-t border-border pt-2")}>
            <span className="text-muted-foreground">IVA</span><span>€{(Number(sale.vat_total) || 0).toFixed(2)}</span>
          </div>
          <div className="flex justify-between font-bold text-emerald-700 dark:text-emerald-400">
            <span>Totale Incassato</span><span>€{saleTotal.toFixed(2)}</span>
          </div>
          <div className="flex gap-2 pt-2 border-t border-border flex-wrap">
            {onPrint && (
              <Button variant="outline" size="sm" className="flex-1 bg-secondary/10 hover:bg-secondary/20 border-secondary/30 font-semibold" onClick={() => onPrint(sale)}>
                <Printer className="w-3 h-3 mr-1" /> Visualizza & Stampa
              </Button>
            )}
            <Button variant="outline" size="sm" className="flex-1" onClick={() => onEdit(sale)}>
              <Edit className="w-3 h-3 mr-1" /> Modifica
            </Button>
            <Button variant="destructive" size="sm" className="flex-1" onClick={() => onDelete(sale)}>
              <Trash2 className="w-3 h-3 mr-1" /> Elimina
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ReturnCard({ ret, onDelete, onPrint }) {
  const [open, setOpen] = useState(false);
  const totalPieces = (ret.items || []).reduce((s, i) => s + (Number(i.quantity) || 0), 0);
  const totalNec = Number(ret.nec_total ?? (ret.items || []).reduce((s, i) => s + ((Number(i.nec_kg) || 0) * (Number(i.quantity) || 0)), 0));
  const pm = (ret.payment_method || "").toLowerCase();
  const isPos = pm === "pos" || pm === "carta";
  const isCash = pm === "contanti" || pm === "cash";
  return (
    <div className="bg-card rounded-xl border border-orange-300/80 dark:border-orange-700/60 shadow-sm overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full p-4 text-left">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-semibold text-orange-800 dark:text-orange-300">
                Storno #{ret.return_number || "—"}
              </p>
              <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300">
                RESO / STORNO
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
              {ret.reason ? <span className="text-xs font-normal text-orange-700 dark:text-orange-400">· {ret.reason}</span> : null}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {safeFormatDate(ret.returned_at || ret.created_date, "dd/MM/yyyy HH:mm")} · +{totalPieces} pz · +{totalNec.toFixed(3)} kg NEC
              {ret.reference ? ` · Rif: ${ret.reference}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-bold text-orange-700 dark:text-orange-400">−€{(Number(ret.total) || 0).toFixed(2)}</span>
            {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
        </div>
      </button>
      {open && (
        <div className="border-t border-border px-4 py-3 space-y-2">
          {ret.reference && (
            <p className="text-xs text-muted-foreground"><span className="font-semibold">Riferimento:</span> {ret.reference}</p>
          )}
          {(ret.items || []).map((item, idx) => (
            <div key={idx} className="flex items-center justify-between text-sm">
              <div>
                <p className="font-medium">{item.description}</p>
                <p className="text-xs text-muted-foreground">
                  {item.category ? `${item.category} · ` : ""}
                  {item.barcode ? `${item.barcode} · ` : ""}
                  +{item.quantity}x €{(Number(item.unit_price) || 0).toFixed(2)}
                  {(Number(item.nec_kg) || 0) > 0 ? ` · +${((Number(item.nec_kg) || 0) * (Number(item.quantity) || 0)).toFixed(3)} kg NEC` : ""}
                </p>
              </div>
              <span className="font-semibold">€{(Number(item.total) || 0).toFixed(2)}</span>
            </div>
          ))}
          {ret.notes && <p className="text-xs text-muted-foreground border-t border-border pt-2">{ret.notes}</p>}
          <div className="border-t border-border pt-2 flex justify-between text-xs text-muted-foreground">
            <span>Ricaricato in magazzino</span>
            <span className="font-semibold text-emerald-600">+{totalPieces} pz · +{totalNec.toFixed(3)} kg NEC</span>
          </div>
          <div className="flex justify-between font-bold text-orange-700 dark:text-orange-400">
            <span>Totale Stornato</span>
            <span>−€{(Number(ret.total) || 0).toFixed(2)}</span>
          </div>
          <div className="flex gap-2 pt-2 border-t border-border flex-wrap">
            {onPrint && (
              <Button variant="outline" size="sm" className="flex-1 bg-secondary/10 hover:bg-secondary/20 border-secondary/30 font-semibold" onClick={() => onPrint(ret)}>
                <Printer className="w-3 h-3 mr-1" /> Visualizza &amp; Stampa
              </Button>
            )}
            {onDelete && (
              <Button variant="destructive" size="sm" className="flex-1" onClick={() => onDelete(ret)}>
                <Trash2 className="w-3 h-3 mr-1" /> Elimina Storno
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PurchaseCard({ purchase, onDelete, onEdit, onPrint }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full p-4 text-left">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold">{purchase.supplier_name || "Fornitore"}</p>
            <p className="text-xs text-muted-foreground">
              {purchase.invoice_number ? `Fatt. N° ${purchase.invoice_number} · ` : ""}
              {safeFormatDate(purchase.invoice_date || purchase.created_date)} · {(purchase.items || []).length} articoli
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-bold">€{(Number(purchase.total) || 0).toFixed(2)}</span>
            {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
        </div>
      </button>
      {open && (
        <div className="border-t border-border px-4 py-3 space-y-2">
          {purchase.invoice_number && (
            <p className="text-xs text-muted-foreground">Fattura N° {purchase.invoice_number}</p>
          )}
          {(purchase.items || []).map((item, idx) => (
            <div key={idx} className="flex items-center justify-between text-sm">
              <div>
                <p className="font-medium">{item.description}</p>
                <p className="text-xs text-muted-foreground">{item.barcode} · {item.quantity}x €{(Number(item.unit_price) || 0).toFixed(2)}</p>
              </div>
              <span className="font-semibold">€{(Number(item.total) || 0).toFixed(2)}</span>
            </div>
          ))}
          {purchase.notes && <p className="text-xs text-muted-foreground border-t border-border pt-2">{purchase.notes}</p>}
          <div className="flex gap-2 pt-2 border-t border-border flex-wrap">
            {onPrint && (
              <Button variant="outline" size="sm" className="flex-1 bg-secondary/10 hover:bg-secondary/20 border-secondary/30 font-semibold" onClick={() => onPrint(purchase)}>
                <Printer className="w-3 h-3 mr-1" /> Visualizza & Stampa
              </Button>
            )}
            <Button variant="outline" size="sm" className="flex-1" onClick={() => onEdit(purchase)}>
              <Edit className="w-3 h-3 mr-1" /> Modifica
            </Button>
            <Button variant="destructive" size="sm" className="flex-1" onClick={() => onDelete(purchase)}>
              <Trash2 className="w-3 h-3 mr-1" /> Elimina
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function DdtCard({ ddt, onDelete, onEdit, onEmitInvoice, onEmitReceipt, onPrint }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-card rounded-xl border border-border shadow-sm overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full p-4 text-left">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold">DDT N° {ddt.docNumber || "—"}</p>
            <p className="text-xs text-muted-foreground">
              {safeFormatDate(ddt.docDate || ddt.created_date)} · Dest: {ddt.customer?.name || "N/A"} · {(ddt.items || []).length} articoli
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-bold">€{(Number(ddt.total) || 0).toFixed(2)}</span>
            {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </div>
        </div>
      </button>
      {open && (
        <div className="border-t border-border px-4 py-3 space-y-2">
          {ddt.customer?.destination && (
            <p className="text-xs text-muted-foreground"><span className="font-semibold">Sede di Destinazione:</span> {ddt.customer.destination}</p>
          )}
          {ddt.causale && <p className="text-xs text-muted-foreground"><span className="font-semibold">Causale:</span> {ddt.causale}</p>}
          {ddt.vettore && <p className="text-xs text-muted-foreground"><span className="font-semibold">Vettore:</span> {ddt.vettore}</p>}

          <div className="space-y-1.5 my-2">
            {(ddt.items || []).map((item, idx) => (
              <div key={idx} className="flex items-center justify-between text-sm">
                <div>
                  <p className="font-medium">{item.description}</p>
                  <p className="text-xs text-muted-foreground">{item.barcode} · {item.quantity}x</p>
                </div>
                <span className="font-semibold">€{(Number(item.total) || 0).toFixed(2)}</span>
              </div>
            ))}
          </div>

          {ddt.notes && (
            <p className="text-xs text-muted-foreground border-t border-border pt-2 whitespace-pre-line">
              <span className="font-semibold">Note:</span> {ddt.notes}
            </p>
          )}

          <div className="flex flex-col gap-1 py-1 border-t border-border mt-2">
            {ddt.invoice_issued ? (
              <p className="text-xs text-green-500 font-semibold flex items-center gap-1">
                ✓ Fattura Differita Emessa (N° {ddt.linked_invoice_number})
              </p>
            ) : ddt.receipt_issued ? (
              <p className="text-xs text-green-500 font-semibold flex items-center gap-1">
                ✓ Scontrino Emesso (N° {ddt.linked_sale_number})
              </p>
            ) : (
              <p className="text-xs text-amber-500 font-semibold">
                Da fatturare / scontrinare
              </p>
            )}
          </div>

          <div className="flex gap-2 pt-2 border-t border-border flex-wrap">
            {onPrint && (
              <Button variant="outline" size="sm" className="flex-1 bg-secondary/10 hover:bg-secondary/20 border-secondary/30 font-semibold" onClick={() => onPrint(ddt)}>
                <Printer className="w-3 h-3 mr-1" /> Visualizza & Stampa
              </Button>
            )}
            {!ddt.invoice_issued && !ddt.receipt_issued && (
              <>
                <Button variant="outline" size="sm" className="flex-1 bg-secondary/10 hover:bg-secondary/20 border-secondary/30" onClick={() => onEmitInvoice(ddt)}>
                  <FileText className="w-3 h-3 mr-1" /> Emetti Fattura
                </Button>
                <Button variant="outline" size="sm" className="flex-1 bg-primary/10 hover:bg-primary/20 border-primary/30" onClick={() => onEmitReceipt(ddt)}>
                  <ShoppingCart className="w-3 h-3 mr-1" /> Emetti Scontrino
                </Button>
              </>
            )}
            <Button variant="outline" size="sm" className="flex-1" onClick={() => onEdit(ddt)}>
              <Edit className="w-3 h-3 mr-1" /> Modifica
            </Button>
            <Button variant="destructive" size="sm" className="flex-1" onClick={() => onDelete(ddt)}>
              <Trash2 className="w-3 h-3 mr-1" /> Elimina
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function History() {
  const [sales, setSales] = useState([]);
  const [returns, setReturns] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [allArticles, setAllArticles] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [ddts, setDdts] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingSale, setEditingSale] = useState(null);
  const [editingPurchase, setEditingPurchase] = useState(null);
  const [editingDdt, setEditingDdt] = useState(null);
  const [editingContract, setEditingContract] = useState(null);
  const [editingArticle, setEditingArticle] = useState(null);
  const [printingDoc, setPrintingDoc] = useState(null); // { kind: "ddt" | "purchase" | "sale" | "return" | "sales_report", data }
  const [contractEmailModal, setContractEmailModal] = useState(null);
  const [ddtEmitModal, setDdtEmitModal] = useState(null); // { kind: "invoice" | "receipt", ddt }
  const [ddtEmitInvoiceNumber, setDdtEmitInvoiceNumber] = useState("");
  const [ddtEmitPaymentMethod, setDdtEmitPaymentMethod] = useState("contanti");
  const [ddtEmitting, setDdtEmitting] = useState(false);

  const handleDownloadContractPdf = async (contract) => {
    try {
      const pdfRes = await generateContractColorPdf(contract);
      pdfRes.doc.save(pdfRes.fileName);
      toast.success(`PDF a colori "${pdfRes.fileName}" scaricato!`);
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la generazione del PDF");
    }
  };

  const handleSendContractPdfEmail = async (contract) => {
    try {
      const pdfRes = await generateContractColorPdf(contract);
      const emailContent = buildContractEmailContent(contract, pdfRes.fileName);
      pdfRes.doc.save(pdfRes.fileName);

      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
      const canShareFile = typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [pdfRes.pdfFile] });

      if (isMobile && canShareFile) {
        try {
          await navigator.share({
            files: [pdfRes.pdfFile],
            title: emailContent.subject,
            text: emailContent.body,
          });
          toast.success("Contratto in PDF a colori pronto per l'invio!");
          return;
        } catch {
          // fallback to modal
        }
      }

      setContractEmailModal({ pdfResult: pdfRes, emailContent });
      toast.success("Contratto trasformato in PDF a colori!");
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la creazione del PDF");
    }
  };

  // Contract search filters
  const [cSearch, setCSearch] = useState("");
  const [cDay, setCDay] = useState(""); const [cMonth, setCMonth] = useState("all"); const [cYear, setCYear] = useState("all");

  // Sale filters
  const [sSearch, setSSearch] = useState("");
  const [sPayment, setSPayment] = useState("all");
  const [sDiscountOnly, setSDiscountOnly] = useState(false);
  const [sDay, setSDay] = useState(""); const [sMonth, setSMonth] = useState("all"); const [sYear, setSYear] = useState("all");
  // Purchase filters
  const [pSearch, setPSearch] = useState("");
  const [pDay, setPDay] = useState(""); const [pMonth, setPMonth] = useState("all"); const [pYear, setPYear] = useState("all");
  // DDT filters
  const [dSearch, setDSearch] = useState("");
  const [dDay, setDDay] = useState(""); const [dMonth, setDMonth] = useState("all"); const [dYear, setDYear] = useState("all");

  const loadData = async () => {
    setLoading(true);
    const [s, rets, p, arts, sups, custs, conts, docs, invs] = await Promise.all([
      base44.entities.Sale.filter({ status: "closed" }, "-created_date", 5000),
      base44.entities.Return.list("-created_date", 5000),
      base44.entities.Purchase.list("-created_date", 5000),
      base44.entities.Article.list("-updated_date", 5000),
      base44.entities.Supplier.list("-created_date", 5000),
      base44.entities.Customer.list("-created_date", 5000),
      base44.entities.Contract.list("-created_date", 5000),
      base44.entities.Document.filter({ type: "ddt" }, "-created_date", 5000),
      base44.entities.Document.filter({ type: "fattura" }, "-created_date", 5000),
    ]);
    setSales(s); setReturns(rets); setPurchases(p); setAllArticles(arts); setSuppliers(sups);
    setCustomers(custs); setContracts(conts); setDdts(docs); setInvoices(invs);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const handleDeleteSale = async (sale) => {
    if (!window.confirm(`Eliminare la vendita #${sale.sale_number}? Le quantità verranno ripristinate.`)) return;
    if (sale.linked_ddt_id) {
      await base44.entities.Document.update(sale.linked_ddt_id, {
        receipt_issued: false,
        linked_sale_id: "",
        linked_sale_number: "",
      }).catch(() => {});
    } else {
      for (const item of (sale.items || [])) {
        const art = allArticles.find(a => a.id === item.article_id || (item.barcode && a.barcode === item.barcode));
        if (art) {
          await base44.entities.Article.update(art.id, {
            quantity: (Number(art.quantity) || 0) + (Number(item.quantity) || 0),
          });
        }
      }
    }
    await base44.entities.Sale.delete(sale.id);
    toast.success("Vendita eliminata e magazzino ripristinato");
    loadData();
  };

  const handleDeleteDdt = async (ddt) => {
    if (!window.confirm(`Eliminare il DDT N° ${ddt.docNumber || "—"}? Le quantità verranno ripristinate.`)) return;

    for (const item of (ddt.items || [])) {
      const art = allArticles.find(a => a.id === item.article_id || (item.barcode && a.barcode === item.barcode));
      if (art) {
        await base44.entities.Article.update(art.id, {
          quantity: (Number(art.quantity) || 0) + (Number(item.quantity) || 0),
        });
      }
    }

    await base44.entities.Document.delete(ddt.id);
    toast.success("DDT eliminato e magazzino ripristinato");
    loadData();
  };

  const handleEmitInvoiceForDdt = (ddt) => {
    setDdtEmitInvoiceNumber("");
    setDdtEmitPaymentMethod("bonifico");
    setDdtEmitModal({ kind: "invoice", ddt });
  };

  const handleEmitReceiptForDdt = (ddt) => {
    setDdtEmitPaymentMethod("contanti");
    setDdtEmitModal({ kind: "receipt", ddt });
  };

  const handleConfirmDdtEmit = async () => {
    if (!ddtEmitModal) return;
    const { kind, ddt } = ddtEmitModal;

    if (kind === "invoice") {
      if (!ddtEmitInvoiceNumber.trim()) {
        toast.error("Inserisci il numero della fattura");
        return;
      }
      setDdtEmitting(true);
      try {
        const invNumber = ddtEmitInvoiceNumber.trim();
        const invoicePayload = {
          type: "fattura",
          docNumber: invNumber,
          docDate: new Date().toISOString().slice(0, 10),
          customer: ddt.customer,
          items: ddt.items,
          notes: `Fattura differita riferita a DDT N° ${ddt.docNumber} del ${safeFormatDate(ddt.docDate)}\n${ddt.notes || ""}`,
          payment_method: ddtEmitPaymentMethod,
          subtotal: ddt.subtotal || ddt.total,
          vatTotal: ddt.vatTotal || 0,
          total: ddt.total,
        };

        const newInvoice = await base44.entities.Document.create(invoicePayload);
        await base44.entities.Document.update(ddt.id, {
          invoice_issued: true,
          linked_invoice_id: newInvoice.id,
          linked_invoice_number: invNumber,
        });

        setDdtEmitModal(null);
        toast.success(`Fattura differita N° ${invNumber} emessa (${formatPaymentMethodLabel(ddtEmitPaymentMethod)})!`);
        loadData();
      } catch (e) {
        console.error(e);
        toast.error("Errore durante l'emissione della fattura");
      } finally {
        setDdtEmitting(false);
      }
      return;
    }

    // kind === "receipt"
    setDdtEmitting(true);
    try {
      const todayStr = format(new Date(), "dd/MM/yyyy");
      const todaysSales = sales.filter(s => {
        if (!s.closed_at && !s.created_date) return false;
        return safeFormatDate(s.closed_at || s.created_date) === todayStr;
      });
      const dailyCount = todaysSales.length + 1;
      const dailyCountFormatted = dailyCount.toString().padStart(2, "0");
      const nextNum = `${dailyCountFormatted} del ${todayStr}`;

      const salePayload = {
        sale_number: nextNum,
        items: ddt.items,
        subtotal: ddt.total,
        discount: 0,
        vat_total: ddt.vatTotal || 0,
        total: ddt.total,
        payment_method: ddtEmitPaymentMethod,
        status: "closed",
        closed_at: new Date().toISOString(),
        linked_ddt_id: ddt.id,
        linked_ddt_number: ddt.docNumber,
      };

      const newSale = await base44.entities.Sale.create(salePayload);
      await base44.entities.Document.update(ddt.id, {
        receipt_issued: true,
        linked_sale_id: newSale.id,
        linked_sale_number: nextNum,
      });

      setDdtEmitModal(null);
      toast.success(`Scontrino #${nextNum} emesso (${formatPaymentMethodLabel(ddtEmitPaymentMethod)})!`);
      loadData();
    } catch (e) {
      console.error(e);
      toast.error("Errore durante l'emissione dello scontrino");
    } finally {
      setDdtEmitting(false);
    }
  };

  const handleDeletePurchase = async (purchase) => {
    if (!window.confirm(`Eliminare la fattura d'acquisto ${purchase.invoice_number ? `N° ${purchase.invoice_number}` : ""}? Le quantità caricate verranno scalate dal magazzino.`)) return;

    for (const item of (purchase.items || [])) {
      const art = allArticles.find(a => a.id === item.article_id || (item.barcode && a.barcode === item.barcode));
      if (art) {
        await base44.entities.Article.update(art.id, {
          quantity: Math.max(0, (Number(art.quantity) || 0) - (Number(item.quantity) || 0)),
        });
      }
    }

    await base44.entities.Purchase.delete(purchase.id);
    toast.success("Fattura d'acquisto eliminata e giacenze aggiornate");
    loadData();
  };

  const handleDeleteReturn = async (ret) => {
    if (!window.confirm(`Eliminare lo storno #${ret.return_number || "—"}? Le quantità ricaricate verranno scalate di nuovo dal magazzino (e dal NEC).`)) return;
    for (const item of (ret.items || [])) {
      const art = allArticles.find(a => a.id === item.article_id || (item.barcode && a.barcode === item.barcode));
      if (art) {
        await base44.entities.Article.update(art.id, {
          quantity: Math.max(0, (Number(art.quantity) || 0) - (Number(item.quantity) || 0)),
        });
      }
    }
    await base44.entities.Return.delete(ret.id);
    toast.success("Storno eliminato e giacenze/NEC aggiornati");
    loadData();
  };

  const handleDeleteContract = async (contract) => {
    if (!window.confirm("Eliminare questo contratto?")) return;
    await base44.entities.Contract.delete(contract.id);
    toast.success("Contratto eliminato");
    loadData();
  };

  const lowStockCount = useMemo(
    () => allArticles.filter(a => isLowStock(a, 3)).length,
    [allArticles]
  );

  const allContractPayments = useMemo(
    () => extractContractPayments(contracts),
    [contracts]
  );

  const pendingDdtsAll = useMemo(
    () => ddts.filter(d => !d.invoice_issued && !d.receipt_issued),
    [ddts]
  );

  // Reference period for Giorno / Mese / Anno real revenue & discounts cards
  // Include: Vendite Banco (nette di sconti e storni) + Fatture Emesse + Contratti (acconti/saldi per data reale)
  // Esclude da totale incassato i DDT ancora aperti (mostrati separatamente) ed evita doppi conteggi sui DDT già fatturati/scontrinati
  const periodSummaries = useMemo(() => {
    const now = new Date();
    const refYear = sYear !== "all" ? Number(sYear) : now.getFullYear();
    const refMonth = sMonth !== "all" ? Number(sMonth) : (now.getMonth() + 1);
    const parsedDay = Number(sDay);
    const refDay = sDay && parsedDay >= 1 && parsedDay <= 31 ? parsedDay : now.getDate();

    const dayOpts = { day: String(refDay), month: String(refMonth), year: String(refYear) };
    const monthOpts = { day: "", month: String(refMonth), year: String(refYear) };
    const yearOpts = { day: "", month: "all", year: String(refYear) };

    const buildMetricsFor = (opts) => computeFullRevenueMetrics({
      sales: sales.filter(s => matchesDateParts(s.closed_at || s.created_date, opts)),
      returns: returns.filter(r => matchesDateParts(r.returned_at || r.created_date, opts)),
      invoices: invoices.filter(inv => matchesDateParts(inv.docDate || inv.created_date, opts)),
      contractPayments: allContractPayments.filter(p => matchesDateParts(p.date, opts)),
      pendingDdts: pendingDdtsAll.filter(d => matchesDateParts(d.docDate || d.created_date, opts)),
    });

    const monthLabel = months.find(m => m.value === String(refMonth))?.label || String(refMonth);
    const isToday = refYear === now.getFullYear() && refMonth === (now.getMonth() + 1) && refDay === now.getDate();
    const dayLabel = `${isToday ? "Oggi · " : ""}${String(refDay).padStart(2, "0")}/${String(refMonth).padStart(2, "0")}/${refYear}`;

    return {
      refDay: String(refDay),
      refMonth: String(refMonth),
      refYear: String(refYear),
      dayLabel,
      monthLabel: `${monthLabel} ${refYear}`,
      yearLabel: `Anno ${refYear}`,
      day: buildMetricsFor(dayOpts),
      month: buildMetricsFor(monthOpts),
      year: buildMetricsFor(yearOpts),
    };
  }, [sales, returns, invoices, allContractPayments, pendingDdtsAll, sDay, sMonth, sYear]);

  const applyTodayFilter = () => {
    const now = new Date();
    setSDay(String(now.getDate()));
    setSMonth(String(now.getMonth() + 1));
    setSYear(String(now.getFullYear()));
  };
  const applyThisMonthFilter = () => {
    const now = new Date();
    setSDay("");
    setSMonth(String(now.getMonth() + 1));
    setSYear(String(now.getFullYear()));
  };
  const applyThisYearFilter = () => {
    const now = new Date();
    setSDay("");
    setSMonth("all");
    setSYear(String(now.getFullYear()));
  };
  const clearDateFilter = () => {
    setSDay("");
    setSMonth("all");
    setSYear("all");
  };

  const matchesPaymentFilter = (pmVal) => {
    if (sPayment === "all") return true;
    const norm = normalizePaymentMethod(pmVal);
    return norm === sPayment;
  };

  const filteredSales = filterByDate(sales, "closed_at", sDay, sMonth, sYear).filter(s => {
    if (!matchesPaymentFilter(s.payment_method)) return false;
    if (sDiscountOnly && getSaleDiscount(s) <= 0.009) return false;
    if (!sSearch) return true;
    const q = sSearch.toLowerCase();
    const pmText = formatPaymentMethodLabel(s.payment_method).toLowerCase();
    const discText = getSaleDiscount(s) > 0.009 ? "sconto scontato" : "";
    return String(s.sale_number || "").toLowerCase().includes(q) ||
           pmText.includes(q) ||
           discText.includes(q) ||
           (s.items || []).some(i => (i.description || "").toLowerCase().includes(q) || (i.barcode || "").toLowerCase().includes(q));
  });
  const filteredReturns = sDiscountOnly ? [] : filterByDate(returns, "returned_at", sDay, sMonth, sYear).filter(r => {
    if (!matchesPaymentFilter(r.payment_method)) return false;
    if (!sSearch) return true;
    const q = sSearch.toLowerCase();
    const pmText = formatPaymentMethodLabel(r.payment_method).toLowerCase();
    return String(r.return_number || "").toLowerCase().includes(q) ||
           String(r.reason || "").toLowerCase().includes(q) ||
           String(r.reference || "").toLowerCase().includes(q) ||
           "storno reso".includes(q) ||
           pmText.includes(q) ||
           (r.items || []).some(i => (i.description || "").toLowerCase().includes(q) || (i.barcode || "").toLowerCase().includes(q));
  });

  const filteredInvoicesForReport = useMemo(() => {
    if (sDiscountOnly || sSearch) return [];
    const opts = { day: sDay, month: sMonth, year: sYear };
    return invoices.filter(inv =>
      matchesDateParts(inv.docDate || inv.created_date, opts) &&
      matchesPaymentFilter(inv.payment_method)
    );
  }, [invoices, sDay, sMonth, sYear, sPayment, sDiscountOnly, sSearch]);

  const filteredContractPaymentsForReport = useMemo(() => {
    if (sDiscountOnly || sSearch) return [];
    const opts = { day: sDay, month: sMonth, year: sYear };
    return allContractPayments.filter(p =>
      matchesDateParts(p.date, opts) &&
      matchesPaymentFilter(p.payment_method)
    );
  }, [allContractPayments, sDay, sMonth, sYear, sPayment, sDiscountOnly, sSearch]);

  const filteredPendingDdtsForReport = useMemo(() => {
    if (sDiscountOnly || sSearch || sPayment !== "all") return [];
    const opts = { day: sDay, month: sMonth, year: sYear };
    return pendingDdtsAll.filter(d => matchesDateParts(d.docDate || d.created_date, opts));
  }, [pendingDdtsAll, sDay, sMonth, sYear, sPayment, sDiscountOnly, sSearch]);

  const salesAndReturns = [
    ...filteredSales.map(s => ({ ...s, _entryKind: "sale", _entryDate: s.closed_at || s.created_date || "" })),
    ...filteredReturns.map(r => ({ ...r, _entryKind: "return", _entryDate: r.returned_at || r.created_date || "" })),
  ].sort((a, b) => (b._entryDate || "").localeCompare(a._entryDate || ""));

  const filteredFullMetrics = useMemo(
    () => computeFullRevenueMetrics({
      sales: filteredSales,
      returns: filteredReturns,
      invoices: filteredInvoicesForReport,
      contractPayments: filteredContractPaymentsForReport,
      pendingDdts: filteredPendingDdtsForReport,
    }),
    [filteredSales, filteredReturns, filteredInvoicesForReport, filteredContractPaymentsForReport, filteredPendingDdtsForReport]
  );

  const activePeriodLabel = useMemo(() => {
    const mName = sMonth !== "all" ? (months.find(m => m.value === sMonth)?.label || sMonth) : "";
    if (sDay && sMonth !== "all" && sYear !== "all") return `Giorno ${String(sDay).padStart(2, "0")}/${String(sMonth).padStart(2, "0")}/${sYear}`;
    if (sMonth !== "all" && sYear !== "all") return `${mName} ${sYear}`;
    if (sYear !== "all") return `Anno ${sYear}`;
    if (sDay) return `Giorno ${sDay}`;
    if (sMonth !== "all") return `Mese di ${mName}`;
    return "Tutto lo Storico";
  }, [sDay, sMonth, sYear]);
  const filteredPurchases = filterByDate(purchases, "created_date", pDay, pMonth, pYear).filter(p => {
    if (!pSearch) return true;
    const q = pSearch.toLowerCase();
    return (p.supplier_name || "").toLowerCase().includes(q) ||
           (p.invoice_number || "").toLowerCase().includes(q) ||
           (p.items || []).some(i => (i.description || "").toLowerCase().includes(q) || (i.barcode || "").toLowerCase().includes(q));
  });
  const filteredDdts = filterByDate(ddts, "docDate", dDay, dMonth, dYear).filter(d => {
    if (!dSearch) return true;
    const q = dSearch.toLowerCase();
    return String(d.docNumber || "").toLowerCase().includes(q) ||
           (d.customer?.name || "").toLowerCase().includes(q) ||
           (d.items || []).some(i => (i.description || "").toLowerCase().includes(q) || (i.barcode || "").toLowerCase().includes(q));
  });
  const filteredContracts = filterByDate(contracts, "contract_date", cDay, cMonth, cYear).filter(c => {
    if (!cSearch) return true;
    return (c.customer_name || "").toLowerCase().includes(cSearch.toLowerCase()) ||
      (c.contract_number || "").toLowerCase().includes(cSearch.toLowerCase()) ||
      (c.event_location || "").toLowerCase().includes(cSearch.toLowerCase());
  });

  if (loading) return (
    <div className="flex justify-center py-12">
      <div className="w-8 h-8 border-4 border-muted border-t-secondary rounded-full animate-spin" />
    </div>
  );

  // ── ANTEPRIMA STAMPA DA STORICO (DDT / FATTURA ACQUISTO / RICEVUTA VENDITA / STORNO / RESOCONTO) ──
  if (printingDoc) {
    const { kind, data } = printingDoc;

    if (kind === "sales_report") {
      const {
        periodLabel,
        metrics,
        salesList = [],
        returnsList = [],
        invoicesList = [],
        contractPaymentsList = [],
        pendingDdtsList = [],
      } = data;
      const pos = metrics.pos;
      return (
        <div className="space-y-4 pb-20 md:pb-6 print:pb-0">
          <div className="flex gap-2 print:hidden flex-wrap bg-card border border-border rounded-xl p-3 shadow-sm">
            <Button variant="outline" onClick={() => setPrintingDoc(null)} className="flex-1 rounded-xl font-semibold">
              ← Torna allo Storico
            </Button>
            <Button onClick={() => window.print()} className="flex-[2] rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold">
              <Printer className="w-4 h-4 mr-1" /> Stampa Resoconto
            </Button>
          </div>

          <div className="bg-white rounded-2xl border border-border shadow-lg p-6 print:shadow-none print:border-none print:p-6 text-sm text-black space-y-5">
            <div className="flex justify-between items-start border-b-2 border-black pb-4">
              <div className="flex items-center gap-3">
                <img src={LOGO} alt="Apollo Events" className="h-14 w-14 object-contain" />
                <div>
                  <p className="font-extrabold text-xl">Apollo Events</p>
                  <p className="text-xs text-gray-500">Resoconto Completo Incassi Reali &amp; Sconti</p>
                </div>
              </div>
              <div className="text-right">
                <p className="font-extrabold text-lg uppercase">{periodLabel}</p>
                <p className="text-xs text-gray-600">Generato il {format(new Date(), "dd/MM/yyyy HH:mm", { locale: it })}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="border border-gray-300 rounded-xl p-3">
                <p className="text-[11px] uppercase text-gray-500 font-semibold">Vendite Banco</p>
                <p className="text-lg font-bold">€{pos.netCollected.toFixed(2)}</p>
                <p className="text-[11px] text-gray-500">
                  Lordo €{pos.grossBeforeDiscount.toFixed(2)} · {pos.salesCount} vend.
                </p>
                {pos.returnsCount > 0 && (
                  <p className="text-[11px] text-orange-700 font-semibold">
                    Storni ({pos.returnsCount}): −€{pos.returnsTotal.toFixed(2)}
                  </p>
                )}
              </div>
              <div className="border border-gray-300 rounded-xl p-3">
                <p className="text-[11px] uppercase text-gray-500 font-semibold">Sconti Applicati</p>
                <p className="text-lg font-bold text-rose-700">−€{pos.discountsTotal.toFixed(2)}</p>
                <p className="text-[11px] text-gray-500">
                  {pos.discountedSalesCount} scontrini ({pos.avgDiscountPct.toFixed(1)}%)
                </p>
              </div>
              <div className="border border-gray-300 rounded-xl p-3">
                <p className="text-[11px] uppercase text-gray-500 font-semibold">Fatture &amp; Contratti</p>
                <p className="text-lg font-bold text-indigo-800">€{(metrics.invoicesTotal + metrics.contractsTotal).toFixed(2)}</p>
                <p className="text-[11px] text-gray-500">
                  Fatture ({metrics.invoicesCount}): €{metrics.invoicesTotal.toFixed(2)}
                </p>
                <p className="text-[11px] text-gray-500">
                  Contratti ({metrics.contractsPaymentsCount} pag.): €{metrics.contractsTotal.toFixed(2)}
                </p>
              </div>
              <div className="border-2 border-black rounded-xl p-3 bg-gray-50">
                <p className="text-[11px] uppercase text-gray-700 font-bold">Incasso Reale Totale</p>
                <p className="text-xl font-black text-emerald-800">€{metrics.totalCollected.toFixed(2)}</p>
                <p className="text-[11px] text-gray-700">
                  Cont: €{metrics.totalCash.toFixed(2)} · POS: €{metrics.totalPos.toFixed(2)}
                  {Math.abs(metrics.totalBonifico) > 0.009 ? ` · Bon: €${metrics.totalBonifico.toFixed(2)}` : ""}
                  {Math.abs(metrics.totalUnspecified) > 0.009 ? ` · Non spec.: €${metrics.totalUnspecified.toFixed(2)}` : ""}
                </p>
              </div>
            </div>

            {metrics.pendingDdtsCount > 0 && (
              <div className="border border-amber-400 bg-amber-50 rounded-xl p-3 text-xs text-amber-900 flex justify-between items-center">
                <span>
                  <strong>DDT da fatturare / scontrinare ({metrics.pendingDdtsCount})</strong> — non inclusi nell&apos;incasso reale sopra:
                </span>
                <span className="font-extrabold text-sm">€{metrics.pendingDdtsTotal.toFixed(2)}</span>
              </div>
            )}

            {salesList.length > 0 && (
              <div>
                <p className="font-bold text-xs uppercase text-gray-600 mb-2">Dettaglio Vendite a Banco ({salesList.length})</p>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-black">
                      <th className="text-left py-1.5 pr-2">Vendita</th>
                      <th className="text-left py-1.5 pr-2">Data / Ora</th>
                      <th className="text-left py-1.5 pr-2">Pagamento</th>
                      <th className="text-right py-1.5 pr-2">Lordo</th>
                      <th className="text-right py-1.5 pr-2">Sconto</th>
                      <th className="text-right py-1.5">Incassato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salesList.map(s => {
                      const sub = getSaleSubtotal(s);
                      const disc = getSaleDiscount(s);
                      return (
                        <tr key={s.id} className="border-b border-gray-200">
                          <td className="py-1.5 pr-2 font-medium">#{s.sale_number}</td>
                          <td className="py-1.5 pr-2">{safeFormatDate(s.closed_at || s.created_date, "dd/MM/yyyy HH:mm")}</td>
                          <td className="py-1.5 pr-2">{formatPaymentMethodLabel(s.payment_method)}</td>
                          <td className="py-1.5 pr-2 text-right">€{sub.toFixed(2)}</td>
                          <td className="py-1.5 pr-2 text-right text-rose-700">{disc > 0.009 ? `−€${disc.toFixed(2)}` : "—"}</td>
                          <td className="py-1.5 text-right font-bold">€{(Number(s.total) || 0).toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {returnsList.length > 0 && (
              <div>
                <p className="font-bold text-xs uppercase text-gray-600 mb-2">Dettaglio Storni / Resi ({returnsList.length})</p>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-black">
                      <th className="text-left py-1.5 pr-2">Storno</th>
                      <th className="text-left py-1.5 pr-2">Data / Ora</th>
                      <th className="text-left py-1.5 pr-2">Motivo</th>
                      <th className="text-right py-1.5">Rimborsato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnsList.map(r => (
                      <tr key={r.id} className="border-b border-gray-200">
                        <td className="py-1.5 pr-2 font-medium">#{r.return_number || "—"}</td>
                        <td className="py-1.5 pr-2">{safeFormatDate(r.returned_at || r.created_date, "dd/MM/yyyy HH:mm")}</td>
                        <td className="py-1.5 pr-2">{r.reason || "—"}</td>
                        <td className="py-1.5 text-right font-bold text-orange-700">−€{(Number(r.total) || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {invoicesList.length > 0 && (
              <div>
                <p className="font-bold text-xs uppercase text-gray-600 mb-2">Dettaglio Fatture di Vendita Emesse ({invoicesList.length})</p>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-black">
                      <th className="text-left py-1.5 pr-2">Fattura</th>
                      <th className="text-left py-1.5 pr-2">Data</th>
                      <th className="text-left py-1.5 pr-2">Cliente</th>
                      <th className="text-left py-1.5 pr-2">Pagamento</th>
                      <th className="text-right py-1.5">Totale</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoicesList.map(inv => (
                      <tr key={inv.id} className="border-b border-gray-200">
                        <td className="py-1.5 pr-2 font-medium">N° {inv.docNumber || "—"}</td>
                        <td className="py-1.5 pr-2">{safeFormatDate(inv.docDate || inv.created_date)}</td>
                        <td className="py-1.5 pr-2">{inv.customer?.name || "—"}</td>
                        <td className="py-1.5 pr-2">{formatPaymentMethodLabel(inv.payment_method)}</td>
                        <td className="py-1.5 text-right font-bold">€{(Number(inv.total) || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {contractPaymentsList.length > 0 && (
              <div>
                <p className="font-bold text-xs uppercase text-gray-600 mb-2">Dettaglio Acconti e Saldi Contratti ({contractPaymentsList.length})</p>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-black">
                      <th className="text-left py-1.5 pr-2">Contratto</th>
                      <th className="text-left py-1.5 pr-2">Data Incasso</th>
                      <th className="text-left py-1.5 pr-2">Cliente</th>
                      <th className="text-left py-1.5 pr-2">Pagamento</th>
                      <th className="text-right py-1.5">Incassato</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contractPaymentsList.map(p => (
                      <tr key={p.id} className="border-b border-gray-200">
                        <td className="py-1.5 pr-2 font-medium">N° {p.contract_number || "—"}</td>
                        <td className="py-1.5 pr-2">{safeFormatDate(p.date)}</td>
                        <td className="py-1.5 pr-2">{p.customer_name || "—"}</td>
                        <td className="py-1.5 pr-2">{formatPaymentMethodLabel(p.payment_method)}</td>
                        <td className="py-1.5 text-right font-bold text-emerald-800">€{(Number(p.amount) || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {pendingDdtsList.length > 0 && (
              <div>
                <p className="font-bold text-xs uppercase text-amber-800 mb-2">DDT da Fatturare / Scontrinare ({pendingDdtsList.length}) — Esclusi dal totale incassato</p>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b-2 border-amber-700">
                      <th className="text-left py-1.5 pr-2">DDT</th>
                      <th className="text-left py-1.5 pr-2">Data</th>
                      <th className="text-left py-1.5 pr-2">Destinatario</th>
                      <th className="text-right py-1.5">Importo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingDdtsList.map(d => (
                      <tr key={d.id} className="border-b border-gray-200">
                        <td className="py-1.5 pr-2 font-medium">N° {d.docNumber || "—"}</td>
                        <td className="py-1.5 pr-2">{safeFormatDate(d.docDate || d.created_date)}</td>
                        <td className="py-1.5 pr-2">{d.customer?.name || "—"}</td>
                        <td className="py-1.5 text-right font-bold">€{(Number(d.total) || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      );
    }

    const isDDT = kind === "ddt";
    const isPurchase = kind === "purchase";
    const isSale = kind === "sale";
    const isReturn = kind === "return";
    const supplierObj = isPurchase ? suppliers.find(s => s.id === data.supplier_id) : null;
    const cust = data.customer || {};
    const docItems = data.items || [];
    const docTotal = docItems.reduce((s, i) => s + (Number(i.total) || 0), 0);
    const docDiscount = isSale ? getSaleDiscount(data) : (Number(data.discount) || 0);
    const docSubtotal = isSale ? getSaleSubtotal(data) : (Number(data.subtotal) || docTotal);

    return (
      <div className="space-y-4 pb-20 md:pb-6 print:pb-0">
        <div className="flex gap-2 print:hidden flex-wrap bg-card border border-border rounded-xl p-3 shadow-sm">
          <Button variant="outline" onClick={() => setPrintingDoc(null)} className="flex-1 rounded-xl font-semibold">
            ← Torna allo Storico
          </Button>
          {!isReturn && (
            <Button
              variant="outline"
              onClick={() => {
                setPrintingDoc(null);
                if (isDDT) setEditingDdt(data);
                else if (isPurchase) setEditingPurchase(data);
                else if (isSale) setEditingSale(data);
              }}
              className="flex-1 rounded-xl font-semibold"
            >
              <Edit className="w-4 h-4 mr-1" /> Modifica
            </Button>
          )}
          <Button onClick={() => window.print()} className="flex-[2] rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold">
            <Printer className="w-4 h-4 mr-1" /> Stampa Ora
          </Button>
        </div>

        <div className="bg-white rounded-2xl border border-border shadow-lg p-6 print:shadow-none print:border-none print:p-8 print:m-0 text-sm text-black">
          {/* Header */}
          <div className="flex justify-between items-start mb-6 border-b-2 border-black pb-4">
            <div className="flex items-center gap-3">
              <img src={LOGO} alt="Apollo Events" className="h-16 w-16 object-contain drop-shadow-md" />
              <div>
                <p className="font-extrabold text-xl text-black">Apollo Events</p>
                <p className="text-xs text-gray-500">Fireworks · Eventi · Spettacoli</p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-extrabold text-xl uppercase">
                {isDDT ? "DDT" : isPurchase ? "Fattura Acquisti" : isReturn ? "Nota di Storno / Reso" : "Ricevuta di Vendita"}
              </p>
              <p className="text-gray-600">
                N° {isDDT ? (data.docNumber || "—") : isPurchase ? (data.invoice_number || "—") : isReturn ? (data.return_number || "—") : (data.sale_number || "—")}
              </p>
              <p className="text-gray-600">
                {safeFormatDate(isDDT ? (data.docDate || data.created_date) : isPurchase ? (data.invoice_date || data.created_date) : isReturn ? (data.returned_at || data.created_date) : (data.closed_at || data.created_date))}
              </p>
            </div>
          </div>

          {isSale && data.payment_method && (
            <div className="mb-4 text-sm border border-gray-200 rounded-xl p-3">
              <span className="font-semibold">Metodo di Pagamento:</span>{" "}
              {data.payment_method === "pos" || data.payment_method === "carta" ? "Carta / POS" : "Contanti"}
            </div>
          )}

          {isReturn && (data.reason || data.reference) && (
            <div className="grid grid-cols-2 gap-4 mb-4 text-sm border border-gray-200 rounded-xl p-3">
              {data.reason && <p><span className="font-semibold">Motivo:</span> {data.reason}</p>}
              {data.reference && <p><span className="font-semibold">Riferimento:</span> {data.reference}</p>}
            </div>
          )}

          {/* Mittente / Destinatario */}
          {!isSale && !isReturn && (
            <div className="grid grid-cols-2 gap-6 mb-6">
              {isPurchase ? (
                <>
                  <div className="border border-gray-300 rounded-xl p-3">
                    <p className="font-bold text-xs uppercase text-gray-500 mb-2">Fornitore</p>
                    <p className="font-bold">{supplierObj?.name || data.supplier_name || "—"}</p>
                    {supplierObj?.company && <p>{supplierObj.company}</p>}
                    {supplierObj?.address && <p>{supplierObj.address}</p>}
                    {supplierObj?.vat_number && <p>P.IVA: {supplierObj.vat_number}</p>}
                  </div>
                  <div className="border border-gray-300 rounded-xl p-3">
                    <p className="font-bold text-xs uppercase text-gray-500 mb-2">Destinatario</p>
                    <p className="font-bold">Apollo Events</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="border border-gray-300 rounded-xl p-3">
                    <p className="font-bold text-xs uppercase text-gray-500 mb-2">Mittente</p>
                    <p className="font-bold">Apollo Events</p>
                  </div>
                  <div className="border border-gray-300 rounded-xl p-3">
                    <p className="font-bold text-xs uppercase text-gray-500 mb-2">Destinatario</p>
                    <p className="font-bold">{cust.name || "—"}</p>
                    {cust.address && <p>{cust.address}</p>}
                    {cust.city && <p>{cust.city}</p>}
                    {cust.vat && <p>P.IVA: {cust.vat}</p>}
                    {cust.fiscal && <p>C.F.: {cust.fiscal}</p>}
                    {cust.sdi && <p>Cod. Univoco: {cust.sdi}</p>}
                  </div>
                  <div className="col-span-2 border border-gray-300 rounded-xl p-3">
                    <p className="font-bold text-xs uppercase text-gray-500 mb-1">Sede di Destinazione della Merce</p>
                    <p className="font-medium">
                      {cust.destination || [cust.address, cust.city].filter(Boolean).join(" - ") || "Stessa sede del destinatario"}
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {isDDT && (data.causale || data.vettore) && (
            <div className="grid grid-cols-2 gap-4 mb-4 text-sm border border-gray-200 rounded-xl p-3">
              {data.causale && <p><span className="font-semibold">Causale:</span> {data.causale}</p>}
              {data.vettore && <p><span className="font-semibold">Vettore:</span> {data.vettore}</p>}
            </div>
          )}

          {/* Tabella articoli */}
          <table className="w-full mb-6 text-sm">
            <thead>
              <tr className="border-b-2 border-black">
                <th className="text-left py-2 pr-2">Descrizione</th>
                <th className="text-left py-2 pr-2 text-gray-500 text-xs">Barcode</th>
                <th className="text-right py-2">Q.tà</th>
                {!isDDT && <th className="text-right py-2">Prezzo</th>}
                {!isDDT && <th className="text-right py-2 font-bold">Totale</th>}
              </tr>
            </thead>
            <tbody>
              {docItems.map((item, idx) => (
                <tr key={idx} className="border-b border-gray-200">
                  <td className="py-2 pr-2 font-medium">{item.description}</td>
                  <td className="py-2 pr-2 text-gray-400 text-xs">{item.barcode}</td>
                  <td className="py-2 text-right">{item.quantity}</td>
                  {!isDDT && <td className="py-2 text-right">€{(Number(item.unit_price) || 0).toFixed(2)}</td>}
                  {!isDDT && <td className="py-2 text-right font-semibold">€{(Number(item.total) || 0).toFixed(2)}</td>}
                </tr>
              ))}
            </tbody>
          </table>

          {!isDDT && (
            <div className="text-right space-y-1 text-sm mb-6 border-t-2 border-black pt-3">
              {(isSale || isReturn) && docDiscount > 0.009 && (
                <>
                  <div className="flex justify-end gap-8 text-gray-600">
                    <span>Subtotale (lordo)</span>
                    <span>€{docSubtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-end gap-8 text-rose-700 font-semibold">
                    <span>Sconto applicato</span>
                    <span>−€{docDiscount.toFixed(2)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-end gap-8 font-extrabold text-lg">
                <span>{isSale ? "TOTALE INCASSATO" : "TOTALE"}</span>
                <span>€{(Number(data.total ?? docTotal) || 0).toFixed(2)}</span>
              </div>
            </div>
          )}

          {data.notes && (
            <div className="border border-gray-200 rounded-xl p-3 mb-6 text-xs text-gray-600">
              <p className="font-semibold mb-1">Note:</p>
              <p className="whitespace-pre-line">{data.notes}</p>
            </div>
          )}

          {!isSale && !isReturn && (
            <div className="grid grid-cols-2 gap-8 mt-16">
              <div className="border-t-2 border-gray-400 pt-3 text-center text-xs text-gray-500">
                {isPurchase ? "Firma Fornitore" : "Firma Destinatario per Accettazione"}
                <br /><br /><br />
              </div>
              <div className="border-t-2 border-gray-400 pt-3 text-center text-xs text-gray-500">
                Apollo Events
                <br /><br /><br />
              </div>
            </div>
          )}

          <div className="flex gap-2 mt-6 print:hidden flex-wrap">
            <Button variant="outline" onClick={() => setPrintingDoc(null)} className="flex-1 rounded-xl">← Indietro</Button>
            <Button onClick={() => window.print()} className="flex-[2] rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold">
              <Printer className="w-4 h-4 mr-1" /> Stampa
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-20 md:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
          <HistoryIcon className="w-6 h-6 text-secondary" />
          Storico
        </h1>

        <Link to="/low-stock">
          <Button
            variant="outline"
            size="sm"
            className={cn(
              "rounded-xl font-bold h-10 px-3.5 shadow-sm transition-all",
              lowStockCount > 0
                ? "border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200 dark:border-amber-700"
                : "border-border"
            )}
          >
            <AlertTriangle className={cn("w-4 h-4 mr-1.5", lowStockCount > 0 ? "text-amber-600" : "text-muted-foreground")} />
            Articoli Sottoscorta (&lt; 3 pz)
            <span
              className={cn(
                "ml-2 px-2 py-0.5 rounded-full text-xs font-black tabular-nums",
                lowStockCount > 0 ? "bg-red-600 text-white" : "bg-muted text-muted-foreground"
              )}
            >
              {lowStockCount}
            </span>
          </Button>
        </Link>
      </div>

      <Tabs defaultValue="sales">
        <TabsList className="w-full rounded-xl grid grid-cols-5">
          <TabsTrigger value="sales" className="rounded-lg text-xs"><ShoppingCart className="w-3 h-3 mr-1" />Vendite</TabsTrigger>
          <TabsTrigger value="purchases" className="rounded-lg text-xs"><PackagePlus className="w-3 h-3 mr-1" />Acquisti</TabsTrigger>
          <TabsTrigger value="ddts" className="rounded-lg text-xs"><Truck className="w-3 h-3 mr-1" />DDT</TabsTrigger>
          <TabsTrigger value="contracts" className="rounded-lg text-xs"><ScrollText className="w-3 h-3 mr-1" />Contratti</TabsTrigger>
          <TabsTrigger value="search" className="rounded-lg text-xs"><Search className="w-3 h-3 mr-1" />Ricerca</TabsTrigger>
        </TabsList>

        {/* VENDITE */}
        <TabsContent value="sales" className="space-y-3 mt-4">
          {/* RESOCONTO INCASSI REALI & SCONTI: GIORNO · MESE · ANNO */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {[
              {
                key: "day",
                label: periodSummaries.dayLabel,
                Icon: Calendar,
                iconClass: "text-emerald-600",
                active: sDay === periodSummaries.refDay && sMonth === periodSummaries.refMonth && sYear === periodSummaries.refYear,
                activeClass: "border-emerald-500 ring-2 ring-emerald-500/20",
                hoverClass: "hover:border-emerald-400",
                metrics: periodSummaries.day,
                onClick: () => {
                  setSDay(periodSummaries.refDay);
                  setSMonth(periodSummaries.refMonth);
                  setSYear(periodSummaries.refYear);
                },
              },
              {
                key: "month",
                label: periodSummaries.monthLabel,
                Icon: CalendarDays,
                iconClass: "text-blue-600",
                active: !sDay && sMonth === periodSummaries.refMonth && sYear === periodSummaries.refYear,
                activeClass: "border-blue-500 ring-2 ring-blue-500/20",
                hoverClass: "hover:border-blue-400",
                metrics: periodSummaries.month,
                onClick: () => {
                  setSDay("");
                  setSMonth(periodSummaries.refMonth);
                  setSYear(periodSummaries.refYear);
                },
              },
              {
                key: "year",
                label: periodSummaries.yearLabel,
                Icon: CalendarRange,
                iconClass: "text-secondary",
                active: !sDay && sMonth === "all" && sYear === periodSummaries.refYear,
                activeClass: "border-secondary ring-2 ring-secondary/25",
                hoverClass: "hover:border-secondary",
                metrics: periodSummaries.year,
                onClick: () => {
                  setSDay("");
                  setSMonth("all");
                  setSYear(periodSummaries.refYear);
                },
              },
            ].map(({ key, label, Icon, iconClass, active, activeClass, hoverClass, metrics: m, onClick }) => (
              <button
                key={key}
                type="button"
                onClick={onClick}
                className={cn(
                  "text-left bg-card rounded-2xl p-3.5 border shadow-sm transition-all flex flex-col justify-between",
                  hoverClass,
                  active ? activeClass : "border-border"
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      <Icon className={cn("w-3.5 h-3.5", iconClass)} /> {label}
                    </span>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      {m.pos.salesCount} vend.
                    </span>
                  </div>
                  <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums leading-tight">
                    €{m.totalCollected.toFixed(2)}
                  </p>
                </div>

                <div className="mt-2 pt-2 border-t border-border/70 space-y-1 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Banco (Lordo)</span>
                    <span className="font-semibold text-foreground">€{m.pos.grossBeforeDiscount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-rose-600 font-medium">
                      Sconti {m.pos.discountedSalesCount > 0 ? `(${m.pos.discountedSalesCount})` : ""}
                    </span>
                    <span className="font-bold text-rose-600">−€{m.pos.discountsTotal.toFixed(2)}</span>
                  </div>
                  {m.pos.returnsTotal > 0 && (
                    <div className="flex justify-between text-orange-600">
                      <span>Storni ({m.pos.returnsCount})</span>
                      <span className="font-bold">−€{m.pos.returnsTotal.toFixed(2)}</span>
                    </div>
                  )}
                  {m.invoicesCount > 0 && (
                    <div className="flex justify-between text-purple-700 dark:text-purple-400">
                      <span>Fatture ({m.invoicesCount})</span>
                      <span className="font-bold">+€{m.invoicesTotal.toFixed(2)}</span>
                    </div>
                  )}
                  {m.contractsPaymentsCount > 0 && (
                    <div className="flex justify-between text-teal-700 dark:text-teal-400">
                      <span>Contratti ({m.contractsPaymentsCount} pag.)</span>
                      <span className="font-bold">+€{m.contractsTotal.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 pt-1 border-t border-border/50 text-[11px] text-muted-foreground">
                    <span className="text-emerald-700 font-semibold">Cont: €{m.totalCash.toFixed(2)}</span>
                    <span className="text-blue-700 font-semibold">POS: €{m.totalPos.toFixed(2)}</span>
                    {Math.abs(m.totalBonifico) > 0.009 && (
                      <span className="text-indigo-700 font-semibold">Bon: €{m.totalBonifico.toFixed(2)}</span>
                    )}
                    {Math.abs(m.totalUnspecified) > 0.009 && (
                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                        Non spec.: €{m.totalUnspecified.toFixed(2)}
                      </span>
                    )}
                  </div>
                  {m.pendingDdtsCount > 0 && (
                    <div className="flex justify-between text-[11px] text-amber-700 dark:text-amber-400 pt-0.5">
                      <span>DDT da fatt./scontr. ({m.pendingDdtsCount})</span>
                      <span className="font-bold">€{m.pendingDdtsTotal.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>

          {/* FILTRI RAPIDI PERIODO + SCONTO + STAMPA RESOCONTO */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={applyTodayFilter} className="rounded-xl h-8 text-xs font-semibold">
              Oggi
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={applyThisMonthFilter} className="rounded-xl h-8 text-xs font-semibold">
              Questo Mese
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={applyThisYearFilter} className="rounded-xl h-8 text-xs font-semibold">
              Quest&apos;Anno
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={clearDateFilter} className="rounded-xl h-8 text-xs font-semibold">
              Tutto
            </Button>
            <Button
              type="button"
              variant={sDiscountOnly ? "default" : "outline"}
              size="sm"
              onClick={() => setSDiscountOnly(v => !v)}
              className={cn(
                "rounded-xl h-8 text-xs font-semibold",
                sDiscountOnly && "bg-rose-600 hover:bg-rose-700 text-white"
              )}
            >
              <Tag className="w-3 h-3 mr-1" /> Solo con sconto
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPrintingDoc({
                  kind: "sales_report",
                  data: {
                    periodLabel: activePeriodLabel,
                    metrics: filteredFullMetrics,
                    salesList: filteredSales,
                    returnsList: filteredReturns,
                    invoicesList: filteredInvoicesForReport,
                    contractPaymentsList: filteredContractPaymentsForReport,
                    pendingDdtsList: filteredPendingDdtsForReport,
                  },
                });
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="rounded-xl h-8 text-xs font-bold ml-auto bg-secondary/10 hover:bg-secondary/20 border-secondary/30"
            >
              <Printer className="w-3.5 h-3.5 mr-1" /> Stampa Resoconto
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="relative sm:col-span-2">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input value={sSearch} onChange={e => setSSearch(e.target.value)} placeholder="Cerca in vendite (N° ricevuta, articolo, barcode, sconto, POS, contanti...)" className="pl-9 rounded-xl h-11 bg-background" />
            </div>
            <Select value={sPayment} onValueChange={setSPayment}>
              <SelectTrigger className="rounded-xl h-11 bg-background">
                <SelectValue placeholder="Pagamento" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tutti i pagamenti</SelectItem>
                <SelectItem value="contanti">Solo Contanti</SelectItem>
                <SelectItem value="pos">Solo Carta / POS</SelectItem>
                <SelectItem value="bonifico">Solo Bonifico</SelectItem>
                <SelectItem value="unspecified">Non specificato</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DateFilters day={sDay} month={sMonth} year={sYear} setDay={setSDay} setMonth={setSMonth} setYear={setSYear} />

          {/* RIEPILOGO DETTAGLIATO DELLA SELEZIONE ATTUALE */}
          <div className="bg-card rounded-xl p-3.5 border border-border space-y-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Resoconto: <strong className="text-foreground">{activePeriodLabel}</strong> · {filteredSales.length} vendite
                {filteredFullMetrics.pos.discountedSalesCount > 0 && (
                  <span className="text-rose-600"> ({filteredFullMetrics.pos.discountedSalesCount} con sconto)</span>
                )}
                {filteredReturns.length > 0 && (
                  <span className="text-orange-700"> · {filteredReturns.length} {filteredReturns.length === 1 ? "storno" : "storni"}</span>
                )}
              </span>
              <span className="font-black text-base text-emerald-700 dark:text-emerald-400">
                Incasso Reale: €{filteredFullMetrics.totalCollected.toFixed(2)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs border-t border-border/70 pt-2">
              <span className="text-muted-foreground">
                Banco (Lordo): <strong className="text-foreground">€{filteredFullMetrics.pos.grossBeforeDiscount.toFixed(2)}</strong>
              </span>
              <span className="text-rose-600 font-semibold">
                Sconti: −€{filteredFullMetrics.pos.discountsTotal.toFixed(2)}
                {filteredFullMetrics.pos.discountsTotal > 0 ? ` (${filteredFullMetrics.pos.avgDiscountPct.toFixed(1)}%)` : ""}
              </span>
              {filteredReturns.length > 0 && (
                <span className="text-orange-700 font-semibold">
                  Storni: −€{filteredFullMetrics.pos.returnsTotal.toFixed(2)}
                </span>
              )}
              {filteredFullMetrics.invoicesCount > 0 && (
                <span className="text-purple-700 dark:text-purple-400 font-semibold">
                  Fatture ({filteredFullMetrics.invoicesCount}): +€{filteredFullMetrics.invoicesTotal.toFixed(2)}
                </span>
              )}
              {filteredFullMetrics.contractsPaymentsCount > 0 && (
                <span className="text-teal-700 dark:text-teal-400 font-semibold">
                  Contratti ({filteredFullMetrics.contractsPaymentsCount} pag.): +€{filteredFullMetrics.contractsTotal.toFixed(2)}
                </span>
              )}
              <span className="text-emerald-700 font-semibold">
                Contanti: €{filteredFullMetrics.totalCash.toFixed(2)}
              </span>
              <span className="text-blue-700 font-semibold">
                POS: €{filteredFullMetrics.totalPos.toFixed(2)}
              </span>
              {Math.abs(filteredFullMetrics.totalBonifico) > 0.009 && (
                <span className="text-indigo-700 font-semibold">
                  Bonifico: €{filteredFullMetrics.totalBonifico.toFixed(2)}
                </span>
              )}
              {Math.abs(filteredFullMetrics.totalUnspecified) > 0.009 && (
                <span className="text-amber-700 dark:text-amber-400 font-semibold">
                  Non spec.: €{filteredFullMetrics.totalUnspecified.toFixed(2)}
                </span>
              )}
              {filteredFullMetrics.pendingDdtsCount > 0 && (
                <span className="text-amber-800 dark:text-amber-300 font-semibold">
                  · DDT da fatt./scontr. ({filteredFullMetrics.pendingDdtsCount}): €{filteredFullMetrics.pendingDdtsTotal.toFixed(2)}
                </span>
              )}
            </div>
          </div>
          {salesAndReturns.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">Nessuna vendita o storno trovato</p>
          ) : salesAndReturns.map(entry =>
            entry._entryKind === "sale" ? (
              <SaleCard
                key={`s-${entry.id}`}
                sale={entry}
                onDelete={handleDeleteSale}
                onEdit={setEditingSale}
                onPrint={(s) => { setPrintingDoc({ kind: "sale", data: s }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
              />
            ) : (
              <ReturnCard
                key={`r-${entry.id}`}
                ret={entry}
                onDelete={handleDeleteReturn}
                onPrint={(r) => { setPrintingDoc({ kind: "return", data: r }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
              />
            )
          )}
        </TabsContent>

        {/* ACQUISTI */}
        <TabsContent value="purchases" className="space-y-3 mt-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={pSearch} onChange={e => setPSearch(e.target.value)} placeholder="Cerca in acquisti (fornitore, fattura, articolo...)" className="pl-9 rounded-xl h-11 bg-background" />
          </div>
          <DateFilters day={pDay} month={pMonth} year={pYear} setDay={setPDay} setMonth={setPMonth} setYear={setPYear} />
          <div className="bg-card rounded-xl p-3 border border-border flex justify-between text-sm">
            <span className="text-muted-foreground">{filteredPurchases.length} acquisti</span>
            <span className="font-bold">Totale: €{filteredPurchases.reduce((s, v) => s + (Number(v.total) || 0), 0).toFixed(2)}</span>
          </div>
          {filteredPurchases.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">Nessun acquisto trovato</p>
          ) : filteredPurchases.map(p => (
            <PurchaseCard
              key={p.id}
              purchase={p}
              onDelete={handleDeletePurchase}
              onEdit={setEditingPurchase}
              onPrint={(pur) => { setPrintingDoc({ kind: "purchase", data: pur }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            />
          ))}
        </TabsContent>

        {/* DDT */}
        <TabsContent value="ddts" className="space-y-3 mt-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={dSearch} onChange={e => setDSearch(e.target.value)} placeholder="Cerca in DDT (N° documento, destinatario, articolo...)" className="pl-9 rounded-xl h-11 bg-background" />
          </div>
          <DateFilters day={dDay} month={dMonth} year={dYear} setDay={setDDay} setMonth={setDMonth} setYear={setDYear} />
          <div className="bg-card rounded-xl p-3 border border-border flex justify-between text-sm">
            <span className="text-muted-foreground">{filteredDdts.length} DDT</span>
            <span className="font-bold">Totale: €{filteredDdts.reduce((s, v) => s + (Number(v.total) || 0), 0).toFixed(2)}</span>
          </div>
          {filteredDdts.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">Nessun DDT trovato</p>
          ) : filteredDdts.map(ddt => (
            <DdtCard
              key={ddt.id}
              ddt={ddt}
              onDelete={handleDeleteDdt}
              onEdit={setEditingDdt}
              onEmitInvoice={handleEmitInvoiceForDdt}
              onEmitReceipt={handleEmitReceiptForDdt}
              onPrint={(d) => { setPrintingDoc({ kind: "ddt", data: d }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            />
          ))}
        </TabsContent>

        {/* CONTRATTI */}
        <TabsContent value="contracts" className="space-y-3 mt-4">
          <Input value={cSearch} onChange={e => setCSearch(e.target.value)} placeholder="Cerca per cliente, N°, luogo..." className="rounded-xl" />
          <DateFilters day={cDay} month={cMonth} year={cYear} setDay={setCDay} setMonth={setCMonth} setYear={setCYear} />
          <div className="bg-card rounded-xl p-3 border border-border flex flex-wrap justify-between gap-2 text-xs sm:text-sm">
            <span className="text-muted-foreground">{filteredContracts.length} contratti trovati</span>
            <div className="flex flex-wrap gap-3">
              <span className="text-muted-foreground">
                Valore: <strong className="text-foreground">€{filteredContracts.reduce((s, c) => s + (Number(c.total) || 0), 0).toFixed(2)}</strong>
              </span>
              <span className="text-emerald-700 font-bold">
                Incassato: €{filteredContracts.reduce((s, c) => s + (Number(c.deposit) || 0), 0).toFixed(2)}
              </span>
              <span className="text-amber-700 font-semibold">
                Residuo: €{filteredContracts.reduce((s, c) => s + Math.max(0, (Number(c.total) || 0) - (Number(c.deposit) || 0)), 0).toFixed(2)}
              </span>
            </div>
          </div>
          {filteredContracts.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">Nessun contratto trovato</p>
          ) : filteredContracts.map(c => (
            <div key={c.id} className="bg-card rounded-xl border border-border shadow-sm p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold">{c.customer_name}</p>
                  <p className="text-xs text-muted-foreground">N° {c.contract_number || "—"} · {c.contract_date ? safeFormatDate(c.contract_date) : ""}</p>
                  {c.event_location && <p className="text-xs text-muted-foreground">{c.event_location}{c.event_date ? ` – ${safeFormatDate(c.event_date)}` : ""}</p>}
                </div>
                <div className="text-right">
                  <p className="font-bold">€{(Number(c.total) || 0).toFixed(2)}</p>
                  <p className="text-xs text-muted-foreground">Acc: €{(Number(c.deposit) || 0).toFixed(2)}</p>
                  <div className="flex gap-1 mt-2 justify-end flex-wrap">
                    <Button size="sm" variant="outline" onClick={() => handleDownloadContractPdf(c)} title="Scarica PDF a Colori">
                      <FileDown className="w-3 h-3 mr-1" /> PDF
                    </Button>
                    <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => handleSendContractPdfEmail(c)} title="Invia in PDF a Colori via Email">
                      <Mail className="w-3 h-3 mr-1" /> Invia PDF
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingContract(c)} title="Modifica"><Edit className="w-3 h-3" /></Button>
                    <Button size="sm" variant="destructive" onClick={() => handleDeleteContract(c)} title="Elimina"><Trash2 className="w-3 h-3" /></Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </TabsContent>

        {/* RICERCA AVANZATA */}
        <TabsContent value="search" className="mt-4">
          <AdvancedHistorySearch
            articles={allArticles}
            sales={sales}
            returns={returns}
            purchases={purchases}
            ddts={ddts}
            invoices={invoices}
            contracts={contracts}
            suppliers={suppliers}
            customers={customers}
            safeFormatDate={safeFormatDate}
            SaleCard={SaleCard}
            ReturnCard={ReturnCard}
            PurchaseCard={PurchaseCard}
            DdtCard={DdtCard}
            onEditArticle={setEditingArticle}
            onDeleteSale={handleDeleteSale}
            onEditSale={setEditingSale}
            onPrintSale={(s) => { setPrintingDoc({ kind: "sale", data: s }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            onDeleteReturn={handleDeleteReturn}
            onPrintReturn={(r) => { setPrintingDoc({ kind: "return", data: r }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            onDeletePurchase={handleDeletePurchase}
            onEditPurchase={setEditingPurchase}
            onPrintPurchase={(pur) => { setPrintingDoc({ kind: "purchase", data: pur }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            onDeleteDdt={handleDeleteDdt}
            onEditDdt={setEditingDdt}
            onEmitInvoiceForDdt={handleEmitInvoiceForDdt}
            onEmitReceiptForDdt={handleEmitReceiptForDdt}
            onPrintDdt={(d) => { setPrintingDoc({ kind: "ddt", data: d }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            onDownloadContractPdf={handleDownloadContractPdf}
            onSendContractPdfEmail={handleSendContractPdfEmail}
            onEditContract={setEditingContract}
            onDeleteContract={handleDeleteContract}
          />
        </TabsContent>
      </Tabs>

      {editingSale && (
        <SaleEditModal
          sale={editingSale}
          articles={allArticles}
          onClose={() => setEditingSale(null)}
          onSave={() => { setEditingSale(null); loadData(); }}
          onPreview={(s) => { setEditingSale(null); setPrintingDoc({ kind: "sale", data: s }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
        />
      )}
      {editingPurchase && (
        <PurchaseEditModal
          purchase={editingPurchase}
          articles={allArticles}
          suppliers={suppliers}
          onClose={() => setEditingPurchase(null)}
          onSave={() => { setEditingPurchase(null); loadData(); }}
          onPreview={(p) => { setEditingPurchase(null); setPrintingDoc({ kind: "purchase", data: p }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
        />
      )}
      {editingDdt && (
        <DDTEditModal
          ddt={editingDdt}
          articles={allArticles}
          onClose={() => setEditingDdt(null)}
          onSave={() => { setEditingDdt(null); loadData(); }}
          onPreview={(d) => { setEditingDdt(null); setPrintingDoc({ kind: "ddt", data: d }); window.scrollTo({ top: 0, behavior: "smooth" }); }}
        />
      )}
      {editingContract && (
        <ContractEditModal
          contract={editingContract}
          onClose={() => setEditingContract(null)}
          onSave={() => { setEditingContract(null); loadData(); }}
        />
      )}
      {editingArticle && (
        <ArticleForm
          article={editingArticle}
          onClose={() => setEditingArticle(null)}
          onSave={() => { setEditingArticle(null); loadData(); }}
        />
      )}
      {contractEmailModal && (
        <ContractEmailModal
          pdfResult={contractEmailModal.pdfResult}
          emailContent={contractEmailModal.emailContent}
          onClose={() => setContractEmailModal(null)}
        />
      )}

      {/* MODALE EMISSIONE FATTURA / SCONTRINO DA DDT CON SCELTA METODO PAGAMENTO */}
      {ddtEmitModal && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4"
          onClick={() => !ddtEmitting && setDdtEmitModal(null)}
        >
          <div
            className="bg-card w-full sm:max-w-md rounded-2xl border border-border shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-muted/50 border-b border-border flex items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-base text-foreground">
                  {ddtEmitModal.kind === "invoice"
                    ? `Emetti Fattura da DDT N° ${ddtEmitModal.ddt.docNumber || "—"}`
                    : `Emetti Scontrino da DDT N° ${ddtEmitModal.ddt.docNumber || "—"}`}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Destinatario: {ddtEmitModal.ddt.customer?.name || "—"} · Totale: €{(Number(ddtEmitModal.ddt.total) || 0).toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !ddtEmitting && setDdtEmitModal(null)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {ddtEmitModal.kind === "invoice" && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Numero Fattura *</Label>
                  <Input
                    value={ddtEmitInvoiceNumber}
                    onChange={e => setDdtEmitInvoiceNumber(e.target.value)}
                    placeholder="es. 01/2026"
                    className="rounded-xl h-10 bg-background"
                    autoFocus
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Metodo di Pagamento (per resoconto incassi)</Label>
                <div className={cn("grid gap-2", ddtEmitModal.kind === "invoice" ? "grid-cols-3" : "grid-cols-2")}>
                  <Button
                    type="button"
                    variant={ddtEmitPaymentMethod === "contanti" ? "default" : "outline"}
                    onClick={() => setDdtEmitPaymentMethod("contanti")}
                    className={ddtEmitPaymentMethod === "contanti" ? "h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs" : "h-10 rounded-xl font-semibold text-xs"}
                  >
                    <Banknote className="w-4 h-4 mr-1" /> Contanti
                  </Button>
                  <Button
                    type="button"
                    variant={ddtEmitPaymentMethod === "pos" ? "default" : "outline"}
                    onClick={() => setDdtEmitPaymentMethod("pos")}
                    className={ddtEmitPaymentMethod === "pos" ? "h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs" : "h-10 rounded-xl font-semibold text-xs"}
                  >
                    <CreditCard className="w-4 h-4 mr-1" /> Carta / POS
                  </Button>
                  {ddtEmitModal.kind === "invoice" && (
                    <Button
                      type="button"
                      variant={ddtEmitPaymentMethod === "bonifico" ? "default" : "outline"}
                      onClick={() => setDdtEmitPaymentMethod("bonifico")}
                      className={ddtEmitPaymentMethod === "bonifico" ? "h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs" : "h-10 rounded-xl font-semibold text-xs"}
                    >
                      <Landmark className="w-4 h-4 mr-1" /> Bonifico
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={ddtEmitting}
                  onClick={() => setDdtEmitModal(null)}
                  className="flex-1 h-11 rounded-xl font-semibold"
                >
                  Annulla
                </Button>
                <Button
                  type="button"
                  disabled={ddtEmitting}
                  onClick={handleConfirmDdtEmit}
                  className="flex-[2] h-11 rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-extrabold"
                >
                  {ddtEmitting
                    ? "Emissione..."
                    : ddtEmitModal.kind === "invoice"
                      ? "Conferma ed Emetti Fattura"
                      : "Conferma ed Emetti Scontrino"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
