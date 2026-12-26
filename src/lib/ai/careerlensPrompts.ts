import { GoogleGenAI } from '@google/genai';
import {
  SKILLS_TAXONOMY,
  computeRecencyDecay,
  extractSkillsDeterministically,
  resolveCanonicalSkill,
} from '@/lib/careerlens';
import type {
  CareerLensReport,
  ExtractedSkillEvidence,
  GroundedNarrative,
  HorizonPlan,
  ParsedSections,
  ScoredSkillGap,
  TargetRequirement,
} from '@/lib/careerlens';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({ apiKey: apiKey.trim() });
}

function parseJsonBlock<T>(rawText: string): T | null {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  const candidates = [trimmed];

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  if (fenced?.[1]) candidates.push(fenced[1].trim());

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // try next candidate
    }
  }
  return null;
}

async function generateStructuredJson<T>(
  systemInstruction: string,
  userPrompt: string,
  timeoutMs = 2200
): Promise<T | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  try {
    const apiPromise = ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction,
        temperature: 0.2,
        maxOutputTokens: 1600,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), timeoutMs)
    );

    const response = await Promise.race([apiPromise, timeoutPromise]);
    if (!response) {
      console.warn(`CareerLens Gemini call exceeded ${timeoutMs}ms budget; using deterministic fallback.`);
      return null;
    }

    return parseJsonBlock<T>(response.text || '');
  } catch (err) {
    console.warn('CareerLens Gemini call failed, falling back to deterministic engine:', err);
    return null;
  }
}

/**
 * P-01: Resume / LinkedIn Skill Extraction with Verbatim Evidence.
 * Merges Gemini evidence extraction with deterministic taxonomy matching.
 */
export async function extractSkillsWithEvidence(input: {
  redactedText: string;
  sections: ParsedSections;
}): Promise<{ skills: ExtractedSkillEvidence[]; extractionSource: 'hybrid-gemini' | 'deterministic' }> {
  const deterministicSkills = extractSkillsDeterministically(input.sections, input.redactedText);

  const taxonomyList = SKILLS_TAXONOMY.map((s) => `${s.id} (${s.name})`).join(', ');
  const systemInstruction = `You are CareerLens Prompt P-01 (Skill Evidence Extractor).
Extract technical and professional skills from the redacted resume/LinkedIn text.
RULES:
- Map skills to canonical IDs from this taxonomy when applicable: [${taxonomyList}].
- Rate proficiency strictly on a 0 to 5 scale (0=none, 1=awareness, 2=novice, 3=intermediate, 4=advanced, 5=expert).
- Estimate months_since_last_used (0 if current/present).
- You MUST include a short verbatim quote from the input text as evidence_quote.
- Never invent skills not supported by the text.
Return JSON: { "skills": [ { "skill_id": "...", "skill_name": "...", "proficiency": 3, "months_since_last_used": 0, "evidence_quote": "...", "source_section": "experience|skills|projects|summary", "confidence": 0.9 } ] }`;

  const llmResult = await generateStructuredJson<{
    skills?: Array<{
      skill_id?: string;
      skill_name?: string;
      proficiency?: number;
      months_since_last_used?: number;
      evidence_quote?: string;
      source_section?: string;
      confidence?: number;
    }>;
  }>(systemInstruction, `REDACTED PROFILE TEXT:\n"""\n${input.redactedText.slice(0, 12000)}\n"""`);

  if (!llmResult?.skills || llmResult.skills.length === 0) {
    return { skills: deterministicSkills, extractionSource: 'deterministic' };
  }

  const merged = new Map<string, ExtractedSkillEvidence>();
  for (const det of deterministicSkills) {
    merged.set(det.skillId, det);
  }

  for (const item of llmResult.skills) {
    const resolved =
      resolveCanonicalSkill(item.skill_id || '') ||
      resolveCanonicalSkill(item.skill_name || '');
    if (!resolved) continue;

    const proficiency = Math.min(5, Math.max(0, Number(item.proficiency) || 2.5));
    const months = Math.max(0, Number(item.months_since_last_used) || 0);
    const decayFactor = computeRecencyDecay(months);
    const quote = (item.evidence_quote || '').trim();
    if (!quote) continue;

    merged.set(resolved.id, {
      skillId: resolved.id,
      skillName: resolved.name,
      category: resolved.category,
      proficiency,
      monthsSinceLastUsed: months,
      decayFactor,
      decayedProficiency: Number((proficiency * decayFactor).toFixed(2)),
      evidenceQuote: quote.slice(0, 220),
      sourceSection: item.source_section || 'experience',
      confidence: Math.min(1, Math.max(0.4, Number(item.confidence) || 0.85)),
    });
  }

  return {
    skills: Array.from(merged.values()).sort((a, b) => b.proficiency - a.proficiency),
    extractionSource: 'hybrid-gemini',
  };
}

