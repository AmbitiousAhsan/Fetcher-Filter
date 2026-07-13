-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'TEAM_LEAD',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Profile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "closedClientsInitialized" BOOLEAN NOT NULL DEFAULT false,
    "hotLeadsInitialized" BOOLEAN NOT NULL DEFAULT false,
    "runningDbInitialized" BOOLEAN NOT NULL DEFAULT false
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "canonicalName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CompanyAlias" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "normalizedAlias" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "confirmedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CompanyAlias_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompanyAlias_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProfileCompanyStatus" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "sourceRecordId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "recordDate" DATETIME,
    "archiveDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProfileCompanyStatus_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProfileCompanyStatus_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GlobalCompanyStatus" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'STAFFING_AGENCY',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GlobalCompanyStatus_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "JobTitle" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "normalizedTitle" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JobTitle_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Job" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT,
    "source" TEXT,
    "sourceJobId" TEXT,
    "originalTitle" TEXT NOT NULL,
    "normalizedTitle" TEXT NOT NULL,
    "originalUrl" TEXT NOT NULL,
    "normalizedUrl" TEXT NOT NULL,
    "state" TEXT,
    "city" TEXT,
    "postedDate" DATETIME,
    "applicationMethod" TEXT,
    "pageStatus" TEXT,
    "pageValidationNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastVerifiedAt" DATETIME,
    CONSTRAINT "Job_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Batch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "profileId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "listType" TEXT,
    "importMode" TEXT,
    "sourceFilename" TEXT,
    "createdById" TEXT,
    "approvedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" DATETIME,
    "filteredAt" DATETIME,
    "errorReportJson" TEXT,
    CONSTRAINT "Batch_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Batch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Batch_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BatchRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchId" TEXT NOT NULL,
    "profileId" TEXT,
    "jobId" TEXT,
    "originalRowJson" TEXT NOT NULL,
    "resultStatus" TEXT,
    "primaryReason" TEXT,
    "secondaryReasonsJson" TEXT,
    "matchedCompanyId" TEXT,
    "matchedList" TEXT,
    "matchConfidence" REAL,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "operatorRejected" BOOLEAN NOT NULL DEFAULT false,
    "operatorRejectReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BatchRecord_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BatchRecord_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BatchRecord_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BatchRecord_matchedCompanyId_fkey" FOREIGN KEY ("matchedCompanyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FetchPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profilesJson" TEXT NOT NULL,
    "statesJson" TEXT NOT NULL,
    "titlesJson" TEXT NOT NULL,
    "sourcesJson" TEXT NOT NULL,
    "postingAgeDays" INTEGER NOT NULL DEFAULT 3,
    "maxResults" INTEGER NOT NULL DEFAULT 200,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "createdById" TEXT,
    "batchId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    CONSTRAINT "FetchPlan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FetchPlan_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FetchTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fetchPlanId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "jobTitle" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rawCount" INTEGER NOT NULL DEFAULT 0,
    "validatedCount" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    CONSTRAINT "FetchTask_fetchPlanId_fkey" FOREIGN KEY ("fetchPlanId") REFERENCES "FetchPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExportRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchId" TEXT NOT NULL,
    "profileId" TEXT,
    "exportType" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExportRecord_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExportRecord_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "detailsJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Company_normalizedName_key" ON "Company"("normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyAlias_normalizedAlias_key" ON "CompanyAlias"("normalizedAlias");

-- CreateIndex
CREATE INDEX "ProfileCompanyStatus_profileId_status_active_idx" ON "ProfileCompanyStatus"("profileId", "status", "active");

-- CreateIndex
CREATE INDEX "ProfileCompanyStatus_companyId_idx" ON "ProfileCompanyStatus"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ProfileCompanyStatus_profileId_companyId_status_key" ON "ProfileCompanyStatus"("profileId", "companyId", "status");

-- CreateIndex
CREATE INDEX "GlobalCompanyStatus_status_active_idx" ON "GlobalCompanyStatus"("status", "active");

-- CreateIndex
CREATE UNIQUE INDEX "GlobalCompanyStatus_companyId_status_key" ON "GlobalCompanyStatus"("companyId", "status");

-- CreateIndex
CREATE INDEX "JobTitle_profileId_active_idx" ON "JobTitle"("profileId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "JobTitle_profileId_normalizedTitle_key" ON "JobTitle"("profileId", "normalizedTitle");

-- CreateIndex
CREATE INDEX "Job_normalizedUrl_idx" ON "Job"("normalizedUrl");

-- CreateIndex
CREATE INDEX "Job_source_sourceJobId_idx" ON "Job"("source", "sourceJobId");

-- CreateIndex
CREATE INDEX "Job_companyId_normalizedTitle_idx" ON "Job"("companyId", "normalizedTitle");

-- CreateIndex
CREATE INDEX "Batch_profileId_type_status_idx" ON "Batch"("profileId", "type", "status");

-- CreateIndex
CREATE INDEX "BatchRecord_batchId_resultStatus_idx" ON "BatchRecord"("batchId", "resultStatus");

-- CreateIndex
CREATE INDEX "BatchRecord_profileId_resultStatus_idx" ON "BatchRecord"("profileId", "resultStatus");

-- CreateIndex
CREATE UNIQUE INDEX "FetchPlan_batchId_key" ON "FetchPlan"("batchId");

-- CreateIndex
CREATE INDEX "FetchTask_fetchPlanId_status_idx" ON "FetchTask"("fetchPlanId", "status");

-- CreateIndex
CREATE INDEX "ExportRecord_batchId_exportType_idx" ON "ExportRecord"("batchId", "exportType");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SystemSetting_key_key" ON "SystemSetting"("key");
