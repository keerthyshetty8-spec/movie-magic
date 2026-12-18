import { lazy, Suspense, useRef, useState } from 'react';
import { Play, Ticket, Compass, ArrowRight, ChevronLeft, ChevronRight, X, MapPin, ExternalLink } from 'lucide-react';
import type { Movie, MovieSection, Showtime, Theatre } from '../types';
import type { AppRoute } from '../lib/categories';
import { ArtworkRenderer } from '../components/ArtworkRenderer';

const Hero3DCanvas = lazy(() =>
  import('../components/Hero3DCanvas').then((m) => ({ default: m.Hero3DCanvas })),
);

interface HomePageProps {
  movies: Movie[];
  theatres: Theatre[];
  showtimes: Showtime[];
  onNavigate: (route: AppRoute, param?: string) => void;
  onSelectMovie: (movieId: string) => void;
  onSelectShowtime: (showtimeId: string) => void;
}

const SECTION_TABS: Array<{ id: MovieSection; label: string }> = [
  { id: 'trending', label: 'Trending' },
  { id: 'now_showing', label: 'Now Showing' },
  { id: 'telugu_demo', label: 'Telugu Demo' },
  { id: 'coming_soon', label: 'Coming Soon' },
  { id: 'popular', label: 'Popular' },
  { id: 'recommended', label: 'Recommended' },
];

function getRatingDisplay(movie: Movie): string {
  if (movie.rating !== null && typeof movie.rating === 'number') {
    return `Rating ${movie.rating.toFixed(1)}`;
  }
  return movie.isDemoCatalogue ? `${movie.releaseYear} · Demo` : `${movie.releaseYear}`;
}

