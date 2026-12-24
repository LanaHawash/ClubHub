-- CreateTable
CREATE TABLE "StudentCvDraft" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "content" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "StudentCvDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudentCvDraft_studentId_key"
ON "StudentCvDraft"("studentId");

-- AddForeignKey
ALTER TABLE "StudentCvDraft"
ADD CONSTRAINT "StudentCvDraft_studentId_fkey"
FOREIGN KEY ("studentId")
REFERENCES "UniversityStudent"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;