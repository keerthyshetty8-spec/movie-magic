import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  Clock,
  Cloud,
  Database,
  Edit3,
  Plus,
  QrCode,
  RefreshCw,
  Shield,
  Sliders,
  Trash2,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import type {
  Booking,
  IntegrationStatus,
  Movie,
  SeatTier,
  ServerLogEntry,
  ShowSessionConfig,
  Showtime,
  ShowtimeBookingStatus,
  SnackDeliveryStage,
  SnackItem,
  SnackOrder,
  Theatre,
  UserProfile,
} from '../types';
import type { AppRoute } from '../lib/categories';
import { apiFetch } from '../lib/api';
import { formatINR } from '../lib/currency';
import {
  DEFAULT_SHOW_SESSIONS,
  classifyShowSession,
  formatDateLabel,
  formatSessionRange,
  predictMovieEndTime,
  schedulesOverlap,
} from '../lib/timeUtils';

/* ---------- FEATURES 11 & 12: STAFF DASHBOARD, SEAT DELIVERY & QR VERIFICATION ---------- */
interface StaffPageProps {
  user: UserProfile | null;
  orders: SnackOrder[];
  bookings: Booking[];
  onRefresh: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

const NEXT_STAGE_LABEL: Partial<Record<SnackDeliveryStage, { next: SnackDeliveryStage; label: string }>> = {
  order_placed: { next: 'order_accepted', label: 'Accept Order' },
  order_accepted: { next: 'preparing', label: 'Start Preparing' },
  preparing: { next: 'ready_for_delivery', label: 'Mark Ready for Pickup' },
  ready_for_delivery: { next: 'staff_delivering', label: 'Pick Up & Start Delivery' },
  staff_delivering: { next: 'delivered', label: 'Mark Order Delivered' },
};

export function StaffPage({ user, orders, bookings, onRefresh, onNavigate }: StaffPageProps) {
  const [ticketToken, setTicketToken] = useState('');
  const [snackToken, setSnackToken] = useState('');
  const [qrResult, setQrResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isPrivileged = user?.role === 'staff' || user?.role === 'admin';
  if (!isPrivileged) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#F5F2FA]">Staff Operations Access Required</h1>
        <p className="text-sm text-[#A9A1B5]">Sign in as Demo Staff or Admin to manage seat deliveries and scan QR passes.</p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Switch to Demo Staff
        </button>
      </div>
    );
  }

