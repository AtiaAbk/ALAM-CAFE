import { getCfEnv } from "./cf-env";
import { prisma } from "./prisma";

export interface ItemRatingSummary {
  menuItemId: string;
  averageStars: number;
  ratingCount: number;
  weightedScore: number;
  latestRatingAt: Date | null;
}

/**
 * Computes item rating statistics excluding hidden reviews (§10).
 * Uses SQL GROUP BY on Cloudflare D1 to avoid loading all ratings into JS memory.
 */
export async function getMenuItemRatingSummaries(): Promise<
  Map<string, ItemRatingSummary>
> {
  const db = getCfEnv().DB;
  if (db) {
    const res = await db
      .prepare(
        'SELECT "menuItemId", SUM("stars") AS starSum, COUNT(*) AS cnt, MAX("createdAt") AS latestAt FROM "Rating" WHERE "isHidden" = 0 GROUP BY "menuItemId"'
      )
      .all<{
        menuItemId: string;
        starSum: number;
        cnt: number;
        latestAt: string | number | null;
      }>();

    const result = new Map<string, ItemRatingSummary>();
    for (const row of res.results ?? []) {
      const count = Number(row.cnt) || 0;
      const sum = Number(row.starSum) || 0;
      if (count <= 0) continue;
      const rawAvg = sum / count;
      const averageStars = Number(rawAvg.toFixed(1));
      const weightedScore = rawAvg * (count / (count + 1));
      const latestAt = row.latestAt ? new Date(row.latestAt) : null;
      result.set(row.menuItemId, {
        menuItemId: row.menuItemId,
        averageStars,
        ratingCount: count,
        weightedScore,
        latestRatingAt:
          latestAt && !Number.isNaN(latestAt.getTime()) ? latestAt : null,
      });
    }
    return result;
  }

  const ratings = await prisma.rating.findMany({
    where: { isHidden: false },
    select: {
      menuItemId: true,
      stars: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  const grouped = new Map<
    string,
    { sum: number; count: number; latestAt: Date | null }
  >();

  for (const r of ratings) {
    const entry = grouped.get(r.menuItemId) ?? {
      sum: 0,
      count: 0,
      latestAt: null,
    };
    entry.sum += r.stars;
    entry.count += 1;
    if (!entry.latestAt || r.createdAt > entry.latestAt) {
      entry.latestAt = r.createdAt;
    }
    grouped.set(r.menuItemId, entry);
  }

  const result = new Map<string, ItemRatingSummary>();
  for (const [menuItemId, entry] of grouped.entries()) {
    const averageStars = Number((entry.sum / entry.count).toFixed(1));
    const rawAvg = entry.sum / entry.count;
    const weightedScore = rawAvg * (entry.count / (entry.count + 1));
    result.set(menuItemId, {
      menuItemId,
      averageStars,
      ratingCount: entry.count,
      weightedScore,
      latestRatingAt: entry.latestAt,
    });
  }

  return result;
}

export function compareByPopularity(
  a: { id: string; sortOrder: number; name: string },
  b: { id: string; sortOrder: number; name: string },
  summaries: Map<string, ItemRatingSummary>
): number {
  const sa = summaries.get(a.id);
  const sb = summaries.get(b.id);

  // Unrated items always rank last
  if (!sa && !sb) {
    return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  }
  if (!sa) return 1;
  if (!sb) return -1;

  // Higher weightedScore first
  if (Math.abs(sb.weightedScore - sa.weightedScore) > 1e-9) {
    return sb.weightedScore - sa.weightedScore;
  }

  // Tie-break 1: more ratings first
  if (sb.ratingCount !== sa.ratingCount) {
    return sb.ratingCount - sa.ratingCount;
  }

  // Tie-break 2: most recent rating first
  const timeA = sa.latestRatingAt?.getTime() ?? 0;
  const timeB = sb.latestRatingAt?.getTime() ?? 0;
  if (timeB !== timeA) {
    return timeB - timeA;
  }

  return a.name.localeCompare(b.name);
}
