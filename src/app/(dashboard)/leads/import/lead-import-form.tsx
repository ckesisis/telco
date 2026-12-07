"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LeadImportShareStep,
  activeShares,
  initialShares,
  sharesValid,
  type ImportAgent,
  type ImportShare,
  type ShareState,
} from "./lead-import-share-step";

type Source = { id: string; name: string };
type ImportField =
  | "phone"
  | "firstName"
  | "lastName"
  | "email"
  | "postalCode"
  | "previousProvider"
  | "notes"
  | "externalId"
  | "campaignName"
  | "adsetName"
  | "adName"
  | "utmSource"
  | "utmMedium"
  | "utmCampaign"
  | "utmContent"
  | "utmTerm";

const NONE = "__none__";

type ImportFieldDef = {
  key: ImportField;
  label: string;
  required?: boolean;
  aliases: string[];
};

const CORE_FIELDS: ImportFieldDef[] = [
  { key: "phone", label: "Τηλέφωνο", required: true, aliases: ["phone", "phone_number", "phonenumber", "mobile", "msisdn", "τηλέφωνο", "τηλ"] },
  { key: "firstName", label: "Όνομα", aliases: ["firstname", "first_name", "όνομα"] },
  { key: "lastName", label: "Επώνυμο", aliases: ["lastname", "last_name", "επώνυμο"] },
  { key: "email", label: "Email", aliases: ["email"] },
  {
    key: "postalCode",
    label: "Τ.Κ.",
    aliases: [
      "postalcode",
      "postal_code",
      "postcode",
      "zip",
      "zipcode",
      "zip_code",
      "tk",
      "τκ",
      "τ.κ.",
      "ταχυδρομικός",
      "ταχυδρομικος",
      "ταχυδρομικός κωδικός",
    ],
  },
  {
    key: "previousProvider",
    label: "Προηγούμενος Πάροχος",
    aliases: ["previousprovider", "previous_provider", "προηγούμενος πάροχος", "πάροχος"],
  },
  { key: "notes", label: "Σημειώσεις", aliases: ["notes", "note"] },
  { key: "externalId", label: "Εξωτερικό ID", aliases: ["externalid", "external_id", "id"] },
];

const ATTRIBUTION_FIELDS: ImportFieldDef[] = [
  { key: "campaignName", label: "Campaign", aliases: ["campaignname", "campaign_name"] },
  { key: "adsetName", label: "Ad set", aliases: ["adsetname", "adset_name"] },
  { key: "adName", label: "Ad", aliases: ["adname", "ad_name"] },
  { key: "utmSource", label: "UTM source", aliases: ["utmsource", "utm_source"] },
  { key: "utmMedium", label: "UTM medium", aliases: ["utmmedium", "utm_medium"] },
  { key: "utmCampaign", label: "UTM campaign", aliases: ["utmcampaign", "utm_campaign"] },
  { key: "utmContent", label: "UTM content", aliases: ["utmcontent", "utm_content"] },
  { key: "utmTerm", label: "UTM term", aliases: ["utmterm", "utm_term"] },
];

const FIELDS = [...CORE_FIELDS, ...ATTRIBUTION_FIELDS];

function cleanHeader(key: string) {
  return key.replace(/^\uFEFF/, "").trim();
}

function cellValue(row: Record<string, unknown>, header: string) {
  if (!header) return "";
  const value = row[header];
  if (value == null) return "";
  return String(value).trim();
}

