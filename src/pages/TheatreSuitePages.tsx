import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Clock,
  ArrowUpDown,
  Compass,
  Ticket,
  CheckCircle2,
  Info,
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { IntegrationStatus, Movie, SeatTier, ShowSessionConfig, Showtime, Theatre } from '../types';
import {
  DEFAULT_SHOW_SESSIONS,
  classifyShowSession,
  formatDateLabel,
  formatSessionRange,
  predictMovieEndTime,
} from '../lib/timeUtils';
import { ArtworkRenderer } from '../components/ArtworkRenderer';
import { formatINR } from '../lib/currency';

const Auditorium3DExplorer = lazy(() =>
  import('../components/Auditorium3DExplorer').then((m) => ({
    default: m.Auditorium3DExplorer,
  })),
);

/* ---------- FEATURE 3: THEATRE DISCOVERY, DETAIL VIEW & SHOWTIMES ---------- */
interface TheatresPageProps {
  theatres: Theatre[];
  movies: Movie[];
  showtimes: Showtime[];
  sessionConfigs?: ShowSessionConfig[];
  integrations: IntegrationStatus | null;
  initialTheatreId?: string;
  onSelectShowtime: (showtimeId: string) => void;
  onOpenExplorer: (theatreId: string) => void;
}

export function TheatresPage({
  theatres,
  movies,
  showtimes,
  sessionConfigs,
  integrations,
  initialTheatreId,
  onSelectShowtime,
  onOpenExplorer,
}: TheatresPageProps) {
  const sessions = sessionConfigs && sessionConfigs.length === 5 ? sessionConfigs : DEFAULT_SHOW_SESSIONS;
  const availableDates = useMemo(() => Array.from(new Set(showtimes.map((s) => s.date))).sort(), [showtimes]);
  const [selectedDate, setSelectedDate] = useState(availableDates[0] || '');
  const [selectedTheatreId, setSelectedTheatreId] = useState(initialTheatreId || 'all');
  const [detailTheatreId, setDetailTheatreId] = useState<string | null>(initialTheatreId || null);

  useEffect(() => {
    if (!selectedDate && availableDates[0]) {
      setSelectedDate(availableDates[0]);
    }
  }, [availableDates, selectedDate]);

  useEffect(() => {
    if (initialTheatreId) {
      setDetailTheatreId(initialTheatreId);
    }
  }, [initialTheatreId]);

  const detailTheatre = detailTheatreId ? theatres.find((t) => t.id === detailTheatreId) : null;

  if (detailTheatre) {
    const theatreShows = showtimes
      .filter((s) => s.theatreId === detailTheatre.id && (!selectedDate || s.date === selectedDate))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    return (
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setDetailTheatreId(null)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#120D20] border border-white/15 text-[#F5F2FA] hover:border-[#8B5CF6]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Demo Theatres</span>
            </button>
            <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">{detailTheatre.name}</h1>
            <p className="text-sm text-[#A9A1B5] flex flex-wrap items-center gap-2">
              <MapPin className="w-4 h-4 text-[#D8B56A]" />
              <span>{detailTheatre.district} · {detailTheatre.address} · {detailTheatre.city}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenExplorer(detailTheatre.id)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#D8B56A] text-[#08070D] hover:bg-[#e7c77f]"
          >
            <Compass className="w-4 h-4" />
            <span>Launch 360° 3D Auditorium Explorer</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-5">
            <div className="aspect-[16/10] rounded-xl overflow-hidden border border-white/10 bg-[#120D20]">
              <ArtworkRenderer
                src={detailTheatre.imageUrl}
                alt={detailTheatre.name}
                title={detailTheatre.name}
                className="w-full h-full"
              />
            </div>

            <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">
                Auditorium Screens ({detailTheatre.screens.length})
              </h2>
              <div className="space-y-2">
                {detailTheatre.screens.map((scr) => (
                  <div
                    key={scr.id}
                    className="rounded-lg bg-[#08070D] border border-white/10 px-4 py-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F5F2FA]">{scr.name}</p>
                      <p className="text-[#A9A1B5]">{scr.format}</p>
                    </div>
                    <span className="font-mono-tabular text-[#D8B56A]">{scr.capacity} seats</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#120D20] p-5 space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">
                Accessibility & Concierge Services
              </h2>
              <ul className="space-y-2 text-xs text-[#A9A1B5]">
                {detailTheatre.accessibilityFeatures.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-semibold text-[#F5F2FA]">
                  Showtimes at {detailTheatre.shortName}
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {availableDates.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelectedDate(d)}
                      className={`px-3 py-1 rounded-md text-xs font-mono-tabular ${
                        selectedDate === d ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'bg-[#08070D] text-[#A9A1B5]'
                      }`}
                    >
                      {formatDateLabel(d)}
                    </button>
                  ))}
                </div>
              </div>

              {theatreShows.length === 0 ? (
                <p className="text-xs text-[#A9A1B5]">No showtimes scheduled on {selectedDate}. Try another date.</p>
              ) : (
                <div className="space-y-4">
                  {sessions.map((cfg) => {
                    const sessionShows = theatreShows.filter(
                      (s) => classifyShowSession(s.startTime, sessions) === cfg.id,
                    );
                    if (sessionShows.length === 0) return null;
                    return (
                      <div key={cfg.id} className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs border-b border-white/10 pb-1.5">
                          <span className="font-semibold text-[#F5F2FA]">{cfg.label} Shows</span>
                          <span className="font-mono-tabular text-[11px] text-[#A9A1B5]">
                            {formatSessionRange(cfg)}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {sessionShows.map((shw) => {
                            const movie = movies.find((m) => m.id === shw.movieId);
                            const pred = predictMovieEndTime(
                              shw.date,
                              shw.startTime,
                              shw.durationMin,
                              shw.intervalMin,
                            );
                            const status = shw.bookingStatus ?? 'open';
                            const openSeats = shw.availableSeatsCount ?? 80;
                            const disabled = status !== 'open' || openSeats <= 0;
                            return (
                              <button
                                key={shw.id}
                                type="button"
                                disabled={disabled}
                                onClick={() => onSelectShowtime(shw.id)}
                                className={`text-left rounded-lg border p-3.5 transition-colors space-y-1.5 ${
                                  disabled
                                    ? 'border-white/10 bg-[#08070D]/60 opacity-55 cursor-not-allowed'
                                    : 'border-white/10 bg-[#08070D] hover:border-[#8B5CF6]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-[#F5F2FA] truncate">
                                    {movie?.title || shw.movieId}
                                  </span>
                                  <span className="font-mono-tabular text-[#D8B56A] shrink-0">
                                    From {formatINR(shw.pricing.Standard)}
                                  </span>
                                </div>
                                <p className="font-mono-tabular text-sm font-bold text-[#B56CFF]">
                                  {pred.startFormatted} → {pred.endFormatted}
                                  {pred.crossesMidnight ? ' (+1d)' : ''}
                                </p>
                                <p className="text-[11px] text-[#A9A1B5] flex items-center justify-between gap-2">
                                  <span className="truncate">
                                    {shw.screenName} · {shw.format} · {shw.language}
                                  </span>
                                  <span
                                    className={`font-mono-tabular shrink-0 ${
                                      status === 'cancelled'
                                        ? 'text-rose-300'
                                        : status === 'paused'
                                          ? 'text-amber-300'
                                          : openSeats <= 10
                                            ? 'text-amber-300'
                                            : 'text-emerald-300'
                                    }`}
                                  >
                                    {status === 'cancelled'
                                      ? 'Cancelled'
                                      : status === 'paused'
                                        ? 'Paused'
                                        : openSeats <= 0
                                          ? 'Sold Out'
                                          : `${openSeats} open`}
                                  </span>
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#F5F2FA]">
                Venue Facilities ({detailTheatre.facilities.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {detailTheatre.facilities.map((fac) => (
                  <div key={fac.id} className="rounded-lg bg-[#08070D] border border-white/10 p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#F5F2FA]">{fac.name}</p>
                      <span className="text-[11px] text-[#D8B56A] capitalize">{fac.category.replace('_', ' ')}</span>
                    </div>
                    <p className="text-xs text-[#A9A1B5]">{fac.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const visibleTheatres = theatres.filter((t) => selectedTheatreId === 'all' || t.id === selectedTheatreId);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Theatre Discovery & Showtimes
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Fictional demonstration venues labeled clearly as Demo Theatres. Click any venue for full details or select a showtime.
          </p>
        </div>
        <span className="text-xs text-[#D8B56A]">
          {integrations?.googleMaps.label || 'Map Setup Optional'}
        </span>
      </div>

      {/* Date & Venue Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#120D20] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#A9A1B5] mr-1">Show Date:</span>
          {availableDates.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDate(d)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono-tabular font-medium ${
                selectedDate === d ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'bg-[#08070D] text-[#A9A1B5] border border-white/10'
              }`}
            >
              {formatDateLabel(d)}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by theatre"
          value={selectedTheatreId}
          onChange={(e) => setSelectedTheatreId(e.target.value)}
          className="rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2 text-xs text-[#F5F2FA]"
        >
          <option value="all">All Demo Theatres ({theatres.length})</option>
          {theatres.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Theatre Cards */}
      <div className="space-y-6">
        {visibleTheatres.map((theatre) => {
          const shows = showtimes
            .filter((s) => s.theatreId === theatre.id && (!selectedDate || s.date === selectedDate))
            .sort((a, b) => a.startTime.localeCompare(b.startTime));
          return (
            <div
              key={theatre.id}
              className="rounded-xl border border-white/10 bg-[#120D20] overflow-hidden grid grid-cols-1 lg:grid-cols-12"
            >
              <div className="lg:col-span-4 relative min-h-[220px]">
                <ArtworkRenderer src={theatre.imageUrl} alt={theatre.name} title={theatre.name} className="w-full h-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#120D20] via-transparent to-transparent" />
              </div>

              <div className="lg:col-span-8 p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-[#D8B56A] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{theatre.district} · {theatre.address}</span>
                    </p>
                    <h2 className="font-display text-2xl font-bold text-[#F5F2FA]">{theatre.name}</h2>
                    <p className="text-xs text-[#A9A1B5] font-mono-tabular">
                      Coordinates: {theatre.coordinates.lat.toFixed(4)}, {theatre.coordinates.lng.toFixed(4)} · {theatre.screens.length} screens
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDetailTheatreId(theatre.id)}
                      className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
                    >
                      Theatre Detail Page
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenExplorer(theatre.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D8B56A] text-[#08070D] hover:bg-[#e7c77f]"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>360° 3D View</span>
                    </button>
                  </div>
                </div>

                {/* Showtimes grouped by session */}
                <div className="space-y-3.5 pt-3 border-t border-white/10">
                  <p className="text-xs font-semibold text-[#F5F2FA]">
                    Showtimes for {selectedDate ? formatDateLabel(selectedDate) : 'Upcoming'} ({shows.length})
                  </p>
                  {shows.length === 0 ? (
                    <p className="text-xs text-[#A9A1B5]">No showtimes on this date. Switch date above.</p>
                  ) : (
                    <div className="space-y-3">
                      {sessions.map((cfg) => {
                        const sessionShows = shows.filter(
                          (s) => classifyShowSession(s.startTime, sessions) === cfg.id,
                        );
                        if (sessionShows.length === 0) return null;
                        return (
                          <div key={cfg.id} className="space-y-2">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-[#D8B56A]">{cfg.label}</span>
                              <span className="font-mono-tabular text-[#A9A1B5]">
                                {formatSessionRange(cfg)}
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                              {sessionShows.map((shw) => {
                                const movie = movies.find((m) => m.id === shw.movieId);
                                const pred = predictMovieEndTime(
                                  shw.date,
                                  shw.startTime,
                                  shw.durationMin,
                                  shw.intervalMin,
                                );
                                const status = shw.bookingStatus ?? 'open';
                                const openSeats = shw.availableSeatsCount ?? 80;
                                const disabled = status !== 'open' || openSeats <= 0;
                                return (
                                  <button
                                    key={shw.id}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => onSelectShowtime(shw.id)}
                                    className={`text-left rounded-lg border p-3 transition-colors space-y-1 ${
                                      disabled
                                        ? 'border-white/10 bg-[#08070D]/60 opacity-55 cursor-not-allowed'
                                        : 'border-white/10 bg-[#08070D] hover:border-[#8B5CF6]'
                                    }`}
                                  >
                                    <p className="text-xs font-semibold text-[#F5F2FA] truncate">
                                      {movie?.title || shw.movieId}
                                    </p>
                                    <p className="font-mono-tabular text-xs font-bold text-[#B56CFF]">
                                      {pred.startFormatted} → {pred.endFormatted}
                                      {pred.crossesMidnight ? ' (+1d)' : ''}
                                    </p>
                                    <p className="text-[11px] text-[#A9A1B5] flex items-center justify-between gap-2">
                                      <span className="truncate">
                                        {shw.screenName} · {formatINR(shw.pricing.Standard)}
                                      </span>
                                      <span
                                        className={`font-mono-tabular shrink-0 ${
                                          status === 'cancelled'
                                            ? 'text-rose-300'
                                            : status === 'paused'
                                              ? 'text-amber-300'
                                              : openSeats <= 10
                                                ? 'text-amber-300'
                                                : 'text-emerald-300'
                                        }`}
                                      >
                                        {status === 'cancelled'
                                          ? 'Cancelled'
                                          : status === 'paused'
                                            ? 'Paused'
                                            : openSeats <= 0
                                              ? 'Sold Out'
                                              : `${openSeats} seats`}
                                      </span>
                                    </p>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- FEATURE 4: MOVIE TIMING & END-TIME PREDICTOR ---------- */
interface PredictorPageProps {
  showtimes: Showtime[];
  movies: Movie[];
  theatres: Theatre[];
}

export function PredictorPage({ showtimes, movies, theatres }: PredictorPageProps) {
  const [selectedId, setSelectedId] = useState(showtimes[0]?.id || '');
  const [customStart, setCustomStart] = useState('22:30');
  const [customDuration, setCustomDuration] = useState(148);
  const [customInterval, setCustomInterval] = useState(15);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(t);
  }, []);

  const selectedShow = showtimes.find((s) => s.id === selectedId) || showtimes[0];
  const selectedMovie = movies.find((m) => m.id === selectedShow?.movieId);
  const selectedTheatre = theatres.find((t) => t.id === selectedShow?.theatreId);

  const showPred = selectedShow
    ? predictMovieEndTime(selectedShow.date, selectedShow.startTime, selectedShow.durationMin, selectedShow.intervalMin, nowMs)
    : null;
  const customPred = predictMovieEndTime(
    new Date().toISOString().slice(0, 10),
    customStart,
    customDuration,
    customInterval,
    nowMs,
  );

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="border-b border-white/10 pb-6">
        <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
          Movie Timing & End-Time Predictor
        </h1>
        <p className="text-sm text-[#A9A1B5] mt-1">
          Formula: Expected End Time = Start Time + Movie Duration + Interval (midnight crossover aware).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-6">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#A9A1B5]">
              Select Admin-Managed Showtime
            </label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA]"
            >
              {showtimes.map((s) => {
                const m = movies.find((mv) => mv.id === s.movieId);
                const t = theatres.find((th) => th.id === s.theatreId);
                return (
                  <option key={s.id} value={s.id}>
                    {m?.title} — {t?.shortName} ({s.date} · {s.startTime})
                  </option>
                );
              })}
            </select>
          </div>

          {selectedShow && showPred && (
            <div className="space-y-6">
              <div className="border-t border-white/10 pt-4 space-y-1">
                <p className="text-xs text-[#D8B56A]">
                  {selectedTheatre?.name} · {selectedShow.screenName}
                </p>
                <h2 className="font-display text-2xl font-bold text-[#F5F2FA]">
                  {selectedMovie?.title}
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="rounded-lg bg-[#08070D] border border-white/10 p-4">
                  <p className="text-xs text-[#A9A1B5]">Start Time</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#F5F2FA] mt-1">
                    {showPred.startFormatted}
                  </p>
                </div>
                <div className="rounded-lg bg-[#08070D] border border-white/10 p-4">
                  <p className="text-xs text-[#A9A1B5]">Runtime</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#F5F2FA] mt-1">
                    {selectedShow.durationMin}m
                  </p>
                </div>
                <div className="rounded-lg bg-[#08070D] border border-white/10 p-4">
                  <p className="text-xs text-[#A9A1B5]">Interval</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#B56CFF] mt-1">
                    {selectedShow.intervalMin}m
                  </p>
                </div>
                <div className="rounded-lg bg-[#08070D] border border-[#D8B56A]/40 p-4">
                  <p className="text-xs text-[#D8B56A]">Estimated End Time</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#D8B56A] mt-1">
                    {showPred.endFormatted}
                  </p>
                  {showPred.crossesMidnight && (
                    <p className="text-[11px] text-[#B56CFF] mt-0.5">Next Day (+1)</p>
                  )}
                </div>
              </div>

              <div className="rounded-lg bg-[#08070D] border border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[#F5F2FA] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#8B5CF6]" />
                    <span>
                      {showPred.status === 'upcoming' && `Starts in ${showPred.minutesUntilStart} mins`}
                      {showPred.status === 'in_progress' && `Show in progress · ${showPred.remainingMinutes} mins remaining`}
                      {showPred.status === 'ended' && 'Screening completed'}
                    </span>
                  </p>
                  <p className="text-xs text-[#A9A1B5]">
                    Estimated interval break around {showPred.intervalStartFormatted} · Total seat occupancy {showPred.totalMinutes} mins
                  </p>
                </div>
                <span className="text-[11px] font-mono-tabular text-[#D8B56A]">Estimated Time</span>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">
              Custom End-Time & Midnight Calculator
            </h2>
            <p className="text-xs text-[#A9A1B5] mt-1">
              Test late-night showtimes crossing midnight cleanly.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs text-[#A9A1B5] mb-1">Start Time (24h)</label>
              <input
                type="time"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2 text-sm font-mono-tabular text-[#F5F2FA]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A9A1B5] mb-1">Duration (mins)</label>
                <input
                  type="number"
                  min={30}
                  max={320}
                  value={customDuration}
                  onChange={(e) => setCustomDuration(Math.max(30, Number(e.target.value) || 120))}
                  className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2 text-sm font-mono-tabular text-[#F5F2FA]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A9A1B5] mb-1">Interval (mins)</label>
                <input
                  type="number"
                  min={0}
                  max={45}
                  value={customInterval}
                  onChange={(e) => setCustomInterval(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2 text-sm font-mono-tabular text-[#F5F2FA]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-[#08070D] border border-[#8B5CF6]/40 p-4 space-y-1.5">
            <p className="text-xs text-[#A9A1B5]">Estimated End Time</p>
            <p className="font-mono-tabular text-2xl font-bold text-[#F5F2FA]">
              {customPred.endFormatted}
              {customPred.crossesMidnight && (
                <span className="ml-2 text-xs text-[#D8B56A] font-normal">(Crosses Midnight · +1 Day)</span>
              )}
            </p>
            <p className="text-xs text-[#A9A1B5] font-mono-tabular">
              Total duration: {customPred.totalMinutes} mins · Interval around {customPred.intervalStartFormatted}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- FEATURE 5: THEATRE 360° / 3D EXPLORER & INTERACTIVE GALLERY MODE ---------- */
interface ExplorerPageProps {
  theatres: Theatre[];
  initialTheatreId?: string;
}

const FACILITY_HOTSPOTS: Record<string, Array<{ label: string; x: number; y: number; note: string }>> = {
  exterior: [
    { label: 'Valet & Drop-Off Bay', x: 24, y: 66, note: 'Step-free heated curb ramp for effortless wheelchair boarding.' },
    { label: 'Digital Marquee Canopy', x: 64, y: 30, note: 'High-contrast showtime & accessibility status signage.' },
  ],
  lobby: [
    { label: 'Express QR Kiosks', x: 28, y: 58, note: 'Touchless ticket pickup & seat delivery check-in desk.' },
    { label: 'Velvet Lounge Atrium', x: 68, y: 46, note: 'Low-glare ambient lighting with acoustic baffle ceiling.' },
  ],
  food_court: [
    { label: 'Seat-Delivery Dispatch Counter', x: 35, y: 50, note: 'Orders placed on mobile dispatch directly from here to your seat.' },
    { label: 'Artisan Popcorn & Beverage Bar', x: 70, y: 40, note: 'Fresh buttered, cheese & caramel popcorn, fries, burgers, pizza & drinks.' },
  ],
};

export function ExplorerPage({ theatres, initialTheatreId }: ExplorerPageProps) {
  const [selectedTheatreId, setSelectedTheatreId] = useState(initialTheatreId || theatres[0]?.id || '');
  const theatre = theatres.find((t) => t.id === selectedTheatreId) || theatres[0];
  const [selectedFacilityId, setSelectedFacilityId] = useState(theatre?.facilities[0]?.id || '');
  const [galleryZoom, setGalleryZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });
  const [activeHotspotIdx, setActiveHotspotIdx] = useState(0);

  const facility = theatre?.facilities.find((f) => f.id === selectedFacilityId) || theatre?.facilities[0];

  useEffect(() => {
    setGalleryZoom(1);
    setPanOffset({ x: 0, y: 0 });
    setActiveHotspotIdx(0);
  }, [selectedFacilityId, selectedTheatreId]);

  if (!theatre) return null;

  const galleryHotspots = (facility && FACILITY_HOTSPOTS[facility.category]) || [
    {
      label: facility?.name || 'Venue Feature',
      x: 50,
      y: 48,
      note: facility?.description || 'Interactive facility guide point.',
    },
  ];
  const currentHotspot = galleryHotspots[activeHotspotIdx] || galleryHotspots[0];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Theatre 360° 3D Explorer & Facilities Tour
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Inspect the auditorium with interactive 360° 3D camera hotspots and explore venue facilities with Gallery Mode zoom.
          </p>
        </div>
        <select
          aria-label="Choose demo theatre"
          value={theatre.id}
          onChange={(e) => {
            const next = theatres.find((t) => t.id === e.target.value);
            setSelectedTheatreId(e.target.value);
            if (next?.facilities[0]) setSelectedFacilityId(next.facilities[0].id);
          }}
          className="rounded-lg bg-[#120D20] border border-white/15 px-3.5 py-2 text-sm text-[#F5F2FA]"
        >
          {theatres.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Honest 360/3D Distinction Note */}
      <div className="rounded-lg border border-[#D8B56A]/30 bg-[#120D20] px-4 py-3 flex items-start gap-3 text-xs text-[#A9A1B5]">
        <Info className="w-4 h-4 text-[#D8B56A] shrink-0 mt-0.5" />
        <p>
          The interactive auditorium viewport below is a true Three.js 360° 3D spatial model with drag orbit, zoom, and hotspot navigation.
          Exterior, lobby, and concession rooms display interactive Gallery Mode still photographs (honestly labeled, not simulated 360° panoramas).
        </p>
      </div>

      {/* 3D Auditorium Explorer */}
      <Suspense
        fallback={
          <div className="h-[460px] rounded-xl border border-white/10 bg-[#120D20] flex items-center justify-center text-sm text-[#A9A1B5]">
            Loading 3D Auditorium Explorer...
          </div>
        }
      >
        <Auditorium3DExplorer
          theatreName={theatre.name}
          screenName={theatre.screens[0]?.name}
          highlightedSeats={['A1', 'A2', 'A9', 'A10', 'F1', 'F10']}
          fallbackImageUrl={theatre.auditoriumImageUrl}
        />
      </Suspense>

      {/* Interactive Facility Directory + Gallery Mode Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
        <div className="lg:col-span-5 space-y-2">
          <h2 className="font-display text-xl font-semibold text-[#F5F2FA] mb-3">
            Venue Spaces & Facilities ({theatre.facilities.length})
          </h2>
          {theatre.facilities.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSelectedFacilityId(f.id)}
              className={`w-full text-left p-4 rounded-xl border transition-colors ${
                facility?.id === f.id
                  ? 'border-[#8B5CF6] bg-[#120D20]'
                  : 'border-white/10 bg-[#120D20]/60 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#F5F2FA]">{f.name}</span>
                <span className="text-[11px] text-[#D8B56A] capitalize">{f.category.replace('_', ' ')}</span>
              </div>
              <p className="text-xs text-[#A9A1B5] mt-1 line-clamp-2">{f.description}</p>
            </button>
          ))}
        </div>

        {facility && (
          <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#120D20] overflow-hidden flex flex-col">
            {facility.imageUrl && (
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#08070D]">
                <div
                  onPointerDown={(e) => {
                    if (galleryZoom <= 1) return;
                    setDragging(true);
                    setDragOrigin({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
                  }}
                  onPointerMove={(e) => {
                    if (!dragging) return;
                    setPanOffset({
                      x: Math.max(-140, Math.min(140, e.clientX - dragOrigin.x)),
                      y: Math.max(-90, Math.min(90, e.clientY - dragOrigin.y)),
                    });
                  }}
                  onPointerUp={() => setDragging(false)}
                  onPointerLeave={() => setDragging(false)}
                  className={`w-full h-full relative ${galleryZoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
                  style={{
                    transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${galleryZoom})`,
                    transition: dragging ? 'none' : 'transform 200ms ease-out',
                  }}
                >
                  <ArtworkRenderer src={facility.imageUrl} alt={facility.name} title={facility.name} className="w-full h-full" />

                  {/* Interactive Photo Hotspots */}
                  {galleryHotspots.map((hs, idx) => (
                    <button
                      key={hs.label}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveHotspotIdx(idx);
                      }}
                      style={{ left: `${hs.x}%`, top: `${hs.y}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                        activeHotspotIdx === idx
                          ? 'bg-[#D8B56A] text-[#08070D] border-[#F5F2FA]'
                          : 'bg-[#120D20]/90 text-[#F5F2FA] border-[#8B5CF6]'
                      }`}
                    >
                      {hs.label}
                    </button>
                  ))}
                </div>

                {/* Gallery Mode Controls */}
                <div className="absolute top-3 left-3 bg-[#120D20]/90 border border-white/10 rounded-md px-3 py-1 text-[11px] text-[#D8B56A]">
                  {facility.has360Panorama ? '360° 3D Geometry Model Above' : 'Gallery Mode · Interactive Photo Zoom'}
                </div>

                <div className="absolute top-3 right-3 flex items-center gap-1 bg-[#120D20]/90 border border-white/10 rounded-lg p-1">
                  <button
                    type="button"
                    aria-label="Zoom in gallery photo"
                    onClick={() => setGalleryZoom((z) => Math.min(2.2, Number((z + 0.3).toFixed(1))))}
                    className="p-1.5 text-[#F5F2FA] hover:text-[#D8B56A]"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Zoom out gallery photo"
                    onClick={() => {
                      const next = Math.max(1, Number((galleryZoom - 0.3).toFixed(1)));
                      setGalleryZoom(next);
                      if (next === 1) setPanOffset({ x: 0, y: 0 });
                    }}
                    className="p-1.5 text-[#F5F2FA] hover:text-[#D8B56A]"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Reset gallery photo zoom"
                    onClick={() => {
                      setGalleryZoom(1);
                      setPanOffset({ x: 0, y: 0 });
                    }}
                    className="p-1.5 text-[#A9A1B5] hover:text-[#F5F2FA]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-2xl font-bold text-[#F5F2FA]">{facility.name}</h3>
                {facility.accessible && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Wheelchair Accessible</span>
                  </span>
                )}
              </div>
              <p className="text-sm text-[#A9A1B5] leading-relaxed">{facility.description}</p>

              {currentHotspot && (
                <div className="rounded-lg bg-[#08070D] border border-[#8B5CF6]/40 p-3 text-xs">
                  <span className="text-[#D8B56A] font-semibold">Hotspot · {currentHotspot.label}: </span>
                  <span className="text-[#A9A1B5]">{currentHotspot.note}</span>
                </div>
              )}

              <p className="text-xs text-[#D8B56A]">{facility.panoramaNote}</p>

              <div className="border-t border-white/10 pt-4 space-y-2">
                <p className="text-xs font-semibold text-[#F5F2FA]">Theatre-Wide Accessibility Specs</p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#A9A1B5]">
                  {theatre.accessibilityFeatures.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#B56CFF] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- FEATURE 6: CINEMA HALL & TICKET PRICE COMPARISON ---------- */
interface ComparePageProps {
  movies: Movie[];
  theatres: Theatre[];
  showtimes: Showtime[];
  initialMovieId?: string;
  onSelectShowtime: (showtimeId: string) => void;
}

export function ComparePage({
  movies,
  theatres,
  showtimes,
  initialMovieId,
  onSelectShowtime,
}: ComparePageProps) {
  const moviesWithMultipleShowtimes = useMemo(() => {
    const counts = new Map<string, number>();
    showtimes.forEach((s) => counts.set(s.movieId, (counts.get(s.movieId) || 0) + 1));
    return movies.filter((m) => (counts.get(m.id) || 0) > 0);
  }, [movies, showtimes]);

  const [movieId, setMovieId] = useState(
    initialMovieId || moviesWithMultipleShowtimes[0]?.id || movies[0]?.id || '',
  );
  const [tier, setTier] = useState<SeatTier>('Standard');
  const [sortBy, setSortBy] = useState<'lowest_price' | 'showtime'>('lowest_price');
  const [facilityFilter, setFacilityFilter] = useState<'all' | 'imax_dolby' | 'wheelchair'>('all');

  const selectedMovie = movies.find((m) => m.id === movieId);

  const rows = useMemo(() => {
    const list = showtimes
      .filter((s) => s.movieId === movieId)
      .map((s) => {
        const theatre = theatres.find((t) => t.id === s.theatreId);
        const ticketPrice = s.pricing[tier];
        const fee = s.bookingFeePerTicket;
        const tax = Number(((ticketPrice + fee) * 0.18).toFixed(2));
        const total = Number((ticketPrice + fee + tax).toFixed(2));
        return { showtime: s, theatre, ticketPrice, fee, tax, total };
      })
      .filter(({ showtime, theatre }) => {
        if (facilityFilter === 'imax_dolby') {
          return /imax|dolby/i.test(showtime.format);
        }
        if (facilityFilter === 'wheelchair') {
          return Boolean(theatre?.accessibilityFeatures.length);
        }
        return true;
      });

    if (sortBy === 'showtime') {
      return list.sort((a, b) =>
        `${a.showtime.date} ${a.showtime.startTime}`.localeCompare(`${b.showtime.date} ${b.showtime.startTime}`),
      );
    }
    return list.sort((a, b) => a.total - b.total);
  }, [showtimes, theatres, movieId, tier, sortBy, facilityFilter]);

  const lowestTotal = rows.length > 0 ? Math.min(...rows.map((r) => r.total)) : null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs font-semibold text-[#D8B56A] uppercase tracking-wider">
            DEMO DATA · Fictional Demonstration Theatres & Demo Prices (INR ₹)
          </p>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA] mt-1">
            Cinema Hall & Ticket Price Comparison
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Compare Regular, Executive, VIP Recliner, and Wheelchair seat prices, convenience fees, live availability, and venue facilities across local SQLite demo theatres.
          </p>
        </div>
        {selectedMovie && (
          <div className="text-right text-xs text-[#A9A1B5]">
            <p className="font-semibold text-[#F5F2FA]">{selectedMovie.title}</p>
            <p>{selectedMovie.language} · {selectedMovie.runtimeMin} mins</p>
          </div>
        )}
      </div>

      {/* Filter & Sort Controls */}
      <div className="space-y-4 rounded-xl border border-white/10 bg-[#120D20] p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Select movie to compare"
              value={movieId}
              onChange={(e) => setMovieId(e.target.value)}
              className="rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2 text-sm text-[#F5F2FA]"
            >
              {movies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.language})
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#08070D] border border-white/10">
              {(['Standard', 'Executive', 'VIP Recliner', 'Wheelchair'] as SeatTier[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTier(t)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                    tier === t ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'text-[#A9A1B5] hover:text-[#F5F2FA]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by facilities"
              value={facilityFilter}
              onChange={(e) => setFacilityFilter(e.target.value as 'all' | 'imax_dolby' | 'wheelchair')}
              className="rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs text-[#F5F2FA]"
            >
              <option value="all">All Auditorium Formats</option>
              <option value="imax_dolby">IMAX / Dolby Format Only</option>
              <option value="wheelchair">Wheelchair Accessible Venues</option>
            </select>

            <button
              type="button"
              onClick={() => setSortBy((s) => (s === 'lowest_price' ? 'showtime' : 'lowest_price'))}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#08070D] border border-white/15 text-[#F5F2FA]"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-[#D8B56A]" />
              <span>Sort: {sortBy === 'lowest_price' ? 'Lowest Price First' : 'Earliest Showtime'}</span>
            </button>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-10 text-center text-sm text-[#A9A1B5]">
          No scheduled showtimes match this movie and facility filter yet.
        </div>
      ) : (
        <>
          {/* Side-by-Side Comparison Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {rows.map(({ showtime, theatre, ticketPrice, fee, tax, total }) => {
              const isCheapest = lowestTotal !== null && total === lowestTotal;
              return (
                <div
                  key={showtime.id}
                  className={`rounded-xl border p-6 flex flex-col justify-between gap-5 ${
                    isCheapest
                      ? 'border-[#D8B56A] bg-[#161028]'
                      : 'border-white/10 bg-[#120D20]'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-[#D8B56A] font-medium">{theatre?.district}</p>
                        <h2 className="font-display text-lg font-bold text-[#F5F2FA] mt-0.5">
                          {theatre?.name}
                        </h2>
                      </div>
                      {isCheapest && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 shrink-0">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Cheapest Option</span>
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-[#A9A1B5] space-y-1">
                      <p className="text-[#F5F2FA] font-medium">
                        {selectedMovie?.title} · {showtime.screenName} ({showtime.format})
                      </p>
                      <p className="font-mono-tabular">
                        Showtime: {showtime.date} · {showtime.startTime} ·{' '}
                        <span className="text-emerald-300">
                          {showtime.availableSeatsCount ?? 80} seats open
                        </span>
                      </p>
                    </div>

                    {/* All Seat Category Prices */}
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-xs font-mono-tabular">
                      <div className="rounded-md bg-[#08070D] px-2.5 py-1.5 flex justify-between">
                        <span className="text-[#A9A1B5]">Regular</span>
                        <span className="text-[#F5F2FA]">{formatINR(showtime.pricing.Standard)}</span>
                      </div>
                      <div className="rounded-md bg-[#08070D] px-2.5 py-1.5 flex justify-between">
                        <span className="text-[#A9A1B5]">Executive</span>
                        <span className="text-[#F5F2FA]">{formatINR(showtime.pricing.Executive)}</span>
                      </div>
                      <div className="rounded-md bg-[#08070D] px-2.5 py-1.5 flex justify-between">
                        <span className="text-[#A9A1B5]">VIP Recliner</span>
                        <span className="text-[#F5F2FA]">{formatINR(showtime.pricing['VIP Recliner'])}</span>
                      </div>
                      <div className="rounded-md bg-[#08070D] px-2.5 py-1.5 flex justify-between">
                        <span className="text-[#A9A1B5]">Wheelchair</span>
                        <span className="text-[#F5F2FA]">{formatINR(showtime.pricing.Wheelchair)}</span>
                      </div>
                    </div>

                    {/* Facilities & Accessibility Summary */}
                    {theatre && (
                      <div className="text-[11px] text-[#A9A1B5] space-y-1 pt-1">
                        <p className="text-[#F5F2FA] font-medium">Venue Facilities & Accessibility</p>
                        <p className="line-clamp-2">
                          {theatre.facilities.slice(0, 3).map((f) => f.name).join(' · ')}
                        </p>
                        <p className="text-emerald-300/90 line-clamp-1">
                          {theatre.accessibilityFeatures[0]}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-[#A9A1B5]">
                        {tier} ({formatINR(ticketPrice)}) + Fee {formatINR(fee)} + GST {formatINR(tax)}
                      </p>
                      <p className="font-mono-tabular text-xl font-bold text-[#D8B56A]">
                        {formatINR(total)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectShowtime(showtime.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] shrink-0"
                    >
                      <Ticket className="w-3.5 h-3.5" />
                      <span>Select Seats</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Full Spec Comparison Table */}
          <div className="rounded-xl border border-white/10 bg-[#120D20] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#A9A1B5]">
                  <th className="py-3.5 px-4 font-medium">Demo Theatre</th>
                  <th className="py-3.5 px-4 font-medium">Screen & Format</th>
                  <th className="py-3.5 px-4 font-medium">Showtime</th>
                  <th className="py-3.5 px-4 font-medium text-right">Available</th>
                  <th className="py-3.5 px-4 font-medium text-right">{tier} Seat</th>
                  <th className="py-3.5 px-4 font-medium text-right">Convenience Fee</th>
                  <th className="py-3.5 px-4 font-medium text-right">GST (18%)</th>
                  <th className="py-3.5 px-4 font-medium text-right">Total Payable</th>
                  <th className="py-3.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {rows.map(({ showtime, theatre, ticketPrice, fee, tax, total }) => {
                  const isCheapest = lowestTotal !== null && total === lowestTotal;
                  return (
                    <tr key={showtime.id} className="hover:bg-white/5 transition-colors">
                      <td className="py-4 px-4">
                        <p className="font-semibold text-[#F5F2FA]">{theatre?.name}</p>
                        <p className="text-xs text-[#A9A1B5]">{theatre?.district}</p>
                      </td>
                      <td className="py-4 px-4 text-xs text-[#A9A1B5]">
                        {showtime.screenName} · {showtime.format}
                      </td>
                      <td className="py-4 px-4 font-mono-tabular text-xs text-[#F5F2FA]">
                        {showtime.date} · {showtime.startTime}
                      </td>
                      <td className="py-4 px-4 text-right font-mono-tabular text-xs text-emerald-300">
                        {showtime.availableSeatsCount ?? 80}
                      </td>
                      <td className="py-4 px-4 text-right font-mono-tabular text-[#F5F2FA]">
                        {formatINR(ticketPrice)}
                      </td>
                      <td className="py-4 px-4 text-right font-mono-tabular text-[#A9A1B5]">
                        {formatINR(fee)}
                      </td>
                      <td className="py-4 px-4 text-right font-mono-tabular text-[#A9A1B5]">
                        {formatINR(tax)}
                      </td>
                      <td className="py-4 px-4 text-right font-mono-tabular font-bold text-[#D8B56A]">
                        {formatINR(total)}
                        {isCheapest && (
                          <span className="block text-[11px] font-normal text-emerald-300">Cheapest Option</span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectShowtime(showtime.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
                        >
                          <Ticket className="w-3.5 h-3.5" />
                          <span>Select Seats</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
