-- AlterTable
ALTER TABLE "lead" ADD COLUMN "postalCode" TEXT;

-- CreateIndex
CREATE INDEX "lead_organizationId_postalCode_idx" ON "lead"("organizationId", "postalCode");