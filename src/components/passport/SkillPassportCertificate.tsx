'use client';

import React, { forwardRef } from 'react';
import type { PassportPayload } from '@/app/api/passport/route';

export interface SkillPassportData {
  credentialId: string;
  learnerName: string;
  goalTitle: string;
  xpEarned: number;
  streakDays: number;
  completedModules: number;
  totalModules: number;
  issuedAt: string;
  skills: string[];
  verifyBaseUrl?: string;
}

/**
 * Converts API PassportPayload telemetry into the exact A4 certificate data shape.
 */
export function buildSkillPassportPdfData(
  passport: PassportPayload,
  origin?: string
): SkillPassportData {
  const resolvedOrigin =
    origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://mentora.app');

  const skills =
    passport.verifiedSkills.length > 0
      ? passport.verifiedSkills.map((s) => s.name)
      : passport.domainProficiency.length > 0
      ? passport.domainProficiency.map((d) => d.domain)
      : ['Core Track Foundations'];

  return {
    credentialId: passport.passportId,
    learnerName: passport.holderName,
    goalTitle: passport.targetRole,
    xpEarned: Number(passport.totalXp || 0),
    streakDays: Number(passport.streakDays || 0),
    completedModules: Number(passport.completedModules || 0),
    totalModules: Math.max(0, Number(passport.totalModules || 0)),
    issuedAt: passport.issuedOn,
    skills,
    verifyBaseUrl: `${resolvedOrigin.replace(/\/$/, '')}/verify`,
  };
}

/**
 * Encodes a rendered HTMLCanvasElement into a standards-compliant 1-page
 * A4 Landscape (841.89 x 595.28 pt) PDF Blob using an embedded JPEG XObject.
 * Avoids jspdf/canvg/core-js bundler issues in Next.js Turbopack SSR.
 */