  const handleAdvance = async (orderId: string, stage: SnackDeliveryStage) => {
    setBusyId(orderId);
    try {
      await apiFetch(`/api/snack-orders/${orderId}/advance`, {
        method: 'POST',
        body: JSON.stringify({ stage }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const verifyTicketQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setQrResult(null);
    try {
      const res = await apiFetch<{ booking: Booking }>('/api/bookings/verify-qr', {
        method: 'POST',
        body: JSON.stringify({ qrToken: ticketToken }),
      });
      setQrResult({
        ok: true,
        msg: `Ticket ${res.booking.id} verified for ${res.booking.userName} (${res.booking.screenName} · Seats ${res.booking.seats.join(', ')}).`,
      });
      setTicketToken('');
      await onRefresh();
    } catch (err) {
      setQrResult({ ok: false, msg: err instanceof Error ? err.message : 'Ticket verification failed.' });
    }
  };

  const verifySnackQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setQrResult(null);
    try {
      const res = await apiFetch<{ order: SnackOrder }>('/api/snack-orders/verify-qr', {
        method: 'POST',
        body: JSON.stringify({ qrToken: snackToken }),
      });
      setQrResult({
        ok: true,
        msg: `Snack Order ${res.order.id} verified & marked delivered to Seats ${res.order.seats.join(', ')}.`,
      });
      setSnackToken('');
      await onRefresh();
    } catch (err) {
      setQrResult({ ok: false, msg: err instanceof Error ? err.message : 'Snack QR verification failed.' });
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Staff Operations & Seat Delivery Portal
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Accept snack orders, advance fulfillment milestones, verify Ticket/Snack QR tokens, and log seat maintenance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('maintenance')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#120D20] border border-white/15 hover:border-[#D8B56A] text-[#F5F2FA]"
        >
          <Wrench className="w-4 h-4 text-[#D8B56A]" />
          <span>Smart Seat Maintenance</span>
        </button>
      </div>

      {qrResult && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 text-sm ${
            qrResult.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {qrResult.msg}
        </div>
      )}

      {/* QR Verification Consoles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form onSubmit={verifyTicketQr} className="rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA] flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#B56CFF]" />
            <span>Ticket QR Entry Scanner</span>
          </h2>
          <p className="text-xs text-[#A9A1B5]">
            Validates cryptographic signature and blocks duplicate ticket entry.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              required
              value={ticketToken}
              onChange={(e) => setTicketToken(e.target.value)}
              placeholder="Paste MM-TKT-... token"
              className="flex-1 rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs font-mono-tabular text-[#F5F2FA]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
            >
              Verify Entry
            </button>
          </div>
          {bookings[0] && (
            <button
              type="button"
              onClick={() => setTicketToken(bookings[0].qrToken)}
              className="text-[11px] text-[#D8B56A] hover:underline"
            >
              Autofill sample ticket token ({bookings[0].id})
            </button>
          )}
        </form>

        <form onSubmit={verifySnackQr} className="rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA] flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#D8B56A]" />
            <span>Snack Delivery QR Verification</span>
          </h2>
          <p className="text-xs text-[#A9A1B5]">
            Confirms seat delivery handoff and prevents duplicate verification.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              required
              value={snackToken}
              onChange={(e) => setSnackToken(e.target.value)}
              placeholder="Paste MM-SNK-... token"
              className="flex-1 rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs font-mono-tabular text-[#F5F2FA]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#D8B56A] text-[#08070D] hover:bg-[#e7c77f]"
            >
              Verify Delivery
            </button>
          </div>
          {orders[0] && (
            <button
              type="button"
              onClick={() => setSnackToken(orders[0].snackQrToken)}
              className="text-[11px] text-[#B56CFF] hover:underline"
            >
              Autofill sample snack token ({orders[0].id})
            </button>
          )}
        </form>
      </div>

      {/* Active & Historical Snack Delivery Queue */}
      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-[#F5F2FA] flex items-center gap-2">
          <Truck className="w-5 h-5 text-[#D8B56A]" />
          <span>In-Seat Delivery Queue ({orders.length})</span>
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {orders.map((order) => {
            const action = NEXT_STAGE_LABEL[order.stage];
            return (
              <div
                key={order.id}
                className="rounded-xl border border-white/10 bg-[#120D20] p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-tabular text-[#D8B56A] font-semibold">{order.id}</span>
                    <span className="capitalize font-semibold text-[#B56CFF]">
                      {order.stage.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#F5F2FA]">
                    {order.screenName} · Seats {order.seats.join(', ')}
                  </h3>
                  <p className="text-xs text-[#A9A1B5]">
                    Guest: {order.userName} · {order.theatreName}
                  </p>
                  <ul className="pt-2 space-y-1.5 text-xs text-[#F5F2FA]">
                    {order.items.map((it, idx) => (
                      <li key={`${it.snackId}_${idx}`} className="space-y-0.5">
                        <div>
                          <span className="font-mono-tabular text-[#D8B56A]">{it.quantity}×</span> {it.name}
                          {(it.drinkVariant || it.drinkSize) && (
                            <span className="ml-2 text-[#B56CFF]">
                              ({[it.drinkVariant, it.drinkSize].filter(Boolean).join(' · ')})
                            </span>
                          )}
                        </div>
                        {it.includedBreakdown && it.includedBreakdown.length > 0 && (
                          <p className="text-[11px] text-[#A9A1B5] pl-4">
                            Pack: {it.includedBreakdown.map((b) => `${b.quantity}× ${b.name}`).join(', ')}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                  {order.notes && <p className="text-xs italic text-[#A9A1B5]">Note: {order.notes}</p>}
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-white/10">
                  <span className="font-mono-tabular text-sm font-bold text-[#F5F2FA]">
                    {formatINR(order.totalAmount)}
                  </span>
                  {action ? (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => handleAdvance(order.id, action.next)}
                      className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-50"
                    >
                      {busyId === order.id ? 'Updating...' : action.label}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300 font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Completed</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------- FEATURE 17: ADMIN DASHBOARD ---------- */
interface AdminPageProps {
  user: UserProfile | null;
  movies: Movie[];
  theatres: Theatre[];
  showtimes: Showtime[];
  sessionConfigs?: ShowSessionConfig[];
  snacks: SnackItem[];
  onRefreshAll: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

interface AdminOverviewData {
  analytics: {
    ticketRevenue: number;
    snackRevenue: number;
    totalRevenue: number;
    activeBookingsCount: number;
    cancelledBookingsCount: number;
    snackOrdersCount: number;
    occupancyRate: number;
    openMaintenance: number;
    demoRecords: { movies: number; bookings: number };
    productionRecords: { movies: number; bookings: number; users: number };
  };
  users: UserProfile[];
  bookings: Booking[];
  snackOrders: SnackOrder[];
}

const PRESET_SHOW_SLOTS = ['09:00', '10:15', '12:30', '14:00', '16:15', '18:30', '20:00', '21:45', '23:00'];

export function AdminPage({
  user,
  movies,
  theatres,
  showtimes,
  sessionConfigs,
  snacks,
  onRefreshAll,
  onNavigate,
}: AdminPageProps) {
  const [tab, setTab] = useState<'overview' | 'movies' | 'showtimes' | 'snacks' | 'bookings'>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeSessions = useMemo(
    () => (sessionConfigs && sessionConfigs.length === 5 ? sessionConfigs : DEFAULT_SHOW_SESSIONS),
    [sessionConfigs],
  );
  const [sessionDrafts, setSessionDrafts] = useState<ShowSessionConfig[]>(activeSessions);
  const [savingSessions, setSavingSessions] = useState(false);

  // Movie & snack form states
  const [newMovieTitle, setNewMovieTitle] = useState('');
  const [newMovieDesc, setNewMovieDesc] = useState('');
  const [newMovieRuntime, setNewMovieRuntime] = useState(130);
  const [newSnackName, setNewSnackName] = useState('');
  const [newSnackPrice, setNewSnackPrice] = useState(180);

  // Advanced showtime scheduling states
  const [newShowMovieId, setNewShowMovieId] = useState(movies[0]?.id || '');
  const [newShowTheatreId, setNewShowTheatreId] = useState(theatres[0]?.id || '');
  const [newShowScreenId, setNewShowScreenId] = useState(theatres[0]?.screens[0]?.id || '');
  const [newShowDate, setNewShowDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newShowDuration, setNewShowDuration] = useState(movies[0]?.runtimeMin || 145);
  const [newShowInterval, setNewShowInterval] = useState(15);
  const [newShowFormat, setNewShowFormat] = useState(theatres[0]?.screens[0]?.format || 'Dolby Vision');
  const [newShowBookingFee, setNewShowBookingFee] = useState(35);
  const [newShowStatus, setNewShowStatus] = useState<ShowtimeBookingStatus>('open');
  const [newShowPricing, setNewShowPricing] = useState<Record<SeatTier, number>>({
    Standard: 240,
    Executive: 320,
    'VIP Recliner': 480,
    Wheelchair: 240,
  });
  const [selectedStartTimes, setSelectedStartTimes] = useState<string[]>(['10:15']);
  const [customSlotInput, setCustomSlotInput] = useState('20:30');
  const [submittingShows, setSubmittingShows] = useState(false);

  // Filter & inline edit states for existing showtimes
  const [filterDate, setFilterDate] = useState<string>('all');
  const [filterTheatreId, setFilterTheatreId] = useState<string>('all');
  const [editingShowId, setEditingShowId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    movieId: string;
    theatreId: string;
    screenId: string;
    date: string;
    startTime: string;
    durationMin: number;
    intervalMin: number;
    format: string;
    bookingFeePerTicket: number;
    bookingStatus: ShowtimeBookingStatus;
    pricing: Record<SeatTier, number>;
  } | null>(null);

  useEffect(() => {
    setSessionDrafts(activeSessions);
  }, [activeSessions]);

  useEffect(() => {
    if (!newShowMovieId && movies[0]?.id) {
      setNewShowMovieId(movies[0].id);
      setNewShowDuration(movies[0].runtimeMin || 145);
    }
  }, [movies, newShowMovieId]);

  useEffect(() => {
    if (!newShowTheatreId && theatres[0]?.id) {
      setNewShowTheatreId(theatres[0].id);
      setNewShowScreenId(theatres[0].screens[0]?.id || '');
      setNewShowFormat(theatres[0].screens[0]?.format || 'Dolby Vision');
    }
  }, [theatres, newShowTheatreId]);

  const loadOverview = async () => {
    if (user?.role !== 'admin') return;
    try {
      const data = await apiFetch<AdminOverviewData>('/api/admin/overview');
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin overview.');
    }
  };

  useEffect(() => {
    loadOverview();
  }, [user?.role]);

  if (user?.role !== 'admin') {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#F5F2FA]">Admin Access Required</h1>
        <p className="text-sm text-[#A9A1B5]">Sign in as Demo Admin to manage catalogue, pricing, showtimes, and analytics.</p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Switch to Demo Admin
        </button>
      </div>
    );
  }

  const handleAddMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/movies', {
        method: 'POST',
        body: JSON.stringify({
          title: newMovieTitle,
          description: newMovieDesc,
          runtimeMin: newMovieRuntime,
        }),
      });
      setNewMovieTitle('');
      setNewMovieDesc('');
      setNotice('New film added to catalog (marked as Production record).');
      await onRefreshAll();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add movie.');
    }
  };

  const handleDeleteMovie = async (id: string) => {
    try {
      await apiFetch(`/api/movies/${id}`, { method: 'DELETE' });
      await onRefreshAll();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const selectedScheduleTheatre = theatres.find((t) => t.id === newShowTheatreId) || theatres[0];
  const selectedScheduleMovie = movies.find((m) => m.id === newShowMovieId) || movies[0];

  const handleTogglePresetSlot = (slot: string) => {
    setSelectedStartTimes((prev) =>
      prev.includes(slot) ? prev.filter((t) => t !== slot) : [...prev, slot].sort(),
    );
  };

  const handleAddCustomSlot = () => {
    if (!/^\d{2}:\d{2}$/.test(customSlotInput)) return;
    setSelectedStartTimes((prev) => (prev.includes(customSlotInput) ? prev : [...prev, customSlotInput].sort()));
  };

  const slotConflictMap = useMemo(() => {
    const conflicts: Record<string, string | null> = {};
    const screenShows = showtimes.filter(
      (s) =>
        s.theatreId === newShowTheatreId &&
        s.screenId === newShowScreenId &&
        (s.bookingStatus ?? 'open') !== 'cancelled',
    );

    selectedStartTimes.forEach((slot) => {
      const candidate = {
        date: newShowDate,
        startTime: slot,
        durationMin: newShowDuration,
        intervalMin: newShowInterval,
      };
      const existingConflict = screenShows.find((s) => schedulesOverlap(candidate, s));
      if (existingConflict) {
        const conflictMovie = movies.find((m) => m.id === existingConflict.movieId)?.title || existingConflict.movieId;
        conflicts[slot] = `Overlaps ${conflictMovie} (${existingConflict.startTime})`;
        return;
      }
      const batchConflict = selectedStartTimes.find(
        (other) =>
          other !== slot &&
          schedulesOverlap(candidate, {
            date: newShowDate,
            startTime: other,
            durationMin: newShowDuration,
            intervalMin: newShowInterval,
          }),
      );
      conflicts[slot] = batchConflict ? `Overlaps selected slot ${batchConflict}` : null;
    });
    return conflicts;
  }, [showtimes, newShowTheatreId, newShowScreenId, newShowDate, newShowDuration, newShowInterval, selectedStartTimes, movies]);

  const handleAddShowtime = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (selectedStartTimes.length === 0) {
      setError('Select at least one show start time.');
      return;
    }
    setSubmittingShows(true);
    try {
      const res = await apiFetch<{ showtimes?: Showtime[]; createdCount?: number; message?: string }>('/api/showtimes', {
        method: 'POST',
        body: JSON.stringify({
          movieId: newShowMovieId,
          theatreId: newShowTheatreId,
          screenId: newShowScreenId || selectedScheduleTheatre?.screens[0]?.id,
          date: newShowDate,
          startTimes: selectedStartTimes,
          durationMin: newShowDuration,
          intervalMin: newShowInterval,
          format: newShowFormat,
          bookingFeePerTicket: newShowBookingFee,
          bookingStatus: newShowStatus,
          pricing: newShowPricing,
        }),
      });
      setNotice(
        res.message ||
          `Scheduled ${res.showtimes?.length ?? res.createdCount ?? selectedStartTimes.length} showtime(s) on ${newShowDate}.`,
      );
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule showtime(s).');
    } finally {
      setSubmittingShows(false);
    }
  };

  const handleSaveSessions = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingSessions(true);
    try {
      await apiFetch('/api/showtimes/sessions', {
        method: 'PUT',
        body: JSON.stringify({ sessionConfigs: sessionDrafts }),
      });
      setNotice('Show session time ranges updated across the booking platform.');
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update session ranges.');
    } finally {
      setSavingSessions(false);
    }
  };

  const startEditingShowtime = (s: Showtime) => {
    setEditingShowId(s.id);
    setEditForm({
      movieId: s.movieId,
      theatreId: s.theatreId,
      screenId: s.screenId,
      date: s.date,
      startTime: s.startTime,
      durationMin: s.durationMin,
      intervalMin: s.intervalMin,
      format: s.format,
      bookingFeePerTicket: s.bookingFeePerTicket,
      bookingStatus: s.bookingStatus ?? 'open',
      pricing: { ...s.pricing },
    });
  };

  const handleSaveEditShowtime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShowId || !editForm) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/showtimes/${editingShowId}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      setNotice('Showtime schedule updated.');
      setEditingShowId(null);
      setEditForm(null);
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update showtime.');
    }
  };

  const handleQuickStatusChange = async (showId: string, nextStatus: ShowtimeBookingStatus) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/showtimes/${showId}`, {
        method: 'PATCH',
        body: JSON.stringify({ bookingStatus: nextStatus }),
      });
      setNotice(`Showtime status set to ${nextStatus}.`);
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update showtime status.');
    }
  };

  const handleDeleteShowtime = async (showId: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/showtimes/${showId}`, { method: 'DELETE' });
      setNotice('Future unbooked showtime removed.');
      if (editingShowId === showId) {
        setEditingShowId(null);
        setEditForm(null);
      }
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete showtime.');
    }
  };

  const handleAddSnack = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/snacks', {
        method: 'POST',
        body: JSON.stringify({
          name: newSnackName,
          description: 'Freshly prepared auditorium concession item.',
          category: 'Snacks',
          price: newSnackPrice,
        }),
      });
      setNewSnackName('');
      setNotice('Snack product added.');
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add snack.');
    }
  };

  const handleResetDemo = async () => {
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/reset-demo', { method: 'POST' });
      setNotice(res.message);
      await onRefreshAll();
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo reset failed.');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA] flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-[#B56CFF]" />
            <span>Admin Operations Console</span>
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Analytics derived strictly from stored booking, snack, and maintenance records.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetDemo}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-[#D8B56A]/50 bg-[#120D20] text-[#D8B56A] hover:bg-[#D8B56A]/10"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reset Demo Records Only</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-[#120D20] border border-white/10 w-fit">
        {(['overview', 'movies', 'showtimes', 'snacks', 'bookings'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 rounded-md text-xs font-medium capitalize ${
              tab === t ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'text-[#A9A1B5] hover:text-[#F5F2FA]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'overview' && overview && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="rounded-xl border border-white/10 bg-[#120D20] p-5">
              <p className="text-xs text-[#A9A1B5]">Total Revenue (Demo INR · Tickets + Snacks)</p>
              <p className="font-mono-tabular text-2xl font-bold text-[#D8B56A] mt-1">
                {formatINR(overview.analytics.totalRevenue)}
              </p>
              <p className="text-[11px] text-[#A9A1B5] mt-1 font-mono-tabular">
                Tickets {formatINR(overview.analytics.ticketRevenue)} · Snacks {formatINR(overview.analytics.snackRevenue)}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#120D20] p-5">
              <p className="text-xs text-[#A9A1B5]">Active Bookings</p>
              <p className="font-mono-tabular text-2xl font-bold text-[#F5F2FA] mt-1">
                {overview.analytics.activeBookingsCount}
              </p>
              <p className="text-[11px] text-[#A9A1B5] mt-1 font-mono-tabular">
                {overview.analytics.cancelledBookingsCount} cancelled
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#120D20] p-5">
              <p className="text-xs text-[#A9A1B5]">Seat Occupancy</p>
              <p className="font-mono-tabular text-2xl font-bold text-[#B56CFF] mt-1">
                {overview.analytics.occupancyRate}%
              </p>
              <p className="text-[11px] text-[#A9A1B5] mt-1 font-mono-tabular">
                Across {showtimes.length} showtimes
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#120D20] p-5">
              <p className="text-xs text-[#A9A1B5]">Open Seat Maintenance</p>
              <p className="font-mono-tabular text-2xl font-bold text-rose-300 mt-1">
                {overview.analytics.openMaintenance}
              </p>
              <p className="text-[11px] text-[#A9A1B5] mt-1">
                Demo: {overview.analytics.demoRecords.bookings} · Prod: {overview.analytics.productionRecords.bookings}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#120D20] overflow-x-auto">
            <div className="px-5 py-4 border-b border-white/10">
              <h2 className="font-display text-base font-semibold text-[#F5F2FA]">
                Registered Users ({overview.users.length})
              </h2>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[#A9A1B5]">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Dataset</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {overview.users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium text-[#F5F2FA]">{u.name}</td>
                    <td className="py-3 px-4 text-[#A9A1B5]">{u.email}</td>
                    <td className="py-3 px-4 capitalize text-[#B56CFF]">{u.role}</td>
                    <td className="py-3 px-4 text-[#D8B56A]">{u.isDemo ? 'Demo' : 'Production'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'movies' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddMovie} className="lg:col-span-4 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#F5F2FA] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#D8B56A]" />
              <span>Add Movie</span>
            </h2>
            <input
              type="text"
              required
              value={newMovieTitle}
              onChange={(e) => setNewMovieTitle(e.target.value)}
              placeholder="Movie Title"
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm text-[#F5F2FA]"
            />
            <textarea
              required
              rows={3}
              value={newMovieDesc}
              onChange={(e) => setNewMovieDesc(e.target.value)}
              placeholder="Synopsis"
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm text-[#F5F2FA]"
            />
            <input
              type="number"
              min={40}
              max={300}
              value={newMovieRuntime}
              onChange={(e) => setNewMovieRuntime(Number(e.target.value) || 120)}
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm font-mono-tabular text-[#F5F2FA]"
            />
            <button type="submit" className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]">
              Publish Movie
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#120D20] divide-y divide-white/10">
            {movies.map((m) => (
              <div key={m.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold text-[#F5F2FA]">{m.title}</p>
                  <p className="text-xs text-[#A9A1B5]">
                    {m.genres.join(', ')} · {m.runtimeMin}m · {m.isDemo ? 'Demo' : 'Production'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMovie(m.id)}
                  className="p-2 rounded-lg text-rose-300 hover:bg-rose-500/10"
                  aria-label={`Delete ${m.title}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'showtimes' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* Schedule Single or Multiple Shows Form */}
            <form
              onSubmit={handleAddShowtime}
              className="xl:col-span-5 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-[#F5F2FA] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#D8B56A]" />
                  <span>Schedule Showtimes</span>
                </h2>
                <span className="text-[11px] font-mono-tabular text-[#B56CFF]">
                  {selectedStartTimes.length} slot(s) selected
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Movie</label>
                  <select
                    value={newShowMovieId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setNewShowMovieId(nextId);
                      const mv = movies.find((m) => m.id === nextId);
                      if (mv) setNewShowDuration(mv.runtimeMin || 145);
                    }}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs text-[#F5F2FA]"
                  >
                    {movies.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.runtimeMin}m)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Show Date</label>
                  <input
                    type="date"
                    required
                    value={newShowDate}
                    onChange={(e) => setNewShowDate(e.target.value)}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs font-mono-tabular text-[#F5F2FA]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Theatre</label>
                  <select
                    value={newShowTheatreId}
                    onChange={(e) => {
                      const nextTId = e.target.value;
                      setNewShowTheatreId(nextTId);
                      const th = theatres.find((t) => t.id === nextTId);
                      if (th?.screens[0]) {
                        setNewShowScreenId(th.screens[0].id);
                        setNewShowFormat(th.screens[0].format);
                      }
                    }}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs text-[#F5F2FA]"
                  >
                    {theatres.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Auditorium Screen</label>
                  <select
                    value={newShowScreenId}
                    onChange={(e) => {
                      const nextSId = e.target.value;
                      setNewShowScreenId(nextSId);
                      const scr = selectedScheduleTheatre?.screens.find((sc) => sc.id === nextSId);
                      if (scr) setNewShowFormat(scr.format);
                    }}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs text-[#F5F2FA]"
                  >
                    {(selectedScheduleTheatre?.screens || []).map((scr) => (
                      <option key={scr.id} value={scr.id}>
                        {scr.name} · {scr.format}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Multi-Show Daily Start Times */}
              <div className="space-y-2 pt-1">
                <label className="block text-[11px] text-[#A9A1B5]">
                  Daily Start Times (toggle multiple presets or add custom time)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_SHOW_SLOTS.map((slot) => {
                    const active = selectedStartTimes.includes(slot);
                    const ses = classifyShowSession(slot, activeSessions);
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleTogglePresetSlot(slot)}
                        className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono-tabular border transition-colors ${
                          active
                            ? 'bg-[#8B5CF6] border-[#B56CFF] text-[#F5F2FA]'
                            : 'bg-[#08070D] border-white/15 text-[#A9A1B5] hover:border-[#8B5CF6]/60'
                        }`}
                      >
                        {slot} · {ses}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="time"
                    value={customSlotInput}
                    onChange={(e) => setCustomSlotInput(e.target.value)}
                    className="rounded-lg bg-[#08070D] border border-white/15 px-3 py-1.5 text-xs font-mono-tabular text-[#F5F2FA]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSlot}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#08070D] border border-white/15 text-[#D8B56A] hover:border-[#D8B56A]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Slot</span>
                  </button>
                </div>

                {selectedStartTimes.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {selectedStartTimes.map((slot) => {
                      const pred = predictMovieEndTime(newShowDate, slot, newShowDuration, newShowInterval);
                      const ses = classifyShowSession(slot, activeSessions);
                      const conflictMsg = slotConflictMap[slot];
                      return (
                        <div
                          key={slot}
                          className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-[11px] ${
                            conflictMsg
                              ? 'border-rose-500/50 bg-rose-500/10 text-rose-200'
                              : 'border-white/10 bg-[#08070D] text-[#A9A1B5]'
                          }`}
                        >
                          <div className="font-mono-tabular">
                            <span className="text-[#F5F2FA] font-semibold">
                              {pred.startFormatted} → {pred.endFormatted}
                              {pred.crossesMidnight ? ' (+1d)' : ''}
                            </span>
                            <span className="ml-2 text-[#D8B56A]">[{ses}]</span>
                            {conflictMsg && <p className="text-[10px] text-rose-300 mt-0.5">{conflictMsg}</p>}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleTogglePresetSlot(slot)}
                            className="p-1 text-[#A9A1B5] hover:text-rose-300"
                            aria-label={`Remove slot ${slot}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Duration, Interval, Format, Booking Status */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Duration (m)</label>
                  <input
                    type="number"
                    min={40}
                    max={320}
                    value={newShowDuration}
                    onChange={(e) => setNewShowDuration(Number(e.target.value) || selectedScheduleMovie?.runtimeMin || 140)}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs font-mono-tabular text-[#F5F2FA]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Interval (m)</label>
                  <input
                    type="number"
                    min={0}
                    max={45}
                    value={newShowInterval}
                    onChange={(e) => setNewShowInterval(Number(e.target.value) || 0)}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs font-mono-tabular text-[#F5F2FA]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Fee / Ticket (₹)</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={newShowBookingFee}
                    onChange={(e) => setNewShowBookingFee(Number(e.target.value) || 0)}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs font-mono-tabular text-[#F5F2FA]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#A9A1B5] mb-1">Status</label>
                  <select
                    value={newShowStatus}
                    onChange={(e) => setNewShowStatus(e.target.value as ShowtimeBookingStatus)}
                    className="w-full rounded-lg bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs text-[#F5F2FA]"
                  >
                    <option value="open">Open</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
              </div>

              {/* Tier Pricing in INR */}
              <div className="space-y-1.5">
                <label className="block text-[11px] text-[#A9A1B5]">Ticket Pricing by Seat Tier (Demo INR ₹)</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['Standard', 'Executive', 'VIP Recliner', 'Wheelchair'] as SeatTier[]).map((tier) => (
                    <div key={tier}>
                      <span className="block text-[10px] text-[#A9A1B5] mb-0.5">{tier}</span>
                      <input
                        type="number"
                        min={50}
                        max={5000}
                        value={newShowPricing[tier]}
                        onChange={(e) =>
                          setNewShowPricing((prev) => ({
                            ...prev,
                            [tier]: Math.max(50, Number(e.target.value) || 50),
                          }))
                        }
                        className="w-full rounded-lg bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs font-mono-tabular text-[#D8B56A]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingShows || selectedStartTimes.length === 0}
                className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-50"
              >
                {submittingShows
                  ? 'Scheduling...'
                  : `Schedule ${selectedStartTimes.length} Showtime${selectedStartTimes.length === 1 ? '' : 's'}`}
              </button>
            </form>

            {/* Right Column: Session Window Config + Existing Showtimes */}
            <div className="xl:col-span-7 space-y-6">
              {/* Configurable Session Windows */}
              <form
                onSubmit={handleSaveSessions}
                className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F5F2FA] flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-[#B56CFF]" />
                      <span>Configurable Daily Show Sessions</span>
                    </h3>
                    <p className="text-[11px] text-[#A9A1B5]">
                      Customize how start times map into Morning, Matinee, Afternoon, Evening, and Night buckets.
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={savingSessions}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-50"
                  >
                    {savingSessions ? 'Saving...' : 'Save Session Ranges'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  {sessionDrafts.map((cfg, idx) => (
                    <div key={cfg.id} className="rounded-lg bg-[#08070D] border border-white/10 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#D8B56A]">{cfg.label}</span>
                      </div>
                      <div className="space-y-1.5">
                        <input
                          type="time"
                          aria-label={`${cfg.label} start time`}
                          value={cfg.startTime}
                          onChange={(e) =>
                            setSessionDrafts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, startTime: e.target.value } : item)),
                            )
                          }
                          className="w-full rounded bg-[#120D20] border border-white/15 px-2 py-1 text-[11px] font-mono-tabular text-[#F5F2FA]"
                        />
                        <input
                          type="time"
                          aria-label={`${cfg.label} end time`}
                          value={cfg.endTime}
                          onChange={(e) =>
                            setSessionDrafts((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, endTime: e.target.value } : item)),
                            )
                          }
                          className="w-full rounded bg-[#120D20] border border-white/15 px-2 py-1 text-[11px] font-mono-tabular text-[#F5F2FA]"
                        />
                      </div>
                      <p className="text-[10px] font-mono-tabular text-[#A9A1B5]">{formatSessionRange(cfg)}</p>
                    </div>
                  ))}
                </div>
              </form>

              {/* Showtime Filter & Schedule List */}
              <div className="rounded-xl border border-white/10 bg-[#120D20] overflow-hidden">
                <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-base font-semibold text-[#F5F2FA] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#D8B56A]" />
                    <span>Configured Showtime Schedule ({showtimes.length})</span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter schedule by date"
                      value={filterDate}
                      onChange={(e) => setFilterDate(e.target.value)}
                      className="rounded-lg bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs text-[#F5F2FA]"
                    >
                      <option value="all">All Dates</option>
                      {Array.from(new Set(showtimes.map((s) => s.date)))
                        .sort()
                        .map((d) => (
                          <option key={d} value={d}>
                            {formatDateLabel(d)}
                          </option>
                        ))}
                    </select>
                    <select
                      aria-label="Filter schedule by theatre"
                      value={filterTheatreId}
                      onChange={(e) => setFilterTheatreId(e.target.value)}
                      className="rounded-lg bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs text-[#F5F2FA]"
                    >
                      <option value="all">All Theatres</option>
                      {theatres.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.shortName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="divide-y divide-white/10 max-h-[620px] overflow-y-auto">
                  {showtimes
                    .filter(
                      (s) =>
                        (filterDate === 'all' || s.date === filterDate) &&
                        (filterTheatreId === 'all' || s.theatreId === filterTheatreId),
                    )
                    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
                    .map((s) => {
                      const m = movies.find((mv) => mv.id === s.movieId);
                      const t = theatres.find((th) => th.id === s.theatreId);
                      const pred = predictMovieEndTime(s.date, s.startTime, s.durationMin, s.intervalMin);
                      const ses = s.sessionName || classifyShowSession(s.startTime, activeSessions);
                      const status = s.bookingStatus ?? 'open';
                      const isEditing = editingShowId === s.id && editForm;

                      if (isEditing && editForm) {
                        const editTheatre = theatres.find((th) => th.id === editForm.theatreId) || theatres[0];
                        return (
                          <form
                            key={s.id}
                            onSubmit={handleSaveEditShowtime}
                            className="p-4 bg-[#08070D]/80 space-y-3 text-xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#B56CFF]">Editing {s.id}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingShowId(null);
                                  setEditForm(null);
                                }}
                                className="text-[#A9A1B5] hover:text-[#F5F2FA]"
                              >
                                Cancel
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <select
                                value={editForm.movieId}
                                onChange={(e) => setEditForm({ ...editForm, movieId: e.target.value })}
                                className="rounded bg-[#120D20] border border-white/15 px-2.5 py-1.5 text-[#F5F2FA]"
                              >
                                {movies.map((mv) => (
                                  <option key={mv.id} value={mv.id}>
                                    {mv.title}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={editForm.screenId}
                                onChange={(e) => setEditForm({ ...editForm, screenId: e.target.value })}
                                className="rounded bg-[#120D20] border border-white/15 px-2.5 py-1.5 text-[#F5F2FA]"
                              >
                                {(editTheatre?.screens || []).map((scr) => (
                                  <option key={scr.id} value={scr.id}>
                                    {scr.name}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={editForm.bookingStatus}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    bookingStatus: e.target.value as ShowtimeBookingStatus,
                                  })
                                }
                                className="rounded bg-[#120D20] border border-white/15 px-2.5 py-1.5 text-[#F5F2FA]"
                              >
                                <option value="open">Open</option>
                                <option value="paused">Paused</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                              <input
                                type="date"
                                value={editForm.date}
                                onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                                className="rounded bg-[#120D20] border border-white/15 px-2.5 py-1.5 font-mono-tabular text-[#F5F2FA]"
                              />
                              <input
                                type="time"
                                value={editForm.startTime}
                                onChange={(e) => setEditForm({ ...editForm, startTime: e.target.value })}
                                className="rounded bg-[#120D20] border border-white/15 px-2.5 py-1.5 font-mono-tabular text-[#F5F2FA]"
                              />
                              <input
                                type="number"
                                min={50}
                                max={5000}
                                value={editForm.pricing.Standard}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    pricing: {
                                      ...editForm.pricing,
                                      Standard: Math.max(50, Number(e.target.value) || 50),
                                    },
                                  })
                                }
                                aria-label="Standard price"
                                className="rounded bg-[#120D20] border border-white/15 px-2.5 py-1.5 font-mono-tabular text-[#D8B56A]"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="submit"
                                className="px-3.5 py-1.5 rounded bg-[#8B5CF6] text-[#F5F2FA] font-semibold"
                              >
                                Save Changes
                              </button>
                            </div>
                          </form>
                        );
                      }

                      return (
                        <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-sm text-[#F5F2FA]">{m?.title || s.movieId}</p>
                              <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-[#08070D] border border-white/10 text-[#D8B56A]">
                                {ses}
                              </span>
                              <span
                                className={`text-[10px] font-mono-tabular uppercase ${
                                  status === 'open'
                                    ? 'text-emerald-300'
                                    : status === 'paused'
                                      ? 'text-amber-300'
                                      : 'text-rose-300'
                                }`}
                              >
                                {status}
                              </span>
                            </div>
                            <p className="text-[#A9A1B5]">
                              {t?.shortName || t?.name} · {s.screenName} · {s.format} ·{' '}
                              <span className="font-mono-tabular text-[#F5F2FA]">
                                {s.availableSeatsCount ?? 80} open seats
                              </span>
                            </p>
                            <p className="font-mono-tabular text-[11px] text-[#A9A1B5]">
                              Std {formatINR(s.pricing.Standard)} · Exec {formatINR(s.pricing.Executive)} · VIP{' '}
                              {formatINR(s.pricing['VIP Recliner'])}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="font-mono-tabular text-[#D8B56A] mr-1">
                              {s.date} · {pred.startFormatted} → {pred.endFormatted}
                              {pred.crossesMidnight ? ' (+1d)' : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickStatusChange(s.id, status === 'open' ? 'paused' : 'open')
                              }
                              className="px-2.5 py-1 rounded border border-white/15 bg-[#08070D] text-[11px] text-[#A9A1B5] hover:text-[#F5F2FA]"
                            >
                              {status === 'open' ? 'Pause' : 'Open'}
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditingShowtime(s)}
                              className="p-1.5 rounded border border-white/15 bg-[#08070D] text-[#B56CFF] hover:border-[#8B5CF6]"
                              aria-label={`Edit showtime ${s.id}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteShowtime(s.id)}
                              className="p-1.5 rounded border border-rose-500/30 bg-[#08070D] text-rose-300 hover:bg-rose-500/10"
                              aria-label={`Delete showtime ${s.id}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'snacks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleAddSnack} className="lg:col-span-4 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">Add Concession Item</h2>
            <input
              type="text"
              required
              value={newSnackName}
              onChange={(e) => setNewSnackName(e.target.value)}
              placeholder="Snack Name"
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm text-[#F5F2FA]"
            />
            <div>
              <label className="block text-xs text-[#A9A1B5] mb-1">Price (Demo INR ₹)</label>
              <input
                type="number"
                step="10"
                min={20}
                value={newSnackPrice}
                onChange={(e) => setNewSnackPrice(Number(e.target.value) || 180)}
                className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm font-mono-tabular text-[#F5F2FA]"
              />
            </div>
            <button type="submit" className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]">
              Add Snack
            </button>
          </form>
          <div className="lg:col-span-8 rounded-xl border border-white/10 bg-[#120D20] divide-y divide-white/10">
            {snacks.map((snk) => (
              <div key={snk.id} className="p-4 flex items-center justify-between text-xs">
                <div>
                  <p className="text-sm font-semibold text-[#F5F2FA]">{snk.name}</p>
                  <p className="text-[#A9A1B5]">{snk.category} · {formatINR(snk.price)}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/snacks/${snk.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ available: !snk.available }),
                    });
                    await onRefreshAll();
                  }}
                  className={`px-3 py-1.5 rounded-md font-medium ${
                    snk.available ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/10 text-[#A9A1B5]'
                  }`}
                >
                  {snk.available ? 'Available' : 'Paused'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'bookings' && overview && (
        <div className="rounded-xl border border-white/10 bg-[#120D20] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[#A9A1B5]">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Guest</th>
                <th className="py-3 px-4">Movie & Seats</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {overview.bookings.map((b) => (
                <tr key={b.id}>
                  <td className="py-3 px-4 font-mono-tabular text-[#D8B56A]">{b.id}</td>
                  <td className="py-3 px-4 text-[#F5F2FA]">{b.userName}</td>
                  <td className="py-3 px-4 text-[#A9A1B5]">{b.movieTitle} ({b.seats.join(', ')})</td>
                  <td className="py-3 px-4 capitalize text-[#B56CFF]">{b.bookingStatus}</td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-[#F5F2FA]">{formatINR(b.totalAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------- FEATURE 20: AWS INTEGRATION & DEPLOYMENT CONSOLE ---------- */
export function AwsPage() {
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [logs, setLogs] = useState<ServerLogEntry[]>([]);
  const [healthStatus, setHealthStatus] = useState<string>('Checking...');
  const [loading, setLoading] = useState(false);

  const loadDiagnostics = async () => {
    setLoading(true);
    try {
      const [intRes, healthRes] = await Promise.all([
        apiFetch<{ integrations: IntegrationStatus; logs: ServerLogEntry[] }>('/api/integrations'),
        apiFetch<{ status: string; uptimeSeconds: number }>('/api/health'),
      ]);
      setIntegrations(intRes.integrations);
      setLogs(intRes.logs);
      setHealthStatus(`Healthy (${healthRes.status.toUpperCase()} · uptime ${healthRes.uptimeSeconds}s)`);
    } catch {
      setHealthStatus('Error querying health endpoint');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDiagnostics();
  }, []);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA] flex items-center gap-2.5">
            <Cloud className="w-6 h-6 text-[#B56CFF]" />
            <span>Local SQLite & Runtime Diagnostics</span>
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Zero-API-Key Local Mode active: powered by SQLite persistence, local assets, and server-side QR verification without requiring external credentials.
          </p>
        </div>

        <button
          type="button"
          onClick={loadDiagnostics}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Run Health Check</span>
        </button>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 text-[#F5F2FA] font-medium">
          <Activity className="w-4 h-4 text-emerald-300" />
          <span>Backend Health Endpoint (/api/health)</span>
        </span>
        <span className="font-mono-tabular text-xs text-emerald-300">{healthStatus}</span>
      </div>

      {integrations && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="rounded-xl border border-emerald-500/30 bg-[#120D20] p-5 space-y-1.5">
            <p className="text-xs text-[#A9A1B5] flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-emerald-300" />
              <span>Local SQLite Database</span>
            </p>
            <p className="text-sm font-semibold text-emerald-300">
              Active (server/data/movie_magic.db)
            </p>
            <p className="text-[11px] text-[#A9A1B5]">Relational tables, foreign keys & atomic locks enabled</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-1.5">
            <p className="text-xs text-[#A9A1B5]">Simulated Notifications</p>
            <p className="text-sm font-semibold text-[#F5F2FA]">
              {integrations.aws.sns.configured ? 'AWS SNS Connected' : 'Local SQLite Notification Inbox (No API key needed)'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-1.5">
            <p className="text-xs text-[#A9A1B5]">Security & Local Sessions</p>
            <p className="text-sm font-semibold text-[#F5F2FA]">
              Scrypt Password Hashing & Signed Tokens Active
            </p>
            <p className="text-[11px] text-[#A9A1B5]">100% self-contained local authentication</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-1.5">
            <p className="text-xs text-[#A9A1B5]">Server Runtime</p>
            <p className="text-sm font-mono-tabular text-[#F5F2FA]">{integrations.aws.ec2.runtime}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-1.5">
            <p className="text-xs text-[#A9A1B5]">Catalogue & Venue Mode</p>
            <p className="text-xs text-[#F5F2FA]">Local Offline Catalogue (Zero TMDB/Maps keys needed)</p>
            <p className="text-xs text-[#A9A1B5]">Includes Telugu, Hindi & Indian cinema demo listings</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-1.5">
            <p className="text-xs text-[#A9A1B5]">Checkout Mode</p>
            <p className="text-sm font-semibold text-[#D8B56A]">
              {integrations.stripe.configured ? integrations.stripe.label : 'DEMO PAYMENT (Simulated Locally)'}
            </p>
          </div>
        </div>
      )}

      {/* Sanitized Server Logs */}
      <div className="rounded-xl border border-white/10 bg-[#120D20] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#F5F2FA]">
            Structured Server Event Log (Secrets Redacted)
          </h2>
          <span className="font-mono-tabular text-xs text-[#A9A1B5]">{logs.length} entries</span>
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-white/5 font-mono-tabular text-xs">
          {logs.map((entry) => (
            <div key={entry.id} className="px-5 py-2.5 flex items-start justify-between gap-4">
              <div className="space-x-3">
                <span className={entry.level === 'error' ? 'text-rose-300' : 'text-[#B56CFF]'}>
                  [{entry.area}]
                </span>
                <span className="text-[#F5F2FA]">{entry.message}</span>
              </div>
              <span className="text-[#A9A1B5] shrink-0">
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
