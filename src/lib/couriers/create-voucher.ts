import type { CourierCarrier } from "@/generated/prisma/client";
import {
  acsConfigured,
  getCourierSettingsSecrets,
  speedexConfigured,
  type CourierSettingsSecrets,
} from "@/lib/services/courier-settings.service";
import { acsCreateVoucher, acsPrintVoucher } from "@/lib/couriers/acs";
import { speedexCreateVoucher, speedexPrintVoucher } from "@/lib/couriers/speedex";
import { normalizeCourierPhone } from "@/lib/couriers/phone";
import type { CreateVoucherInput, VoucherRecipient } from "@/lib/couriers/types";

type OrderForVoucher = {
  orderRef: string;
  customer: { firstName: string; lastName: string; contactPhone: string };
  shippingAddress: {
    street: string;
    number: string | null;
    city: string;
    postalCode: string;
    region: string | null;
    notes: string | null;
  } | null;
};

export function buildRecipientFromOrder(order: OrderForVoucher): VoucherRecipient | null {
  const addr = order.shippingAddress;
  if (!addr?.street?.trim() || !addr.postalCode?.trim()) return null;
  const phone = normalizeCourierPhone(order.customer.contactPhone);
  if (!phone) return null;
  const name = `${order.customer.firstName} ${order.customer.lastName}`.trim();
  if (!name) return null;
  return {
    name: name.slice(0, 100),
    street: addr.street.trim(),
    streetNumber: addr.number?.trim() || null,
    region: (addr.region?.trim() || addr.city?.trim() || "").slice(0, 50),
    postalCode: addr.postalCode.trim(),
    phone,
    country: "GR",
  };
}

export function voucherReadiness(order: OrderForVoucher) {
  const missing: string[] = [];
  if (!order.shippingAddress) {
    missing.push("διεύθυνση αποστολής");
    return { ready: false, missing, recipient: null as VoucherRecipient | null };
  }
  const addr = order.shippingAddress;
  if (!addr.street?.trim()) missing.push("οδός");
  if (!addr.postalCode?.trim()) missing.push("ΤΚ");
  const phone = normalizeCourierPhone(order.customer.contactPhone);
  if (!phone) missing.push("τηλέφωνο πελάτη");
  const name = `${order.customer.firstName} ${order.customer.lastName}`.trim();
  if (!name) missing.push("όνομα πελάτη");
  const recipient = missing.length === 0 ? buildRecipientFromOrder(order) : null;
  return { ready: missing.length === 0, missing, recipient };
}

function requireSettings(
  organizationId: string,
  carrier: CourierCarrier,
  settings: CourierSettingsSecrets | null
) {
  if (!settings) throw new Error("Δεν έχουν ρυθμιστεί τα στοιχεία courier (Ρυθμίσεις → Couriers)");
  if (carrier === "speedex" && !speedexConfigured(settings)) {
    throw new Error("Ατελή στοιχεία Speedex στις ρυθμίσεις");
  }
  if (carrier === "acs" && !acsConfigured(settings)) {
    throw new Error("Ατελή στοιχεία ACS στις ρυθμίσεις");
  }
  return settings;
}

export async function createCarrierVoucher(
  organizationId: string,
  input: CreateVoucherInput
) {
  const settings = requireSettings(
    organizationId,
    input.carrier,
    await getCourierSettingsSecrets(organizationId)
  );
  if (input.carrier === "acs") {
    const voucherNo = await acsCreateVoucher(settings, input);
    return { voucherNo, carrier: "acs" as const };
  }
  const voucherNo = await speedexCreateVoucher(organizationId, settings, input);
  return { voucherNo, carrier: "speedex" as const };
}

export async function printCarrierLabel(
  organizationId: string,
  carrier: CourierCarrier,
  voucherNo: string
) {
  const settings = requireSettings(
    organizationId,
    carrier,
    await getCourierSettingsSecrets(organizationId)
  );
  if (carrier === "acs") return acsPrintVoucher(settings, voucherNo);
  return speedexPrintVoucher(organizationId, settings, voucherNo);
}