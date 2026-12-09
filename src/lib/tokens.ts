import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { env } from "../env";
import { HttpError } from "./http";

const accessPayload = z.object({
  sub: z.string().min(1),
  tv: z.number().int().nonnegative().optional(),
});

export type AccessClaims = {
  sub: string;
  tokenVersion: number;
};

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newRefreshToken(): string {
  return randomBytes(32).toString("hex");
}

export function signAccessToken(userId: string, tokenVersion: number): string {
  return jwt.sign({ sub: userId, tv: tokenVersion }, env.jwtAccessSecret, {
    expiresIn: env.accessTtlSeconds,
  });
}

export function readAccessToken(token: string): AccessClaims {
  try {
    const decoded = jwt.verify(token, env.jwtAccessSecret);
    const parsed = accessPayload.safeParse(decoded);
    if (!parsed.success) throw new HttpError(401, "Unauthorized");
    return { sub: parsed.data.sub, tokenVersion: parsed.data.tv ?? 0 };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, "Unauthorized");
  }
}
