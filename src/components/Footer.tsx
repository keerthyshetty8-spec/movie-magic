import type { AppRoute } from '../lib/categories';

interface FooterProps {
  demoModeActive: boolean;
  onNavigate: (route: AppRoute, param?: string) => void;
}

export function Footer({ demoModeActive, onNavigate }: FooterProps) {
  return (
    <footer className="border-t border-white/10 bg-[#08070D] mt-20">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-white/10">
          <div className="md:col-span-2 space-y-3">
            <p className="font-display text-lg font-bold text-[#F5F2FA]">Movie Magic</p>
            <p className="text-sm text-[#A9A1B5] max-w-md leading-relaxed">
              More Than Just A Booking — Cinematic film discovery, interactive 3D auditorium inspection,
              server-verified seating, and live in-seat culinary delivery.
            </p>
            <p className="text-xs text-[#D8B56A]">
              {demoModeActive
                ? 'Local SQLite Demo Mode Active · Zero API keys required · Fictional theatres & DEMO PAYMENT.'
                : 'Production Environment Active'}
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#F5F2FA]">Discover & Book</p>
            <ul className="space-y-2 text-xs text-[#A9A1B5]">
              <li>
                <button type="button" onClick={() => onNavigate('movies')} className="hover:text-[#F5F2FA]">
                  Movies & Showtimes
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('explorer')} className="hover:text-[#F5F2FA]">
                  3D Theatre Explorer
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('compare')} className="hover:text-[#F5F2FA]">
                  Theatre Price Comparison
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('predictor')} className="hover:text-[#F5F2FA]">
                  End-Time Predictor
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#F5F2FA]">Services & Operations</p>
            <ul className="space-y-2 text-xs text-[#A9A1B5]">
              <li>
                <button type="button" onClick={() => onNavigate('snacks')} className="hover:text-[#F5F2FA]">
                  In-Seat Snack Delivery
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('accessibility')} className="hover:text-[#F5F2FA]">
                  Accessibility Assistant
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('aws')} className="hover:text-[#F5F2FA]">
                  AWS & Integrations Status
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('auth')} className="hover:text-[#F5F2FA]">
                  Account & Role Portal
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#A9A1B5]">
          <p>© {new Date().getFullYear()} Movie Magic Cinema Platform. Demonstration build.</p>
          <p>Accessible contrast · Reduced motion supported · Server-validated bookings</p>
        </div>
      </div>
    </footer>
  );
}
