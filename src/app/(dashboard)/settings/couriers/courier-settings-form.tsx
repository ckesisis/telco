"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CourierSettingsPublic } from "@/lib/services/courier-settings.service";

type Env = "demo" | "production";

export function CourierSettingsForm({ settings }: { settings: CourierSettingsPublic }) {
  const router = useRouter();
  const [speedexEnv, setSpeedexEnv] = useState<Env>(settings.speedexEnv);
  const [speedexUser, setSpeedexUser] = useState(settings.speedexUser);
  const [speedexPass, setSpeedexPass] = useState("");
  const [speedexAgreementId, setSpeedexAgreementId] = useState(settings.speedexAgreementId);
  const [speedexCustomerId, setSpeedexCustomerId] = useState(settings.speedexCustomerId);
  const [acsEnv, setAcsEnv] = useState<Env>(settings.acsEnv);
  const [acsApiKey, setAcsApiKey] = useState("");
  const [acsCompanyId, setAcsCompanyId] = useState(settings.acsCompanyId);
  const [acsCompanyPass, setAcsCompanyPass] = useState("");
  const [acsUserId, setAcsUserId] = useState(settings.acsUserId);
  const [acsUserPass, setAcsUserPass] = useState("");
  const [acsBillingCode, setAcsBillingCode] = useState(settings.acsBillingCode);
  const [acsSender, setAcsSender] = useState(settings.acsSender);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSaved(false);
    const body: Record<string, string> = {
      speedexEnv,
      speedexUser,
      speedexAgreementId,
      speedexCustomerId,
      acsEnv,
      acsCompanyId,
      acsUserId,
      acsBillingCode,
      acsSender,
    };
    if (speedexPass) body.speedexPass = speedexPass;
    if (acsApiKey) body.acsApiKey = acsApiKey;
    if (acsCompanyPass) body.acsCompanyPass = acsCompanyPass;
    if (acsUserPass) body.acsUserPass = acsUserPass;

    const res = await fetch("/api/v1/courier-settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Σφάλμα");
      return;
    }
    setSpeedexPass("");
    setAcsApiKey("");
    setAcsCompanyPass("");
    setAcsUserPass("");
    setSaved(true);
    router.refresh();
  }

  return (
    <div>
      <PageHeader
        title="Couriers"
        description="Στοιχεία Speedex και ACS για δημιουργία voucher από παραγγελία"
      />
      <form onSubmit={handleSave} className="grid max-w-3xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Speedex</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Περιβάλλον</Label>
              <Select value={speedexEnv} onValueChange={(v) => setSpeedexEnv(v as Env)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="demo">Demo (devspdxws.gr)</SelectItem>
                  <SelectItem value="production">Production (spdxws.gr)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Username</Label>
              <Input value={speedexUser} onChange={(e) => setSpeedexUser(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Password</Label>
              <Input
                type="password"
                value={speedexPass}
                onChange={(e) => setSpeedexPass(e.target.value)}
                placeholder={settings.hasSpeedexPass ? "Αποθηκευμένο — αφήστε κενό για διατήρηση" : ""}
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1">
              <Label>Agreement id</Label>
              <Input
                value={speedexAgreementId}
                onChange={(e) => setSpeedexAgreementId(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Customer id</Label>
              <Input
                value={speedexCustomerId}
                onChange={(e) => setSpeedexCustomerId(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">ACS Courier</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Περιβάλλον λογαριασμού</Label>
              <Select value={acsEnv} onValueChange={(v) => setAcsEnv(v as Env)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="demo">Demo / δοκιμή</SelectItem>
                  <SelectItem value="production">Production</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>API key (AcsApiKey)</Label>
              <Input
                type="password"
                value={acsApiKey}
                onChange={(e) => setAcsApiKey(e.target.value)}
                placeholder={settings.hasAcsApiKey ? "Αποθηκευμένο — αφήστε κενό για διατήρηση" : ""}
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1">
              <Label>Company ID</Label>
              <Input value={acsCompanyId} onChange={(e) => setAcsCompanyId(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Company password</Label>
              <Input
                type="password"
                value={acsCompanyPass}
                onChange={(e) => setAcsCompanyPass(e.target.value)}
                placeholder={
                  settings.hasAcsCompanyPass ? "Αποθηκευμένο — αφήστε κενό για διατήρηση" : ""
                }
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1">
              <Label>User ID</Label>
              <Input value={acsUserId} onChange={(e) => setAcsUserId(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>User password</Label>
              <Input
                type="password"
                value={acsUserPass}
                onChange={(e) => setAcsUserPass(e.target.value)}
                placeholder={
                  settings.hasAcsUserPass ? "Αποθηκευμένο — αφήστε κενό για διατήρηση" : ""
                }
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1">
              <Label>Billing code</Label>
              <Input value={acsBillingCode} onChange={(e) => setAcsBillingCode(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Sender (εμφανιζόμενο όνομα)</Label>
              <Input value={acsSender} onChange={(e) => setAcsSender(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {saved && <p className="text-sm text-green-700">Οι ρυθμίσεις αποθηκεύτηκαν.</p>}
        <Button type="submit" disabled={saving}>
          {saving ? "Αποθήκευση..." : "Αποθήκευση"}
        </Button>
      </form>
    </div>
  );
}