function normalizeHeader(header: string) {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

function guessHeader(headers: string[], aliases: string[]) {
  const wanted = new Set(aliases.map((alias) => normalizeHeader(alias)));
  return headers.find((header) => wanted.has(normalizeHeader(header))) ?? "";
}

function FieldMappingRow({
  field,
  headers,
  rows,
  mapping,
  onMappingChange,
  disabled,
}: {
  field: ImportFieldDef;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  mapping: Partial<Record<ImportField, string>>;
  onMappingChange: (key: ImportField, header: string) => void;
  disabled: boolean;
}) {
  const sample = cellValue(rows[0] ?? {}, mapping[field.key] ?? "");
  return (
    <div key={field.key} className="space-y-1">
      <Label className="text-xs text-slate-500">
        {field.label}
        {field.required ? " *" : ""}
      </Label>
      <Select
        disabled={disabled}
        value={mapping[field.key] || NONE}
        onValueChange={(value) => onMappingChange(field.key, value === NONE ? "" : value)}
      >
        <SelectTrigger>
          <SelectValue placeholder={disabled ? "Ανεβάστε αρχείο" : "—"} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>—</SelectItem>
          {headers.map((header) => (
            <SelectItem key={header} value={header}>
              {header}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {sample && <p className="truncate text-xs text-slate-400">{sample}</p>}
    </div>
  );
}

export default function LeadImportForm({
  sources,
  canShare = false,
  agents = [],
  defaultShares = [],
}: {
  sources: Source[];
  canShare?: boolean;
  agents?: ImportAgent[];
  defaultShares?: ImportShare[];
}) {
  const router = useRouter();
  const [sourceId, setSourceId] = useState(sources[0]?.id ?? "");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [mapping, setMapping] = useState<Partial<Record<ImportField, string>>>({});
  const [shares, setShares] = useState<ShareState>(() =>
    initialShares(agents, defaultShares)
  );
  const [result, setResult] = useState<string>("");
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const data = evt.target?.result;
      const workbook = XLSX.read(data, { type: "binary" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const parsed = json.map((row) => {
        const next: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(row)) {
          next[cleanHeader(key)] = value;
        }
        return next;
      });
      const fileHeaders = [...new Set(parsed.flatMap((row) => Object.keys(row)))];
      setRows(parsed);
      setHeaders(fileHeaders);
      setMapping(
        Object.fromEntries(
          FIELDS.map((field) => [field.key, guessHeader(fileHeaders, field.aliases)])
        )
      );
      setResult("");
    };
    reader.readAsBinaryString(file);
  }

  async function handleImport() {
    setLoading(true);
    const mapped = rows.map((row) => {
      const values = Object.fromEntries(
        FIELDS.map((field) => [field.key, cellValue(row, mapping[field.key] ?? "")])
      ) as Record<ImportField, string>;
      return {
        phone: values.phone,
        firstName: values.firstName || undefined,
        lastName: values.lastName || undefined,
        email: values.email || undefined,
        postalCode: values.postalCode || undefined,
        previousProvider: values.previousProvider || undefined,
        notes: values.notes || undefined,
        externalId: values.externalId || undefined,
        campaignName: values.campaignName || undefined,
        adsetName: values.adsetName || undefined,
        adName: values.adName || undefined,
        utmSource: values.utmSource || undefined,
        utmMedium: values.utmMedium || undefined,
        utmCampaign: values.utmCampaign || undefined,
        utmContent: values.utmContent || undefined,
        utmTerm: values.utmTerm || undefined,
      };
    });

    const res = await fetch("/api/v1/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "import",
        sourceId,
        rows: mapped,
        ...(canShare ? { shares: activeShares(shares) } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFailed(true);
      setResult(typeof data.error === "string" ? data.error : "Η εισαγωγή απέτυχε");
      setLoading(false);
      return;
    }
    const errors = Array.isArray(data.errors) ? data.errors : [];
    const preview = errors.slice(0, 3).join(" · ");
    const assigned = Object.entries((data.assigned ?? {}) as Record<string, number>)
      .map(([userId, count]) => {
        const agent = agents.find((item) => item.userId === userId);
        return `${agent?.name ?? userId}: ${count}`;
      })
      .join(", ");
    setFailed(false);
    setResult(
      `Δημιουργήθηκαν: ${data.created ?? 0}, Παραλείφθηκαν: ${data.skipped ?? 0}, Σφάλματα: ${errors.length}${preview ? ` (${preview})` : ""}${assigned ? ` · Μοιράστηκαν: ${assigned}` : ""}`
    );
    setLoading(false);
    router.refresh();
  }

  const phoneMapped = Boolean(mapping.phone);
  const sharingReady = !canShare || sharesValid(shares);

  return (
    <div>
      <PageHeader
        title="Εισαγωγή Leads"
        description="Ανεβάστε CSV/XLSX και αντιστοιχίστε τις στήλες (τηλέφωνο, όνομα, Τ.Κ., κ.λπ.). Το τηλέφωνο είναι υποχρεωτικό· ο Τ.Κ. είναι προαιρετικός 5ψήφιος κωδικός."
      />
      <Card className="max-w-2xl">
        <CardContent className="space-y-4 pt-6">
          <div className="space-y-2">
            <Label>Πηγή</Label>
            <Select value={sourceId} onValueChange={setSourceId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sources.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Αρχείο</Label>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFile} />
          </div>
          {rows.length > 0 && (
            <p className="text-sm text-slate-500">Βρέθηκαν {rows.length} γραμμές</p>
          )}
          <div className="space-y-4">
            <div className="space-y-3">
              <Label>Αντιστοίχιση στηλών — βασικά στοιχεία</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                {CORE_FIELDS.map((field) => (
                  <FieldMappingRow
                    key={field.key}
                    field={field}
                    headers={headers}
                    rows={rows}
                    mapping={mapping}
                    disabled={headers.length === 0}
                    onMappingChange={(key, header) =>
                      setMapping((current) => ({ ...current, [key]: header }))
                    }
                  />
                ))}
              </div>
            </div>
            {headers.length > 0 && (
              <div className="space-y-3">
                <Label>Campaign / UTM (προαιρετικά)</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {ATTRIBUTION_FIELDS.map((field) => (
                    <FieldMappingRow
                      key={field.key}
                      field={field}
                      headers={headers}
                      rows={rows}
                      mapping={mapping}
                      disabled={false}
                      onMappingChange={(key, header) =>
                        setMapping((current) => ({ ...current, [key]: header }))
                      }
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          {canShare && headers.length > 0 && (
            <LeadImportShareStep
              agents={agents}
              defaultShares={defaultShares}
              rowCount={rows.length}
              value={shares}
              onChange={setShares}
            />
          )}
          {result && (
            <p className={failed ? "text-sm text-red-600" : "text-sm text-green-700"}>
              {result}
            </p>
          )}
          <Button
            onClick={handleImport}
            disabled={loading || rows.length === 0 || !phoneMapped || !sharingReady}
          >
            {loading ? "Εισαγωγή..." : "Εισαγωγή"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
