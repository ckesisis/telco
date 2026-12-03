import { requireAdminContext } from "@/lib/tenancy";
import { getCourierSettingsPublic } from "@/lib/services/courier-settings.service";
import { CourierSettingsForm } from "./courier-settings-form";

export default async function CouriersSettingsPage() {
  const ctx = await requireAdminContext();
  const settings = await getCourierSettingsPublic(ctx.organizationId);
  return <CourierSettingsForm settings={settings} />;
}