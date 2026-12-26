import { getSkillById, SKILLS_TAXONOMY } from './catalog';
import type {
  ExtractedSkillEvidence,
  ScoredSkillGap,
  TargetRequirement,
  TransferCreditDetail,
} from './types';

export const TRANSFER_TAU = 0.6;

/**
 * CareerLens recency decay formula:
 * decay_s = max(0.7, 1 - 0.005 * max(0, months - 12))
 */
export function computeRecencyDecay(monthsSinceLastUsed: number): number {
  const safeMonths = Math.max(0, Number.isFinite(monthsSinceLastUsed) ? monthsSinceLastUsed : 0);
  const decay = Math.max(0.7, 1 - 0.005 * Math.max(0, safeMonths - 12));
  return Number(decay.toFixed(4));
}

/**
 * Builds a lookup of similarity sim(targetSkill, sourceSkill) from the skill taxonomy.
 * Checks direct edges (source -> target) and reverses symmetric edges cleanly.
 */
function buildSimilarityMap(): Map<string, Map<string, number>> {
  const map = new Map<string, Map<string, number>>();

  const ensure = (targetId: string) => {
    const key = targetId.toLowerCase();
    if (!map.has(key)) map.set(key, new Map());
    return map.get(key)!;
  };

  for (const skill of SKILLS_TAXONOMY) {
    for (const edge of skill.transfersTo) {
      const targetMap = ensure(edge.targetId);
      const existing = targetMap.get(skill.id.toLowerCase()) ?? 0;
      if (edge.similarity > existing) {
        targetMap.set(skill.id.toLowerCase(), edge.similarity);
      }
    }
  }

  return map;
}

const INBOUND_SIMILARITY = buildSimilarityMap();

export interface GapAnalysisInput {
  userSkills: ExtractedSkillEvidence[];
  targetRequirements: TargetRequirement[];
}

export interface GapAnalysisOutput {
  readinessScore: number; // 0..100
  currentLevel: 'Beginner' | 'Intermediate' | 'Advanced';
  skillGaps: ScoredSkillGap[];
  strengths: ScoredSkillGap[];
  normalizedUserSkills: ExtractedSkillEvidence[];
}

/**
 * Pure deterministic CareerLens gap scoring engine:
 * 1. Applies recency decay to user skills: u'_s = u_s * decay_s
 * 2. Computes transferable skill credit (tau = 0.6): u_eff,s = max(u'_s, max_t(0.6 * sim(s,t) * u'_t))
 * 3. Computes readiness score (0..100): 100 * sum(w_s * match_s) / sum(w_s)
 * 4. Ranks gaps by priority: w_s * gap_s * (1 + 0.1 * deps_s)
 */
