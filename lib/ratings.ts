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
 * Score = average of non-hidden ratings, weighted by count.
 * No ratings -> ranks last (weightedScore = -1).
 * Tie-break: more ratings first, then most recent rating.
 */
export async function getMenuItemRatingSummaries(): Promise<
  Map<string, ItemRatingSummary>
> {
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

  // Bayesian / count-weighted score so higher star average with solid count wins
  // Formula: avg * (count / (count + 1)) gives both average quality and count weight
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
