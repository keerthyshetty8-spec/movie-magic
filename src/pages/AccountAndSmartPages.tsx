import { useEffect, useState } from 'react';
import { Accessibility, Bell, Check, CheckCircle2, Mail, MessageSquare, Wrench } from 'lucide-react';
import type {
  AccessibilityRequest,
  Booking,
  IntegrationStatus,
  NotificationRecord,
  SeatCondition,
  SeatMaintenanceReport,
  Theatre,
  UserProfile,
} from '../types';
import type { AppRoute } from '../lib/categories';
import { apiFetch } from '../lib/api';

/* ---------- FEATURE 15: NOTIFICATIONS (WEBSITE, EMAIL & SMS STATUS) ---------- */
interface NotificationsPageProps {
  notifications: NotificationRecord[];
  integrations: IntegrationStatus | null;
  user: UserProfile | null;
  onRefresh: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

export function NotificationsPage({
  notifications,
  integrations,
  user,
  onRefresh,
  onNavigate,
}: NotificationsPageProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#F5F2FA]">Sign In for Notifications</h1>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Sign In
        </button>
      </div>
    );
  }

  const markRead = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="border-b border-white/10 pb-6">
        <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
          Notifications & Delivery Channels
        </h1>
        <p className="text-sm text-[#A9A1B5] mt-1">
          In-app booking, cancellation, and snack updates with accurate Email (SMTP/SES) and SMS (AWS SNS) provider status.
        </p>
      </div>

      {/* Accurate Provider Status Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-4 space-y-1">
          <p className="text-xs text-[#A9A1B5] flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-[#B56CFF]" />
            <span>Website In-App Inbox</span>
          </p>
          <p className="text-sm font-semibold text-emerald-300">Active & Persisted</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-4 space-y-1">
          <p className="text-xs text-[#A9A1B5] flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-[#D8B56A]" />
            <span>Email Provider (SMTP / SES)</span>
          </p>
          <p className="text-sm font-semibold text-[#D8B56A]">
            {integrations?.notifications.emailProviderConfigured
              ? 'Configured & Active'
              : 'Demo Simulated (Not Configured)'}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-4 space-y-1">
          <p className="text-xs text-[#A9A1B5] flex items-center gap-1.5">
            <MessageSquare className="w-3.5 h-3.5 text-[#D8B56A]" />
            <span>SMS Provider (AWS SNS)</span>
          </p>
          <p className="text-sm font-semibold text-[#D8B56A]">
            {integrations?.notifications.smsProviderConfigured
              ? 'Configured & Active'
              : 'Demo Simulated (Not Configured)'}
          </p>
        </div>
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-12 text-center text-sm text-[#A9A1B5]">
          No notifications yet. Confirm a booking or snack order to receive live updates.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.read
                  ? 'border-white/10 bg-[#120D20]/60'
                  : 'border-[#8B5CF6]/50 bg-[#120D20]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A9A1B5]">
                  <span className="capitalize text-[#D8B56A] font-medium">{n.type}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{new Date(n.createdAt).toLocaleString()}</span>
                  <span aria-hidden="true">·</span>
                  <span>Email: {n.channels.email.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span>SMS: {n.channels.sms.replace('_', ' ')}</span>
                </div>
                <h2 className="font-display text-base font-semibold text-[#F5F2FA]">{n.title}</h2>
                <p className="text-sm text-[#A9A1B5]">{n.message}</p>
              </div>

              {!n.read && (
                <button
                  type="button"
                  disabled={busyId === n.id}
                  onClick={() => markRead(n.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-[#F5F2FA] shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Mark Read</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- FEATURE 18: SMART ACCESSIBILITY ASSISTANT ---------- */
interface AccessibilityPageProps {
  theatres: Theatre[];
  bookings: Booking[];
  user: UserProfile | null;
  onNavigate: (route: AppRoute) => void;
}

export function AccessibilityPage({
  theatres,
  bookings,
  user,
  onNavigate,
}: AccessibilityPageProps) {
  const [selectedTheatreId, setSelectedTheatreId] = useState(theatres[0]?.id || '');
  const [requestType, setRequestType] = useState<AccessibilityRequest['requestType']>('wheelchair_escort');
  const [bookingId, setBookingId] = useState('');
  const [details, setDetails] = useState('');
  const [requests, setRequests] = useState<AccessibilityRequest[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRequests = async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ requests: AccessibilityRequest[] }>('/api/accessibility');
      setRequests(res.requests);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadRequests();
  }, [user?.id]);

  const theatre = theatres.find((t) => t.id === selectedTheatreId) || theatres[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNavigate('auth');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/accessibility', {
        method: 'POST',
        body: JSON.stringify({
          theatreId: selectedTheatreId,
          bookingId: bookingId || undefined,
          requestType,
          details,
        }),
      });
      setDetails('');
      setNotice('Accessibility assistance request logged with theatre concierge.');
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="border-b border-white/10 pb-6">
        <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
          Smart Accessibility Assistant
        </h1>
        <p className="text-sm text-[#A9A1B5] mt-1">
          Wheelchair seat recommendations, elevator and accessible washroom specs, and direct concierge support.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Venue Accessibility Guide */}
        <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#A9A1B5]">Inspect Venue Accessibility</label>
            <select
              value={selectedTheatreId}
              onChange={(e) => setSelectedTheatreId(e.target.value)}
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA]"
            >
              {theatres.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {theatre && (
            <>
              <div className="rounded-lg bg-[#08070D] border border-sky-400/35 p-4 space-y-2">
                <p className="text-xs font-semibold text-sky-300 flex items-center gap-2">
                  <Accessibility className="w-4 h-4" />
                  <span>Recommended Wheelchair & Companion Seats</span>
                </p>
                <p className="font-mono-tabular text-sm text-[#F5F2FA]">
                  Row A (Front Step-Free Entry): A1, A2, A9, A10
                </p>
                <p className="font-mono-tabular text-sm text-[#F5F2FA]">
                  Row F (Mid-Auditorium Elevator Landing): F1, F10
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#F5F2FA]">Verified Theatre Facilities</p>
                <ul className="space-y-2 text-sm text-[#A9A1B5]">
                  {theatre.accessibilityFeatures.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#B56CFF] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>

        {/* Assistance Request Form */}
        <div className="lg:col-span-6 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-5">
          <h2 className="font-display text-xl font-semibold text-[#F5F2FA]">
            Request On-Site Assistance
          </h2>

          {error && (
            <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs text-[#A9A1B5] mb-1">Assistance Type</label>
              <select
                value={requestType}
                onChange={(e) => setRequestType(e.target.value as AccessibilityRequest['requestType'])}
                className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA]"
              >
                <option value="wheelchair_escort">Wheelchair Arrival Escort</option>
                <option value="accessible_seating">Accessible Seating / Companion Setup</option>
                <option value="assistive_listening">Closed-Caption & Assistive Listening Kit</option>
                <option value="lift_assistance">Dedicated Lift & Ramp Priority</option>
              </select>
            </div>

            {bookings.length > 0 && (
              <div>
                <label className="block text-xs text-[#A9A1B5] mb-1">Link Booking (Optional)</label>
                <select
                  value={bookingId}
                  onChange={(e) => setBookingId(e.target.value)}
                  className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA]"
                >
                  <option value="">No specific booking</option>
                  {bookings.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.id} — {b.movieTitle} ({b.seats.join(', ')})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs text-[#A9A1B5] mb-1">Details for Concierge</label>
              <textarea
                required
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Arrival time, mobility requirements, or headset preference..."
                className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
            >
              {submitting ? 'Submitting...' : user ? 'Submit Assistance Request' : 'Sign In to Request Assistance'}
            </button>
          </form>

          {requests.length > 0 && (
            <div className="border-t border-white/10 pt-4 space-y-2.5">
              <p className="text-xs font-semibold text-[#F5F2FA]">Your Accessibility Requests</p>
              {requests.map((r) => (
                <div key={r.id} className="rounded-lg bg-[#08070D] border border-white/10 p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#D8B56A] capitalize">
                      {r.requestType.replace(/_/g, ' ')}
                    </span>
                    <span className="capitalize text-[#B56CFF]">{r.status}</span>
                  </div>
                  <p className="text-[#A9A1B5]">{r.details}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- FEATURE 19: SMART SEAT MAINTENANCE ---------- */
interface MaintenancePageProps {
  theatres: Theatre[];
  user: UserProfile | null;
  onNavigate: (route: AppRoute) => void;
}

export function MaintenancePage({ theatres, user, onNavigate }: MaintenancePageProps) {
  const [reports, setReports] = useState<SeatMaintenanceReport[]>([]);
  const [theatreId, setTheatreId] = useState(theatres[0]?.id || '');
  const [screenId, setScreenId] = useState(theatres[0]?.screens[0]?.id || '');
  const [seatId, setSeatId] = useState('C4');
  const [condition, setCondition] = useState<SeatCondition>('Clean');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isPrivileged = user?.role === 'staff' || user?.role === 'admin';

  const loadReports = async () => {
    if (!isPrivileged) return;
    try {
      const res = await apiFetch<{ reports: SeatMaintenanceReport[] }>('/api/seats/maintenance');
      setReports(res.reports);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadReports();
  }, [user?.role]);

  if (!isPrivileged) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#F5F2FA]">
          Staff or Admin Access Required
        </h1>
        <p className="text-sm text-[#A9A1B5]">
          Smart Seat Maintenance controls are restricted to theatre staff and administrators.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Switch to Demo Staff / Admin
        </button>
      </div>
    );
  }

  const activeTheatre = theatres.find((t) => t.id === theatreId) || theatres[0];

  const handleUpdateSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/seats/maintenance', {
        method: 'POST',
        body: JSON.stringify({ theatreId, screenId, seatId, condition, note }),
      });
      setNote('');
      setNotice(`Seat ${seatId.toUpperCase()} updated to "${condition}". Damaged & Unavailable seats are automatically blocked from booking.`);
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update seat condition.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="border-b border-white/10 pb-6">
        <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
          Smart Seat Maintenance
        </h1>
        <p className="text-sm text-[#A9A1B5] mt-1">
          Track Clean, Needs Cleaning, Damaged, and Unavailable seats. Damaged & Unavailable seats cannot be booked.
        </p>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleUpdateSeat}
          className="lg:col-span-5 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA] flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#D8B56A]" />
            <span>Update Seat Condition</span>
          </h2>

          <div>
            <label className="block text-xs text-[#A9A1B5] mb-1">Theatre</label>
            <select
              value={theatreId}
              onChange={(e) => {
                const next = theatres.find((t) => t.id === e.target.value);
                setTheatreId(e.target.value);
                if (next?.screens[0]) setScreenId(next.screens[0].id);
              }}
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm text-[#F5F2FA]"
            >
              {theatres.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#A9A1B5] mb-1">Screen</label>
            <select
              value={screenId}
              onChange={(e) => setScreenId(e.target.value)}
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm text-[#F5F2FA]"
            >
              {activeTheatre?.screens.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#A9A1B5] mb-1">Seat ID (A1–H10)</label>
              <input
                type="text"
                required
                value={seatId}
                onChange={(e) => setSeatId(e.target.value.toUpperCase())}
                placeholder="E8"
                className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm font-mono-tabular text-[#F5F2FA]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A9A1B5] mb-1">Condition</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as SeatCondition)}
                className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm text-[#F5F2FA]"
              >
                <option value="Clean">Clean</option>
                <option value="Needs Cleaning">Needs Cleaning</option>
                <option value="Damaged">Damaged (Blocks Booking)</option>
                <option value="Unavailable">Unavailable (Blocks Booking)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#A9A1B5] mb-1">Inspection Note</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Recliner hinge checked / spill cleared"
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-sm text-[#F5F2FA]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
          >
            {saving ? 'Saving...' : 'Save Seat Status'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">
            Maintenance Reports ({reports.length})
          </h2>
          {reports.length === 0 ? (
            <p className="text-sm text-[#A9A1B5]">All auditorium seats are currently clean and operational.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {reports.map((rep) => (
                <div key={rep.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#F5F2FA]">
                      <span className="font-mono-tabular text-[#D8B56A]">{rep.seatId}</span> · {rep.theatreName} ({rep.screenName})
                    </p>
                    <p className="text-xs text-[#A9A1B5]">{rep.note}</p>
                    <p className="text-[11px] text-[#A9A1B5]">
                      Reported by {rep.reportedBy} · {new Date(rep.reportedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`text-xs font-semibold block ${
                        rep.resolved
                          ? 'text-emerald-300'
                          : rep.condition === 'Damaged' || rep.condition === 'Unavailable'
                          ? 'text-rose-300'
                          : 'text-[#D8B56A]'
                      }`}
                    >
                      {rep.resolved ? 'Resolved (Clean)' : rep.condition}
                    </span>
                    {!rep.resolved && (
                      <button
                        type="button"
                        onClick={() => {
                          setTheatreId(rep.theatreId);
                          setScreenId(rep.screenId);
                          setSeatId(rep.seatId);
                          setCondition('Clean');
                        }}
                        className="text-[11px] text-[#B56CFF] hover:underline"
                      >
                        Mark Clean
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
