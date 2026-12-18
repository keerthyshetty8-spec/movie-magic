import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AccessibilityRequest,
  Booking,
  Movie,
  NotificationRecord,
  SeatMaintenanceReport,
  ShowSessionConfig,
  Showtime,
  ShowtimeBookingStatus,
  SnackItem,
  SnackOrder,
  Theatre,
} from '../src/types.ts';
import { DEFAULT_SHOW_SESSIONS } from '../src/lib/timeUtils.ts';
import type { SeatInventoryRecord, SeatLockRecord, StoreState, StoredUser } from './store.ts';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
export const SQLITE_DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH)
  : path.join(DATA_DIR, 'movie_magic.db');

let dbInstance: DatabaseSync | null = null;

export function getSqliteDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(path.dirname(SQLITE_DB_PATH))) {
    fs.mkdirSync(path.dirname(SQLITE_DB_PATH), { recursive: true });
  }
  const db = new DatabaseSync(SQLITE_DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSqliteSchema(db);
  dbInstance = db;
  return db;
}

export function initSqliteSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('customer', 'staff', 'admin')),
      phone TEXT,
      accessibility_need TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS movies (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      tagline TEXT NOT NULL,
      description TEXT NOT NULL,
      genres_json TEXT NOT NULL,
      language TEXT NOT NULL,
      runtime_min INTEGER NOT NULL,
      release_date TEXT NOT NULL,
      release_year INTEGER NOT NULL,
      rating REAL,
      rating_source TEXT,
      age_rating TEXT NOT NULL,
      poster_url TEXT NOT NULL,
      backdrop_url TEXT NOT NULL,
      trailer_url TEXT NOT NULL,
      cast_json TEXT NOT NULL,
      director TEXT NOT NULL,
      sections_json TEXT NOT NULL,
      palette_accent TEXT NOT NULL,
      is_telugu_collection INTEGER NOT NULL DEFAULT 0,
      is_demo_catalogue INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS theatres (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      district TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      image_url TEXT NOT NULL,
      auditorium_image_url TEXT NOT NULL,
      facilities_json TEXT NOT NULL,
      accessibility_features_json TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS screens (
      id TEXT PRIMARY KEY,
      theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      format TEXT NOT NULL,
      capacity INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seats (
      key TEXT PRIMARY KEY,
      theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
      screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
      seat_id TEXT NOT NULL,
      condition TEXT NOT NULL,
      maintenance_note TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS showtimes (
      id TEXT PRIMARY KEY,
      movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
      theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
      screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
      screen_name TEXT NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      duration_min INTEGER NOT NULL,
      interval_min INTEGER NOT NULL,
      language TEXT NOT NULL,
      format TEXT NOT NULL,
      pricing_json TEXT NOT NULL,
      booking_fee_per_ticket REAL NOT NULL,
      booking_status TEXT NOT NULL DEFAULT 'open',
      session_name TEXT,
      available_seats INTEGER NOT NULL DEFAULT 80,
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS seat_locks (
      showtime_id TEXT NOT NULL REFERENCES showtimes(id) ON DELETE CASCADE,
      seat_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      locked_until TEXT NOT NULL,
      PRIMARY KEY (showtime_id, seat_id)
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      user_name TEXT NOT NULL,
      user_email TEXT NOT NULL,
      showtime_id TEXT NOT NULL REFERENCES showtimes(id),
      movie_id TEXT NOT NULL,
      movie_title TEXT NOT NULL,
      theatre_id TEXT NOT NULL,
      theatre_name TEXT NOT NULL,
      screen_name TEXT NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      duration_min INTEGER,
      interval_min INTEGER,
      seats_json TEXT NOT NULL,
      seat_subtotal REAL NOT NULL,
      booking_fee REAL NOT NULL,
      tax_amount REAL NOT NULL,
      total_amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      booking_status TEXT NOT NULL,
      qr_token TEXT NOT NULL UNIQUE,
      qr_verified_at TEXT,
      qr_verified_by TEXT,
      status_history_json TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS snacks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      price REAL NOT NULL,
      prep_time_min INTEGER NOT NULL,
      calories INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      available INTEGER NOT NULL DEFAULT 1,
      accent_color TEXT NOT NULL,
      drink_variants_json TEXT,
      drink_sizes_json TEXT,
      is_demo INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS combos (
      id TEXT PRIMARY KEY REFERENCES snacks(id) ON DELETE CASCADE,
      combo_items_json TEXT NOT NULL,
      individual_total REAL NOT NULL,
      savings_amount REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS snack_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      user_name TEXT NOT NULL,
      booking_id TEXT NOT NULL REFERENCES bookings(id),
      theatre_id TEXT NOT NULL,
      theatre_name TEXT NOT NULL,
      screen_name TEXT NOT NULL,
      seats_json TEXT NOT NULL,
      items_json TEXT NOT NULL,
      total_amount REAL NOT NULL,
      stage TEXT NOT NULL,
      estimated_prep_min INTEGER NOT NULL,
      estimated_delivery_at TEXT NOT NULL,
      assigned_staff_name TEXT,
      snack_qr_token TEXT NOT NULL UNIQUE,
      qr_verified_at TEXT,
      qr_verified_by TEXT,
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS delivery_status (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES snack_orders(id) ON DELETE CASCADE,
      stage TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(order_id, stage)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      channels_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accessibility_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      theatre_id TEXT NOT NULL,
      theatre_name TEXT NOT NULL,
      booking_id TEXT,
      request_type TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS maintenance_records (
      id TEXT PRIMARY KEY,
      theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
      theatre_name TEXT NOT NULL,
      screen_id TEXT NOT NULL,
      screen_name TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      condition TEXT NOT NULL,
      note TEXT NOT NULL,
      reported_by TEXT NOT NULL,
      reported_at TEXT NOT NULL,
      resolved INTEGER NOT NULL DEFAULT 0
    );
  `);

  // Non-destructive column migrations for existing local SQLite databases
  const showCols = new Set(
    (db.prepare('PRAGMA table_info(showtimes)').all() as Array<{ name: string }>).map((c) => c.name),
  );
  if (!showCols.has('booking_status')) {
    db.exec("ALTER TABLE showtimes ADD COLUMN booking_status TEXT NOT NULL DEFAULT 'open';");
  }
  if (!showCols.has('session_name')) {
    db.exec('ALTER TABLE showtimes ADD COLUMN session_name TEXT;');
  }
  if (!showCols.has('available_seats')) {
    db.exec('ALTER TABLE showtimes ADD COLUMN available_seats INTEGER NOT NULL DEFAULT 80;');
  }

  const bookingCols = new Set(
    (db.prepare('PRAGMA table_info(bookings)').all() as Array<{ name: string }>).map((c) => c.name),
  );
  if (!bookingCols.has('duration_min')) {
    db.exec('ALTER TABLE bookings ADD COLUMN duration_min INTEGER;');
  }
  if (!bookingCols.has('interval_min')) {
    db.exec('ALTER TABLE bookings ADD COLUMN interval_min INTEGER;');
  }
}

export function getSqliteSchemaVersion(): number {
  const db = getSqliteDb();
  const row = db.prepare('SELECT value FROM app_meta WHERE key = ?').get('schema_version') as { value: string } | undefined;
  return row ? Number(row.value) || 0 : 0;
}

export function hasSqliteSeededData(): boolean {
  const db = getSqliteDb();
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM movies').get() as { cnt: number };
  return (row?.cnt || 0) > 0;
}

export function loadStateFromSqlite(): StoreState {
  const db = getSqliteDb();
  const ver = getSqliteSchemaVersion();
  const sessRow = db.prepare('SELECT value FROM app_meta WHERE key = ?').get('show_sessions_json') as
    | { value: string }
    | undefined;
  let sessionConfigs: ShowSessionConfig[] = DEFAULT_SHOW_SESSIONS;
  if (sessRow?.value) {
    try {
      const parsed = JSON.parse(sessRow.value);
      if (Array.isArray(parsed) && parsed.length > 0) sessionConfigs = parsed;
    } catch {
      sessionConfigs = DEFAULT_SHOW_SESSIONS;
    }
  }

  const users = (db.prepare('SELECT * FROM users').all() as Array<Record<string, unknown>>).map((r): StoredUser => ({
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    role: r.role as StoredUser['role'],
    phone: r.phone ? String(r.phone) : undefined,
    accessibilityNeed: r.accessibility_need ? String(r.accessibility_need) : undefined,
    isDemo: Boolean(r.is_demo),
    passwordHash: String(r.password_hash),
    passwordSalt: String(r.password_salt),
    createdAt: String(r.created_at),
  }));

  const movies = (db.prepare('SELECT * FROM movies').all() as Array<Record<string, unknown>>).map((r): Movie => ({
    id: String(r.id),
    title: String(r.title),
    tagline: String(r.tagline),
    description: String(r.description),
    genres: JSON.parse(String(r.genres_json)),
    language: String(r.language),
    runtimeMin: Number(r.runtime_min),
    releaseDate: String(r.release_date),
    releaseYear: Number(r.release_year),
    rating: r.rating === null || r.rating === undefined ? null : Number(r.rating),
    ratingSource: r.rating_source ? String(r.rating_source) : undefined,
    ageRating: String(r.age_rating),
    posterUrl: String(r.poster_url),
    backdropUrl: String(r.backdrop_url),
    trailerUrl: String(r.trailer_url),
    cast: JSON.parse(String(r.cast_json)),
    director: String(r.director),
    sections: JSON.parse(String(r.sections_json)),
    paletteAccent: String(r.palette_accent),
    isTeluguCollection: Boolean(r.is_telugu_collection),
    isDemoCatalogue: Boolean(r.is_demo_catalogue),
    isDemo: Boolean(r.is_demo),
  }));

  const screensByTheatre = new Map<string, Theatre['screens']>();
  for (const sc of db.prepare('SELECT * FROM screens').all() as Array<Record<string, unknown>>) {
    const tId = String(sc.theatre_id);
    const arr = screensByTheatre.get(tId) || [];
    arr.push({
      id: String(sc.id),
      name: String(sc.name),
      format: String(sc.format),
      capacity: Number(sc.capacity),
    });
    screensByTheatre.set(tId, arr);
  }

  const theatres = (db.prepare('SELECT * FROM theatres').all() as Array<Record<string, unknown>>).map((r): Theatre => ({
    id: String(r.id),
    name: String(r.name),
    shortName: String(r.short_name),
    district: String(r.district),
    address: String(r.address),
    city: String(r.city),
    coordinates: { lat: Number(r.lat), lng: Number(r.lng) },
    imageUrl: String(r.image_url),
    auditoriumImageUrl: String(r.auditorium_image_url),
    screens: screensByTheatre.get(String(r.id)) || [],
    facilities: JSON.parse(String(r.facilities_json)),
    accessibilityFeatures: JSON.parse(String(r.accessibility_features_json)),
    isDemo: Boolean(r.is_demo),
  }));

  const seatInventory: Record<string, SeatInventoryRecord> = {};
  for (const s of db.prepare('SELECT * FROM seats').all() as Array<Record<string, unknown>>) {
    const key = String(s.key);
    seatInventory[key] = {
      key,
      theatreId: String(s.theatre_id),
      screenId: String(s.screen_id),
      seatId: String(s.seat_id),
      condition: s.condition as SeatInventoryRecord['condition'],
      maintenanceNote: s.maintenance_note ? String(s.maintenance_note) : undefined,
      updatedAt: String(s.updated_at),
    };
  }

  const showtimes = (db.prepare('SELECT * FROM showtimes').all() as Array<Record<string, unknown>>).map((r): Showtime => ({
    id: String(r.id),
    movieId: String(r.movie_id),
    theatreId: String(r.theatre_id),
    screenId: String(r.screen_id),
    screenName: String(r.screen_name),
    date: String(r.date),
    startTime: String(r.start_time),
    durationMin: Number(r.duration_min),
    intervalMin: Number(r.interval_min),
    language: String(r.language),
    format: String(r.format),
    pricing: JSON.parse(String(r.pricing_json)),
    bookingFeePerTicket: Number(r.booking_fee_per_ticket),
    availableSeatsCount: r.available_seats !== undefined && r.available_seats !== null ? Number(r.available_seats) : undefined,
    bookingStatus: (r.booking_status ? String(r.booking_status) : 'open') as ShowtimeBookingStatus,
    sessionName: r.session_name ? (String(r.session_name) as Showtime['sessionName']) : undefined,
    isDemo: Boolean(r.is_demo),
  }));

  const seatLocks = (db.prepare('SELECT * FROM seat_locks').all() as Array<Record<string, unknown>>).map((r): SeatLockRecord => ({
    showtimeId: String(r.showtime_id),
    seatId: String(r.seat_id),
    userId: String(r.user_id),
    lockedUntil: String(r.locked_until),
  }));

  const bookings = (db.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all() as Array<Record<string, unknown>>).map((r): Booking => ({
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    userEmail: String(r.user_email),
    showtimeId: String(r.showtime_id),
    movieId: String(r.movie_id),
    movieTitle: String(r.movie_title),
    theatreId: String(r.theatre_id),
    theatreName: String(r.theatre_name),
    screenName: String(r.screen_name),
    date: String(r.date),
    startTime: String(r.start_time),
    durationMin: r.duration_min !== null && r.duration_min !== undefined ? Number(r.duration_min) : undefined,
    intervalMin: r.interval_min !== null && r.interval_min !== undefined ? Number(r.interval_min) : undefined,
    seats: JSON.parse(String(r.seats_json)),
    seatSubtotal: Number(r.seat_subtotal),
    bookingFee: Number(r.booking_fee),
    taxAmount: Number(r.tax_amount),
    totalAmount: Number(r.total_amount),
    paymentMode: r.payment_mode as Booking['paymentMode'],
    paymentStatus: r.payment_status as Booking['paymentStatus'],
    bookingStatus: r.booking_status as Booking['bookingStatus'],
    qrToken: String(r.qr_token),
    qrVerifiedAt: r.qr_verified_at ? String(r.qr_verified_at) : undefined,
    qrVerifiedBy: r.qr_verified_by ? String(r.qr_verified_by) : undefined,
    statusHistory: JSON.parse(String(r.status_history_json)),
    isDemo: Boolean(r.is_demo),
    createdAt: String(r.created_at),
  }));

  const comboRows = new Map<string, { comboItems: SnackItem['comboItems']; individualTotal: number; savingsAmount: number }>();
  for (const c of db.prepare('SELECT * FROM combos').all() as Array<Record<string, unknown>>) {
    comboRows.set(String(c.id), {
      comboItems: JSON.parse(String(c.combo_items_json)),
      individualTotal: Number(c.individual_total),
      savingsAmount: Number(c.savings_amount),
    });
  }

  const snacks = (db.prepare('SELECT * FROM snacks').all() as Array<Record<string, unknown>>).map((r): SnackItem => {
    const combo = comboRows.get(String(r.id));
    return {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description),
      category: r.category as SnackItem['category'],
      price: Number(r.price),
      prepTimeMin: Number(r.prep_time_min),
      calories: Number(r.calories),
      imageUrl: String(r.image_url),
      available: Boolean(r.available),
      accentColor: String(r.accent_color),
      isCombo: Boolean(combo),
      comboItems: combo?.comboItems,
      individualTotal: combo?.individualTotal,
      savingsAmount: combo?.savingsAmount,
      drinkVariants: r.drink_variants_json ? JSON.parse(String(r.drink_variants_json)) : undefined,
      drinkSizes: r.drink_sizes_json ? JSON.parse(String(r.drink_sizes_json)) : undefined,
      isDemo: Boolean(r.is_demo),
    };
  });

  const stageMap = new Map<string, SnackOrder['stageTimestamps']>();
  for (const ds of db.prepare('SELECT * FROM delivery_status ORDER BY id ASC').all() as Array<Record<string, unknown>>) {
    const oId = String(ds.order_id);
    const map = stageMap.get(oId) || {};
    map[ds.stage as SnackOrder['stage']] = String(ds.updated_at);
    stageMap.set(oId, map);
  }

  const snackOrders = (db.prepare('SELECT * FROM snack_orders ORDER BY created_at DESC').all() as Array<Record<string, unknown>>).map((r): SnackOrder => ({
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    bookingId: String(r.booking_id),
    theatreId: String(r.theatre_id),
    theatreName: String(r.theatre_name),
    screenName: String(r.screen_name),
    seats: JSON.parse(String(r.seats_json)),
    items: JSON.parse(String(r.items_json)),
    totalAmount: Number(r.total_amount),
    stage: r.stage as SnackOrder['stage'],
    stageTimestamps: stageMap.get(String(r.id)) || { order_placed: String(r.created_at) },
    estimatedPrepMin: Number(r.estimated_prep_min),
    estimatedDeliveryAt: String(r.estimated_delivery_at),
    assignedStaffName: r.assigned_staff_name ? String(r.assigned_staff_name) : undefined,
    snackQrToken: String(r.snack_qr_token),
    qrVerifiedAt: r.qr_verified_at ? String(r.qr_verified_at) : undefined,
    qrVerifiedBy: r.qr_verified_by ? String(r.qr_verified_by) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    isDemo: Boolean(r.is_demo),
    createdAt: String(r.created_at),
  }));

  const notifications = (db.prepare('SELECT * FROM notifications ORDER BY created_at DESC').all() as Array<Record<string, unknown>>).map((r): NotificationRecord => ({
    id: String(r.id),
    userId: String(r.user_id),
    type: r.type as NotificationRecord['type'],
    title: String(r.title),
    message: String(r.message),
    read: Boolean(r.read),
    channels: JSON.parse(String(r.channels_json)),
    createdAt: String(r.created_at),
  }));

  const accessibilityRequests = (db.prepare('SELECT * FROM accessibility_requests ORDER BY created_at DESC').all() as Array<Record<string, unknown>>).map((r): AccessibilityRequest => ({
    id: String(r.id),
    userId: String(r.user_id),
    userName: String(r.user_name),
    theatreId: String(r.theatre_id),
    theatreName: String(r.theatre_name),
    bookingId: r.booking_id ? String(r.booking_id) : undefined,
    requestType: r.request_type as AccessibilityRequest['requestType'],
    details: String(r.details),
    status: r.status as AccessibilityRequest['status'],
    createdAt: String(r.created_at),
  }));

  const maintenanceReports = (db.prepare('SELECT * FROM maintenance_records ORDER BY reported_at DESC').all() as Array<Record<string, unknown>>).map((r): SeatMaintenanceReport => ({
    id: String(r.id),
    theatreId: String(r.theatre_id),
    theatreName: String(r.theatre_name),
    screenId: String(r.screen_id),
    screenName: String(r.screen_name),
    seatId: String(r.seat_id),
    condition: r.condition as SeatMaintenanceReport['condition'],
    note: String(r.note),
    reportedBy: String(r.reported_by),
    reportedAt: String(r.reported_at),
    resolved: Boolean(r.resolved),
  }));

  return {
    schemaVersion: ver,
    sessionConfigs,
    users,
    movies,
    theatres,
    showtimes,
    seatLocks,
    seatInventory,
    bookings,
    snacks,
    snackOrders,
    notifications,
    accessibilityRequests,
    maintenanceReports,
  };
}

export function saveStateToSqlite(state: StoreState): void {
  const db = getSqliteDb();
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.exec(`
      DELETE FROM delivery_status;
      DELETE FROM snack_orders;
      DELETE FROM combos;
      DELETE FROM snacks;
      DELETE FROM payments;
      DELETE FROM bookings;
      DELETE FROM seat_locks;
      DELETE FROM showtimes;
      DELETE FROM seats;
      DELETE FROM screens;
      DELETE FROM theatres;
      DELETE FROM movies;
      DELETE FROM notifications;
      DELETE FROM accessibility_requests;
      DELETE FROM maintenance_records;
      DELETE FROM users;
    `);

    const insMeta = db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)');
    insMeta.run('schema_version', String(state.schemaVersion || 1));
    insMeta.run('show_sessions_json', JSON.stringify(state.sessionConfigs || DEFAULT_SHOW_SESSIONS));

    const insUser = db.prepare(`
      INSERT INTO users (id, name, email, role, phone, accessibility_need, is_demo, password_hash, password_salt, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const u of state.users) {
      insUser.run(
        u.id,
        u.name,
        u.email,
        u.role,
        u.phone || null,
        u.accessibilityNeed || null,
        u.isDemo ? 1 : 0,
        u.passwordHash,
        u.passwordSalt,
        u.createdAt,
      );
    }

    const insMovie = db.prepare(`
      INSERT INTO movies (
        id, title, tagline, description, genres_json, language, runtime_min,
        release_date, release_year, rating, rating_source, age_rating,
        poster_url, backdrop_url, trailer_url, cast_json, director,
        sections_json, palette_accent, is_telugu_collection, is_demo_catalogue, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of state.movies) {
      insMovie.run(
        m.id,
        m.title,
        m.tagline,
        m.description,
        JSON.stringify(m.genres),
        m.language,
        m.runtimeMin,
        m.releaseDate,
        m.releaseYear,
        m.rating,
        m.ratingSource || null,
        m.ageRating,
        m.posterUrl,
        m.backdropUrl,
        m.trailerUrl,
        JSON.stringify(m.cast),
        m.director,
        JSON.stringify(m.sections),
        m.paletteAccent,
        m.isTeluguCollection ? 1 : 0,
        m.isDemoCatalogue ? 1 : 0,
        m.isDemo ? 1 : 0,
      );
    }

    const insTheatre = db.prepare(`
      INSERT INTO theatres (
        id, name, short_name, district, address, city, lat, lng,
        image_url, auditorium_image_url, facilities_json, accessibility_features_json, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insScreen = db.prepare(`
      INSERT INTO screens (id, theatre_id, name, format, capacity) VALUES (?, ?, ?, ?, ?)
    `);
    for (const t of state.theatres) {
      insTheatre.run(
        t.id,
        t.name,
        t.shortName,
        t.district,
        t.address,
        t.city,
        t.coordinates.lat,
        t.coordinates.lng,
        t.imageUrl,
        t.auditoriumImageUrl,
        JSON.stringify(t.facilities),
        JSON.stringify(t.accessibilityFeatures),
        t.isDemo ? 1 : 0,
      );
      for (const sc of t.screens) {
        insScreen.run(sc.id, t.id, sc.name, sc.format, sc.capacity);
      }
    }

    const insSeat = db.prepare(`
      INSERT INTO seats (key, theatre_id, screen_id, seat_id, condition, maintenance_note, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of Object.values(state.seatInventory)) {
      insSeat.run(s.key, s.theatreId, s.screenId, s.seatId, s.condition, s.maintenanceNote || null, s.updatedAt);
    }

    const insShow = db.prepare(`
      INSERT INTO showtimes (
        id, movie_id, theatre_id, screen_id, screen_name, date, start_time,
        duration_min, interval_min, language, format, pricing_json, booking_fee_per_ticket,
        booking_status, session_name, available_seats, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of state.showtimes) {
      const bookedCount = state.bookings
        .filter((b) => b.showtimeId === s.id && b.bookingStatus !== 'cancelled')
        .reduce((acc, b) => acc + b.seats.length, 0);
      const maintCount = Object.values(state.seatInventory).filter(
        (inv) =>
          inv.theatreId === s.theatreId &&
          inv.screenId === s.screenId &&
          (inv.condition === 'Damaged' || inv.condition === 'Unavailable'),
      ).length;
      const theatre = state.theatres.find((t) => t.id === s.theatreId);
      const screenCapacity = theatre?.screens.find((sc) => sc.id === s.screenId)?.capacity ?? 80;
      const computedAvail = Math.max(0, screenCapacity - bookedCount - maintCount);
      insShow.run(
        s.id,
        s.movieId,
        s.theatreId,
        s.screenId,
        s.screenName,
        s.date,
        s.startTime,
        s.durationMin,
        s.intervalMin,
        s.language,
        s.format,
        JSON.stringify(s.pricing),
        s.bookingFeePerTicket,
        s.bookingStatus || 'open',
        s.sessionName || null,
        computedAvail,
        s.isDemo ? 1 : 0,
      );
    }

    const insLock = db.prepare(`
      INSERT OR REPLACE INTO seat_locks (showtime_id, seat_id, user_id, locked_until) VALUES (?, ?, ?, ?)
    `);
    for (const l of state.seatLocks) {
      insLock.run(l.showtimeId, l.seatId, l.userId, l.lockedUntil);
    }

    const insBooking = db.prepare(`
      INSERT INTO bookings (
        id, user_id, user_name, user_email, showtime_id, movie_id, movie_title,
        theatre_id, theatre_name, screen_name, date, start_time, duration_min, interval_min, seats_json,
        seat_subtotal, booking_fee, tax_amount, total_amount, payment_mode,
        payment_status, booking_status, qr_token, qr_verified_at, qr_verified_by,
        status_history_json, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insPayment = db.prepare(`
      INSERT INTO payments (id, booking_id, user_id, amount, payment_mode, payment_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const b of state.bookings) {
      insBooking.run(
        b.id,
        b.userId,
        b.userName,
        b.userEmail,
        b.showtimeId,
        b.movieId,
        b.movieTitle,
        b.theatreId,
        b.theatreName,
        b.screenName,
        b.date,
        b.startTime,
        b.durationMin ?? null,
        b.intervalMin ?? null,
        JSON.stringify(b.seats),
        b.seatSubtotal,
        b.bookingFee,
        b.taxAmount,
        b.totalAmount,
        b.paymentMode,
        b.paymentStatus,
        b.bookingStatus,
        b.qrToken,
        b.qrVerifiedAt || null,
        b.qrVerifiedBy || null,
        JSON.stringify(b.statusHistory),
        b.isDemo ? 1 : 0,
        b.createdAt,
      );
      insPayment.run(`pay_${b.id}`, b.id, b.userId, b.totalAmount, b.paymentMode, b.paymentStatus, b.createdAt);
    }

    const insSnack = db.prepare(`
      INSERT INTO snacks (
        id, name, description, category, price, prep_time_min, calories,
        image_url, available, accent_color, drink_variants_json, drink_sizes_json, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insCombo = db.prepare(`
      INSERT INTO combos (id, combo_items_json, individual_total, savings_amount) VALUES (?, ?, ?, ?)
    `);
    for (const snk of state.snacks) {
      insSnack.run(
        snk.id,
        snk.name,
        snk.description,
        snk.category,
        snk.price,
        snk.prepTimeMin,
        snk.calories,
        snk.imageUrl,
        snk.available ? 1 : 0,
        snk.accentColor,
        snk.drinkVariants ? JSON.stringify(snk.drinkVariants) : null,
        snk.drinkSizes ? JSON.stringify(snk.drinkSizes) : null,
        snk.isDemo ? 1 : 0,
      );
      if (snk.isCombo && snk.comboItems) {
        insCombo.run(snk.id, JSON.stringify(snk.comboItems), snk.individualTotal || snk.price, snk.savingsAmount || 0);
      }
    }

    const insOrder = db.prepare(`
      INSERT INTO snack_orders (
        id, user_id, user_name, booking_id, theatre_id, theatre_name, screen_name,
        seats_json, items_json, total_amount, stage, estimated_prep_min,
        estimated_delivery_at, assigned_staff_name, snack_qr_token,
        qr_verified_at, qr_verified_by, notes, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insStatus = db.prepare(`
      INSERT OR REPLACE INTO delivery_status (order_id, stage, updated_at) VALUES (?, ?, ?)
    `);
    for (const ord of state.snackOrders) {
      insOrder.run(
        ord.id,
        ord.userId,
        ord.userName,
        ord.bookingId,
        ord.theatreId,
        ord.theatreName,
        ord.screenName,
        JSON.stringify(ord.seats),
        JSON.stringify(ord.items),
        ord.totalAmount,
        ord.stage,
        ord.estimatedPrepMin,
        ord.estimatedDeliveryAt,
        ord.assignedStaffName || null,
        ord.snackQrToken,
        ord.qrVerifiedAt || null,
        ord.qrVerifiedBy || null,
        ord.notes || null,
        ord.isDemo ? 1 : 0,
        ord.createdAt,
      );
      for (const [stg, ts] of Object.entries(ord.stageTimestamps || {})) {
        if (ts) insStatus.run(ord.id, stg, ts);
      }
    }

    const insNotif = db.prepare(`
      INSERT INTO notifications (id, user_id, type, title, message, read, channels_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const n of state.notifications) {
      insNotif.run(n.id, n.userId, n.type, n.title, n.message, n.read ? 1 : 0, JSON.stringify(n.channels), n.createdAt);
    }

    const insAcc = db.prepare(`
      INSERT INTO accessibility_requests (
        id, user_id, user_name, theatre_id, theatre_name, booking_id, request_type, details, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of state.accessibilityRequests) {
      insAcc.run(a.id, a.userId, a.userName, a.theatreId, a.theatreName, a.bookingId || null, a.requestType, a.details, a.status, a.createdAt);
    }

    const insMnt = db.prepare(`
      INSERT INTO maintenance_records (
        id, theatre_id, theatre_name, screen_id, screen_name, seat_id, condition, note, reported_by, reported_at, resolved
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of state.maintenanceReports) {
      insMnt.run(
        m.id,
        m.theatreId,
        m.theatreName,
        m.screenId,
        m.screenName,
        m.seatId,
        m.condition,
        m.note,
        m.reportedBy,
        m.reportedAt,
        m.resolved ? 1 : 0,
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
