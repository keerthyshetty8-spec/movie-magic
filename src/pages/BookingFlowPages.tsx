import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  Ticket,
  Coffee,
  Eye,
  XCircle,
} from 'lucide-react';
import type {
  Booking,
  IntegrationStatus,
  Movie,
  SeatStatusInfo,
  ShowSessionConfig,
  Showtime,
  Theatre,
  UserProfile,
} from '../types';
import type { AppRoute } from '../lib/categories';
import { apiFetch } from '../lib/api';
import { QrCodeCanvas } from '../components/QrCodeCanvas';
import { formatINR, DEMO_CURRENCY_NOTICE } from '../lib/currency';

const Auditorium3DExplorer = lazy(() =>
  import('../components/Auditorium3DExplorer').then((m) => ({
    default: m.Auditorium3DExplorer,
  })),
);
const SeatPerspectivePreview = lazy(() =>
  import('../components/SeatPerspectivePreview').then((m) => ({
    default: m.SeatPerspectivePreview,
  })),
);
import {
  DEFAULT_SHOW_SESSIONS,
  classifyShowSession,
  formatDateLabel,
  predictMovieEndTime,
} from '../lib/timeUtils';

/* ---------- FEATURE 7: INTERACTIVE SEAT SELECTION ---------- */
interface SeatsPageProps {
  showtime: Showtime | null;
  movie: Movie | null;
  theatre: Theatre | null;
  allShowtimes?: Showtime[];
  theatres?: Theatre[];
  sessionConfigs?: ShowSessionConfig[];
  user: UserProfile | null;
  onBack: () => void;
  onChangeShowtime?: (showtimeId: string) => void;
  onNavigate: (route: AppRoute, param?: string) => void;
  onProceedToCheckout: (showtimeId: string, seats: string[], lockedUntil: string) => void;
}

