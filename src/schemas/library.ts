import { z } from "zod";

const targetType = z.enum(["song", "video", "album"]);
const targetId = z.string().trim().min(1, "Thiếu mã nội dung").max(160);

export const libraryTargetSchema = z.object({
  targetType,
  targetId,
});

export const libraryToggleSchema = libraryTargetSchema.extend({
  action: z.enum(["like", "save"]),
});
