import { SKILLS_TAXONOMY } from './catalog';
import { computeRecencyDecay } from './gapEngine';
import type { ExtractedSkillEvidence, ParsedSections } from './types';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Precompile taxonomy term regexes once for sub-5ms deterministic extraction
const COMPILED_SKILL_MATCHERS = SKILLS_TAXONOMY.map((skill) => ({
  skill,
  regexes: [skill.name, ...skill.aliases]
    .filter((t) => t.length >= 2)
    .map((term) => new RegExp(`(?<![a-zA-Z0-9+#.])${escapeRegExp(term)}(?![a-zA-Z0-9+#.])`, 'i')),
}));

function estimateMonthsFromContext(quote: string): number {
  const lower = quote.toLowerCase();
  if (lower.includes('present') || lower.includes('current') || lower.includes('2026') || lower.includes('2025')) {
    return 0;
  }
  const yearMatch = lower.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    const year = parseInt(yearMatch[1], 10);
    const currentYear = 2026;
    if (year <= currentYear) {
      return Math.max(0, (currentYear - year) * 12);
    }
  }
  return 6;
}

function inferProficiencyFromSection(sectionKey: string, quote: string): number {
  const lower = quote.toLowerCase();
  if (lower.includes('architect') || lower.includes('lead') || lower.includes('production') || lower.includes('scaled')) {
    return 4;
  }
  if (lower.includes('basic') || lower.includes('intro') || lower.includes('learning') || lower.includes('in progress')) {
    return 2;
  }
  if (sectionKey === 'experience' || sectionKey === 'projects') {
    return 3;
  }
  return 2.5;
}

/**
 * Deterministic taxonomy-based skill extractor with verbatim evidence quotes.
 * Used both as a zero-LLM fallback and to supplement LLM extraction.
 */
export function extractSkillsDeterministically(
  sections: ParsedSections,
  rawText: string
): ExtractedSkillEvidence[] {
  const sectionEntries: Array<[keyof ParsedSections, string]> = [
    ['experience', sections.experience],
    ['projects', sections.projects],
    ['skills', sections.skills],
    ['summary', sections.summary],
    ['certifications', sections.certifications],
    ['education', sections.education],
    ['other', sections.other || rawText],
  ];

  const found = new Map<string, ExtractedSkillEvidence>();

  for (const [sectionKey, sectionBody] of sectionEntries) {
    if (!sectionBody) continue;
    const sentences = sectionBody.split(/(?<=[.!?\n])\s+|\r?\n/).filter((s) => s.trim().length > 0);

    for (const { skill, regexes } of COMPILED_SKILL_MATCHERS) {
      for (const regex of regexes) {
        const matchingSentence = sentences.find((s) => regex.test(s));
        if (!matchingSentence) continue;

        const months = estimateMonthsFromContext(matchingSentence);
        const proficiency = inferProficiencyFromSection(sectionKey, matchingSentence);
        const decayFactor = computeRecencyDecay(months);
        const existing = found.get(skill.id);

        if (!existing || proficiency > existing.proficiency) {
          found.set(skill.id, {
            skillId: skill.id,
            skillName: skill.name,
            category: skill.category,
            proficiency,
            monthsSinceLastUsed: months,
            decayFactor,
            decayedProficiency: Number((proficiency * decayFactor).toFixed(2)),
            evidenceQuote: matchingSentence.trim().slice(0, 220),
            sourceSection: sectionKey,
            confidence: sectionKey === 'experience' || sectionKey === 'projects' ? 0.85 : 0.72,
          });
        }
        break;
      }
    }
  }

  return Array.from(found.values()).sort((a, b) => b.proficiency - a.proficiency);
}
