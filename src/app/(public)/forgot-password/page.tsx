'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Mail, CheckCircle2 } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { requestPasswordReset } from '@/lib/auth/passwordResetClient';

function ForgotPasswordForm() {
  const searchParams = useSearchParams();
  const { isBright } = useTheme();
  const [email, setEmail] = useState('');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const prefill = searchParams?.get('email');
    if (prefill && !email) {
      setEmail(prefill);
    }
  }, [searchParams, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await requestPasswordReset(email);
      setSubmittedEmail(email.trim());
      setSent(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to send password reset email. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md space-y-6">
        {/* Header with Logo */}
        <div className="text-center space-y-3">
          <Link href="/" className="inline-block group mb-1">
            <Image
              src="/images/mentora-logo.png"
              alt="Mentora"
              width={160}
              height={90}
              className="h-14 w-auto mx-auto object-contain group-hover:scale-105 transition-transform duration-300"
              priority
            />
          </Link>
          <h1
            className={`text-2xl sm:text-3xl font-extrabold tracking-tight transition-colors ${
              isBright ? 'text-[#1C1917]' : 'text-white'
            }`}
          >
            {sent ? 'Check your inbox' : 'Forgot your password?'}
          </h1>
          <p
            className={`text-xs sm:text-sm transition-colors ${
              isBright ? 'text-[#57534E]' : 'text-zinc-400'
            }`}
          >
            {sent
              ? 'We dispatched your single-use account recovery link.'
              : "Enter the email linked to your Mentora account and we'll send a secure reset link."}
          </p>
        </div>

        {/* Card with subtle gradient border matching /login */}
        <div
          className={`p-[1px] rounded-3xl transition-all ${
            isBright
              ? 'bg-gradient-to-b from-orange-400/40 via-[#EAE0D5] to-transparent shadow-xl shadow-orange-950/5'
              : 'bg-gradient-to-b from-orange-500/40 via-amber-500/20 to-orange-950/60 shadow-2xl shadow-orange-950/50'
          }`}
        >
          <div
            className={`rounded-[23px] backdrop-blur-xl p-6 sm:p-8 space-y-5 border transition-colors ${
              isBright
                ? 'bg-white border-[#EAE0D5] shadow-sm'
                : 'bg-[#0d0906]/95 border-orange-950/50'
            }`}
          >
            {error && (
              <div
                className={`p-3.5 rounded-xl text-xs font-medium border leading-relaxed ${
                  isBright
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-rose-950/60 border-rose-800 text-rose-300'
                }`}
              >
                {error}
              </div>
            )}

            {sent ? (
              <div className="space-y-4 text-center py-1">
                <div className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center bg-emerald-500/15 border border-emerald-500/30 text-emerald-500">
                  <Mail className="w-6 h-6" />
                </div>

                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Reset link sent</span>
                  </div>
                  <p
                    className={`text-xs leading-relaxed ${
                      isBright ? 'text-[#57534E]' : 'text-zinc-300'
                    }`}
                  >
                    If an account exists for{' '}
                    <strong className={isBright ? 'text-[#EA580C]' : 'text-orange-400'}>
                      {submittedEmail}
                    </strong>
                    , check your inbox and spam folder for the reset link.
                  </p>
                </div>

                <div
                  className={`p-3 rounded-xl text-xs text-left border ${
                    isBright
                      ? 'bg-orange-50/70 border-orange-200/80 text-[#78716C]'
                      : 'bg-[#140e08] border-orange-900/40 text-zinc-400'
                  }`}
                >
                  <span className={isBright ? 'font-semibold text-[#EA580C]' : 'font-semibold text-orange-400'}>
                    Tip:{' '}
                  </span>
                  Signed up with Google? You can also click{' '}
                  <strong className={isBright ? 'text-[#1C1917]' : 'text-white'}>
                    Continue with Google
                  </strong>{' '}
                  on the Sign In page.
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <Link
                    href="/login"
                    style={isBright ? { color: '#ffffff' } : undefined}
                    className={`flex-1 py-3 px-4 rounded-xl font-bold text-xs font-mono uppercase tracking-wider text-center transition-all text-white ${
                      isBright
                        ? 'bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 shadow-lg shadow-orange-500/25'
                        : 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 hover:from-amber-300 hover:to-orange-400 shadow-lg shadow-orange-600/25 text-black'
                    }`}
                  >
                    Back to Sign In →
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setSent(false);
                      setError(null);
                    }}
                    className={`py-3 px-4 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      isBright
                        ? 'border-[#E3D4C5] text-[#1C1917] hover:bg-orange-50/50'
                        : 'border-orange-900/40 text-zinc-300 hover:bg-orange-950/30'
                    }`}
                  >
                    Try another email
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label
                    htmlFor="forgot-email"
                    className={`font-semibold block transition-colors ${
                      isBright ? 'text-[#1C1917]' : 'text-zinc-300'
                    }`}
                  >
                    Email address
                  </label>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className={`w-full px-3.5 py-2.5 rounded-xl border transition-colors focus:outline-none ${
                      isBright
                        ? 'bg-white border-[#E3D4C5] text-[#1C1917] placeholder-[#A8A29E] focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 shadow-2xs'
                        : 'bg-[#140e08] border-orange-900/40 text-white placeholder-zinc-500 focus:border-orange-500'
                    }`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  style={isBright ? { color: '#ffffff' } : undefined}
                  className={`w-full py-3.5 mt-1 rounded-xl font-bold text-xs font-mono uppercase tracking-wider active:scale-95 transition-all disabled:opacity-50 text-white cursor-pointer ${
                    isBright
                      ? 'bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 shadow-lg shadow-orange-500/30'
                      : 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 hover:from-amber-300 hover:to-orange-400 shadow-lg shadow-orange-600/30 text-black'
                  }`}
                >
                  {loading ? 'Sending Reset Link...' : 'Send Reset Link →'}
                </button>

                <div className="pt-2 flex items-center justify-between text-xs">
                  <Link
                    href="/login"
                    className={`inline-flex items-center gap-1.5 font-semibold hover:underline ${
                      isBright ? 'text-[#EA580C]' : 'text-orange-400'
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </Link>
                  <span className={isBright ? 'text-[#78716C]' : 'text-zinc-500'}>
                    Single-use · Expires in 1h
                  </span>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[80vh] flex items-center justify-center text-zinc-500 text-xs font-mono">
          Loading password recovery...
        </div>
      }
    >
      <ForgotPasswordForm />
    </Suspense>
  );
}
