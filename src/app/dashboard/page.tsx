'use client';

import { useTheme } from '@/context/ThemeContext';
import DashboardSidebar from '@/components/dashboard/DashboardSidebar';
import DashboardRightPanel from '@/components/dashboard/DashboardRightPanel';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Zap, Check, Clock, Cpu, Sparkles } from 'lucide-react';
import type { CareerAnalysisResult } from '@/app/api/analyze-profile/route';
import type { CareerLensReport } from '@/lib/careerlens/types';
import type { ContinueLearningCourse, DashboardStatsPayload } from '@/app/api/dashboard/stats/route';

const INITIAL_ZERO_STATS: DashboardStatsPayload = {
  courses: {
    active: 0,
    dueThisWeek: 0,
    completed: 0,
    monthlyDelta: 0,
    activityBars: [8, 8, 8, 8, 8, 8, 8, 8, 8],
  },
  learning: {
    weeklyAverageHours: 0,
    todayHours: 0,
    peakSessionFormatted: '00:00h',
    weeklyDeltaHours: 0,
    series: [0, 0, 0, 0, 0, 0, 0],
  },
  skillGaps: {
    closed: 0,
    inReview: 0,
    remaining: 0,
    completionPercent: 0,
  },
  quizzes: {
    avgScore: 0,
    totalQuizzes: 0,
    avgSpeedFormatted: '00:00m',
    monthlyDeltaPercent: 0,
  },
  enrolledCourseIds: [],
  courseProgressById: {},
  history: [],
  activeCourse: null,
};

function buildLearningChartPaths(series: number[]) {
  const safe = series.length === 7 ? series : [0, 0, 0, 0, 0, 0, 0];
  const maxVal = Math.max(...safe, 0);
  const coords = safe.map((val, idx) => ({
    x: Math.round((idx / (safe.length - 1)) * 350),
    y: Math.round(60 - (Math.min(100, Math.max(0, val)) / 100) * 48),
    val,
  }));

  const linePath = coords.reduce((acc, pt, idx, arr) => {
    if (idx === 0) return `M ${pt.x} ${pt.y}`;
    const prev = arr[idx - 1];
    const cx = Math.round((prev.x + pt.x) / 2);
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, '');

  const areaPath = `${linePath} L 350 70 L 0 70 Z`;
  const peakPoint = maxVal > 0 ? coords.reduce((best, cur) => (cur.val > best.val ? cur : best), coords[0]) : null;

  return { linePath, areaPath, peakPoint, hasActivity: maxVal > 0 };
}

// ─── Mock Data ─────────────────────────────────────────────────────────────────
const statsCards = [
  {
    id: 'courses-in-progress',
    label: 'Courses In Progress',
    value: '4',
    sub: '2 due this week',
    trend: '+1 this month',
    trendUp: true,
    gradient: ['#FF6B35', '#FF8C5A'],
    bg: 'rgba(255,107,53,0.12)',
    border: 'rgba(255,107,53,0.25)',
    chart: [40, 55, 45, 65, 72, 68, 80],
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5">
        <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
      </svg>
    ),
  },
  {
    id: 'hours-learned',
    label: 'Hours Learned',
    value: '12.5h',
    sub: 'this week',
    trend: '+3.2h vs last week',
    trendUp: true,
    gradient: ['#F59E0B', '#FBBF24'],
    bg: 'rgba(245,158,11,0.12)',
    border: 'rgba(245,158,11,0.25)',
    chart: [30, 42, 28, 55, 48, 62, 75],
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
  },
  {
    id: 'skill-gaps-closed',
    label: 'Skill Gaps Closed',
    value: '7',
    sub: 'of 18 identified',
    trend: '39% complete',
    trendUp: true,
    gradient: ['#10B981', '#34D399'],
    bg: 'rgba(16,185,129,0.12)',
    border: 'rgba(16,185,129,0.25)',
    chart: [10, 20, 25, 30, 38, 42, 50],
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5">
        <path d="M9 12l2 2 4-4" />
        <path d="M21 12c.552 0 1-.448 1-1a9 9 0 10-9 9c.552 0 1-.448 1-1v-1a1 1 0 00-1-1H12a7 7 0 117-7v1a1 1 0 001 1z" />
      </svg>
    ),
  },
  {
    id: 'quiz-average',
    label: 'Quiz Average',
    value: '87%',
    sub: 'across 14 quizzes',
    trend: '+5% this month',
    trendUp: true,
    gradient: ['#8B5CF6', '#A78BFA'],
    bg: 'rgba(139,92,246,0.12)',
    border: 'rgba(139,92,246,0.25)',
    chart: [60, 72, 65, 80, 78, 85, 87],
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-5 h-5">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
      </svg>
    ),
  },
];

const tasks = [
  { id: 't1', task: 'Complete Node.js Module 5', due: 'Today', done: false, priority: 'high' },
  { id: 't2', task: 'Watch System Design Lecture', due: 'Today', done: true, priority: 'medium' },
  { id: 't3', task: 'Take TypeScript Quiz', due: 'Tomorrow', done: false, priority: 'high' },
  { id: 't4', task: 'Review AWS Architecture notes', due: 'Thu', done: false, priority: 'low' },
  { id: 't5', task: 'Post in Community: Week 3 reflection', due: 'Fri', done: false, priority: 'low' },
];

const recommendedCourses = [
  {
    id: 'rc1',
    title: 'Advanced TypeScript Patterns & Metaprogramming',
    level: 'Advanced',
    duration: '8h 30m',
    rating: 4.9,
    students: '12.4k',
    color: '#3B82F6',
    tag: 'Beginner',
    tagBg: '#0084FF',
    author: 'Mentora Studio',
    category: 'Development',
    techLogo: 'TS',
    bannerBg: 'linear-gradient(135deg, #0f766e 0%, #14b8a6 45%, #2dd4bf 100%)',
    bannerText: 'ADVANCED TYPESCRIPT PATTERNS',
    illustrationType: 'typescript',
  },
  {
    id: 'rc2',
    title: 'Docker & Kubernetes Essentials Bootcamp',
    level: 'Intermediate',
    duration: '6h 15m',
    rating: 4.8,
    students: '9.2k',
    color: '#10B981',
    tag: 'Beginner',
    tagBg: '#0084FF',
    author: 'Mentora Studio',
    category: 'DevOps',
    techLogo: 'K8S',
    bannerBg: 'linear-gradient(135deg, #c2410c 0%, #ea580c 45%, #fb923c 100%)',
    bannerText: 'DOCKER & KUBERNETES ESSENTIALS',
    illustrationType: 'docker',
  },
  {
    id: 'rc3',
    title: 'GraphQL API Design & Schema Federation',
    level: 'Intermediate',
    duration: '5h 45m',
    rating: 4.9,
    students: '7.8k',
    color: '#F59E0B',
    tag: 'Beginner',
    tagBg: '#0084FF',
    author: 'Mentora Studio',
    category: 'Backend',
    techLogo: 'JS',
    bannerBg: 'linear-gradient(135deg, #312e81 0%, #4338ca 45%, #6366f1 100%)',
    bannerText: 'GRAPHQL API DESIGN COURSE',
    illustrationType: 'graphql',
  },
  {
    id: 'rc4',
    title: 'Redis & High-Speed Caching Strategies',
    level: 'Advanced',
    duration: '4h 20m',
    rating: 4.8,
    students: '5.1k',
    color: '#EF4444',
    tag: 'Beginner',
    tagBg: '#0084FF',
    author: 'Mentora Studio',
    category: 'Database',
    techLogo: 'CACHE',
    bannerBg: 'linear-gradient(135deg, #a16207 0%, #ca8a04 45%, #fde047 100%)',
    bannerText: 'REDIS & CACHING STRATEGIES',
    illustrationType: 'redis',
  },
  {
    id: 'rc5',
    title: 'Microservices Architecture & Event Mesh',
    level: 'Advanced',
    duration: '10h 00m',
    rating: 4.9,
    students: '18.2k',
    color: '#8B5CF6',
    tag: 'Beginner',
    tagBg: '#0084FF',
    author: 'Mentora Studio',
    category: 'System Architecture',
    techLogo: 'ARCH',
    bannerBg: 'linear-gradient(135deg, #581c87 0%, #7e22ce 45%, #a855f7 100%)',
    bannerText: 'MICROSERVICES ARCHITECTURE',
    illustrationType: 'microservices',
  },
];

