/** Greek postcode: five digits, or empty. */
export function normalizeLeadPostalCode(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 0) return null;
  if (digits.length !== 5) {
    throw new Error("Ο Τ.Κ. πρέπει να έχει 5 ψηφία");
  }
  return digits;
}

export function readLeadPostalInput(data: Record<string, unknown>): unknown {
  if ("postalCode" in data) return data.postalCode;
  if ("postal_code" in data) return data.postal_code;
  return undefined;
}

export type LeadSort = "created" | "postal";

export function postalPrefixFilter(value?: string) {
  const digits = value?.replace(/\D/g, "") ?? "";
  return digits.length > 0 ? digits : null;
}