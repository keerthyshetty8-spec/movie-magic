import { useState } from 'react';
import { ArrowLeft, ChevronRight, Lock, UserCheck, Shield, LogIn, UserPlus } from 'lucide-react';
import { MENU_CATEGORIES, type AppRoute } from '../lib/categories';
import { apiFetch, setAuthToken } from '../lib/api';
import type { UserProfile, UserRole } from '../types';

interface CategoryPageProps {
  categoryId: string;
  user: UserProfile | null;
  onNavigate: (route: AppRoute, param?: string) => void;
}

export function CategoryPage({ categoryId, user, onNavigate }: CategoryPageProps) {
  const category = MENU_CATEGORIES.find((c) => c.id === categoryId) || MENU_CATEGORIES[0];

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#A9A1B5]">
            <button type="button" onClick={() => onNavigate('home')} className="hover:text-[#F5F2FA]">
              Home
            </button>
            <ChevronRight className="w-3.5 h-3.5" />
            <span>Category {category.number}</span>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-[#D8B56A]">{category.title}</span>
          </nav>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            {category.number}. {category.title}
          </h1>
          <p className="text-sm text-[#A9A1B5]">{category.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-white/15 bg-[#120D20] text-[#F5F2FA] hover:border-[#8B5CF6]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </button>
      </div>

      {/* Category Switcher Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {MENU_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onNavigate('category', c.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              c.id === category.id
                ? 'bg-[#8B5CF6] text-[#F5F2FA]'
                : 'bg-[#120D20] border border-white/10 text-[#A9A1B5] hover:text-[#F5F2FA]'
            }`}
          >
            {c.number}. {c.title}
          </button>
        ))}
      </div>

      {/* Feature Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {category.features.map((feat) => {
          const currentRole = user?.role || 'customer';
          const accessible = feat.roles.includes(currentRole);

          return (
            <div
              key={feat.number}
              className="rounded-xl border border-white/10 bg-[#120D20] p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono-tabular text-[#D8B56A]">
                    Feature {String(feat.number).padStart(2, '0')}
                  </span>
                  <span className="text-[#A9A1B5]">
                    Roles: {feat.roles.join(' · ')}
                  </span>
                </div>
                <h2 className="font-display text-xl font-semibold text-[#F5F2FA]">
                  {feat.title}
                </h2>
                <p className="text-sm text-[#A9A1B5] leading-relaxed">{feat.description}</p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                {!accessible ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('auth')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-white/5 border border-white/15 text-[#D8B56A] hover:bg-white/10"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Sign in as {feat.roles.join('/')} to access</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate(feat.route)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] transition-colors"
                  >
                    <span>Open Module</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface AuthPageProps {
  user: UserProfile | null;
  onAuthSuccess: (user: UserProfile) => void;
  onLogout: () => void;
  onNavigate: (route: AppRoute) => void;
}

export function AuthPage({ user, onAuthSuccess, onLogout, onNavigate }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [accessibilityNeed, setAccessibilityNeed] = useState(user?.accessibilityNeed || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthSuccess(res.user);
        setNotice(`Signed in as ${res.user.name}.`);
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, phone }),
        });
        setAuthToken(res.token);
        onAuthSuccess(res.user);
        setNotice(`Account created and signed in as ${res.user.name}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (role: UserRole) => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setAuthToken(res.token);
      onAuthSuccess(res.user);
      setNotice(`Demo ${role} session active.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ phone: editPhone, accessibilityNeed }),
      });
      onAuthSuccess(res.user);
      setNotice('Profile preferences updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Account & Role Portal
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Secure server-hashed authentication with role-based access for Customer, Staff, and Admin.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="px-4 py-2 rounded-lg text-xs font-medium border border-white/15 bg-[#120D20] text-[#F5F2FA]"
        >
          Back to Home
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Login / Register or Active Profile */}
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#120D20] p-6 sm:p-8 space-y-6">
          {user ? (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs text-[#D8B56A] font-medium uppercase">Active Session</p>
                  <h2 className="font-display text-2xl font-bold text-[#F5F2FA] mt-0.5">{user.name}</h2>
                  <p className="text-sm text-[#A9A1B5]">{user.email}</p>
                </div>
                <span className="text-xs font-mono-tabular px-3 py-1 rounded-md bg-[#8B5CF6]/20 text-[#B56CFF] capitalize">
                  {user.role} {user.isDemo ? '· Demo' : ''}
                </span>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">
                    Phone Number (for SMS alerts when configured)
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="+1 (555) 000-0000"
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">
                    Accessibility Preference
                  </label>
                  <input
                    type="text"
                    value={accessibilityNeed}
                    onChange={(e) => setAccessibilityNeed(e.target.value)}
                    placeholder="e.g., Wheelchair Bay, Closed-Caption Headset, Step-Free Access"
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-60"
                  >
                    Save Profile Preferences
                  </button>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="px-4 py-2.5 rounded-lg text-xs font-medium border border-rose-500/40 text-rose-300 hover:bg-rose-500/10"
                  >
                    Sign Out
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#08070D] border border-white/10 w-fit">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium ${
                    mode === 'login' ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'text-[#A9A1B5]'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-medium ${
                    mode === 'register' ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'text-[#A9A1B5]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">Full Name</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Jordan Rivera"
                      className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">
                    Password {mode === 'register' ? '(min 8 characters)' : ''}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
                  />
                </div>

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">Phone (Optional)</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 123-4567"
                      className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-lg text-sm font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] transition-colors disabled:opacity-60"
                >
                  {loading ? 'Processing...' : mode === 'login' ? 'Sign In Securely' : 'Create Customer Account'}
                </button>
              </form>
            </>
          )}
        </div>

        {/* Right: Quick Demo Role Switcher */}
        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-xs text-[#D8B56A] font-medium">Demo Presentation Accounts</p>
            <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">
              Instant Role Switcher
            </h2>
            <p className="text-xs text-[#A9A1B5]">
              Evaluate Customer, Staff, and Admin modules using isolated demonstration records.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin('customer')}
              className="w-full text-left p-4 rounded-lg border border-white/10 bg-[#08070D] hover:border-[#8B5CF6] transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-[#F5F2FA] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#B56CFF]" />
                  <span>Demo Customer (Alex Mercer)</span>
                </p>
                <p className="text-xs text-[#A9A1B5] mt-0.5">
                  Book seats, order snacks, track delivery, request accessibility
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-[#A9A1B5] shrink-0" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin('staff')}
              className="w-full text-left p-4 rounded-lg border border-white/10 bg-[#08070D] hover:border-[#D8B56A] transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-[#F5F2FA] flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#D8B56A]" />
                  <span>Demo Theatre Staff (Maya Lin)</span>
                </p>
                <p className="text-xs text-[#A9A1B5] mt-0.5">
                  Scan Ticket/Snack QR, deliver seat orders, update seat cleaning/damage
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-[#A9A1B5] shrink-0" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin('admin')}
              className="w-full text-left p-4 rounded-lg border border-white/10 bg-[#08070D] hover:border-[#B56CFF] transition-colors flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold text-[#F5F2FA] flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#8B5CF6]" />
                  <span>Demo Cinema Admin (Julian Vance)</span>
                </p>
                <p className="text-xs text-[#A9A1B5] mt-0.5">
                  Manage movies, showtimes, snacks, revenue analytics & demo reset
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-[#A9A1B5] shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
