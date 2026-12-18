import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type {
  Booking,
  IntegrationStatus,
  Movie,
  NotificationRecord,
  ShowSessionConfig,
  Showtime,
  SnackItem,
  SnackOrder,
  Theatre,
  UserProfile,
} from './types';
import { apiFetch, setAuthToken } from './lib/api';
import type { AppRoute } from './lib/categories';
import { DEFAULT_SHOW_SESSIONS } from './lib/timeUtils';
import { Header } from './components/Header';
import { Footer } from './components/Footer';

const HomePage = lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage })),
);
const AuthPage = lazy(() =>
  import('./pages/CategoryAndAuthPages').then((m) => ({ default: m.AuthPage })),
);
const CategoryPage = lazy(() =>
  import('./pages/CategoryAndAuthPages').then((m) => ({ default: m.CategoryPage })),
);
const MoviesPage = lazy(() =>
  import('./pages/MoviesAndDetailsPages').then((m) => ({ default: m.MoviesPage })),
);
const MovieDetailPage = lazy(() =>
  import('./pages/MoviesAndDetailsPages').then((m) => ({ default: m.MovieDetailPage })),
);
const TheatresPage = lazy(() =>
  import('./pages/TheatreSuitePages').then((m) => ({ default: m.TheatresPage })),
);
const PredictorPage = lazy(() =>
  import('./pages/TheatreSuitePages').then((m) => ({ default: m.PredictorPage })),
);
const ExplorerPage = lazy(() =>
  import('./pages/TheatreSuitePages').then((m) => ({ default: m.ExplorerPage })),
);
const ComparePage = lazy(() =>
  import('./pages/TheatreSuitePages').then((m) => ({ default: m.ComparePage })),
);
const SeatsPage = lazy(() =>
  import('./pages/BookingFlowPages').then((m) => ({ default: m.SeatsPage })),
);
const CheckoutPage = lazy(() =>
  import('./pages/BookingFlowPages').then((m) => ({ default: m.CheckoutPage })),
);
const TicketPage = lazy(() =>
  import('./pages/BookingFlowPages').then((m) => ({ default: m.TicketPage })),
);
const BookingsPage = lazy(() =>
  import('./pages/BookingFlowPages').then((m) => ({ default: m.BookingsPage })),
);
const SnacksPage = lazy(() =>
  import('./pages/SnackAndTrackerPages').then((m) => ({ default: m.SnacksPage })),
);
const TrackerPage = lazy(() =>
  import('./pages/SnackAndTrackerPages').then((m) => ({ default: m.TrackerPage })),
);
const AccessibilityPage = lazy(() =>
  import('./pages/AccountAndSmartPages').then((m) => ({ default: m.AccessibilityPage })),
);
const MaintenancePage = lazy(() =>
  import('./pages/AccountAndSmartPages').then((m) => ({ default: m.MaintenancePage })),
);
const NotificationsPage = lazy(() =>
  import('./pages/AccountAndSmartPages').then((m) => ({ default: m.NotificationsPage })),
);
const AdminPage = lazy(() =>
  import('./pages/StaffAdminAwsPages').then((m) => ({ default: m.AdminPage })),
);
const AwsPage = lazy(() =>
  import('./pages/StaffAdminAwsPages').then((m) => ({ default: m.AwsPage })),
);
const StaffPage = lazy(() =>
  import('./pages/StaffAdminAwsPages').then((m) => ({ default: m.StaffPage })),
);

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [routeParam, setRouteParam] = useState<string>('');
  const [user, setUser] = useState<UserProfile | null>(null);

  // Public catalog state
  const [movies, setMovies] = useState<Movie[]>([]);
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [showtimes, setShowtimes] = useState<Showtime[]>([]);
  const [sessionConfigs, setSessionConfigs] = useState<ShowSessionConfig[]>(DEFAULT_SHOW_SESSIONS);
  const [snacks, setSnacks] = useState<SnackItem[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);

  // User-scoped state
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [snackOrders, setSnackOrders] = useState<SnackOrder[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  // Active flow selections
  const [selectedMovieId, setSelectedMovieId] = useState<string>('');
  const [selectedShowtimeId, setSelectedShowtimeId] = useState<string>('');
  const [lockedSeats, setLockedSeats] = useState<string[]>([]);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [activeTicketBooking, setActiveTicketBooking] = useState<Booking | null>(null);
  const [activeTrackerOrderId, setActiveTrackerOrderId] = useState<string>('');
  const [bootError, setBootError] = useState<string | null>(null);

  const loadPublicData = useCallback(async () => {
    try {
      const [mRes, tRes, sRes, snRes, hRes] = await Promise.all([
        apiFetch<{ movies: Movie[] }>('/api/movies'),
        apiFetch<{ theatres: Theatre[] }>('/api/theatres'),
        apiFetch<{ showtimes: Showtime[]; sessionConfigs?: ShowSessionConfig[] }>('/api/showtimes'),
        apiFetch<{ snacks: SnackItem[] }>('/api/snacks'),
        apiFetch<{ integrations: IntegrationStatus }>('/api/health'),
      ]);
      setMovies(mRes.movies);
      setTheatres(tRes.theatres);
      setShowtimes(sRes.showtimes);
      if (sRes.sessionConfigs && sRes.sessionConfigs.length === 5) {
        setSessionConfigs(sRes.sessionConfigs);
      }
      setSnacks(snRes.snacks);
      setIntegrations(hRes.integrations);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to reach Movie Magic API.');
    }
  }, []);

  const loadUserData = useCallback(async (activeUser: UserProfile | null) => {
    if (!activeUser) {
      setBookings([]);
      setSnackOrders([]);
      setNotifications([]);
      return;
    }
    try {
      const [bRes, oRes, nRes] = await Promise.all([
        apiFetch<{ bookings: Booking[] }>('/api/bookings'),
        apiFetch<{ orders: SnackOrder[] }>('/api/snack-orders'),
        apiFetch<{ notifications: NotificationRecord[] }>('/api/notifications'),
      ]);
      setBookings(bRes.bookings);
      setSnackOrders(oRes.orders);
      setNotifications(nRes.notifications);
    } catch {
      // ignore background user sync error
    }
  }, []);

  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    loadUserData(user);
  }, [user, loadUserData]);

  const navigate = (nextRoute: AppRoute, param = '') => {
    setRoute(nextRoute);
    setRouteParam(param);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectMovie = (movieId: string) => {
    setSelectedMovieId(movieId);
    navigate('movie-detail', movieId);
  };

  const handleSelectShowtime = (showtimeId: string) => {
    setSelectedShowtimeId(showtimeId);
    navigate('seats', showtimeId);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    navigate('home');
  };

  const selectedMovie =
    movies.find((m) => m.id === (selectedMovieId || routeParam)) || movies[0] || null;
  const activeShowtime =
    showtimes.find((s) => s.id === selectedShowtimeId) || showtimes[0] || null;
  const activeShowtimeMovie =
    movies.find((m) => m.id === activeShowtime?.movieId) || null;
  const activeShowtimeTheatre =
    theatres.find((t) => t.id === activeShowtime?.theatreId) || null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen flex flex-col bg-[#08070D] text-[#F5F2FA]">
      <Header
        currentRoute={route}
        user={user}
        unreadNotifications={unreadCount}
        onNavigate={navigate}
        onLogout={handleLogout}
      />

      {bootError && (
        <div role="alert" className="bg-rose-500/15 border-b border-rose-500/40 px-4 py-2 text-center text-xs text-rose-200">
          {bootError}
        </div>
      )}

      <main className="flex-1">
        <Suspense
          fallback={
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-[#A9A1B5]">
              Loading cinema experience...
            </div>
          }
        >
        {route === 'home' && (
          <HomePage
            movies={movies}
            theatres={theatres}
            showtimes={showtimes}
            onNavigate={navigate}
            onSelectMovie={handleSelectMovie}
            onSelectShowtime={handleSelectShowtime}
          />
        )}

        {route === 'category' && (
          <CategoryPage categoryId={routeParam} user={user} onNavigate={navigate} />
        )}

        {route === 'auth' && (
          <AuthPage
            user={user}
            onAuthSuccess={(u) => setUser(u)}
            onLogout={handleLogout}
            onNavigate={navigate}
          />
        )}

        {route === 'movies' && (
          <MoviesPage
            movies={movies}
            integrations={integrations}
            onSelectMovie={handleSelectMovie}
          />
        )}

        {route === 'movie-detail' && selectedMovie && (
          <MovieDetailPage
            movie={selectedMovie}
            theatres={theatres}
            showtimes={showtimes}
            sessionConfigs={sessionConfigs}
            onBack={() => navigate('movies')}
            onSelectShowtime={handleSelectShowtime}
            onNavigate={navigate}
          />
        )}

        {route === 'theatres' && (
          <TheatresPage
            theatres={theatres}
            movies={movies}
            showtimes={showtimes}
            sessionConfigs={sessionConfigs}
            integrations={integrations}
            initialTheatreId={routeParam || undefined}
            onSelectShowtime={handleSelectShowtime}
            onOpenExplorer={(tId) => navigate('explorer', tId)}
          />
        )}

        {route === 'predictor' && (
          <PredictorPage showtimes={showtimes} movies={movies} theatres={theatres} />
        )}

        {route === 'explorer' && (
          <ExplorerPage theatres={theatres} initialTheatreId={routeParam || undefined} />
        )}

        {route === 'compare' && (
          <ComparePage
            movies={movies}
            theatres={theatres}
            showtimes={showtimes}
            initialMovieId={routeParam || undefined}
            onSelectShowtime={handleSelectShowtime}
          />
        )}

        {route === 'seats' && (
          <SeatsPage
            showtime={activeShowtime}
            movie={activeShowtimeMovie}
            theatre={activeShowtimeTheatre}
            allShowtimes={showtimes}
            theatres={theatres}
            sessionConfigs={sessionConfigs}
            user={user}
            onBack={() => navigate('movies')}
            onChangeShowtime={(nextId) => {
              setSelectedShowtimeId(nextId);
              setLockedSeats([]);
              setLockedUntil(null);
              setRouteParam(nextId);
            }}
            onNavigate={navigate}
            onProceedToCheckout={(shwId, seats, until) => {
              setSelectedShowtimeId(shwId);
              setLockedSeats(seats);
              setLockedUntil(until);
              navigate('checkout');
            }}
          />
        )}

        {route === 'checkout' && (
          <CheckoutPage
            showtime={activeShowtime}
            movie={activeShowtimeMovie}
            theatre={activeShowtimeTheatre}
            selectedSeats={lockedSeats}
            lockedUntil={lockedUntil}
            integrations={integrations}
            onBack={() => navigate('seats', selectedShowtimeId)}
            onBookingConfirmed={async (booking) => {
              setActiveTicketBooking(booking);
              setLockedSeats([]);
              setLockedUntil(null);
              await Promise.all([loadPublicData(), loadUserData(user)]);
              navigate('ticket', booking.id);
            }}
          />
        )}

        {route === 'ticket' && (
          <TicketPage
            booking={
              activeTicketBooking ||
              bookings.find((b) => b.id === routeParam) ||
              bookings[0] ||
              null
            }
            showtimes={showtimes}
            onNavigate={navigate}
          />
        )}

        {route === 'bookings' && (
          <BookingsPage
            bookings={bookings}
            showtimes={showtimes}
            user={user}
            onRefresh={() => loadUserData(user)}
            onOpenTicket={(b) => {
              setActiveTicketBooking(b);
              navigate('ticket', b.id);
            }}
            onNavigate={navigate}
          />
        )}

        {route === 'snacks' && (
          <SnacksPage
            snacks={snacks}
            bookings={bookings}
            user={user}
            initialBookingId={routeParam || undefined}
            onOrderCreated={async (order) => {
              setActiveTrackerOrderId(order.id);
              await loadUserData(user);
              navigate('tracker', order.id);
            }}
            onNavigate={navigate}
          />
        )}

        {route === 'tracker' && (
          <TrackerPage
            orders={snackOrders}
            user={user}
            initialOrderId={activeTrackerOrderId || routeParam || undefined}
            onRefresh={() => loadUserData(user)}
            onNavigate={navigate}
          />
        )}

        {route === 'notifications' && (
          <NotificationsPage
            notifications={notifications}
            integrations={integrations}
            user={user}
            onRefresh={() => loadUserData(user)}
            onNavigate={navigate}
          />
        )}

        {route === 'accessibility' && (
          <AccessibilityPage
            theatres={theatres}
            bookings={bookings}
            user={user}
            onNavigate={navigate}
          />
        )}

        {route === 'maintenance' && (
          <MaintenancePage theatres={theatres} user={user} onNavigate={navigate} />
        )}

        {route === 'staff' && (
          <StaffPage
            user={user}
            orders={snackOrders}
            bookings={bookings}
            onRefresh={() => loadUserData(user)}
            onNavigate={navigate}
          />
        )}

        {route === 'admin' && (
          <AdminPage
            user={user}
            movies={movies}
            theatres={theatres}
            showtimes={showtimes}
            sessionConfigs={sessionConfigs}
            snacks={snacks}
            onRefreshAll={async () => {
              await loadPublicData();
              await loadUserData(user);
            }}
            onNavigate={navigate}
          />
        )}

        {route === 'aws' && <AwsPage />}
        </Suspense>
      </main>

      <Footer
        demoModeActive={Boolean(integrations?.demoModeActive ?? true)}
        onNavigate={navigate}
      />
    </div>
  );
}