/**
 * P-02: Job Description Requirements Extraction.
 * Extracts weighted 0-5 target requirements from a pasted Job Description.
 */
export async function extractRequirementsFromJd(input: {
  jdText: string;
  targetTitleHint?: string;
}): Promise<{ targetTitle: string; requirements: TargetRequirement[]; source: 'gemini' | 'deterministic' }> {
  const taxonomyList = SKILLS_TAXONOMY.map((s) => `${s.id} (${s.name})`).join(', ');
  const systemInstruction = `You are CareerLens Prompt P-02 (Job Description Requirements Extractor).
Parse the pasted Job Description into structured skill requirements mapped to canonical taxonomy IDs: [${taxonomyList}].
RULES:
- Assign weight 1..5 based on emphasis in the JD (5=core mandatory, 3=important, 1-2=nice-to-have).
- Assign required_level 1..5 (3=solid production proficiency, 4=senior mastery, 5=architect/expert).
Return JSON: { "target_title": "...", "requirements": [ { "skill_id": "...", "skill_name": "...", "weight": 4, "required_level": 4, "is_mandatory": true } ] }`;

  const llmResult = await generateStructuredJson<{
    target_title?: string;
    requirements?: Array<{
      skill_id?: string;
      skill_name?: string;
      weight?: number;
      required_level?: number;
      is_mandatory?: boolean;
    }>;
  }>(
    systemInstruction,
    `Target Role Hint: ${input.targetTitleHint || 'Not specified'}\n\nJOB DESCRIPTION:\n"""\n${input.jdText.slice(0, 12000)}\n"""`
  );

  const reqMap = new Map<string, TargetRequirement>();

  if (llmResult?.requirements && llmResult.requirements.length > 0) {
    for (const r of llmResult.requirements) {
      const resolved =
        resolveCanonicalSkill(r.skill_id || '') ||
        resolveCanonicalSkill(r.skill_name || '');
      if (!resolved) continue;
      reqMap.set(resolved.id, {
        skillId: resolved.id,
        skillName: resolved.name,
        category: resolved.category,
        weight: Math.min(5, Math.max(1, Number(r.weight) || 3)),
        requiredLevel: Math.min(5, Math.max(1, Number(r.required_level) || 3.5)),
        isMandatory: Boolean(r.is_mandatory),
      });
    }
    if (reqMap.size > 0) {
      return {
        targetTitle: (llmResult.target_title || input.targetTitleHint || 'Target Role').trim(),
        requirements: Array.from(reqMap.values()),
        source: 'gemini',
      };
    }
  }

  // Deterministic fallback JD keyword extraction
  const lowerJd = input.jdText.toLowerCase();
  for (const skill of SKILLS_TAXONOMY) {
    const terms = [skill.name, ...skill.aliases];
    const matched = terms.some((t) => {
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?<![a-zA-Z0-9+#.])${escaped}(?![a-zA-Z0-9+#.])`, 'i').test(lowerJd);
    });
    if (matched) {
      reqMap.set(skill.id, {
        skillId: skill.id,
        skillName: skill.name,
        category: skill.category,
        weight: 4,
        requiredLevel: 3.5,
        isMandatory: true,
      });
    }
  }

  return {
    targetTitle: (input.targetTitleHint || 'Custom Target Role').trim(),
    requirements: Array.from(reqMap.values()),
    source: 'deterministic',
  };
}

/**
 * P-05: Grounded Executive Narrative Synthesis.
 * Synthesizes human-readable career guidance strictly anchored in deterministic scores.
 */
export async function synthesizeGroundedNarrative(input: {
  targetTitle: string;
  readinessScore: number;
  currentLevel: 'Beginner' | 'Intermediate' | 'Advanced';
  skillGaps: ScoredSkillGap[];
  strengths: ScoredSkillGap[];
  plan: HorizonPlan;
}): Promise<GroundedNarrative> {
  const topGaps = input.skillGaps.slice(0, 4);
  const topStrengths = input.strengths.slice(0, 4);

  const deterministicNarrative: GroundedNarrative = {
    executiveSummary:
      topGaps.length > 0
        ? `Your deterministic readiness score for ${input.targetTitle} is ${input.readinessScore}/100 (${input.currentLevel} tier). Your highest-leverage priority gaps are ${topGaps
            .slice(0, 3)
            .map((g) => `${g.skillName} (gap ${g.gap.toFixed(1)}, priority ${g.priorityScore.toFixed(1)})`)
            .join(', ')}.`
        : `Your readiness score for ${input.targetTitle} is ${input.readinessScore}/100 (${input.currentLevel} tier), covering all primary target competencies.`,
    levelJustification:
      topStrengths.length > 0
        ? `Verified baseline strengths in ${topStrengths
            .map((s) => `${s.skillName} (${s.effectiveProficiency.toFixed(1)}/5)`)
            .join(', ')} anchor your ${input.currentLevel} placement.`
        : `Placed in ${input.currentLevel} tier based on a ${input.readinessScore}/100 weighted skill match across target requirements.`,
    strategicAdvice: [
      topGaps[0]
        ? `Days 1–30 focus: Close "${topGaps[0].skillName}" first (priority score ${topGaps[0].priorityScore.toFixed(1)}) via ${input.plan.days30[0]?.resource.title || 'your Day 1–30 modules'}.`
        : 'Maintain mastery through applied architectural drills and assessments.',
      `At ${input.plan.weeklyHours} hrs/week, your ${input.plan.totalPlannedHours}h 30/60/90-day roadmap balances gap coverage with diverse topic sequencing.`,
      'Pass each module gate (>=70%) to convert self-reported and CV evidence into verified Mentora credentials.',
    ],
    source: 'deterministic-synthesis',
  };

  const factsPayload = {
    targetTitle: input.targetTitle,
    readinessScore: input.readinessScore,
    currentLevel: input.currentLevel,
    topStrengths: topStrengths.map((s) => ({
      skill: s.skillName,
      effectiveProficiency: s.effectiveProficiency,
      requiredLevel: s.requiredLevel,
    })),
    topGaps: topGaps.map((g) => ({
      skill: g.skillName,
      effectiveProficiency: g.effectiveProficiency,
      requiredLevel: g.requiredLevel,
      gap: g.gap,
      priorityScore: g.priorityScore,
      transferCredit: g.transferCredit?.fromSkillName || null,
    })),
    planSummary: {
      weeklyHours: input.plan.weeklyHours,
      days30Count: input.plan.days30.length,
      days60Count: input.plan.days60.length,
      days90Count: input.plan.days90.length,
      totalPlannedHours: input.plan.totalPlannedHours,
    },
  };

  const systemInstruction = `You are CareerLens Prompt P-05 (Grounded Executive Report Synthesizer).
Write a concise, encouraging executive narrative strictly grounded in the provided JSON facts.
DO NOT invent any numbers, skills, or courses outside the JSON facts.
Return JSON: { "executiveSummary": "...", "levelJustification": "...", "strategicAdvice": ["...", "...", "..."] }`;

  const llmNarrative = await generateStructuredJson<{
    executiveSummary?: string;
    levelJustification?: string;
    strategicAdvice?: string[];
  }>(systemInstruction, JSON.stringify(factsPayload));

  if (llmNarrative?.executiveSummary && llmNarrative?.levelJustification) {
    return {
      executiveSummary: llmNarrative.executiveSummary,
      levelJustification: llmNarrative.levelJustification,
      strategicAdvice:
        Array.isArray(llmNarrative.strategicAdvice) && llmNarrative.strategicAdvice.length > 0
          ? llmNarrative.strategicAdvice.slice(0, 4)
          : deterministicNarrative.strategicAdvice,
      source: 'gemini',
    };
  }

  return deterministicNarrative;
}

/**
 * P-09: Grounded Career Coach Q&A (Kai Integration).
 */
export async function answerCoachQuery(input: {
  question: string;
  mode: 'architect' | 'interviewer' | 'drill' | 'debug';
  report: CareerLensReport | null;
  history: Array<{ sender: string; content: string }>;
}): Promise<{
  reply: string;
  suggestedFollowups: string[];
  groundedSource: 'gemini' | 'deterministic';
}> {
  const report = input.report;
  const topGap = report?.skillGaps?.[0];
  const nextResource = report?.plan?.days30?.[0];

  const reportFacts = report
    ? {
        targetTitle: report.targetTitle,
        readinessScore: report.readinessScore,
        currentLevel: report.currentLevel,
        topGaps: report.skillGaps.slice(0, 5).map((g) => ({
          skill: g.skillName,
          effective: g.effectiveProficiency,
          required: g.requiredLevel,
          gap: g.gap,
          priority: g.priorityScore,
          urgency: g.urgency,
        })),
        strengths: report.strengths.slice(0, 5).map((s) => ({
          skill: s.skillName,
          effective: s.effectiveProficiency,
        })),
        plan30d: report.plan.days30.map((r) => r.resource.title),
        plan60d: report.plan.days60.map((r) => r.resource.title),
        plan90d: report.plan.days90.map((r) => r.resource.title),
      }
    : null;

  const systemInstruction = `You are Kai, Mentora's CareerLens-grounded Career Coach (Prompt P-09).
Current Coaching Mode: ${input.mode}.
GROUNDING RULES:
- Anchor all advice about the learner's readiness, gaps, strengths, and 30/60/90-day plan strictly in the provided REPORT_FACTS JSON.
- If REPORT_FACTS is null, guide the learner cleanly and suggest completing CareerLens onboarding for personalized scoring.
- Provide practical, concise technical guidance tailored to the active mode (${input.mode}).
Return JSON: { "reply": "markdown response", "suggestedFollowups": ["...", "..."] }`;

  const userPrompt = `REPORT_FACTS: ${JSON.stringify(reportFacts)}

RECENT CHAT:
${input.history
  .slice(-6)
  .map((m) => `${m.sender.toUpperCase()}: ${m.content}`)
  .join('\n')}

USER QUESTION:
"${input.question}"`;

  const llmResponse = await generateStructuredJson<{
    reply?: string;
    suggestedFollowups?: string[];
  }>(systemInstruction, userPrompt);

  if (llmResponse?.reply) {
    return {
      reply: llmResponse.reply,
      suggestedFollowups:
        Array.isArray(llmResponse.suggestedFollowups) && llmResponse.suggestedFollowups.length > 0
          ? llmResponse.suggestedFollowups.slice(0, 3)
          : [
              topGap ? `How should I tackle my ${topGap.skillName} gap first?` : 'Review my 30-day roadmap',
              'Give me a 70%-gate diagnostic scenario',
            ],
      groundedSource: 'gemini',
    };
  }

  // Deterministic grounded fallback when GEMINI_API_KEY is absent
  if (report) {
    const gapList = report.skillGaps
      .slice(0, 3)
      .map((g, i) => `${i + 1}. **${g.skillName}** — Effective \`${g.effectiveProficiency}/5\` vs Required \`${g.requiredLevel}/5\` (Priority \`${g.priorityScore}\`)`)
      .join('\n');

    const modeHeader =
      input.mode === 'interviewer'
        ? `### Mock Interview Focus (${report.targetTitle})`
        : input.mode === 'drill'
          ? `### Diagnostic Drill Focus (${topGap?.skillName || report.targetTitle})`
          : input.mode === 'debug'
            ? `### Implementation & Profiling Review`
            : `### CareerLens Grounded Guidance (${report.targetTitle})`;

    return {
      reply: `${modeHeader}\n\nBased on your **CareerLens Readiness Report (${report.readinessScore}/100 · ${report.currentLevel} Tier)**:\n\n**Top Prioritized Gaps:**\n${gapList || '- All core gaps are closed!'}\n\n**Immediate 30-Day Next Step:**\n${
        nextResource
          ? `Complete **${nextResource.resource.title}** (${nextResource.estimatedHours}h) covering ${nextResource.gapCoverage.join(', ')}.`
          : 'Continue with your active learning journey modules.'
      }\n\nRegarding *"${input.question}"*: focus your next study block on bridging **${topGap?.skillName || 'your next milestone'}** with hands-on implementation before attempting the 70% pass gate.`,
      suggestedFollowups: [
        topGap ? `Break down a 30-minute drill for ${topGap.skillName}` : 'Audit my verified strengths',
        nextResource ? `Why was "${nextResource.resource.title}" selected for Days 1-30?` : 'Review my 60-day plan',
      ],
      groundedSource: 'deterministic',
    };
  }

  return {
    reply: `I can give you hyper-specific guidance once your **CareerLens Skill Gap Report** is generated.\n\nHead to **[Career Onboarding](/onboarding)** to extract your skill evidence and compute your 0–100 readiness score, or ask me any general system design question in the meantime!`,
    suggestedFollowups: [
      'Explain how CareerLens calculates transferable skill credit',
      'What makes a good 30/60/90-day learning plan?',
    ],
    groundedSource: 'deterministic',
  };
}
