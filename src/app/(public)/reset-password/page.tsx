'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Check, AlertCircle, Eye, EyeOff, Lock } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import { formatAuthError } from '@/utils/firebase/errors';

type ResetStatus = 'verifying' | 'ready' | 'success' | 'invalid';

function scorePassword(password: string): {
  score: number;
  label: string;
  barClass: string;
  textClass: string;
} {
  if (!password) {
    return {
      score: 0,
      label: 'Enter a password',
      barClass: 'bg-zinc-600',
      textClass: 'text-zinc-400',
    };
  }

  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) {
    return { score: 1, label: 'Too weak', barClass: 'bg-rose-500', textClass: 'text-rose-500' };
  }
  if (score === 2) {
    return { score: 2, label: 'Fair password', barClass: 'bg-amber-500', textClass: 'text-amber-500' };
  }
  if (score === 3) {
    return { score: 3, label: 'Good password', barClass: 'bg-amber-400', textClass: 'text-amber-400' };
  }
  return { score: 4, label: 'Strong password', barClass: 'bg-emerald-500', textClass: 'text-emerald-500' };
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const { isBright } = useTheme();

  const oobCode = searchParams?.get('oobCode') || '';
  const mode = searchParams?.get('mode') || 'resetPassword';

  const [status, setStatus] = useState<ResetStatus>('verifying');
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function verifyCode() {
      if (!oobCode || (mode && mode !== 'resetPassword')) {
        if (active) setStatus('invalid');
        return;
      }

      try {
        const { verifyPasswordResetCode } = await import('firebase/auth');
        const { auth } = await import('@/utils/firebase/client');
        const accountEmail = await verifyPasswordResetCode(auth, oobCode);
        if (!active) return;
        setVerifiedEmail(accountEmail);
        setStatus('ready');
      } catch (err: any) {
        console.warn('Password reset code verification failed:', err?.code || err?.message);
        if (active) setStatus('invalid');
      }
    }

    verifyCode();
    return () => {
      active = false;
    };
  }, [oobCode, mode]);

  const strength = scorePassword(newPassword);
  const passwordsMatch = Boolean(confirmPassword) && newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-enter both fields.');
      return;
    }

    setSubmitting(true);
    try {
      const { confirmPasswordReset } = await import('firebase/auth');
      const { auth } = await import('@/utils/firebase/client');
      await confirmPasswordReset(auth, oobCode, newPassword);
      setStatus('success');
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
        setStatus('invalid');
        return;
      }
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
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
            {status === 'success'
              ? 'Password updated!'
              : status === 'invalid'
              ? 'Link expired or invalid'
              : 'Create a new password'}
          </h1>
          <p
            className={`text-xs sm:text-sm transition-colors ${
              isBright ? 'text-[#57534E]' : 'text-zinc-400'
            }`}
          >
            {status === 'ready' && verifiedEmail ? (
              <>
                Verified account:{' '}
                <strong className={isBright ? 'text-[#EA580C] font-mono' : 'text-orange-400 font-mono'}>
                  {verifiedEmail}
                </strong>
              </>
            ) : status === 'verifying' ? (
              'Validating your secure password reset link...'
            ) : status === 'success' ? (
              'You can now sign in with your new credentials.'
            ) : (
              'For your security, reset links are single-use and expire after 60 minutes.'
            )}
          </p>
        </div>

        {/* Gradient Card Shell */}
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
            {status === 'verifying' && (
              <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs">
                <div className="w-8 h-8 rounded-full border-2 border-orange-500/30 border-t-orange-500 animate-spin" />
                <span className={isBright ? 'text-[#57534E]' : 'text-zinc-400'}>
                  Verifying reset token...
                </span>
              </div>
            )}

            {status === 'invalid' && (
              <div className="space-y-4 text-center py-2">
                <div className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center bg-rose-500/15 border border-rose-500/30 text-rose-500">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className={`text-base font-bold ${isBright ? 'text-[#1C1917]' : 'text-white'}`}>
                    Reset link expired or already used
                  </h2>
                  <p className={`text-xs leading-relaxed ${isBright ? 'text-[#57534E]' : 'text-zinc-400'}`}>
                    Request a fresh password reset link below to choose a new password.
                  </p>
                </div>
                <div className="flex flex-col gap-2 pt-1">
                  <Link
                    href="/forgot-password"
                    style={isBright ? { color: '#ffffff' } : undefined}
                    className={`w-full py-3 rounded-xl font-bold text-xs font-mono uppercase tracking-wider text-center transition-all text-white ${
                      isBright
                        ? 'bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 shadow-lg shadow-orange-500/25'
                        : 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 hover:from-amber-300 hover:to-orange-400 shadow-lg shadow-orange-600/25 text-black'
                    }`}
                  >
                    Request New Reset Link →
                  </Link>
                  <Link
                    href="/login"
                    className={`text-xs font-semibold hover:underline pt-1 ${
                      isBright ? 'text-[#EA580C]' : 'text-orange-400'
                    }`}
                  >
                    ← Back to Sign In
                  </Link>
                </div>
              </div>
            )}

            {status === 'success' && (
              <div className="space-y-4 text-center py-2">
                <div className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center bg-emerald-500/15 border border-emerald-500/30 text-emerald-500">
                  <Check className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className={`text-base font-bold ${isBright ? 'text-[#1C1917]' : 'text-white'}`}>
                    Your password has been reset
                  </h2>
                  <p className={`text-xs leading-relaxed ${isBright ? 'text-[#57534E]' : 'text-zinc-400'}`}>
                    Your Mentora account is secured with your new password. Sign in to resume your learning roadmap.
                  </p>
                </div>
                <Link
                  href="/login"
                  style={isBright ? { color: '#ffffff' } : undefined}
                  className={`block w-full py-3.5 rounded-xl font-bold text-xs font-mono uppercase tracking-wider text-center transition-all text-white ${
                    isBright
                      ? 'bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 shadow-lg shadow-orange-500/25'
                      : 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 hover:from-amber-300 hover:to-orange-400 shadow-lg shadow-orange-600/25 text-black'
                  }`}
                >
                  Continue to Sign In →
                </Link>
              </div>
            )}

            {status === 'ready' && (
              <>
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

                <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="new-password"
                        className={`font-semibold flex items-center gap-1.5 ${
                          isBright ? 'text-[#1C1917]' : 'text-zinc-300'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5 text-orange-500" />
                        <span>New Password</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className={`inline-flex items-center gap-1 font-semibold cursor-pointer ${
                          isBright ? 'text-[#EA580C]' : 'text-orange-400'
                        }`}
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{showPassword ? 'Hide' : 'Show'}</span>
                      </button>
                    </div>
                    <input
                      id="new-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className={`w-full px-3.5 py-2.5 rounded-xl border transition-colors focus:outline-none ${
                        isBright
                          ? 'bg-white border-[#E3D4C5] text-[#1C1917] placeholder-[#A8A29E] focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 shadow-2xs'
                          : 'bg-[#140e08] border-orange-900/40 text-white placeholder-zinc-500 focus:border-orange-500'
                      }`}
                    />
                    <div className="grid grid-cols-4 gap-1.5 pt-1">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1.5 rounded-full transition-colors ${
                            step <= strength.score
                              ? strength.barClass
                              : isBright
                              ? 'bg-stone-200'
                              : 'bg-zinc-800'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <span className={`font-semibold ${strength.textClass}`}>{strength.label}</span>
                      <span className={isBright ? 'text-[#78716C]' : 'text-zinc-500'}>
                        Min 8 chars recommended
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="confirm-password"
                      className={`font-semibold block ${
                        isBright ? 'text-[#1C1917]' : 'text-zinc-300'
                      }`}
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      className={`w-full px-3.5 py-2.5 rounded-xl border transition-colors focus:outline-none ${
                        isBright
                          ? 'bg-white border-[#E3D4C5] text-[#1C1917] placeholder-[#A8A29E] focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 shadow-2xs'
                          : 'bg-[#140e08] border-orange-900/40 text-white placeholder-zinc-500 focus:border-orange-500'
                      }`}
                    />
                    {confirmPassword && (
                      <p
                        className={`text-xs font-medium ${
                          passwordsMatch ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {passwordsMatch ? '✓ Passwords match' : '✕ Passwords do not match'}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !passwordsMatch}
                    style={isBright ? { color: '#ffffff' } : undefined}
                    className={`w-full py-3.5 mt-1 rounded-xl font-bold text-xs font-mono uppercase tracking-wider active:scale-95 transition-all disabled:opacity-50 text-white cursor-pointer ${
                      isBright
                        ? 'bg-gradient-to-r from-orange-500 via-orange-600 to-amber-500 hover:from-orange-600 hover:to-amber-600 shadow-lg shadow-orange-500/30'
                        : 'bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 hover:from-amber-300 hover:to-orange-400 shadow-lg shadow-orange-600/30 text-black'
                    }`}
                  >
                    {submitting ? 'Updating Password...' : 'Update Password →'}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[80vh] flex items-center justify-center text-zinc-500 text-xs font-mono">
          Verifying reset link...
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
