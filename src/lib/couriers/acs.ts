import type { CourierSettingsSecrets } from "@/lib/services/courier-settings.service";
import type { CreateVoucherInput } from "@/lib/couriers/types";

const ACS_URL = "https://webservices.acscourier.net/ACSRestServices/api/ACSAutoRest";

type AcsEnvelope = {
  ACSExecution_HasError?: boolean;
  ACSExecutionErrorMessage?: string;
  ACSOutputResponce?: {
    ACSValueOutput?: Array<Record<string, unknown>>;
    ACSTableOutput?: { Table_Data?: Array<Record<string, unknown>> };
  };
};

function acsCredentials(settings: CourierSettingsSecrets) {
  return {
    Company_ID: settings.acsCompanyId,
    Company_Password: settings.acsCompanyPass!,
    User_ID: settings.acsUserId,
    User_Password: settings.acsUserPass!,
    Language: "GR",
  };
}

async function acsCall(
  settings: CourierSettingsSecrets,
  alias: string,
  parameters: Record<string, unknown>
): Promise<AcsEnvelope> {
  const res = await fetch(ACS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      AcsApiKey: settings.acsApiKey!,
    },
    body: JSON.stringify({
      ACSAlias: alias,
      ACSInputParameters: { ...acsCredentials(settings), ...parameters },
    }),
  });
  if (res.status === 403) throw new Error("ACS: μη έγκυρο API key");
  if (res.status === 406) throw new Error("ACS: υπέρβαση ορίου κλήσεων");
  if (!res.ok) throw new Error(`ACS HTTP ${res.status}`);
  return (await res.json()) as AcsEnvelope;
}

function acsValueOutput(envelope: AcsEnvelope) {
  return envelope.ACSOutputResponce?.ACSValueOutput?.[0];
}

function acsErrorMessage(envelope: AcsEnvelope) {
  if (envelope.ACSExecution_HasError) {
    return envelope.ACSExecutionErrorMessage || "ACS σφάλμα";
  }
  const row = acsValueOutput(envelope);
  const err =
    (row?.Error_Message as string | undefined) ??
    (row?.error_message as string | undefined);
  return err || null;
}

function isTransientFillError(message: string) {
  const lower = message.toLowerCase();
  return lower.includes("fill data error") || message.includes("σφάλμα συμπλήρωσης");
}

function buildCreateParams(input: CreateVoucherInput, settings: CourierSettingsSecrets) {
  const cod = Math.max(0, input.codEuros);
  return {
    Billing_Code: settings.acsBillingCode,
    Sender: settings.acsSender,
    Charge_Type: 2,
    Billing_Category: "2",
    Pickup_Date: input.pickupDate,
    Recipient_Name: input.recipient.name,
    Recipient_Address: input.recipient.street,
    Recipient_Address_Number: input.recipient.streetNumber,
    Recipient_Zipcode: input.recipient.postalCode,
    Recipient_Region: input.recipient.region,
    Recipient_Phone: input.recipient.phone,
    Recipient_Cell_Phone: input.recipient.phone,
    Recipient_Country: input.recipient.country,
    Delivery_Notes: input.comments || null,
    Item_Quantity: input.pieces,
    Weight: input.weightKg,
    Cod_Ammount: cod,
    ...(cod > 0 ? { Acs_Delivery_Products: "COD" } : {}),
    order_ref: input.orderRef,
  };
}

export async function acsCreateVoucher(
  settings: CourierSettingsSecrets,
  input: CreateVoucherInput
) {
  const params = buildCreateParams(input, settings);
  let envelope = await acsCall(settings, "ACS_Create_Voucher", params);
  let err = acsErrorMessage(envelope);
  if (err && isTransientFillError(err)) {
    envelope = await acsCall(settings, "ACS_Create_Voucher", params);
    err = acsErrorMessage(envelope);
  }
  if (err) throw new Error(err);
  const voucherNo = acsValueOutput(envelope)?.Voucher_No;
  if (typeof voucherNo !== "string" || !voucherNo.trim()) {
    throw new Error("ACS: δεν επεστράφη αριθμός voucher");
  }
  return voucherNo.trim();
}

function readPdfBase64(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  const objectOut = row.ACSObjectOutput;
  if (typeof objectOut === "string" && objectOut.length > 0) return objectOut;
  if (objectOut && typeof objectOut === "object" && "PDFData" in objectOut) {
    const pdf = (objectOut as { PDFData?: unknown }).PDFData;
    if (typeof pdf === "string" && pdf.length > 0) return pdf;
  }
  if (Array.isArray(objectOut)) {
    for (const item of objectOut) {
      if (item && typeof item === "object" && "PDFData" in item) {
        const pdf = (item as { PDFData?: unknown }).PDFData;
        if (typeof pdf === "string" && pdf.length > 0) return pdf;
      }
    }
  }
  return null;
}

export async function acsPrintVoucher(settings: CourierSettingsSecrets, voucherNo: string) {
  const envelope = await acsCall(settings, "ACS_Print_Voucher", {
    Voucher_No: voucherNo,
    Print_Type: 1,
    Start_Position: 0,
  });
  const err = acsErrorMessage(envelope);
  if (err) throw new Error(err);
  const pdf = readPdfBase64(acsValueOutput(envelope) as Record<string, unknown> | undefined);
  if (!pdf) throw new Error("ACS: δεν επεστράφη PDF");
  return pdf;
}