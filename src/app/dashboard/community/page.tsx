'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  MessageSquare,
  X,
  Users,
  PenSquare,
  Search,
  Flame,
  Trophy,
  Crown,
  Medal,
  Award,
} from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import DashboardSidebar from '@/components/dashboard/DashboardSidebar';

interface PostComment {
  id: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

interface CommunityPost {
  id: string;
  author: {
    name: string;
    role: string;
    avatar: string;
    level: string;
    isCurrentUser?: boolean;
  };
  title: string;
  content: string;
  category: 'Question' | 'Showcase' | 'Discussion' | 'Resource' | 'Milestone';
  tags: string[];
  upvotes: number;
  hasUpvoted: boolean;
  commentsCount: number;
  comments?: PostComment[];
  createdAt: string;
}

interface CohortItem {
  id: string;
  name: string;
  description: string;
  memberCount: number;
  joined: boolean;
  tag: string;
}

interface TopContributor {
  rank: number;
  name: string;
  role: string;
  xp: string;
}

export default function CommunityPage() {
  const { isBright } = useTheme();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [cohorts, setCohorts] = useState<CohortItem[]>([]);
  const [topContributors, setTopContributors] = useState<TopContributor[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<CommunityPost['category']>('Discussion');
  const [newTagInput, setNewTagInput] = useState('');
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const bgPage = isBright ? '#FFF8F0' : '#111010';
  const cardBg = isBright ? '#FFFFFF' : '#1C1916';
  const cardBorder = isBright ? 'rgba(234,88,12,0.12)' : 'rgba(255,107,53,0.1)';
  const textPrimary = isBright ? '#1C1917' : '#FFF8F0';
  const textMuted = isBright ? '#78716C' : 'rgba(255,248,240,0.55)';

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  useEffect(() => {
    let active = true;
    fetch('/api/community', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.posts)) setPosts(data.posts);
        if (Array.isArray(data.cohorts)) setCohorts(data.cohorts);
        if (Array.isArray(data.topContributors)) setTopContributors(data.topContributors);
      })
      .catch((err) => console.warn('Failed to load community:', err))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleUpvote = async (postId: string) => {
    const res = await fetch('/api/community', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upvote', postId }),
    }).catch(() => null);

    if (!res || !res.ok) {
      showToast('Please sign in to upvote community posts.');
      return;
    }

    const data = await res.json();
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, upvotes: data.upvotes, hasUpvoted: data.hasUpvoted }
          : p
      )
    );
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim() || isPublishing) return;
    setIsPublishing(true);

    const tagsArray = newTagInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`));

    try {
      const res = await fetch('/api/community', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          content: newContent.trim(),
          category: newCategory,
          tags: tagsArray.length > 0 ? tagsArray : ['#mentora', '#discussion'],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Sign in required to publish a post.');

      if (data.post) setPosts((prev) => [data.post, ...prev]);
      setNewTitle('');
      setNewContent('');
      setNewTagInput('');
      setComposerExpanded(false);
      showToast('Your post has been saved and published to the community feed!');
    } catch (err: any) {
      showToast(err?.message || 'Unable to publish post.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleAddComment = async (postId: string) => {
    const text = commentDraft.trim();
    if (!text) return;

    const res = await fetch('/api/community', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'comment', postId, text }),
    }).catch(() => null);

    if (!res || !res.ok) {
      showToast('Please sign in to post a comment.');
      return;
    }

    const data = await res.json();
    setCommentDraft('');
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              commentsCount: data.commentsCount,
              comments: [...(p.comments || []), data.comment],
            }
          : p
      )
    );
  };

  const handleToggleCohort = async (cohortId: string, cohortName: string) => {
    const res = await fetch('/api/community', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'joinCohort', cohortId }),
    }).catch(() => null);

    if (!res || !res.ok) {
      showToast('Please sign in to join a study cohort.');
      return;
    }

    const data = await res.json();
    setCohorts((prev) =>
      prev.map((c) =>
        c.id === cohortId
          ? { ...c, joined: data.joined, memberCount: data.memberCount }
          : c
      )
    );
    showToast(
      data.joined
        ? `Joined "${cohortName}" study cohort!`
        : `Left "${cohortName}" study cohort.`
    );
  };

  const filteredPosts = posts.filter((p) => {
    if (activeFilter !== 'all' && p.category.toLowerCase() !== activeFilter.toLowerCase()) return false;
    const matchesSearch =
      p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesSearch;
  });

  const badgeIcons = [
    { icon: Crown, color: 'text-amber-400' },
    { icon: Medal, color: 'text-slate-300' },
    { icon: Award, color: 'text-amber-600' },
  ];

  return (
    <div
      id="community-page"
      className="min-h-screen flex"
      style={{ background: bgPage, fontFamily: 'var(--font-geist-sans), sans-serif' }}
    >
      <DashboardSidebar />

      <main className="flex-1 ml-[76px] lg:ml-[84px] min-h-screen overflow-y-auto px-4 sm:px-6 lg:px-10 py-8">
        <div className="max-w-6xl mx-auto space-y-8">

          {toastMessage && (
            <div className="p-4 rounded-2xl bg-orange-950/90 border border-orange-500/70 text-orange-200 text-sm font-medium shadow-2xl flex items-center justify-between">
              <span className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-orange-400 shrink-0" />
                <span>{toastMessage}</span>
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
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-orange-500/10 text-[#FF6B35] border border-orange-500/20">
                <Users className="w-3.5 h-3.5" />
                <span>PEER COHORTS & NETWORK</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight" style={{ color: textPrimary }}>
                Community & Squads
              </h1>
              <p className="text-sm max-w-2xl" style={{ color: textMuted }}>
                Connect with ambitious working professionals, ask tough architectural questions, and participate in peer review pods.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setComposerExpanded(!composerExpanded)}
                className="px-5 py-2.5 rounded-xl font-bold text-xs shadow-lg transition-all active:scale-95 flex items-center gap-2 bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white hover:brightness-110 shadow-orange-500/20 cursor-pointer"
              >
                <PenSquare className="w-3.5 h-3.5" />
                <span>Share with Community</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-6">
              {/* Interactive Post Composer */}
              <div
                className="p-5 rounded-2xl border shadow-sm transition-all"
                style={{ background: cardBg, borderColor: cardBorder }}
              >
                {!composerExpanded ? (
                  <div
                    onClick={() => setComposerExpanded(true)}
                    className="flex items-center gap-3 p-3 rounded-xl border cursor-pointer hover:border-orange-500/40 transition-colors"
                    style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder }}
                  >
                    <div className="w-8 h-8 rounded-full bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white text-xs font-bold flex items-center justify-center">
                      +
                    </div>
                    <span className="text-xs font-medium" style={{ color: textMuted }}>
                      Share an architectural challenge, question, or milestone with your cohort...
                    </span>
                  </div>
                ) : (
                  <form onSubmit={handleCreatePost} className="space-y-4">
                    <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
                      <span className="text-xs font-bold font-mono text-orange-500 uppercase tracking-wider">
                        Create New Discussion
                      </span>
                      <button
                        type="button"
                        onClick={() => setComposerExpanded(false)}
                        className="text-xs text-zinc-400 hover:text-zinc-200"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="space-y-3">
                      <input
                        type="text"
                        placeholder="Post title..."
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl text-xs font-semibold border outline-none focus:ring-2 focus:ring-orange-500/40"
                        style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
                        required
                      />

                      <textarea
                        rows={4}
                        placeholder="Provide details, code snippets, or context..."
                        value={newContent}
                        onChange={(e) => setNewContent(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl text-xs border outline-none focus:ring-2 focus:ring-orange-500/40"
                        style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
                        required
                      />

                      <div className="flex flex-col sm:flex-row gap-3">
                        <select
                          value={newCategory}
                          onChange={(e) => setNewCategory(e.target.value as any)}
                          className="px-3 py-2 rounded-xl text-xs border outline-none"
                          style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
                        >
                          <option value="Discussion">Discussion</option>
                          <option value="Question">Question</option>
                          <option value="Showcase">Showcase</option>
                          <option value="Milestone">Milestone</option>
                          <option value="Resource">Resource</option>
                        </select>

                        <input
                          type="text"
                          placeholder="Tags separated by commas (e.g. #kafka, #aws)"
                          value={newTagInput}
                          onChange={(e) => setNewTagInput(e.target.value)}
                          className="flex-1 px-3.5 py-2 rounded-xl text-xs border outline-none"
                          style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder, color: textPrimary }}
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-2">
                      <button
                        type="submit"
                        disabled={isPublishing}
                        className="px-6 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-[#FF6B35] to-[#E85D2C] text-white shadow-md hover:brightness-110 active:scale-95 disabled:opacity-50 cursor-pointer"
                      >
                        {isPublishing ? 'Publishing...' : 'Publish Post'}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Feed Filter Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                  {[
                    { id: 'all', label: 'All Feed' },
                    { id: 'discussion', label: 'Discussions' },
                    { id: 'question', label: 'Questions' },
                    { id: 'showcase', label: 'Showcases' },
                    { id: 'milestone', label: 'Milestones' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveFilter(tab.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                        activeFilter === tab.id
                          ? 'bg-[#FF6B35] text-white'
                          : isBright
                          ? 'bg-white text-zinc-600 border border-[#EAE0D5]'
                          : 'bg-[#18130e] text-zinc-400 border border-orange-950/60'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative min-w-[200px]">
                  <input
                    type="text"
                    placeholder="Search posts..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full px-3 py-1.5 pl-8 rounded-xl text-xs border outline-none"
                    style={{ background: cardBg, borderColor: cardBorder, color: textPrimary }}
                  />
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-orange-500" />
                </div>
              </div>

              {/* Posts Stream */}
              <div className="space-y-4">
                {loading && posts.length === 0 ? (
                  <div className="p-10 text-center text-xs font-mono" style={{ color: textMuted }}>
                    Loading community discussions from Firestore...
                  </div>
                ) : (
                  filteredPosts.map((post) => {
                    const commentsOpen = openCommentsPostId === post.id;
                    return (
                      <div
                        key={post.id}
                        className="p-5 sm:p-6 rounded-2xl border transition-all duration-200 hover:border-orange-500/40 space-y-3.5"
                        style={{ background: cardBg, borderColor: cardBorder }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center text-xs font-black text-white shadow-sm">
                              {post.author.avatar}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs sm:text-sm" style={{ color: textPrimary }}>
                                  {post.author.name}
                                </span>
                                {post.author.isCurrentUser && (
                                  <span className="text-[10px] bg-orange-500 text-white px-1.5 py-0.2 rounded font-bold">
                                    YOU
                                  </span>
                                )}
                                <span className="text-[10px] font-mono px-2 py-0.2 rounded-full bg-orange-500/10 text-orange-500 font-semibold border border-orange-500/20">
                                  {post.author.level}
                                </span>
                              </div>
                              <p className="text-[11px]" style={{ color: textMuted }}>
                                {post.author.role} • {post.createdAt}
                              </p>
                            </div>
                          </div>

                          <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full border bg-zinc-500/10 text-zinc-400 border-zinc-500/20">
                            {post.category}
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <h3 className="font-bold text-base leading-snug" style={{ color: textPrimary }}>
                            {post.title}
                          </h3>
                          <p className="text-xs leading-relaxed" style={{ color: textMuted }}>
                            {post.content}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          {post.tags.map((tag, i) => (
                            <span
                              key={i}
                              className="text-[11px] font-mono px-2 py-0.5 rounded border"
                              style={{
                                background: isBright ? '#FAF4EE' : '#140c07',
                                borderColor: cardBorder,
                                color: textMuted,
                              }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center gap-4 pt-3 border-t border-orange-500/10 text-xs">
                          <button
                            type="button"
                            onClick={() => handleUpvote(post.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold border transition-all active:scale-95 cursor-pointer ${
                              post.hasUpvoted
                                ? 'bg-orange-500 text-white border-orange-500'
                                : 'hover:bg-orange-500/10'
                            }`}
                            style={{
                              borderColor: post.hasUpvoted ? '#FF6B35' : cardBorder,
                              color: post.hasUpvoted ? '#FFFFFF' : textPrimary,
                            }}
                          >
                            <span>▲</span>
                            <span>{post.upvotes} Upvotes</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setOpenCommentsPostId(commentsOpen ? null : post.id)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold border transition-all hover:bg-orange-500/10 cursor-pointer"
                            style={{ borderColor: cardBorder, color: textMuted }}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>{post.commentsCount} Comments</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const link =
                                typeof window !== 'undefined' ? window.location.href : '';
                              if (link) navigator.clipboard?.writeText(link);
                              showToast(`Copied discussion link for "${post.title}"`);
                            }}
                            className="ml-auto text-xs font-semibold hover:text-[#FF6B35] transition-colors cursor-pointer"
                            style={{ color: textMuted }}
                          >
                            Share
                          </button>
                        </div>

                        {commentsOpen && (
                          <div className="pt-3 border-t border-orange-500/10 space-y-3">
                            {(post.comments || []).length === 0 ? (
                              <p className="text-xs" style={{ color: textMuted }}>
                                No comments yet. Start the discussion below.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {(post.comments || []).map((c) => (
                                  <div
                                    key={c.id}
                                    className="p-3 rounded-xl border text-xs flex gap-2.5"
                                    style={{
                                      background: isBright ? '#FAF4EE' : '#140c07',
                                      borderColor: cardBorder,
                                    }}
                                  >
                                    <div className="w-6 h-6 rounded-full bg-orange-500/20 text-orange-400 font-bold text-[10px] flex items-center justify-center shrink-0">
                                      {c.authorAvatar}
                                    </div>
                                    <div className="space-y-0.5 flex-1">
                                      <div className="flex items-center justify-between">
                                        <span className="font-bold" style={{ color: textPrimary }}>
                                          {c.authorName}
                                        </span>
                                        <span className="text-[10px]" style={{ color: textMuted }}>
                                          {c.createdAt}
                                        </span>
                                      </div>
                                      <p style={{ color: textMuted }}>{c.text}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={commentDraft}
                                onChange={(e) => setCommentDraft(e.target.value)}
                                placeholder="Write a comment..."
                                className="flex-1 px-3 py-2 rounded-xl text-xs border outline-none"
                                style={{
                                  background: isBright ? '#FAF4EE' : '#140c07',
                                  borderColor: cardBorder,
                                  color: textPrimary,
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => handleAddComment(post.id)}
                                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#FF6B35] text-white cursor-pointer"
                              >
                                Reply
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: Cohorts & Contributors */}
            <div className="space-y-6">
              <div
                className="p-5 rounded-2xl border space-y-4 shadow-sm"
                style={{ background: cardBg, borderColor: cardBorder }}
              >
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
                  <span className="text-xs font-bold font-mono text-orange-500 uppercase tracking-wider flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-orange-500" /> Active Study Cohorts
                  </span>
                  <span className="text-[10px] font-mono text-emerald-500 font-bold">LIVE</span>
                </div>

                <div className="space-y-3">
                  {cohorts.map((cohort) => (
                    <div
                      key={cohort.id}
                      className="p-3 rounded-xl border flex items-center justify-between gap-2 transition-all hover:border-orange-500/40"
                      style={{ background: isBright ? '#FAF4EE' : '#140c07', borderColor: cardBorder }}
                    >
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold truncate" style={{ color: textPrimary }}>{cohort.name}</h4>
                        <p className="text-[11px]" style={{ color: textMuted }}>{cohort.memberCount} members</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleCohort(cohort.id, cohort.name)}
                        className={`text-[10px] font-mono px-2.5 py-1 rounded-full font-bold cursor-pointer shrink-0 ${
                          cohort.joined
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : 'bg-orange-500/10 text-orange-500 hover:bg-orange-500 hover:text-white'
                        }`}
                      >
                        {cohort.joined ? 'Joined ✓' : 'Join →'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="p-5 rounded-2xl border space-y-4 shadow-sm"
                style={{ background: cardBg, borderColor: cardBorder }}
              >
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
                  <span className="text-xs font-bold font-mono text-orange-500 uppercase tracking-wider flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5 text-orange-500" /> Top Contributors
                  </span>
                  <Link href="/dashboard/leaderboard" className="text-[11px] text-orange-500 font-semibold hover:underline">
                    View All
                  </Link>
                </div>

                {topContributors.length === 0 ? (
                  <p className="text-xs" style={{ color: textMuted }}>
                    Complete quizzes and modules to rank among top community contributors.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {topContributors.map((user, idx) => {
                      const entry = badgeIcons[idx] || badgeIcons[2];
                      const BadgeIcon = entry.icon;
                      return (
                        <div key={user.rank} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2.5">
                            <BadgeIcon className={`w-4 h-4 ${entry.color}`} />
                            <div>
                              <p className="font-bold" style={{ color: textPrimary }}>{user.name}</p>
                              <p className="text-[10px]" style={{ color: textMuted }}>{user.role}</p>
                            </div>
                          </div>
                          <span className="font-mono font-bold text-orange-500">{user.xp}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                className="p-5 rounded-2xl border space-y-2"
                style={{
                  background: isBright ? '#FFF3EB' : 'rgba(255,107,53,0.06)',
                  borderColor: cardBorder,
                }}
              >
                <h4 className="text-xs font-bold text-[#FF6B35] uppercase font-mono tracking-wider">
                  Mentora Peer Principles
                </h4>
                <p className="text-[11px] leading-relaxed" style={{ color: textMuted }}>
                  Zero fluff, concrete production learnings, respectful code review, and verifiable solutions. No promotional spam.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