const learningJourneys = [
  {
    id: 'j1',
    name: 'Full-Stack Web Development',
    subtitle: 'Follow these easy and simple steps',
    modules: 24,
    done: 9,
    progress: 37,
    status: 'active',
    lastModule: 'Node.js & REST APIs',
    gradientLight: ['#0284C7', '#0369A1'],
    gradientDark: ['#0284C7', '#075985'],
    textColor: '#FFFFFF',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  {
    id: 'j2',
    name: 'Cloud Architecture (AWS)',
    subtitle: 'Master scalable cloud resilience',
    modules: 18,
    done: 4,
    progress: 22,
    status: 'active',
    lastModule: 'EC2 & Load Balancing',
    gradientLight: ['#C084FC', '#9333EA'],
    gradientDark: ['#9333EA', '#7E22CE'],
    textColor: '#FFFFFF',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  {
    id: 'j3',
    name: 'Data Structures & Algorithms',
    subtitle: 'Optimize code & problem solving',
    modules: 30,
    done: 18,
    progress: 60,
    status: 'active',
    lastModule: 'Dynamic Programming',
    gradientLight: ['#FBBF24', '#D97706'],
    gradientDark: ['#D97706', '#B45309'],
    textColor: '#FFFFFF',
    borderColor: 'rgba(255,255,255,0.2)',
  },
  {
    id: 'j4',
    name: 'DevOps & CI/CD Pipeline',
    subtitle: 'Automate build & deploy workflows',
    modules: 15,
    done: 1,
    progress: 7,
    status: 'new',
    lastModule: 'Introduction to DevOps',
    gradientLight: ['#F87171', '#DC2626'],
    gradientDark: ['#DC2626', '#991B1B'],
    textColor: '#FFFFFF',
    borderColor: 'rgba(255,255,255,0.2)',
  },
];

// ─── Mini Sparkline Chart ─────────────────────────────────────────────────────
function Sparkline({ data, color }: { data: number[]; color: string }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const w = 64, h = 28;
  const points = data
    .map((v, i) => `${(i / (data.length - 1)) * w},${h - ((v - min) / range) * h}`)
    .join(' ');
  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.8}
      />
      <circle
        cx={(((data.length - 1) / (data.length - 1)) * w)}
        cy={h - ((data[data.length - 1] - min) / range) * h}
        r={2.5}
        fill={color}
      />
    </svg>
  );
}

// ─── Progress Bar ─────────────────────────────────────────────────────────────
function ProgressBar({ value, color = '#FF6B35', height = 6 }: { value: number; color?: string; height?: number }) {
  return (
    <div className="w-full rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)', height }}>
      <div
        className="h-full rounded-full transition-all duration-700"
        style={{ width: `${value}%`, background: `linear-gradient(90deg, ${color}, ${color}cc)` }}
      />
    </div>
  );
}

