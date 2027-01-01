import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { X, Trash2, Check, Mail, FileDown } from "lucide-react";
import { toast } from "sonner";
import { generateContractColorPdf, buildContractEmailContent } from "../utils/contractPdf";
import ContractEmailModal from "./ContractEmailModal";

export default function ContractEditModal({ contract, onClose, onSave }) {
  const [form, setForm] = useState({ ...contract });
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailModalData, setEmailModalData] = useState(null);

  const set = (field, value) => setForm(p => ({ ...p, [field]: value }));

  const handleSave = async () => {
    setSaving(true);
    const paidTotal = Array.isArray(form.deposits) ? form.deposits.reduce((acc, d) => acc + (Number(d.amount) || 0), 0) : 0;
    await base44.entities.Contract.update(contract.id, { ...form, deposit: paidTotal });
    setSaving(false);
    toast.success("Contratto aggiornato!");
    onSave();
  };

  const handleDownloadPdf = async () => {
    try {
      setSending(true);
      const paidTotal = Array.isArray(form.deposits) ? form.deposits.reduce((acc, d) => acc + (Number(d.amount) || 0), 0) : 0;
      const pdfRes = await generateContractColorPdf({ ...form, deposit: paidTotal });
      pdfRes.doc.save(pdfRes.fileName);
      toast.success(`PDF a colori "${pdfRes.fileName}" scaricato!`);
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la generazione del PDF");
    } finally {
      setSending(false);
    }
  };

  const handleSendPdfEmail = async () => {
    try {
      setSending(true);
      const paidTotal = Array.isArray(form.deposits) ? form.deposits.reduce((acc, d) => acc + (Number(d.amount) || 0), 0) : 0;
      const updatedPayload = { ...form, deposit: paidTotal };
      await base44.entities.Contract.update(contract.id, updatedPayload);

      const pdfRes = await generateContractColorPdf(updatedPayload);
      const emailContent = buildContractEmailContent(updatedPayload, pdfRes.fileName);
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
          setSending(false);
          return;
        } catch {
          // fallback to modal
        }
      }

      setEmailModalData({ pdfResult: pdfRes, emailContent });
      toast.success("Contratto trasformato in PDF a colori!");
    } catch (err) {
      console.error(err);
      toast.error("Errore durante la creazione del PDF");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-2 md:p-4">
      <div
        className="bg-card w-full md:max-w-lg rounded-2xl max-h-[90vh] overflow-y-auto shadow-2xl border border-border"
        style={{ maxHeight: "85vh" }}
      >
        <div className="sticky top-0 bg-card border-b border-border px-4 py-3 flex items-center justify-between gap-2 z-10">
          <h2 className="font-bold text-base truncate">Modifica Contratto</h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleDownloadPdf}
              disabled={sending}
              className="rounded-xl font-bold"
              title="Scarica PDF a Colori"
            >
              <FileDown className="w-4 h-4 mr-1" />
              PDF
            </Button>
            <Button
              size="sm"
              onClick={handleSendPdfEmail}
              disabled={sending}
              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              title="Trasforma in PDF a Colori e Invia Email"
            >
              <Mail className="w-4 h-4 mr-1" />
              Invia PDF
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-bold"
            >
              <Check className="w-4 h-4 mr-1" />
              {saving ? "..." : "Salva"}
            </Button>
            <button onClick={onClose} className="p-2 hover:bg-muted rounded-lg"><X className="w-5 h-5" /></button>
          </div>
        </div>
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>N° Contratto</Label><Input value={form.contract_number || ""} onChange={e => set("contract_number", e.target.value)} className="rounded-xl" /></div>
            <div><Label>Data Contratto</Label><Input type="date" value={form.contract_date || ""} onChange={e => set("contract_date", e.target.value)} className="rounded-xl" /></div>
          </div>
          <div><Label>Nome Cliente *</Label><Input value={form.customer_name || ""} onChange={e => set("customer_name", e.target.value)} className="rounded-xl" /></div>
          <div><Label>Indirizzo</Label><Input value={form.customer_address || ""} onChange={e => set("customer_address", e.target.value)} className="rounded-xl" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Telefono</Label><Input value={form.customer_phone || ""} onChange={e => set("customer_phone", e.target.value)} className="rounded-xl" /></div>
            <div><Label>Email</Label><Input type="email" value={form.customer_email || ""} onChange={e => set("customer_email", e.target.value)} className="rounded-xl" /></div>
          </div>
          <div><Label>Luogo Servizio</Label><Input value={form.event_location || ""} onChange={e => set("event_location", e.target.value)} className="rounded-xl" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Data Evento</Label><Input type="date" value={form.event_date || ""} onChange={e => set("event_date", e.target.value)} className="rounded-xl" /></div>
            <div><Label>Ora Evento</Label><Input type="time" value={form.event_time || ""} onChange={e => set("event_time", e.target.value)} className="rounded-xl" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Totale Lordo (€)</Label>
              <Input type="number" step="0.01" value={form.total || 0} onChange={e => set("total", parseFloat(e.target.value) || 0)} className="rounded-xl font-bold" />
            </div>
            <div>
              <Label>Sconto (€)</Label>
              <Input type="number" step="0.01" value={form.discount || 0} onChange={e => set("discount", parseFloat(e.target.value) || 0)} className="rounded-xl text-destructive font-bold" />
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <div className="flex justify-between items-center bg-emerald-50/50 p-2 rounded-lg border border-emerald-100">
              <Label className="text-emerald-700 font-extrabold uppercase text-[11px] tracking-widest pl-1">Cronologia Pagamenti</Label>
              <div className="flex gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => {
                  const currentBalance = Math.max(0, ((form.total || 0) - (form.discount || 0)) - (Array.isArray(form.deposits) ? form.deposits.reduce((acc, d) => acc + (d.amount || 0), 0) : 0));
                  if (currentBalance > 0) {
                    const deps = Array.isArray(form.deposits) ? [...form.deposits] : [];
                    deps.push({ date: new Date().toISOString().slice(0, 10), amount: currentBalance, payment_method: "contanti" });
                    set("deposits", deps);
                  }
                }} className="h-7 text-[10px] px-2.5 bg-emerald-100/50 hover:bg-emerald-200/50 text-emerald-700 border border-emerald-200 rounded-md font-bold transition-colors">
                  + REGISTRA SALDO
                </Button>
                <Button variant="ghost" size="sm" onClick={() => {
                  const deps = Array.isArray(form.deposits) ? [...form.deposits] : [];
                  deps.push({ date: new Date().toISOString().slice(0, 10), amount: 0, payment_method: "contanti" });
                  set("deposits", deps);
                }} className="h-7 text-[10px] px-2.5 bg-white shadow-sm hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md font-bold transition-colors">
                  + ACCONTO
                </Button>
              </div>
            </div>

            {Array.isArray(form.deposits) && form.deposits.length > 0 ? (
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {form.deposits.map((d, i) => (
                  <div key={i} className="flex flex-wrap sm:flex-nowrap gap-1.5 items-center bg-muted/30 p-2 rounded-lg border border-border/50">
                    <Input type="date" value={d.date} onChange={e => {
                      const copy = [...form.deposits];
                      copy[i] = { ...copy[i], date: e.target.value };
                      set("deposits", copy);
                    }} className="h-8 text-xs rounded-md w-32" />
                    <Select
                      value={d.payment_method || "unspecified"}
                      onValueChange={v => {
                        const copy = [...form.deposits];
                        copy[i] = { ...copy[i], payment_method: v === "unspecified" ? "" : v };
                        set("deposits", copy);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs rounded-md w-28 bg-background">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="contanti">Contanti</SelectItem>
                        <SelectItem value="pos">Carta / POS</SelectItem>
                        <SelectItem value="bonifico">Bonifico</SelectItem>
                        <SelectItem value="unspecified">Non spec.</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input type="number" step="0.01" value={d.amount} onChange={e => {
                      const copy = [...form.deposits];
                      copy[i] = { ...copy[i], amount: parseFloat(e.target.value) || 0 };
                      set("deposits", copy);
                    }} className="h-8 text-xs rounded-md flex-1 min-w-[70px] text-right font-bold text-emerald-600" />
                    <button type="button" onClick={() => {
                      const copy = form.deposits.filter((_, idx) => idx !== i);
                      set("deposits", copy);
                    }} className="text-destructive p-1 hover:bg-destructive/10 rounded"><Trash2 className="w-3 h-3" /></button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground text-center py-2 italic">Nessun acconto registrato</p>
            )}
          </div>

          <div><Label>Stato</Label>
            <Select value={form.status || "bozza"} onValueChange={v => set("status", v)}>
              <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="bozza">Bozza</SelectItem>
                <SelectItem value="confermato">Confermato</SelectItem>
                <SelectItem value="completato">Completato</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div><Label>Note</Label><Textarea value={form.notes || ""} onChange={e => set("notes", e.target.value)} rows={2} className="rounded-xl text-sm" /></div>

          <div className="bg-muted/50 p-3 rounded-xl border border-border space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Totale Netto</span>
              <span>€{((form.total || 0) - (form.discount || 0)).toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-xs text-emerald-600 font-medium">
              <span>Pagato</span>
              <span>€{(Array.isArray(form.deposits) ? form.deposits.reduce((acc, d) => acc + (d.amount || 0), 0) : 0).toFixed(2)}</span>
            </div>
            <div className="flex justify-between font-bold text-sm pt-1 border-t border-border/50">
              <span>Saldo Rimanente</span>
              <span className="text-primary font-black">€{Math.max(0, ((form.total || 0) - (form.discount || 0)) - (Array.isArray(form.deposits) ? form.deposits.reduce((acc, d) => acc + (d.amount || 0), 0) : 0)).toFixed(2)}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={handleSave} disabled={saving} className="h-12 rounded-xl bg-secondary hover:bg-secondary/90 text-secondary-foreground font-semibold">
              {saving ? "Salvataggio..." : "Salva Modifiche"}
            </Button>
            <Button onClick={handleSendPdfEmail} disabled={sending} className="h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              <Mail className="w-4 h-4 mr-1.5" /> {sending ? "..." : "Invia in PDF a Colori"}
            </Button>
          </div>
        </div>
      </div>

      {emailModalData && (
        <ContractEmailModal
          pdfResult={emailModalData.pdfResult}
          emailContent={emailModalData.emailContent}
          onClose={() => setEmailModalData(null)}
        />
      )}
    </div>
  );
}
