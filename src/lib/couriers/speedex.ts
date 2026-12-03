import type { CourierSettingsSecrets } from "@/lib/services/courier-settings.service";
import type { CreateVoucherInput } from "@/lib/couriers/types";

const SESSION_TTL_MS = 55 * 60 * 1000;

const sessions = new Map<string, { sessionId: string; expiresAt: number }>();

function speedexEndpoint(env: "demo" | "production") {
  return env === "production"
    ? "https://spdxws.gr/accesspoint.asmx"
    : "https://devspdxws.gr/accesspoint.asmx";
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function tag(name: string, value: string | number) {
  return `<tns:${name}>${escapeXml(String(value))}</tns:${name}>`;
}

async function soapPost(endpoint: string, action: string, bodyInner: string) {
  const envelope = `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tns="https://spdxws.gr/">
  <soap:Body>${bodyInner}</soap:Body>
</soap:Envelope>`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: `https://spdxws.gr/${action}`,
    },
    body: envelope,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Speedex HTTP ${res.status}`);
  return text;
}

function parseTag(xml: string, tagName: string) {
  const re = new RegExp(`<(?:tns:)?${tagName}[^>]*>([\\s\\S]*?)<\\/(?:tns:)?${tagName}>`, "i");
  const match = xml.match(re);
  return match?.[1]?.trim() ?? null;
}

function parseReturnCode(xml: string) {
  const raw = parseTag(xml, "returnCode");
  return raw !== null ? Number(raw) : NaN;
}

function joinAddr(street: string, number: string | null) {
  const line = number ? `${street} ${number}`.trim() : street.trim();
  return line.slice(0, 50);
}

async function createSession(
  organizationId: string,
  settings: CourierSettingsSecrets
): Promise<string> {
  const endpoint = speedexEndpoint(settings.speedexEnv);
  const xml = await soapPost(
    endpoint,
    "CreateSession",
  `<tns:CreateSession>
      ${tag("username", settings.speedexUser)}
      ${tag("password", settings.speedexPass!)}
    </tns:CreateSession>`
  );
  const returnCode = parseReturnCode(xml);
  if (returnCode !== 1) {
    const message = parseTag(xml, "returnMessage") ?? "Αποτυχία σύνδεσης Speedex";
    throw new Error(message);
  }
  const sessionId = parseTag(xml, "sessionId") ?? parseTag(xml, "sessionID");
  if (!sessionId) throw new Error("Speedex: δεν επεστράφη session");
  sessions.set(organizationId, { sessionId, expiresAt: Date.now() + SESSION_TTL_MS });
  return sessionId;
}

async function getSessionId(organizationId: string, settings: CourierSettingsSecrets) {
  const cached = sessions.get(organizationId);
  if (cached && cached.expiresAt > Date.now()) return cached.sessionId;
  return createSession(organizationId, settings);
}

function invalidateSession(organizationId: string) {
  sessions.delete(organizationId);
}

function isSessionError(message: string) {
  return /session/i.test(message);
}

async function withSession<T>(
  organizationId: string,
  settings: CourierSettingsSecrets,
  run: (sessionId: string) => Promise<T>
): Promise<T> {
  let sessionId = await getSessionId(organizationId, settings);
  try {
    return await run(sessionId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (!isSessionError(message)) throw err;
    invalidateSession(organizationId);
    sessionId = await getSessionId(organizationId, settings);
    return await run(sessionId);
  }
}

function bolFields(input: CreateVoucherInput, settings: CourierSettingsSecrets) {
  const cod = Math.max(0, input.codEuros);
  const comments = (input.comments ?? "").trim().slice(0, 20);
  return `
          ${tag("_cust_Flag", 0)}
          ${tag("Items", input.pieces)}
          ${comments ? tag("Paratiriseis_2853_1", comments) : ""}
          ${tag("PayCode_Flag", 1)}
          ${tag("Pod_Amount_Cash", cod)}
          ${tag("RCV_Addr1", joinAddr(input.recipient.street, input.recipient.streetNumber))}
          ${tag("RCV_Country", input.recipient.country)}
          ${tag("RCV_Name", input.recipient.name)}
          ${tag("RCV_Tel1", input.recipient.phone)}
          ${tag("RCV_Zip_Code", input.recipient.postalCode)}
          ${tag("Saturday_Delivery", 0)}
          ${tag("Security_Value", 0)}
          ${tag("Snd_agreement_id", settings.speedexAgreementId!)}
          ${tag("SND_Customer_Id", settings.speedexCustomerId!)}
          ${tag("Voucher_Weight", input.weightKg)}`;
}

function statusListError(xml: string) {
  const match = xml.match(/<(?:tns:)?statusList[^>]*>[\s\S]*?<(?:tns:)?string[^>]*>([\s\S]*?)<\/(?:tns:)?string>/i);
  return match?.[1]?.trim() || null;
}

export async function speedexCreateVoucher(
  organizationId: string,
  settings: CourierSettingsSecrets,
  input: CreateVoucherInput
) {
  const endpoint = speedexEndpoint(settings.speedexEnv);
  return withSession(organizationId, settings, async (sessionId) => {
    const xml = await soapPost(
      endpoint,
      "CreateBOL",
      `<tns:CreateBOL>
      ${tag("sessionID", sessionId)}
      <tns:inListPod>
        <tns:BOL>${bolFields(input, settings)}
        </tns:BOL>
      </tns:inListPod>
      ${tag("tableFlag", 3)}
    </tns:CreateBOL>`
    );
    const returnCode = parseReturnCode(xml);
    if (returnCode !== 1) {
      const rowErr = statusListError(xml);
      const message = rowErr ?? parseTag(xml, "returnMessage") ?? "Αποτυχία δημιουργίας Speedex";
      throw new Error(message);
    }
    const voucher =
      parseTag(xml, "voucher_code") ?? xml.match(/<(?:tns:)?voucher_code[^>]*>([^<]+)/i)?.[1];
    if (!voucher?.trim()) throw new Error("Speedex: δεν επεστράφη voucher");
    return voucher.trim();
  });
}

function readPdfFromGetBOL(xml: string) {
  const direct = parseTag(xml, "pdf");
  if (direct) return direct;
  const match = xml.match(/<(?:tns:)?pdf[^>]*>([\s\S]*?)<\/(?:tns:)?pdf>/i);
  return match?.[1]?.trim() ?? null;
}

export async function speedexPrintVoucher(
  organizationId: string,
  settings: CourierSettingsSecrets,
  voucherNo: string
) {
  const endpoint = speedexEndpoint(settings.speedexEnv);
  return withSession(organizationId, settings, async (sessionId) => {
    const xml = await soapPost(
      endpoint,
      "GetBOLPdf",
      `<tns:GetBOLPdf>
      ${tag("sessionID", sessionId)}
      <tns:voucherIDs>
        ${tag("string", voucherNo)}
      </tns:voucherIDs>
      ${tag("perVoucher", "false")}
      ${tag("paperType", 1)}
    </tns:GetBOLPdf>`
    );
    const returnCode = parseReturnCode(xml);
    if (returnCode !== 1) {
      throw new Error(parseTag(xml, "returnMessage") ?? "Αποτυχία εκτύπωσης Speedex");
    }
    const pdf = readPdfFromGetBOL(xml);
    if (!pdf) throw new Error("Speedex: δεν επεστράφη PDF");
    return pdf;
  });
}