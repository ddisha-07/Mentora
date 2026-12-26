import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHorizonPlan,
  computeGapAnalysis,
  computeRecencyDecay,
  detectSections,
  extractSkillsDeterministically,
  getOccupationByIdOrTitle,
  redactPii,
  resolveCanonicalSkill,
  TRANSFER_TAU,
} from './index';
import type { ExtractedSkillEvidence, TargetRequirement } from './types';

test('Recency decay follows CareerLens formula and respects 0.7 floor', () => {
  assert.equal(computeRecencyDecay(0), 1);
  assert.equal(computeRecencyDecay(12), 1);
  // 32 months => 1 - 0.005 * (32 - 12) = 1 - 0.10 = 0.9
  assert.equal(computeRecencyDecay(32), 0.9);
  // 100 months => 1 - 0.005 * 88 = 0.56 -> clamped to 0.7
  assert.equal(computeRecencyDecay(100), 0.7);
});

test('Gap engine worked example: transferable credit (tau=0.6), readiness 0-100, and priority ranking', () => {
  const userSkills: ExtractedSkillEvidence[] = [
    {
      skillId: 'python',
      skillName: 'Python',
      category: 'Programming Languages',
      proficiency: 4,
      monthsSinceLastUsed: 0, // decay = 1.0 -> u' = 4.0
      decayFactor: 1,
      decayedProficiency: 4,
      evidenceQuote: 'Built backend services in Python',
      sourceSection: 'experience',
      confidence: 0.9,
    },
    {
      skillId: 'sql',
      skillName: 'SQL',
      category: 'Databases',
      proficiency: 4,
      monthsSinceLastUsed: 32, // decay = 0.9 -> u' = 3.6
      decayFactor: 0.9,
      decayedProficiency: 3.6,
      evidenceQuote: 'Wrote complex SQL queries',
      sourceSection: 'experience',
      confidence: 0.85,
    },
  ];

  const targetRequirements: TargetRequirement[] = [
    // Direct match: 4.0 / 4.0 = 1.0
    { skillId: 'python', skillName: 'Python', weight: 4, requiredLevel: 4 },
    // Transfer from Python -> FastAPI (sim=0.65): 0.6 * 0.65 * 4.0 = 1.56
    { skillId: 'fastapi', skillName: 'FastAPI', weight: 3, requiredLevel: 4 },
    // No direct or transfer match: 0
    { skillId: 'kubernetes', skillName: 'Kubernetes', weight: 5, requiredLevel: 4, isMandatory: true },
  ];

  const result = computeGapAnalysis({ userSkills, targetRequirements });

  assert.ok(result.readinessScore >= 0 && result.readinessScore <= 100);

  const fastapiGap = result.skillGaps.find((g) => g.skillId === 'fastapi');
  assert.ok(fastapiGap);
  const expectedTransfer = Number((TRANSFER_TAU * 0.65 * 4).toFixed(2)); // 1.56
  assert.equal(fastapiGap.effectiveProficiency, expectedTransfer);
  assert.equal(fastapiGap.transferCredit?.fromSkillId, 'python');

  // Kubernetes has weight 5, gap 4, deps ['docker'] (1 dep => 1 + 0.1*1 = 1.1) => priority 22
  const k8sGap = result.skillGaps[0];
  assert.equal(k8sGap.skillId, 'kubernetes');
  assert.equal(k8sGap.priorityScore, 22);
});

test('Readiness score is monotonic with respect to skill proficiency', () => {
  const occupation = getOccupationByIdOrTitle('ai-engineer');
  assert.ok(occupation);

  const baseSkills: ExtractedSkillEvidence[] = [
    {
      skillId: 'python',
      skillName: 'Python',
      category: 'Programming Languages',
      proficiency: 2,
      monthsSinceLastUsed: 0,
      decayFactor: 1,
      decayedProficiency: 2,
      evidenceQuote: 'Python scripting',
      sourceSection: 'skills',
      confidence: 0.8,
    },
  ];

  const boostedSkills: ExtractedSkillEvidence[] = [
    { ...baseSkills[0], proficiency: 5, decayedProficiency: 5 },
    {
      skillId: 'embeddings_rag',
      skillName: 'Embeddings & RAG Pipelines',
      category: 'Generative AI',
      proficiency: 4,
      monthsSinceLastUsed: 0,
      decayFactor: 1,
      decayedProficiency: 4,
      evidenceQuote: 'Built enterprise RAG pipeline',
      sourceSection: 'projects',
      confidence: 0.9,
    },
  ];

  const low = computeGapAnalysis({ userSkills: baseSkills, targetRequirements: occupation.requirements });
  const high = computeGapAnalysis({ userSkills: boostedSkills, targetRequirements: occupation.requirements });

  assert.ok(high.readinessScore >= low.readinessScore);
});

test('MMR recommender packs diverse resources within 30/60/90-day capacity', () => {
  const occupation = getOccupationByIdOrTitle('ai-engineer')!;
  const gapResult = computeGapAnalysis({ userSkills: [], targetRequirements: occupation.requirements });

  const plan = buildHorizonPlan({
    skillGaps: gapResult.skillGaps,
    userLevel: 'Beginner',
    weeklyHours: 6,
  });

  const allItems = [...plan.days30, ...plan.days60, ...plan.days90];
  assert.ok(allItems.length >= 3);
  const uniqueIds = new Set(allItems.map((i) => i.resource.id));
  assert.equal(uniqueIds.size, allItems.length);
  assert.ok(plan.totalPlannedHours > 0);
});

test('PII redaction strips emails, phones, SSNs, and street addresses', () => {
  const raw =
    'Contact Jane Doe at jane.doe@example.com or +1 (555) 234-5678. Address: 742 Evergreen Terrace Street. SSN: 123-45-6789.';
  const { redactedText, summary } = redactPii(raw);

  assert.equal(summary.emailsRedacted, 1);
  assert.equal(summary.phonesRedacted, 1);
  assert.equal(summary.addressesRedacted, 1);
  assert.equal(summary.idsRedacted, 1);
  assert.ok(!redactedText.includes('jane.doe@example.com'));
  assert.ok(!redactedText.includes('123-45-6789'));
});

test('Section detection and taxonomy normalization extract canonical skills with evidence', () => {
  const resume = `
About:
AI Intern building autonomous agents.

Experience:
- Built microservices with FastAPI, Docker, and PostgreSQL (2026).

Skills:
Python, JS, K8s, LangChain, RAG
`;
  const sections = detectSections(resume);
  assert.ok(sections.experience.includes('FastAPI'));
  assert.ok(sections.skills.includes('LangChain'));

  assert.equal(resolveCanonicalSkill('js')?.id, 'javascript');
  assert.equal(resolveCanonicalSkill('k8s')?.id, 'kubernetes');
  assert.equal(resolveCanonicalSkill('RAG')?.id, 'embeddings_rag');

  const extracted = extractSkillsDeterministically(sections, resume);
  const ids = new Set(extracted.map((s) => s.skillId));
  assert.ok(ids.has('python'));
  assert.ok(ids.has('fastapi'));
  assert.ok(ids.has('docker'));
  assert.ok(ids.has('ai_agents'));
});
