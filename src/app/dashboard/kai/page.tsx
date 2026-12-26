'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Shield, Building2, Target, Zap, Search, Sparkles } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import DashboardSidebar from '@/components/dashboard/DashboardSidebar';
import type { CareerLensReport } from '@/lib/careerlens/types';

interface Message {
  id: string;
  sender: 'user' | 'kai';
  content: string;
  timestamp: string;
  suggestedFollowups?: string[];
  groundedSource?: string;
}

export default function KaiPage() {
  const { isBright } = useTheme();
  const [activeMode, setActiveMode] = useState<'architect' | 'interviewer' | 'drill' | 'debug'>('architect');
  const [inputQuery, setInputQuery] = useState('');
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [report, setReport] = useState<CareerLensReport | null>(null);
  const [learnerName, setLearnerName] = useState('Learner');

  const bgPage = isBright ? '#FFF8F0' : '#111010';
  const cardBg = isBright ? '#FFFFFF' : '#1C1916';
  const cardBorder = isBright ? 'rgba(234,88,12,0.12)' : 'rgba(255,107,53,0.1)';
  const textPrimary = isBright ? '#1C1917' : '#FFF8F0';
  const textMuted = isBright ? '#78716C' : 'rgba(255,248,240,0.55)';

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'm-init',
      sender: 'kai',
      content:
        'Hello! I am **Kai**, your CareerLens-grounded engineering companion at Mentora.\n\nLoading your Readiness Report and 30/60/90-day learning plan...',
      timestamp: 'Just now',
      suggestedFollowups: [
        'Which skill gap should I close first in Days 1–30?',
        'Run a mock interview drill targeting my highest-priority gap',
        'Explain my Readiness Score and transferable skill credits',
      ],
    },
  ]);

  useEffect(() => {
    let active = true;

    async function loadGroundedContext() {
      let loadedReport: CareerLensReport | null = null;
      let loadedName = 'Learner';

      try {
        const res = await fetch('/api/onboarding/report', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.user?.name) loadedName = data.user.name;
          if (data.report) loadedReport = data.report;
        }
      } catch {
        // ignore
      }

      if (!loadedReport && typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem('mentora_careerlens_report');
          if (cached) loadedReport = JSON.parse(cached);
        } catch {
          // ignore
        }
      }

      let savedMessages: Message[] = [];
      try {
        const chatRes = await fetch('/api/kai/chat', { cache: 'no-store' });
        if (chatRes.ok) {
          const chatData = await chatRes.json();
          if (Array.isArray(chatData?.messages) && chatData.messages.length > 0) {
            savedMessages = chatData.messages;
          }
        }
      } catch {
        // ignore
      }

      if (!active) return;
      setReport(loadedReport);
      setLearnerName(loadedName);

      if (savedMessages.length > 0) {
        setMessages(savedMessages);
      } else if (loadedReport) {
        const topGap = loadedReport.skillGaps?.[0];
        setMessages([
          {
            id: 'm-init-grounded',
            sender: 'kai',
            content: `Hello **${loadedName}**! I am **Kai**, grounded in your CareerLens Readiness Report.\n\n- **Target Role:** ${loadedReport.targetTitle}\n- **Readiness Score:** ${loadedReport.readinessScore}/100 (${loadedReport.currentLevel} Tier)\n- **Top Priority Gap:** ${topGap ? `${topGap.skillName} (Priority ${topGap.priorityScore.toFixed(1)})` : 'All target gaps closed!'}\n\nPick a coaching mode above or ask me anything about your gaps, 30/60/90-day roadmap, or interview prep.`,
            timestamp: 'Just now',
            suggestedFollowups: [
              topGap ? `How should I master ${topGap.skillName} in my 30-day plan?` : 'Review my verified strengths',
              `Run a ${loadedReport.targetTitle} mock interview question`,
              'Generate a 70%-gate diagnostic drill for my top gap',
            ],
          },
        ]);
      }
    }

    loadGroundedContext();
    return () => {
      active = false;
    };
  }, []);

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputQuery).trim();
    if (!query || isSynthesizing) return;

    const userMsg: Message = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInputQuery('');
    setIsSynthesizing(true);

    try {
      const res = await fetch('/api/kai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          mode: activeMode,
          history: nextHistory.slice(-6).map((m) => ({ sender: m.sender, content: m.content })),
          reportOverride: report,
        }),
      });

      const data = await res.json();
      const kaiMsg: Message = {
        id: `kai-${Date.now()}`,
        sender: 'kai',
        content: res.ok ? data.reply : data.error || 'Unable to generate response.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedFollowups: data.suggestedFollowups || [],
        groundedSource: data.groundedSource,
      };

      setMessages((prev) => [...prev, kaiMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `kai-err-${Date.now()}`,
          sender: 'kai',
          content: 'Connection issue reaching Kai coach endpoint. Please try again.',
          timestamp: 'Just now',
        },
      ]);
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <div
      id="kai-page"
      className="min-h-screen flex"
      style={{ background: bgPage, fontFamily: 'var(--font-geist-sans), sans-serif' }}
    >
      <DashboardSidebar />

      <main className="flex-1 ml-[76px] lg:ml-[84px] min-h-screen overflow-y-auto px-4 sm:px-6 lg:px-10 py-8">
        <div className="max-w-6xl mx-auto space-y-7">
          {/* Header Banner */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-orange-500/10 pb-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-orange-500/10 text-[#FF6B35] border border-orange-500/20">
                <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
                <span>KAI COACH (P-09) · CAREERLENS GROUNDED</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight flex items-center gap-3" style={{ color: textPrimary }}>
                <span>Kai</span>
                <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm">
                  AI COMPANION
                </span>
              </h1>
              <p className="text-sm max-w-2xl" style={{ color: textMuted }}>
                Grounded in your deterministic CareerLens Readiness Score, verified skill evidence, and 30/60/90-day roadmap.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={async () => {
                  await fetch('/api/kai/chat', { method: 'DELETE' }).catch(() => null);
                  setMessages([
                    {
                      id: `init-${Date.now()}`,
                      sender: 'kai',
                      content: `Session refreshed, **${learnerName}**! Ask me anything about your roadmap or target role.`,
                      timestamp: 'Just now',
                      suggestedFollowups: [
                        'Prioritize my Days 1–30 study plan',
                        'Quiz me on my highest-priority gap',
                      ],
                    },
                  ]);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all hover:bg-orange-500/10 cursor-pointer"
                style={{ borderColor: cardBorder, color: textMuted }}
              >
                Clear History
              </button>
              <Link
                href="/onboarding"
                className="px-4 py-2 rounded-xl text-xs font-bold border transition-all hover:bg-orange-500/10 flex items-center gap-1.5"
                style={{ borderColor: cardBorder, color: textPrimary }}
              >
                <span>Recalibrate Onboarding</span>
                <Shield className="w-3.5 h-3.5 text-orange-500" />
              </Link>
            </div>
          </div>

          {/* Mode Selector Chips */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { id: 'architect', label: 'Architecture & RFC', icon: Building2, desc: 'System design & trade-offs' },
              { id: 'interviewer', label: 'Mock Interview', icon: Target, desc: 'Role-specific tech loops' },
              { id: 'drill', label: 'Diagnostic Drills', icon: Zap, desc: '70% pass-gate prep' },
              { id: 'debug', label: 'Code & Profiling', icon: Search, desc: 'Implementation & debugging' },
            ].map((mode) => {
              const ModeIcon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setActiveMode(mode.id as any)}
                  className={`p-3.5 rounded-2xl border text-left transition-all duration-200 cursor-pointer ${
                    activeMode === mode.id
                      ? 'border-orange-500 bg-orange-500/10 shadow-md ring-1 ring-orange-500/40'
                      : 'hover:border-orange-500/30'
                  }`}
                  style={{
                    background: activeMode === mode.id ? undefined : cardBg,
                    borderColor: activeMode === mode.id ? '#FF6B35' : cardBorder,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <ModeIcon className="w-4 h-4 text-orange-500" />
                    <span className="text-xs font-bold" style={{ color: activeMode === mode.id ? '#FF6B35' : textPrimary }}>
                      {mode.label}
                    </span>
                  </div>
                  <p className="text-[11px] mt-1 line-clamp-1" style={{ color: textMuted }}>
                    {mode.desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Context Ingestion Indicator */}
          <div
            className="p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            style={{
              background: isBright ? '#FFF6EE' : 'rgba(255,107,53,0.06)',
              borderColor: 'rgba(255,107,53,0.2)',
            }}
          >
            <div className="flex items-center gap-2.5">
              <span className={`w-2 h-2 rounded-full ${report ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span className="font-semibold" style={{ color: textPrimary }}>
                {report ? 'CareerLens Report Synced:' : 'No Report Synced Yet:'}
              </span>
              <span className="font-mono text-orange-500 font-bold">
                {report
                  ? `${learnerName} · ${report.targetTitle} (${report.readinessScore}/100 · ${report.currentLevel})`
                  : 'Complete /onboarding to unlock report-grounded coaching'}
              </span>
            </div>
            {report && (
              <div className="flex items-center gap-2 text-[11px]" style={{ color: textMuted }}>
                <span>{report.extractedSkills.length} Evidence Skills</span>
                <span>•</span>
                <span>{report.skillGaps.length} Prioritized Gaps</span>
              </div>
            )}
          </div>

          {/* Chat Feed */}
          <div
            className="rounded-3xl border p-5 sm:p-6 shadow-xl space-y-6 flex flex-col min-h-[480px]"
            style={{ background: cardBg, borderColor: cardBorder }}
          >
            <div className="flex-1 space-y-5 overflow-y-auto max-h-[500px] pr-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex gap-3.5 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.sender === 'kai' && (
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center text-white shrink-0 shadow-md">
                      <Sparkles className="w-4 h-4" />
                    </div>
                  )}

                  <div className={`space-y-3 max-w-2xl ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`p-5 rounded-3xl text-xs sm:text-sm leading-relaxed ${
                        msg.sender === 'user'
                          ? 'bg-[#FF6B35] text-white rounded-tr-none'
                          : isBright
                            ? 'bg-[#FAF4EE] border border-[#EAE0D5] text-[#1C1917] rounded-tl-none'
                            : 'bg-[#18120d] border border-orange-950/80 text-zinc-200 rounded-tl-none'
                      }`}
                    >
                      <div className="whitespace-pre-line">{msg.content}</div>
                      <div className="flex items-center justify-between text-[10px] opacity-60 mt-2 font-mono">
                        <span>
                          {msg.sender === 'kai'
                            ? `Kai (${msg.groundedSource || 'grounded'})`
                            : 'You'}
                        </span>
                        <span>{msg.timestamp}</span>
                      </div>
                    </div>

                    {msg.suggestedFollowups && msg.suggestedFollowups.length > 0 && (
                      <div className="flex items-center gap-2 flex-wrap">
                        {msg.suggestedFollowups.map((f, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleSendMessage(f)}
                            className="text-xs px-3 py-1.5 rounded-xl border transition-all hover:border-orange-500 hover:text-[#FF6B35] text-left cursor-pointer"
                            style={{
                              background: isBright ? '#FAF4EE' : '#140c07',
                              borderColor: cardBorder,
                              color: textMuted,
                            }}
                          >
                            {f} →
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {isSynthesizing && (
                <div className="flex gap-3 items-center text-xs text-orange-500 font-mono py-2">
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>Kai is consulting your CareerLens gap report...</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t" style={{ borderColor: cardBorder }}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  placeholder="Ask Kai about your skill gaps, 30/60/90-day plan, or interview prep..."
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  className="flex-1 px-4 py-3 rounded-2xl text-xs border outline-none focus:ring-2 focus:ring-orange-500/40"
                  style={{
                    background: isBright ? '#FAF4EE' : '#140c07',
                    borderColor: cardBorder,
                    color: textPrimary,
                  }}
                />
                <button
                  type="submit"
                  disabled={!inputQuery.trim() || isSynthesizing}
                  className="px-6 py-3 rounded-2xl text-xs font-bold bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white shadow-md hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
                >
                  Consult Kai →
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
