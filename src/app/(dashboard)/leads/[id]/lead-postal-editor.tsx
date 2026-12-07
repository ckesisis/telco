"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LeadPostalEditor({
  leadId,
  initialPostalCode,
}: {
  leadId: string;
  initialPostalCode: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initialPostalCode ?? "");
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setLoading(true);
    setError("");
    const response = await fetch("/api/v1/leads", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: leadId, postalCode: value.trim() }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(typeof data.error === "string" ? data.error : "Σφάλμα αποθήκευσης");
      setLoading(false);
      return;
    }
    setEditing(false);
    setLoading(false);
    router.refresh();
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <span>{initialPostalCode ?? "—"}</span>
        <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setEditing(true)}>
          Επεξεργασία
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="π.χ. 10431"
          inputMode="numeric"
          maxLength={10}
          className="h-8 max-w-[8rem]"
        />
        <Button type="button" size="sm" disabled={loading} onClick={() => void save()}>
          {loading ? "…" : "Αποθήκευση"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading}
          onClick={() => {
            setValue(initialPostalCode ?? "");
            setEditing(false);
            setError("");
          }}
        >
          Ακύρωση
        </Button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}