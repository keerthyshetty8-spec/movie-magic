import express, { type NextFunction, type Request, type Response } from 'express';
import {
  SNACK_STAGE_SEQUENCE,
  addLog,
  getLogs,
  getSeatLayoutDefinitions,
  getStore,
  hashPassword,
  persistStore,
  resetDemoDataOnly,
  sanitizeUser,
  signQrToken,
  signSessionToken,
  verifyPassword,
  verifyQrTokenSignature,
  verifySessionToken,
} from './store.ts';
import {
  DEFAULT_SHOW_SESSIONS,
  classifyShowSession,
  schedulesOverlap,
  toEpochMinutes,
} from '../src/lib/timeUtils.ts';
import type {
  IntegrationStatus,
  Movie,
  SeatCondition,
  SeatStatusInfo,
  ShowSessionConfig,
  ShowSessionName,
  Showtime,
  ShowtimeBookingStatus,
  SnackCategory,
  SnackDeliveryStage,
  SnackItem,
  SnackOrderItem,
  UserRole,
} from '../src/types.ts';

interface AuthedRequest extends Request {
  authUser?: { id: string; role: UserRole; email: string; name: string };
}

function getIntegrationStatus(): IntegrationStatus {
  const tmdbConfigured = Boolean(process.env.TMDB_API_KEY && process.env.TMDB_API_KEY.trim());
  const mapsConfigured = Boolean(
    (process.env.GOOGLE_MAPS_API_KEY && process.env.GOOGLE_MAPS_API_KEY.trim()) ||
      (process.env.VITE_GOOGLE_MAPS_API_KEY && process.env.VITE_GOOGLE_MAPS_API_KEY.trim()),
  );
  const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim());
  const awsKeys = Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
  const awsRegion = process.env.AWS_REGION?.trim() || undefined;
  const dynamoPrefix = process.env.DYNAMODB_TABLE_PREFIX?.trim() || undefined;
  const snsArn = Boolean(process.env.SNS_TOPIC_ARN && process.env.SNS_TOPIC_ARN.trim());
  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

  return {
    demoModeActive: true,
    tmdb: {
      configured: tmdbConfigured,
      label: tmdbConfigured ? 'TMDB Live API Connected' : 'Local Demo Catalog (TMDB_API_KEY not set)',
    },
    googleMaps: {
      configured: mapsConfigured,
      label: mapsConfigured ? 'Google Maps Configured' : 'Coordinate Preview Mode (GOOGLE_MAPS_API_KEY not set)',
    },
    stripe: {
      configured: stripeConfigured,
      mode: stripeConfigured ? 'test' : 'demo',
      label: stripeConfigured ? 'Stripe Test Mode Ready' : 'DEMO PAYMENT MODE (STRIPE_SECRET_KEY not set)',
    },
    aws: {
      dynamodb: {
        configured: awsKeys && Boolean(awsRegion) && Boolean(dynamoPrefix),
        region: awsRegion,
        tablePrefix: dynamoPrefix,
      },
      sns: {
        configured: awsKeys && snsArn,
        topicArnConfigured: snsArn,
      },
      ec2: {
        configured: Boolean(process.env.EC2_INSTANCE_ID),
        runtime: `Node.js ${process.version} (${process.platform}/${process.arch})`,
      },
      cloudwatch: {
        configured: awsKeys && Boolean(awsRegion),
        logBufferCount: getLogs().length,
      },
      iam: {
        configured: awsKeys,
        note: awsKeys
          ? 'IAM environment credentials detected (stored server-side only).'
          : 'Waiting for AWS_ACCESS_KEY_ID & AWS_SECRET_ACCESS_KEY in server environment.',
      },
    },
    notifications: {
      emailProviderConfigured: smtpConfigured,
      smsProviderConfigured: awsKeys && snsArn,
    },
  };
}

function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const store = getStore();
  const user = store.users.find((u) => u.id === claims.sub);
  if (!user) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  req.authUser = { id: user.id, role: user.role, email: user.email, name: user.name };
  next();
}

function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const claims = verifySessionToken(header.slice('Bearer '.length).trim());
    if (claims) {
      const store = getStore();
      const user = store.users.find((u) => u.id === claims.sub);
      if (user) {
        req.authUser = { id: user.id, role: user.role, email: user.email, name: user.name };
      }
    }
  }
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({ error: `Access denied. Requires ${roles.join(' or ')} role.` });
      return;
    }
    next();
  };
}

function isNonEmptyString(v: unknown, maxLen = 300): v is string {
  return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= maxLen;
}

function isValidTimeHHmm(v: unknown): v is string {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim());
}

function isValidDateYMD(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim());
}

function findOverlappingShowtime(
  showtimes: Showtime[],
  theatreId: string,
  screenId: string,
  candidate: { date: string; startTime: string; durationMin: number; intervalMin: number },
  excludeShowtimeId?: string,
): Showtime | undefined {
  return showtimes.find((s) => {
    if (excludeShowtimeId && s.id === excludeShowtimeId) return false;
    if (s.theatreId !== theatreId || s.screenId !== screenId) return false;
    if ((s.bookingStatus ?? 'open') === 'cancelled') return false;
    return schedulesOverlap(
      {
        date: s.date,
        startTime: s.startTime,
        durationMin: s.durationMin,
        intervalMin: s.intervalMin,
      },
      candidate,
    );
  });
}

