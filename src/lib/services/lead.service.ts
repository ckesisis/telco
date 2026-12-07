import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { ApiContext } from "@/lib/api/handler";
import {
  normalizeLeadPostalCode,
  postalPrefixFilter,
  readLeadPostalInput,
  type LeadSort,
} from "@/lib/lead-postal";
import {
  findCustomerByPhone,
  createCustomer,
  updateCustomer,
} from "@/lib/services/customer.service";
import {
  getActiveAgentIds,
  pickDistributedAgent,
  planBatchAssignment,
  validateShares,
} from "@/lib/services/lead-distribution.service";
import { isMetaChannel } from "@/config/source-channels";
import {
  EMPTY_ATTRIBUTION,
  readLeadAttribution,
} from "@/lib/lead-attribution";
import { readPreviousProvider } from "@/config/application-types";
import { monthRange } from "@/lib/prospecting";
import { seesAllRecords } from "@/config/roles";
import {
  getConvertedLeadStageId,
  getDefaultLeadStageId,
} from "@/lib/services/lead-status.service";

const leadListInclude = {
  source: true,
  status: true,
  assignedUser: true,
  customer: true,
  order: true,
  prospectContracts: {
    include: { service: { select: { id: true, name: true, sortOrder: true } } },
  },
} as const;

export const LEAD_PAGE_SIZE = 25;

export type LeadListFilters = {
  status?: string | string[];
  search?: string;
  campaign?: string;
  postal?: string;
  sort?: LeadSort;
  from?: string;
  to?: string;
  service?: string;
  /** "yes" = has a contract, "no" = said they have none. */
  contract?: string;
  provider?: string;
  expFrom?: string;
  expTo?: string;
};

export function leadListOrderBy(
  sort?: LeadSort
): Prisma.LeadOrderByWithRelationInput | Prisma.LeadOrderByWithRelationInput[] {
  if (sort === "postal") {
    return [
      { postalCode: { sort: "asc", nulls: "last" } },
      { createdAt: "desc" },
    ];
  }
  return { createdAt: "desc" };
}

function statusIds(status?: string | string[]) {
  const values = Array.isArray(status) ? status : status ? [status] : [];
  return values.map((value) => value.trim()).filter(Boolean);
}

