import { PrismaClient } from "@prisma/client";

/**
 * U serverless okruženju (Vercel) svaka instanca bez `connection_limit` otvara
 * više direktnih konekcija prema Postgresu, što brzo iscrpi limit baze
 * (`FATAL: too many connections`). Ograničavamo pool na 1 konekciju po Vercel
 * instanci (3 lokalno) ako URL već nema postavljen `connection_limit`.
 */
function datasourceUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (!u.searchParams.has("connection_limit")) {
      u.searchParams.set("connection_limit", process.env.VERCEL ? "1" : "3");
    }
    if (!u.searchParams.has("pool_timeout")) {
      u.searchParams.set("pool_timeout", "20");
    }
    return u.toString();
  } catch {
    return raw;
  }
}

// Singleton Prisma klijent — sprječava iscrpljivanje konekcija u devu i na Vercelu.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasourceUrl: datasourceUrl(),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

globalForPrisma.prisma = prisma;
