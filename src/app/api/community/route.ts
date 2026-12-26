import { NextRequest, NextResponse } from 'next/server';
import { adminDb, FieldValue } from '@/utils/firebase/admin';
import { getAuthenticatedUser } from '@/lib/serverSession';
import { getOrSeedCollection, requireUser, serializeDoc } from '@/lib/firestore/backendHelpers';
import { mockCommunities } from '@/lib/admin/data/mockCommunity';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface CommunityComment {
  id: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

interface CommunityPostRecord {
  id: string;
  userId?: string;
  author: {
    name: string;
    role: string;
    avatar: string;
    level: string;
  };
  title: string;
  content: string;
  category: 'Question' | 'Showcase' | 'Discussion' | 'Resource' | 'Milestone';
  tags: string[];
  upvotes: number;
  upvotedBy: string[];
  commentsCount: number;
  comments: CommunityComment[];
  createdAt: string;
}

const DEFAULT_POSTS: CommunityPostRecord[] = [
  {
    id: 'p1',
    author: {
      name: 'Sarah Lin',
      role: 'Staff Backend Eng @ FinTech Cloud',
      avatar: 'SL',
      level: 'Lvl 8 Architect',
    },
    title: 'Architectural Postmortem: Surviving a 10x traffic surge on Kafka partition rebalancing',
    content:
      'During yesterday’s flash deployment, our consumer group rebalance caused a temporary throughput cliff. Here are the 3 config changes we made: switching to cooperative-sticky assignor, tuning max.poll.interval.ms, and decoupling consumer threads from message processors.',
    category: 'Showcase',
    tags: ['#distributed-systems', '#kafka', '#resilience'],
    upvotes: 84,
    upvotedBy: [],
    commentsCount: 2,
    comments: [
      {
        id: 'cm-1',
        authorName: 'Marcus Vance',
        authorAvatar: 'MV',
        text: 'CooperativeStickyAssignor saved us multiple times on high-partition consumer groups.',
        createdAt: '1 hour ago',
      },
      {
        id: 'cm-2',
        authorName: 'David Rossi',
        authorAvatar: 'DR',
        text: 'Did you also tune session.timeout.ms for rolling Kubernetes restarts?',
        createdAt: '40 mins ago',
      },
    ],
    createdAt: '2 hours ago',
  },
  {
    id: 'p2',
    author: {
      name: 'Marcus Vance',
      role: 'Tech Lead @ Distributed Labs',
      avatar: 'MV',
      level: 'Lvl 9 Grandmaster',
    },
    title: 'Why we transitioned from REST to gRPC for internal service communication: Latency & CPU benchmarks',
    content:
      'We benchmarked 100k req/sec between our authentication microservice and billing engine. Protobuf serialization cut payload sizes by 64% and decreased p99 latency from 42ms down to 8.4ms.',
    category: 'Discussion',
    tags: ['#grpc', '#performance', '#microservices'],
    upvotes: 112,
    upvotedBy: [],
    commentsCount: 1,
    comments: [
      {
        id: 'cm-3',
        authorName: 'Amina Traore',
        authorAvatar: 'AT',
        text: 'Using grpcurl + server reflection makes staging debugging noticeably smoother.',
        createdAt: '3 hours ago',
      },
    ],
    createdAt: '5 hours ago',
  },
  {
    id: 'p3',
    author: {
      name: 'David Rossi',
      role: 'Full Stack Dev @ NextGen SaaS',
      avatar: 'DR',
      level: 'Lvl 7 Achiever',
    },
    title: 'Milestone: Passed the Mentora System Architecture Lvl 7 Evaluation with 94%! Here is what surprised me',
    content:
      'The evaluation is strictly timed and requires designing for Byzantine faults and dual-write mitigations. Big thanks to the Mentora study cohort for the mock sessions!',
    category: 'Milestone',
    tags: ['#skill-passport', '#evaluation', '#milestone'],
    upvotes: 65,
    upvotedBy: [],
    commentsCount: 0,
    comments: [],
    createdAt: '1 day ago',
  },
  {
    id: 'p4',
    author: {
      name: 'Amina Traore',
      role: 'Platform Eng @ DataScale',
      avatar: 'AT',
      level: 'Lvl 6 Engineer',
    },
    title: 'Anyone deploying ArgoCD with multi-cluster ingress using Gateway API in Kubernetes 1.31?',
    content:
      'We are consolidating 3 regional EKS clusters under a single Gateway API topology. How are you handling cross-namespace secret references without compromising least-privilege policy?',
    category: 'Question',
    tags: ['#kubernetes', '#argocd', '#devops'],
    upvotes: 39,
    upvotedBy: [],
    commentsCount: 0,
    comments: [],
    createdAt: '1 day ago',
  },
];

export async function GET(request: NextRequest) {
  try {
    const sessionUser = await getAuthenticatedUser(request);
    const uid = sessionUser?.uid || null;

    const [rawPosts, cohorts, usersSnap] = await Promise.all([
      getOrSeedCollection<CommunityPostRecord>('community_posts', DEFAULT_POSTS),
      getOrSeedCollection<any>('communities', mockCommunities),
      adminDb
        .collection('users')
        .orderBy('totalPoints', 'desc')
        .limit(5)
        .get()
        .catch(() => null),
    ]);

    const posts = rawPosts
      .map((p: any) => {
        const upvotedBy = Array.isArray(p.upvotedBy) ? p.upvotedBy : [];
        const comments = Array.isArray(p.comments) ? p.comments : [];
        return {
          id: p.id,
          author: {
            ...(p.author || { name: 'Learner', role: 'Mentora Member', avatar: 'ML', level: 'Learner' }),
            isCurrentUser: Boolean(uid && p.userId === uid),
          },
          title: p.title,
          content: p.content,
          category: p.category || 'Discussion',
          tags: Array.isArray(p.tags) ? p.tags : [],
          upvotes: Number(p.upvotes) || 0,
          hasUpvoted: Boolean(uid && upvotedBy.includes(uid)),
          commentsCount: typeof p.commentsCount === 'number' ? p.commentsCount : comments.length,
          comments,
          createdAt: p.createdAtLabel || p.createdAt || 'Recently',
          createdAtTs: p.createdAtTs || 0,
        };
      })
      .sort((a, b) => (b.createdAtTs || 0) - (a.createdAtTs || 0));

    const formattedCohorts = cohorts.map((c: any) => {
      const members = Array.isArray(c.members) ? c.members : [];
      const joined = Boolean(uid && members.some((m: any) => m.id === uid || m.userId === uid));
      return {
        id: c.id,
        name: c.name,
        description: c.description || '',
        memberCount: members.length,
        joined,
        tag: c.visibility === 'Private' ? 'Private Cohort' : 'Open Track',
      };
    });

    const topContributors = (usersSnap?.docs || [])
      .map((d: any) => serializeDoc(d.id, d.data()))
      .filter((u: any) => (Number(u.totalPoints) || 0) > 0)
      .slice(0, 3)
      .map((u: any, idx: number) => ({
        rank: idx + 1,
        name: u.fullName || u.name || 'Learner',
        role: u.targetRole || u.experienceLevel || 'Member',
        xp: `${Number(u.totalPoints || 0).toLocaleString()} XP`,
      }));

    return NextResponse.json({
      authenticated: Boolean(uid),
      posts,
      cohorts: formattedCohorts,
      topContributors,
    });
  } catch (error: any) {
    console.error('GET /api/community error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to load community feed' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const content = String(body.content || '').trim();
    const category = ['Question', 'Showcase', 'Discussion', 'Resource', 'Milestone'].includes(
      body.category
    )
      ? body.category
      : 'Discussion';
    const tags = Array.isArray(body.tags)
      ? body.tags.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 6)
      : ['#mentora', '#discussion'];

    if (!title || !content) {
      return NextResponse.json({ error: 'Title and content are required.' }, { status: 400 });
    }

    const userDoc = await adminDb.collection('users').doc(auth.uid).get().catch(() => null);
    const userData = userDoc?.exists ? userDoc.data() : null;
    const authorName = String(
      userData?.fullName || userData?.name || auth.email?.split('@')[0] || 'Mentora Learner'
    );
    const initials = authorName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'ML';

    const docRef = adminDb.collection('community_posts').doc();
    const postRecord = {
      userId: auth.uid,
      author: {
        name: authorName,
        role: String(userData?.targetRole || 'Mentora Member'),
        avatar: initials,
        level: String(userData?.experienceLevel || 'Learner'),
      },
      title,
      content,
      category,
      tags,
      upvotes: 1,
      upvotedBy: [auth.uid],
      commentsCount: 0,
      comments: [],
      createdAtLabel: 'Just now',
      createdAtTs: Date.now(),
      createdAt: FieldValue.serverTimestamp(),
    };

    await docRef.set(postRecord);

    return NextResponse.json({
      success: true,
      post: {
        id: docRef.id,
        author: { ...postRecord.author, isCurrentUser: true },
        title,
        content,
        category,
        tags,
        upvotes: 1,
        hasUpvoted: true,
        commentsCount: 0,
        comments: [],
        createdAt: 'Just now',
      },
    });
  } catch (error: any) {
    console.error('POST /api/community error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to publish post' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireUser(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || '');

    if (action === 'upvote') {
      const postId = String(body.postId || '').trim();
      if (!postId) return NextResponse.json({ error: 'postId is required.' }, { status: 400 });

      const ref = adminDb.collection('community_posts').doc(postId);
      const outcome = await adminDb.runTransaction(async (tx: any) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const data = snap.data() as any;
        const upvotedBy: string[] = Array.isArray(data.upvotedBy) ? [...data.upvotedBy] : [];
        const exists = upvotedBy.includes(auth.uid);
        const nextBy = exists
          ? upvotedBy.filter((u) => u !== auth.uid)
          : [...upvotedBy, auth.uid];
        const nextUpvotes = Math.max(0, Number(data.upvotes || 0) + (exists ? -1 : 1));
        tx.update(ref, { upvotedBy: nextBy, upvotes: nextUpvotes });
        return { upvotes: nextUpvotes, hasUpvoted: !exists };
      });

      if (!outcome) return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
      return NextResponse.json({ success: true, ...outcome });
    }

    if (action === 'comment') {
      const postId = String(body.postId || '').trim();
      const text = String(body.text || '').trim();
      if (!postId || !text) {
        return NextResponse.json({ error: 'postId and text are required.' }, { status: 400 });
      }

      const [userDoc, postSnap] = await Promise.all([
        adminDb.collection('users').doc(auth.uid).get().catch(() => null),
        adminDb.collection('community_posts').doc(postId).get(),
      ]);
      if (!postSnap.exists) {
        return NextResponse.json({ error: 'Post not found.' }, { status: 404 });
      }

      const uData = userDoc?.exists ? userDoc.data() : null;
      const name = String(uData?.fullName || uData?.name || auth.email?.split('@')[0] || 'Learner');
      const avatar = name.slice(0, 2).toUpperCase();
      const newComment: CommunityComment = {
        id: `cm-${Date.now()}`,
        authorName: name,
        authorAvatar: avatar,
        text,
        createdAt: 'Just now',
      };

      const existingComments: CommunityComment[] = Array.isArray(postSnap.data()?.comments)
        ? postSnap.data()!.comments
        : [];
      const nextComments = [...existingComments, newComment];

      await adminDb.collection('community_posts').doc(postId).update({
        comments: nextComments,
        commentsCount: nextComments.length,
      });

      return NextResponse.json({
        success: true,
        comment: newComment,
        commentsCount: nextComments.length,
      });
    }

    if (action === 'joinCohort') {
      const cohortId = String(body.cohortId || '').trim();
      if (!cohortId) return NextResponse.json({ error: 'cohortId is required.' }, { status: 400 });

      const [userDoc, cohortSnap] = await Promise.all([
        adminDb.collection('users').doc(auth.uid).get().catch(() => null),
        adminDb.collection('communities').doc(cohortId).get(),
      ]);
      if (!cohortSnap.exists) {
        return NextResponse.json({ error: 'Cohort not found.' }, { status: 404 });
      }

      const uData = userDoc?.exists ? userDoc.data() : null;
      const name = String(uData?.fullName || uData?.name || auth.email?.split('@')[0] || 'Learner');
      const members: any[] = Array.isArray(cohortSnap.data()?.members)
        ? cohortSnap.data()!.members
        : [];
      const already = members.some((m) => m.id === auth.uid || m.userId === auth.uid);

      const nextMembers = already
        ? members.filter((m) => m.id !== auth.uid && m.userId !== auth.uid)
        : [...members, { id: auth.uid, userId: auth.uid, name, role: 'Member' }];

      await adminDb.collection('communities').doc(cohortId).update({ members: nextMembers });

      return NextResponse.json({
        success: true,
        joined: !already,
        memberCount: nextMembers.length,
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (error: any) {
    console.error('PATCH /api/community error:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to update community item' },
      { status: 500 }
    );
  }
}
