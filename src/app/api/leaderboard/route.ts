import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/utils/firebase/admin';
import { getAuthenticatedUser } from '@/lib/serverSession';

export async function GET(request: NextRequest) {
  try {
    const sessionUser = await getAuthenticatedUser(request);
    const currentUserId = sessionUser?.uid || null;

    let allUsers: any[] = [];
    try {
      const usersSnapshot = await adminDb
        .collection('users')
        .orderBy('totalPoints', 'desc')
        .limit(100)
        .get();
      if (!usersSnapshot.empty) {
        allUsers = usersSnapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
      }
    } catch {
      const snapshot = await adminDb.collection('users').limit(200).get();
      allUsers = snapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() }));
      allUsers.sort((a: any, b: any) => (b.totalPoints || 0) - (a.totalPoints || 0));
    }

    const activeUsers = allUsers.filter((u: any) => Number(u.totalPoints || 0) > 0);

    // Assign sequential ranks and badges (without leaking user emails)
    const leaderboard = activeUsers.map((entry: any, index: number) => {
      const rank = index + 1;
      const totalPoints = Number(entry.totalPoints || 0);
      let badge = 'Active Learner';
      if (rank === 1) badge = 'Grandmaster';
      else if (rank === 2) badge = 'Elite Scholar';
      else if (rank === 3) badge = 'High Achiever';
      else if (totalPoints >= 1000) badge = 'Master';
      else if (totalPoints >= 500) badge = 'Rising Star';

      return {
        rank,
        userId: entry.id,
        name: entry.fullName || entry.name || entry.email?.split('@')[0] || 'Anonymous',
        targetRole: entry.targetRole || entry.role || 'Professional Learner',
        experienceLevel: entry.experienceLevel || 'intermediate',
        totalPoints,
        activitiesCount: entry.activitiesCount || 0,
        badge,
        lastEarnedAt: entry.lastEarnedAt || null,
        isCurrentUser: currentUserId === entry.id,
      };
    });

    const currentUserRank = leaderboard.find((u: any) => u.isCurrentUser) || null;

    return NextResponse.json({
      leaderboard,
      totalParticipants: leaderboard.length,
      currentUserRank,
    });
  } catch (error) {
    console.error('Error fetching leaderboard:', error);
    return NextResponse.json(
      { error: 'Internal server error fetching leaderboard' },
      { status: 500 }
    );
  }
}
