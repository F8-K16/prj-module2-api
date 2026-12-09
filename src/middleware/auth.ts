import type { NextFunction, Request, Response } from "express";
import { asyncRoute, HttpError } from "../lib/http";
import { prisma } from "../lib/prisma";
import { readAccessToken } from "../lib/tokens";

function bearerToken(req: Request): string {
  const header = req.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
}

async function userIdFromAccessToken(token: string): Promise<string> {
  const claims = readAccessToken(token);
  const user = await prisma.user.findUnique({
    where: { id: claims.sub },
    select: { tokenVersion: true },
  });
  if (!user || user.tokenVersion !== claims.tokenVersion) {
    throw new HttpError(401, "Unauthorized");
  }
  return claims.sub;
}

export const requireAuth = asyncRoute(async (req, res, next) => {
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, "Unauthorized");
  res.locals.userId = await userIdFromAccessToken(token);
  next();
});

export const optionalAuth = asyncRoute(async (req, res, next) => {
  const token = bearerToken(req);
  if (token) {
    try {
      res.locals.userId = await userIdFromAccessToken(token);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      res.locals.userId = undefined;
    }
  }
  next();
});

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ message: "Not found" });
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    res.status(error.status).json({ message: error.message });
    return;
  }
  res.status(500).json({ message: "Internal server error" });
}
