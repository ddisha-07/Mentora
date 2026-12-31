'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Shield,
  X,
  Link2,
  Download,
  Loader2,
  Check,
  Search,
  BarChart3,
  Medal,
  Building2,
  Zap,
  Gem,
  Flame,
  Share2,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import DashboardSidebar from '@/components/dashboard/DashboardSidebar';
import {
  SkillPassportCertificateCard,
  buildSkillPassportPdfData,
  exportSkillPassportPdf,
} from '@/components/passport/SkillPassportCertificate';
import type { PassportPayload, PassportSkillEntry } from '@/app/api/passport/route';

function renderBadgeIcon(icon: string) {
  switch (icon) {
    case 'zap':
      return <Zap className="w-6 h-6 text-amber-300 shrink-0" />;
    case 'building':
      return <Building2 className="w-6 h-6 text-amber-400 shrink-0" />;
    case 'gem':
      return <Gem className="w-6 h-6 text-cyan-400 shrink-0" />;
    default:
      return <Flame className="w-6 h-6 text-orange-500 shrink-0" />;
  }
}

export default function SkillPassportPage() {
  const { isBright } = useTheme();
  const [passport, setPassport] = useState<PassportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedProof, setSelectedProof] = useState<PassportSkillEntry | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const certificateRef = useRef<HTMLDivElement>(null);

  const bgPage = isBright ? '#FFF8F0' : '#111010';
  const cardBg = isBright ? '#FFFFFF' : '#1C1916';
  const cardBorder = isBright ? 'rgba(234,88,12,0.12)' : 'rgba(255,107,53,0.1)';
  const textPrimary = isBright ? '#1C1917' : '#FFF8F0';
  const textMuted = isBright ? '#78716C' : 'rgba(255,248,240,0.55)';

  useEffect(() => {
    let active = true;
    fetch('/api/passport', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        if (data?.passport) setPassport(data.passport);
      })
      .catch(() => null)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const passportId = passport?.passportId || 'MTR-PASS-PENDING';
  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/verify/${passportId}`
      : `https://mentora.io/verify/${passportId}`;

  const copyVerificationLink = () => {
    navigator.clipboard?.writeText(verifyUrl);
    setToastMessage('Public verification link copied to clipboard!');
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleExportPDF = async () => {
    if (!passport || !certificateRef.current || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const pdfData = buildSkillPassportPdfData(passport);
      await exportSkillPassportPdf(certificateRef.current, pdfData);
      setToastMessage('SkillPassport PDF downloaded successfully!');
    } catch (error) {
      console.error('PDF export failed, opening print fallback:', error);
      setToastMessage('Opening print dialog as PDF fallback...');
      setTimeout(() => {
        if (typeof window !== 'undefined') window.print();
      }, 400);
    } finally {
      setIsExportingPdf(false);
      setTimeout(() => setToastMessage(null), 4000);
    }
  };

  return (
    <div
      id="passport-page"
      className="min-h-screen flex"
      style={{ background: bgPage, fontFamily: 'var(--font-geist-sans), sans-serif' }}
    >
      <style>{`
        .passport-print-stage {
          position: fixed;
          left: -99999px;
          top: 0;
          pointer-events: none;
          z-index: -1;
        }
        @media print {
          @page {
            size: A4 landscape;
            margin: 0;
          }
          body {
            background: #09090b !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .passport-no-print {
            display: none !important;
          }
          .passport-print-stage {
            position: static !important;
            left: auto !important;
            width: 100% !important;
            min-height: 100vh !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            z-index: 1 !important;
            pointer-events: auto !important;
          }
        }
      `}</style>
      <div className="passport-no-print">
        <DashboardSidebar />
      </div>

      <main className="passport-no-print flex-1 ml-[76px] lg:ml-[84px] min-h-screen overflow-y-auto px-4 sm:px-6 lg:px-10 py-8">
        <div className="max-w-6xl mx-auto space-y-8">
          {toastMessage && (
            <div className="p-4 rounded-2xl bg-orange-950/90 border border-orange-500/70 text-orange-200 text-sm font-medium shadow-2xl flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-orange-400" />
                {toastMessage}
              </span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-orange-400 hover:text-white font-bold ml-4"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Header Banner */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-orange-500/10 pb-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-orange-500/10 text-[#FF6B35] border border-orange-500/20">
                <Shield className="w-3.5 h-3.5" />
                <span>VERIFIABLE CREDENTIALS</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight" style={{ color: textPrimary }}>
                Mentora Skill Passport
              </h1>
              <p className="text-sm max-w-2xl" style={{ color: textMuted }}>
                A tamper-proof digital record of your proven engineering proficiencies backed by evaluations with score &ge;70%.
              </p>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={copyVerificationLink}
                disabled={!passport}
                className="px-4 py-2.5 rounded-xl font-bold text-xs border transition-all hover:bg-orange-500/10 active:scale-95 flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                style={{ borderColor: cardBorder, color: textPrimary }}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Copy Public Link</span>
              </button>
              <button
                type="button"
                onClick={handleExportPDF}
                disabled={!passport || isExportingPdf}
                className="px-5 py-2.5 rounded-xl font-bold text-xs shadow-lg transition-all active:scale-95 flex items-center gap-2 bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white btn-white-text hover:brightness-110 shadow-orange-500/20 disabled:opacity-50 cursor-pointer"
              >
                {isExportingPdf ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Exporting PDF...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-12 rounded-3xl border text-center text-xs font-mono" style={{ background: cardBg, borderColor: cardBorder, color: textMuted }}>
              Loading Skill Passport telemetry from Firestore...
            </div>
          ) : !passport ? (
            <div className="p-10 rounded-3xl border text-center space-y-3" style={{ background: cardBg, borderColor: cardBorder }}>
              <Shield className="w-10 h-10 text-orange-500 mx-auto" />
              <h2 className="text-xl font-bold" style={{ color: textPrimary }}>
                Sign in to view your Mentora Skill Passport
              </h2>
              <p className="text-xs max-w-md mx-auto" style={{ color: textMuted }}>
                Your cryptographic passport is generated automatically from your Firestore profile, completed evaluations, and CareerLens readiness report.
              </p>
              <Link
                href="/login"
                className="inline-block px-5 py-2.5 rounded-xl text-xs font-bold bg-[#FF6B35] text-white"
              >
                Sign In →
              </Link>
            </div>
          ) : (
            <>
              {/* Cryptographic Passport ID Hero Card */}
              <div
                data-dark-card={isBright ? undefined : 'true'}
                className="relative overflow-hidden rounded-3xl p-6 sm:p-8 border shadow-2xl transition-all"
                style={{
                  background: isBright
                    ? 'linear-gradient(135deg, #FFFFFF 0%, #FFF7EE 55%, #FFEDD5 100%)'
                    : 'linear-gradient(135deg, #180e07 0%, #20130a 50%, #0d0805 100%)',
                  borderColor: isBright ? 'rgba(234,88,12,0.28)' : 'rgba(255,107,53,0.35)',
                  color: isBright ? '#1C1917' : '#FFF8F0',
                  boxShadow: isBright
                    ? '0 18px 42px -12px rgba(234,88,12,0.18), 0 4px 12px rgba(0,0,0,0.04)'
                    : undefined,
                }}
              >
                <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-bl from-orange-500/20 via-amber-500/10 to-transparent blur-3xl pointer-events-none" />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                  <div className="space-y-4 max-w-2xl">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        className={`text-[11px] font-mono font-bold tracking-widest px-3 py-1 rounded-full border ${
                          isBright
                            ? 'bg-[#FFF0E5] text-[#C2410C] border-[#FDBA74]'
                            : 'bg-orange-500/25 text-orange-300 border-orange-500/40'
                        }`}
                      >
                        PASSPORT ID: {passport.passportId}
                      </span>
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border flex items-center gap-1 ${
                          isBright
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isBright ? 'bg-emerald-500' : 'bg-emerald-400'}`} />
                        {passport.verifiedSkills.length > 0 ? 'CRYPTOGRAPHICALLY VALIDATED' : 'READY FOR FIRST EVALUATION'}
                      </span>
                    </div>

                    <div>
                      <h2
                        className="text-2xl sm:text-3xl font-black tracking-tight"
                        style={{ color: isBright ? '#1C1917' : '#FFFFFF' }}
                      >
                        {passport.holderName}
                      </h2>
                      <p
                        className="text-xs sm:text-sm font-mono mt-0.5 font-semibold"
                        style={{ color: isBright ? '#EA580C' : '#FB923C' }}
                      >
                        Target Role: {passport.targetRole} • {passport.experienceLevel} Tier
                      </p>
                    </div>

                    <div
                      className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 text-xs border-t"
                      style={{ borderColor: isBright ? 'rgba(234,88,12,0.18)' : 'rgba(249,115,22,0.2)' }}
                    >
                      <div>
                        <span
                          className="text-[10px] uppercase font-mono block"
                          style={{ color: isBright ? '#78716C' : '#A1A1AA' }}
                        >
                          Issued On
                        </span>
                        <p
                          className="font-semibold"
                          style={{ color: isBright ? '#1C1917' : '#E4E4E7' }}
                        >
                          {passport.issuedOn}
                        </p>
                      </div>
                      <div>
                        <span
                          className="text-[10px] uppercase font-mono block"
                          style={{ color: isBright ? '#78716C' : '#A1A1AA' }}
                        >
                          Valid Thru
                        </span>
                        <p
                          className="font-semibold"
                          style={{ color: isBright ? '#1C1917' : '#E4E4E7' }}
                        >
                          {passport.validThru}
                        </p>
                      </div>
                      <div>
                        <span
                          className="text-[10px] uppercase font-mono block"
                          style={{ color: isBright ? '#78716C' : '#A1A1AA' }}
                        >
                          Verified Skills
                        </span>
                        <p
                          className="font-semibold font-mono"
                          style={{ color: isBright ? '#EA580C' : '#FB923C' }}
                        >
                          {passport.verifiedSkills.length} {passport.verifiedSkills.length === 1 ? 'Competency' : 'Competencies'}
                        </p>
                      </div>
                      <div>
                        <span
                          className="text-[10px] uppercase font-mono block"
                          style={{ color: isBright ? '#78716C' : '#A1A1AA' }}
                        >
                          Average Evaluation
                        </span>
                        <p
                          className="font-semibold font-mono"
                          style={{ color: isBright ? '#047857' : '#34D399' }}
                        >
                          {passport.verifiedSkills.length > 0 ? `${passport.averageScore}% (Passed)` : '0% (No attempts)'}
                        </p>
                      </div>
                    </div>

                    <p
                      className="text-[11px] font-mono truncate"
                      style={{ color: isBright ? '#78716C' : '#A1A1AA' }}
                    >
                      SHA-256 Signature:{' '}
                      <span style={{ color: isBright ? '#44403C' : '#D4D4D8' }}>{passport.signature}</span>
                    </p>
                  </div>

                  <div
                    className={`flex flex-col items-center justify-center p-6 rounded-2xl border shrink-0 text-center space-y-2 ${
                      isBright
                        ? 'bg-[#FFFDF9] border-[#FDBA74]/70 shadow-sm'
                        : 'bg-black/40 border-orange-500/30'
                    }`}
                  >
                    <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-amber-500 via-orange-500 to-yellow-400 flex items-center justify-center text-3xl shadow-xl shadow-orange-500/30">
                      <Shield className="w-10 h-10 text-white" />
                    </div>
                    <div>
                      <span
                        className="text-xs font-black uppercase tracking-widest block"
                        style={{ color: isBright ? '#C2410C' : '#FCD34D' }}
                      >
                        SEAL OF MASTERY
                      </span>
                      <span
                        className="text-[10px] font-mono"
                        style={{ color: isBright ? '#57534E' : '#A1A1AA' }}
                      >
                        {passport.totalXp.toLocaleString()} Total XP
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShareModalOpen(true)}
                      className="mt-2 text-xs text-[#EA580C] hover:text-[#C2410C] underline font-semibold cursor-pointer"
                    >
                      Verify Proof Matrix →
                    </button>
                  </div>
                </div>
              </div>

              {/* Verified Competencies Table */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xl font-bold" style={{ color: textPrimary }}>
                      Verified Competencies & Evaluation Logs
                    </h3>
                    <p className="text-xs" style={{ color: textMuted }}>
                      Scores validated against the mandatory 70% passing threshold.
                    </p>
                  </div>
                  <span className="text-xs font-mono text-orange-500 font-semibold">
                    {passport.verifiedSkills.length} SKILLS CONFIRMED
                  </span>
                </div>

                {passport.verifiedSkills.length === 0 ? (
                  <div className="p-8 rounded-2xl border text-center space-y-2" style={{ background: cardBg, borderColor: cardBorder }}>
                    <p className="text-sm font-bold" style={{ color: textPrimary }}>
                      No verified evaluations yet
                    </p>
                    <p className="text-xs" style={{ color: textMuted }}>
                      Score 70% or higher on module diagnostics or leaderboard quizzes to mint your first verified competency badge.
                    </p>
                    <Link
                      href="/dashboard/leaderboard"
                      className="inline-block mt-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#FF6B35] text-white btn-white-text"
                    >
                      Take Verification Quiz →
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {passport.verifiedSkills.map((skill) => (
                      <div
                        key={skill.id}
                        className="p-5 rounded-2xl border transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 group hover:border-orange-500/40 hover:shadow-md"
                        style={{ background: cardBg, borderColor: cardBorder }}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                            <h4 className="font-bold text-sm sm:text-base group-hover:text-[#FF6B35] transition-colors" style={{ color: textPrimary }}>
                              {skill.name}
                            </h4>
                          </div>
                          <p className="text-xs" style={{ color: textMuted }}>
                            {skill.category} • <span className="font-mono">{skill.evaluationsCount} Evaluations</span> • Evaluated on {skill.evaluatedAt}
                          </p>
                        </div>

                        <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                          <div className="text-right">
                            <span className="text-xs font-bold font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                              {skill.score}% Passed
                            </span>
                            <p className="text-[10px] font-mono mt-1" style={{ color: textMuted }}>
                              Hash: {skill.hash}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedProof(skill)}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all hover:bg-orange-500/10 active:scale-95 flex items-center gap-1.5 cursor-pointer"
                            style={{ borderColor: cardBorder, color: textPrimary }}
                          >
                            Audit Proof <Search className="w-3 h-3 text-orange-500" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Domain Proficiency & Milestone Badges */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div
                  className="p-6 rounded-3xl border space-y-4 shadow-sm"
                  style={{ background: cardBg, borderColor: cardBorder }}
                >
                  <h3 className="text-base font-bold flex items-center gap-2" style={{ color: textPrimary }}>
                    <BarChart3 className="w-4 h-4 text-orange-500" /> Domain Proficiency Distribution
                  </h3>

                  {passport.domainProficiency.length === 0 ? (
                    <p className="text-xs" style={{ color: textMuted }}>
                      Complete CareerLens onboarding or pass your first module evaluation to populate your domain breakdown.
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      {passport.domainProficiency.map((item, i) => (
                        <div key={i} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span style={{ color: textPrimary }}>{item.domain}</span>
                            <span className="text-orange-500 font-mono">{item.pct}% • {item.level}</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-orange-500/15 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-500"
                              style={{ width: `${item.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="p-6 rounded-3xl border space-y-4 shadow-sm"
                  style={{ background: cardBg, borderColor: cardBorder }}
                >
                  <h3 className="text-base font-bold flex items-center gap-2" style={{ color: textPrimary }}>
                    <Medal className="w-4 h-4 text-orange-500" /> Credential Badges
                  </h3>

                  <div className="grid grid-cols-2 gap-3">
                    {passport.badges.map((b, idx) => (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-2xl border flex items-center gap-3 ${b.earned ? '' : 'opacity-45'}`}
                        style={{
                          background: isBright ? '#FAF4EE' : '#140c07',
                          borderColor: cardBorder,
                        }}
                      >
                        {renderBadgeIcon(b.icon)}
                        <div>
                          <h4 className="text-xs font-bold leading-tight" style={{ color: textPrimary }}>
                            {b.title}
                          </h4>
                          <p className="text-[10px]" style={{ color: textMuted }}>
                            {b.earned ? b.desc : 'Locked · In progress'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Audit Proof Modal */}
      {selectedProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            className="w-full max-w-lg rounded-3xl border p-6 space-y-4 shadow-2xl relative"
            style={{ background: cardBg, borderColor: cardBorder }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
              <div>
                <span className="text-[10px] font-mono font-bold text-orange-500 uppercase tracking-wider">
                  CRYPTOGRAPHIC PROOF AUDIT
                </span>
                <h3 className="text-lg font-bold" style={{ color: textPrimary }}>
                  {selectedProof.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProof(null)}
                className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold"
                style={{ borderColor: cardBorder, color: textMuted }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs" style={{ color: textMuted }}>
              <p><strong>Evaluation Score:</strong> <span className="text-emerald-500 font-bold">{selectedProof.score}% (Passed &ge; 70% threshold)</span></p>
              <p><strong>Competency Tier:</strong> {selectedProof.level}</p>
              <p><strong>Evaluated Date:</strong> {selectedProof.evaluatedAt}</p>
              <div
                className={`p-3 rounded-xl font-mono text-[11px] break-all border ${
                  isBright
                    ? 'bg-[#FFF3EB] border-[#FED7AA] text-[#44403C]'
                    : 'bg-black/30 border-orange-500/20 text-zinc-300'
                }`}
              >
                Proof Digest: {selectedProof.hash}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSelectedProof(null)}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-[#FF6B35] text-white btn-white-text shadow-md cursor-pointer"
              >
                Close Audit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {shareModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            className="w-full max-w-md rounded-3xl border p-6 space-y-4 shadow-2xl relative text-center"
            style={{ background: cardBg, borderColor: cardBorder }}
          >
            <div className="w-16 h-16 rounded-2xl bg-orange-500/15 text-orange-500 mx-auto flex items-center justify-center text-3xl">
              <Share2 className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold" style={{ color: textPrimary }}>
              Share Verifiable Skill Passport
            </h3>
            <p className="text-xs" style={{ color: textMuted }}>
              Hiring managers and team leads can verify your evaluation criteria and scores via this public link.
            </p>

            <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 text-xs font-mono text-[#FF6B35] break-all">
              {verifyUrl}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold border"
                style={{ borderColor: cardBorder, color: textMuted }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  copyVerificationLink();
                  setShareModalOpen(false);
                }}
                className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-[#FF6B35] text-white btn-white-text cursor-pointer"
              >
                Copy Link
              </button>
            </div>
          </div>
        </div>
      )}

      {passport && (
        <div className="passport-print-stage" aria-hidden="true">
          <SkillPassportCertificateCard
            ref={certificateRef}
            data={buildSkillPassportPdfData(passport)}
          />
        </div>
      )}
    </div>
  );
}
