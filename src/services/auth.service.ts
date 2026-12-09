import { randomUUID } from "node:crypto";
import { env } from "../env";
import { HttpError } from "../lib/http";
import { hashPassword, verifyPassword } from "../lib/password";
import { prisma } from "../lib/prisma";
import { hashToken, newRefreshToken, signAccessToken } from "../lib/tokens";

type PublicUser = { id: string; email: string; name: string };
type SessionTokens = { access_token: string; refresh_token: string };

// A replay inside this window is treated as two tabs refreshing together.
// A later replay of a rotated token revokes the whole session family.
const REUSE_GRACE_MS = 10_000;

function publicUser(user: PublicUser): PublicUser {
  return { id: user.id, email: user.email, name: user.name };
}

let dummyPasswordHash: Promise<string> | null = null;

function timingSafePasswordHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword("not-a-real-password");
  return dummyPasswordHash;
}

async function invalidCredentials(password: string): Promise<never> {
  await verifyPassword(password, await timingSafePasswordHash());
  throw new HttpError(401, "Invalid email or password");
}

async function issueTokens(userId: string, familyId = randomUUID()): Promise<SessionTokens> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { tokenVersion: true },
  });
  if (!user) throw new HttpError(401, "Unauthorized");

  const refreshToken = newRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId,
      familyId,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + env.refreshTtlMs),
    },
  });
  return {
    access_token: signAccessToken(userId, user.tokenVersion),
    refresh_token: refreshToken,
  };
}

async function revokeFamily(familyId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function registerUser(input: {
  email: string;
  name: string;
  password: string;
}) {
  const email = input.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new HttpError(409, "Email already in use");

  const user = await prisma.user.create({
    data: {
      email,
      name: input.name,
      passwordHash: await hashPassword(input.password),
    },
  });
  const tokens = await issueTokens(user.id);
  return { ...tokens, user: publicUser(user) };
}

export async function loginUser(input: { email: string; password: string }) {
  const user = await prisma.user.findUnique({
    where: { email: input.email.toLowerCase() },
  });
  if (!user) return invalidCredentials(input.password);
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    throw new HttpError(401, "Invalid email or password");
  }
  const tokens = await issueTokens(user.id);
  return { ...tokens, user: publicUser(user) };
}

export async function refreshSession(refreshToken: string): Promise<SessionTokens> {
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
  });
  if (!row) throw new HttpError(401, "Unauthorized");

  if (row.revokedAt) {
    const age = Date.now() - row.revokedAt.getTime();
    if (age >= REUSE_GRACE_MS) await revokeFamily(row.familyId);
    throw new HttpError(401, "Unauthorized");
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    throw new HttpError(401, "Unauthorized");
  }

  const next = newRefreshToken();
  const rotated = await prisma.$transaction(async (tx) => {
    const claimed = await tx.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) return false;
    await tx.refreshToken.create({
      data: {
        userId: row.userId,
        familyId: row.familyId,
        tokenHash: hashToken(next),
        expiresAt: new Date(Date.now() + env.refreshTtlMs),
      },
    });
    return true;
  });
  if (!rotated) throw new HttpError(401, "Unauthorized");

  const user = await prisma.user.findUnique({
    where: { id: row.userId },
    select: { tokenVersion: true },
  });
  if (!user) throw new HttpError(401, "Unauthorized");
  return {
    access_token: signAccessToken(row.userId, user.tokenVersion),
    refresh_token: next,
  };
}

export async function logoutUser(userId: string, refreshToken: string): Promise<void> {
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
  });
  if (!row || row.userId !== userId) throw new HttpError(401, "Unauthorized");
  await revokeFamily(row.familyId);
}

export async function getUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, "Unauthorized");
  return publicUser(user);
}

export async function updateUser(
  userId: string,
  input: { name: string; email: string },
) {
  const email = input.email.toLowerCase();
  const taken = await prisma.user.findUnique({ where: { email } });
  if (taken && taken.id !== userId) throw new HttpError(409, "Email already in use");
  const user = await prisma.user.update({
    where: { id: userId },
    data: { name: input.name, email },
  });
  return publicUser(user);
}

export async function changeUserPassword(
  userId: string,
  input: { oldPassword: string; password: string },
): Promise<SessionTokens> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, "Unauthorized");
  if (!(await verifyPassword(input.oldPassword, user.passwordHash))) {
    throw new HttpError(400, "Old password is incorrect");
  }
  if (input.oldPassword === input.password) {
    throw new HttpError(400, "Mật khẩu mới phải khác mật khẩu hiện tại");
  }

  const passwordHash = await hashPassword(input.password);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });
  return issueTokens(userId);
}
