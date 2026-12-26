import { RESOURCES_CATALOG } from './catalog';
import type {
  CatalogResource,
  HorizonPlan,
  RecommendedResourceItem,
  ScoredSkillGap,
} from './types';

const LEVEL_RANK: Record<CatalogResource['level'], number> = {
  Beginner: 1,
  Intermediate: 2,
  Advanced: 3,
};

/**
 * Scores a catalog resource across gap priority coverage, difficulty fit, and time efficiency.
 */
function scoreResourceRelevance(
  resource: CatalogResource,
  gapMap: Map<string, ScoredSkillGap>,
  maxPrioritySum: number,
  userLevel: 'Beginner' | 'Intermediate' | 'Advanced'
): { relevanceScore: number; coveredIds: string[]; coveredNames: string[] } {
  const coveredIds: string[] = [];
  const coveredNames: string[] = [];
  let prioritySum = 0;

  for (const skillId of resource.skillsCovered) {
    const gap = gapMap.get(skillId.toLowerCase());
    if (gap) {
      coveredIds.push(gap.skillId);
      coveredNames.push(gap.skillName);
      prioritySum += gap.priorityScore;
    }
  }

  if (coveredIds.length === 0) {
    return { relevanceScore: 0, coveredIds, coveredNames };
  }

  // Attribute 1: Priority gap coverage (0..1)
  const coverageAttr = maxPrioritySum > 0 ? Math.min(1, prioritySum / maxPrioritySum) : 0;

  // Attribute 2: Level alignment (penalize jumping too far above current baseline)
  const userRank = LEVEL_RANK[userLevel];
  const resRank = LEVEL_RANK[resource.level];
  const levelDiff = Math.abs(resRank - userRank);
  const levelFitAttr = levelDiff === 0 ? 1.0 : levelDiff === 1 ? 0.75 : 0.4;

  // Attribute 3: Time efficiency (prefer high-density modules 5-10h)
  const efficiencyAttr = Math.min(1, 8 / Math.max(4, resource.durationHours));

  const relevanceScore = Number(
    (0.65 * coverageAttr + 0.2 * levelFitAttr + 0.15 * efficiencyAttr).toFixed(4)
  );

  return { relevanceScore, coveredIds, coveredNames };
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Deterministic Maximal Marginal Relevance (MMR) selector + 30/60/90-day capacity packer.
 */
export function buildHorizonPlan(input: {
  skillGaps: ScoredSkillGap[];
  userLevel: 'Beginner' | 'Intermediate' | 'Advanced';
  weeklyHours: number;
  lambda?: number;
}): HorizonPlan {
  const weeklyHours = Math.min(40, Math.max(2, Number(input.weeklyHours) || 8));
  const lambda = input.lambda ?? 0.7;

  const gapMap = new Map<string, ScoredSkillGap>();
  let totalTopPriority = 0;
  for (const g of input.skillGaps) {
    gapMap.set(g.skillId.toLowerCase(), g);
  }
  // Normalize against top 3 gap priorities so single-course matches score smoothly in [0, 1]
  totalTopPriority = input.skillGaps
    .slice(0, 3)
    .reduce((acc, g) => acc + g.priorityScore, 0);

  const candidates = RESOURCES_CATALOG.map((resource) => {
    const scored = scoreResourceRelevance(resource, gapMap, totalTopPriority, input.userLevel);
    return {
      resource,
      ...scored,
    };
  }).filter((c) => c.relevanceScore > 0);

  // MMR greedy selection up to 90-day total capacity
  const horizonCapacityHours = Number((weeklyHours * 4.3).toFixed(1)); // ~1 month per 30-day block
  const maxTotalHours = horizonCapacityHours * 3;

  const selected: Array<{
    resource: CatalogResource;
    relevanceScore: number;
    mmrScore: number;
    coveredIds: string[];
    coveredNames: string[];
  }> = [];

  const remaining = [...candidates];
  let accumulatedHours = 0;

  while (remaining.length > 0 && selected.length < 12) {
    let bestIdx = -1;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      let maxSimToSelected = 0;
      for (const sel of selected) {
        const sim = jaccardSimilarity(cand.resource.skillsCovered, sel.resource.skillsCovered);
        if (sim > maxSimToSelected) maxSimToSelected = sim;
      }

      const mmr = lambda * cand.relevanceScore - (1 - lambda) * maxSimToSelected;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;
    const chosen = remaining.splice(bestIdx, 1)[0];

    if (accumulatedHours + chosen.resource.durationHours > maxTotalHours && selected.length >= 3) {
      continue;
    }

    selected.push({
      ...chosen,
      mmrScore: Number(bestMmr.toFixed(4)),
    });
    accumulatedHours += chosen.resource.durationHours;
  }

  // Pack selected resources into 30d, 60d, 90d horizons respecting monthly capacity
  const days30: RecommendedResourceItem[] = [];
  const days60: RecommendedResourceItem[] = [];
  const days90: RecommendedResourceItem[] = [];

  let h30 = 0;
  let h60 = 0;
  let h90 = 0;

  for (const item of selected) {
    const dur = item.resource.durationHours;
    let horizon: '30d' | '60d' | '90d' = '90d';

    if (h30 + dur <= horizonCapacityHours || days30.length === 0) {
      horizon = '30d';
      h30 += dur;
    } else if (h60 + dur <= horizonCapacityHours || days60.length === 0) {
      horizon = '60d';
      h60 += dur;
    } else {
      horizon = '90d';
      h90 += dur;
    }

    const packed: RecommendedResourceItem = {
      resource: item.resource,
      relevanceScore: item.relevanceScore,
      mmrScore: item.mmrScore,
      gapCoverage: item.coveredNames,
      gapCoverageIds: item.coveredIds,
      estimatedHours: dur,
      horizon,
    };

    if (horizon === '30d') days30.push(packed);
    else if (horizon === '60d') days60.push(packed);
    else days90.push(packed);
  }

  return {
    weeklyHours,
    days30,
    days60,
    days90,
    totalPlannedHours: Number((h30 + h60 + h90).toFixed(1)),
  };
}
