import type { PrismaClient } from '@prisma/client';
import { recordAuditLog } from '../admin/admin.logging';

/**
 * YouTube Data API v3 quotas reset at midnight Pacific Time (America/Los_Angeles).
 */
export function getYoutubeQuotaDay(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export interface ReserveQuotaInput {
  prisma: PrismaClient;
  units: number;
  kind: 'search' | 'list';
  dailySearchBudget: number;
  dailyUnitCap: number;
  actorId?: string | null;
}

export interface ReserveQuotaResult {
  allowed: boolean;
  unitsUsed: number;
  searchCalls: number;
  warned80: boolean;
}

/**
 * Atomically reserves YouTube API quota units before making a network call.
 * Search calls (100 units) are additionally guarded by `dailySearchBudget`.
 */
export async function reserveYoutubeQuota(input: ReserveQuotaInput): Promise<ReserveQuotaResult> {
  const day = getYoutubeQuotaDay();
  const { prisma, units, kind, dailySearchBudget, dailyUnitCap } = input;

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.videoApiUsageDaily.upsert({
      where: { day },
      create: { day },
      update: {},
    });

    const nextUnits = existing.unitsUsed + units;
    const nextSearchCalls = existing.searchCalls + (kind === 'search' ? 1 : 0);

    if (nextUnits > dailyUnitCap) {
      return {
        allowed: false,
        unitsUsed: existing.unitsUsed,
        searchCalls: existing.searchCalls,
        warned80: Boolean(existing.warned80At),
        justCrossed80: false,
      };
    }

    if (kind === 'search' && nextSearchCalls > dailySearchBudget) {
      return {
        allowed: false,
        unitsUsed: existing.unitsUsed,
        searchCalls: existing.searchCalls,
        warned80: Boolean(existing.warned80At),
        justCrossed80: false,
      };
    }

    const search80 =
      kind === 'search' && dailySearchBudget > 0 && nextSearchCalls / dailySearchBudget >= 0.8;
    const unit80 = dailyUnitCap > 0 && nextUnits / dailyUnitCap >= 0.8;
    const justCrossed80 = !existing.warned80At && (search80 || unit80);

    const updated = await tx.videoApiUsageDaily.update({
      where: { day },
      data: {
        unitsUsed: { increment: units },
        searchCalls: { increment: kind === 'search' ? 1 : 0 },
        listCalls: { increment: kind === 'list' ? 1 : 0 },
        ...(justCrossed80 ? { warned80At: new Date() } : {}),
      },
    });

    return {
      allowed: true,
      unitsUsed: updated.unitsUsed,
      searchCalls: updated.searchCalls,
      warned80: Boolean(updated.warned80At),
      justCrossed80,
    };
  });

  if (result.justCrossed80) {
    await recordAuditLog(prisma, {
      actorId: input.actorId ?? '00000000-0000-0000-0000-000000000000',
      action: 'videos.quota_80_warning',
      targetType: 'video_api_usage',
      targetId: day,
      metadata: {
        day,
        unitsUsed: result.unitsUsed,
        searchCalls: result.searchCalls,
        dailySearchBudget,
        dailyUnitCap,
      },
    }).catch(() => undefined);
  }

  return {
    allowed: result.allowed,
    unitsUsed: result.unitsUsed,
    searchCalls: result.searchCalls,
    warned80: result.warned80,
  };
}

export async function recordVideoCacheEvent(
  prisma: PrismaClient,
  type: 'hit' | 'miss' | 'error',
): Promise<void> {
  const day = getYoutubeQuotaDay();
  const field = type === 'hit' ? 'cacheHits' : type === 'miss' ? 'cacheMisses' : 'errors';
  await prisma.videoApiUsageDaily
    .upsert({
      where: { day },
      create: { day, [field]: 1 },
      update: { [field]: { increment: 1 } },
    })
    .catch(() => undefined);
}
