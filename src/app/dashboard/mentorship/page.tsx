'use client';

import React, { useEffect, useState } from 'react';
import {
  Calendar,
  X,
  MessageSquare,
  Coins,
  UserCheck,
  Bot,
  FileText,
  Star,
  Check,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import DashboardSidebar from '@/components/dashboard/DashboardSidebar';

interface Mentor {
  id: string;
  name: string;
  role: string;
  company: string;
  avatar: string;
  rating: number;
  sessionsCount: number;
  specialties: string[];
  bio: string;
  creditsRequired: number;
  availableNext: string;
}

interface MentorshipSession {
  id: string;
  mentorId: string;
  mentorName: string;
  mentorRole: string;
  mentorAvatar: string;
  slot: string;
  topic: string;
  status: 'upcoming' | 'completed' | 'cancelled';
  notes?: string;
  actionItems?: string[];
  dateLabel?: string;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  time: string;
}

export default function MentorshipHubPage() {
  const { theme } = useTheme();
  const isBright = theme === 'bright';

  const [activeTab, setActiveTab] = useState<'mentors' | 'ai' | 'past'>('mentors');
  const [mentors, setMentors] = useState<Mentor[]>([]);
  const [credits, setCredits] = useState<number>(2);
  const [sessions, setSessions] = useState<MentorshipSession[]>([]);
  const [learnerName, setLearnerName] = useState<string>('Learner');
  const [loading, setLoading] = useState<boolean>(true);

  const [selectedMentor, setSelectedMentor] = useState<Mentor | null>(null);
  const [bookingSlot, setBookingSlot] = useState('Tomorrow at 4:30 PM EST');
  const [bookingTopic, setBookingTopic] = useState('');
  const [isBooking, setIsBooking] = useState(false);

  const [editingSession, setEditingSession] = useState<MentorshipSession | null>(null);
  const [editedAgenda, setEditedAgenda] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'c1',
      sender: 'ai',
      text: 'Hello! I am Kai, your 24/7 autonomous Mentora Career Advisor grounded in your CareerLens report. Ask me anything about architecture tradeoffs, interview prep, or your roadmap.',
      time: 'Just now',
    },
  ]);
  const [inputQuestion, setInputQuestion] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const cardBg = isBright ? '#FFFFFF' : '#110a05';
  const cardBorder = isBright ? '#EAE0D5' : '#2A1810';
  const textPrimary = isBright ? '#1A0F0A' : '#F5EBE6';
  const textMuted = isBright ? '#7C6F65' : '#8A7A70';

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 5000);
  };

  useEffect(() => {
    let active = true;

    async function loadMentorship() {
      try {
        const res = await fetch('/api/mentorship', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        if (Array.isArray(data.mentors)) setMentors(data.mentors);
        if (typeof data.credits === 'number') setCredits(data.credits);
        if (Array.isArray(data.sessions)) setSessions(data.sessions);
        if (data.learnerName) {
          setLearnerName(data.learnerName);
          setChatMessages([
            {
              id: 'c1',
              sender: 'ai',
              text: `Hello ${data.learnerName}! I am your 24/7 autonomous Mentora Career Advisor grounded in your CareerLens report. How can I assist your engineering growth today?`,
              time: 'Just now',
            },
          ]);
        }
      } catch (err) {
        console.warn('Failed to load mentorship hub:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMentorship();
    return () => {
      active = false;
    };
  }, []);

  const upcomingSessions = sessions.filter((s) => s.status === 'upcoming');
  const pastSessions = sessions.filter((s) => s.status === 'completed');
  const nextUpcoming = upcomingSessions[0] || null;

  const handleBookSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMentor || isBooking) return;
    setIsBooking(true);

    try {
      const res = await fetch('/api/mentorship', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mentorId: selectedMentor.id,
          slot: bookingSlot,
          topic: bookingTopic.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Sign in required to book mentorship sessions.');
      }

      if (typeof data.credits === 'number') setCredits(data.credits);
      if (data.session) setSessions((prev) => [data.session, ...prev]);

      showToast(
        `Session booked with ${selectedMentor.name} for ${bookingSlot}! ${selectedMentor.creditsRequired} Credit deducted.`
      );
      setSelectedMentor(null);
      setBookingTopic('');
    } catch (err: any) {
      showToast(err?.message || 'Unable to complete booking.');
    } finally {
      setIsBooking(false);
    }
  };

  const handleUpdateAgenda = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSession || !editedAgenda.trim()) return;
    try {
      const res = await fetch('/api/mentorship', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: editingSession.id,
          action: 'updateAgenda',
          topic: editedAgenda.trim(),
        }),
      });
      if (!res.ok) throw new Error('Unable to update agenda');
      setSessions((prev) =>
        prev.map((s) => (s.id === editingSession.id ? { ...s, topic: editedAgenda.trim() } : s))
      );
      setEditingSession(null);
      showToast('Session agenda updated in Firestore.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update agenda.');
    }
  };

  const handleCancelSession = async (session: MentorshipSession) => {
    try {
      const res = await fetch('/api/mentorship', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: session.id, action: 'cancel' }),
      });
      if (!res.ok) throw new Error('Unable to cancel session');
      setSessions((prev) =>
        prev.map((s) => (s.id === session.id ? { ...s, status: 'cancelled' } : s))
      );
      setCredits((prev) => prev + 1);
      showToast(`Cancelled session with ${session.mentorName}. 1 Credit refunded.`);
    } catch (err: any) {
      showToast(err?.message || 'Unable to cancel session.');
    }
  };

  const handleSendAiMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputQuestion.trim() || isTyping) return;

    const userText = inputQuestion.trim();
    setInputQuestion('');
    setIsTyping(true);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: userText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);

    try {
      const res = await fetch('/api/kai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userText,
          mode: 'architect',
          persist: false,
          history: nextHistory.slice(-6).map((m) => ({
            sender: m.sender === 'user' ? 'user' : 'kai',
            content: m.text,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      setChatMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          sender: 'ai',
          text: res.ok
            ? data.reply
            : data?.error || 'Unable to reach AI advisor right now.',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `ai-err-${Date.now()}`,
          sender: 'ai',
          text: 'Network error reaching Mentora AI advisor. Please try again.',
          time: 'Just now',
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div
      className="flex min-h-screen font-sans"
      style={{
        background: isBright ? '#FDFBF7' : '#0a0603',
        color: textPrimary,
      }}
    >
      <DashboardSidebar />

      <main className="flex-1 ml-[76px] lg:ml-[84px] min-h-screen overflow-y-auto px-4 sm:px-6 lg:px-10 py-8">
        <div className="max-w-6xl mx-auto space-y-8">

          {toastMessage && (
            <div className="p-4 rounded-2xl bg-orange-950/90 border border-orange-500/70 text-orange-200 text-sm font-medium shadow-2xl flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-orange-400" />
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
                <MessageSquare className="w-3.5 h-3.5" />
                <span>INDUSTRY GUIDANCE & COACHING</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight" style={{ color: textPrimary }}>
                Mentorship Hub
              </h1>
              <p className="text-sm max-w-2xl" style={{ color: textMuted }}>
                Book dedicated 1-on-1 strategy sessions with Staff Engineers and Tech Leads, or brainstorm 24/7 with your AI Career Companion, {learnerName}.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="px-4 py-2 rounded-xl border flex items-center gap-2" style={{ background: cardBg, borderColor: cardBorder }}>
                <Coins className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold" style={{ color: textPrimary }}>
                  {credits} Mentorship {credits === 1 ? 'Credit' : 'Credits'} Available
                </span>
              </div>
            </div>
          </div>

          {/* Upcoming Session Spotlight Card */}
          <div
            className="p-6 sm:p-7 rounded-3xl border relative overflow-hidden transition-all shadow-lg"
            style={{
              background: isBright
                ? 'linear-gradient(135deg, #FFF6EE 0%, #FFFFFF 70%)'
                : 'linear-gradient(135deg, #1f120a 0%, #140d08 70%)',
              borderColor: 'rgba(255,107,53,0.25)',
            }}
          >
            {nextUpcoming ? (
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2.5 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                      CONFIRMED UPCOMING 1-ON-1
                    </span>
                    <span className="text-xs text-orange-500 font-mono font-semibold">{nextUpcoming.slot}</span>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-extrabold" style={{ color: textPrimary }}>
                    {nextUpcoming.topic}
                  </h2>
                  <div className="flex items-center gap-3 text-xs" style={{ color: textMuted }}>
                    <span className="font-semibold text-orange-500">Mentor: {nextUpcoming.mentorName}</span>
                    <span>•</span>
                    <span>{nextUpcoming.mentorRole}</span>
                    <span>•</span>
                    <span>45 Minutes Video</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSession(nextUpcoming);
                      setEditedAgenda(nextUpcoming.topic);
                    }}
                    className="px-6 py-3 rounded-xl font-bold text-xs text-center shadow-lg transition-all active:scale-95 bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white hover:brightness-110 shadow-orange-500/20 cursor-pointer"
                  >
                    Edit Discussion Agenda
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCancelSession(nextUpcoming)}
                    className="px-5 py-2.5 rounded-xl text-xs font-semibold text-center border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 transition-all cursor-pointer"
                  >
                    Cancel Booking (Refund 1 Credit)
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-orange-500/15 text-orange-500 border border-orange-500/30">
                    NO UPCOMING SESSIONS
                  </span>
                  <h2 className="text-lg sm:text-xl font-extrabold" style={{ color: textPrimary }}>
                    Book your first 1-on-1 architecture review
                  </h2>
                  <p className="text-xs" style={{ color: textMuted }}>
                    Select a mentor below to schedule a 45-minute strategy call using your mentorship credits.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-2 border-b pb-3 overflow-x-auto" style={{ borderColor: cardBorder }}>
            {[
              { id: 'mentors', label: '1-on-1 Mentors Directory', icon: UserCheck },
              { id: 'ai', label: '24/7 AI Career Companion', icon: Bot },
              { id: 'past', label: `Past Session Notes (${pastSessions.length})`, icon: FileText },
            ].map((tab) => {
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#FF6B35] text-white shadow-md shadow-orange-500/20'
                      : isBright
                      ? 'bg-white text-zinc-600 border border-[#EAE0D5] hover:border-orange-300'
                      : 'bg-[#18130e] text-zinc-400 border border-orange-950/60 hover:border-orange-800'
                  }`}
                >
                  <TabIcon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: MENTORS DIRECTORY */}
          {activeTab === 'mentors' && (
            <div className="space-y-6">
              {loading && mentors.length === 0 ? (
                <div className="p-10 text-center text-xs font-mono" style={{ color: textMuted }}>
                  Loading mentors directory from Firestore...
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {mentors.map((mentor) => (
                    <div
                      key={mentor.id}
                      className="p-6 rounded-3xl border transition-all duration-300 flex flex-col justify-between group hover:border-orange-500/40 hover:shadow-xl"
                      style={{ background: cardBg, borderColor: cardBorder }}
                    >
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-center gap-3.5">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center text-sm font-black text-white shadow-md">
                              {mentor.avatar}
                            </div>
                            <div>
                              <h3 className="font-bold text-base group-hover:text-[#FF6B35] transition-colors" style={{ color: textPrimary }}>
                                {mentor.name}
                              </h3>
                              <p className="text-xs font-medium text-orange-500">
                                {mentor.role} • {mentor.company}
                              </p>
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="flex items-center gap-1 text-xs font-bold text-amber-400">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              <span>{mentor.rating}</span>
                            </div>
                            <span className="text-[10px]" style={{ color: textMuted }}>
                              {mentor.sessionsCount} sessions
                            </span>
                          </div>
                        </div>

                        <p className="text-xs leading-relaxed" style={{ color: textMuted }}>
                          {mentor.bio}
                        </p>

                        <div className="space-y-1">
                          <span className="text-[10px] font-mono text-orange-500 uppercase tracking-wider font-bold">
                            Core Specializations:
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {(mentor.specialties || []).map((spec, i) => (
                              <span
                                key={i}
                                className="text-[11px] px-2 py-0.5 rounded border"
                                style={{
                                  background: isBright ? '#FAF4EE' : '#140c07',
                                  borderColor: cardBorder,
                                  color: textMuted,
                                }}
                              >
                                {spec}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="pt-5 mt-4 border-t border-orange-500/10 flex items-center justify-between gap-2">
                        <div className="text-xs" style={{ color: textMuted }}>
                          Next Slot: <span className="font-semibold" style={{ color: textPrimary }}>{mentor.availableNext}</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedMentor(mentor)}
                          className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white shadow-md hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                        >
                          Book 1-on-1 ({mentor.creditsRequired} Credit) →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: 24/7 AI CAREER COMPANION */}
          {activeTab === 'ai' && (
            <div
              className="rounded-3xl border p-6 sm:p-8 space-y-6 shadow-xl"
              style={{ background: cardBg, borderColor: cardBorder }}
            >
              <div className="flex items-center justify-between border-b pb-4" style={{ borderColor: cardBorder }}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/15 text-orange-500 flex items-center justify-center">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base" style={{ color: textPrimary }}>
                      Mentora Autonomous AI Mentor
                    </h3>
                    <p className="text-xs" style={{ color: textMuted }}>
                      Powered by CareerLens readiness telemetry and architectural reasoning.
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500 font-bold border border-emerald-500/20">
                  ONLINE 24/7
                </span>
              </div>

              <div className="space-y-4 max-h-[420px] overflow-y-auto pr-2">
                {chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.sender === 'ai' && (
                      <div className="w-8 h-8 rounded-full bg-orange-500/20 text-orange-500 flex items-center justify-center text-xs font-bold shrink-0">
                        AI
                      </div>
                    )}
                    <div
                      className={`p-4 rounded-2xl max-w-xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                        msg.sender === 'user'
                          ? 'bg-[#FF6B35] text-white rounded-br-none'
                          : isBright
                          ? 'bg-[#FAF4EE] border border-[#EAE0D5] text-[#1C1917] rounded-bl-none'
                          : 'bg-[#18120d] border border-orange-950/80 text-zinc-200 rounded-bl-none'
                      }`}
                    >
                      <p>{msg.text}</p>
                      <span className="text-[10px] opacity-60 block mt-1 text-right font-mono">
                        {msg.time}
                      </span>
                    </div>
                  </div>
                ))}

                {isTyping && (
                  <div className="flex gap-3 items-center text-xs text-orange-500 font-mono">
                    <span className="w-2 h-2 rounded-full bg-orange-500 animate-ping" />
                    Mentora AI is synthesizing architectural response...
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t" style={{ borderColor: cardBorder }}>
                <span className="text-[10px] font-mono text-orange-500 uppercase tracking-wider font-bold">
                  Quick Prompts:
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    'Explain Saga Orchestration vs Choreography with tradeoffs',
                    'How do I prep for a Staff Engineer System Design loop?',
                    'Review idempotency strategies for payment processing',
                  ].map((prompt, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setInputQuestion(prompt)}
                      className="text-xs px-3 py-1.5 rounded-xl border transition-all hover:border-orange-500 hover:text-[#FF6B35]"
                      style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textMuted }}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSendAiMessage} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ask any technical or career question..."
                  value={inputQuestion}
                  onChange={(e) => setInputQuestion(e.target.value)}
                  className="flex-1 px-4 py-3 rounded-2xl text-xs border outline-none focus:ring-2 focus:ring-orange-500/40"
                  style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
                />
                <button
                  type="submit"
                  disabled={!inputQuestion.trim() || isTyping}
                  className="px-6 py-3 rounded-2xl text-xs font-bold bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white shadow-md disabled:opacity-50 cursor-pointer"
                >
                  Send →
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: PAST SESSIONS & ACTION ITEMS */}
          {activeTab === 'past' && (
            <div className="space-y-4">
              {pastSessions.length === 0 ? (
                <div
                  className="p-10 rounded-3xl border text-center space-y-2"
                  style={{ background: cardBg, borderColor: cardBorder }}
                >
                  <h3 className="text-base font-bold" style={{ color: textPrimary }}>
                    No completed mentorship sessions yet
                  </h3>
                  <p className="text-xs" style={{ color: textMuted }}>
                    Completed 1-on-1 sessions, mentor notes, and action items will appear here.
                  </p>
                </div>
              ) : (
                pastSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="p-6 rounded-3xl border space-y-3"
                    style={{ background: cardBg, borderColor: cardBorder }}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-bold text-base" style={{ color: textPrimary }}>{sess.topic}</h4>
                        <p className="text-xs text-orange-500 font-medium">
                          With {sess.mentorName} • {sess.dateLabel || sess.slot}
                        </p>
                      </div>
                      <span className="text-xs text-emerald-500 font-bold flex items-center gap-1">
                        Completed <Check className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    {sess.notes && (
                      <p className="text-xs leading-relaxed" style={{ color: textMuted }}>
                        {sess.notes}
                      </p>
                    )}

                    {Array.isArray(sess.actionItems) && sess.actionItems.length > 0 && (
                      <div className="space-y-1 pt-1">
                        <span className="text-[11px] font-mono text-orange-500 font-bold uppercase">
                          Agreed Action Items:
                        </span>
                        <ul className="list-disc list-inside text-xs space-y-0.5" style={{ color: textPrimary }}>
                          {sess.actionItems.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

        </div>
      </main>

      {/* Booking Modal */}
      {selectedMentor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            className="w-full max-w-lg rounded-3xl border p-6 space-y-5 shadow-2xl relative"
            style={{ background: cardBg, borderColor: cardBorder }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
              <div>
                <span className="text-[10px] font-mono font-bold text-orange-500 uppercase tracking-wider">
                  SCHEDULE 1-ON-1 SESSION
                </span>
                <h3 className="text-lg font-bold" style={{ color: textPrimary }}>
                  Book with {selectedMentor.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMentor(null)}
                className="w-8 h-8 rounded-full border flex items-center justify-center text-xs font-bold"
                style={{ borderColor: cardBorder, color: textMuted }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBookSession} className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold" style={{ color: textPrimary }}>Select Available Slot:</label>
                <select
                  value={bookingSlot}
                  onChange={(e) => setBookingSlot(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs border outline-none"
                  style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
                >
                  <option value="Tomorrow at 4:30 PM EST">Tomorrow at 4:30 PM EST (Recommended)</option>
                  <option value="Friday at 2:00 PM EST">Friday at 2:00 PM EST</option>
                  <option value="Saturday at 11:00 AM EST">Saturday at 11:00 AM EST</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold" style={{ color: textPrimary }}>Session Goal / Agenda:</label>
                <textarea
                  rows={3}
                  placeholder="E.g., Review my System Architecture diagram for high-throughput Kafka ingestion..."
                  value={bookingTopic}
                  onChange={(e) => setBookingTopic(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs border outline-none"
                  style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
                  required
                />
              </div>

              <div className="p-3 rounded-xl border flex items-center justify-between text-xs" style={{ background: isBright ? '#FFF3EB' : 'rgba(255,107,53,0.08)', borderColor: cardBorder }}>
                <span className="text-orange-500 font-semibold">Cost: {selectedMentor.creditsRequired} Credit</span>
                <span className="font-mono" style={{ color: textMuted }}>Remaining: {credits} Credits</span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedMentor(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border"
                  style={{ borderColor: cardBorder, color: textMuted }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isBooking || credits < selectedMentor.creditsRequired}
                  className="px-6 py-2 rounded-xl text-xs font-bold bg-[#FF6B35] text-white shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isBooking ? 'Confirming...' : 'Confirm Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Agenda Modal */}
      {editingSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            className="w-full max-w-md rounded-3xl border p-6 space-y-4 shadow-2xl"
            style={{ background: cardBg, borderColor: cardBorder }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
              <h3 className="text-base font-bold" style={{ color: textPrimary }}>
                Edit Discussion Agenda
              </h3>
              <button
                type="button"
                onClick={() => setEditingSession(null)}
                className="w-8 h-8 rounded-full border flex items-center justify-center text-xs"
                style={{ borderColor: cardBorder, color: textMuted }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateAgenda} className="space-y-4">
              <textarea
                rows={4}
                value={editedAgenda}
                onChange={(e) => setEditedAgenda(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl text-xs border outline-none"
                style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSession(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border"
                  style={{ borderColor: cardBorder, color: textMuted }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#FF6B35] text-white cursor-pointer"
                >
                  Save Agenda
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
