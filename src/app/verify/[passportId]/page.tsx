'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Shield, CheckCircle2, AlertCircle } from 'lucide-react';
import type { PassportPayload } from '@/app/api/passport/route';

export default function VerifyPassportPage() {
  const params = useParams();
  const passportId = String(params?.passportId || '');
  const [passport, setPassport] = useState<PassportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!passportId) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    fetch(`/api/passport?passportId=${encodeURIComponent(passportId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.found && data?.passport) {
          setPassport(data.passport);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [passportId]);

  return (
    <div className="min-h-screen bg-[#080604] text-[#FFF8F0] px-4 py-16 flex items-center justify-center">
      <div className="w-full max-w-2xl rounded-3xl border border-orange-500/30 bg-[#120D09] p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-orange-500/20 pb-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-orange-500" />
            <span className="font-mono text-xs font-bold tracking-wider text-orange-400">
              MENTORA SKILL PASSPORT VERIFICATION
            </span>
          </div>
          <Link href="/" className="text-xs font-semibold text-orange-400 hover:underline">
            Mentora Home →
          </Link>
        </div>

        {loading ? (
          <p className="text-sm text-zinc-400 py-8 text-center">
            Verifying credential signature in Firestore...
          </p>
        ) : notFound || !passport ? (
          <div className="text-center space-y-3 py-6">
            <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
            <h1 className="text-xl font-bold">Credential Not Found</h1>
            <p className="text-xs text-zinc-400">
              No Mentora Skill Passport matches ID <code className="font-mono text-orange-400">{passportId}</code>.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold font-mono">
              <CheckCircle2 className="w-4 h-4" />
              <span>VERIFIED ACTIVE CREDENTIAL · {passport.passportId}</span>
            </div>

            <div>
              <h1 className="text-2xl font-black">{passport.holderName}</h1>
              <p className="text-xs font-mono text-orange-400 mt-1">
                {passport.targetRole} · {passport.experienceLevel} Tier · Issued {passport.issuedOn}
              </p>
            </div>

            <div className="space-y-2">
              <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                Verified Competencies ({passport.verifiedSkills.length})
              </h2>
              {passport.verifiedSkills.length === 0 ? (
                <p className="text-xs text-zinc-500">No completed skill evaluations recorded yet.</p>
              ) : (
                passport.verifiedSkills.map((sk) => (
                  <div
                    key={sk.id}
                    className="p-3.5 rounded-xl border border-orange-500/20 bg-black/30 flex items-center justify-between text-xs"
                  >
                    <span className="font-semibold">{sk.name}</span>
                    <span className="font-mono font-bold text-emerald-400">{sk.score}% Passed</span>
                  </div>
                ))
              )}
            </div>

            <p className="text-[11px] font-mono text-zinc-500 break-all">
              SHA-256 Digest: {passport.signature}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
