'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Gauge,
  Layers,
  Moon,
  Plus,
  Shield,
  Sun,
  Target,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import type {
  CareerLensReport,
  ExtractedSkillEvidence,
  OccupationTarget,
  RedactionSummary,
  TargetRequirement,
} from '@/lib/careerlens/types';

interface TaxonomyOption {
  id: string;
  name: string;
  category: string;
  aliases: string[];
}

function computeClientDecay(months: number): number {
  const safe = Math.max(0, Number.isFinite(months) ? months : 0);
  return Number(Math.max(0.7, 1 - 0.005 * Math.max(0, safe - 12)).toFixed(2));
}

export default function OnboardingPage() {
  const { isBright, toggleTheme } = useTheme();

  // Wizard Step (1: Upload & Target, 2: Review Evidence, 3: Report & Plan)
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Catalog state loaded from /api/onboarding/extract
  const [occupations, setOccupations] = useState<OccupationTarget[]>([]);
  const [taxonomySkills, setTaxonomySkills] = useState<TaxonomyOption[]>([]);

  // Step 1 Inputs
  const [linkedinText, setLinkedinText] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvText, setCvText] = useState('');
  const [targetMode, setTargetMode] = useState<'role' | 'jd'>('role');
  const [targetRoleId, setTargetRoleId] = useState('ai-engineer');
  const [jdText, setJdText] = useState('');
  const [targetTitleHint, setTargetTitleHint] = useState('');
  const [weeklyHours, setWeeklyHours] = useState(8);

  // Step 2 Review State
  const [redactionSummary, setRedactionSummary] = useState<RedactionSummary>({
    emailsRedacted: 0,
    phonesRedacted: 0,
    addressesRedacted: 0,
    idsRedacted: 0,
  });
  const [sectionsDetected, setSectionsDetected] = useState<string[]>([]);
  const [extractionSource, setExtractionSource] = useState<string>('deterministic');
  const [reviewedSkills, setReviewedSkills] = useState<ExtractedSkillEvidence[]>([]);
  const [targetTitle, setTargetTitle] = useState('AI Engineer');
  const [fieldOfInterest, setFieldOfInterest] = useState('Artificial Intelligence & Machine Learning');
  const [targetRequirements, setTargetRequirements] = useState<TargetRequirement[]>([]);
  const [addSkillQuery, setAddSkillQuery] = useState('');

  // Step 3 Report State
  const [report, setReport] = useState<CareerLensReport | null>(null);
  const [persistedToCloud, setPersistedToCloud] = useState(false);
  const [activeHorizon, setActiveHorizon] = useState<'30d' | '60d' | '90d'>('30d');

  // UI & Loading State
  const [isDragging, setIsDragging] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState<'idle' | 'extracting' | 'analyzing'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/onboarding/extract')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.occupations)) setOccupations(data.occupations);
        if (Array.isArray(data.taxonomySkills)) setTaxonomySkills(data.taxonomySkills);
      })
      .catch((err) => console.warn('Failed to preload CareerLens taxonomy:', err));
  }, []);

  const selectedOccupation = useMemo(
    () => occupations.find((o) => o.id === targetRoleId) || occupations[0],
    [occupations, targetRoleId]
  );

  const filteredAddSkills = useMemo(() => {
    const existingIds = new Set(reviewedSkills.map((s) => s.skillId));
    const q = addSkillQuery.trim().toLowerCase();
    return taxonomySkills
      .filter((s) => !existingIds.has(s.id))
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.aliases.some((a) => a.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [taxonomySkills, reviewedSkills, addSkillQuery]);

  const handleFileChange = (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMessage('File size exceeds 10MB limit. Please upload a smaller document.');
      return;
    }
    setCvFile(file);
    setErrorMessage(null);

    if (file.type === 'text/plain' || file.name.endsWith('.txt') || file.name.endsWith('.md')) {
      const reader = new FileReader();
      reader.onload = (e) => setCvText((e.target?.result as string) || '');
      reader.readAsText(file);
    } else {
      setCvText('');
    }
  };

  // Step 1 -> Step 2: Extract & Redact
  const handleExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!linkedinText.trim() && !cvFile && !cvText.trim()) {
      setErrorMessage('Please paste your LinkedIn details or upload a CV/resume to continue.');
      return;
    }
    if (targetMode === 'jd' && !jdText.trim()) {
      setErrorMessage('Please paste a target Job Description or switch to a curated target role.');
      return;
    }

    setLoadingPhase('extracting');

    try {
      const formData = new FormData();
      formData.append('linkedinText', linkedinText.trim());
      formData.append('cvText', cvText.trim());
      formData.append('targetMode', targetMode);
      formData.append('targetRoleId', targetRoleId);
      formData.append('jdText', jdText.trim());
      formData.append('targetTitleHint', targetTitleHint.trim());
      if (cvFile) {
        formData.append('cvFile', cvFile);
      }

      const res = await fetch('/api/onboarding/extract', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Extraction failed.');
      }

      setRedactionSummary(
        data.redactionSummary || {
          emailsRedacted: 0,
          phonesRedacted: 0,
          addressesRedacted: 0,
          idsRedacted: 0,
        }
      );
      setSectionsDetected(data.sectionsDetected || []);
      setExtractionSource(data.extractionSource || 'deterministic');
      setReviewedSkills(data.extractedSkills || []);
      setTargetTitle(data.targetTitle || 'AI Engineer');
      setFieldOfInterest(data.fieldOfInterest || 'Artificial Intelligence & Machine Learning');
      setTargetRequirements(data.targetRequirements || []);
      setStep(2);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to parse profile. Please try again.');
    } finally {
      setLoadingPhase('idle');
    }
  };

  // Step 2 Helpers
  const updateSkillField = (
    skillId: string,
    patch: Partial<Pick<ExtractedSkillEvidence, 'proficiency' | 'monthsSinceLastUsed'>>
  ) => {
    setReviewedSkills((prev) =>
      prev.map((s) => {
        if (s.skillId !== skillId) return s;
        const proficiency = patch.proficiency ?? s.proficiency;
        const months = patch.monthsSinceLastUsed ?? s.monthsSinceLastUsed;
        const decayFactor = computeClientDecay(months);
        return {
          ...s,
          proficiency,
          monthsSinceLastUsed: months,
          decayFactor,
          decayedProficiency: Number((proficiency * decayFactor).toFixed(2)),
          isUserEdited: true,
        };
      })
    );
  };

  const removeSkill = (skillId: string) => {
    setReviewedSkills((prev) => prev.filter((s) => s.skillId !== skillId));
  };

  const addSkillFromTaxonomy = (opt: TaxonomyOption) => {
    const newSkill: ExtractedSkillEvidence = {
      skillId: opt.id,
      skillName: opt.name,
      category: opt.category,
      proficiency: 3,
      monthsSinceLastUsed: 0,
      decayFactor: 1,
      decayedProficiency: 3,
      evidenceQuote: 'Confirmed directly by learner during Step 2 skill review.',
      sourceSection: 'user_review',
      confidence: 1,
      isUserEdited: true,
    };
    setReviewedSkills((prev) => [newSkill, ...prev]);
    setAddSkillQuery('');
  };

  // Step 2 -> Step 3: Deterministic Gap Scoring & 30/60/90 Plan
  const handleAnalyze = async () => {
    setErrorMessage(null);
    setLoadingPhase('analyzing');

    try {
      const res = await fetch('/api/onboarding/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetMode,
          targetId: targetMode === 'role' ? targetRoleId : undefined,
          targetTitle,
          fieldOfInterest,
          weeklyHours,
          userSkills: reviewedSkills,
          targetRequirements,
          redactionSummary,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gap analysis failed.');
      }

      const generatedReport: CareerLensReport = data.report;
      setReport(generatedReport);
      setPersistedToCloud(Boolean(data.persisted));

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('mentora_careerlens_report', JSON.stringify(generatedReport));
          sessionStorage.setItem('mentora_dashboard_active', 'true');
        } catch {
          // ignore storage quota errors
        }
      }

      setStep(3);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to compute readiness & gap report.');
    } finally {
      setLoadingPhase('idle');
    }
  };

  const surfaceClass = isBright
    ? 'bg-white/90 border-[#E5D7C8] shadow-sm'
    : 'bg-[#120b06]/85 border-orange-950/60 shadow-lg shadow-black/40';
  const inputClass = isBright
    ? 'bg-[#FAF4EE] border-[#E5D7C8] text-[#1C1917] placeholder-[#A8A29E] focus:border-orange-500 focus:bg-white'
    : 'bg-[#0a0604] border-orange-900/50 text-white placeholder-zinc-500 focus:border-orange-500 focus:bg-black';
  const textMuted = isBright ? 'text-[#57534E]' : 'text-zinc-400';

  const totalRedacted =
    redactionSummary.emailsRedacted +
    redactionSummary.phonesRedacted +
    redactionSummary.addressesRedacted +
    redactionSummary.idsRedacted;

  return (
    <div
      className={`min-h-screen transition-colors duration-200 p-4 sm:p-6 md:p-10 relative overflow-hidden ${
        isBright ? 'bg-[#FAF4EE] text-[#1C1917]' : 'bg-[#080604] text-[#fff7ed]'
      }`}
    >
      {/* Ambient Orbs */}
      <div
        className={`absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-5xl h-96 blur-[130px] pointer-events-none -z-10 ${
          isBright
            ? 'bg-gradient-to-b from-orange-500/20 via-amber-400/10 to-transparent'
            : 'bg-gradient-to-b from-orange-600/20 via-amber-600/10 to-transparent'
        }`}
      />

      <div className="max-w-4xl mx-auto space-y-7">
        {/* Top Header */}
        <div
          className={`flex items-center justify-between border-b pb-4 ${
            isBright ? 'border-[#E5D7C8]' : 'border-orange-950/70'
          }`}
        >
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center group">
              <Image
                src="/images/mentora-logo.png"
                alt="Mentora Logo"
                width={120}
                height={48}
                className="h-7 sm:h-8 w-auto object-contain"
                priority
              />
            </Link>
            <span className="opacity-30">/</span>
            <span className="text-xs font-mono font-bold text-[#EA580C]">
              CareerLens Hybrid AI Onboarding
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className={`p-2 rounded-xl border transition-all cursor-pointer ${
                isBright
                  ? 'bg-white hover:bg-[#F2E8DE] border-[#E5D7C8] text-[#57534E]'
                  : 'bg-[#140e09] hover:bg-[#1c130d] border-orange-900/50 text-zinc-300'
              }`}
              title="Toggle theme"
            >
              {isBright ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
            </button>
          </div>
        </div>

        {/* 3-Stage Stepper */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { num: 1, label: 'Profile & Target', sub: 'Upload CV / Choose Role or JD' },
            { num: 2, label: 'Evidence Review', sub: 'Verify 0–5 Proficiency & Recency' },
            { num: 3, label: 'Readiness & Plan', sub: 'Score, Gaps & 30/60/90 Roadmap' },
          ].map((item) => {
            const active = step === item.num;
            const completed = step > item.num;
            return (
              <div
                key={item.num}
                className={`p-3.5 rounded-2xl border transition-all ${
                  active
                    ? 'border-[#EA580C] bg-orange-500/10'
                    : completed
                      ? 'border-emerald-500/40 bg-emerald-500/5'
                      : surfaceClass
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-mono font-bold flex items-center justify-center ${
                      active
                        ? 'bg-[#EA580C] text-white'
                        : completed
                          ? 'bg-emerald-500 text-white'
                          : 'bg-orange-500/15 text-orange-500'
                    }`}
                  >
                    {completed ? <Check className="w-3.5 h-3.5" /> : item.num}
                  </span>
                  <span className="text-xs font-bold">{item.label}</span>
                </div>
                <p className={`text-[11px] mt-1 ${textMuted}`}>{item.sub}</p>
              </div>
            );
          })}
        </div>

        {errorMessage && (
          <div className="p-4 rounded-2xl bg-rose-950/70 border border-rose-700 text-rose-200 text-xs font-semibold flex items-center justify-between">
            <span>{errorMessage}</span>
            <button type="button" onClick={() => setErrorMessage(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* STEP 1: PROFILE INGESTION & TARGET DEFINITION                     */}
        {/* ================================================================= */}
        {step === 1 && (
          <form onSubmit={handleExtract} className="space-y-6">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Where are you now, and where do you want to go?
              </h1>
              <p className={`text-xs sm:text-sm ${textMuted}`}>
                CareerLens automatically redacts PII before AI evidence extraction, then lets you verify every skill rating before deterministic gap scoring runs.
              </p>
            </div>

            {/* LinkedIn + CV */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className={`p-5 rounded-3xl border space-y-3 ${surfaceClass}`}>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-[#0A66C2] text-white flex items-center justify-center text-[11px] font-bold">
                      in
                    </span>
                    <span>LinkedIn / Experience Summary</span>
                  </label>
                </div>
                <textarea
                  rows={7}
                  value={linkedinText}
                  onChange={(e) => setLinkedinText(e.target.value)}
                  placeholder="Paste your LinkedIn About section, work history, projects, and skills..."
                  className={`w-full p-3.5 rounded-2xl border text-xs font-mono leading-relaxed outline-none resize-y ${inputClass}`}
                />
              </div>

              <div className={`p-5 rounded-3xl border space-y-3 flex flex-col ${surfaceClass}`}>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2">
                    <FileText className="w-4 h-4 text-orange-500" />
                    <span>Upload Resume / CV</span>
                  </label>
                  <span className={`text-[11px] font-mono ${textMuted}`}>PDF, DOCX, TXT, MD</span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.md,.docx"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  className="hidden"
                />

                <div
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleFileChange(e.dataTransfer.files?.[0] || null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex-1 min-h-[165px] p-5 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer transition-all ${
                    isDragging
                      ? 'border-orange-500 bg-orange-500/10'
                      : isBright
                        ? 'border-[#E5D7C8] hover:border-orange-400 bg-[#FAF4EE]/60'
                        : 'border-orange-900/50 hover:border-orange-500 bg-[#0a0604]/70'
                  }`}
                >
                  {cvFile ? (
                    <div className="flex items-center justify-between w-full p-3 rounded-xl bg-orange-500/10 border border-orange-500/30">
                      <div className="flex items-center gap-2.5 truncate text-left">
                        <FileText className="w-5 h-5 text-orange-500 shrink-0" />
                        <div className="truncate">
                          <p className="text-xs font-mono font-bold text-orange-500 truncate">{cvFile.name}</p>
                          <p className={`text-[10px] font-mono ${textMuted}`}>
                            {Math.round(cvFile.size / 1024)} KB · Parsed on submit
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCvFile(null);
                          setCvText('');
                        }}
                        className="text-xs font-mono font-bold text-rose-400 px-2 py-1"
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center">
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-bold">
                        Drop your resume here or <span className="text-[#EA580C] underline">browse</span>
                      </p>
                      <p className={`text-[11px] ${textMuted}`}>
                        Emails, phone numbers & addresses are redacted automatically
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Target Role vs Job Description */}
            <div className={`p-6 rounded-3xl border space-y-5 ${surfaceClass}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider font-mono flex items-center gap-2">
                    <Target className="w-4 h-4 text-orange-500" />
                    <span>Target Destination</span>
                  </h2>
                  <p className={`text-xs mt-0.5 ${textMuted}`}>
                    Benchmark against a curated taxonomy role or paste a live Job Description.
                  </p>
                </div>

                <div
                  className={`p-1 rounded-xl border inline-flex gap-1 ${
                    isBright ? 'bg-[#FAF4EE] border-[#E5D7C8]' : 'bg-[#0a0604] border-orange-950/70'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setTargetMode('role')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      targetMode === 'role' ? 'bg-[#EA580C] text-white' : textMuted
                    }`}
                  >
                    Curated Role
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetMode('jd')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      targetMode === 'jd' ? 'bg-[#EA580C] text-white' : textMuted
                    }`}
                  >
                    Paste Job Description
                  </button>
                </div>
              </div>

              {targetMode === 'role' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {occupations.map((occ) => {
                      const active = occ.id === targetRoleId;
                      return (
                        <button
                          key={occ.id}
                          type="button"
                          onClick={() => setTargetRoleId(occ.id)}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                            active
                              ? 'border-[#EA580C] bg-orange-500/10 ring-1 ring-orange-500/40'
                              : isBright
                                ? 'border-[#E5D7C8] hover:border-orange-300 bg-[#FAF4EE]/60'
                                : 'border-orange-950/60 hover:border-orange-800 bg-[#0a0604]/70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold">{occ.title}</span>
                            <span className="text-[10px] font-mono text-orange-500 font-bold">
                              {occ.requirements.length} skills
                            </span>
                          </div>
                          <p className={`text-[11px] mt-1 line-clamp-2 ${textMuted}`}>{occ.description}</p>
                        </button>
                      );
                    })}
                  </div>

                  {selectedOccupation && (
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {selectedOccupation.requirements.map((req) => (
                        <span
                          key={req.skillId}
                          className={`text-[10px] font-mono font-semibold px-2.5 py-1 rounded-lg border ${
                            isBright
                              ? 'border-[#FED7AA] bg-[#FFF3EB] text-[#C2410C]'
                              : 'border-orange-500/25 bg-orange-500/10 text-orange-400'
                          }`}
                        >
                          {req.skillName} (Lvl {req.requiredLevel}/5)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={targetTitleHint}
                    onChange={(e) => setTargetTitleHint(e.target.value)}
                    placeholder="Target role title hint (e.g. Staff AI Platform Engineer)"
                    className={`w-full px-4 py-2.5 rounded-xl border text-xs font-mono outline-none ${inputClass}`}
                  />
                  <textarea
                    rows={5}
                    value={jdText}
                    onChange={(e) => setJdText(e.target.value)}
                    placeholder="Paste the full Job Description requirements here..."
                    className={`w-full p-3.5 rounded-2xl border text-xs font-mono leading-relaxed outline-none resize-y ${inputClass}`}
                  />
                </div>
              )}

              {/* Weekly Capacity */}
              <div className="pt-2 border-t border-orange-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-orange-500" />
                    Weekly Learning Capacity: <span className="text-[#EA580C] font-mono">{weeklyHours} hrs/week</span>
                  </span>
                  <p className={`text-[11px] ${textMuted}`}>
                    Used by the 30 / 60 / 90-day capacity packer (~{Math.round(weeklyHours * 4.3)}h per 30-day block).
                  </p>
                </div>
                <input
                  type="range"
                  min={2}
                  max={25}
                  value={weeklyHours}
                  onChange={(e) => setWeeklyHours(Number(e.target.value))}
                  className="w-full sm:w-56 accent-[#EA580C]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingPhase !== 'idle'}
              className="w-full py-4 rounded-2xl font-mono font-bold text-xs uppercase tracking-wider text-white bg-gradient-to-r from-[#EA580C] via-[#FF6B35] to-amber-500 hover:brightness-110 disabled:opacity-75 shadow-xl shadow-orange-500/25 flex items-center justify-center gap-2.5 cursor-pointer transition-all relative overflow-hidden"
            >
              {loadingPhase === 'extracting' ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>Extracting Skills & Redacting PII...</span>
                </>
              ) : (
                <>
                  <span>Extract Skill Evidence & Continue to Review</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* ================================================================= */}
        {/* STEP 2: INTERACTIVE EVIDENCE REVIEW & CALIBRATION                 */}
        {/* ================================================================= */}
        {step === 2 && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-black tracking-tight">
                  Verify Extracted Skills & Proficiency (0–5)
                </h1>
                <p className={`text-xs ${textMuted}`}>
                  Target: <strong className="text-orange-500">{targetTitle}</strong> · Adjust proficiency ratings or months since last used before deterministic scoring runs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${surfaceClass}`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Inputs</span>
              </button>
            </div>

            {/* PII & Extraction Telemetry Strip */}
            <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs ${surfaceClass}`}>
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-500" />
                <span className="font-semibold">
                  PII Redaction: <span className="text-emerald-500 font-mono">{totalRedacted} item(s) masked</span>
                </span>
                {sectionsDetected.length > 0 && (
                  <span className={`font-mono text-[11px] ${textMuted}`}>
                    · Sections: {sectionsDetected.join(', ')}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-orange-500/10 text-orange-500 border border-orange-500/25">
                Extractor: {extractionSource} · {reviewedSkills.length} skills
              </span>
            </div>

            {/* Add Missing Skill Bar */}
            <div className={`p-4 rounded-2xl border space-y-2.5 ${surfaceClass}`}>
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-orange-500" />
                <input
                  type="text"
                  value={addSkillQuery}
                  onChange={(e) => setAddSkillQuery(e.target.value)}
                  placeholder="Add a skill missed by extraction (e.g. Kubernetes, PyTorch, pgvector)..."
                  className={`flex-1 px-3.5 py-2 rounded-xl border text-xs font-mono outline-none ${inputClass}`}
                />
              </div>
              {addSkillQuery.trim() && filteredAddSkills.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {filteredAddSkills.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => addSkillFromTaxonomy(opt)}
                      className="text-xs font-mono px-2.5 py-1 rounded-lg border border-orange-500/30 bg-orange-500/10 text-orange-500 hover:bg-orange-500 hover:text-white transition-all cursor-pointer"
                    >
                      + {opt.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Extracted Skills Review List */}
            <div className="space-y-3">
              {reviewedSkills.length === 0 ? (
                <div className={`p-6 rounded-2xl border text-center text-xs ${surfaceClass}`}>
                  No canonical skills detected automatically. Use the search bar above to add your current skills, or continue to generate a beginner baseline roadmap.
                </div>
              ) : (
                reviewedSkills.map((skill) => (
                  <div key={skill.skillId} className={`p-4 rounded-2xl border space-y-3 ${surfaceClass}`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold">{skill.skillName}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-500">
                            {skill.category}
                          </span>
                          <span className="text-[10px] font-mono text-emerald-500">
                            Effective: {skill.decayedProficiency}/5 (decay ×{skill.decayFactor})
                          </span>
                        </div>
                        <p className={`text-[11px] font-mono mt-1 italic ${textMuted}`}>
                          &ldquo;{skill.evidenceQuote}&rdquo;
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeSkill(skill.skillId)}
                        className="self-start text-rose-400 hover:text-rose-300 p-1.5 rounded-lg hover:bg-rose-500/10 cursor-pointer"
                        title="Remove skill"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-orange-500/10">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span>Proficiency (0–5)</span>
                          <span className="font-bold text-orange-500">{skill.proficiency} / 5</span>
                        </div>
                        <div className="flex gap-1.5">
                          {[0, 1, 2, 3, 4, 5].map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => updateSkillField(skill.skillId, { proficiency: lvl })}
                              className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer ${
                                Math.round(skill.proficiency) === lvl
                                  ? 'bg-[#EA580C] text-white border-[#EA580C]'
                                  : isBright
                                    ? 'bg-[#FAF4EE] border-[#E5D7C8] text-stone-600'
                                    : 'bg-[#0a0604] border-orange-950/60 text-zinc-400'
                              }`}
                            >
                              {lvl}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span>Months Since Last Used</span>
                          <span className={textMuted}>12m+ applies decay (min 0.7×)</span>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={skill.monthsSinceLastUsed}
                          onChange={(e) =>
                            updateSkillField(skill.skillId, {
                              monthsSinceLastUsed: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={`w-full px-3 py-1.5 rounded-lg border text-xs font-mono outline-none ${inputClass}`}
                        />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              disabled={loadingPhase !== 'idle'}
              onClick={handleAnalyze}
              className="w-full py-4 rounded-2xl font-mono font-bold text-xs uppercase tracking-wider text-white bg-gradient-to-r from-[#EA580C] via-[#FF6B35] to-amber-500 hover:brightness-110 disabled:opacity-75 shadow-xl shadow-orange-500/25 flex items-center justify-center gap-2.5 cursor-pointer transition-all"
            >
              {loadingPhase === 'analyzing' ? (
                <>
                  <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  <span>Scoring Readiness & Packing 30/60/90 Plan...</span>
                </>
              ) : (
                <>
                  <span>Compute Deterministic Readiness Score & 30/60/90 Plan</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* STEP 3: EXPLAINABLE REPORT & 30/60/90-DAY LEARNING PLAN           */}
        {/* ================================================================= */}
        {step === 3 && report && (
          <div className="space-y-6">
            {/* Readiness Hero Card */}
            <div className={`p-6 sm:p-7 rounded-3xl border space-y-5 ${surfaceClass}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-orange-500/15 pb-5">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-orange-500/15 text-orange-500 border border-orange-500/30 inline-flex items-center gap-1.5">
                    <Gauge className="w-3 h-3" />
                    CAREERLENS DETERMINISTIC REPORT
                  </span>
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {report.targetTitle}
                  </h1>
                  <p className={`text-xs ${textMuted}`}>
                    {persistedToCloud
                      ? 'Saved to Cloud Firestore & synced with your Mentora Learning Journey.'
                      : 'Generated locally for preview (sign in to save permanently to Firestore).'}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="px-5 py-3 rounded-2xl border border-orange-500/40 bg-orange-500/10 text-center">
                    <div className="text-[10px] font-mono uppercase text-orange-500 font-bold">
                      Readiness Score
                    </div>
                    <div className="text-3xl font-black font-mono text-[#EA580C]">
                      {report.readinessScore}
                      <span className="text-sm opacity-60">/100</span>
                    </div>
                  </div>
                  <div className="px-4 py-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-center">
                    <div className="text-[10px] font-mono uppercase text-amber-500 font-bold">
                      Placement
                    </div>
                    <div className="text-sm font-black font-mono mt-1 flex items-center gap-1">
                      <Award className="w-4 h-4 text-amber-500" />
                      <span>{report.currentLevel}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Grounded Narrative */}
              <div className="space-y-2 text-xs leading-relaxed">
                <p className="font-semibold">{report.narrative.executiveSummary}</p>
                <p className={textMuted}>{report.narrative.levelJustification}</p>
                <ul className="space-y-1 pt-1">
                  {report.narrative.strategicAdvice.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Prioritized Skill Gaps (with Transferable Credit Transparency) */}
            <div className={`p-6 rounded-3xl border space-y-4 ${surfaceClass}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-orange-500" />
                  <span>Prioritized Skill Gaps ({report.skillGaps.length})</span>
                </h2>
                <span className={`text-[11px] font-mono ${textMuted}`}>
                  Ranked by w · gap · (1 + 0.1 · deps)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {report.skillGaps.map((gap) => (
                  <div
                    key={gap.skillId}
                    className={`p-4 rounded-2xl border space-y-2 ${
                      isBright ? 'bg-[#FAF4EE]/70 border-[#E5D7C8]' : 'bg-[#0a0604]/80 border-orange-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{gap.skillName}</span>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                          gap.urgency === 'High'
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            : gap.urgency === 'Medium'
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              : 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                        }`}
                      >
                        {gap.urgency} · P={gap.priorityScore.toFixed(1)}
                      </span>
                    </div>

                    <div className={`flex justify-between text-[11px] font-mono ${textMuted}`}>
                      <span>Effective: {gap.effectiveProficiency}/5</span>
                      <span>Target: {gap.requiredLevel}/5</span>
                      <span>Gap: -{gap.gap}</span>
                    </div>

                    {gap.transferCredit && (
                      <div className="text-[10px] font-mono px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                        Transfer Credit (τ=0.6): +{gap.transferCredit.transferredScore} from {gap.transferCredit.fromSkillName} (sim {gap.transferCredit.similarity})
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* 30 / 60 / 90-Day Actionable Learning Plan */}
            <div className={`p-6 rounded-3xl border space-y-4 ${surfaceClass}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-black flex items-center gap-2">
                    <Layers className="w-4 h-4 text-orange-500" />
                    <span>Personalized 30 / 60 / 90-Day Plan</span>
                  </h2>
                  <p className={`text-[11px] font-mono ${textMuted}`}>
                    MMR-diversified · {report.plan.totalPlannedHours}h total at {report.plan.weeklyHours}h/week
                  </p>
                </div>

                <div className="flex gap-1.5">
                  {([
                    { id: '30d', label: `Days 1–30 (${report.plan.days30.length})` },
                    { id: '60d', label: `Days 31–60 (${report.plan.days60.length})` },
                    { id: '90d', label: `Days 61–90 (${report.plan.days90.length})` },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveHorizon(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all cursor-pointer ${
                        activeHorizon === tab.id
                          ? 'bg-[#EA580C] text-white border-[#EA580C]'
                          : isBright
                            ? 'bg-white border-[#E5D7C8] text-stone-600'
                            : 'bg-[#0a0604] border-orange-950/60 text-zinc-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {(activeHorizon === '30d'
                  ? report.plan.days30
                  : activeHorizon === '60d'
                    ? report.plan.days60
                    : report.plan.days90
                ).map((item) => (
                  <div
                    key={item.resource.id}
                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isBright ? 'bg-[#FAF4EE]/70 border-[#E5D7C8]' : 'bg-[#0a0604]/80 border-orange-950/60'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <BookOpen className="w-4 h-4 text-orange-500" />
                        <span className="text-sm font-bold">{item.resource.title}</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-500">
                          {item.resource.level} · {item.estimatedHours}h
                        </span>
                      </div>
                      <p className={`text-xs ${textMuted}`}>{item.resource.description}</p>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.gapCoverage.map((skillName) => (
                          <span
                            key={skillName}
                            className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
                          >
                            Closes: {skillName}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-[10px] font-mono text-orange-500 font-bold block">
                        MMR {(item.mmrScore * 100).toFixed(0)}%
                      </span>
                      <span className={`text-[10px] font-mono ${textMuted}`}>{item.resource.type}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`px-5 py-3.5 rounded-2xl text-xs font-mono font-bold border inline-flex items-center justify-center gap-2 cursor-pointer ${surfaceClass}`}
              >
                <Zap className="w-4 h-4 text-orange-500" />
                <span>Recalibrate Skills</span>
              </button>

              <Link
                href="/dashboard"
                className="flex-1 py-3.5 px-6 rounded-2xl font-mono font-bold text-xs uppercase tracking-wider text-white bg-gradient-to-r from-[#EA580C] via-[#FF6B35] to-amber-500 hover:brightness-110 shadow-xl shadow-orange-500/25 flex items-center justify-center gap-2"
              >
                <span>Open Dashboard & Career Blueprint</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
