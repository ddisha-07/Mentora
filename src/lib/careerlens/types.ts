export type ProficiencyLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface TransferEdge {
  targetId: string;
  similarity: number; // 0..1
}

export interface TaxonomySkill {
  id: string;
  name: string;
  category: string;
  aliases: string[];
  dependencies: string[];
  transfersTo: TransferEdge[];
}

export interface TargetRequirement {
  skillId: string;
  skillName: string;
  category?: string;
  weight: number; // relative importance (e.g., 1..5)
  requiredLevel: number; // 0..5 scale
  isMandatory?: boolean;
}

export interface OccupationTarget {
  id: string;
  title: string;
  category: string;
  description: string;
  requirements: TargetRequirement[];
}

export interface CatalogResource {
  id: string;
  title: string;
  provider: string;
  type: 'course' | 'project' | 'workshop' | 'guide';
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  category: string;
  durationHours: number;
  skillsCovered: string[]; // canonical skillIds
  description: string;
  bannerBg?: string;
}

export interface RedactionSummary {
  emailsRedacted: number;
  phonesRedacted: number;
  addressesRedacted: number;
  idsRedacted: number;
}

export interface ParsedSections {
  summary: string;
  experience: string;
  skills: string;
  projects: string;
  education: string;
  certifications: string;
  other: string;
}

export interface ExtractedSkillEvidence {
  skillId: string;
  skillName: string;
  category: string;
  proficiency: number; // 0..5
  monthsSinceLastUsed: number;
  decayFactor: number;
  decayedProficiency: number;
  evidenceQuote: string;
  sourceSection: string;
  confidence: number; // 0..1
  isUserEdited?: boolean;
}

export interface TransferCreditDetail {
  fromSkillId: string;
  fromSkillName: string;
  similarity: number;
  transferredScore: number;
}

export interface ScoredSkillGap {
  skillId: string;
  skillName: string;
  category: string;
  weight: number;
  requiredLevel: number;
  directProficiency: number;
  effectiveProficiency: number;
  gap: number;
  matchRatio: number;
  priorityScore: number;
  dependenciesCount: number;
  urgency: 'High' | 'Medium' | 'Foundational';
  transferCredit?: TransferCreditDetail;
  evidenceQuote?: string;
}

export interface RecommendedResourceItem {
  resource: CatalogResource;
  relevanceScore: number;
  mmrScore: number;
  gapCoverage: string[]; // skillNames covered
  gapCoverageIds: string[]; // skillIds covered
  estimatedHours: number;
  horizon: '30d' | '60d' | '90d';
}

export interface HorizonPlan {
  weeklyHours: number;
  days30: RecommendedResourceItem[];
  days60: RecommendedResourceItem[];
  days90: RecommendedResourceItem[];
  totalPlannedHours: number;
}

export interface GroundedNarrative {
  executiveSummary: string;
  levelJustification: string;
  strategicAdvice: string[];
  source: 'gemini' | 'deterministic-synthesis';
}

export interface CareerLensReport {
  reportId: string;
  userId?: string;
  createdAt: string;
  targetMode: 'role' | 'jd';
  targetId?: string;
  targetTitle: string;
  fieldOfInterest: string;
  weeklyHours: number;
  readinessScore: number; // 0..100
  currentLevel: 'Beginner' | 'Intermediate' | 'Advanced';
  redactionSummary: RedactionSummary;
  extractedSkills: ExtractedSkillEvidence[];
  skillGaps: ScoredSkillGap[];
  strengths: ScoredSkillGap[];
  plan: HorizonPlan;
  narrative: GroundedNarrative;
  journeyId?: string;
}
