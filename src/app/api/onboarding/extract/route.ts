import { NextRequest, NextResponse } from 'next/server';
import {
  OCCUPATIONS_CATALOG,
  SKILLS_TAXONOMY,
  detectSections,
  getOccupationByIdOrTitle,
  parseDocumentBuffer,
  redactPii,
} from '@/lib/careerlens';
import {
  extractRequirementsFromJd,
  extractSkillsWithEvidence,
} from '@/lib/ai/careerlensPrompts';
import { applyRateLimit } from '@/lib/security/rateLimit';

export const runtime = 'nodejs';

export async function GET() {
  return NextResponse.json({
    occupations: OCCUPATIONS_CATALOG,
    taxonomySkills: SKILLS_TAXONOMY.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      aliases: s.aliases,
    })),
  });
}

export async function POST(request: NextRequest) {
  const limited = applyRateLimit(request, {
    key: 'onboarding-extract',
    limit: 15,
    windowMs: 60_000,
  });
  if (limited) return limited;

  try {
    const contentType = request.headers.get('content-type') || '';

    let linkedinText = '';
    let cvText = '';
    let targetMode: 'role' | 'jd' = 'role';
    let targetRoleId = 'ai-engineer';
    let jdText = '';
    let targetTitleHint = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      linkedinText = String(formData.get('linkedinText') || '');
      cvText = String(formData.get('cvText') || '');
      targetMode = formData.get('targetMode') === 'jd' ? 'jd' : 'role';
      targetRoleId = String(formData.get('targetRoleId') || 'ai-engineer');
      jdText = String(formData.get('jdText') || '');
      targetTitleHint = String(formData.get('targetTitleHint') || '');

      const file = formData.get('cvFile');
      if (file && typeof file === 'object' && 'arrayBuffer' in file) {
        const uploaded = file as File;
        if (uploaded.size > 10 * 1024 * 1024) {
          return NextResponse.json(
            { error: 'CV file exceeds 10MB limit.' },
            { status: 400 }
          );
        }
        const arrayBuffer = await uploaded.arrayBuffer();
        const parsed = parseDocumentBuffer(
          Buffer.from(arrayBuffer),
          uploaded.name,
          uploaded.type
        );
        if (parsed) {
          cvText = cvText ? `${cvText}\n\n${parsed}` : parsed;
        }
      }
    } else {
      const body = await request.json().catch(() => ({}));
      linkedinText = String(body.linkedinText || '');
      cvText = String(body.cvText || '');
      targetMode = body.targetMode === 'jd' ? 'jd' : 'role';
      targetRoleId = String(body.targetRoleId || 'ai-engineer');
      jdText = String(body.jdText || '');
      targetTitleHint = String(body.targetTitleHint || '');
    }

    const combinedRaw = [linkedinText.trim(), cvText.trim()].filter(Boolean).join('\n\n');
    if (!combinedRaw) {
      return NextResponse.json(
        { error: 'Please provide LinkedIn profile details or upload/paste your CV text.' },
        { status: 400 }
      );
    }

    if (targetMode === 'jd' && !jdText.trim()) {
      return NextResponse.json(
        { error: 'Please paste a target Job Description or select a curated target role.' },
        { status: 400 }
      );
    }

    // 1. Automated PII Redaction before any LLM call
    const { redactedText, summary: redactionSummary } = redactPii(combinedRaw);

    // 2. Deterministic section detection
    const sections = detectSections(redactedText);

    // 3 & 4. Run P-01 (Skill Evidence) and P-02 (Target JD if needed) in parallel to stay well under 5s
    const p01Promise = extractSkillsWithEvidence({
      redactedText,
      sections,
    });

    let resolvedTargetTitle = targetTitleHint || 'AI Engineer';
    let resolvedTargetId: string | undefined = targetRoleId;
    let resolvedCategory = 'Artificial Intelligence & Machine Learning';
    let targetRequirements = OCCUPATIONS_CATALOG[0].requirements;
    let targetSource: 'taxonomy' | 'gemini' | 'deterministic' = 'taxonomy';

    let p02Promise: Promise<{
      targetTitle: string;
      requirements: typeof targetRequirements;
      source: 'gemini' | 'deterministic';
    } | null> = Promise.resolve(null);

    if (targetMode === 'jd') {
      const { redactedText: redactedJd } = redactPii(jdText);
      p02Promise = extractRequirementsFromJd({
        jdText: redactedJd,
        targetTitleHint,
      });
    }

    const [{ skills: extractedSkills, extractionSource }, jdResult] = await Promise.all([
      p01Promise,
      p02Promise,
    ]);

    if (targetMode === 'jd' && jdResult) {
      resolvedTargetTitle = jdResult.targetTitle;
      resolvedTargetId = undefined;
      targetRequirements = jdResult.requirements;
      targetSource = jdResult.source;

      if (targetRequirements.length === 0) {
        const fallbackRole = getOccupationByIdOrTitle(targetRoleId) || OCCUPATIONS_CATALOG[0];
        targetRequirements = fallbackRole.requirements;
        resolvedCategory = fallbackRole.category;
      }
    } else {
      const occupation = getOccupationByIdOrTitle(targetRoleId) || OCCUPATIONS_CATALOG[0];
      resolvedTargetId = occupation.id;
      resolvedTargetTitle = occupation.title;
      resolvedCategory = occupation.category;
      targetRequirements = occupation.requirements;
    }

    return NextResponse.json({
      success: true,
      redactionSummary,
      redactedTextPreview: redactedText.slice(0, 1200),
      sectionsDetected: Object.entries(sections)
        .filter(([, val]) => Boolean(val && val.trim()))
        .map(([key]) => key),
      extractedSkills,
      extractionSource,
      targetMode,
      targetId: resolvedTargetId,
      targetTitle: resolvedTargetTitle,
      fieldOfInterest: resolvedCategory,
      targetRequirements,
      targetSource,
    });
  } catch (error: any) {
    console.error('CareerLens onboarding extract error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to extract profile skills.' },
      { status: 500 }
    );
  }
}