export function computeGapAnalysis(input: GapAnalysisInput): GapAnalysisOutput {
  const normalizedUserSkills = (input.userSkills || []).map((s) => {
    const clampedProficiency = Math.min(5, Math.max(0, Number(s.proficiency) || 0));
    const decayFactor = computeRecencyDecay(s.monthsSinceLastUsed);
    const decayedProficiency = Number((clampedProficiency * decayFactor).toFixed(4));
    return {
      ...s,
      proficiency: clampedProficiency,
      decayFactor,
      decayedProficiency,
    };
  });

  const userPrimeMap = new Map<string, ExtractedSkillEvidence>();
  for (const s of normalizedUserSkills) {
    const key = s.skillId.toLowerCase();
    const prev = userPrimeMap.get(key);
    if (!prev || s.decayedProficiency > prev.decayedProficiency) {
      userPrimeMap.set(key, s);
    }
  }

  const requirements = input.targetRequirements || [];
  let weightedMatchSum = 0;
  let totalWeight = 0;

  const allScored: ScoredSkillGap[] = [];

  for (const req of requirements) {
    const reqKey = req.skillId.toLowerCase();
    const weight = Math.max(0.1, Number(req.weight) || 1);
    const requiredLevel = Math.min(5, Math.max(0.5, Number(req.requiredLevel) || 3));
    const taxonomySkill = getSkillById(reqKey);
    const depsCount = taxonomySkill?.dependencies.length ?? 0;

    const directEntry = userPrimeMap.get(reqKey);
    const directProficiency = directEntry?.decayedProficiency ?? 0;

    // Evaluate transferable credit from any possessed skill t -> target s
    let bestTransfer: TransferCreditDetail | undefined;
    const inboundSources = INBOUND_SIMILARITY.get(reqKey);

    if (inboundSources) {
      for (const [sourceSkillId, similarity] of inboundSources.entries()) {
        if (sourceSkillId === reqKey) continue;
        const sourceSkill = userPrimeMap.get(sourceSkillId);
        if (!sourceSkill || sourceSkill.decayedProficiency <= 0) continue;

        const transferredScore = Number(
          (TRANSFER_TAU * similarity * sourceSkill.decayedProficiency).toFixed(4)
        );
        if (
          transferredScore > directProficiency &&
          (!bestTransfer || transferredScore > bestTransfer.transferredScore)
        ) {
          bestTransfer = {
            fromSkillId: sourceSkill.skillId,
            fromSkillName: sourceSkill.skillName,
            similarity,
            transferredScore: Number(transferredScore.toFixed(2)),
          };
        }
      }
    }

    const effectiveProficiency = Number(
      Math.min(5, Math.max(directProficiency, bestTransfer?.transferredScore ?? 0)).toFixed(2)
    );

    const matchRatio = Number(Math.min(1, effectiveProficiency / requiredLevel).toFixed(4));
    const gap = Number(Math.max(0, requiredLevel - effectiveProficiency).toFixed(2));
    const priorityScore = Number((weight * gap * (1 + 0.1 * depsCount)).toFixed(3));

    weightedMatchSum += weight * matchRatio;
    totalWeight += weight;

    let urgency: 'High' | 'Medium' | 'Foundational' = 'Foundational';
    if (gap >= 2.0 || (req.isMandatory && gap >= 1.0) || priorityScore >= 7) {
      urgency = 'High';
    } else if (gap >= 0.8 || priorityScore >= 3) {
      urgency = 'Medium';
    }

    allScored.push({
      skillId: req.skillId,
      skillName: req.skillName || taxonomySkill?.name || req.skillId,
      category: req.category || taxonomySkill?.category || 'Core Competency',
      weight,
      requiredLevel,
      directProficiency: Number(directProficiency.toFixed(2)),
      effectiveProficiency,
      gap,
      matchRatio: Number(matchRatio.toFixed(2)),
      priorityScore,
      dependenciesCount: depsCount,
      urgency,
      transferCredit: bestTransfer,
      evidenceQuote: directEntry?.evidenceQuote,
    });
  }

  const rawReadiness = totalWeight > 0 ? 100 * (weightedMatchSum / totalWeight) : 100;
  const readinessScore = Math.min(100, Math.max(0, Math.round(rawReadiness)));

  const skillGaps = allScored
    .filter((item) => item.gap > 0.1)
    .sort((a, b) => b.priorityScore - a.priorityScore);

  const strengths = allScored
    .filter((item) => item.gap <= 0.1 || item.effectiveProficiency >= item.requiredLevel * 0.85)
    .sort((a, b) => b.effectiveProficiency - a.effectiveProficiency);

  let currentLevel: 'Beginner' | 'Intermediate' | 'Advanced' = 'Intermediate';
  if (readinessScore < 45 || normalizedUserSkills.length < 3) {
    currentLevel = 'Beginner';
  } else if (readinessScore >= 75) {
    currentLevel = 'Advanced';
  }

  return {
    readinessScore,
    currentLevel,
    skillGaps,
    strengths,
    normalizedUserSkills,
  };
}
