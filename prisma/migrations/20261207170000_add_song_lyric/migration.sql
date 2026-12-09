-- CreateTable
CREATE TABLE "SongLyric" (
    "songId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "atSec" REAL NOT NULL,
    "text" TEXT NOT NULL,

    PRIMARY KEY ("songId", "position"),
    CONSTRAINT "SongLyric_songId_fkey" FOREIGN KEY ("songId") REFERENCES "Song" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
