import { useMemo, useState } from 'react';
import { Search, ArrowLeft, Clock, Star, Film, Ticket, Globe, Play, X, ExternalLink } from 'lucide-react';
import type { IntegrationStatus, Movie, ShowSessionConfig, Showtime, Theatre } from '../types';
import type { AppRoute } from '../lib/categories';
import { apiFetch } from '../lib/api';
import { ArtworkRenderer } from '../components/ArtworkRenderer';
import { ShowtimeSelector } from '../components/ShowtimeSelector';
import { formatINR } from '../lib/currency';

interface MoviesPageProps {
  movies: Movie[];
  integrations: IntegrationStatus | null;
  onSelectMovie: (movieId: string) => void;
}

interface TmdbResult {
  id: string;
  title: string;
  overview: string;
  releaseDate: string;
  rating: number;
  posterPath: string | null;
}

function formatRatingOrYear(movie: Movie): string {
  if (movie.rating !== null && typeof movie.rating === 'number') {
    return `${movie.rating.toFixed(1)} / 10`;
  }
  return `${movie.releaseYear} · Demo`;
}

export function MoviesPage({ movies, integrations, onSelectMovie }: MoviesPageProps) {
  const [search, setSearch] = useState('');
  const [genre, setGenre] = useState('all');
  const [language, setLanguage] = useState('all');
  const [teluguOnly, setTeluguOnly] = useState(false);
  const [tmdbQuery, setTmdbQuery] = useState('');
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [tmdbMessage, setTmdbMessage] = useState<string | null>(null);
  const [tmdbResults, setTmdbResults] = useState<TmdbResult[]>([]);

  const genres = useMemo(() => {
    const set = new Set<string>();
    movies.forEach((m) => m.genres.forEach((g) => set.add(g)));
    return ['all', ...Array.from(set)];
  }, [movies]);

  const languages = useMemo(() => {
    const set = new Set<string>(['English', 'Telugu', 'Hindi', 'Tamil', 'Kannada', 'Malayalam', 'French', 'Japanese', 'Portuguese']);
    movies.forEach((m) => {
      m.language.split('/').forEach((lang) => {
        const clean = lang.trim();
        if (clean) set.add(clean);
      });
    });
    return ['all', ...Array.from(set)];
  }, [movies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movies.filter((m) => {
      if (teluguOnly && !m.isTeluguCollection && !m.language.toLowerCase().includes('telugu')) {
        return false;
      }
      if (q) {
        const text = `${m.title} ${m.tagline} ${m.description} ${m.director} ${m.language} ${m.cast.join(' ')}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      if (genre !== 'all' && !m.genres.includes(genre)) return false;
      if (language !== 'all' && !m.language.toLowerCase().includes(language.toLowerCase())) return false;
      return true;
    });
  }, [movies, search, genre, language, teluguOnly]);

  const handleTmdbSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tmdbQuery.trim()) return;
    setTmdbLoading(true);
    setTmdbMessage(null);
    try {
      const res = await apiFetch<{ configured: boolean; message?: string; results: TmdbResult[] }>(
        `/api/movies/tmdb-search?q=${encodeURIComponent(tmdbQuery.trim())}`,
      );
      setTmdbResults(res.results || []);
      if (!res.configured) {
        setTmdbMessage(res.message || 'TMDB_API_KEY is not configured in server environment.');
      } else if (res.results.length === 0) {
        setTmdbMessage('No live TMDB matches found for that title.');
      }
    } catch (err) {
      setTmdbMessage(err instanceof Error ? err.message : 'TMDB lookup failed.');
    } finally {
      setTmdbLoading(false);
    }
  };

  const teluguCount = movies.filter((m) => m.isTeluguCollection || m.language === 'Telugu').length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Movies Search & Discovery
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Filter the locally stored Movie Magic SQLite catalogue across Telugu, Hindi, English, Tamil, Kannada, Malayalam, and international demo entries. Zero API keys required.
          </p>
        </div>
        <span className="text-xs text-[#D8B56A] font-medium">
          Local SQLite Demo Catalogue · Offline Ready
        </span>
      </div>

      {/* Filters Bar */}
      <div className="space-y-3 rounded-xl border border-white/10 bg-[#120D20] p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-[#A9A1B5] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by movie title, language, director, or cast..."
              className="w-full rounded-lg bg-[#08070D] border border-white/15 pl-10 pr-4 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
            >
              {genres.map((g) => (
                <option key={g} value={g}>
                  {g === 'all' ? 'All Genres' : g}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
            >
              {languages.map((l) => (
                <option key={l} value={l}>
                  {l === 'all' ? 'All Languages' : l}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTeluguOnly((v) => !v);
                setLanguage('all');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                teluguOnly
                  ? 'bg-[#D8B56A] text-[#08070D]'
                  : 'bg-[#08070D] border border-white/15 text-[#F5F2FA] hover:border-[#D8B56A]'
              }`}
            >
              Telugu Movie Demo Collection ({teluguCount})
            </button>
            {language === 'Telugu' && !teluguOnly && (
              <span className="text-xs text-[#D8B56A]">Showing Telugu language films</span>
            )}
          </div>
          <span className="text-xs font-mono-tabular text-[#A9A1B5]">
            Showing {filtered.length} of {movies.length} catalogue films
          </span>
        </div>
      </div>

      {/* Results Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-12 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-[#F5F2FA]">No matching films found</p>
          <p className="text-sm text-[#A9A1B5]">Try clearing your genre, language, or search filter.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setGenre('all');
              setLanguage('all');
              setTeluguOnly(false);
            }}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filtered.map((movie) => (
            <article
              key={movie.id}
              className="cinema-card-3d rounded-xl overflow-hidden border border-white/10 bg-[#120D20] flex flex-col"
            >
              <button
                type="button"
                onClick={() => onSelectMovie(movie.id)}
                className="relative aspect-[3/4] w-full overflow-hidden text-left"
              >
                <ArtworkRenderer
                  src={movie.posterUrl}
                  alt={movie.title}
                  title={movie.title}
                  subtitle={`${movie.language} · ${movie.releaseYear}`}
                  className="w-full h-full"
                />
              </button>
              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[#A9A1B5]">
                    <span className="font-mono-tabular text-[#D8B56A] font-semibold">
                      {formatRatingOrYear(movie)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{movie.genres.slice(0, 2).join(' / ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{movie.runtimeMin}m</span>
                  </div>
                  <h2 className="font-display text-lg font-semibold text-[#F5F2FA]">{movie.title}</h2>
                  <p className="text-[11px] text-[#B56CFF]">
                    {movie.language} {movie.isDemoCatalogue ? '· Demo Catalogue' : ''}
                  </p>
                  <p className="text-xs text-[#A9A1B5] line-clamp-2">{movie.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectMovie(movie.id)}
                  className="w-full py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] transition-colors"
                >
                  View Details & Showtimes
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Optional TMDB API Lookup Box (hidden unless TMDB key explicitly configured; Local Offline Catalogue active by default) */}
      {integrations?.tmdb.configured ? (
        <div className="rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F5F2FA] flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#B56CFF]" />
                <span>TMDB Live Metadata Lookup</span>
              </h2>
              <p className="text-xs text-[#A9A1B5]">
                Optional TMDB lookup is active alongside the local SQLite catalogue.
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-emerald-300">Live Key Active</span>
          </div>

          <form onSubmit={handleTmdbSearch} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={tmdbQuery}
              onChange={(e) => setTmdbQuery(e.target.value)}
              placeholder="Search global TMDB archive..."
              className="flex-1 rounded-lg bg-[#08070D] border border-white/15 px-3.5 py-2.5 text-sm text-[#F5F2FA] focus:outline-none focus:border-[#8B5CF6]"
            />
            <button
              type="submit"
              disabled={tmdbLoading}
              className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#D8B56A] text-[#08070D] hover:bg-[#e7c77f] disabled:opacity-60"
            >
              {tmdbLoading ? 'Searching...' : 'Query TMDB'}
            </button>
          </form>

          {tmdbMessage && <p className="text-xs text-[#D8B56A]">{tmdbMessage}</p>}

          {tmdbResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              {tmdbResults.map((item) => (
                <div key={item.id} className="rounded-lg border border-white/10 bg-[#08070D] p-4 space-y-2">
                  <p className="font-display text-sm font-semibold text-[#F5F2FA]">{item.title}</p>
                  <p className="text-xs text-[#D8B56A] font-mono-tabular">
                    {item.releaseDate || 'TBA'} · Rating {Number(item.rating || 0).toFixed(1)}
                  </p>
                  <p className="text-xs text-[#A9A1B5] line-clamp-3">{item.overview}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-[#120D20] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#A9A1B5]">
          <span className="flex items-center gap-2 text-[#F5F2FA] font-medium">
            <Globe className="w-4 h-4 text-[#D8B56A]" />
            <span>100% Local Offline Cinema Catalogue Active</span>
          </span>
          <span>Zero external API keys required · All movies, showtimes, and artwork run locally from SQLite.</span>
        </div>
      )}
    </div>
  );
}

interface MovieDetailPageProps {
  movie: Movie;
  theatres: Theatre[];
  showtimes: Showtime[];
  sessionConfigs?: ShowSessionConfig[];
  onBack: () => void;
  onSelectShowtime: (showtimeId: string) => void;
  onNavigate: (route: AppRoute, param?: string) => void;
}

export function MovieDetailPage({
  movie,
  theatres,
  showtimes,
  sessionConfigs,
  onBack,
  onSelectShowtime,
  onNavigate,
}: MovieDetailPageProps) {
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [previewShowtimeId, setPreviewShowtimeId] = useState<string>('');
  const movieShowtimes = showtimes.filter((s) => s.movieId === movie.id);

  return (
    <div className="space-y-12 pb-12">
      {/* Cinematic Backdrop Banner */}
      <section className="relative border-b border-white/10 overflow-hidden">
        <div className="absolute inset-0">
          <ArtworkRenderer
            src={movie.backdropUrl}
            alt={movie.title}
            title={movie.title}
            className="w-full h-full opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08070D] via-[#08070D]/80 to-[#08070D]/60" />
        </div>

        <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#120D20]/90 border border-white/15 text-[#F5F2FA] hover:border-[#8B5CF6]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Movies</span>
          </button>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-4 lg:col-span-3">
              <div className="aspect-[3/4] rounded-xl overflow-hidden border border-[#D8B56A]/40 shadow-2xl bg-[#120D20]">
                <ArtworkRenderer
                  src={movie.posterUrl}
                  alt={movie.title}
                  title={movie.title}
                  subtitle={`${movie.language} · ${movie.releaseYear}`}
                  className="w-full h-full"
                />
              </div>
            </div>

            <div className="md:col-span-8 lg:col-span-9 space-y-5">
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#D8B56A] font-medium">
                <span>{movie.ageRating}</span>
                <span aria-hidden="true">·</span>
                <span>{movie.genres.join(' · ')}</span>
                <span aria-hidden="true">·</span>
                <span>{movie.language}</span>
                {movie.isDemoCatalogue && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#B56CFF]">Demo Catalogue Entry</span>
                  </>
                )}
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#F5F2FA]">
                {movie.title}
              </h1>
              <p className="text-base italic text-[#D8B56A]">{movie.tagline}</p>
              <p className="text-sm sm:text-base text-[#A9A1B5] max-w-2xl leading-relaxed">
                {movie.description}
              </p>

              <div className="flex flex-wrap items-center gap-6 text-sm pt-1">
                <div className="flex items-center gap-2 text-[#F5F2FA]">
                  <Star className="w-4 h-4 text-[#D8B56A]" />
                  <span className="font-mono-tabular font-semibold">
                    {movie.rating !== null ? `${movie.rating.toFixed(1)} / 10` : movie.ratingSource || 'Demo Catalogue'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[#F5F2FA]">
                  <Clock className="w-4 h-4 text-[#B56CFF]" />
                  <span className="font-mono-tabular">{movie.runtimeMin} mins</span>
                </div>
                <div className="flex items-center gap-2 text-[#A9A1B5]">
                  <Film className="w-4 h-4" />
                  <span>Release: {movie.releaseDate} ({movie.releaseYear})</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10 max-w-2xl text-xs">
                <div>
                  <span className="text-[#A9A1B5]">Director:</span>{' '}
                  <span className="text-[#F5F2FA] font-medium">{movie.director}</span>
                </div>
                <div>
                  <span className="text-[#A9A1B5]">Starring:</span>{' '}
                  <span className="text-[#F5F2FA] font-medium">{movie.cast.join(', ')}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTrailerOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#120D20] border border-white/15 hover:border-[#D8B56A] text-[#F5F2FA]"
                >
                  <Play className="w-4 h-4 text-[#D8B56A]" />
                  <span>Watch Preview Reel</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('compare', movie.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#D8B56A] text-[#08070D] hover:bg-[#e7c77f]"
                >
                  <span>Compare Prices Across Theatres</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Showtimes Selector */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
        <ShowtimeSelector
          movieTitle={movie.title}
          showtimes={movieShowtimes}
          theatres={theatres}
          sessionConfigs={sessionConfigs}
          selectedShowtimeId={previewShowtimeId}
          onSelectShowtime={(id) => setPreviewShowtimeId(id)}
          onBookShowtime={onSelectShowtime}
        />
      </section>

      {trailerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#08070D]/90 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl rounded-xl border border-white/15 bg-[#120D20] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
              <span className="font-display text-sm font-semibold text-[#F5F2FA]">{movie.title} — Trailer Preview</span>
              <button
                type="button"
                aria-label="Close trailer modal"
                onClick={() => setTrailerOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-[#A9A1B5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-8 text-center space-y-4 bg-[#08070D]">
              <p className="text-xs text-[#D8B56A]">Studio Trailer Stage · {movie.language}</p>
              <p className="font-display text-2xl font-bold text-[#F5F2FA]">{movie.title}</p>
              <p className="text-sm text-[#A9A1B5]">{movie.description}</p>
              {movie.trailerUrl && (
                <a
                  href={movie.trailerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
                >
                  <span>Search Official Trailer on YouTube</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
