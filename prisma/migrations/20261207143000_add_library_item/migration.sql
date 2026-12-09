-- CreateTable
CREATE TABLE "LibraryItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "liked" BOOLEAN NOT NULL DEFAULT false,
    "saved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LibraryItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "LibraryItem_userId_targetType_targetId_key" ON "LibraryItem"("userId", "targetType", "targetId");

-- CreateIndex
CREATE INDEX "LibraryItem_userId_targetType_liked_idx" ON "LibraryItem"("userId", "targetType", "liked");

-- CreateIndex
CREATE INDEX "LibraryItem_userId_targetType_saved_idx" ON "LibraryItem"("userId", "targetType", "saved");