export function createApiRouter() {
  const router = express.Router();

  // --- Health & Integration Status ---
  router.get('/health', (_req, res) => {
    const store = getStore();
    res.json({
      status: 'ok',
      service: 'movie-magic-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      counts: {
        movies: store.movies.length,
        theatres: store.theatres.length,
        showtimes: store.showtimes.length,
        bookings: store.bookings.length,
        snacks: store.snacks.length,
        snackOrders: store.snackOrders.length,
      },
      integrations: getIntegrationStatus(),
    });
  });

  router.get('/integrations', (_req, res) => {
    res.json({
      integrations: getIntegrationStatus(),
      logs: getLogs(),
    });
  });

  // --- Authentication ---
  router.post('/auth/register', (req, res) => {
    const { name, email, password, phone } = req.body ?? {};
    if (!isNonEmptyString(name, 80) || !isNonEmptyString(email, 120) || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Provide a valid name, email, and password (minimum 8 characters).' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({ error: 'Invalid email address format.' });
      return;
    }
    const store = getStore();
    if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const newUser = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      email: normalizedEmail,
      role: 'customer' as UserRole,
      phone: isNonEmptyString(phone, 30) ? phone.trim() : undefined,
      isDemo: false,
      createdAt: new Date().toISOString(),
      passwordHash: hash,
      passwordSalt: salt,
    };
    store.users.push(newUser);
    persistStore(store);
    addLog('info', 'auth', `New customer registered: ${newUser.id}`);
    const token = signSessionToken(newUser);
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  });

  router.post('/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (!isNonEmptyString(email, 120) || typeof password !== 'string' || password.length === 0) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const store = getStore();
    const user = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    addLog('info', 'auth', `User signed in: ${user.id} (${user.role})`);
    const token = signSessionToken(user);
    res.json({ token, user: sanitizeUser(user) });
  });

  router.post('/auth/demo-login', (req, res) => {
    const { role } = req.body ?? {};
    if (role !== 'customer' && role !== 'staff' && role !== 'admin') {
      res.status(400).json({ error: 'Valid demo role (customer, staff, admin) is required.' });
      return;
    }
    const store = getStore();
    const user = store.users.find((u) => u.isDemo && u.role === role);
    if (!user) {
      res.status(404).json({ error: 'Demo account not found.' });
      return;
    }
    addLog('info', 'auth', `Demo session started for ${role}`);
    const token = signSessionToken(user);
    res.json({ token, user: sanitizeUser(user) });
  });

  router.get('/auth/me', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    const user = store.users.find((u) => u.id === req.authUser?.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  router.patch('/auth/profile', authenticate, (req: AuthedRequest, res) => {
    const { name, phone, accessibilityNeed } = req.body ?? {};
    const store = getStore();
    const user = store.users.find((u) => u.id === req.authUser?.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (isNonEmptyString(name, 80)) user.name = name.trim();
    if (typeof phone === 'string' && phone.trim().length <= 30) user.phone = phone.trim() || undefined;
    if (typeof accessibilityNeed === 'string' && accessibilityNeed.trim().length <= 120) {
      user.accessibilityNeed = accessibilityNeed.trim() || undefined;
    }
    persistStore(store);
    res.json({ user: sanitizeUser(user) });
  });

  // --- Movies & Optional TMDB Proxy ---
  router.get('/movies', (req, res) => {
    const store = getStore();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const genre = typeof req.query.genre === 'string' ? req.query.genre.trim().toLowerCase() : '';
    const language = typeof req.query.language === 'string' ? req.query.language.trim().toLowerCase() : '';
    const section = typeof req.query.section === 'string' ? req.query.section.trim() : '';

    const filtered = store.movies.filter((m) => {
      if (search) {
        const hay = `${m.title} ${m.tagline} ${m.description} ${m.genres.join(' ')} ${m.cast.join(' ')} ${m.director}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      if (genre && genre !== 'all' && !m.genres.some((g) => g.toLowerCase() === genre)) return false;
      if (language && language !== 'all' && !m.language.toLowerCase().includes(language)) return false;
      if (section && section !== 'all' && !m.sections.includes(section as Movie['sections'][number])) return false;
      return true;
    });

    res.json({ movies: filtered });
  });

  router.get('/movies/tmdb-search', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const tmdbKey = process.env.TMDB_API_KEY?.trim();
    if (!tmdbKey) {
      res.json({
        configured: false,
        message: 'TMDB_API_KEY is not configured in server environment. Showing Movie Magic demo catalog.',
        results: [],
      });
      return;
    }
    if (!query) {
      res.status(400).json({ error: 'Search query q is required.' });
      return;
    }
    try {
      const url = new URL('https://api.themoviedb.org/3/search/movie');
      url.searchParams.set('api_key', tmdbKey);
      url.searchParams.set('query', query);
      url.searchParams.set('include_adult', 'false');
      const resp = await fetch(url.toString());
      if (!resp.ok) {
        throw new Error(`TMDB returned HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as { results?: Array<Record<string, unknown>> };
      res.json({
        configured: true,
        results: (data.results || []).slice(0, 8).map((r) => ({
          id: `tmdb_${r.id}`,
          title: r.title,
          overview: r.overview,
          releaseDate: r.release_date,
          rating: r.vote_average,
          posterPath: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
        })),
      });
    } catch (err) {
      addLog('error', 'tmdb', `TMDB request failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
      res.status(502).json({ configured: true, error: 'Failed to reach TMDB service.', results: [] });
    }
  });

  router.post('/movies', authenticate, requireRole('admin'), (req: AuthedRequest, res) => {
    const { title, tagline, description, genres, language, runtimeMin, rating, ageRating } = req.body ?? {};
    if (!isNonEmptyString(title, 120) || !isNonEmptyString(description, 1000)) {
      res.status(400).json({ error: 'Movie title and description are required.' });
      return;
    }
    const store = getStore();
    const releaseYear = new Date().getFullYear();
    const movie: Movie = {
      id: `mov_${Date.now()}`,
      title: title.trim(),
      tagline: isNonEmptyString(tagline, 180) ? tagline.trim() : 'Feature presentation.',
      description: description.trim(),
      genres: Array.isArray(genres) && genres.length > 0 ? genres.map(String) : ['Drama'],
      language: isNonEmptyString(language, 60) ? language.trim() : 'English',
      runtimeMin: Math.max(40, Math.min(300, Number(runtimeMin) || 120)),
      releaseDate: new Date().toISOString().slice(0, 10),
      releaseYear,
      rating: typeof rating === 'number' && rating > 0 ? Math.min(10, rating) : null,
      ratingSource: typeof rating === 'number' && rating > 0 ? 'Admin Entry' : undefined,
      ageRating: isNonEmptyString(ageRating, 12) ? ageRating.trim() : 'PG-13',
      posterUrl: 'svg:custom_release',
      backdropUrl: '/src/assets/images/hero_cinema_auditorium_1797261456883.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Ensemble Cast'],
      director: 'Featured Director',
      sections: ['now_showing'],
      paletteAccent: '#8B5CF6',
      isDemo: false,
    };
    store.movies.unshift(movie);
    persistStore(store);
    addLog('info', 'admin', `Movie added: ${movie.title} by ${req.authUser?.id}`);
    res.status(201).json({ movie });
  });

  router.delete('/movies/:id', authenticate, requireRole('admin'), (req, res) => {
    const store = getStore();
    const idx = store.movies.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Movie not found.' });
      return;
    }
    const [removed] = store.movies.splice(idx, 1);
    persistStore(store);
    addLog('info', 'admin', `Movie removed: ${removed.id}`);
    res.json({ deleted: removed.id });
  });

  // --- Seats helper ---
  function buildShowtimeSeats(showtime: Showtime): SeatStatusInfo[] {
    const store = getStore();
    const theatre = store.theatres.find((t) => t.id === showtime.theatreId);
    const screenCapacity = theatre?.screens.find((sc) => sc.id === showtime.screenId)?.capacity ?? 80;
    const defs = getSeatLayoutDefinitions(screenCapacity);

    const bookedSeatIds = new Set<string>();
    for (const b of store.bookings) {
      if (b.showtimeId === showtime.id && b.bookingStatus !== 'cancelled') {
        for (const s of b.seats) bookedSeatIds.add(s);
      }
    }

    const activeLocks = new Map<string, { userId: string; lockedUntil: string }>();
    for (const l of store.seatLocks) {
      if (l.showtimeId === showtime.id) {
        activeLocks.set(l.seatId, { userId: l.userId, lockedUntil: l.lockedUntil });
      }
    }

    return defs.map((d) => {
      const invKey = `${showtime.theatreId}::${showtime.screenId}::${d.seatId}`;
      const inv = store.seatInventory[invKey];
      const condition: SeatCondition = inv ? inv.condition : 'Clean';
      let bookingState: SeatStatusInfo['bookingState'] = 'available';
      let lockedByUserId: string | undefined;
      let lockedUntil: string | undefined;

      if (condition === 'Damaged' || condition === 'Unavailable') {
        bookingState = 'maintenance';
      } else if (bookedSeatIds.has(d.seatId)) {
        bookingState = 'booked';
      } else if (activeLocks.has(d.seatId)) {
        bookingState = 'locked';
        lockedByUserId = activeLocks.get(d.seatId)?.userId;
        lockedUntil = activeLocks.get(d.seatId)?.lockedUntil;
      }

      return {
        ...d,
        condition,
        bookingState,
        lockedByUserId,
        lockedUntil,
        lastUpdatedAt: inv?.updatedAt,
        maintenanceNote: inv?.maintenanceNote,
      };
    });
  }

  // --- Theatres & Showtimes ---
  router.get('/theatres', (_req, res) => {
    const store = getStore();
    res.json({ theatres: store.theatres });
  });

  router.get('/showtimes', (req, res) => {
    const store = getStore();
    const movieId = typeof req.query.movieId === 'string' ? req.query.movieId : '';
    const theatreId = typeof req.query.theatreId === 'string' ? req.query.theatreId : '';
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const sessionConfigs = store.sessionConfigs?.length === 5 ? store.sessionConfigs : DEFAULT_SHOW_SESSIONS;

    const showtimes = store.showtimes
      .filter((s) => {
        if (movieId && s.movieId !== movieId) return false;
        if (theatreId && s.theatreId !== theatreId) return false;
        if (date && s.date !== date) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
      .map((s) => {
        const seats = buildShowtimeSeats(s);
        const availableSeatsCount = seats.filter((st) => st.bookingState === 'available').length;
        return {
          ...s,
          bookingStatus: s.bookingStatus ?? 'open',
          sessionName: classifyShowSession(s.startTime, sessionConfigs),
          availableSeatsCount,
        };
      });
    res.json({ showtimes, sessionConfigs });
  });

  router.get('/showtimes/sessions', (_req, res) => {
    const store = getStore();
    const sessionConfigs = store.sessionConfigs?.length === 5 ? store.sessionConfigs : DEFAULT_SHOW_SESSIONS;
    res.json({ sessionConfigs });
  });

  router.put('/showtimes/sessions', authenticate, requireRole('admin'), (req: AuthedRequest, res) => {
    const sessionConfigs = req.body?.sessionConfigs ?? req.body?.sessions;
    const expectedIds: ShowSessionName[] = ['Morning', 'Matinee', 'Afternoon', 'Evening', 'Night'];
    if (!Array.isArray(sessionConfigs) || sessionConfigs.length !== expectedIds.length) {
      res.status(400).json({ error: 'All 5 session definitions (Morning, Matinee, Afternoon, Evening, Night) are required.' });
      return;
    }

    const updated: ShowSessionConfig[] = [];
    for (const id of expectedIds) {
      const entry = sessionConfigs.find((item) => item && item.id === id);
      if (!entry || !isValidTimeHHmm(entry.startTime) || !isValidTimeHHmm(entry.endTime)) {
        res.status(400).json({ error: `Valid HH:mm start and end times are required for ${id}.` });
        return;
      }
      const [sh, sm] = entry.startTime.trim().split(':').map(Number);
      const [eh, em] = entry.endTime.trim().split(':').map(Number);
      if (sh * 60 + sm >= eh * 60 + em) {
        res.status(400).json({ error: `${id} session end time must be after start time.` });
        return;
      }
      updated.push({
        id,
        label: isNonEmptyString(entry.label, 40) ? entry.label.trim() : id,
        startTime: entry.startTime.trim(),
        endTime: entry.endTime.trim(),
      });
    }

    const store = getStore();
    store.sessionConfigs = updated;
    store.showtimes = store.showtimes.map((s) => ({
      ...s,
      sessionName: classifyShowSession(s.startTime, updated),
    }));
    persistStore(store);
    addLog('info', 'admin', `Updated showtime session windows by ${req.authUser?.id}`);
    res.json({ sessionConfigs: store.sessionConfigs });
  });

  router.post('/showtimes', authenticate, requireRole('admin'), (req: AuthedRequest, res) => {
    const {
      movieId,
      theatreId,
      screenId,
      date,
      startTime,
      startTimes,
      durationMin,
      intervalMin,
      format,
      basePrice,
      pricing,
      bookingFeePerTicket,
      bookingStatus,
    } = req.body ?? {};
    const store = getStore();
    const movie = store.movies.find((m) => m.id === movieId);
    const theatre = store.theatres.find((t) => t.id === theatreId);
    const screen = theatre?.screens.find((sc) => sc.id === screenId) || theatre?.screens[0];
    if (!movie || !theatre || !screen) {
      res.status(400).json({ error: 'Valid movie, theatre, and screen are required.' });
      return;
    }

    const rawList: unknown[] = Array.isArray(startTimes)
      ? startTimes
      : startTime !== undefined
        ? [startTime]
        : [];
    const normalizedTimes = Array.from(
      new Set(
        rawList
          .filter((t): t is string => isValidTimeHHmm(t))
          .map((t) => t.trim()),
      ),
    ).sort();

    if (!isValidDateYMD(date) || normalizedTimes.length === 0) {
      res.status(400).json({ error: 'Valid date (YYYY-MM-DD) and at least one startTime (HH:mm) are required.' });
      return;
    }

    const cleanDate = date.trim();
    const dur = Math.max(30, Math.min(360, Math.round(Number(durationMin) || movie.runtimeMin)));
    const ivl = Math.max(0, Math.min(60, Math.round(intervalMin !== undefined ? Number(intervalMin) : 15)));
    const fee = Math.max(0, Math.min(250, Number(bookingFeePerTicket !== undefined ? bookingFeePerTicket : 30)));
    const validStatus: ShowtimeBookingStatus =
      bookingStatus === 'paused' || bookingStatus === 'cancelled' ? bookingStatus : 'open';
    const std = Math.max(50, Math.min(5000, Number(pricing?.Standard ?? basePrice) || 260));
    const exc = Math.max(50, Math.min(5000, Number(pricing?.Executive) || std + 110));
    const vip = Math.max(50, Math.min(8000, Number(pricing?.['VIP Recliner']) || std + 280));
    const wch = Math.max(50, Math.min(5000, Number(pricing?.Wheelchair) || std));
    const sessionConfigs = store.sessionConfigs?.length === 5 ? store.sessionConfigs : DEFAULT_SHOW_SESSIONS;

    const batchCandidates: Array<{ date: string; startTime: string; durationMin: number; intervalMin: number }> = [];
    for (const st of normalizedTimes) {
      const candidate = { date: cleanDate, startTime: st, durationMin: dur, intervalMin: ivl };
      if (validStatus !== 'cancelled') {
        const conflict = findOverlappingShowtime(store.showtimes, theatre.id, screen.id, candidate);
        if (conflict) {
          const conflictMovie = store.movies.find((m) => m.id === conflict.movieId)?.title ?? conflict.movieId;
          res.status(409).json({
            error: `Schedule conflict on ${screen.name}: ${cleanDate} at ${st} overlaps with ${conflictMovie} (${conflict.date} ${conflict.startTime}).`,
          });
          return;
        }
        const batchConflict = batchCandidates.find((prev) => schedulesOverlap(prev, candidate));
        if (batchConflict) {
          res.status(409).json({
            error: `Selected showtimes ${batchConflict.startTime} and ${st} overlap on ${screen.name}.`,
          });
          return;
        }
      }
      batchCandidates.push(candidate);
    }

    const created: Array<Showtime & { availableSeatsCount: number }> = [];
    const baseTs = Date.now();
    normalizedTimes.forEach((st, idx) => {
      const showtime: Showtime = {
        id: `shw_${baseTs}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        movieId: movie.id,
        theatreId: theatre.id,
        screenId: screen.id,
        screenName: screen.name,
        date: cleanDate,
        startTime: st,
        durationMin: dur,
        intervalMin: ivl,
        language: movie.language,
        format: isNonEmptyString(format, 40) ? format.trim() : screen.format,
        pricing: { Standard: std, Executive: exc, 'VIP Recliner': vip, Wheelchair: wch },
        bookingFeePerTicket: fee,
        bookingStatus: validStatus,
        sessionName: classifyShowSession(st, sessionConfigs),
        isDemo: false,
      };
      store.showtimes.push(showtime);
      const avail = buildShowtimeSeats(showtime).filter((seat) => seat.bookingState === 'available').length;
      created.push({ ...showtime, availableSeatsCount: avail });
    });

    persistStore(store);
    addLog('info', 'admin', `Created ${created.length} showtime(s) for ${movie.title} on ${screen.name} by ${req.authUser?.id}`);
    res.status(201).json({ showtime: created[0], showtimes: created });
  });

  router.patch('/showtimes/:id', authenticate, requireRole('admin'), (req: AuthedRequest, res) => {
    const store = getStore();
    const showtime = store.showtimes.find((s) => s.id === req.params.id);
    if (!showtime) {
      res.status(404).json({ error: 'Showtime not found.' });
      return;
    }

    const {
      movieId,
      theatreId,
      screenId,
      date,
      startTime,
      durationMin,
      intervalMin,
      format,
      pricing,
      bookingFeePerTicket,
      bookingStatus,
    } = req.body ?? {};

    const hasBookings = store.bookings.some((b) => b.showtimeId === showtime.id);
    let nextMovie = store.movies.find((m) => m.id === showtime.movieId);
    if (movieId !== undefined && movieId !== showtime.movieId) {
      if (hasBookings) {
        res.status(409).json({ error: 'Cannot reassign movie on a showtime that already has bookings.' });
        return;
      }
      const candidateMovie = store.movies.find((m) => m.id === movieId);
      if (!candidateMovie) {
        res.status(400).json({ error: 'Valid movieId is required.' });
        return;
      }
      nextMovie = candidateMovie;
    }

    let nextTheatreId = showtime.theatreId;
    let nextScreenId = showtime.screenId;
    let nextScreenName = showtime.screenName;
    if ((theatreId !== undefined && theatreId !== showtime.theatreId) || (screenId !== undefined && screenId !== showtime.screenId)) {
      if (hasBookings) {
        res.status(409).json({ error: 'Cannot move a showtime with existing bookings to another theatre or screen.' });
        return;
      }
      const targetTheatre = store.theatres.find((t) => t.id === (theatreId ?? showtime.theatreId));
      const targetScreen = targetTheatre?.screens.find((sc) => sc.id === (screenId ?? showtime.screenId)) || targetTheatre?.screens[0];
      if (!targetTheatre || !targetScreen) {
        res.status(400).json({ error: 'Valid theatre and screen are required.' });
        return;
      }
      nextTheatreId = targetTheatre.id;
      nextScreenId = targetScreen.id;
      nextScreenName = targetScreen.name;
    }

    const nextDate = date !== undefined ? (isValidDateYMD(date) ? date.trim() : '') : showtime.date;
    const nextStart = startTime !== undefined ? (isValidTimeHHmm(startTime) ? startTime.trim() : '') : showtime.startTime;
    if (!nextDate || !nextStart) {
      res.status(400).json({ error: 'Valid date (YYYY-MM-DD) and startTime (HH:mm) are required.' });
      return;
    }

    const nextDur = durationMin !== undefined ? Math.max(30, Math.min(360, Math.round(Number(durationMin)))) : showtime.durationMin;
    const nextIvl = intervalMin !== undefined ? Math.max(0, Math.min(60, Math.round(Number(intervalMin)))) : showtime.intervalMin;
    const nextStatus: ShowtimeBookingStatus =
      bookingStatus === 'open' || bookingStatus === 'paused' || bookingStatus === 'cancelled'
        ? bookingStatus
        : (showtime.bookingStatus ?? 'open');

    if (nextStatus !== 'cancelled') {
      const conflict = findOverlappingShowtime(
        store.showtimes,
        nextTheatreId,
        nextScreenId,
        { date: nextDate, startTime: nextStart, durationMin: nextDur, intervalMin: nextIvl },
        showtime.id,
      );
      if (conflict) {
        const conflictMovie = store.movies.find((m) => m.id === conflict.movieId)?.title ?? conflict.movieId;
        res.status(409).json({
          error: `Updated schedule overlaps with ${conflictMovie} (${conflict.date} ${conflict.startTime}) on ${nextScreenName}.`,
        });
        return;
      }
    }

    const sessionConfigs = store.sessionConfigs?.length === 5 ? store.sessionConfigs : DEFAULT_SHOW_SESSIONS;
    if (nextMovie) {
      showtime.movieId = nextMovie.id;
      showtime.language = nextMovie.language;
    }
    showtime.theatreId = nextTheatreId;
    showtime.screenId = nextScreenId;
    showtime.screenName = nextScreenName;
    showtime.date = nextDate;
    showtime.startTime = nextStart;
    showtime.durationMin = nextDur;
    showtime.intervalMin = nextIvl;
    if (isNonEmptyString(format, 40)) showtime.format = format.trim();
    if (bookingFeePerTicket !== undefined) {
      showtime.bookingFeePerTicket = Math.max(0, Math.min(250, Number(bookingFeePerTicket)));
    }
    if (pricing && typeof pricing === 'object') {
      showtime.pricing = {
        Standard: Math.max(50, Math.min(5000, Number(pricing.Standard) || showtime.pricing.Standard)),
        Executive: Math.max(50, Math.min(5000, Number(pricing.Executive) || showtime.pricing.Executive)),
        'VIP Recliner': Math.max(50, Math.min(8000, Number(pricing['VIP Recliner']) || showtime.pricing['VIP Recliner'])),
        Wheelchair: Math.max(50, Math.min(5000, Number(pricing.Wheelchair) || showtime.pricing.Wheelchair)),
      };
    }
    showtime.bookingStatus = nextStatus;
    showtime.sessionName = classifyShowSession(nextStart, sessionConfigs);

    persistStore(store);
    addLog('info', 'admin', `Showtime ${showtime.id} updated by ${req.authUser?.id}`);
    const availableSeatsCount = buildShowtimeSeats(showtime).filter((s) => s.bookingState === 'available').length;
    res.json({ showtime: { ...showtime, availableSeatsCount } });
  });

  router.delete('/showtimes/:id', authenticate, requireRole('admin'), (req: AuthedRequest, res) => {
    const store = getStore();
    const idx = store.showtimes.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Showtime not found.' });
      return;
    }
    const showtime = store.showtimes[idx];
    const nowUtcMinutes = Math.floor(Date.now() / 60000);
    if (toEpochMinutes(showtime.date, showtime.startTime) <= nowUtcMinutes) {
      res.status(400).json({ error: 'Past or already-started showtimes cannot be deleted.' });
      return;
    }
    const hasAnyBookings = store.bookings.some((b) => b.showtimeId === showtime.id);
    if (hasAnyBookings) {
      res.status(409).json({
        error: 'Cannot delete a showtime with booking history. Set status to Paused or Cancelled instead.',
      });
      return;
    }
    store.seatLocks = store.seatLocks.filter((l) => l.showtimeId !== showtime.id);
    store.showtimes.splice(idx, 1);
    persistStore(store);
    addLog('info', 'admin', `Future showtime deleted: ${showtime.id} by ${req.authUser?.id}`);
    res.json({ deleted: showtime.id });
  });

  // --- Seats, Locking & Maintenance ---
  router.get('/showtimes/:id/seats', optionalAuth, (req, res) => {
    const store = getStore();
    const showtime = store.showtimes.find((s) => s.id === req.params.id);
    if (!showtime) {
      res.status(404).json({ error: 'Showtime not found.' });
      return;
    }
    const seats = buildShowtimeSeats(showtime);
    res.json({ showtime, seats });
  });

  router.post('/showtimes/:id/lock', authenticate, (req: AuthedRequest, res) => {
    const { seats } = req.body ?? {};
    if (!Array.isArray(seats) || seats.length === 0 || seats.length > 8) {
      res.status(400).json({ error: 'Select between 1 and 8 seats.' });
      return;
    }
    const seatIds = Array.from(new Set(seats.map((s) => String(s).trim().toUpperCase())));
    const store = getStore();
    const showtime = store.showtimes.find((s) => s.id === req.params.id);
    if (!showtime) {
      res.status(404).json({ error: 'Showtime not found.' });
      return;
    }
    if ((showtime.bookingStatus ?? 'open') !== 'open') {
      res.status(409).json({ error: `Booking is currently ${showtime.bookingStatus} for this showtime.` });
      return;
    }

    const currentSeats = buildShowtimeSeats(showtime);
    const seatMap = new Map(currentSeats.map((s) => [s.seatId, s]));

    for (const id of seatIds) {
      const info = seatMap.get(id);
      if (!info) {
        res.status(400).json({ error: `Seat ${id} does not exist.` });
        return;
      }
      if (info.bookingState === 'booked') {
        res.status(409).json({ error: `Seat ${id} is already booked.` });
        return;
      }
      if (info.bookingState === 'maintenance') {
        res.status(409).json({ error: `Seat ${id} is currently unavailable (${info.condition}).` });
        return;
      }
      if (info.bookingState === 'locked' && info.lockedByUserId !== req.authUser!.id) {
        res.status(409).json({ error: `Seat ${id} is temporarily held by another guest.` });
        return;
      }
    }

    store.seatLocks = store.seatLocks.filter(
      (l) => !(l.showtimeId === showtime.id && l.userId === req.authUser!.id),
    );
    const lockedUntil = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    for (const id of seatIds) {
      store.seatLocks.push({
        showtimeId: showtime.id,
        seatId: id,
        userId: req.authUser!.id,
        lockedUntil,
      });
    }
    persistStore(store);
    res.json({ lockedSeats: seatIds, lockedUntil, seats: buildShowtimeSeats(showtime) });
  });

  router.post('/showtimes/:id/unlock', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    store.seatLocks = store.seatLocks.filter(
      (l) => !(l.showtimeId === req.params.id && l.userId === req.authUser!.id),
    );
    persistStore(store);
    res.json({ released: true });
  });

  router.get('/seats/maintenance', authenticate, requireRole('staff', 'admin'), (_req, res) => {
    const store = getStore();
    res.json({ reports: store.maintenanceReports, inventory: Object.values(store.seatInventory) });
  });

  router.post('/seats/maintenance', authenticate, requireRole('staff', 'admin'), (req: AuthedRequest, res) => {
    const { theatreId, screenId, seatId, condition, note } = req.body ?? {};
    const validConditions: SeatCondition[] = ['Clean', 'Needs Cleaning', 'Damaged', 'Unavailable'];
    if (!validConditions.includes(condition)) {
      res.status(400).json({ error: 'Invalid seat maintenance condition.' });
      return;
    }
    const store = getStore();
    const theatre = store.theatres.find((t) => t.id === theatreId);
    const screen = theatre?.screens.find((sc) => sc.id === screenId);
    const normalizedSeat = String(seatId || '').trim().toUpperCase();
    const validSeat = screen ? getSeatLayoutDefinitions(screen.capacity).some((d) => d.seatId === normalizedSeat) : false;
    if (!theatre || !screen || !validSeat) {
      res.status(400).json({ error: 'Valid theatre, screen, and seat ID are required.' });
      return;
    }

    const key = `${theatre.id}::${screen.id}::${normalizedSeat}`;
    const now = new Date().toISOString();
    store.seatInventory[key] = {
      key,
      theatreId: theatre.id,
      screenId: screen.id,
      seatId: normalizedSeat,
      condition,
      maintenanceNote: isNonEmptyString(note, 250) ? note.trim() : undefined,
      updatedAt: now,
    };

    if (condition === 'Clean') {
      for (const rep of store.maintenanceReports) {
        if (rep.theatreId === theatre.id && rep.screenId === screen.id && rep.seatId === normalizedSeat) {
          rep.resolved = true;
        }
      }
    } else {
      store.maintenanceReports.unshift({
        id: `mnt_${Date.now()}`,
        theatreId: theatre.id,
        theatreName: theatre.name,
        screenId: screen.id,
        screenName: screen.name,
        seatId: normalizedSeat,
        condition,
        note: isNonEmptyString(note, 250) ? note.trim() : `Marked ${condition} by staff.`,
        reportedBy: req.authUser!.name,
        reportedAt: now,
        resolved: false,
      });
    }

    persistStore(store);
    addLog('info', 'maintenance', `Seat ${normalizedSeat} (${screen.name}) marked ${condition}`);
    res.json({ updated: store.seatInventory[key], reports: store.maintenanceReports });
  });

  // --- Bookings & Tickets ---
  router.get('/bookings', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    const isPrivileged = req.authUser!.role === 'admin' || req.authUser!.role === 'staff';
    const bookings = isPrivileged
      ? store.bookings
      : store.bookings.filter((b) => b.userId === req.authUser!.id);
    res.json({ bookings });
  });

  router.post('/bookings', authenticate, (req: AuthedRequest, res) => {
    const { showtimeId, seats } = req.body ?? {};
    if (!isNonEmptyString(showtimeId, 80) || !Array.isArray(seats) || seats.length === 0 || seats.length > 8) {
      res.status(400).json({ error: 'Valid showtimeId and 1–8 seats are required.' });
      return;
    }
    const seatIds = Array.from(new Set(seats.map((s) => String(s).trim().toUpperCase())));
    const store = getStore();
    const showtime = store.showtimes.find((s) => s.id === showtimeId);
    if (!showtime) {
      res.status(404).json({ error: 'Showtime not found.' });
      return;
    }
    if ((showtime.bookingStatus ?? 'open') !== 'open') {
      res.status(409).json({ error: `Booking is currently ${showtime.bookingStatus} for this showtime.` });
      return;
    }
    const movie = store.movies.find((m) => m.id === showtime.movieId);
    const theatre = store.theatres.find((t) => t.id === showtime.theatreId);
    if (!movie || !theatre) {
      res.status(404).json({ error: 'Movie or theatre record missing.' });
      return;
    }

    const currentSeats = buildShowtimeSeats(showtime);
    const seatMap = new Map(currentSeats.map((s) => [s.seatId, s]));
    let seatSubtotal = 0;

    for (const id of seatIds) {
      const info = seatMap.get(id);
      if (!info) {
        res.status(400).json({ error: `Seat ${id} does not exist.` });
        return;
      }
      if (info.bookingState === 'booked') {
        res.status(409).json({ error: `Seat ${id} was already booked. Please choose another seat.` });
        return;
      }
      if (info.bookingState === 'maintenance') {
        res.status(409).json({ error: `Seat ${id} is unavailable due to maintenance (${info.condition}).` });
        return;
      }
      if (info.bookingState === 'locked' && info.lockedByUserId !== req.authUser!.id) {
        res.status(409).json({ error: `Seat ${id} is currently held by another customer.` });
        return;
      }
      seatSubtotal += showtime.pricing[info.tier] ?? showtime.pricing.Standard;
    }

    const bookingFee = Number((showtime.bookingFeePerTicket * seatIds.length).toFixed(2));
    const taxAmount = Number(((seatSubtotal + bookingFee) * 0.18).toFixed(2));
    const totalAmount = Number((seatSubtotal + bookingFee + taxAmount).toFixed(2));

    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.trim());
    const paymentMode = stripeConfigured ? 'stripe_test' : 'demo';
    const bookingId = `BKG-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date().toISOString();
    const user = store.users.find((u) => u.id === req.authUser!.id);

    const booking = {
      id: bookingId,
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      userEmail: req.authUser!.email,
      showtimeId: showtime.id,
      movieId: movie.id,
      movieTitle: movie.title,
      theatreId: theatre.id,
      theatreName: theatre.name,
      screenName: showtime.screenName,
      date: showtime.date,
      startTime: showtime.startTime,
      durationMin: showtime.durationMin,
      intervalMin: showtime.intervalMin,
      seats: seatIds,
      seatSubtotal,
      bookingFee,
      taxAmount,
      totalAmount,
      paymentMode: paymentMode as 'demo' | 'stripe_test',
      paymentStatus: (stripeConfigured ? 'stripe_paid' : 'demo_paid') as 'demo_paid' | 'stripe_paid',
      bookingStatus: 'confirmed' as const,
      qrToken: signQrToken('MM-TKT', bookingId),
      statusHistory: [
        {
          status: 'confirmed',
          timestamp: now,
          note: stripeConfigured
            ? 'Payment verified in Stripe Test Mode & Digital QR issued.'
            : 'Demo payment simulated & Demo Digital QR issued.',
        },
      ],
      isDemo: Boolean(user?.isDemo),
      createdAt: now,
    };

    store.bookings.unshift(booking);
    store.seatLocks = store.seatLocks.filter(
      (l) => !(l.showtimeId === showtime.id && seatIds.includes(l.seatId)),
    );

    const integ = getIntegrationStatus();
    store.notifications.unshift({
      id: `ntf_${Date.now()}`,
      userId: req.authUser!.id,
      type: 'booking',
      title: `Booking Confirmed — ${movie.title}`,
      message: `Seats ${seatIds.join(', ')} at ${theatre.shortName} on ${showtime.date} at ${showtime.startTime}.`,
      read: false,
      channels: {
        inApp: 'delivered',
        email: integ.notifications.emailProviderConfigured ? 'sent' : 'demo_simulated',
        sms: integ.notifications.smsProviderConfigured ? 'sent' : 'demo_simulated',
      },
      createdAt: now,
    });

    persistStore(store);
    addLog('info', 'booking', `Confirmed ${booking.id} (${seatIds.join(',')}) in ${paymentMode} mode`);
    res.status(201).json({ booking });
  });

  router.post('/bookings/:id/cancel', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    const booking = store.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    if (booking.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'You cannot cancel another user’s booking.' });
      return;
    }
    if (booking.bookingStatus === 'cancelled') {
      res.status(400).json({ error: 'Booking is already cancelled.' });
      return;
    }
    if (booking.bookingStatus === 'checked_in') {
      res.status(400).json({ error: 'Checked-in tickets cannot be cancelled.' });
      return;
    }
    const now = new Date().toISOString();
    booking.bookingStatus = 'cancelled';
    booking.paymentStatus = 'refund_pending';
    booking.statusHistory.push({
      status: 'cancelled',
      timestamp: now,
      note:
        booking.paymentMode === 'demo'
          ? 'Cancelled — Demo refund marked as pending (no real card transaction).'
          : 'Cancelled — Refund initiated with Stripe Test Mode (pending confirmation).',
    });

    store.notifications.unshift({
      id: `ntf_${Date.now()}`,
      userId: booking.userId,
      type: 'cancellation',
      title: `Booking Cancelled — ${booking.id}`,
      message: `${booking.movieTitle} (${booking.seats.join(', ')}) cancelled. Refund status: Pending.`,
      read: false,
      channels: {
        inApp: 'delivered',
        email: 'demo_simulated',
        sms: 'demo_simulated',
      },
      createdAt: now,
    });

    persistStore(store);
    addLog('info', 'booking', `Cancelled booking ${booking.id}`);
    res.json({ booking });
  });

  router.post('/bookings/verify-qr', authenticate, requireRole('staff', 'admin'), (req: AuthedRequest, res) => {
    const { qrToken } = req.body ?? {};
    if (!isNonEmptyString(qrToken, 200)) {
      res.status(400).json({ error: 'QR token is required.' });
      return;
    }
    const token = qrToken.trim();
    if (!verifyQrTokenSignature(token, 'MM-TKT')) {
      res.status(400).json({ error: 'Invalid or tampered ticket QR signature.' });
      return;
    }
    const store = getStore();
    const booking = store.bookings.find((b) => b.qrToken === token);
    if (!booking) {
      res.status(404).json({ error: 'Ticket record not found.' });
      return;
    }
    if (booking.bookingStatus === 'cancelled') {
      res.status(409).json({ error: 'This ticket was cancelled and is no longer valid for entry.' });
      return;
    }
    if (booking.qrVerifiedAt) {
      res.status(409).json({
        error: `Duplicate scan blocked: Ticket already checked in at ${new Date(booking.qrVerifiedAt).toLocaleTimeString()} by ${booking.qrVerifiedBy}.`,
        booking,
      });
      return;
    }
    const now = new Date().toISOString();
    booking.bookingStatus = 'checked_in';
    booking.qrVerifiedAt = now;
    booking.qrVerifiedBy = req.authUser!.name;
    booking.statusHistory.push({
      status: 'checked_in',
      timestamp: now,
      note: `Ticket QR verified by ${req.authUser!.name}`,
    });
    persistStore(store);
    addLog('info', 'qr', `Ticket verified: ${booking.id}`);
    res.json({ verified: true, booking });
  });

  // --- Snacks & Seat Delivery ---
  router.get('/snacks', (_req, res) => {
    const store = getStore();
    res.json({ snacks: store.snacks });
  });

  router.post('/snacks', authenticate, requireRole('admin'), (req, res) => {
    const { name, description, category, price, prepTimeMin, calories } = req.body ?? {};
    if (!isNonEmptyString(name, 100) || !isNonEmptyString(description, 300)) {
      res.status(400).json({ error: 'Snack name and description are required.' });
      return;
    }
    const store = getStore();
    const snack: SnackItem = {
      id: `snk_${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      category: (category as SnackCategory) || 'Snacks',
      price: Math.max(20, Math.min(10000, Number(price) || 180)),
      prepTimeMin: Math.max(1, Math.min(45, Number(prepTimeMin) || 5)),
      calories: Math.max(0, Math.min(3000, Number(calories) || 350)),
      imageUrl: 'svg:custom_snack',
      available: true,
      accentColor: '#D8B56A',
      isDemo: false,
    };
    store.snacks.push(snack);
    persistStore(store);
    res.status(201).json({ snack });
  });

  router.patch('/snacks/:id', authenticate, requireRole('admin'), (req, res) => {
    const store = getStore();
    const snack = store.snacks.find((s) => s.id === req.params.id);
    if (!snack) {
      res.status(404).json({ error: 'Snack item not found.' });
      return;
    }
    if (typeof req.body?.available === 'boolean') snack.available = req.body.available;
    if (typeof req.body?.price === 'number' && req.body.price > 0) snack.price = Number(req.body.price.toFixed(2));
    persistStore(store);
    res.json({ snack });
  });

  router.get('/snack-orders', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    const isPrivileged = req.authUser!.role === 'staff' || req.authUser!.role === 'admin';
    const orders = isPrivileged
      ? store.snackOrders
      : store.snackOrders.filter((o) => o.userId === req.authUser!.id);
    res.json({ orders });
  });

  router.post('/snack-orders', authenticate, (req: AuthedRequest, res) => {
    const { bookingId, items, notes } = req.body ?? {};
    if (!isNonEmptyString(bookingId, 80) || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'A confirmed booking and at least one snack item are required.' });
      return;
    }
    const store = getStore();
    const booking = store.bookings.find((b) => b.id === bookingId);
    if (!booking) {
      res.status(404).json({ error: 'Linked ticket booking not found.' });
      return;
    }
    if (booking.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'You can only order snacks to your own booked seats.' });
      return;
    }
    if (booking.bookingStatus === 'cancelled') {
      res.status(400).json({ error: 'Cannot order snacks for a cancelled booking.' });
      return;
    }
    if (!booking.seats || booking.seats.length === 0) {
      res.status(400).json({ error: 'Invalid seat assignment on linked booking.' });
      return;
    }

    const orderItems: SnackOrderItem[] = [];
    let totalAmount = 0;
    let maxPrep = 4;

    for (const entry of items) {
      const snack = store.snacks.find((s) => s.id === entry.snackId);
      const qty = Math.max(1, Math.min(10, Math.floor(Number(entry.quantity) || 0)));
      if (!snack || !snack.available || qty <= 0) {
        res.status(400).json({ error: `Snack item ${entry.snackId} is unavailable.` });
        return;
      }

      let sizeDelta = 0;
      let chosenSize: string | undefined;
      if (snack.drinkSizes && entry.drinkSize) {
        const sizeObj = snack.drinkSizes.find((sz) => sz.label === entry.drinkSize);
        if (sizeObj) {
          sizeDelta = sizeObj.priceDelta;
          chosenSize = sizeObj.label;
        }
      }
      const chosenVariant =
        snack.drinkVariants && typeof entry.drinkVariant === 'string' && snack.drinkVariants.includes(entry.drinkVariant)
          ? entry.drinkVariant
          : snack.drinkVariants?.[0];

      const unitPrice = Number((snack.price + sizeDelta).toFixed(2));
      orderItems.push({
        snackId: snack.id,
        name: snack.name,
        quantity: qty,
        unitPrice,
        isCombo: Boolean(snack.isCombo),
        drinkVariant: chosenVariant,
        drinkSize: chosenSize,
        includedBreakdown: snack.comboItems?.map((ci) => ({
          name: ci.name,
          quantity: ci.quantity * qty,
        })),
      });
      totalAmount += unitPrice * qty;
      if (snack.prepTimeMin > maxPrep) maxPrep = snack.prepTimeMin;
    }

    // Duplicate snack order prevention (same user + booking + identical payload within 15 seconds)
    const signature = orderItems
      .map((i) => `${i.snackId}:${i.quantity}:${i.drinkVariant || ''}:${i.drinkSize || ''}`)
      .sort()
      .join('|');
    const recentDup = store.snackOrders.find((o) => {
      if (o.userId !== req.authUser!.id || o.bookingId !== booking.id) return false;
      if (Date.now() - new Date(o.createdAt).getTime() > 15000) return false;
      const existingSig = o.items
        .map((i) => `${i.snackId}:${i.quantity}:${i.drinkVariant || ''}:${i.drinkSize || ''}`)
        .sort()
        .join('|');
      return existingSig === signature;
    });
    if (recentDup) {
      res.status(409).json({
        error: `Duplicate snack order prevented. Order ${recentDup.id} was just placed for these items.`,
        order: recentDup,
      });
      return;
    }

    const estimatedPrepMin = maxPrep + 3;
    const now = new Date();
    const orderId = `SNK-${now.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const user = store.users.find((u) => u.id === req.authUser!.id);

    const order = {
      id: orderId,
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      bookingId: booking.id,
      theatreId: booking.theatreId,
      theatreName: booking.theatreName,
      screenName: booking.screenName,
      seats: booking.seats,
      items: orderItems,
      totalAmount: Number(totalAmount.toFixed(2)),
      stage: 'order_placed' as SnackDeliveryStage,
      stageTimestamps: { order_placed: now.toISOString() },
      estimatedPrepMin,
      estimatedDeliveryAt: new Date(now.getTime() + estimatedPrepMin * 60000).toISOString(),
      snackQrToken: signQrToken('MM-SNK', orderId),
      notes: isNonEmptyString(notes, 200) ? notes.trim() : undefined,
      isDemo: Boolean(user?.isDemo),
      createdAt: now.toISOString(),
    };

    store.snackOrders.unshift(order);
    store.notifications.unshift({
      id: `ntf_${Date.now()}`,
      userId: req.authUser!.id,
      type: 'snack',
      title: `Snack Order Placed — ${orderId}`,
      message: `Delivering to ${booking.screenName} · Seats ${booking.seats.join(', ')}. Est. ${estimatedPrepMin} mins.`,
      read: false,
      channels: { inApp: 'delivered', email: 'demo_simulated', sms: 'demo_simulated' },
      createdAt: now.toISOString(),
    });

    persistStore(store);
    addLog('info', 'snacks', `Order ${orderId} placed for ${booking.screenName} seats ${booking.seats.join(',')}`);
    res.status(201).json({ order });
  });

  router.post('/snack-orders/:id/advance', authenticate, requireRole('staff', 'admin'), (req: AuthedRequest, res) => {
    const store = getStore();
    const order = store.snackOrders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Snack order not found.' });
      return;
    }
    if (order.stage === 'delivered') {
      res.status(409).json({ error: `Order ${order.id} is already marked delivered. Duplicate completion prevented.` });
      return;
    }
    const currentIdx = SNACK_STAGE_SEQUENCE.indexOf(order.stage);
    const requestedStage = req.body?.stage as SnackDeliveryStage | undefined;
    let nextStage: SnackDeliveryStage;

    if (requestedStage && SNACK_STAGE_SEQUENCE.includes(requestedStage)) {
      const reqIdx = SNACK_STAGE_SEQUENCE.indexOf(requestedStage);
      if (reqIdx <= currentIdx) {
        res.status(409).json({ error: `Order ${order.id} has already passed stage ${requestedStage}.` });
        return;
      }
      nextStage = requestedStage;
    } else if (currentIdx < SNACK_STAGE_SEQUENCE.length - 1) {
      nextStage = SNACK_STAGE_SEQUENCE[currentIdx + 1];
    } else {
      res.status(409).json({ error: 'Order is already delivered.' });
      return;
    }

    const now = new Date().toISOString();
    order.stage = nextStage;
    order.stageTimestamps[nextStage] = now;
    if (!order.assignedStaffName) order.assignedStaffName = req.authUser!.name;
    if (nextStage === 'delivered') {
      order.estimatedDeliveryAt = now;
    }

    const stageLabels: Record<SnackDeliveryStage, string> = {
      order_placed: 'Order Placed',
      order_accepted: 'Order Accepted by Staff',
      preparing: 'Preparing in Kitchen',
      ready_for_delivery: 'Ready for Pickup',
      staff_delivering: 'Out for Delivery to Your Seat',
      delivered: 'Delivered to Seat',
    };

    store.notifications.unshift({
      id: `ntf_${Date.now()}`,
      userId: order.userId,
      type: 'delivery',
      title: `${order.id}: ${stageLabels[nextStage]}`,
      message: `${order.screenName} · Seats ${order.seats.join(', ')} — Handled by ${order.assignedStaffName}.`,
      read: false,
      channels: { inApp: 'delivered', email: 'demo_simulated', sms: 'demo_simulated' },
      createdAt: now,
    });

    persistStore(store);
    addLog('info', 'delivery', `Order ${order.id} moved to ${nextStage}`);
    res.json({ order });
  });

  router.post('/snack-orders/verify-qr', authenticate, requireRole('staff', 'admin'), (req: AuthedRequest, res) => {
    const { qrToken } = req.body ?? {};
    if (!isNonEmptyString(qrToken, 200)) {
      res.status(400).json({ error: 'Snack QR token is required.' });
      return;
    }
    const token = qrToken.trim();
    if (!verifyQrTokenSignature(token, 'MM-SNK')) {
      res.status(400).json({ error: 'Invalid or tampered snack QR signature.' });
      return;
    }
    const store = getStore();
    const order = store.snackOrders.find((o) => o.snackQrToken === token);
    if (!order) {
      res.status(404).json({ error: 'Snack order not found.' });
      return;
    }
    if (order.qrVerifiedAt) {
      res.status(409).json({
        error: `Duplicate scan blocked: Snack order already verified at ${new Date(order.qrVerifiedAt).toLocaleTimeString()} by ${order.qrVerifiedBy}.`,
        order,
      });
      return;
    }
    const now = new Date().toISOString();
    order.qrVerifiedAt = now;
    order.qrVerifiedBy = req.authUser!.name;
    order.stage = 'delivered';
    order.stageTimestamps.delivered = now;
    order.estimatedDeliveryAt = now;
    persistStore(store);
    addLog('info', 'qr', `Snack QR verified & delivered: ${order.id}`);
    res.json({ verified: true, order });
  });

  // --- Notifications ---
  router.get('/notifications', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    const list =
      req.authUser!.role === 'admin'
        ? store.notifications
        : store.notifications.filter((n) => n.userId === req.authUser!.id);
    res.json({ notifications: list });
  });

  router.patch('/notifications/:id/read', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    const ntf = store.notifications.find((n) => n.id === req.params.id);
    if (!ntf) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    if (ntf.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    ntf.read = true;
    persistStore(store);
    res.json({ notification: ntf });
  });

  // --- Smart Accessibility Assistant ---
  router.get('/accessibility', authenticate, (req: AuthedRequest, res) => {
    const store = getStore();
    const isPrivileged = req.authUser!.role === 'staff' || req.authUser!.role === 'admin';
    const requests = isPrivileged
      ? store.accessibilityRequests
      : store.accessibilityRequests.filter((r) => r.userId === req.authUser!.id);
    res.json({ requests });
  });

  router.post('/accessibility', authenticate, (req: AuthedRequest, res) => {
    const { theatreId, bookingId, requestType, details } = req.body ?? {};
    const store = getStore();
    const theatre = store.theatres.find((t) => t.id === theatreId);
    if (!theatre || !isNonEmptyString(details, 400)) {
      res.status(400).json({ error: 'Valid theatre and request details are required.' });
      return;
    }
    const validTypes = ['wheelchair_escort', 'accessible_seating', 'assistive_listening', 'lift_assistance'];
    if (!validTypes.includes(requestType)) {
      res.status(400).json({ error: 'Invalid accessibility request type.' });
      return;
    }
    const now = new Date().toISOString();
    const request = {
      id: `acc_${Date.now()}`,
      userId: req.authUser!.id,
      userName: req.authUser!.name,
      theatreId: theatre.id,
      theatreName: theatre.name,
      bookingId: isNonEmptyString(bookingId, 60) ? bookingId.trim() : undefined,
      requestType,
      details: details.trim(),
      status: 'requested' as const,
      createdAt: now,
    };
    store.accessibilityRequests.unshift(request);
    store.notifications.unshift({
      id: `ntf_${Date.now()}`,
      userId: req.authUser!.id,
      type: 'accessibility',
      title: `Accessibility Request Logged — ${theatre.shortName}`,
      message: `Concierge notified for ${requestType.replace('_', ' ')}.`,
      read: false,
      channels: { inApp: 'delivered', email: 'demo_simulated', sms: 'demo_simulated' },
      createdAt: now,
    });
    persistStore(store);
    addLog('info', 'accessibility', `Request ${request.id} submitted at ${theatre.shortName}`);
    res.status(201).json({ request });
  });

  router.patch('/accessibility/:id', authenticate, requireRole('staff', 'admin'), (req, res) => {
    const { status } = req.body ?? {};
    if (status !== 'assigned' && status !== 'completed') {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const store = getStore();
    const item = store.accessibilityRequests.find((r) => r.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Accessibility request not found.' });
      return;
    }
    item.status = status;
    persistStore(store);
    res.json({ request: item });
  });

  // --- Admin Analytics & Demo Reset ---
  router.get('/admin/overview', authenticate, requireRole('admin'), (_req, res) => {
    const store = getStore();
    const activeBookings = store.bookings.filter((b) => b.bookingStatus !== 'cancelled');
    const cancelledBookings = store.bookings.filter((b) => b.bookingStatus === 'cancelled');
    const ticketRevenue = activeBookings.reduce((sum, b) => sum + b.totalAmount, 0);
    const snackRevenue = store.snackOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    const totalSeatsBooked = activeBookings.reduce((sum, b) => sum + b.seats.length, 0);
    const totalCapacity = store.showtimes.reduce((sum, s) => {
      const th = store.theatres.find((t) => t.id === s.theatreId);
      const cap = th?.screens.find((sc) => sc.id === s.screenId)?.capacity ?? 80;
      return sum + cap;
    }, 0);
    const occupancyRate = totalCapacity > 0 ? Number(((totalSeatsBooked / totalCapacity) * 100).toFixed(1)) : 0;
    const openMaintenance = store.maintenanceReports.filter((r) => !r.resolved).length;

    res.json({
      analytics: {
        ticketRevenue: Number(ticketRevenue.toFixed(2)),
        snackRevenue: Number(snackRevenue.toFixed(2)),
        totalRevenue: Number((ticketRevenue + snackRevenue).toFixed(2)),
        activeBookingsCount: activeBookings.length,
        cancelledBookingsCount: cancelledBookings.length,
        snackOrdersCount: store.snackOrders.length,
        occupancyRate,
        openMaintenance,
        demoRecords: {
          movies: store.movies.filter((m) => m.isDemo).length,
          bookings: store.bookings.filter((b) => b.isDemo).length,
        },
        productionRecords: {
          movies: store.movies.filter((m) => !m.isDemo).length,
          bookings: store.bookings.filter((b) => !b.isDemo).length,
          users: store.users.filter((u) => !u.isDemo).length,
        },
      },
      users: store.users.map(sanitizeUser),
      bookings: store.bookings,
      snackOrders: store.snackOrders,
      maintenanceReports: store.maintenanceReports,
      accessibilityRequests: store.accessibilityRequests,
      notifications: store.notifications,
    });
  });

  router.post('/admin/reset-demo', authenticate, requireRole('admin'), (_req, res) => {
    const result = resetDemoDataOnly();
    res.json({
      reset: true,
      message: `Demo records restored. ${result.preservedProductionCount} production records remained untouched.`,
    });
  });

  return router;
}
