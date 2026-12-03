import { db } from "@/lib/db";
import type { CourierEnvironment } from "@/generated/prisma/client";

export type CourierSettingsPublic = {
  speedexEnv: CourierEnvironment;
  speedexUser: string;
  speedexAgreementId: string;
  speedexCustomerId: string;
  hasSpeedexPass: boolean;
  acsEnv: CourierEnvironment;
  acsCompanyId: string;
  acsUserId: string;
  acsBillingCode: string;
  acsSender: string;
  hasAcsApiKey: boolean;
  hasAcsCompanyPass: boolean;
  hasAcsUserPass: boolean;
};

export type CourierSettingsSecrets = CourierSettingsPublic & {
  speedexPass: string | null;
  acsApiKey: string | null;
  acsCompanyPass: string | null;
  acsUserPass: string | null;
};

const emptyPublic = (): CourierSettingsPublic => ({
  speedexEnv: "demo",
  speedexUser: "",
  speedexAgreementId: "",
  speedexCustomerId: "",
  hasSpeedexPass: false,
  acsEnv: "demo",
  acsCompanyId: "",
  acsUserId: "",
  acsBillingCode: "",
  acsSender: "",
  hasAcsApiKey: false,
  hasAcsCompanyPass: false,
  hasAcsUserPass: false,
});

function toPublic(row: {
  speedexEnv: CourierEnvironment;
  speedexUser: string | null;
  speedexPass: string | null;
  speedexAgreementId: string | null;
  speedexCustomerId: string | null;
  acsEnv: CourierEnvironment;
  acsApiKey: string | null;
  acsCompanyId: string | null;
  acsCompanyPass: string | null;
  acsUserId: string | null;
  acsUserPass: string | null;
  acsBillingCode: string | null;
  acsSender: string | null;
}): CourierSettingsPublic {
  return {
    speedexEnv: row.speedexEnv,
    speedexUser: row.speedexUser ?? "",
    speedexAgreementId: row.speedexAgreementId ?? "",
    speedexCustomerId: row.speedexCustomerId ?? "",
    hasSpeedexPass: Boolean(row.speedexPass),
    acsEnv: row.acsEnv,
    acsCompanyId: row.acsCompanyId ?? "",
    acsUserId: row.acsUserId ?? "",
    acsBillingCode: row.acsBillingCode ?? "",
    acsSender: row.acsSender ?? "",
    hasAcsApiKey: Boolean(row.acsApiKey),
    hasAcsCompanyPass: Boolean(row.acsCompanyPass),
    hasAcsUserPass: Boolean(row.acsUserPass),
  };
}

export async function getCourierSettingsPublic(organizationId: string) {
  const row = await db.courierSettings.findUnique({ where: { organizationId } });
  return row ? toPublic(row) : emptyPublic();
}

export async function getCourierSettingsSecrets(
  organizationId: string
): Promise<CourierSettingsSecrets | null> {
  const row = await db.courierSettings.findUnique({ where: { organizationId } });
  if (!row) return null;
  return {
    ...toPublic(row),
    speedexPass: row.speedexPass,
    acsApiKey: row.acsApiKey,
    acsCompanyPass: row.acsCompanyPass,
    acsUserPass: row.acsUserPass,
  };
}

function readEnv(value: unknown): CourierEnvironment {
  return value === "production" ? "production" : "demo";
}

function optionalString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export async function saveCourierSettings(
  organizationId: string,
  body: Record<string, unknown>
) {
  const existing = await db.courierSettings.findUnique({ where: { organizationId } });

  const speedexPass = optionalString(body.speedexPass);
  const acsApiKey = optionalString(body.acsApiKey);
  const acsCompanyPass = optionalString(body.acsCompanyPass);
  const acsUserPass = optionalString(body.acsUserPass);

  const data = {
    speedexEnv: readEnv(body.speedexEnv ?? existing?.speedexEnv),
    speedexUser: optionalString(body.speedexUser) || null,
    speedexAgreementId: optionalString(body.speedexAgreementId) || null,
    speedexCustomerId: optionalString(body.speedexCustomerId) || null,
    acsEnv: readEnv(body.acsEnv ?? existing?.acsEnv),
    acsCompanyId: optionalString(body.acsCompanyId) || null,
    acsUserId: optionalString(body.acsUserId) || null,
    acsBillingCode: optionalString(body.acsBillingCode) || null,
    acsSender: optionalString(body.acsSender) || null,
    ...(speedexPass ? { speedexPass } : {}),
    ...(acsApiKey ? { acsApiKey } : {}),
    ...(acsCompanyPass ? { acsCompanyPass } : {}),
    ...(acsUserPass ? { acsUserPass } : {}),
  };

  const row = existing
    ? await db.courierSettings.update({ where: { organizationId }, data })
    : await db.courierSettings.create({
        data: { organizationId, ...data, speedexPass: speedexPass || null },
      });

  return toPublic(row);
}

export function speedexConfigured(settings: CourierSettingsSecrets) {
  return Boolean(
    settings.speedexUser &&
      settings.speedexPass &&
      settings.speedexAgreementId &&
      settings.speedexCustomerId
  );
}

export function acsConfigured(settings: CourierSettingsSecrets) {
  return Boolean(
    settings.acsApiKey &&
      settings.acsCompanyId &&
      settings.acsCompanyPass &&
      settings.acsUserId &&
      settings.acsUserPass &&
      settings.acsBillingCode &&
      settings.acsSender
  );
}