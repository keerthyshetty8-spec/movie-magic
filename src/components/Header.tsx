import { useState, useRef, useEffect } from 'react';
import {
  MoreVertical,
  Bell,
  User,
  LogOut,
  ChevronRight,
  Film,
  Compass,
  Ticket,
  Coffee,
  Shield,
  Cloud,
  Sparkles,
} from 'lucide-react';
import { MENU_CATEGORIES, type AppRoute } from '../lib/categories';
import type { UserProfile } from '../types';

interface HeaderProps {
  currentRoute: AppRoute;
  user: UserProfile | null;
  unreadNotifications: number;
  onNavigate: (route: AppRoute, param?: string) => void;
  onLogout: () => void;
}

const CATEGORY_ICONS = [Film, Compass, Ticket, Coffee, Bell, Shield, Cloud];

export function Header({
  currentRoute,
  user,
  unreadNotifications,
  onNavigate,
  onLogout,
}: HeaderProps) {
  const [threeDotOpen, setThreeDotOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setThreeDotOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setThreeDotOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const navItems: Array<{ label: string; route: AppRoute }> = [
    { label: 'Home', route: 'home' },
    { label: 'Movies', route: 'movies' },
    { label: 'Theatres', route: 'theatres' },
    { label: 'Snacks', route: 'snacks' },
    { label: 'My Bookings', route: 'bookings' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#08070D]/95">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single clean wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-display text-xl font-bold tracking-tight text-[#F5F2FA] hover:text-[#D8B56A] transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-[#8B5CF6] rounded"
        >
          <Sparkles className="w-5 h-5 text-[#D8B56A]" aria-hidden="true" />
          <span>Movie Magic</span>
        </button>

        {/* Zone 2: 5 concise single-line nav links */}
        <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => {
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-[#8B5CF6] ${
                  active
                    ? 'border-[#8B5CF6] text-[#F5F2FA]'
                    : 'border-transparent text-[#A9A1B5] hover:text-[#F5F2FA]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Account Action + Three-Dot Category Menu */}
        <div className="flex items-center gap-2.5 shrink-0">
          {user ? (
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setThreeDotOpen(false);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#120D20] border border-white/10 text-[#F5F2FA] hover:border-[#8B5CF6]/60 transition-colors whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5 text-[#D8B56A]" />
                <span className="max-w-[110px] truncate">{user.name.split(' ')[0]}</span>
                {unreadNotifications > 0 && (
                  <span className="font-mono-tabular text-[11px] text-[#B56CFF]">({unreadNotifications})</span>
                )}
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#120D20] border border-white/10 shadow-2xl p-2 z-50">
                  <div className="px-3 py-2 border-b border-white/10 mb-1">
                    <p className="text-sm font-semibold text-[#F5F2FA] truncate">{user.name}</p>
                    <p className="text-xs text-[#A9A1B5] truncate">{user.email}</p>
                    <p className="text-[11px] text-[#D8B56A] mt-0.5 capitalize">
                      {user.role} account {user.isDemo ? '· Demo' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('bookings');
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#F5F2FA] hover:bg-white/5 flex items-center justify-between"
                  >
                    <span>Booking History</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#A9A1B5]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('notifications');
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#F5F2FA] hover:bg-white/5 flex items-center justify-between"
                  >
                    <span>Notifications {unreadNotifications > 0 ? `(${unreadNotifications} unread)` : ''}</span>
                    <Bell className="w-3.5 h-3.5 text-[#A9A1B5]" />
                  </button>
                  {(user.role === 'staff' || user.role === 'admin') && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onNavigate('staff');
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#D8B56A] hover:bg-white/5 flex items-center justify-between"
                    >
                      <span>Staff Delivery Portal</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {user.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onNavigate('admin');
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#B56CFF] hover:bg-white/5 flex items-center justify-between"
                    >
                      <span>Admin Control Console</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('auth');
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs text-[#A9A1B5] hover:text-[#F5F2FA] hover:bg-white/5"
                  >
                    Profile & Switch Role
                  </button>
                  <div className="border-t border-white/10 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs text-rose-300 hover:bg-rose-500/10 flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}

          {/* Vertical Three-Dot Menu (⋮) */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Open platform categories menu"
              aria-expanded={threeDotOpen}
              onClick={() => {
                setThreeDotOpen((o) => !o);
                setProfileOpen(false);
              }}
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#120D20] text-[#F5F2FA] hover:border-[#D8B56A]/60 transition-colors focus-visible:outline-2 focus-visible:outline-[#8B5CF6]"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {threeDotOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-[min(360px,92vw)] rounded-xl bg-[#120D20] border border-white/15 shadow-2xl p-2 z-50"
              >
                <div className="px-3 py-2 border-b border-white/10 mb-1 flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-[#F5F2FA]">
                    Platform Categories
                  </span>
                  <span className="text-[11px] text-[#D8B56A]">7 Modules</span>
                </div>
                <div className="max-h-[70vh] overflow-y-auto divide-y divide-white/5">
                  {MENU_CATEGORIES.map((cat, idx) => {
                    const Icon = CATEGORY_ICONS[idx] || Film;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setThreeDotOpen(false);
                          onNavigate('category', cat.id);
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-white/5 transition-colors flex items-start gap-3 group"
                      >
                        <div className="mt-0.5 w-7 h-7 rounded-md bg-[#8B5CF6]/15 border border-[#8B5CF6]/30 flex items-center justify-center shrink-0 text-[#B56CFF]">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#F5F2FA] group-hover:text-[#D8B56A] transition-colors truncate">
                              {cat.number}. {cat.title}
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-[#A9A1B5] shrink-0" />
                          </div>
                          <p className="text-[11px] text-[#A9A1B5] line-clamp-1 mt-0.5">
                            {cat.features.length} features · {cat.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Mobile Sub-nav row (<768px) */}
      <div className="md:hidden border-t border-white/10 px-4 py-1.5 flex items-center gap-4 overflow-x-auto text-xs">
        {navItems.map((item) => (
          <button
            key={item.route}
            type="button"
            onClick={() => onNavigate(item.route)}
            className={`whitespace-nowrap py-1 ${
              currentRoute === item.route ? 'text-[#D8B56A] font-semibold' : 'text-[#A9A1B5]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </header>
  );
}