function buildA4LandscapePdfBlob(canvas: HTMLCanvasElement): Blob {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.98);
  const base64 = dataUrl.split(',')[1] || '';
  const binaryStr = atob(base64);
  const jpegBytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    jpegBytes[i] = binaryStr.charCodeAt(i);
  }

  // A4 Landscape dimensions in PostScript points (297mm x 210mm at 72 dpi)
  const pageWidthPt = 841.89;
  const pageHeightPt = 595.28;
  const contentStream = `q\n${pageWidthPt} 0 0 ${pageHeightPt} 0 0 cm\n/Im0 Do\nQ\n`;

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // object 0 is unused head of free list
  let byteLength = 0;

  const pushText = (text: string) => {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    byteLength += bytes.length;
  };
  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    byteLength += bytes.length;
  };

  pushText('%PDF-1.4\n');

  // 1: Catalog
  offsets.push(byteLength);
  pushText('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(byteLength);
  pushText('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets.push(byteLength);
  pushText(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt} ${pageHeightPt}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`
  );

  // 4: Page drawing commands
  offsets.push(byteLength);
  pushText(
    `4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  // 5: Embedded JPEG image XObject
  offsets.push(byteLength);
  pushText(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushText('\nendstream\nendobj\n');

  // Cross-reference table
  const xrefStart = byteLength;
  pushText(`xref\n0 ${offsets.length}\n`);
  pushText('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushText(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const output = new Uint8Array(byteLength);
  let pos = 0;
  for (const chunk of chunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }

  return new Blob([output], { type: 'application/pdf' });
}

/**
 * Captures the A4 landscape certificate node at 2x resolution and downloads a PDF.
 */
export async function exportSkillPassportPdf(
  element: HTMLElement,
  data: SkillPassportData
): Promise<void> {
  if (typeof window === 'undefined') return;

  const { default: html2canvas } = await import('html2canvas-pro');

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#09090b',
    logging: false,
    width: 1122,
    height: 793,
  });

  const pdfBlob = buildA4LandscapePdfBlob(canvas);
  const safeFileName = (data.goalTitle || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const filename = `Mentora-SkillPassport-${safeFileName || data.credentialId}.pdf`;

  const url = URL.createObjectURL(pdfBlob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface SkillPassportCertificateCardProps {
  data: SkillPassportData;
}

const sansFont =
  "'Inter', var(--font-geist-sans), -apple-system, BlinkMacSystemFont, sans-serif";
const monoFont =
  "'JetBrains Mono', var(--font-geist-mono), ui-monospace, SFMono-Regular, monospace";

/**
 * Exact A4 Landscape (1122 x 793) SkillPassport certificate layout styled with
 * explicit hex/rgba values for deterministic PDF rasterization.
 */
export const SkillPassportCertificateCard = forwardRef<
  HTMLDivElement,
  SkillPassportCertificateCardProps
>(function SkillPassportCertificateCard({ data }, ref) {
  const verifyUrl = `${data.verifyBaseUrl ?? 'https://mentora.app/verify'}/${data.credentialId}`;
  const completionPct =
    data.totalModules > 0
      ? Math.round((data.completedModules / data.totalModules) * 100)
      : 0;

  return (
    <div
      ref={ref}
      className="passport-card"
      style={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '1122px',
        height: '793px',
        overflow: 'hidden',
        borderRadius: '16px',
        border: '1px solid #27272a',
        padding: '56px 64px',
        boxSizing: 'border-box',
        background: 'linear-gradient(145deg, #111114 0%, #09090b 100%)',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
        fontFamily: sansFont,
        color: '#f4f4f5',
      }}
    >
      {/* Subtle 40px Grid Overlay */}
      <div
        style={{
          pointerEvents: 'none',
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Top Gradient Accent Bar */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '4px',
          background: 'linear-gradient(90deg, #3b82f6, #8b5cf6, #10b981)',
        }}
      />

      {/* Header */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              display: 'flex',
              height: '44px',
              width: '44px',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '10px',
              border: '1px solid #3f3f46',
              backgroundColor: '#18181b',
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              color: '#f4f4f5',
            }}
          >
            M.
          </div>
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: '18px',
                fontWeight: 600,
                letterSpacing: '0.04em',
                color: '#f4f4f5',
              }}
            >
              MENTORA
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.12em',
                color: '#a1a1aa',
              }}
            >
              Official SkillPassport Credential
            </p>
          </div>
        </div>

        <div
          style={{
            fontFamily: monoFont,
            borderRadius: '9999px',
            padding: '6px 14px',
            fontSize: '12px',
            letterSpacing: '0.06em',
            color: '#10b981',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
          }}
        >
          ● VERIFIED COMPLETION
        </div>
      </div>

      {/* Main Content */}
      <div style={{ position: 'relative', zIndex: 10, marginTop: '20px' }}>
        <div
          style={{
            marginBottom: '12px',
            fontSize: '12px',
            textTransform: 'uppercase',
            letterSpacing: '0.2em',
            color: '#a1a1aa',
          }}
        >
          This certifies that
        </div>
        <h1
          style={{
            margin: '0 0 12px 0',
            fontSize: '48px',
            lineHeight: 1.1,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: '#ffffff',
          }}
        >
          {data.learnerName || 'Learner Name'}
        </h1>
        <p
          style={{
            margin: '0 0 32px 0',
            maxWidth: '780px',
            fontSize: '18px',
            lineHeight: 1.55,
            color: '#d4d4d8',
          }}
        >
          has successfully completed the Mentora Learning Journey and mastered all required milestones for{' '}
          <strong style={{ fontWeight: 600, color: '#ffffff' }}>
            {data.goalTitle || 'Your Learning Goal'}
          </strong>
          , validated through{' '}
          <strong style={{ fontWeight: 600, color: '#ffffff' }}>
            Kai AI Assistant
          </strong>{' '}
          assessments and practical checkpoints.
        </p>

        {/* 4-Column Metrics Grid */}
        <div
          style={{
            marginBottom: '32px',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: '16px',
          }}
        >
          <div
            style={{
              borderRadius: '10px',
              border: '1px solid #27272a',
              padding: '16px 20px',
              backgroundColor: 'rgba(24, 24, 27, 0.7)',
            }}
          >
            <div
              style={{
                marginBottom: '6px',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#a1a1aa',
              }}
            >
              Total XP Earned
            </div>
            <div
              style={{
                fontFamily: monoFont,
                fontSize: '20px',
                fontWeight: 600,
                color: '#f4f4f5',
              }}
            >
              {data.xpEarned.toLocaleString()} XP
            </div>
          </div>

          <div
            style={{
              borderRadius: '10px',
              border: '1px solid #27272a',
              padding: '16px 20px',
              backgroundColor: 'rgba(24, 24, 27, 0.7)',
            }}
          >
            <div
              style={{
                marginBottom: '6px',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#a1a1aa',
              }}
            >
              Peak Learning Streak
            </div>
            <div
              style={{
                fontFamily: monoFont,
                fontSize: '20px',
                fontWeight: 600,
                color: '#f4f4f5',
              }}
            >
              {data.streakDays} Days
            </div>
          </div>

          <div
            style={{
              borderRadius: '10px',
              border: '1px solid #27272a',
              padding: '16px 20px',
              backgroundColor: 'rgba(24, 24, 27, 0.7)',
            }}
          >
            <div
              style={{
                marginBottom: '6px',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#a1a1aa',
              }}
            >
              Journey Progress
            </div>
            <div
              style={{
                fontFamily: monoFont,
                fontSize: '20px',
                fontWeight: 600,
                color: '#f4f4f5',
              }}
            >
              {completionPct}% ({data.completedModules}/{data.totalModules})
            </div>
          </div>

          <div
            style={{
              borderRadius: '10px',
              border: '1px solid #27272a',
              padding: '16px 20px',
              backgroundColor: 'rgba(24, 24, 27, 0.7)',
            }}
          >
            <div
              style={{
                marginBottom: '6px',
                fontSize: '11px',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#a1a1aa',
              }}
            >
              Date Issued
            </div>
            <div
              style={{
                fontFamily: monoFont,
                fontSize: '20px',
                fontWeight: 600,
                color: '#f4f4f5',
              }}
            >
              {data.issuedAt}
            </div>
          </div>
        </div>

        {/* Validated Competencies */}
        <div>
          <div
            style={{
              marginBottom: '10px',
              fontSize: '11px',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#a1a1aa',
            }}
          >
            Validated Competencies
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {data.skills.slice(0, 12).map((skill) => (
              <span
                key={skill}
                style={{
                  borderRadius: '6px',
                  border: '1px solid #3f3f46',
                  backgroundColor: '#18181b',
                  padding: '6px 14px',
                  fontSize: '13px',
                  color: '#e4e4e7',
                }}
              >
                {skill}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          borderTop: '1px solid #27272a',
          paddingTop: '24px',
        }}
      >
        <div>
          <div
            style={{
              marginBottom: '8px',
              height: '1px',
              width: '220px',
              backgroundColor: '#52525b',
            }}
          />
          <div
            style={{
              fontSize: '14px',
              fontWeight: 600,
              color: '#f4f4f5',
            }}
          >
            Kai AI &amp; Mentora Learning Engine
          </div>
          <div style={{ fontSize: '12px', color: '#a1a1aa' }}>
            Automated Competency Verification
          </div>
        </div>

        <div
          style={{
            fontFamily: monoFont,
            textAlign: 'right',
            fontSize: '12px',
            lineHeight: 1.6,
            color: '#a1a1aa',
          }}
        >
          <div>
            Credential ID:{' '}
            <span style={{ color: '#f4f4f5' }}>{data.credentialId}</span>
          </div>
          <div>
            Verify at:{' '}
            <span style={{ color: '#f4f4f5' }}>
              {verifyUrl.replace(/^https?:\/\//, '')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
});
