import { jsonError, jsonOk, withAdmin } from "@/lib/api/handler";
import {
  getCourierSettingsPublic,
  saveCourierSettings,
} from "@/lib/services/courier-settings.service";

export const GET = withAdmin(async (_req, ctx) => {
  return jsonOk(await getCourierSettingsPublic(ctx.organizationId));
});

export const PUT = withAdmin(async (req, ctx) => {
  try {
    const body = await req.json();
    return jsonOk(await saveCourierSettings(ctx.organizationId, body));
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "Σφάλμα", 400);
  }
});