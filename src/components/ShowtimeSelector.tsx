import { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, MapPin, Monitor, Sparkles, Sun, Sunset, Moon, Ticket } from 'lucide-react';
import type { ShowSessionConfig, ShowSessionName, Showtime, Theatre } from '../types';
import { formatINR } from '../lib/currency';
import {
  DEFAULT_SHOW_SESSIONS,
  classifyShowSession,
  formatDateLabel,
  formatSessionRange,
  predictMovieEndTime,
} from '../lib/timeUtils';

interface ShowtimeSelectorProps {
  movieTitle: string;
  showtimes: Showtime[];
  theatres: Theatre[];
  sessionConfigs?: ShowSessionConfig[];
  selectedShowtimeId?: string;
  onSelectShowtime: (showtimeId: string) => void;
  onBookShowtime: (showtimeId: string) => void;
}

const SESSION_META: Record<ShowSessionName, { icon: typeof Sun; accent: string }> = {
  Morning: { icon: Sun, accent: 'text-amber-300' },
  Matinee: { icon: Sun, accent: 'text-[#D8B56A]' },
  Afternoon: { icon: Sunset, accent: 'text-orange-300' },
  Evening: { icon: Sparkles, accent: 'text-[#B56CFF]' },
  Night: { icon: Moon, accent: 'text-indigo-300' },
};