export function HomePage({
  movies,
  theatres,
  showtimes,
  onNavigate,
  onSelectMovie,
}: HomePageProps) {
  const featuredMovies = movies.slice(0, 5);
  const [heroIdx, setHeroIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<MovieSection>('trending');
  const [trailerMovie, setTrailerMovie] = useState<Movie | null>(null);
  const teluguRailRef = useRef<HTMLDivElement | null>(null);

  const heroMovie = featuredMovies[heroIdx] || movies[0];
  const filteredMovies = movies.filter((m) => m.sections.includes(activeTab));
  const teluguMovies = movies.filter((m) => m.isTeluguCollection || m.sections.includes('telugu_demo'));

  const scrollTeluguRail = (dir: -1 | 1) => {
    teluguRailRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <div className="space-y-20">
      {/* 1. Immersive 3D Cinema Hero */}
      <section className="relative min-h-[540px] lg:min-h-[620px] flex items-center overflow-hidden border-b border-white/10">
        <Suspense fallback={null}>
          <Hero3DCanvas />
        </Suspense>
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#08070D] via-[#08070D]/85 to-[#08070D]/35 pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#D8B56A] font-medium">
              <span>Featured Premiere</span>
              <span aria-hidden="true">·</span>
              <span>Demo Mode Presentation</span>
            </div>

            {heroMovie && (
              <>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#F5F2FA] leading-[1.08] [text-wrap:balance]">
                  {heroMovie.title}
                </h1>
                <p className="text-sm sm:text-base text-[#A9A1B5] max-w-xl leading-relaxed">
                  {heroMovie.description}
                </p>
                <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-[#F5F2FA]">
                  <span className="font-mono-tabular text-[#D8B56A] font-semibold">
                    {getRatingDisplay(heroMovie)}
                  </span>
                  <span aria-hidden="true" className="text-[#A9A1B5]">·</span>
                  <span>{heroMovie.genres.join(' / ')}</span>
                  <span aria-hidden="true" className="text-[#A9A1B5]">·</span>
                  <span>{heroMovie.language}</span>
                  <span aria-hidden="true" className="text-[#A9A1B5]">·</span>
                  <span className="font-mono-tabular">{heroMovie.runtimeMin} min</span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectMovie(heroMovie.id)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] transition-colors"
                  >
                    <Ticket className="w-4 h-4" />
                    <span>Book Tickets</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrailerMovie(heroMovie)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-medium bg-[#120D20] border border-white/15 hover:border-[#D8B56A]/60 text-[#F5F2FA] transition-colors"
                  >
                    <Play className="w-4 h-4 text-[#D8B56A]" />
                    <span>Watch Trailer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('movies')}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium text-[#A9A1B5] hover:text-[#F5F2FA] transition-colors"
                  >
                    <span>Explore Movies</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}

            {/* Carousel Controls */}
            {featuredMovies.length > 1 && (
              <div className="flex items-center gap-4 pt-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Previous featured film"
                    onClick={() => setHeroIdx((i) => (i - 1 + featuredMovies.length) % featuredMovies.length)}
                    className="w-9 h-9 rounded-lg border border-white/15 bg-[#120D20]/90 flex items-center justify-center text-[#F5F2FA] hover:border-[#8B5CF6]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next featured film"
                    onClick={() => setHeroIdx((i) => (i + 1) % featuredMovies.length)}
                    className="w-9 h-9 rounded-lg border border-white/15 bg-[#120D20]/90 flex items-center justify-center text-[#F5F2FA] hover:border-[#8B5CF6]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {featuredMovies.map((m, idx) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-label={`Feature ${m.title}`}
                      onClick={() => setHeroIdx(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === heroIdx ? 'w-8 bg-[#D8B56A]' : 'w-3 bg-white/25 hover:bg-white/45'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right side: Floating 3D Perspective Poster */}
          {heroMovie && (
            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              <button
                type="button"
                onClick={() => onSelectMovie(heroMovie.id)}
                className="cinema-card-3d group relative w-64 sm:w-72 aspect-[3/4] rounded-xl overflow-hidden border border-[#D8B56A]/35 bg-[#120D20] text-left shadow-2xl"
              >
                <ArtworkRenderer
                  src={heroMovie.posterUrl}
                  alt={`${heroMovie.title} poster`}
                  title={heroMovie.title}
                  subtitle={heroMovie.tagline}
                  className="w-full h-full"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-[#08070D] via-[#08070D]/80 to-transparent">
                  <p className="text-xs text-[#D8B56A] font-medium">More Than Just A Booking</p>
                  <p className="font-display text-base font-semibold text-[#F5F2FA] mt-0.5">
                    {heroMovie.title}
                  </p>
                </div>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 2. Movie Discovery Carousel / Tabs */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2FA]">
              Curated Cinema Lineup
            </h2>
            <p className="text-sm text-[#A9A1B5] mt-1">
              Discover films in our demo catalogue across laser projection, Dolby Atmos, and IMAX suites.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#120D20] border border-white/10">
            {SECTION_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#8B5CF6] text-[#F5F2FA]'
                    : 'text-[#A9A1B5] hover:text-[#F5F2FA]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredMovies.map((movie) => (
            <article
              key={movie.id}
              className="cinema-card-3d rounded-xl overflow-hidden border border-white/10 bg-[#120D20] flex flex-col"
            >
              <button
                type="button"
                onClick={() => onSelectMovie(movie.id)}
                className="relative aspect-[3/4] w-full overflow-hidden text-left block"
              >
                <ArtworkRenderer
                  src={movie.posterUrl}
                  alt={movie.title}
                  title={movie.title}
                  subtitle={`${movie.language} · ${movie.releaseYear}`}
                  className="w-full h-full"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#120D20] via-transparent to-transparent opacity-70" />
              </button>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-[#A9A1B5]">
                    <span className="font-mono-tabular text-[#D8B56A] font-semibold">
                      {getRatingDisplay(movie)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{movie.genres[0]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{movie.runtimeMin}m</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[#F5F2FA] line-clamp-1">
                    {movie.title}
                  </h3>
                  <p className="text-xs text-[#A9A1B5] line-clamp-2">{movie.tagline}</p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <span className="text-xs text-[#A9A1B5] truncate">{movie.language}</span>
                  <button
                    type="button"
                    onClick={() => onSelectMovie(movie.id)}
                    className="text-xs font-semibold text-[#B56CFF] hover:text-[#D8B56A] whitespace-nowrap transition-colors"
                  >
                    View Showtimes →
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('movies')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-white/15 bg-[#120D20] text-[#F5F2FA] hover:border-[#8B5CF6]"
          >
            <span>Search Full Catalog & Filters</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* 3. Featured Telugu Movie Demo Collection Carousel */}
      {teluguMovies.length > 0 && (
        <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <p className="text-xs font-semibold text-[#D8B56A] uppercase tracking-wider">
                Demo Catalogue Entries · Telugu Cinema
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2FA] mt-1">
                Telugu Movie Demo Collection ({teluguMovies.length})
              </h2>
              <p className="text-sm text-[#A9A1B5] mt-1">
                Explore iconic Telugu blockbusters and fan favorites as clearly labelled demonstration catalogue listings with demo showtimes.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Scroll Telugu collection left"
                onClick={() => scrollTeluguRail(-1)}
                className="w-9 h-9 rounded-lg border border-white/15 bg-[#120D20] flex items-center justify-center text-[#F5F2FA] hover:border-[#8B5CF6]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Scroll Telugu collection right"
                onClick={() => scrollTeluguRail(1)}
                className="w-9 h-9 rounded-lg border border-white/15 bg-[#120D20] flex items-center justify-center text-[#F5F2FA] hover:border-[#8B5CF6]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('movies')}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
              >
                Browse All Telugu
              </button>
            </div>
          </div>

          <div
            ref={teluguRailRef}
            className="flex gap-5 overflow-x-auto pb-3 snap-x snap-mandatory"
          >
            {teluguMovies.map((movie) => (
              <article
                key={movie.id}
                className="cinema-card-3d snap-start shrink-0 w-60 rounded-xl overflow-hidden border border-white/10 bg-[#120D20] flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onSelectMovie(movie.id)}
                  className="relative aspect-[3/4] w-full overflow-hidden text-left block"
                >
                  <ArtworkRenderer
                    src={movie.posterUrl}
                    alt={`${movie.title} Telugu Demo Poster`}
                    title={movie.title}
                    subtitle={`${movie.language} · ${movie.releaseYear}`}
                    className="w-full h-full"
                  />
                </button>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono-tabular text-[#D8B56A]">
                      Telugu · {movie.releaseYear} · {movie.runtimeMin}m
                    </p>
                    <h3 className="font-display text-base font-semibold text-[#F5F2FA] mt-0.5 line-clamp-1">
                      {movie.title}
                    </h3>
                    <p className="text-[11px] text-[#A9A1B5] mt-1 line-clamp-1">
                      {movie.genres.join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectMovie(movie.id)}
                    className="w-full py-2 rounded-lg text-xs font-semibold bg-[#08070D] border border-white/15 hover:border-[#8B5CF6] text-[#F5F2FA] transition-colors"
                  >
                    Details & Demo Showtimes
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 4. Featured Theatres Preview */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F2FA]">
              Signature Demo Theatres
            </h2>
            <p className="text-sm text-[#A9A1B5] mt-1">
              Explore auditorium layouts, acoustic specs, accessibility services, and live showtimes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('explorer')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D8B56A] text-[#08070D] hover:bg-[#e7c77f] transition-colors whitespace-nowrap shrink-0"
          >
            <Compass className="w-4 h-4" />
            <span>Open 360° Auditorium Explorer</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {theatres.map((theatre) => {
            const theatreShows = showtimes.filter((s) => s.theatreId === theatre.id);
            return (
              <div
                key={theatre.id}
                className="rounded-xl overflow-hidden border border-white/10 bg-[#120D20] flex flex-col"
              >
                <div className="relative aspect-[16/9] overflow-hidden">
                  <ArtworkRenderer
                    src={theatre.imageUrl}
                    alt={theatre.name}
                    title={theatre.name}
                    className="w-full h-full"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#120D20] via-transparent to-transparent" />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <p className="text-xs text-[#D8B56A] font-medium flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{theatre.district}</span>
                    </p>
                    <h3 className="font-display text-lg font-semibold text-[#F5F2FA]">
                      {theatre.name}
                    </h3>
                    <p className="text-xs text-[#A9A1B5]">{theatre.address}</p>
                    <p className="text-xs text-[#A9A1B5] font-mono-tabular pt-1">
                      {theatre.screens.length} screens · {theatreShows.length} scheduled shows
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => onNavigate('theatres', theatre.id)}
                      className="flex-1 px-3 py-2 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] transition-colors"
                    >
                      Theatre Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('explorer', theatre.id)}
                      className="px-3 py-2 rounded-lg text-xs font-medium border border-white/15 text-[#F5F2FA] hover:border-[#D8B56A]"
                    >
                      360° 3D View
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Trailer Modal */}
      {trailerMovie && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${trailerMovie.title} Trailer Preview`}
          className="fixed inset-0 z-50 bg-[#08070D]/90 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl rounded-xl bg-[#120D20] border border-white/15 overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F5F2FA]">
                  {trailerMovie.title} — Trailer Preview
                </h3>
                <p className="text-xs text-[#A9A1B5]">
                  {trailerMovie.language} · {trailerMovie.genres.join(' · ')} · {trailerMovie.runtimeMin} min
                </p>
              </div>
              <button
                type="button"
                aria-label="Close trailer"
                onClick={() => setTrailerMovie(null)}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-[#A9A1B5] hover:text-[#F5F2FA]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative aspect-video bg-[#08070D] flex flex-col items-center justify-center p-6 text-center">
              <ArtworkRenderer
                src={trailerMovie.backdropUrl}
                alt={trailerMovie.title}
                title={trailerMovie.title}
                className="absolute inset-0 w-full h-full opacity-40"
              />
              <div className="relative z-10 max-w-md space-y-4">
                <p className="text-xs text-[#D8B56A] font-medium">Cinematic Preview Stage</p>
                <p className="font-display text-2xl font-bold text-[#F5F2FA]">{trailerMovie.title}</p>
                <p className="text-sm text-[#A9A1B5]">{trailerMovie.tagline}</p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const mId = trailerMovie.id;
                      setTrailerMovie(null);
                      onSelectMovie(mId);
                    }}
                    className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA]"
                  >
                    Book Seats for This Film
                  </button>
                  {trailerMovie.trailerUrl && (
                    <a
                      href={trailerMovie.trailerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-medium border border-white/20 bg-[#120D20] text-[#F5F2FA] hover:border-[#D8B56A]"
                    >
                      <span>Open Official Trailer Search</span>
                      <ExternalLink className="w-3.5 h-3.5 text-[#D8B56A]" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
