import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function asyncRoute(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, issue?.message ?? "Invalid input");
  }
  return result.data;
}

export function readLimit(value: unknown, fallback: number, max = 50): number {
  if (typeof value !== "string" || value.length === 0) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

export function readQueryString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function userIdFrom(res: Response): string {
  const id = res.locals.userId;
  if (typeof id !== "string" || id.length === 0) {
    throw new HttpError(401, "Unauthorized");
  }
  return id;
}