function dayStart(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dayEnd(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T23:59:59.999`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function leadListWhere(organizationId: string, ctx: ApiContext, filters?: LeadListFilters) {
  const search = filters?.search?.trim();
  const digits = search?.replace(/\D/g, "") ?? "";
  const from = filters?.from ? dayStart(filters.from) : null;
  const to = filters?.to ? dayEnd(filters.to) : null;
  const statuses = statusIds(filters?.status);
  const access = seesAllRecords(ctx.role)
    ? []
    : [{ OR: [{ assignedUserId: ctx.userId }, { assignedUserId: null }] }];
  const postalPrefix = postalPrefixFilter(filters?.postal);
  const match = search
    ? [
        {
          OR: [
            { phone: { contains: search } },
            ...(digits.length >= 3 && digits !== search ? [{ phone: { contains: digits } }] : []),
            ...(digits.length > 0 ? [{ postalCode: { startsWith: digits } }] : []),
            { firstName: { contains: search, mode: "insensitive" as const } },
            { lastName: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { previousProvider: { contains: search, mode: "insensitive" as const } },
            { campaignName: { contains: search, mode: "insensitive" as const } },
            { notes: { contains: search, mode: "insensitive" as const } },
            { prospectingNotes: { contains: search, mode: "insensitive" as const } },
            { source: { name: { contains: search, mode: "insensitive" as const } } },
            { status: { name: { contains: search, mode: "insensitive" as const } } },
            { assignedUser: { name: { contains: search, mode: "insensitive" as const } } },
          ],
        },
      ]
    : [];
  const expires = monthRange(filters?.expFrom, filters?.expTo);
  const contract = {
    ...(filters?.service && { serviceId: filters.service }),
    ...(filters?.contract === "yes" && { hasContract: true }),
    ...(filters?.contract === "no" && { hasContract: false }),
    ...(filters?.provider && { provider: filters.provider, hasContract: true }),
    ...(expires && { expiresAt: expires, hasContract: true }),
  };
  const prospecting =
    Object.keys(contract).length > 0 ? [{ prospectContracts: { some: contract } }] : [];
  const and = [...access, ...match, ...prospecting];

  return {
    organizationId,
    ...(statuses.length > 0 && { statusId: { in: statuses } }),
    ...(filters?.campaign && { campaignName: filters.campaign }),
    ...(postalPrefix && { postalCode: { startsWith: postalPrefix } }),
    ...((from || to) && {
      createdAt: {
        ...(from && { gte: from }),
        ...(to && { lte: to }),
      },
    }),
    ...(and.length > 0 ? { AND: and } : {}),
  };
}

export async function listLeads(
  organizationId: string,
  ctx: ApiContext,
  filters?: { status?: string; search?: string; sort?: LeadSort }
) {
  return db.lead.findMany({
    where: leadListWhere(organizationId, ctx, filters),
    include: leadListInclude,
    orderBy: leadListOrderBy(filters?.sort),
    take: 200,
  });
}

export async function listLeadsPage(
  organizationId: string,
  ctx: ApiContext,
  filters: LeadListFilters & { page?: number }
) {
  const where = leadListWhere(organizationId, ctx, filters);
  const total = await db.lead.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / LEAD_PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
  const leads = await db.lead.findMany({
    where,
    include: leadListInclude,
    orderBy: leadListOrderBy(filters.sort),
    skip: (page - 1) * LEAD_PAGE_SIZE,
    take: LEAD_PAGE_SIZE,
  });
  return { leads, total, page, pageCount, pageSize: LEAD_PAGE_SIZE };
}

export async function listLeadCampaigns(organizationId: string, ctx: ApiContext) {
  const rows = await db.lead.findMany({
    where: {
      ...leadListWhere(organizationId, ctx),
      campaignName: { not: null },
    },
    distinct: ["campaignName"],
    select: { campaignName: true },
    orderBy: { campaignName: "asc" },
  });
  return rows.flatMap((row) => (row.campaignName ? [row.campaignName] : []));
}

export async function getLead(organizationId: string, id: string) {
  return db.lead.findFirst({
    where: { id, organizationId },
    include: {
      source: true,
      status: true,
      assignedUser: true,
      customer: true,
      order: true,
      comments: {
        include: { user: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" as const },
      },
      prospectContracts: { include: { service: true } },
    },
  });
}

async function resolveAssignee(
  organizationId: string,
  ctx: ApiContext,
  sourceId: string,
  explicit?: string | null,
  campaignName?: string | null
) {
  if (explicit) {
    if (!seesAllRecords(ctx.role) && explicit !== ctx.userId) {
      throw new Error("Δεν μπορείτε να αναθέσετε το lead σε άλλον χρήστη");
    }
    return explicit;
  }

  if (seesAllRecords(ctx.role) || ctx.userId === "api-key") {
    const distributed = await pickDistributedAgent(
      organizationId,
      sourceId,
      campaignName
    );
    if (distributed) return distributed;
  }

  if (ctx.userId === "api-key") return null;
  return ctx.userId;
}

export async function createLead(
  organizationId: string,
  ctx: ApiContext,
  data: {
    phone: string;
    sourceId: string;
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
    notes?: string | null;
    previousProvider?: string | null;
    postalCode?: string | null;
    assignedUserId?: string | null;
    externalId?: string | null;
    payload?: Record<string, unknown> | null;
  }
) {
  if (data.externalId) {
    const existing = await db.lead.findFirst({
      where: {
        organizationId,
        sourceId: data.sourceId,
        externalId: data.externalId,
      },
    });
    if (existing) return existing;
  }

  const source = await db.source.findFirst({
    where: { id: data.sourceId, organizationId },
  });
  if (!source) throw new Error("Η πηγή δεν βρέθηκε");

  const attribution = isMetaChannel(source.channel)
    ? readLeadAttribution(data as Record<string, unknown>)
    : EMPTY_ATTRIBUTION;

  const record = data as Record<string, unknown>;
  const postalRaw =
    data.postalCode !== undefined ? data.postalCode : readLeadPostalInput(record);
  const postalCode =
    postalRaw === undefined ? undefined : normalizeLeadPostalCode(postalRaw);

  return db.lead.create({
    data: {
      organizationId,
      phone: data.phone,
      sourceId: data.sourceId,
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      notes: data.notes,
      ...(postalCode !== undefined && { postalCode }),
      previousProvider: readPreviousProvider(
        data.previousProvider ??
          (data as { previous_provider?: unknown }).previous_provider
      ),
      ...attribution,
      statusId: await getDefaultLeadStageId(organizationId),
      assignedUserId: await resolveAssignee(
        organizationId,
        ctx,
        data.sourceId,
        data.assignedUserId,
        attribution.campaignName
      ),
      externalId: data.externalId,
      payload: data.payload ? (data.payload as object) : undefined,
    },
    include: { source: true },
  });
}

export function canAccessLead(
  ctx: ApiContext,
  lead: { assignedUserId: string | null }
) {
  if (seesAllRecords(ctx.role)) return true;
  return !lead.assignedUserId || lead.assignedUserId === ctx.userId;
}

export async function updateLead(
  organizationId: string,
  ctx: ApiContext,
  id: string,
  data: Record<string, unknown>
) {
  const lead = await getLead(organizationId, id);
  if (!lead || !canAccessLead(ctx, lead)) {
    throw new Error("Το lead δεν βρέθηκε");
  }

  const next: Record<string, unknown> = {};
  if (typeof data.statusId === "string") {
    const stage = await db.leadStage.findFirst({
      where: { id: data.statusId, organizationId, isConverted: false },
    });
    if (!stage) throw new Error("Μη έγκυρη κατάσταση");
    next.statusId = stage.id;
    if (stage.isClosed) next.callbackAt = null;
  }
  if (typeof data.notes === "string") next.notes = data.notes;
  if (typeof data.firstName === "string") next.firstName = data.firstName;
  if (typeof data.lastName === "string") next.lastName = data.lastName;
  if (typeof data.email === "string") next.email = data.email;
  if ("postalCode" in data) {
    next.postalCode = normalizeLeadPostalCode(data.postalCode);
  }
  if ("assignedUserId" in data) {
    if (!seesAllRecords(ctx.role)) {
      throw new Error("Δεν μπορείτε να αλλάξετε τον agent");
    }
    const assignedUserId = data.assignedUserId;
    if (typeof assignedUserId !== "string" || !assignedUserId) {
      throw new Error("Μη έγκυρος agent");
    }
    if (assignedUserId !== lead.assignedUserId) {
      const member = await db.member.findFirst({
        where: { organizationId, userId: assignedUserId, role: "member" },
      });
      if (!member) throw new Error("Μη έγκυρος agent");
      const profile = await db.userProfile.findUnique({
        where: {
          organizationId_userId: { organizationId, userId: assignedUserId },
        },
      });
      if (profile?.blocked) throw new Error("Ο agent είναι αποκλεισμένος");
    }
    next.assignedUserId = assignedUserId;
  }

  return db.lead.update({
    where: { id, organizationId },
    data: next as never,
    include: { source: true, customer: true },
  });
}

export async function convertLead(
  organizationId: string,
  ctx: ApiContext,
  leadId: string
) {
  const lead = await getLead(organizationId, leadId);
  if (!lead) throw new Error("Lead not found");
  if (lead.status.isConverted) throw new Error("Lead already converted");

  let customer = lead.customer;
  if (!customer) {
    const existing = await findCustomerByPhone(organizationId, lead.phone);
    if (existing) {
      customer = existing;
    } else {
      customer = await createCustomer(organizationId, {
        firstName: lead.firstName ?? "Άγνωστο",
        lastName: lead.lastName ?? "",
        contactPhone: lead.phone,
        sourceId: lead.sourceId,
        homePostalCode: lead.postalCode,
      });
    }
  }
  if (customer && lead.postalCode && !customer.homePostalCode) {
    customer = await updateCustomer(organizationId, customer.id, {
      homePostalCode: lead.postalCode,
    });
  }

  const updated = await db.lead.update({
    where: { id: leadId },
    data: {
      statusId: await getConvertedLeadStageId(organizationId),
      customerId: customer.id,
    },
    include: { customer: true, source: true },
  });

  return { lead: updated, customer };
}

export async function importLeads(
  organizationId: string,
  ctx: ApiContext,
  sourceId: string,
  rows: Array<{
    phone: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    notes?: string;
    postalCode?: string;
    previousProvider?: string;
    externalId?: string;
    campaignName?: string;
    adsetName?: string;
    adName?: string;
    utmSource?: string;
    utmMedium?: string;
    utmCampaign?: string;
    utmContent?: string;
    utmTerm?: string;
  }>,
  shares?: Array<{ userId: string; percent: number }>
) {
  const results = {
    created: 0,
    skipped: 0,
    errors: [] as string[],
    assigned: {} as Record<string, number>,
  };

  let batch: ReturnType<typeof planBatchAssignment> | null = null;
  if (seesAllRecords(ctx.role)) {
    if (!Array.isArray(shares) || shares.length === 0) {
      throw new Error("Επιλέξτε σε ποιους πωλητές θα μοιραστούν τα leads");
    }
    const normalized = shares.map((share) => ({
      userId: String(share.userId),
      percent: Number(share.percent),
    }));
    const active = validateShares(
      normalized,
      await getActiveAgentIds(organizationId),
      "Μοίρασμα εισαγωγής"
    );
    batch = planBatchAssignment(active);
  }

  for (const [index, row] of rows.entries()) {
    try {
      if (!row.phone) {
        results.errors.push(`Row ${index + 1}: missing phone`);
        continue;
      }

      if (row.externalId) {
        const existing = await db.lead.findFirst({
          where: { organizationId, sourceId, externalId: row.externalId },
        });
        if (existing) {
          results.skipped++;
          continue;
        }
      } else {
        const existing = await db.lead.findFirst({
          where: {
            organizationId,
            sourceId,
            phone: row.phone,
            status: { isClosed: false, isConverted: false },
          },
        });
        if (existing) {
          results.skipped++;
          continue;
        }
      }

      const assignedUserId = batch?.pick();
      await createLead(organizationId, ctx, {
        ...row,
        sourceId,
        ...(assignedUserId ? { assignedUserId } : {}),
        payload: { importRow: index + 1 },
      });
      if (batch && assignedUserId) batch.commit(assignedUserId);
      results.created++;
    } catch (err) {
      results.errors.push(
        `Row ${index + 1}: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    }
  }

  if (batch) results.assigned = batch.counts();
  return results;
}
