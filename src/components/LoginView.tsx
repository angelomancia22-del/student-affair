import { ShieldCheck, Lock, FileCheck2, Activity, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginView() {
  const { signIn, signingIn, authError } = useAuth();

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
                    PII isolation and confidential reporting options aligned with
                    educational data privacy standards.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Sign-In Column */}
            <div className="lg:col-span-5">
              <div className="bg-white/92 backdrop-blur-md border border-slate-200/80 rounded-xl p-6 sm:p-8 space-y-6">
                <div className="space-y-2">
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    Security Sign-In
                  </h2>
                  <p className="text-sm text-slate-600">
                    Authenticate with your verified account to start a monitored session.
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

                <button
                  type="button"
                  onClick={signIn}
                  disabled={signingIn}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {signingIn ? 'Verifying Credentials...' : 'Sign In with Verified Account'}
                </button>

                <div className="border-t border-slate-200 pt-5 space-y-2.5 text-xs text-slate-600">
                  <p className="font-medium text-slate-800">Session Security Policy</p>
                  <p>
                    Login and logout events are recorded with server timestamps, role
                    context, and device summaries for institutional compliance.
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
