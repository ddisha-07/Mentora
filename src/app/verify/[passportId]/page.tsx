'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Shield, CheckCircle2, AlertCircle } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import type { PassportPayload } from '@/app/api/passport/route';

export default function VerifyPassportPage() {
  const params = useParams();
  const { isBright } = useTheme();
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
    <div
      className={`min-h-screen px-4 py-16 flex items-center justify-center ${
        isBright ? 'bg-[#FAF4EE] text-[#1C1917]' : 'bg-[#080604] text-[#FFF8F0]'
      }`}
    >
      <div
        className={`w-full max-w-2xl rounded-3xl border p-8 space-y-6 shadow-2xl ${
          isBright
            ? 'border-[#FED7AA] bg-white'
            : 'border-orange-500/30 bg-[#120D09]'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b pb-4 ${
            isBright ? 'border-orange-200' : 'border-orange-500/20'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-orange-500" />
            <span className="font-mono text-xs font-bold tracking-wider text-orange-500">
              MENTORA SKILL PASSPORT VERIFICATION
            </span>
          </div>
          <Link href="/" className="text-xs font-semibold text-orange-500 hover:underline">
            Mentora Home →
          </Link>
        </div>

        {loading ? (
          <p className={`text-sm py-8 text-center ${isBright ? 'text-stone-500' : 'text-zinc-400'}`}>
            Verifying credential signature in Firestore...
          </p>
        ) : notFound || !passport ? (
          <div className="text-center space-y-3 py-6">
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
            <h1 className="text-xl font-bold">Credential Not Found</h1>
            <p className={`text-xs ${isBright ? 'text-stone-500' : 'text-zinc-400'}`}>
              No Mentora Skill Passport matches ID <code className="font-mono text-orange-500">{passportId}</code>.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className={`flex items-center gap-2 text-xs font-bold font-mono ${isBright ? 'text-emerald-700' : 'text-emerald-400'}`}>
              <CheckCircle2 className="w-4 h-4" />
              <span>VERIFIED ACTIVE CREDENTIAL · {passport.passportId}</span>
            </div>

            <div>
              <h1 className="text-2xl font-black">{passport.holderName}</h1>
              <p className="text-xs font-mono text-orange-500 mt-1">
                {passport.targetRole} · {passport.experienceLevel} Tier · Issued {passport.issuedOn}
              </p>
            </div>

            <div className="space-y-2">
              <h2 className={`text-xs font-mono uppercase tracking-wider ${isBright ? 'text-stone-500' : 'text-zinc-400'}`}>
                Verified Competencies ({passport.verifiedSkills.length})
              </h2>
              {passport.verifiedSkills.length === 0 ? (
                <p className={`text-xs ${isBright ? 'text-stone-500' : 'text-zinc-500'}`}>
                  No completed skill evaluations recorded yet.
                </p>
              ) : (
                passport.verifiedSkills.map((sk) => (
                  <div
                    key={sk.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between text-xs ${
                      isBright
                        ? 'border-[#FED7AA] bg-[#FFF8F0]'
                        : 'border-orange-500/20 bg-black/30'
                    }`}
                  >
                    <span className="font-semibold">{sk.name}</span>
                    <span className={`font-mono font-bold ${isBright ? 'text-emerald-700' : 'text-emerald-400'}`}>
                      {sk.score}% Passed
                    </span>
                  </div>
                ))
              )}
            </div>

            <p className={`text-[11px] font-mono break-all ${isBright ? 'text-stone-500' : 'text-zinc-500'}`}>
              SHA-256 Digest: {passport.signature}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