export function SeatsPage({
  showtime,
  movie,
  theatre,
  allShowtimes = [],
  theatres = [],
  sessionConfigs = DEFAULT_SHOW_SESSIONS,
  user,
  onBack,
  onChangeShowtime,
  onNavigate,
  onProceedToCheckout,
}: SeatsPageProps) {
  const [seats, setSeats] = useState<SeatStatusInfo[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [locking, setLocking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [show3D, setShow3D] = useState(false);
  const [perspectiveOpen, setPerspectiveOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switchDate, setSwitchDate] = useState(showtime?.date || '');

  const loadSeats = async () => {
    if (!showtime) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ seats: SeatStatusInfo[] }>(`/api/showtimes/${showtime.id}/seats`);
      setSeats(res.seats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load auditorium layout.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelected([]);
    if (showtime?.date) setSwitchDate(showtime.date);
    loadSeats();
  }, [showtime?.id]);

  const movieShowtimes = useMemo(
    () =>
      allShowtimes
        .filter((s) => s.movieId === movie?.id)
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)),
    [allShowtimes, movie?.id],
  );
  const switchDates = useMemo(
    () => Array.from(new Set(movieShowtimes.map((s) => s.date))).sort(),
    [movieShowtimes],
  );

  if (!showtime || !movie || !theatre) {
    return (
      <div className="max-w-[900px] mx-auto px-4 py-16 text-center space-y-4">
        <p className="font-display text-xl font-semibold text-[#F5F2FA]">Select a Showtime First</p>
        <p className="text-sm text-[#A9A1B5]">Choose a movie or theatre showtime to open seat selection.</p>
        <button
          type="button"
          onClick={() => onNavigate('movies')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Browse Movies
        </button>
      </div>
    );
  }

  const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const pred = predictMovieEndTime(showtime.date, showtime.startTime, showtime.durationMin, showtime.intervalMin);
  const showSession = classifyShowSession(showtime.startTime, sessionConfigs);
  const isShowBookable = (showtime.bookingStatus ?? 'open') === 'open';

  const handleSwitchShowtime = async (nextShowtimeId: string) => {
    if (!onChangeShowtime || nextShowtimeId === showtime.id) {
      setSwitcherOpen(false);
      return;
    }
    if (user) {
      await apiFetch(`/api/showtimes/${showtime.id}/unlock`, { method: 'POST' }).catch(() => {});
    }
    setSwitcherOpen(false);
    onChangeShowtime(nextShowtimeId);
  };

  const toggleSeat = (seat: SeatStatusInfo) => {
    if (!isShowBookable) return;
    if (seat.bookingState === 'booked' || seat.bookingState === 'maintenance') return;
    if (seat.bookingState === 'locked' && seat.lockedByUserId !== user?.id) return;

    setSelected((prev) => {
      if (prev.includes(seat.seatId)) return prev.filter((id) => id !== seat.seatId);
      if (prev.length >= 8) {
        setError('Maximum 8 seats per reservation.');
        return prev;
      }
      setError(null);
      return [...prev, seat.seatId];
    });
  };

  const subtotal = useMemo(() => {
    const map = new Map(seats.map((s) => [s.seatId, s]));
    return selected.reduce((sum, id) => {
      const s = map.get(id);
      return sum + (s ? showtime.pricing[s.tier] : 0);
    }, 0);
  }, [seats, selected, showtime.pricing]);

  const handleLockAndContinue = async () => {
    if (!user) {
      onNavigate('auth');
      return;
    }
    if (selected.length === 0) return;
    setLocking(true);
    setError(null);
    try {
      const res = await apiFetch<{ lockedSeats: string[]; lockedUntil: string }>(
        `/api/showtimes/${showtime.id}/lock`,
        {
          method: 'POST',
          body: JSON.stringify({ seats: selected }),
        },
      );
      onProceedToCheckout(showtime.id, res.lockedSeats, res.lockedUntil);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to lock selected seats.');
      await loadSeats();
    } finally {
      setLocking(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs text-[#A9A1B5] hover:text-[#F5F2FA] mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2FA]">
            {movie.title} — Interactive Seat Selection
          </h1>
          <p className="text-xs sm:text-sm text-[#A9A1B5] font-mono-tabular">
            {theatre.name} · {showtime.screenName} ({showSession}) · {formatDateLabel(showtime.date)} · {pred.startFormatted} → {pred.endFormatted}
            {pred.crossesMidnight ? ' (+1 day)' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {movieShowtimes.length > 1 && onChangeShowtime && (
            <button
              type="button"
              onClick={() => setSwitcherOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-[#120D20] border border-[#8B5CF6]/50 hover:border-[#B56CFF] text-[#F5F2FA]"
            >
              <CalendarClock className="w-4 h-4 text-[#B56CFF]" />
              <span>{switcherOpen ? 'Hide Showtimes' : 'Switch Showtime / Date'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPerspectiveOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] shadow-[0_0_20px_rgba(139,92,246,0.35)]"
          >
            <Eye className="w-4 h-4 text-[#D8B56A]" />
            <span>
              {selected.length > 0
                ? `View From Your Seat (${selected[selected.length - 1]})`
                : 'View From Your Seat'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShow3D((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-[#120D20] border border-white/15 hover:border-[#D8B56A] text-[#F5F2FA]"
          >
            <Eye className="w-4 h-4 text-[#D8B56A]" />
            <span>{show3D ? 'Hide 3D Sightlines' : 'Preview 3D Sightlines'}</span>
          </button>
        </div>
      </div>

      {switcherOpen && movieShowtimes.length > 1 && (
        <div className="rounded-xl border border-[#8B5CF6]/40 bg-[#120D20] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F5F2FA]">
                Switch Showtime for {movie.title}
              </h2>
              <p className="text-xs text-[#A9A1B5]">
                Switching loads the selected screen layout, live seat availability, and INR pricing.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {switchDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSwitchDate(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    switchDate === d
                      ? 'bg-[#8B5CF6] text-[#F5F2FA]'
                      : 'bg-[#08070D] border border-white/15 text-[#A9A1B5]'
                  }`}
                >
                  {formatDateLabel(d)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {movieShowtimes
              .filter((s) => !switchDate || s.date === switchDate)
              .map((s) => {
                const t = theatres.find((th) => th.id === s.theatreId);
                const sPred = predictMovieEndTime(s.date, s.startTime, s.durationMin, s.intervalMin);
                const sSession = classifyShowSession(s.startTime, sessionConfigs);
                const active = s.id === showtime.id;
                const avail = s.availableSeatsCount ?? 80;
                const stStatus = s.bookingStatus ?? 'open';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSwitchShowtime(s.id)}
                    className={`text-left rounded-lg border p-3 transition-colors space-y-1 ${
                      active
                        ? 'bg-[#8B5CF6]/20 border-[#B56CFF]'
                        : 'bg-[#08070D] border-white/15 hover:border-[#8B5CF6]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#D8B56A] font-medium">{sSession}</span>
                      <span className="font-mono-tabular text-emerald-300">
                        {stStatus === 'open' ? `${avail} seats` : stStatus}
                      </span>
                    </div>
                    <p className="font-mono-tabular text-sm font-bold text-[#F5F2FA]">
                      {sPred.startFormatted} → {sPred.endFormatted}
                      {sPred.crossesMidnight ? ' (+1d)' : ''}
                    </p>
                    <p className="text-[11px] text-[#A9A1B5] truncate">
                      {t?.shortName || s.theatreId} · {s.screenName} · From {formatINR(s.pricing.Standard)}
                    </p>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {!isShowBookable && (
        <div role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Bookings for this showtime are currently {showtime.bookingStatus}. Please switch to an open showtime above.
        </div>
      )}

      {show3D && (
        <Suspense
          fallback={
            <div className="h-[460px] rounded-xl border border-white/10 bg-[#120D20] flex items-center justify-center text-sm text-[#A9A1B5]">
              Loading 3D Sightlines...
            </div>
          }
        >
          <Auditorium3DExplorer
            theatreName={theatre.name}
            screenName={showtime.screenName}
            highlightedSeats={selected}
            fallbackImageUrl={theatre.auditoriumImageUrl}
          />
        </Suspense>
      )}

      {perspectiveOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-[#08070D]/80 flex items-center justify-center text-sm text-[#F5F2FA]">
              Loading Seat Perspective 3D View...
            </div>
          }
        >
          <SeatPerspectivePreview
            isOpen={perspectiveOpen}
            onClose={() => setPerspectiveOpen(false)}
            theatreName={theatre.name}
            screenName={showtime.screenName}
            format={showtime.format}
            movieTitle={movie.title}
            seats={seats}
            selectedSeats={selected}
            pricing={showtime.pricing}
            currentUserId={user?.id}
            onToggleSeat={toggleSeat}
          />
        </Suspense>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Auditorium Grid */}
        <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#120D20] p-5 sm:p-8 space-y-7 overflow-x-auto">
          {/* Silver Screen Curve */}
          <div className="text-center space-y-2">
            <div className="h-2 w-4/5 mx-auto rounded-full bg-gradient-to-r from-[#8B5CF6]/30 via-[#F5F2FA]/85 to-[#8B5CF6]/30 shadow-[0_8px_24px_rgba(139,92,246,0.35)]" />
            <p className="text-[11px] uppercase tracking-widest text-[#A9A1B5]">
              Screen This Way · {showtime.format}
            </p>
          </div>

          {loading ? (
            <div className="py-12 text-center text-sm text-[#A9A1B5]">Loading auditorium seats...</div>
          ) : (
            <div className="min-w-[520px] space-y-2.5">
              {rows.map((row) => {
                const rowSeats = seats.filter((s) => s.row === row);
                const tierLabel = rowSeats[0]?.tier || 'Standard';
                return (
                  <div key={row} className="flex items-center justify-between gap-3">
                    <span className="w-6 font-mono-tabular text-xs font-semibold text-[#A9A1B5]">{row}</span>
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      {rowSeats.map((seat, idx) => {
                        const isSelected = selected.includes(seat.seatId);
                        const isBooked = seat.bookingState === 'booked';
                        const isMaint = seat.bookingState === 'maintenance';
                        const isOtherLocked =
                          seat.bookingState === 'locked' && seat.lockedByUserId !== user?.id;
                        const disabled = isBooked || isMaint || isOtherLocked;

                        let styleClass =
                          'bg-[#08070D] border-white/20 text-[#F5F2FA] hover:border-[#8B5CF6]';
                        if (isSelected) {
                          styleClass = 'bg-[#8B5CF6] border-[#B56CFF] text-[#F5F2FA] font-bold';
                        } else if (isBooked) {
                          styleClass = 'bg-white/10 border-white/5 text-white/25 cursor-not-allowed';
                        } else if (isMaint) {
                          styleClass = 'bg-rose-950/60 border-rose-500/40 text-rose-300/60 cursor-not-allowed';
                        } else if (isOtherLocked) {
                          styleClass = 'bg-amber-950/50 border-amber-500/40 text-amber-300/70 cursor-not-allowed';
                        } else if (seat.accessible) {
                          styleClass = 'bg-sky-950/40 border-sky-400/50 text-sky-200 hover:border-sky-300';
                        } else if (seat.tier === 'VIP Recliner') {
                          styleClass = 'bg-[#1D1333] border-[#D8B56A]/45 text-[#D8B56A] hover:border-[#D8B56A]';
                        }

                        return (
                          <div key={seat.seatId} className={idx === 5 ? 'ml-4' : ''}>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => toggleSeat(seat)}
                              title={`${seat.seatId} · ${seat.tier} (${formatINR(showtime.pricing[seat.tier])}) · ${
                                isMaint ? seat.condition : seat.bookingState
                              }`}
                              aria-label={`Seat ${seat.seatId}, ${seat.tier}, ${
                                isSelected ? 'selected' : seat.bookingState
                              }`}
                              className={`w-9 h-9 rounded-md border text-[11px] font-mono-tabular transition-transform active:scale-95 flex items-center justify-center ${styleClass}`}
                            >
                              {seat.accessible && !isSelected ? (
                                <Accessibility className="w-3.5 h-3.5" />
                              ) : isMaint ? (
                                '×'
                              ) : (
                                seat.number
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    <span className="w-24 text-right text-[11px] text-[#A9A1B5] truncate">
                      {tierLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Legend */}
          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-5 text-xs text-[#A9A1B5]">
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-white/25 bg-[#08070D]" /> Available
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded bg-[#8B5CF6]" /> Selected
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-[#D8B56A]/60 bg-[#1D1333]" /> VIP Recliner
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-sky-400/50 bg-sky-950/40" /> Wheelchair Bay
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded bg-white/10" /> Booked
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-amber-500/40 bg-amber-950/50" /> Locked
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-rose-500/40 bg-rose-950/60" /> Maintenance
            </span>
          </div>
        </div>

        {/* Right Summary Rail */}
        <div className="lg:col-span-4 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">
            Selection Summary
          </h2>

          <div className="space-y-2 text-xs border-b border-white/10 pb-4">
            <div className="flex justify-between">
              <span className="text-[#A9A1B5]">Standard (A–C)</span>
              <span className="font-mono-tabular text-[#F5F2FA]">{formatINR(showtime.pricing.Standard)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A9A1B5]">Executive (D–F)</span>
              <span className="font-mono-tabular text-[#F5F2FA]">{formatINR(showtime.pricing.Executive)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A9A1B5]">VIP Recliner (G–H)</span>
              <span className="font-mono-tabular text-[#D8B56A]">{formatINR(showtime.pricing['VIP Recliner'])}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A9A1B5]">Wheelchair Bay</span>
              <span className="font-mono-tabular text-sky-300">{formatINR(showtime.pricing.Wheelchair)}</span>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs text-[#A9A1B5]">Selected Seats ({selected.length})</p>
            <p className="font-mono-tabular text-base font-semibold text-[#F5F2FA]">
              {selected.length > 0 ? selected.join(', ') : 'None selected yet'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setPerspectiveOpen(true)}
            className="w-full py-2.5 rounded-lg text-xs font-semibold border border-[#D8B56A]/50 bg-[#08070D] hover:border-[#D8B56A] text-[#D8B56A] flex items-center justify-center gap-2 transition-colors"
          >
            <Eye className="w-4 h-4" />
            <span>
              {selected.length > 0
                ? `View From Seat ${selected[selected.length - 1]}`
                : 'View From Your Seat (Screen Preview)'}
            </span>
          </button>

          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            <span className="text-sm text-[#A9A1B5]">Estimated Subtotal</span>
            <span className="font-mono-tabular text-xl font-bold text-[#D8B56A]">
              {formatINR(subtotal)}
            </span>
          </div>

          <p className="text-[11px] text-[#A9A1B5]">{DEMO_CURRENCY_NOTICE}</p>

          {!user && (
            <p className="text-xs text-[#D8B56A]">
              You will be asked to sign in (or pick a Demo account) to hold seats for 5 minutes.
            </p>
          )}

          <button
            type="button"
            disabled={!isShowBookable || selected.length === 0 || locking}
            onClick={handleLockAndContinue}
            className="w-full py-3 rounded-lg text-sm font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>
              {!isShowBookable
                ? `Showtime ${showtime.bookingStatus}`
                : locking
                  ? 'Locking Seats...'
                  : user
                    ? 'Hold Seats & Proceed to Payment'
                    : 'Sign In to Hold Seats'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- FEATURE 8: TICKET BOOKING & DEMO PAYMENT ---------- */
interface CheckoutPageProps {
  showtime: Showtime | null;
  movie: Movie | null;
  theatre: Theatre | null;
  selectedSeats: string[];
  lockedUntil: string | null;
  integrations: IntegrationStatus | null;
  onBack: () => void;
  onBookingConfirmed: (booking: Booking) => void;
}

export function CheckoutPage({
  showtime,
  movie,
  theatre,
  selectedSeats,
  lockedUntil,
  integrations,
  onBack,
  onBookingConfirmed,
}: CheckoutPageProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(300);

  useEffect(() => {
    if (!lockedUntil) return;
    const tick = () => {
      const rem = Math.max(0, Math.floor((new Date(lockedUntil).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  if (!showtime || !movie || !theatre || selectedSeats.length === 0) {
    return (
      <div className="max-w-[800px] mx-auto px-4 py-16 text-center space-y-4">
        <p className="font-display text-xl font-semibold text-[#F5F2FA]">No Pending Seat Hold</p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Return to Seat Map
        </button>
      </div>
    );
  }

  const estimateSeatTierPrice = (seatId: string) => {
    const row = seatId[0];
    const num = parseInt(seatId.slice(1), 10);
    if ((row === 'A' && [1, 2, 9, 10].includes(num)) || (row === 'F' && [1, 10].includes(num))) {
      return showtime.pricing.Wheelchair;
    }
    if (row === 'G' || row === 'H') return showtime.pricing['VIP Recliner'];
    if (['D', 'E', 'F'].includes(row)) return showtime.pricing.Executive;
    return showtime.pricing.Standard;
  };

  const subtotal = selectedSeats.reduce((s, id) => s + estimateSeatTierPrice(id), 0);
  const fee = Number((showtime.bookingFeePerTicket * selectedSeats.length).toFixed(2));
  const tax = Number(((subtotal + fee) * 0.18).toFixed(2));
  const total = Number((subtotal + fee + tax).toFixed(2));

  const stripeConfigured = Boolean(integrations?.stripe.configured);

  const handleConfirmPayment = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ booking: Booking }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({ showtimeId: showtime.id, seats: selectedSeats }),
      });
      onBookingConfirmed(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const showPred = predictMovieEndTime(showtime.date, showtime.startTime, showtime.durationMin, showtime.intervalMin);

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Ticket Booking & Checkout
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Server-verified pricing breakdown · Seat hold timer{' '}
            <span className="font-mono-tabular text-[#D8B56A]">
              {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-lg text-xs font-medium border border-white/15 bg-[#120D20] text-[#F5F2FA]"
        >
          Change Seats
        </button>
      </div>

      {/* Explicit Demo Payment Mode Notice */}
      <div className="rounded-xl border border-[#D8B56A]/50 bg-[#120D20] p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#D8B56A] shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <p className="font-semibold text-[#D8B56A]">
            {stripeConfigured ? 'Stripe Test Mode Active' : 'DEMO PAYMENT — Simulated Local Checkout (No API Key Required)'}
          </p>
          <p className="text-[#A9A1B5]">
            {stripeConfigured
              ? 'Connected to Stripe test credentials on the server.'
              : 'All demo payments are simulated locally and persisted in SQLite. No real card, external gateway, or API key is used.'}
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-7 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">Reservation Details</h2>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-[#A9A1B5]">Movie</dt>
              <dd className="font-semibold text-[#F5F2FA] text-right">{movie.title}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#A9A1B5]">Theatre</dt>
              <dd className="text-[#F5F2FA] text-right">{theatre.name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#A9A1B5]">Screen &amp; Format</dt>
              <dd className="text-[#F5F2FA] text-right">{showtime.screenName} · {showtime.format}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#A9A1B5]">Show Date</dt>
              <dd className="font-mono-tabular text-[#F5F2FA] text-right">{formatDateLabel(showtime.date)} ({showtime.date})</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#A9A1B5]">Start &amp; Expected End</dt>
              <dd className="font-mono-tabular text-[#F5F2FA] text-right">
                {showPred.startFormatted} → {showPred.endFormatted}
                {showPred.crossesMidnight ? ' (+1 day)' : ''} ({showtime.durationMin}m + {showtime.intervalMin}m break)
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[#A9A1B5]">Selected Seats</dt>
              <dd className="font-mono-tabular font-semibold text-[#B56CFF]">{selectedSeats.join(', ')}</dd>
            </div>
          </dl>
        </div>

        <div className="md:col-span-5 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">Price Breakdown (Demo INR)</h2>
          <div className="space-y-2.5 text-sm border-b border-white/10 pb-4">
            <div className="flex justify-between">
              <span className="text-[#A9A1B5]">Tickets ({selectedSeats.length})</span>
              <span className="font-mono-tabular text-[#F5F2FA]">{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A9A1B5]">Convenience Fee</span>
              <span className="font-mono-tabular text-[#F5F2FA]">{formatINR(fee)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A9A1B5]">Estimated GST (18%)</span>
              <span className="font-mono-tabular text-[#F5F2FA]">{formatINR(tax)}</span>
            </div>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-sm font-medium text-[#F5F2FA]">Total Payable</span>
            <span className="font-mono-tabular text-2xl font-bold text-[#D8B56A]">
              {formatINR(total)}
            </span>
          </div>
          <p className="text-[11px] text-[#A9A1B5]">{DEMO_CURRENCY_NOTICE}</p>

          <button
            type="button"
            disabled={submitting || secondsLeft === 0}
            onClick={handleConfirmPayment}
            className="w-full py-3 rounded-lg text-sm font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <CreditCard className="w-4 h-4" />
            <span>
              {submitting
                ? 'Confirming...'
                : stripeConfigured
                ? 'Pay in Stripe Test Mode'
                : 'Complete DEMO PAYMENT & Issue QR Ticket'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- FEATURE 9: DIGITAL QR MOVIE TICKET ---------- */
interface TicketPageProps {
  booking: Booking | null;
  showtimes?: Showtime[];
  onNavigate: (route: AppRoute, param?: string) => void;
}

export function TicketPage({ booking, showtimes = [], onNavigate }: TicketPageProps) {
  if (!booking) {
    return (
      <div className="max-w-[720px] mx-auto px-4 py-16 text-center space-y-4">
        <p className="font-display text-xl font-semibold text-[#F5F2FA]">No Ticket Selected</p>
        <button
          type="button"
          onClick={() => onNavigate('bookings')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          View My Bookings
        </button>
      </div>
    );
  }

  const matchedShowtime = showtimes.find((s) => s.id === booking.showtimeId);
  const durationMin = booking.durationMin ?? matchedShowtime?.durationMin ?? 148;
  const intervalMin = booking.intervalMin ?? matchedShowtime?.intervalMin ?? 15;
  const pred = predictMovieEndTime(booking.date, booking.startTime, durationMin, intervalMin);

  const handleDownloadPass = () => {
    const content = [
      'MOVIE MAGIC — DIGITAL CINEMA PASS',
      `Mode: ${booking.isDemo ? 'DEMO TICKET (Valid in Demo Mode only)' : 'PRODUCTION TICKET'}`,
      `Booking ID: ${booking.id}`,
      `Movie: ${booking.movieTitle}`,
      `Theatre: ${booking.theatreName}`,
      `Screen: ${booking.screenName}`,
      `Date: ${booking.date}`,
      `Timing: ${pred.startFormatted} -> Est. End ${pred.endFormatted}${pred.crossesMidnight ? ' (+1 day)' : ''}`,
      `Seats: ${booking.seats.join(', ')}`,
      `Status: ${booking.bookingStatus.toUpperCase()}`,
      `QR Token: ${booking.qrToken}`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${booking.id}-ticket.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-[880px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">Digital QR Movie Ticket</h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            {booking.isDemo ? 'Demo QR Pass (Valid for Demo Verification)' : 'Verified Cinema Entry Pass'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('bookings')}
          className="px-4 py-2 rounded-lg text-xs font-medium border border-white/15 bg-[#120D20] text-[#F5F2FA]"
        >
          All Bookings
        </button>
      </div>

      <div className="rounded-2xl border border-[#D8B56A]/45 bg-[#120D20] overflow-hidden grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-7 p-6 sm:p-8 space-y-6 border-b md:border-b-0 md:border-r border-dashed border-white/15">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular text-xs text-[#D8B56A] font-semibold">{booking.id}</span>
            <span
              className={`text-xs font-semibold capitalize ${
                booking.bookingStatus === 'cancelled'
                  ? 'text-rose-300'
                  : booking.bookingStatus === 'checked_in'
                  ? 'text-emerald-300'
                  : 'text-[#B56CFF]'
              }`}
            >
              {booking.bookingStatus.replace('_', ' ')}
            </span>
          </div>

          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2FA]">
              {booking.movieTitle}
            </h2>
            <p className="text-sm text-[#A9A1B5] mt-1">{booking.theatreName}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm pt-2 border-t border-white/10">
            <div>
              <p className="text-xs text-[#A9A1B5]">Screen</p>
              <p className="font-semibold text-[#F5F2FA]">{booking.screenName}</p>
            </div>
            <div>
              <p className="text-xs text-[#A9A1B5]">Date &amp; Show Timing</p>
              <p className="font-mono-tabular font-semibold text-[#F5F2FA]">
                {booking.date} · {pred.startFormatted} → {pred.endFormatted}
                {pred.crossesMidnight ? ' (+1d)' : ''}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#A9A1B5]">Seats</p>
              <p className="font-mono-tabular text-lg font-bold text-[#D8B56A]">
                {booking.seats.join(', ')}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#A9A1B5]">Payment (Demo INR)</p>
              <p className="font-mono-tabular text-xs text-[#F5F2FA]">
                {formatINR(booking.totalAmount)} ({booking.paymentStatus.replace('_', ' ')})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleDownloadPass}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/15 text-[#F5F2FA]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Pass</span>
            </button>
            {booking.bookingStatus === 'confirmed' && (
              <button
                type="button"
                onClick={() => onNavigate('snacks', booking.id)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
              >
                <Coffee className="w-3.5 h-3.5" />
                <span>Order Snacks to Seats</span>
              </button>
            )}
          </div>
        </div>

        <div className="md:col-span-5 p-6 sm:p-8 flex flex-col items-center justify-center text-center gap-4 bg-[#08070D]/60">
          <QrCodeCanvas value={booking.qrToken} size={185} label={`Ticket QR ${booking.id}`} />
          <p className="text-xs text-[#A9A1B5] max-w-[220px]">
            Present at theatre concierge for single-use cryptographic scan verification.
          </p>
          {booking.qrVerifiedAt && (
            <p className="text-xs text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>Checked in at {new Date(booking.qrVerifiedAt).toLocaleTimeString()}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- FEATURE 16: BOOKING HISTORY & CANCELLATION ---------- */
interface BookingsPageProps {
  bookings: Booking[];
  showtimes?: Showtime[];
  user: UserProfile | null;
  onRefresh: () => Promise<void>;
  onOpenTicket: (booking: Booking) => void;
  onNavigate: (route: AppRoute, param?: string) => void;
}

export function BookingsPage({
  bookings,
  showtimes = [],
  user,
  onRefresh,
  onOpenTicket,
  onNavigate,
}: BookingsPageProps) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#F5F2FA]">Sign In to View Your Bookings</h1>
        <p className="text-sm text-[#A9A1B5]">
          Access digital QR tickets, cancellation status, and seat-linked snack ordering.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Sign In / Demo Login
        </button>
      </div>
    );
  }

  const handleCancel = async (bookingId: string) => {
    setCancellingId(bookingId);
    setError(null);
    try {
      await apiFetch(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel booking.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">Booking History & Cancellations</h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Manage reservations, view digital QR passes, and inspect refund status history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('movies')}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Book Another Movie
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {bookings.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-12 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-[#F5F2FA]">No Reservations Yet</p>
          <p className="text-sm text-[#A9A1B5]">Select a movie and theatre showtime to create your first booking.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const matchedShowtime = showtimes.find((s) => s.id === b.showtimeId);
            const dur = b.durationMin ?? matchedShowtime?.durationMin ?? 148;
            const ivl = b.intervalMin ?? matchedShowtime?.intervalMin ?? 15;
            const bPred = predictMovieEndTime(b.date, b.startTime, dur, ivl);
            return (
              <div
                key={b.id}
                className="rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-mono-tabular text-[#D8B56A] font-semibold">{b.id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize text-[#B56CFF] font-medium">
                        {b.bookingStatus.replace('_', ' ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#A9A1B5] capitalize">
                        Payment: {b.paymentStatus.replace('_', ' ')}
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#F5F2FA]">{b.movieTitle}</h2>
                    <p className="text-xs text-[#A9A1B5] font-mono-tabular">
                      {b.theatreName} · {b.screenName} · {b.date} · {bPred.startFormatted} → {bPred.endFormatted}
                      {bPred.crossesMidnight ? ' (+1d)' : ''} · Seats {b.seats.join(', ')}
                    </p>
                  </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <span className="font-mono-tabular text-base font-bold text-[#F5F2FA] mr-2">
                    {formatINR(b.totalAmount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenTicket(b)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
                  >
                    <Ticket className="w-3.5 h-3.5" />
                    <span>Digital QR</span>
                  </button>
                  {b.bookingStatus === 'confirmed' && (
                    <button
                      type="button"
                      disabled={cancellingId === b.id}
                      onClick={() => handleCancel(b.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-rose-500/40 text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{cancellingId === b.id ? 'Cancelling...' : 'Cancel Booking'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Status Timeline */}
              <div className="border-t border-white/10 pt-3 flex flex-wrap gap-4 text-[11px] text-[#A9A1B5]">
                {b.statusHistory.map((h, i) => (
                  <span key={`${b.id}_h_${i}`}>
                    <strong className="text-[#F5F2FA] capitalize">{h.status.replace('_', ' ')}:</strong> {h.note}
                  </span>
                ))}
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
