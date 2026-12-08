import React, { useEffect, useState } from 'react';
import {
  Activity,
  FileCheck2,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

type AuthMode = 'login' | 'register' | 'bootstrap';

export function LoginView() {
  const {
    bootstrapStatus,
    signIn,
    register,
    bootstrapAdmin,
    signingIn,
    authError,
    clearAuthError,
  } = useAuth();

  const needsBootstrap =
    !bootstrapStatus.adminClaimed && !bootstrapStatus.envPasscodeConfigured;

  const [mode, setMode] = useState<AuthMode>(needsBootstrap ? 'bootstrap' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('');

  useEffect(() => {
    if (needsBootstrap) {
      setMode('bootstrap');
    } else if (mode === 'bootstrap') {
      setMode('login');
    }
  }, [needsBootstrap, mode]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    clearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'bootstrap') {
      await bootstrapAdmin(
        email,
        password,
        department || 'System Governance',
      );
    } else if (mode === 'register') {
      await register(email, password, department || 'General Student Body');
    } else {
      await signIn(email, password);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col">
      {/* Minimal Single-Row Header */}
      <header className="w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Student Affairs &amp; Services Portal
          </span>
          <span className="text-xs text-slate-600 hidden sm:inline whitespace-nowrap">
            ISO 10002:2018 · Data Privacy Compliance
          </span>
        </div>
      </header>

      {/* Main Responsive Grid */}
      <main className="flex-1 flex items-center">
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left Overview Column */}
            <div className="lg:col-span-7 space-y-8">
              <div className="space-y-4 max-w-2xl bg-white/85 backdrop-blur-md border border-slate-200/80 rounded-xl p-6 sm:p-8">
                <p className="text-xs font-semibold text-blue-700 tracking-wide">
                  Institutional Grievance &amp; Services Governance
                </p>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                  Transparent Concern Tracking &amp; Audited Service Management
                </h1>
                <p className="text-base sm:text-lg text-slate-700 leading-relaxed">
                  A centralized platform for submitting student concerns, monitoring
                  resolution progress, enforcing role-based access permissions, and
                  recording every system action in an immutable compliance trail.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                    <Lock className="w-4 h-4" />
                  </div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Role-Based Access Control
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Granular permissions across Student, Faculty Reviewer, Student Affairs
                    Officer, Auditor, and Administrator roles.
                  </p>
                </div>

                <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                    <FileCheck2 className="w-4 h-4" />
                  </div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Immutable Audit Trail
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Every authentication, permission edit, and case status transition is
                    timestamped and permanently archived for traceability.
                  </p>
                </div>

                <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                    <Activity className="w-4 h-4" />
                  </div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Real-Time Activity Monitoring
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Live analytics, category distribution trends, and active session
                    oversight across desktop and mobile viewports.
                  </p>
                </div>

                <div className="bg-white/90 backdrop-blur-md border border-slate-200/80 rounded-xl p-5 space-y-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Privacy-Protected Records
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Confidential reporting options and strict server-side permission checks
                    aligned with educational data privacy standards.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Sign-In / Registration / First-Run Admin Claim Column */}
            <div className="lg:col-span-5">
              <div className="bg-white/92 backdrop-blur-md border border-slate-200/80 rounded-xl p-6 sm:p-8 space-y-5">
                {/* Mode Segmented Switcher */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {needsBootstrap && (
                    <button
                      type="button"
                      onClick={() => switchMode('bootstrap')}
                      className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        mode === 'bootstrap'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Admin Setup
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Register
                  </button>
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    {mode === 'bootstrap'
                      ? 'First-Run Administrator Setup'
                      : mode === 'register'
                        ? 'Create Student Account'
                        : 'Security Sign-In'}
                  </h2>
                  <p className="text-sm text-slate-600">
                    {mode === 'bootstrap'
                      ? 'Claim the initial System Administrator account to configure RBAC roles and permissions.'
                      : mode === 'register'
                        ? 'Register an account to submit concerns and track case progress.'
                        : 'Authenticate to begin a monitored, audited session.'}
                  </p>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                  >
                    {authError}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Institutional Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="account@campus.edu"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      {mode === 'login' && bootstrapStatus.envPasscodeConfigured
                        ? 'Password or Admin Passcode'
                        : 'Password (min. 8 characters)'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={mode === 'login' ? 1 : 8}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter credentials"
                      className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  {mode !== 'login' && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        Department / Unit
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder={
                          mode === 'bootstrap'
                            ? 'System Governance'
                            : 'e.g. Information Systems / Student Body'
                        }
                        className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={signingIn}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {mode === 'bootstrap' ? (
                      <KeyRound className="w-4 h-4" />
                    ) : mode === 'register' ? (
                      <UserPlus className="w-4 h-4" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                    {signingIn
                      ? 'Authenticating...'
                      : mode === 'bootstrap'
                        ? 'Claim Administrator Account'
                        : mode === 'register'
                          ? 'Register & Sign In'
                          : 'Sign In'}
                  </button>
                </form>

                <div className="border-t border-slate-200 pt-4 space-y-1.5 text-xs text-slate-600">
                  <p className="font-medium text-slate-800">Session Security Policy</p>
                  <p>
                    All login, logout, and role changes are recorded with server
                    timestamps and cryptographic session tokens held strictly in memory.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