// ─── Journey Isometric 3D Icon Component ──────────────────────────────────
function JourneyIsometricIcon({ type }: { type: string }) {
  if (type === 'j1') {
    return (
      <svg viewBox="0 0 80 80" fill="none" className="w-full h-full drop-shadow-md">
        <path d="M40 10 L68 25 L40 40 L12 25 Z" fill="white" opacity="0.9" />
        <path d="M12 25 L40 40 L40 62 L12 47 Z" fill="white" opacity="0.6" />
        <path d="M40 40 L68 25 L68 47 L40 62 Z" fill="white" opacity="0.75" />
        <circle cx="40" cy="25" r="7" fill="#0284C7" />
        <path d="M37 25 L39 27 L43 23" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === 'j2') {
    return (
      <svg viewBox="0 0 80 80" fill="none" className="w-full h-full drop-shadow-md">
        <path d="M40 12 Q58 12 62 26 Q72 28 70 40 Q72 54 58 56 Q54 62 40 62 Q26 62 22 56 Q10 54 12 40 Q10 28 20 26 Q24 12 40 12 Z" fill="white" opacity="0.85" />
        <path d="M30 35 Q40 25 50 35 L44 48 Q40 42 36 48 Z" fill="#7E22CE" opacity="0.8" />
        <circle cx="40" cy="46" r="4" fill="white" />
      </svg>
    );
  }
  if (type === 'j3') {
    return (
      <svg viewBox="0 0 80 80" fill="none" className="w-full h-full drop-shadow-md">
        <path d="M20 20 L60 20 L60 48 L20 48 Z" fill="white" opacity="0.9" />
        <rect x="26" y="38" width="7" height="6" fill="#D97706" />
        <rect x="36" y="30" width="7" height="14" fill="#B45309" />
        <rect x="46" y="24" width="7" height="20" fill="#78350F" />
        <path d="M12 48 L68 48 L60 56 L20 56 Z" fill="white" opacity="0.65" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 80" fill="none" className="w-full h-full drop-shadow-md">
      <circle cx="40" cy="40" r="26" fill="white" opacity="0.9" />
      <circle cx="40" cy="40" r="18" fill="#DC2626" />
      <circle cx="40" cy="40" r="11" fill="white" />
      <circle cx="40" cy="40" r="5" fill="#DC2626" />
      <path d="M52 24 L64 12" stroke="white" strokeWidth="3" strokeLinecap="round" />
      <path d="M60 12 L64 12 L64 16" stroke="white" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ─── Course Thumbnail Banner Header Component ─────────────────────────────
function CourseBannerGraphic({
  type,
  bannerText,
  techLogo,
  tag,
}: {
  type: string;
  bannerText: string;
  techLogo: string;
  tag: string;
}) {
  return (
    <div className="relative w-full h-32 rounded-t-2xl overflow-hidden flex flex-col justify-between p-3 select-none">
      {/* Background Grid Pattern */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(255,255,255,0.25) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255,255,255,0.25) 1px, transparent 1px)
          `,
          backgroundSize: '16px 16px',
        }}
      />

      {/* Radial ambient glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at 85% 15%, rgba(255,255,255,0.3) 0%, transparent 60%)',
        }}
      />

      {/* Top Header Row: Pill Badge on Left, Tech Logo on Right */}
      <div className="relative z-10 flex items-center justify-between w-full">
        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#0084FF] text-white shadow-md uppercase tracking-wider">
          {tag}
        </span>
        <div className="w-6 h-6 rounded-md bg-black/35 backdrop-blur-sm border border-white/20 flex items-center justify-center text-[10px] font-black text-white shadow-sm">
          {techLogo}
        </div>
      </div>

      {/* Main Banner Visual Content (Left: Styled Title Text, Right: Vector Graphic) */}
      <div className="relative z-10 flex items-end justify-between gap-1 mt-auto">
        <div className="max-w-[55%] pb-1">
          <p className="text-[11px] font-black leading-tight tracking-wider text-white uppercase drop-shadow-md">
            {bannerText}
          </p>
        </div>

        {/* Right-side Vector Artwork */}
        <div className="w-20 h-16 relative flex items-center justify-center">
          {type === 'typescript' && (
            <svg viewBox="0 0 100 80" fill="none" className="w-full h-full drop-shadow-md">
              <rect x="10" y="10" width="76" height="50" rx="5" fill="#0F172A" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" />
              <rect x="16" y="18" width="28" height="4" rx="2" fill="#38BDF8" />
              <rect x="16" y="26" width="44" height="4" rx="2" fill="#818CF8" opacity="0.9" />
              <rect x="22" y="34" width="34" height="4" rx="2" fill="#93C5FD" opacity="0.7" />
              <rect x="16" y="42" width="24" height="4" rx="2" fill="#38BDF8" />
              <path d="M5 62 Q 48 70 91 62 L 86 70 Q 48 76 10 70 Z" fill="#334155" />
              <rect x="40" y="62" width="16" height="3" rx="1.5" fill="#94A3B8" />
              <circle cx="74" cy="30" r="11" fill="#3178C6" stroke="white" strokeWidth="1" />
              <text x="74" y="34" textAnchor="middle" fill="white" fontSize="8.5" fontWeight="900">TS</text>
            </svg>
          )}

          {type === 'docker' && (
            <svg viewBox="0 0 100 80" fill="none" className="w-full h-full drop-shadow-md">
              <rect x="15" y="22" width="20" height="14" rx="2" fill="#0284C7" stroke="white" strokeWidth="1" />
              <rect x="39" y="22" width="20" height="14" rx="2" fill="#0EA5E9" stroke="white" strokeWidth="1" />
              <rect x="63" y="22" width="20" height="14" rx="2" fill="#38BDF8" stroke="white" strokeWidth="1" />
              <rect x="27" y="6" width="20" height="14" rx="2" fill="#7DD3FC" stroke="white" strokeWidth="1" />
              <rect x="51" y="6" width="20" height="14" rx="2" fill="#0284C7" stroke="white" strokeWidth="1" />
              <path d="M5 46 Q 48 64 91 46 L 84 60 Q 48 72 12 60 Z" fill="#0369A1" stroke="white" strokeWidth="1" />
            </svg>
          )}

          {type === 'graphql' && (
            <svg viewBox="0 0 100 80" fill="none" className="w-full h-full drop-shadow-md">
              <line x1="50" y1="12" x2="20" y2="48" stroke="#E10098" strokeWidth="2" />
              <line x1="50" y1="12" x2="80" y2="48" stroke="#E10098" strokeWidth="2" />
              <line x1="20" y1="48" x2="80" y2="48" stroke="#E10098" strokeWidth="2" />
              <line x1="50" y1="12" x2="50" y2="65" stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="2 2" />
              <circle cx="50" cy="12" r="9" fill="#E10098" stroke="white" strokeWidth="1.5" />
              <circle cx="20" cy="48" r="8" fill="#8B5CF6" stroke="white" strokeWidth="1.5" />
              <circle cx="80" cy="48" r="8" fill="#3B82F6" stroke="white" strokeWidth="1.5" />
              <circle cx="50" cy="65" r="7" fill="#F59E0B" stroke="white" strokeWidth="1.5" />
            </svg>
          )}

          {type === 'redis' && (
            <svg viewBox="0 0 100 80" fill="none" className="w-full h-full drop-shadow-md">
              <ellipse cx="40" cy="16" rx="26" ry="7" fill="#EF4444" stroke="white" strokeWidth="1" />
              <path d="M14 16 v 9 A 26 7 0 0 0 66 25 v -9 A 26 7 0 0 1 14 16 Z" fill="#DC2626" />
              <ellipse cx="40" cy="25" rx="26" ry="7" fill="#EF4444" stroke="white" strokeWidth="1" />
              <path d="M14 25 v 9 A 26 7 0 0 0 66 34 v -9 A 26 7 0 0 1 14 25 Z" fill="#B91C1C" />
              <ellipse cx="40" cy="34" rx="26" ry="7" fill="#EF4444" stroke="white" strokeWidth="1" />
              <path d="M14 34 v 9 A 26 7 0 0 0 66 43 v -9 A 26 7 0 0 1 14 34 Z" fill="#991B1B" />
              <ellipse cx="40" cy="43" rx="26" ry="7" fill="#B91C1C" stroke="white" strokeWidth="1" />
              <g transform="translate(54, 18)">
                <circle cx="13" cy="13" r="12" fill="#F97316" stroke="white" strokeWidth="1.5" />
                <path d="M14 4 L7 14 L13 14 L12 22 L20 11 L14 11 Z" fill="white" />
              </g>
            </svg>
          )}

          {type === 'microservices' && (
            <svg viewBox="0 0 100 80" fill="none" className="w-full h-full drop-shadow-md">
              <rect x="28" y="8" width="44" height="20" rx="4" fill="#6366F1" stroke="white" strokeWidth="1" />
              <line x1="50" y1="28" x2="22" y2="48" stroke="#818CF8" strokeWidth="1.5" />
              <line x1="50" y1="28" x2="50" y2="48" stroke="#818CF8" strokeWidth="1.5" />
              <line x1="50" y1="28" x2="78" y2="48" stroke="#818CF8" strokeWidth="1.5" />
              <rect x="6" y="48" width="32" height="18" rx="4" fill="#4F46E5" stroke="white" strokeWidth="1" />
              <rect x="42" y="48" width="32" height="18" rx="4" fill="#4F46E5" stroke="white" strokeWidth="1" />
              <rect x="78" y="48" width="18" height="18" rx="4" fill="#4F46E5" stroke="white" strokeWidth="1" />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Dashboard Component ─────────────────────────────────────────────────
export default function DashboardPage() {
  const { isBright } = useTheme();
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>(
    Object.fromEntries(tasks.map((t) => [t.id, t.done]))
  );
  const [journeysExpanded, setJourneysExpanded] = useState(true);
  const [careerAnalysis, setCareerAnalysis] = useState<CareerAnalysisResult | null>(null);
  const [careerLensReport, setCareerLensReport] = useState<CareerLensReport | null>(null);
  const [userName, setUserName] = useState<string>('Alex');
  const [enrolledCourseIds, setEnrolledCourseIds] = useState<Record<string, boolean>>({});
  const [dashboardStats, setDashboardStats] = useState<DashboardStatsPayload>(INITIAL_ZERO_STATS);
  const [guestActiveCourse, setGuestActiveCourse] = useState<ContinueLearningCourse | null>(null);
  const [isAuthenticatedUser, setIsAuthenticatedUser] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadDashboardData() {
      // 1. Load live stats & CareerLens report from backend when authenticated
      try {
        const [reportRes, statsRes] = await Promise.all([
          fetch('/api/onboarding/report', { cache: 'no-store' }),
          fetch('/api/dashboard/stats', { cache: 'no-store' }),
        ]);

        if (reportRes.ok && active) {
          const reportData = await reportRes.json();
          if (reportData.user?.name) setUserName(reportData.user.name.split(' ')[0]);
          if (reportData.report) setCareerLensReport(reportData.report);
        }

        if (statsRes.ok && active) {
          const statsData = await statsRes.json();
          setIsAuthenticatedUser(Boolean(statsData.authenticated));
          if (statsData.stats) {
            setDashboardStats(statsData.stats);
            if (Array.isArray(statsData.stats.enrolledCourseIds)) {
              setEnrolledCourseIds(
                Object.fromEntries(
                  statsData.stats.enrolledCourseIds.map((id: string) => [id, true])
                )
              );
            }
          }
          if (statsData.authenticated) return;
        }
      } catch {
        // ignore network/session errors and fall back to localStorage
      }

      // 2. Guest / offline fallback using localStorage (still starts at 0 for new users)
      try {
        const savedEnrolled = localStorage.getItem('mentora_enrolled_courses');
        if (savedEnrolled && active) {
          setEnrolledCourseIds(JSON.parse(savedEnrolled));
        }

        const savedGuestCourse = localStorage.getItem('mentora_guest_active_course');
        if (savedGuestCourse && active) {
          setGuestActiveCourse(JSON.parse(savedGuestCourse));
        }

        const savedCl = localStorage.getItem('mentora_careerlens_report');
        if (savedCl && active) {
          const parsedReport: CareerLensReport = JSON.parse(savedCl);
          setCareerLensReport(parsedReport);
          setDashboardStats((prev) => ({
            ...prev,
            skillGaps: {
              closed: parsedReport.strengths?.length ?? 0,
              inReview: parsedReport.extractedSkills?.length ?? 0,
              remaining: parsedReport.skillGaps?.length ?? 0,
              completionPercent: parsedReport.readinessScore ?? 0,
            },
          }));
          return;
        }

        const saved = localStorage.getItem('mentora_career_analysis');
        if (saved && active) {
          setCareerAnalysis(JSON.parse(saved));
        }
      } catch (err) {
        console.error('Failed to load career analysis from localStorage:', err);
      }
    }

    loadDashboardData();
    return () => {
      active = false;
    };
  }, []);

  const toggleEnrollCourse = async (course: {
    id: string;
    title?: string;
    category?: string;
    reason?: string;
  }) => {
    const nextEnrolled = !enrolledCourseIds[course.id];
    const updatedMap = { ...enrolledCourseIds, [course.id]: nextEnrolled };
    setEnrolledCourseIds(updatedMap);

    const nextActive: ContinueLearningCourse | null = nextEnrolled
      ? {
          id: course.id,
          title: course.title || 'Enrolled Course',
          category: course.category || 'Mentora Track',
          moduleTitle: course.title || 'Module 1: Foundations',
          description: course.reason || 'Ready to begin your first learning module.',
          progress: 0,
          completedModules: 0,
          totalModules: 1,
          remainingMinutes: 45,
          totalMinutes: 45,
          href: '/dashboard/courses',
        }
      : null;

    if (!isAuthenticatedUser) {
      setGuestActiveCourse(nextActive);
      try {
        if (nextActive) {
          localStorage.setItem('mentora_guest_active_course', JSON.stringify(nextActive));
        } else {
          localStorage.removeItem('mentora_guest_active_course');
        }
      } catch {
        // ignore storage errors
      }
    }

    try {
      localStorage.setItem('mentora_enrolled_courses', JSON.stringify(updatedMap));
    } catch {
      // ignore storage errors
    }

    if (isAuthenticatedUser) {
      try {
        await fetch('/api/dashboard/stats', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            courseId: course.id,
            enrolled: nextEnrolled,
            courseTitle: course.title,
            courseCategory: course.category,
            courseDescription: course.reason,
          }),
        });
        const refreshRes = await fetch('/api/dashboard/stats', { cache: 'no-store' });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          if (refreshData.stats) setDashboardStats(refreshData.stats);
        }
      } catch {
        // ignore network error
      }
    }
  };

  const activeContinueCourse = isAuthenticatedUser
    ? dashboardStats.activeCourse
    : dashboardStats.activeCourse || guestActiveCourse;

  // Combine server stats with local enrollment toggles if guest
  const localEnrolledCount = Object.values(enrolledCourseIds).filter(Boolean).length;
  const effectiveActiveCourses = isAuthenticatedUser
    ? dashboardStats.courses.active
    : Math.max(dashboardStats.courses.active, localEnrolledCount);
  const effectiveDueCourses = isAuthenticatedUser
    ? dashboardStats.courses.dueThisWeek
    : localEnrolledCount;
  const effectiveMonthlyCourseDelta = isAuthenticatedUser
    ? dashboardStats.courses.monthlyDelta
    : localEnrolledCount;

  const learningChart = buildLearningChartPaths(dashboardStats.learning.series);

  const bgPage = isBright ? '#FFF8F0' : '#111010';
  const cardBg = isBright ? '#FFFFFF' : '#1C1916';
  const cardBorder = isBright ? 'rgba(234,88,12,0.1)' : 'rgba(255,107,53,0.08)';
  const textPrimary = isBright ? '#1C1917' : '#FFF8F0';
  const textMuted = isBright ? '#78716C' : 'rgba(255,248,240,0.5)';
  const textSub = isBright ? '#A8A29E' : 'rgba(255,248,240,0.35)';
  const sectionLabelStyle: React.CSSProperties = {
    fontSize: '13px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: '#FF6B35',
    marginBottom: '12px',
  };
  const cardShadow = isBright
    ? '0 2px 20px rgba(234,88,12,0.07), 0 1px 4px rgba(0,0,0,0.04)'
    : '0 2px 20px rgba(0,0,0,0.35), 0 1px 4px rgba(0,0,0,0.2)';

  const getHour = () => {
    const h = new Date().getHours();
    if (h < 12) return 'morning';
    if (h < 17) return 'afternoon';
    return 'evening';
  };
  const streakDays = 14;

  return (
    <div
      id="mentora-dashboard"
      className="min-h-screen flex"
      style={{ background: bgPage, fontFamily: 'var(--font-geist-sans), sans-serif' }}
    >
      {/* Left Sidebar */}
      <DashboardSidebar />

      {/* Center scrollable column */}
      <main
        id="dashboard-main"
        className="flex-1 ml-[76px] lg:ml-[84px] mr-[340px] min-h-screen overflow-y-auto px-6 py-6"
        style={{ scrollbarWidth: 'none' }}
      >
        <div className="max-w-[860px] mx-auto space-y-6">

          {/* ── 1. Welcome Header Banner ──────────────────────────────────── */}
          <div
            id="welcome-header"
            className="relative rounded-3xl overflow-hidden shadow-2xl"
            style={{
              background: isBright
                ? 'linear-gradient(135deg, #FF6B35 0%, #E85D2C 40%, #FF8C5A 100%)'
                : 'linear-gradient(135deg, #FF6B35 0%, #C94E20 40%, #FF7A45 100%)',
              boxShadow: '0 8px 36px rgba(255,107,53,0.35), 0 2px 8px rgba(0,0,0,0.15)',
            }}
          >
            {/* Background decorative radial overlay */}
            <div
              className="absolute inset-0 rounded-3xl pointer-events-none overflow-hidden"
              style={{
                background: 'radial-gradient(circle at 75% 50%, rgba(255,255,255,0.13) 0%, transparent 55%), radial-gradient(circle at 15% 85%, rgba(0,0,0,0.08) 0%, transparent 50%)',
              }}
            />

            {/* Floating dots decoration */}
            <div className="absolute top-4 right-[255px] w-2 h-2 rounded-full bg-white opacity-30" />
            <div className="absolute top-10 right-[240px] w-1 h-1 rounded-full bg-white opacity-20" />
            <div className="absolute bottom-5 left-[42%] w-1.5 h-1.5 rounded-full bg-white opacity-25" />

            {/* Right Character Image Container */}
            <div
              className="absolute right-4 bottom-0 top-0 w-[240px] xl:w-[270px] pointer-events-none z-10 flex items-end justify-end"
            >
              <img
                src="/dashboard-character.png"
                alt="Mentora student character"
                style={{
                  maxHeight: '175px',
                  width: 'auto',
                  objectFit: 'contain',
                  objectPosition: 'bottom right',
                  filter: 'drop-shadow(0 6px 16px rgba(0,0,0,0.3))',
                }}
              />
            </div>

            {/* Banner Text Content */}
            <div
              className="relative z-20 flex items-center px-7 py-6 min-h-[155px]"
            >
              <div className="flex-1 pr-[230px]">
                <h1 className="text-2xl xl:text-3xl font-bold text-white leading-tight mb-2">
                  Good {getHour()}, {userName}!
                </h1>
                <p className="text-sm leading-relaxed text-white/85 max-w-[340px]">
                  {careerLensReport
                    ? `Readiness ${careerLensReport.readinessScore}/100 for ${careerLensReport.targetTitle}. Keep closing your top gaps!`
                    : "You're on a roll — 3 modules left to hit your weekly goal. Keep it up!"}
                </p>
              </div>
            </div>
          </div>

          {/* ── 2. Bento Stats Grid (Layout matching User Reference Image 1) ────────────── */}
          <section id="quick-stats">
            <div className="grid grid-cols-12 gap-4">

              {/* ── Card 1: Courses In Progress (Yellow / Amber Theme - Top Left) ── */}
              <div
                id="stats-card-courses"
                className="col-span-12 md:col-span-5 rounded-3xl p-5 relative overflow-hidden transition-all duration-300 hover:scale-[1.015] hover:shadow-xl group"
                style={{
                  background: isBright
                    ? 'linear-gradient(135deg, #FEF08A 0%, #FEF9C3 100%)'
                    : 'linear-gradient(135deg, #2A2208 0%, #1A1505 100%)',
                  border: isBright ? '1px solid rgba(234, 179, 8, 0.4)' : '1px solid rgba(245, 158, 11, 0.3)',
                  color: isBright ? '#451A03' : '#FFF8F0',
                  boxShadow: cardShadow,
                }}
              >
                {/* Decorative "+" watermark background graphic */}
                <div className="absolute -top-3 -right-3 w-28 h-28 opacity-15 pointer-events-none text-amber-500 font-bold text-9xl select-none leading-none">
                  +
                </div>

                {/* Header Title */}
                <h3 className="text-base font-extrabold tracking-tight mb-3 flex items-center justify-between" style={{ color: isBright ? '#78350F' : '#FBBF24' }}>
                  <span>Courses In Progress:</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    +{effectiveMonthlyCourseDelta} this month
                  </span>
                </h3>

                {/* Sub-Metrics Columns with Underline Accents */}
                <div className="grid grid-cols-3 gap-2 mb-4 text-left">
                  <div className="pb-1.5 border-b-2 border-amber-500/60">
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#78350F' : '#FDE68A' }}>
                      {effectiveActiveCourses} <span className="text-xs font-semibold">courses</span>
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">Active</p>
                  </div>
                  <div className="pb-1.5 border-b-2 border-amber-500/30">
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#92400E' : '#F59E0B' }}>
                      {effectiveDueCourses} <span className="text-xs font-semibold">due</span>
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">This Week</p>
                  </div>
                  <div className="pb-1.5 border-b-2 border-amber-500/60">
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#451A03' : '#FBBF24' }}>
                      {dashboardStats.courses.completed} <span className="text-xs font-semibold">done</span>
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">Completed</p>
                  </div>
                </div>

                {/* Bar Chart Graphics & Time Labels */}
                <div className="pt-2">
                  <div className="h-16 flex items-end justify-between gap-1 px-1">
                    {dashboardStats.courses.activityBars.map((heightPct, idx) => {
                      const isPeak = heightPct >= 65 && effectiveActiveCourses + dashboardStats.courses.completed > 0;
                      return (
                        <div
                          key={idx}
                          className="flex-1 rounded-full transition-all duration-300 group-hover:scale-y-105"
                          style={{
                            height: `${heightPct}%`,
                            background: isPeak
                              ? (isBright ? '#78350F' : '#FBBF24')
                              : (isBright ? 'rgba(217, 119, 6, 0.25)' : 'rgba(245, 158, 11, 0.2)'),
                            boxShadow: isPeak ? '0 0 10px rgba(251, 191, 36, 0.5)' : undefined,
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[10px] opacity-60 font-mono mt-1.5 px-0.5">
                    <span>7d ago</span>
                    <span>Today</span>
                  </div>
                </div>
              </div>

              {/* ── Card 2: Visits & Learning Summary (Pink / Rose / Ember Theme - Top Right) ── */}
              <div
                id="stats-card-learning-summary"
                className="col-span-12 md:col-span-7 rounded-3xl p-5 relative overflow-hidden transition-all duration-300 hover:scale-[1.015] hover:shadow-xl group"
                style={{
                  background: isBright
                    ? 'linear-gradient(135deg, #FBCFE8 0%, #FCE7F3 100%)'
                    : 'linear-gradient(135deg, #2D1420 0%, #1A0B13 100%)',
                  border: isBright ? '1px solid rgba(244, 114, 182, 0.4)' : '1px solid rgba(244, 114, 182, 0.3)',
                  color: isBright ? '#831843' : '#FFF8F0',
                  boxShadow: cardShadow,
                }}
              >
                {/* Decorative Heart Watermark shape in background */}
                <div className="absolute -top-6 -right-6 w-36 h-36 opacity-15 pointer-events-none flex items-center justify-center">
                  <svg viewBox="0 0 24 24" fill="currentColor" className="w-full h-full text-pink-400">
                    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                  </svg>
                </div>

                {/* Header Title */}
                <h3 className="text-base font-extrabold tracking-tight mb-3 flex items-center justify-between" style={{ color: isBright ? '#9D174D' : '#F472B6' }}>
                  <span>Learning Summary & Hours:</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30">
                    {dashboardStats.learning.weeklyDeltaHours >= 0
                      ? `+${dashboardStats.learning.weeklyDeltaHours}h`
                      : `${dashboardStats.learning.weeklyDeltaHours}h`}{' '}
                    vs last week
                  </span>
                </h3>

                {/* Sub-Metrics Columns */}
                <div className="grid grid-cols-3 gap-2 mb-3 text-left">
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#831843' : '#FCE7F3' }}>
                      {dashboardStats.learning.weeklyAverageHours}h
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">THIS WEEK</p>
                  </div>
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#9D174D' : '#F472B6' }}>
                      {dashboardStats.learning.todayHours}h
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">TODAY</p>
                  </div>
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#BE185D' : '#F472B6' }}>
                      {dashboardStats.learning.peakSessionFormatted}
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">PEAK SESSION</p>
                  </div>
                </div>

                {/* Continuous Wavy Area Line Chart with Time Axis */}
                <div className="relative pt-1">
                  <svg viewBox="0 0 350 70" fill="none" className="w-full h-16 overflow-visible">
                    <defs>
                      <linearGradient id="pink-chart-grad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F472B6" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#F472B6" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>
                    <path
                      d={learningChart.areaPath}
                      fill="url(#pink-chart-grad)"
                    />
                    <path
                      d={learningChart.linePath}
                      fill="none"
                      stroke={isBright ? '#BE185D' : '#F472B6'}
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    {learningChart.peakPoint && (
                      <>
                        <line
                          x1={learningChart.peakPoint.x}
                          y1={learningChart.peakPoint.y}
                          x2={learningChart.peakPoint.x}
                          y2="70"
                          stroke={isBright ? '#BE185D' : '#F472B6'}
                          strokeDasharray="3 3"
                          opacity="0.6"
                          strokeWidth="1.5"
                        />
                        <circle
                          cx={learningChart.peakPoint.x}
                          cy={learningChart.peakPoint.y}
                          r="4.5"
                          fill={isBright ? '#831843' : '#FFF8F0'}
                          stroke={isBright ? '#BE185D' : '#F472B6'}
                          strokeWidth="2.5"
                        />
                      </>
                    )}
                  </svg>

                  {/* Day X-Axis */}
                  <div className="flex justify-between text-[10px] opacity-60 font-mono mt-0.5 px-1">
                    <span>-6d</span>
                    <span>-5d</span>
                    <span>-4d</span>
                    <span>-3d</span>
                    <span>-2d</span>
                    <span>-1d</span>
                    <span className="font-bold underline text-pink-400">Today</span>
                  </div>
                </div>
              </div>

              {/* ── Card 3: Skill Gaps & Mastery (Green / Emerald Theme - Bottom Left) ── */}
              <div
                id="stats-card-skill-gaps"
                className="col-span-12 md:col-span-5 rounded-3xl p-5 relative overflow-hidden transition-all duration-300 hover:scale-[1.015] hover:shadow-xl group"
                style={{
                  background: isBright
                    ? 'linear-gradient(135deg, #A7F3D0 0%, #D1FAE5 100%)'
                    : 'linear-gradient(135deg, #092618 0%, #051910 100%)',
                  border: isBright ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(16, 185, 129, 0.3)',
                  color: isBright ? '#064E3B' : '#FFF8F0',
                  boxShadow: cardShadow,
                }}
              >
                {/* Decorative Triangle / Pyramid Watermark */}
                <div className="absolute -bottom-6 -right-6 w-32 h-32 opacity-15 pointer-events-none">
                  <svg viewBox="0 0 100 100" fill="currentColor" className="w-full h-full text-emerald-400">
                    <polygon points="50,10 90,90 10,90" />
                  </svg>
                </div>

                {/* Header Title */}
                <h3 className="text-base font-extrabold tracking-tight mb-3 flex items-center justify-between" style={{ color: isBright ? '#065F46' : '#34D399' }}>
                  <span>By Condition & Skill Gaps:</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    {dashboardStats.skillGaps.completionPercent}% Complete
                  </span>
                </h3>

                {/* Sub-Metrics Columns */}
                <div className="grid grid-cols-3 gap-2 text-left">
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#064E3B' : '#A7F3D0' }}>
                      {dashboardStats.skillGaps.closed} <span className="text-xs font-semibold">gaps</span>
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">CLOSED</p>
                  </div>
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#065F46' : '#34D399' }}>
                      {dashboardStats.skillGaps.inReview} <span className="text-xs font-semibold">skills</span>
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">IN REVIEW</p>
                  </div>
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#047857' : '#10B981' }}>
                      {dashboardStats.skillGaps.remaining} <span className="text-xs font-semibold">left</span>
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">REMAINING</p>
                  </div>
                </div>
              </div>

              {/* ── Card 4: Quiz & Assessment Sessions (Blue / Purple Theme - Bottom Right) ── */}
              <div
                id="stats-card-quizzes"
                className="col-span-12 md:col-span-7 rounded-3xl p-5 relative overflow-hidden transition-all duration-300 hover:scale-[1.015] hover:shadow-xl group"
                style={{
                  background: isBright
                    ? 'linear-gradient(135deg, #BFDBFE 0%, #DBEAFE 100%)'
                    : 'linear-gradient(135deg, #101B38 0%, #0A1124 100%)',
                  border: isBright ? '1px solid rgba(59, 130, 246, 0.4)' : '1px solid rgba(99, 102, 241, 0.3)',
                  color: isBright ? '#1E3A8A' : '#FFF8F0',
                  boxShadow: cardShadow,
                }}
              >
                {/* Decorative Starburst Watermark shape */}
                <div className="absolute -bottom-6 -right-6 w-32 h-32 opacity-20 pointer-events-none">
                  <svg viewBox="0 0 100 100" fill="currentColor" className="w-full h-full text-blue-400">
                    <path d="M50 0 L61 38 L100 50 L61 62 L50 100 L39 62 L0 50 L39 38 Z" />
                  </svg>
                </div>

                {/* Header Title */}
                <h3 className="text-base font-extrabold tracking-tight mb-3 flex items-center justify-between" style={{ color: isBright ? '#1E40AF' : '#818CF8' }}>
                  <span>Quiz Performance & Sessions:</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    {dashboardStats.quizzes.monthlyDeltaPercent >= 0
                      ? `+${dashboardStats.quizzes.monthlyDeltaPercent}%`
                      : `${dashboardStats.quizzes.monthlyDeltaPercent}%`}{' '}
                    this month
                  </span>
                </h3>

                {/* Sub-Metrics Columns */}
                <div className="grid grid-cols-3 gap-2 text-left">
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#1E3A8A' : '#C7D2FE' }}>
                      {dashboardStats.quizzes.avgScore}%
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">AVG SCORE</p>
                  </div>
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#1E40AF' : '#818CF8' }}>
                      {dashboardStats.quizzes.totalQuizzes}
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">QUIZZES</p>
                  </div>
                  <div>
                    <p className="text-xl xl:text-2xl font-black" style={{ color: isBright ? '#2563EB' : '#A5B4FC' }}>
                      {dashboardStats.quizzes.avgSpeedFormatted}
                    </p>
                    <p className="text-[10px] uppercase font-bold tracking-wider opacity-70 mt-0.5">AVG SPEED</p>
                  </div>
                </div>
              </div>

            </div>
          </section>

          {/* ── 3. Continue Learning ──────────────────────────────────────── */}
          <section id="continue-learning">
            <p style={sectionLabelStyle}>Continue Learning</p>
            {activeContinueCourse ? (
              <div
                className="rounded-2xl p-5 transition-all duration-200 hover:scale-[1.005]"
                style={{ background: cardBg, border: `1px solid ${cardBorder}`, boxShadow: cardShadow }}
              >
                <div className="flex gap-4 items-start">
                  {/* Thumbnail */}
                  <div
                    className="w-24 h-20 rounded-xl flex-shrink-0 flex items-center justify-center relative overflow-hidden"
                    style={{ background: 'linear-gradient(135deg, #1a2a3a, #0f1c2a)' }}
                  >
                    <div className="text-center px-2">
                      <Cpu className="w-7 h-7 text-orange-400 mx-auto mb-1" />
                      <div className="text-[10px] font-bold text-orange-300 uppercase truncate max-w-[80px]">
                        {activeContinueCourse.category}
                      </div>
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span
                          className="text-xs font-medium px-2 py-0.5 rounded-full"
                          style={{ background: 'rgba(255,107,53,0.1)', color: '#FF6B35', border: '1px solid rgba(255,107,53,0.2)' }}
                        >
                          {activeContinueCourse.title}
                        </span>
                        <h3 className="mt-1.5 text-base font-bold" style={{ color: textPrimary }}>
                          {activeContinueCourse.moduleTitle}
                        </h3>
                        <p className="text-sm mt-0.5 line-clamp-2" style={{ color: textMuted }}>
                          {activeContinueCourse.description}
                        </p>
                      </div>
                    </div>

                    {/* Progress */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs" style={{ color: textMuted }}>Progress</span>
                        <span className="text-xs font-bold" style={{ color: '#FF6B35' }}>
                          {activeContinueCourse.progress}%
                        </span>
                      </div>
                      <ProgressBar value={activeContinueCourse.progress} color="#FF6B35" height={6} />
                      <div className="flex items-center justify-between mt-1.5">
                        <span className="text-xs" style={{ color: textSub }}>
                          {activeContinueCourse.remainingMinutes} / {activeContinueCourse.totalMinutes} mins remaining
                        </span>
                        <span className="text-xs" style={{ color: textSub }}>
                          Module {Math.min(activeContinueCourse.totalModules, activeContinueCourse.completedModules + 1)} of {activeContinueCourse.totalModules}
                        </span>
                      </div>
                    </div>

                    {/* Resume button */}
                    <div className="mt-3">
                      <Link
                        id="btn-resume-learning"
                        href={activeContinueCourse.href}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 hover:scale-[1.03] hover:-translate-y-0.5"
                        style={{
                          background: 'linear-gradient(135deg, #FF6B35, #E85D2C)',
                          color: '#fff',
                          boxShadow: '0 4px 14px rgba(255,107,53,0.35)',
                        }}
                      >
                        <svg viewBox="0 0 24 24" fill="white" className="w-4 h-4 ml-0.5">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                        {activeContinueCourse.progress > 0 ? 'Resume Learning' : 'Start Module'}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                style={{ background: cardBg, border: `1px solid ${cardBorder}`, boxShadow: cardShadow }}
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-orange-500/10 border border-orange-500/20">
                    <Cpu className="w-6 h-6 text-orange-500" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold" style={{ color: textPrimary }}>
                      No courses in progress yet
                    </h3>
                    <p className="text-xs mt-0.5" style={{ color: textMuted }}>
                      Start a recommended course below or complete onboarding to generate your personalized roadmap.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/onboarding"
                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-orange-500/30 text-[#FF6B35] hover:bg-orange-500/10 transition-all"
                  >
                    Run Diagnostic
                  </Link>
                  <Link
                    href="/dashboard/courses"
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-white transition-all hover:brightness-110"
                    style={{ background: 'linear-gradient(135deg, #FF6B35, #E85D2C)' }}
                  >
                    Browse Courses →
                  </Link>
                </div>
              </div>
            )}
          </section>



          {/* ── 5. Recommended Courses Container Card ──────────────────────── */}
          <section
            id="recommended-courses"
            className="relative rounded-3xl p-6 overflow-hidden transition-all duration-300"
            style={{
              background: isBright
                ? 'linear-gradient(135deg, #FFF1E8 0%, #FFF8F2 50%, #FFEBE0 100%)'
                : 'linear-gradient(135deg, rgba(255, 107, 53, 0.08) 0%, rgba(28, 25, 22, 0.95) 50%, rgba(255, 107, 53, 0.04) 100%)',
              border: isBright ? '1px solid rgba(255, 107, 53, 0.2)' : '1px solid rgba(255, 107, 53, 0.18)',
              boxShadow: isBright
                ? '0 10px 30px rgba(234, 88, 12, 0.08), 0 2px 8px rgba(0, 0, 0, 0.03)'
                : '0 10px 35px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
            }}
          >
            {/* 3D Decorative Overlapping Background Ribbon Artwork (Top Right) */}
            <div className="absolute -top-10 -right-10 w-96 h-96 pointer-events-none opacity-40 overflow-hidden">
              <svg viewBox="0 0 300 300" fill="none" className="w-full h-full">
                <rect
                  x="70"
                  y="20"
                  width="130"
                  height="210"
                  rx="65"
                  transform="rotate(35 135 125)"
                  fill={isBright ? 'url(#grad-ribbon-light-1)' : 'url(#grad-ribbon-dark-1)'}
                />
                <rect
                  x="145"
                  y="60"
                  width="125"
                  height="200"
                  rx="62"
                  transform="rotate(35 207 160)"
                  fill={isBright ? 'url(#grad-ribbon-light-2)' : 'url(#grad-ribbon-dark-2)'}
                />
                <defs>
                  <linearGradient id="grad-ribbon-light-1" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FF9E7A" stopOpacity="0.8" />
                    <stop offset="100%" stopColor="#FF6B35" stopOpacity="0.3" />
                  </linearGradient>
                  <linearGradient id="grad-ribbon-light-2" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FFC2A8" stopOpacity="0.9" />
                    <stop offset="100%" stopColor="#FF8C5A" stopOpacity="0.25" />
                  </linearGradient>
                  <linearGradient id="grad-ribbon-dark-1" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FF6B35" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#C94E20" stopOpacity="0.08" />
                  </linearGradient>
                  <linearGradient id="grad-ribbon-dark-2" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FF8C5A" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#1C1916" stopOpacity="0.04" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            {/* Header Row */}
            <div className="relative z-10 flex items-center justify-between mb-4">
              <div>
                <span className="text-[10px] font-extrabold tracking-wider px-2.5 py-0.5 rounded-full bg-[#FF6B35]/15 text-[#FF6B35] border border-[#FF6B35]/25 uppercase inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-orange-500" />
                  <span>
                    {careerLensReport
                      ? 'CAREERLENS MMR 30/60/90 RECOMMENDATIONS'
                      : careerAnalysis
                        ? 'TAILORED FOR YOUR GAPS'
                        : 'FEATURED FOR YOU'}
                  </span>
                </span>
                <h2 className="text-xl font-black tracking-tight mt-1 mb-0" style={{ color: textPrimary }}>
                  {careerLensReport
                    ? 'Gap-Closing Action Plan Courses'
                    : careerAnalysis
                      ? 'AI Targeted Course Recommendations'
                      : 'Recommended For You'}
                </h2>
              </div>
              <Link
                href="/dashboard/courses"
                className="text-xs font-semibold px-3 py-1.5 rounded-full border border-[#FF6B35]/30 text-[#FF6B35] bg-[#FF6B35]/10 hover:bg-[#FF6B35] hover:text-white transition-all duration-200"
              >
                See all →
              </Link>
            </div>

            {/* Nested Cards Grid / Scroll */}
            <div className="relative z-10 flex gap-4 overflow-x-auto pb-2 pt-1" style={{ scrollbarWidth: 'none' }}>
              {(careerLensReport
                ? [...careerLensReport.plan.days30, ...careerLensReport.plan.days60, ...careerLensReport.plan.days90].map((item) => ({
                  id: item.resource.id,
                  title: item.resource.title,
                  level: item.resource.level,
                  category: `${item.horizon.toUpperCase()} · ${item.resource.category}`,
                  duration: `${item.estimatedHours}h`,
                  reason: `Closes: ${item.gapCoverage.join(', ')}`,
                  keyTopics: item.gapCoverage,
                  matchScore: Math.round(item.relevanceScore * 100),
                  bannerBg: item.resource.bannerBg,
                }))
                : careerAnalysis?.targetedCourseRecommendations && careerAnalysis.targetedCourseRecommendations.length > 0
                  ? careerAnalysis.targetedCourseRecommendations
                  : recommendedCourses
              ).map((course: any) => {
                const isGemini =
                  Boolean(careerLensReport) ||
                  !!careerAnalysis?.targetedCourseRecommendations?.some((c) => c.id === course.id);
                const isEnrolled = !!enrolledCourseIds[course.id];

                return (
                  <div
                    key={course.id}
                    id={`course-${course.id}`}
                    className="flex-shrink-0 w-[270px] rounded-2xl flex flex-col transition-all duration-300 hover:scale-[1.02] hover:-translate-y-1 cursor-pointer overflow-hidden group"
                    style={{
                      background: cardBg,
                      border: `1px solid ${cardBorder}`,
                      boxShadow: cardShadow,
                    }}
                  >
                    {/* Top Visual Banner */}
                    <div
                      style={{
                        background:
                          course.bannerBg ||
                          (isGemini
                            ? 'linear-gradient(135deg, #c2410c 0%, #ea580c 45%, #fb923c 100%)'
                            : course.bannerBg),
                      }}
                    >
                      {isGemini ? (
                        <div className="relative w-full h-32 rounded-t-2xl overflow-hidden flex flex-col justify-between p-3 select-none">
                          <div
                            className="absolute inset-0 opacity-20 pointer-events-none"
                            style={{
                              backgroundImage: `
                                linear-gradient(to right, rgba(255,255,255,0.25) 1px, transparent 1px),
                                linear-gradient(to bottom, rgba(255,255,255,0.25) 1px, transparent 1px)
                              `,
                              backgroundSize: '16px 16px',
                            }}
                          />
                          <div className="relative z-10 flex items-center justify-between w-full">
                            <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-black/40 text-white backdrop-blur-sm border border-white/20 uppercase tracking-wider">
                              {course.level || 'Intermediate'}
                            </span>
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-white text-orange-600 shadow-md">
                              {course.matchScore ? `${course.matchScore}% MATCH` : 'TOP PICK'}
                            </span>
                          </div>
                          <div className="relative z-10 mt-auto">
                            <span className="text-[10px] font-bold text-white/80 uppercase font-mono block truncate">
                              {course.category}
                            </span>
                            <p className="text-[11px] font-black leading-tight tracking-wider text-white uppercase drop-shadow-md line-clamp-2">
                              {course.title}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <CourseBannerGraphic
                          type={course.illustrationType}
                          bannerText={course.bannerText}
                          techLogo={course.techLogo}
                          tag={course.tag}
                        />
                      )}
                    </div>

                    {/* Bottom Card Body */}
                    <div className="p-3.5 flex flex-col justify-between flex-1 space-y-2.5">
                      <div>
                        {/* Course Title */}
                        <h4
                          className="text-xs font-bold leading-snug line-clamp-2 min-h-[34px] transition-colors group-hover:text-[#FF6B35]"
                          style={{ color: textPrimary }}
                        >
                          {course.title}
                        </h4>

                        {/* Reason / Gap Bridged */}
                        {course.reason && (
                          <p className="text-[10px] mt-1.5 leading-relaxed font-mono line-clamp-2" style={{ color: textMuted }}>
                            <span className="text-orange-500 font-bold">Why: </span>
                            {course.reason}
                          </p>
                        )}

                        {/* Key Topics */}
                        {course.keyTopics && course.keyTopics.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-2">
                            {course.keyTopics.slice(0, 3).map((topic: string, tidx: number) => (
                              <span
                                key={tidx}
                                className="text-[9px] font-mono px-1.5 py-0.5 rounded-md border"
                                style={{
                                  background: isBright ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.05)',
                                  borderColor: isBright ? '#E5D7C8' : 'rgba(255,255,255,0.1)',
                                  color: textMuted,
                                }}
                              >
                                {topic}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Duration & Level metadata */}
                        <div className="flex items-center justify-between mt-2.5 text-[10px] font-mono" style={{ color: textSub }}>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>{course.duration || '6h 30m'}</span>
                          </span>
                          <span>Level: {course.level || 'Intermediate'}</span>
                        </div>
                      </div>

                      {/* Action Button */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleEnrollCourse({
                            id: course.id,
                            title: course.title,
                            category: course.category,
                            reason: course.reason,
                          });
                        }}
                        className={`w-full py-2 rounded-full text-xs font-bold transition-all duration-200 border flex items-center justify-center gap-1.5 shadow-sm cursor-pointer ${isEnrolled
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                          : 'hover:bg-[#FF6B35] hover:text-white hover:border-[#FF6B35]'
                          }`}
                        style={
                          !isEnrolled
                            ? {
                              borderColor: isBright ? 'rgba(234,88,12,0.35)' : 'rgba(255,107,53,0.35)',
                              color: '#FF6B35',
                              background: isBright ? 'rgba(255,107,53,0.04)' : 'rgba(255,107,53,0.08)',
                            }
                            : undefined
                        }
                      >
                        {isEnrolled ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Enrolled in Pathway</span>
                          </>
                        ) : (
                          <>
                            <span>Start Learning</span>
                            <span>→</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── 6. My Learning Journeys (Outer Container Card matching theme) ── */}
          <section
            id="my-learning-journeys"
            className="relative rounded-3xl p-6 overflow-hidden transition-all duration-300 pb-6 mb-6"
            style={{
              background: isBright
                ? 'linear-gradient(135deg, #FFF1E8 0%, #FFF8F2 50%, #FFEBE0 100%)'
                : 'linear-gradient(135deg, rgba(255, 107, 53, 0.08) 0%, rgba(28, 25, 22, 0.95) 50%, rgba(255, 107, 53, 0.04) 100%)',
              border: isBright ? '1px solid rgba(255, 107, 53, 0.2)' : '1px solid rgba(255, 107, 53, 0.18)',
              boxShadow: isBright
                ? '0 10px 30px rgba(234, 88, 12, 0.08), 0 2px 8px rgba(0, 0, 0, 0.03)'
                : '0 10px 35px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
            }}
          >
            {/* 3D Decorative Overlapping Background Ribbon Artwork (Top Right) */}
            <div className="absolute -top-10 -right-10 w-96 h-96 pointer-events-none opacity-35 overflow-hidden">
              <svg viewBox="0 0 300 300" fill="none" className="w-full h-full">
                <rect
                  x="70"
                  y="20"
                  width="130"
                  height="210"
                  rx="65"
                  transform="rotate(35 135 125)"
                  fill={isBright ? 'url(#grad-ribbon-jlight-1)' : 'url(#grad-ribbon-jdark-1)'}
                />
                <rect
                  x="145"
                  y="60"
                  width="125"
                  height="200"
                  rx="62"
                  transform="rotate(35 207 160)"
                  fill={isBright ? 'url(#grad-ribbon-jlight-2)' : 'url(#grad-ribbon-jdark-2)'}
                />
                <defs>
                  <linearGradient id="grad-ribbon-jlight-1" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FF9E7A" stopOpacity="0.8" />
                    <stop offset="100%" stopColor="#FF6B35" stopOpacity="0.3" />
                  </linearGradient>
                  <linearGradient id="grad-ribbon-jlight-2" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FFC2A8" stopOpacity="0.9" />
                    <stop offset="100%" stopColor="#FF8C5A" stopOpacity="0.25" />
                  </linearGradient>
                  <linearGradient id="grad-ribbon-jdark-1" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FF6B35" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#C94E20" stopOpacity="0.08" />
                  </linearGradient>
                  <linearGradient id="grad-ribbon-jdark-2" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FF8C5A" stopOpacity="0.3" />
                    <stop offset="100%" stopColor="#1C1916" stopOpacity="0.04" />
                  </linearGradient>
                </defs>
              </svg>
            </div>

            {/* Header Row */}
            <div className="relative z-10 flex items-center justify-between mb-4">
              <div>
                <span className="text-[10px] font-extrabold tracking-wider px-2.5 py-0.5 rounded-full bg-[#FF6B35]/15 text-[#FF6B35] border border-[#FF6B35]/25 uppercase inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-orange-500" />
                  <span>ROADMAP & PATHWAYS</span>
                </span>
                <h2 className="text-xl font-black tracking-tight mt-1 mb-0" style={{ color: textPrimary }}>
                  My Learning Journeys
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/25">
                  {activeContinueCourse || careerLensReport ? 1 : 0} Active Pathways
                </span>
                <button
                  id="btn-toggle-journeys"
                  onClick={() => setJourneysExpanded((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border border-[#FF6B35]/30 text-[#FF6B35] bg-[#FF6B35]/10 hover:bg-[#FF6B35] hover:text-white transition-all duration-200"
                >
                  {journeysExpanded ? 'Collapse' : 'Expand'}
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.5}
                    className="w-3.5 h-3.5 transition-transform duration-300"
                    style={{ transform: journeysExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                  >
                    <polyline points="18 15 12 9 6 15" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Expanded Content Box */}
            <div
              className="relative z-10 transition-all duration-500 overflow-hidden space-y-3"
              style={{
                maxHeight: journeysExpanded ? '2000px' : '0px',
                opacity: journeysExpanded ? 1 : 0,
              }}
            >
              {activeContinueCourse || careerLensReport ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <Link
                    href={
                      activeContinueCourse?.href ||
                      (careerLensReport?.journeyId
                        ? `/dashboard/journeys/${careerLensReport.journeyId}`
                        : '/dashboard/journeys')
                    }
                    className="rounded-3xl p-4.5 transition-all duration-300 hover:scale-[1.02] hover:-translate-y-1 cursor-pointer shadow-lg group flex flex-col justify-between"
                    style={{
                      background: isBright
                        ? 'linear-gradient(135deg, #0284C7, #0369A1)'
                        : 'linear-gradient(135deg, #0284C7, #075985)',
                      color: '#FFFFFF',
                      border: '1px solid rgba(255,255,255,0.2)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="w-11 h-11 relative flex-shrink-0 flex items-center justify-center">
                        <JourneyIsometricIcon type="j1" />
                      </div>
                      <div className="flex-1 min-w-0 pr-1">
                        <h3 className="text-sm font-black leading-tight tracking-tight text-white drop-shadow-sm group-hover:underline">
                          {activeContinueCourse?.title || `${careerLensReport?.targetTitle} 30/60/90 Roadmap`}
                        </h3>
                        <p className="text-[11px] mt-1 font-medium text-white/80 line-clamp-1">
                          {activeContinueCourse?.moduleTitle || careerLensReport?.fieldOfInterest}
                        </p>
                      </div>
                      <div className="flex flex-col items-center flex-shrink-0">
                        <div className="w-12 h-12 rounded-xl bg-white shadow-lg flex flex-col items-center justify-center text-slate-900 p-0.5">
                          <span className="text-sm font-black leading-none text-[#0F172A]">
                            {activeContinueCourse?.completedModules ?? 0}
                            <span className="text-[9px] font-bold opacity-60">
                              /{activeContinueCourse?.totalModules ??
                                (careerLensReport
                                  ? careerLensReport.plan.days30.length +
                                    careerLensReport.plan.days60.length +
                                    careerLensReport.plan.days90.length
                                  : 0)}
                            </span>
                          </span>
                          <span className="text-[7.5px] font-black uppercase tracking-wider text-slate-500 mt-0.5">
                            Modules
                          </span>
                        </div>
                        <span className="text-[8px] font-extrabold mt-1 text-white/80 uppercase tracking-wider">
                          Enrolled
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 pt-1 flex items-center justify-between gap-3">
                      <div className="flex-1 flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full overflow-hidden bg-white/30 backdrop-blur-sm p-[1px]">
                          <div
                            className="h-full rounded-full transition-all duration-700 bg-white shadow-sm"
                            style={{ width: `${activeContinueCourse?.progress ?? 0}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-black text-white min-w-[28px]">
                          {activeContinueCourse?.progress ?? 0}%
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11px] font-extrabold text-white transition-transform group-hover:translate-x-1">
                        <span>Continue</span>
                        <span>→</span>
                      </div>
                    </div>
                  </Link>
                </div>
              ) : (
                <div
                  className="rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{ background: cardBg, border: `1px solid ${cardBorder}` }}
                >
                  <div>
                    <p className="text-sm font-bold" style={{ color: textPrimary }}>
                      No active learning journeys yet
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: textMuted }}>
                      Complete CareerLens onboarding or explore available career pathways to start your first track.
                    </p>
                  </div>
                  <Link
                    href="/onboarding"
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white shrink-0"
                    style={{ background: 'linear-gradient(135deg, #FF6B35, #E85D2C)' }}
                  >
                    Start Onboarding →
                  </Link>
                </div>
              )}

              {!(activeContinueCourse || careerLensReport) && (
                <div className="space-y-2.5 pt-2">
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider" style={{ color: textMuted }}>
                    Recommended Career Pathways (Not Started)
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {learningJourneys.map((j) => (
                      <Link
                        key={j.id}
                        href="/dashboard/journeys"
                        id={`journey-${j.id}`}
                        className="rounded-3xl p-4.5 transition-all duration-300 hover:scale-[1.02] hover:-translate-y-1 cursor-pointer shadow-lg group flex flex-col justify-between"
                        style={{
                          background: isBright
                            ? `linear-gradient(135deg, ${j.gradientLight[0]}, ${j.gradientLight[1]})`
                            : `linear-gradient(135deg, ${j.gradientDark[0]}, ${j.gradientDark[1]})`,
                          color: j.textColor,
                          border: `1px solid ${j.borderColor}`,
                          boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                        }}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="w-11 h-11 relative flex-shrink-0 flex items-center justify-center">
                            <JourneyIsometricIcon type={j.id} />
                          </div>
                          <div className="flex-1 min-w-0 pr-1">
                            <h3 className="text-sm font-black leading-tight tracking-tight text-white drop-shadow-sm group-hover:underline">
                              {j.name}
                            </h3>
                            <p className="text-[11px] mt-1 font-medium text-white/80 line-clamp-1">
                              {j.subtitle}
                            </p>
                          </div>
                          <div className="flex flex-col items-center flex-shrink-0">
                            <div className="w-12 h-12 rounded-xl bg-white shadow-lg flex flex-col items-center justify-center text-slate-900 p-0.5">
                              <span className="text-sm font-black leading-none text-[#0F172A]">
                                0<span className="text-[9px] font-bold opacity-60">/{j.modules}</span>
                              </span>
                              <span className="text-[7.5px] font-black uppercase tracking-wider text-slate-500 mt-0.5">
                                Modules
                              </span>
                            </div>
                            <span className="text-[8px] font-extrabold mt-1 text-white/80 uppercase tracking-wider">
                              Recommended
                            </span>
                          </div>
                        </div>

                        <div className="mt-4 pt-1 flex items-center justify-between gap-3">
                          <div className="flex-1 flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full overflow-hidden bg-white/30 backdrop-blur-sm p-[1px]">
                              <div className="h-full rounded-full bg-white shadow-sm" style={{ width: '0%' }} />
                            </div>
                            <span className="text-[11px] font-black text-white min-w-[28px]">0%</span>
                          </div>
                          <div className="flex items-center gap-1 text-[11px] font-extrabold text-white transition-transform group-hover:translate-x-1">
                            <span>Explore</span>
                            <span>→</span>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {/* Bottom Footer Bar */}
              <div
                className="rounded-2xl px-5 py-3.5 flex items-center justify-between mt-3"
                style={{
                  background: cardBg,
                  border: `1px solid ${cardBorder}`,
                  boxShadow: cardShadow,
                }}
              >
                <span className="text-xs font-medium inline-flex items-center gap-1.5" style={{ color: textMuted }}>
                  <Zap className="w-3.5 h-3.5 text-orange-400" />
                  <span>
                    <strong style={{ color: textPrimary }}>
                      {activeContinueCourse || careerLensReport ? 1 : 0} active journey
                    </strong>{' '}
                    · {activeContinueCourse?.completedModules ?? 0} total modules completed
                  </span>
                </span>
                <Link
                  href="/dashboard/journeys"
                  className="text-xs font-bold px-3 py-1.5 rounded-full text-[#FF6B35] hover:bg-[#FF6B35] hover:text-white border border-[#FF6B35]/30 transition-all duration-200"
                >
                  Browse More Journeys →
                </Link>
              </div>
            </div>
          </section>

        </div>
      </main>

      {/* Right Panel */}
      <DashboardRightPanel />
    </div>
  );
}
