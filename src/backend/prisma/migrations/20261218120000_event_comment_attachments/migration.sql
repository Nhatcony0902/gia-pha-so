-- Ảnh, video, tệp đính kèm bình luận sự kiện (file ở Cloudinary).

-- CreateTable
CREATE TABLE "EventCommentAttachment" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "kind" "AssetKind" NOT NULL,
    "url" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "resourceType" TEXT,
    "name" TEXT NOT NULL,
    "mimeType" TEXT,
    "format" TEXT,
    "bytes" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventCommentAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventCommentAttachment_publicId_key" ON "EventCommentAttachment"("publicId");

-- CreateIndex
CREATE INDEX "EventCommentAttachment_commentId_sortOrder_idx" ON "EventCommentAttachment"("commentId", "sortOrder");

-- AddForeignKey
ALTER TABLE "EventCommentAttachment" ADD CONSTRAINT "EventCommentAttachment_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "EventComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
