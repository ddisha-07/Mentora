import { NextRequest, NextResponse } from 'next/server';
import { getDaleroPlayerHtml } from '@/lib/ai/youtubeService';
import { applyRateLimit } from '@/lib/security/rateLimit';

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export async function GET(req: NextRequest) {
  const limited = applyRateLimit(req, {
    key: 'youtube_player',
    limit: 60,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const rawId = (searchParams.get('id') || searchParams.get('v') || 'SqcY0GlETPk').trim();

  if (!YOUTUBE_ID_RE.test(rawId)) {
    return NextResponse.json(
      { error: 'Invalid YouTube video identifier.' },
      { status: 400 }
    );
  }

  const format = searchParams.get('format') === 'mp3' ? 'mp3' : 'mp4';
  const mode = searchParams.get('mode') || 'json';
  const safeEmbedUrl = `https://www.youtube-nocookie.com/embed/${rawId}?autoplay=0&rel=0&modestbranding=1`;

  if (mode === 'embed') {
    // Serve a strictly sandboxed iframe wrapper pointed only at youtube-nocookie.com
    // (never inject arbitrary third-party HTML onto Mentora's own origin).
    const safeHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>body,html{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden;}iframe{width:100%;height:100%;border:0;}</style>
</head>
<body>
  <iframe
    src="${safeEmbedUrl}"
    sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
    allowfullscreen
  ></iframe>
</body>
</html>`;
    return new NextResponse(safeHtml, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; frame-src https://www.youtube-nocookie.com https://www.youtube.com;",
      },
    });
  }

  const { html } = await getDaleroPlayerHtml(rawId, format);
  return NextResponse.json({
    videoId: rawId,
    format,
    hasDaleroHtml: Boolean(html && html.trim().length > 0),
    embedUrl: safeEmbedUrl,
  });
}
