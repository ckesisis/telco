import type { CourierCarrier } from "@/generated/prisma/client";

export type VoucherRecipient = {
  name: string;
  street: string;
  streetNumber: string | null;
  region: string;
  postalCode: string;
  phone: string;
  country: string;
};

export type CreateVoucherInput = {
  carrier: CourierCarrier;
  orderRef: string;
  recipient: VoucherRecipient;
  pieces: number;
  weightKg: number;
  codEuros: number;
  comments: string | null;
  pickupDate: string;
};