export function ShowtimeSelector({
  movieTitle,
  showtimes,
  theatres,
  sessionConfigs,
  selectedShowtimeId,
  onSelectShowtime,
  onBookShowtime,
}: ShowtimeSelectorProps) {
  const sessions = sessionConfigs && sessionConfigs.length === 5 ? sessionConfigs : DEFAULT_SHOW_SESSIONS;

  const sortedShowtimes = useMemo(
    () => [...showtimes].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)),
    [showtimes],
  );

  const dates = useMemo(
    () => Array.from(new Set(sortedShowtimes.map((s) => s.date))).sort(),
    [sortedShowtimes],
  );

  const [activeDate, setActiveDate] = useState<string>(dates[0] || '');
  const [activeTheatreId, setActiveTheatreId] = useState<string>('all');

  useEffect(() => {
    if (dates.length > 0 && !dates.includes(activeDate)) {
      setActiveDate(dates[0]);
    }
  }, [dates, activeDate]);

  useEffect(() => {
    if (selectedShowtimeId) {
      const found = sortedShowtimes.find((s) => s.id === selectedShowtimeId);
      if (found) {
        setActiveDate(found.date);
      }
    }
  }, [selectedShowtimeId, sortedShowtimes]);

  const showtimesOnDate = useMemo(
    () => sortedShowtimes.filter((s) => s.date === activeDate),
    [sortedShowtimes, activeDate],
  );

  const theatresOnDate = useMemo(() => {
    const ids = Array.from(new Set(showtimesOnDate.map((s) => s.theatreId)));
    return ids
      .map((id) => theatres.find((t) => t.id === id))
      .filter((t): t is Theatre => Boolean(t));
  }, [showtimesOnDate, theatres]);

  useEffect(() => {
    if (activeTheatreId !== 'all' && !theatresOnDate.some((t) => t.id === activeTheatreId)) {
      setActiveTheatreId('all');
    }
  }, [activeTheatreId, theatresOnDate]);

  const visibleTheatres = useMemo(() => {
    if (activeTheatreId === 'all') return theatresOnDate;
    return theatresOnDate.filter((t) => t.id === activeTheatreId);
  }, [theatresOnDate, activeTheatreId]);

  const effectiveSelected = useMemo(() => {
    if (selectedShowtimeId) {
      const exact = sortedShowtimes.find((s) => s.id === selectedShowtimeId);
      if (exact) return exact;
    }
    const candidateList = showtimesOnDate.filter(
      (s) => activeTheatreId === 'all' || s.theatreId === activeTheatreId,
    );
    return (
      candidateList.find((s) => (s.bookingStatus ?? 'open') === 'open' && (s.availableSeatsCount ?? 80) > 0) ||
      candidateList[0] ||
      sortedShowtimes[0] ||
      null
    );
  }, [selectedShowtimeId, sortedShowtimes, showtimesOnDate, activeTheatreId]);

  useEffect(() => {
    if (!selectedShowtimeId && effectiveSelected) {
      onSelectShowtime(effectiveSelected.id);
    }
  }, [selectedShowtimeId, effectiveSelected, onSelectShowtime]);

  if (sortedShowtimes.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-[#120D20] p-8 text-center space-y-2">
        <p className="text-sm font-semibold text-[#F5F2FA]">No Showtimes Scheduled Yet</p>
        <p className="text-xs text-[#A9A1B5]">
          No configured showtimes exist for {movieTitle} right now — admins can add daily Morning through Night schedules in the Admin Console.
        </p>
      </div>
    );
  }

  const selectedTheatre = theatres.find((t) => t.id === effectiveSelected?.theatreId);
  const selectedPred = effectiveSelected
    ? predictMovieEndTime(
        effectiveSelected.date,
        effectiveSelected.startTime,
        effectiveSelected.durationMin,
        effectiveSelected.intervalMin,
      )
    : null;
  const selectedSession = effectiveSelected
    ? classifyShowSession(effectiveSelected.startTime, sessions)
    : null;
  const selectedOpen =
    effectiveSelected &&
    (effectiveSelected.bookingStatus ?? 'open') === 'open' &&
    (effectiveSelected.availableSeatsCount ?? 80) > 0;

  return (
    <div className="space-y-6">
      {/* Header + Demo/DB transparency note */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F5F2FA]">
            Select Date, Session &amp; Showtime
          </h2>
          <p className="text-xs text-[#A9A1B5] mt-1">
            Switch freely between Morning, Matinee, Afternoon, Evening, and Night sessions across theatres before locking seats.
          </p>
        </div>
        <span className="text-[11px] font-mono-tabular text-[#D8B56A]">
          {sortedShowtimes.some((s) => s.isDemo)
            ? 'DB Schedules (Includes Labelled Demo Timings)'
            : 'Configured Database Showtimes'}
        </span>
      </div>

      {/* Date Picker Strip */}
      <div className="rounded-xl border border-white/10 bg-[#120D20] p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A9A1B5] mr-1">
            <Calendar className="w-3.5 h-3.5 text-[#D8B56A]" />
            <span>Date:</span>
          </span>
          {dates.map((d) => {
            const count = sortedShowtimes.filter((s) => s.date === d).length;
            const active = d === activeDate;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setActiveDate(d)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors border ${
                  active
                    ? 'bg-[#8B5CF6] border-[#B56CFF] text-[#F5F2FA]'
                    : 'bg-[#08070D] border-white/15 text-[#A9A1B5] hover:text-[#F5F2FA] hover:border-[#8B5CF6]/50'
                }`}
              >
                <span>{formatDateLabel(d)}</span>
                <span className="ml-2 text-[10px] font-mono-tabular opacity-80">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Theatre Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A9A1B5] mr-1">
            <MapPin className="w-3.5 h-3.5 text-[#B56CFF]" />
            <span>Theatre:</span>
          </span>
          <button
            type="button"
            onClick={() => setActiveTheatreId('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              activeTheatreId === 'all'
                ? 'bg-[#D8B56A] border-[#D8B56A] text-[#08070D] font-semibold'
                : 'bg-[#08070D] border-white/15 text-[#A9A1B5] hover:text-[#F5F2FA]'
            }`}
          >
            All Theatres ({theatresOnDate.length})
          </button>
          {theatresOnDate.map((t) => {
            const active = activeTheatreId === t.id;
            const count = showtimesOnDate.filter((s) => s.theatreId === t.id).length;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTheatreId(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-[#D8B56A] border-[#D8B56A] text-[#08070D] font-semibold'
                    : 'bg-[#08070D] border-white/15 text-[#A9A1B5] hover:text-[#F5F2FA]'
                }`}
              >
                {t.shortName} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Theatre & Session Matrix */}
      <div className="space-y-5">
        {visibleTheatres.map((theatre) => {
          const theatreShows = showtimesOnDate.filter((s) => s.theatreId === theatre.id);
          return (
            <div
              key={theatre.id}
              className="rounded-xl border border-white/10 bg-[#120D20] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/10">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#F5F2FA]">{theatre.name}</h3>
                  <p className="text-xs text-[#A9A1B5]">
                    {theatre.district} · {theatre.address}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-[#D8B56A]">
                  {theatreShows.length} show{theatreShows.length === 1 ? '' : 's'} on {formatDateLabel(activeDate)}
                </span>
              </div>

              <div className="space-y-4">
                {sessions.map((sessionCfg) => {
                  const sessionShows = theatreShows.filter(
                    (s) => classifyShowSession(s.startTime, sessions) === sessionCfg.id,
                  );
                  if (sessionShows.length === 0) return null;
                  const meta = SESSION_META[sessionCfg.id];
                  const Icon = meta.icon;

                  return (
                    <div key={sessionCfg.id} className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon className={`w-4 h-4 ${meta.accent}`} />
                          <span className="text-xs font-semibold uppercase tracking-wider text-[#F5F2FA]">
                            {sessionCfg.label} Shows
                          </span>
                          <span className="text-[11px] font-mono-tabular text-[#A9A1B5]">
                            ({formatSessionRange(sessionCfg)})
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {sessionShows.map((shw) => {
                          const isSelected = effectiveSelected?.id === shw.id;
                          const pred = predictMovieEndTime(
                            shw.date,
                            shw.startTime,
                            shw.durationMin,
                            shw.intervalMin,
                          );
                          const status = shw.bookingStatus ?? 'open';
                          const avail = shw.availableSeatsCount ?? 80;
                          const disabled = status !== 'open' || avail <= 0;

                          return (
                            <button
                              key={shw.id}
                              type="button"
                              onClick={() => onSelectShowtime(shw.id)}
                              className={`text-left rounded-xl p-3.5 border transition-all flex flex-col justify-between gap-2.5 ${
                                isSelected
                                  ? 'bg-[#8B5CF6]/20 border-[#B56CFF] shadow-[0_0_20px_rgba(139,92,246,0.28)]'
                                  : 'bg-[#08070D] border-white/15 hover:border-[#8B5CF6]/60'
                              } ${disabled ? 'opacity-65' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="font-mono-tabular text-base font-bold text-[#F5F2FA]">
                                    {pred.startFormatted}
                                  </p>
                                  <p className="text-[11px] font-mono-tabular text-[#A9A1B5]">
                                    Ends {pred.endFormatted}
                                    {pred.crossesMidnight ? ' (+1d)' : ''}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p className="font-mono-tabular text-xs font-bold text-[#D8B56A]">
                                    From {formatINR(shw.pricing.Standard)}
                                  </p>
                                  <p
                                    className={`text-[11px] font-mono-tabular ${
                                      status !== 'open'
                                        ? 'text-amber-300'
                                        : avail <= 10
                                          ? 'text-rose-300'
                                          : 'text-emerald-300'
                                    }`}
                                  >
                                    {status === 'paused'
                                      ? 'Booking Paused'
                                      : status === 'cancelled'
                                        ? 'Cancelled'
                                        : avail <= 0
                                          ? 'Sold Out'
                                          : `${avail} seats open`}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-[#A9A1B5]">
                                <span className="inline-flex items-center gap-1 truncate">
                                  <Monitor className="w-3 h-3 text-[#B56CFF] shrink-0" />
                                  <span className="truncate">{shw.screenName}</span>
                                </span>
                                <span className="text-[#F5F2FA] font-medium shrink-0">
                                  {shw.format}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Showtime Action Bar */}
      {effectiveSelected && selectedPred && (
        <div className="rounded-xl border border-[#8B5CF6]/50 bg-[#120D20] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#B56CFF] font-semibold uppercase tracking-wider">
                Selected {selectedSession} Show
              </span>
              <span aria-hidden="true" className="text-[#A9A1B5]">·</span>
              <span className="text-[#D8B56A] font-medium">
                {selectedTheatre?.shortName || effectiveSelected.theatreId} · {effectiveSelected.screenName}
              </span>
              {effectiveSelected.isDemo && (
                <>
                  <span aria-hidden="true" className="text-[#A9A1B5]">·</span>
                  <span className="text-[#A9A1B5]">Demo Schedule</span>
                </>
              )}
            </div>
            <p className="font-display text-lg font-bold text-[#F5F2FA] flex flex-wrap items-center gap-2">
              <Clock className="w-4 h-4 text-[#D8B56A]" />
              <span>
                {formatDateLabel(effectiveSelected.date)} · {selectedPred.startFormatted} → {selectedPred.endFormatted}
                {selectedPred.crossesMidnight ? ' (+1 day)' : ''}
              </span>
            </p>
            <p className="text-xs text-[#A9A1B5] font-mono-tabular">
              Standard {formatINR(effectiveSelected.pricing.Standard)} · Executive {formatINR(effectiveSelected.pricing.Executive)} · VIP {formatINR(effectiveSelected.pricing['VIP Recliner'])} · Runtime {effectiveSelected.durationMin}m + {effectiveSelected.intervalMin}m interval · {effectiveSelected.availableSeatsCount ?? 80} seats open
            </p>
          </div>

          <button
            type="button"
            disabled={!selectedOpen}
            onClick={() => onBookShowtime(effectiveSelected.id)}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] disabled:opacity-50 disabled:cursor-not-allowed text-[#F5F2FA] transition-colors shrink-0"
          >
            <Ticket className="w-4 h-4" />
            <span>
              {selectedOpen
                ? `Select Seats for ${selectedPred.startFormatted}`
                : effectiveSelected.bookingStatus === 'paused'
                  ? 'Booking Temporarily Paused'
                  : effectiveSelected.bookingStatus === 'cancelled'
                    ? 'Showtime Cancelled'
                    : 'Showtime Sold Out'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
