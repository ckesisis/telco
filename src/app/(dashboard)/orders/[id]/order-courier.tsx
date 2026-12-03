"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CopyButton } from "@/components/shared/copy-field";
import { COURIER_CARRIER_LABELS, COURIER_CARRIERS } from "@/config/courier-carriers";
import type { CourierCarrier } from "@/generated/prisma/client";

export type ShipmentRow = {
  id: string;
  carrier: CourierCarrier;
  trackingNumber: string;
  comments: string | null;
  createdBy: string | null;
  createdAt: string;
};

function downloadPdf(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function OrderCourier({
  orderId,
  shipments,
  canManage,
  voucherReady,
  voucherMissing,
  defaultComments,
  defaultPickupDate,
}: {
  orderId: string;
  shipments: ShipmentRow[];
  canManage: boolean;
  voucherReady: boolean;
  voucherMissing: string[];
  defaultComments: string;
  defaultPickupDate: string;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);
  const [carrier, setCarrier] = useState<CourierCarrier>("speedex");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [comments, setComments] = useState("");
  const [pieces, setPieces] = useState("1");
  const [weightKg, setWeightKg] = useState("2");
  const [codEuros, setCodEuros] = useState("0");
  const [voucherComments, setVoucherComments] = useState(defaultComments);
  const [pickupDate, setPickupDate] = useState(defaultPickupDate);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  function resetManual() {
    setAdding(false);
    setCarrier("speedex");
    setTrackingNumber("");
    setComments("");
    setError("");
  }

  function resetVoucher() {
    setCreating(false);
    setCarrier("speedex");
    setPieces("1");
    setWeightKg(carrier === "acs" ? "0.5" : "2");
    setCodEuros("0");
    setVoucherComments(defaultComments);
    setPickupDate(defaultPickupDate);
    setError("");
  }

  function onCarrierChange(value: CourierCarrier) {
    setCarrier(value);
    setWeightKg(value === "acs" ? "0.5" : "2");
  }

  async function post(body: object) {
    setBusy(true);
    const res = await fetch("/api/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Σφάλμα");
      return null;
    }
    return res.json();
  }

  async function handleAdd() {
    if (!trackingNumber.trim()) {
      setError("Συμπληρώστε αριθμό αποστολής");
      return;
    }
    const ok = await post({ action: "add-shipment", orderId, carrier, trackingNumber, comments });
    if (ok) resetManual();
    else return;
    router.refresh();
  }

  async function handleCreateVoucher() {
    setError("");
    setInfo("");
    const result = await post({
      action: "create-voucher",
      orderId,
      carrier,
      pieces: Number(pieces) || 1,
      weightKg: Number(weightKg),
      codEuros: Number(codEuros),
      comments: voucherComments,
      pickupDate,
    });
    if (!result) return;
    if (result.pdfBase64) {
      downloadPdf(result.pdfBase64, result.filename ?? "voucher.pdf");
    } else if (result.printError) {
      setInfo(`Το voucher δημιουργήθηκε. Εκτύπωση: ${result.printError}`);
    }
    resetVoucher();
    router.refresh();
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Διαγραφή αριθμού αποστολής;")) return;
    const ok = await post({ action: "delete-shipment", id });
    if (ok) router.refresh();
  }

  async function handlePrint(id: string) {
    setError("");
    const result = await post({ action: "print-shipment-label", id });
    if (!result?.pdfBase64) return;
    downloadPdf(result.pdfBase64, result.filename ?? "voucher.pdf");
  }

  return (
    <section className="px-5 py-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">Courier</h2>
        {canManage && !adding && !creating && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreating(true)}>
              Δημιουργία voucher
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" />
              Προσθήκη
            </Button>
          </div>
        )}
      </div>

      {!voucherReady && canManage && (
        <p className="mb-2 text-xs text-amber-700">
          Για δημιουργία voucher λείπουν: {voucherMissing.join(", ")}.
        </p>
      )}

      {shipments.length === 0 && !adding && !creating && (
        <p className="text-sm text-slate-500">Δεν υπάρχουν αριθμοί αποστολής.</p>
      )}

      {shipments.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {shipments.map((shipment) => (
            <li key={shipment.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0 space-y-0.5">
                <p className="flex flex-wrap items-center gap-x-2">
                  <span className="font-medium text-slate-900">
                    {COURIER_CARRIER_LABELS[shipment.carrier]}
                  </span>
                  <span className="inline-flex items-center gap-0.5 tabular-nums">
                    <span className="select-all">{shipment.trackingNumber}</span>
                    <CopyButton value={shipment.trackingNumber} label="Αριθμός αποστολής" />
                  </span>
                </p>
                {shipment.comments && (
                  <p className="whitespace-pre-wrap text-slate-700">{shipment.comments}</p>
                )}
                <p className="text-xs text-slate-500">
                  {[shipment.createdBy, shipment.createdAt].filter(Boolean).join(" · ")}
                </p>
              </div>
              {canManage && (
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => handlePrint(shipment.id)}
                    aria-label="Εκτύπωση voucher"
                  >
                    <Printer className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleDelete(shipment.id)}
                    aria-label="Διαγραφή αριθμού αποστολής"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <div className="mt-3 space-y-3 rounded-md border border-slate-200 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Courier</Label>
              <Select value={carrier} onValueChange={(v) => onCarrierChange(v as CourierCarrier)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COURIER_CARRIERS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {COURIER_CARRIER_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Τεμάχια</Label>
              <Input
                type="number"
                min={1}
                value={pieces}
                onChange={(e) => setPieces(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Βάρος (kg)</Label>
              <Input
                type="number"
                min={0.01}
                step={0.01}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Αντικαταβολή (€)</Label>
              <Input
                type="number"
                min={0}
                step={0.01}
                value={codEuros}
                onChange={(e) => setCodEuros(e.target.value)}
              />
            </div>
            {carrier === "acs" && (
              <div className="space-y-2 sm:col-span-2">
                <Label>Ημερομηνία παραλαβής (ACS)</Label>
                <Input type="date" value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} />
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label>Σχόλια παράδοσης</Label>
            <Textarea value={voucherComments} onChange={(e) => setVoucherComments(e.target.value)} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={resetVoucher}>
              Άκυρο
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleCreateVoucher}
              disabled={busy || !voucherReady}
            >
              {busy ? "Δημιουργία..." : "Δημιουργία"}
            </Button>
          </div>
        </div>
      )}

      {adding && (
        <div className="mt-3 space-y-3 rounded-md border border-slate-200 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Courier</Label>
              <Select value={carrier} onValueChange={(v) => setCarrier(v as CourierCarrier)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COURIER_CARRIERS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {COURIER_CARRIER_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Αριθμός Αποστολής *</Label>
              <Input
                value={trackingNumber}
                onChange={(e) => {
                  setTrackingNumber(e.target.value);
                  setError("");
                }}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Σχόλια</Label>
            <Textarea value={comments} onChange={(e) => setComments(e.target.value)} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={resetManual}>
              Άκυρο
            </Button>
            <Button type="button" size="sm" onClick={handleAdd} disabled={busy}>
              {busy ? "Αποθήκευση..." : "Αποθήκευση"}
            </Button>
          </div>
        </div>
      )}
      {!adding && !creating && error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {info && <p className="mt-2 text-sm text-amber-800">{info}</p>}
    </section>
  );
}