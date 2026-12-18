import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AccessibilityRequest,
  Booking,
  Movie,
  NotificationRecord,
  SeatCondition,
  SeatMaintenanceReport,
  SeatTier,
  ShowSessionConfig,
  Showtime,
  SnackCategory,
  SnackDeliveryStage,
  SnackItem,
  SnackOrder,
  Theatre,
  UserProfile,
  UserRole,
} from '../src/types.ts';
import { DEFAULT_SHOW_SESSIONS, classifyShowSession } from '../src/lib/timeUtils.ts';
import { getSeatLayoutForCapacity } from '../src/lib/theatreUtils.ts';
import {
  hasSqliteSeededData,
  loadStateFromSqlite,
  saveStateToSqlite,
} from './sqliteDb.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
  passwordSalt: string;
}

export interface SeatLockRecord {
  showtimeId: string;
  seatId: string;
  userId: string;
  lockedUntil: string;
}

export interface SeatInventoryRecord {
  key: string; // `${theatreId}::${screenId}::${seatId}`
  theatreId: string;
  screenId: string;
  seatId: string;
  condition: SeatCondition;
  maintenanceNote?: string;
  updatedAt: string;
}

export interface StoreState {
  schemaVersion?: number;
  sessionConfigs: ShowSessionConfig[];
  users: StoredUser[];
  movies: Movie[];
  theatres: Theatre[];
  showtimes: Showtime[];
  seatLocks: SeatLockRecord[];
  seatInventory: Record<string, SeatInventoryRecord>;
  bookings: Booking[];
  snacks: SnackItem[];
  snackOrders: SnackOrder[];
  notifications: NotificationRecord[];
  accessibilityRequests: AccessibilityRequest[];
  maintenanceReports: SeatMaintenanceReport[];
}

export interface LogEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  area: string;
  message: string;
  timestamp: string;
}

const CURRENT_SCHEMA_VERSION = 6;
const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const QR_SECRET =
  process.env.QR_SIGNING_SECRET && process.env.QR_SIGNING_SECRET.trim().length >= 16
    ? process.env.QR_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const serverLogs: LogEntry[] = [];

export function addLog(level: 'info' | 'warn' | 'error', area: string, message: string) {
  serverLogs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    level,
    area,
    message,
    timestamp: new Date().toISOString(),
  });
  if (serverLogs.length > 80) {
    serverLogs.length = 80;
  }
}

export function getLogs(): LogEntry[] {
  return [...serverLogs];
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signSessionToken(user: Pick<UserProfile, 'id' | 'role' | 'email'>): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      email: user.email,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { sub: string; role: UserRole; email: string } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return { sub: parsed.sub, role: parsed.role, email: parsed.email };
  } catch {
    return null;
  }
}

export function signQrToken(prefix: 'MM-TKT' | 'MM-SNK', id: string): string {
  const sig = crypto.createHmac('sha256', QR_SECRET).update(`${prefix}:${id}`).digest('hex').slice(0, 12).toUpperCase();
  return `${prefix}-${id}-${sig}`;
}

export function verifyQrTokenSignature(token: string, expectedPrefix: 'MM-TKT' | 'MM-SNK'): boolean {
  if (!token.startsWith(`${expectedPrefix}-`)) return false;
  const rest = token.slice(expectedPrefix.length + 1);
  const lastDash = rest.lastIndexOf('-');
  if (lastDash <= 0) return false;
  const id = rest.slice(0, lastDash);
  const expected = signQrToken(expectedPrefix, id);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function getSeatLayoutDefinitions(capacity = 80): Array<{
  seatId: string;
  row: string;
  number: number;
  tier: SeatTier;
  accessible: boolean;
}> {
  return getSeatLayoutForCapacity(capacity);
}

function getDemoDates(): { today: string; tomorrow: string; dayAfter: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const tom = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
  const dayAfter = new Date(now.getTime() + 86400000 * 2).toISOString().slice(0, 10);
  return { today, tomorrow: tom, dayAfter };
}

function createDemoDataset(): StoreState {
  const { today, tomorrow, dayAfter } = getDemoDates();
  const demoPass = hashPassword('DemoPass!2026');

  const users: StoredUser[] = [
    {
      id: 'usr_demo_customer',
      name: 'Alex Mercer',
      email: 'alex.demo@moviemagic.local',
      role: 'customer',
      phone: '+1 (555) 014-8820',
      accessibilityNeed: 'None',
      isDemo: true,
      createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
      passwordHash: demoPass.hash,
      passwordSalt: demoPass.salt,
    },
    {
      id: 'usr_demo_staff',
      name: 'Maya Lin (Theatre Staff)',
      email: 'staff.demo@moviemagic.local',
      role: 'staff',
      phone: '+1 (555) 019-4410',
      isDemo: true,
      createdAt: new Date(Date.now() - 86400000 * 12).toISOString(),
      passwordHash: demoPass.hash,
      passwordSalt: demoPass.salt,
    },
    {
      id: 'usr_demo_admin',
      name: 'Julian Vance (Cinema Admin)',
      email: 'admin.demo@moviemagic.local',
      role: 'admin',
      phone: '+1 (555) 011-0099',
      isDemo: true,
      createdAt: new Date(Date.now() - 86400000 * 20).toISOString(),
      passwordHash: demoPass.hash,
      passwordSalt: demoPass.salt,
    },
  ];

  const movies: Movie[] = [
    // --- Original Featured Demo Releases ---
    {
      id: 'mov_eclipse_meridian',
      title: 'Eclipse of Meridian',
      tagline: 'Beyond the violet horizon, time remembers everything.',
      description:
        'When an orbital observatory detects a gravitational halo encircling a rogue moon, astrophysicist Dr. Elena Vos leads a final deep-space descent through folded light to recover a lost expedition.',
      genres: ['Sci-Fi', 'Adventure', 'IMAX'],
      language: 'English',
      runtimeMin: 148,
      releaseDate: '2026-11-18',
      releaseYear: 2026,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'PG-13',
      posterUrl: '/src/assets/images/poster_sci_fi_odyssey_1797261456886.jpg',
      backdropUrl: '/src/assets/images/hero_cinema_auditorium_1797261456883.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Clara Moreau', 'Kenji Takahashi', 'Devon Sterling', 'Nadia Al-Mansoor'],
      director: 'Soren Lindqvist',
      sections: ['trending', 'now_showing', 'popular', 'recommended'],
      paletteAccent: '#8B5CF6',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_rue_saint_honore',
      title: 'Rain on Rue Saint-Honoré',
      tagline: 'Every alibi dissolves after midnight.',
      description:
        'An art archivist in rain-swept Paris uncovers a vanished canvas hidden behind a jazz lounge ledger, pulling an insomniac detective into a nocturnal game of counterfeit loyalty.',
      genres: ['Thriller', 'Mystery', 'Neo-Noir'],
      language: 'French / English',
      runtimeMin: 126,
      releaseDate: '2026-12-01',
      releaseYear: 2026,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'R',
      posterUrl: '/src/assets/images/poster_noir_thriller_1797261458103.jpg',
      backdropUrl: '/src/assets/images/theatre_grand_atrium_1797261457511.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Camille Laurent', 'Marcus Vance', 'Henri Delacroix'],
      director: 'Lucie Beaumont',
      sections: ['trending', 'now_showing', 'recommended'],
      paletteAccent: '#D8B56A',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_obsidian_citadel',
      title: 'The Obsidian Citadel',
      tagline: 'Only the oathbound cross the bridge of clouds.',
      description:
        'As winter auroras ignite the sky above the high peaks, a disgraced cartographer rides toward the floating fortress of Valdoria to broker peace before the solstice eclipse.',
      genres: ['Fantasy', 'Epic', 'Drama'],
      language: 'English',
      runtimeMin: 162,
      releaseDate: '2026-11-24',
      releaseYear: 2026,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'PG-13',
      posterUrl: '/src/assets/images/poster_mythic_fantasy_1797261458426.jpg',
      backdropUrl: '/src/assets/images/hero_cinema_auditorium_1797261456883.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Rowan Thorne', 'Anya Kovács', 'Idris Okafor'],
      director: 'Elena Rostova',
      sections: ['now_showing', 'popular', 'recommended'],
      paletteAccent: '#B56CFF',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_velvet_frequency',
      title: 'Velvet Frequency',
      tagline: 'One late-night broadcast changed an entire city.',
      description:
        'In 1994 Vienna, a sound engineer discovers an analog reel that captures unspoken memories from callers dialing into a pirate symphony station.',
      genres: ['Drama', 'Music'],
      language: 'English',
      runtimeMin: 134,
      releaseDate: '2026-12-06',
      releaseYear: 2026,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'PG',
      posterUrl: 'svg:velvet_frequency',
      backdropUrl: '/src/assets/images/theatre_grand_atrium_1797261457511.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Mila Novak', 'Theo Albright', 'Soraia Mendes'],
      director: 'Gabriel Ortiz',
      sections: ['now_showing', 'recommended'],
      paletteAccent: '#8B5CF6',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_solaris_protocol',
      title: 'Solaris Protocol',
      tagline: 'Zero latency. Zero margin.',
      description:
        'A quantum courier stranded aboard a maglev ring between Tokyo and Neo-Osaka must outsmart an autonomous dispatch AI before dawn.',
      genres: ['Action', 'Sci-Fi'],
      language: 'Japanese / English',
      runtimeMin: 141,
      releaseDate: '2026-12-09',
      releaseYear: 2026,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'PG-13',
      posterUrl: 'svg:solaris_protocol',
      backdropUrl: '/src/assets/images/hero_cinema_auditorium_1797261456883.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Haruki Sato', 'Zoe Bennett', 'Rohan Mehta'],
      director: 'Taro Watanabe',
      sections: ['trending', 'now_showing', 'popular'],
      paletteAccent: '#B56CFF',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_nocturne_violet',
      title: 'Nocturne in Violet',
      tagline: 'Two strangers, one midnight layover.',
      description:
        'Stranded by a coastal storm in Lisbon, an architectural photographer and a cellist spend twelve hours retracing forgotten cinemas across the old quarter.',
      genres: ['Romance', 'Drama'],
      language: 'English / Portuguese',
      runtimeMin: 118,
      releaseDate: '2026-11-29',
      releaseYear: 2026,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'PG-13',
      posterUrl: 'svg:nocturne_violet',
      backdropUrl: '/src/assets/images/theatre_grand_atrium_1797261457511.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Inês Ribeiro', 'Lucas Meyer'],
      director: 'Sofia Costa',
      sections: ['popular'],
      paletteAccent: '#D8B56A',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_glass_sea',
      title: 'Chronicle of the Glass Sea',
      tagline: 'Coming to IMAX this winter.',
      description:
        'A deep-ocean cartographer charters an experimental bathysphere beneath a crystalline ice shelf to map a bioluminescent trench older than continents.',
      genres: ['Adventure', 'Sci-Fi'],
      language: 'English',
      runtimeMin: 152,
      releaseDate: '2027-01-22',
      releaseYear: 2027,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'PG',
      posterUrl: 'svg:glass_sea',
      backdropUrl: '/src/assets/images/hero_cinema_auditorium_1797261456883.jpg',
      trailerUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      cast: ['Freya Lind', 'Mateo Silva', 'Arjun Rao'],
      director: 'Claire Vance',
      sections: ['coming_soon'],
      paletteAccent: '#8B5CF6',
      isDemoCatalogue: true,
      isDemo: true,
    },

    // --- TELUGU MOVIE DEMO COLLECTION (12 Classic & Contemporary Demo Catalogue Entries) ---
    {
      id: 'mov_telugu_rrr',
      title: 'RRR',
      tagline: 'Rise. Roar. Revolt. (Demo Catalogue Entry)',
      description:
        'A fictional historical action drama set in 1920s India following two legendary revolutionaries—Alluri Sitarama Raju and Komaram Bheem—as their paths cross between friendship and duty.',
      genres: ['Action', 'Drama', 'Epic'],
      language: 'Telugu',
      runtimeMin: 187,
      releaseDate: '2022-03-25',
      releaseYear: 2022,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_rrr',
      backdropUrl: 'svg:telugu_rrr',
      trailerUrl: 'https://www.youtube.com/results?search_query=RRR+Telugu+Official+Trailer',
      cast: ['N. T. Rama Rao Jr.', 'Ram Charan', 'Alia Bhatt', 'Ajay Devgn'],
      director: 'S. S. Rajamouli',
      sections: ['telugu_demo', 'trending', 'popular', 'recommended'],
      paletteAccent: '#F97316',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_baahubali_1',
      title: 'Baahubali: The Beginning',
      tagline: 'Witness the rise of Mahishmati. (Demo Catalogue Entry)',
      description:
        'Raised in a mountain village below a towering waterfall, young Shivudu scales the cliffs and uncovers his royal lineage and the legend of Amarendra Baahubali.',
      genres: ['Epic', 'Action', 'Fantasy'],
      language: 'Telugu',
      runtimeMin: 159,
      releaseDate: '2015-07-10',
      releaseYear: 2015,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_baahubali_1',
      backdropUrl: 'svg:telugu_baahubali_1',
      trailerUrl: 'https://www.youtube.com/results?search_query=Baahubali+The+Beginning+Telugu+Trailer',
      cast: ['Prabhas', 'Rana Daggubati', 'Anushka Shetty', 'Tamannaah Bhatia'],
      director: 'S. S. Rajamouli',
      sections: ['telugu_demo', 'popular', 'recommended'],
      paletteAccent: '#D8B56A',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_baahubali_2',
      title: 'Baahubali 2: The Conclusion',
      tagline: 'Why Kattappa killed Baahubali. (Demo Catalogue Entry)',
      description:
        'Amarendra Baahubali wins the hearts of Mahishmati and Princess Devasena, even as palace conspiracies orchestrated by Bhallaladeva reshape the destiny of the kingdom.',
      genres: ['Epic', 'Action', 'Drama'],
      language: 'Telugu',
      runtimeMin: 167,
      releaseDate: '2017-04-28',
      releaseYear: 2017,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_baahubali_2',
      backdropUrl: 'svg:telugu_baahubali_2',
      trailerUrl: 'https://www.youtube.com/results?search_query=Baahubali+2+Telugu+Trailer',
      cast: ['Prabhas', 'Rana Daggubati', 'Anushka Shetty', 'Sathyaraj'],
      director: 'S. S. Rajamouli',
      sections: ['telugu_demo', 'trending', 'popular', 'recommended'],
      paletteAccent: '#EAB308',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_pushpa_1',
      title: 'Pushpa: The Rise',
      tagline: 'A labourer’s relentless ascent in the Seshachalam forests. (Demo Catalogue Entry)',
      description:
        'Set in the red sanders hills of Andhra Pradesh, Pushpa Raj rises from daily-wage coolie to command the smuggling syndicate through sheer grit and defiance.',
      genres: ['Action', 'Thriller', 'Drama'],
      language: 'Telugu',
      runtimeMin: 179,
      releaseDate: '2021-12-17',
      releaseYear: 2021,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_pushpa_1',
      backdropUrl: 'svg:telugu_pushpa_1',
      trailerUrl: 'https://www.youtube.com/results?search_query=Pushpa+The+Rise+Telugu+Trailer',
      cast: ['Allu Arjun', 'Rashmika Mandanna', 'Fahadh Faasil'],
      director: 'Sukumar',
      sections: ['telugu_demo', 'popular'],
      paletteAccent: '#EF4444',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_pushpa_2',
      title: 'Pushpa 2: The Rule',
      tagline: 'The rule expands across borders. (Demo Catalogue Entry)',
      description:
        'Pushpa Raj consolidates power over the international syndicate while facing relentless rivalry from SP Bhanwar Singh Shekhawat.',
      genres: ['Action', 'Drama'],
      language: 'Telugu',
      runtimeMin: 200,
      releaseDate: '2024-12-05',
      releaseYear: 2024,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_pushpa_2',
      backdropUrl: 'svg:telugu_pushpa_2',
      trailerUrl: 'https://www.youtube.com/results?search_query=Pushpa+2+The+Rule+Telugu+Trailer',
      cast: ['Allu Arjun', 'Rashmika Mandanna', 'Fahadh Faasil'],
      director: 'Sukumar',
      sections: ['telugu_demo', 'trending', 'recommended'],
      paletteAccent: '#DC2626',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_arya',
      title: 'Arya',
      tagline: 'Feel my love. (Demo Catalogue Entry)',
      description:
        'A carefree college student falls for Geetha and expresses his love openly, turning a tangled campus triangle with Ajay into a story of devotion.',
      genres: ['Romance', 'Drama'],
      language: 'Telugu',
      runtimeMin: 150,
      releaseDate: '2004-05-07',
      releaseYear: 2004,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'U',
      posterUrl: 'svg:telugu_arya',
      backdropUrl: 'svg:telugu_arya',
      trailerUrl: 'https://www.youtube.com/results?search_query=Arya+2004+Telugu+Trailer',
      cast: ['Allu Arjun', 'Anuradha Mehta', 'Siva Balaji'],
      director: 'Sukumar',
      sections: ['telugu_demo'],
      paletteAccent: '#EC4899',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_arya_2',
      title: 'Arya 2',
      tagline: 'Friendship tested by unspoken love. (Demo Catalogue Entry)',
      description:
        'Orphaned friends Arya and Ajay enter the corporate world together, where Arya’s erratic loyalty collides with his love for Geetha.',
      genres: ['Romance', 'Action', 'Drama'],
      language: 'Telugu',
      runtimeMin: 155,
      releaseDate: '2009-11-27',
      releaseYear: 2009,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_arya_2',
      backdropUrl: 'svg:telugu_arya_2',
      trailerUrl: 'https://www.youtube.com/results?search_query=Arya+2+Telugu+Trailer',
      cast: ['Allu Arjun', 'Kajal Aggarwal', 'Navdeep'],
      director: 'Sukumar',
      sections: ['telugu_demo', 'recommended'],
      paletteAccent: '#A855F7',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_magadheera',
      title: 'Magadheera',
      tagline: 'A warrior’s vow across four centuries. (Demo Catalogue Entry)',
      description:
        'A stunt biker discovers flashes of a 17th-century past life as Kala Bhairava, royal guardian of Princess Mithravinda, rekindling an unfinished battle across lifetimes.',
      genres: ['Fantasy', 'Action', 'Romance'],
      language: 'Telugu',
      runtimeMin: 166,
      releaseDate: '2009-07-31',
      releaseYear: 2009,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_magadheera',
      backdropUrl: 'svg:telugu_magadheera',
      trailerUrl: 'https://www.youtube.com/results?search_query=Magadheera+Telugu+Trailer',
      cast: ['Ram Charan', 'Kajal Aggarwal', 'Dev Gill', 'Srihari'],
      director: 'S. S. Rajamouli',
      sections: ['telugu_demo', 'popular', 'recommended'],
      paletteAccent: '#D8B56A',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_eega',
      title: 'Eega',
      tagline: 'Even the smallest wing can topple an empire. (Demo Catalogue Entry)',
      description:
        'After a ruthless industrialist murders young Nani over his affection for Bindu, Nani is reincarnated as a housefly determined to protect her and exact revenge.',
      genres: ['Fantasy', 'Thriller', 'Action'],
      language: 'Telugu',
      runtimeMin: 145,
      releaseDate: '2012-07-06',
      releaseYear: 2012,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'U',
      posterUrl: 'svg:telugu_eega',
      backdropUrl: 'svg:telugu_eega',
      trailerUrl: 'https://www.youtube.com/results?search_query=Eega+Telugu+Trailer',
      cast: ['Nani', 'Samantha Ruth Prabhu', 'Sudeep'],
      director: 'S. S. Rajamouli',
      sections: ['telugu_demo', 'recommended'],
      paletteAccent: '#38BDF8',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_salaar',
      title: 'Salaar',
      tagline: 'The ceasefire ends in Khansaar. (Demo Catalogue Entry)',
      description:
        'In the dystopian city-state of Khansaar, exiled prince Varadha summons his childhood friend Deva when rival tribes plot a coup.',
      genres: ['Action', 'Drama', 'Thriller'],
      language: 'Telugu',
      runtimeMin: 175,
      releaseDate: '2023-12-22',
      releaseYear: 2023,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'A',
      posterUrl: 'svg:telugu_salaar',
      backdropUrl: 'svg:telugu_salaar',
      trailerUrl: 'https://www.youtube.com/results?search_query=Salaar+Telugu+Trailer',
      cast: ['Prabhas', 'Prithviraj Sukumaran', 'Shruti Haasan'],
      director: 'Prashanth Neel',
      sections: ['telugu_demo', 'trending', 'popular'],
      paletteAccent: '#94A3B8',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_devara',
      title: 'Devara',
      tagline: 'The Red Sea remembers its guardian. (Demo Catalogue Entry)',
      description:
        'Set along a rugged coastal enclave, fearless protector Devara takes a stand against smuggling syndicates, leaving behind a legacy of fear and justice for his son.',
      genres: ['Action', 'Drama'],
      language: 'Telugu',
      runtimeMin: 177,
      releaseDate: '2024-09-27',
      releaseYear: 2024,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'UA',
      posterUrl: 'svg:telugu_devara',
      backdropUrl: 'svg:telugu_devara',
      trailerUrl: 'https://www.youtube.com/results?search_query=Devara+Part+1+Telugu+Trailer',
      cast: ['N. T. Rama Rao Jr.', 'Janhvi Kapoor', 'Saif Ali Khan'],
      director: 'Koratala Siva',
      sections: ['telugu_demo', 'trending'],
      paletteAccent: '#F43F5E',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_telugu_hi_nanna',
      title: 'Hi Nanna',
      tagline: 'A father’s quiet promise and a daughter’s curiosity. (Demo Catalogue Entry)',
      description:
        'A devoted fashion photographer raising his six-year-old daughter Mahi in Mumbai meets Yashna, unlocking memories of love, loss, and forgiveness.',
      genres: ['Family', 'Romance', 'Drama'],
      language: 'Telugu',
      runtimeMin: 155,
      releaseDate: '2023-12-07',
      releaseYear: 2023,
      rating: null,
      ratingSource: 'Demo Catalogue (Sourced via TMDB when configured)',
      ageRating: 'U',
      posterUrl: 'svg:telugu_hi_nanna',
      backdropUrl: 'svg:telugu_hi_nanna',
      trailerUrl: 'https://www.youtube.com/results?search_query=Hi+Nanna+Telugu+Trailer',
      cast: ['Nani', 'Mrunal Thakur', 'Kiara Khanna'],
      director: 'Shouryuv',
      sections: ['telugu_demo', 'recommended'],
      paletteAccent: '#FBBF24',
      isTeluguCollection: true,
      isDemoCatalogue: true,
      isDemo: true,
    },

    // --- ADDITIONAL HINDI & INDIAN CINEMA DEMO COLLECTION ---
    {
      id: 'mov_hindi_3_idiots',
      title: '3 Idiots',
      tagline: 'Follow excellence, and success follows behind. (Demo Catalogue Entry)',
      description:
        'Two engineering friends embark on a road trip to find their long-lost college companion Rancho, reminiscing about friendship, curiosity, and challenging rigid academic pressure.',
      genres: ['Comedy', 'Drama'],
      language: 'Hindi',
      runtimeMin: 170,
      releaseDate: '2009-12-25',
      releaseYear: 2009,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'UA',
      posterUrl: 'svg:hindi_3_idiots',
      backdropUrl: 'svg:hindi_3_idiots',
      trailerUrl: 'https://www.youtube.com/results?search_query=3+Idiots+Official+Trailer',
      cast: ['Aamir Khan', 'R. Madhavan', 'Sharman Joshi', 'Kareena Kapoor'],
      director: 'Rajkumar Hirani',
      sections: ['popular', 'recommended'],
      paletteAccent: '#F59E0B',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_hindi_dangal',
      title: 'Dangal',
      tagline: 'Championship dreams forged on the wrestling mat. (Demo Catalogue Entry)',
      description:
        'Former amateur wrestler Mahavir Singh Phogat trains his daughters Geeta and Babita in rural Haryana to overcome social barriers and compete for world gold medals.',
      genres: ['Biography', 'Drama', 'Sports'],
      language: 'Hindi',
      runtimeMin: 161,
      releaseDate: '2016-12-23',
      releaseYear: 2016,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'U',
      posterUrl: 'svg:hindi_dangal',
      backdropUrl: 'svg:hindi_dangal',
      trailerUrl: 'https://www.youtube.com/results?search_query=Dangal+Official+Trailer',
      cast: ['Aamir Khan', 'Fatima Sana Shaikh', 'Sanya Malhotra', 'Sakshi Tanwar'],
      director: 'Nitesh Tiwari',
      sections: ['popular', 'recommended'],
      paletteAccent: '#EF4444',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_hindi_znmd',
      title: 'Zindagi Na Milegi Dobara',
      tagline: 'Three friends, one road across Spain, zero regrets. (Demo Catalogue Entry)',
      description:
        'Three childhood friends reunite for a three-week bachelor road trip through Spain, confronting personal fears through deep-sea diving, skydiving, and tomato festivals.',
      genres: ['Adventure', 'Comedy', 'Drama'],
      language: 'Hindi',
      runtimeMin: 155,
      releaseDate: '2011-07-15',
      releaseYear: 2011,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'UA',
      posterUrl: 'svg:hindi_znmd',
      backdropUrl: 'svg:hindi_znmd',
      trailerUrl: 'https://www.youtube.com/results?search_query=Zindagi+Na+Milegi+Dobara+Trailer',
      cast: ['Hrithik Roshan', 'Farhan Akhtar', 'Abhay Deol', 'Katrina Kaif'],
      director: 'Zoya Akhtar',
      sections: ['recommended'],
      paletteAccent: '#38BDF8',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_tamil_vikram',
      title: 'Vikram',
      tagline: 'Once upon a time, there lived a ghost. (Demo Catalogue Entry)',
      description:
        'An investigator tasked with solving masked vigilante killings uncovers an intricate underworld syndicate tied to a vanished former black-ops commander.',
      genres: ['Action', 'Thriller'],
      language: 'Tamil',
      runtimeMin: 175,
      releaseDate: '2022-06-03',
      releaseYear: 2022,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'UA',
      posterUrl: 'svg:tamil_vikram',
      backdropUrl: 'svg:tamil_vikram',
      trailerUrl: 'https://www.youtube.com/results?search_query=Vikram+Tamil+Official+Trailer',
      cast: ['Kamal Haasan', 'Vijay Sethupathi', 'Fahadh Faasil'],
      director: 'Lokesh Kanagaraj',
      sections: ['trending', 'popular'],
      paletteAccent: '#D8B56A',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_kannada_kantara',
      title: 'Kantara',
      tagline: 'When greed collides with sacred forest folklore. (Demo Catalogue Entry)',
      description:
        'In a coastal Karnataka village where ancestral traditions guard the forest boundary, a rebellious Kambala champion finds himself drawn into a clash between villagers and authority.',
      genres: ['Action', 'Drama', 'Folklore'],
      language: 'Kannada',
      runtimeMin: 148,
      releaseDate: '2022-09-30',
      releaseYear: 2022,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'UA',
      posterUrl: 'svg:kannada_kantara',
      backdropUrl: 'svg:kannada_kantara',
      trailerUrl: 'https://www.youtube.com/results?search_query=Kantara+Official+Trailer',
      cast: ['Rishab Shetty', 'Sapthami Gowda', 'Kishore'],
      director: 'Rishab Shetty',
      sections: ['trending', 'recommended'],
      paletteAccent: '#F97316',
      isDemoCatalogue: true,
      isDemo: true,
    },
    {
      id: 'mov_malayalam_manjummel',
      title: 'Manjummel Boys',
      tagline: 'Brotherhood tested inside the depths of Guna Caves. (Demo Catalogue Entry)',
      description:
        'A group of friends from Kochi vacationing in Kodaikanal launch a desperate rescue when one of them falls into an uncharted cavern pit inside the restricted Devil’s Kitchen caves.',
      genres: ['Thriller', 'Drama', 'Adventure'],
      language: 'Malayalam',
      runtimeMin: 135,
      releaseDate: '2024-02-22',
      releaseYear: 2024,
      rating: null,
      ratingSource: 'Demo Catalogue',
      ageRating: 'U',
      posterUrl: 'svg:malayalam_manjummel',
      backdropUrl: 'svg:malayalam_manjummel',
      trailerUrl: 'https://www.youtube.com/results?search_query=Manjummel+Boys+Trailer',
      cast: ['Soubin Shahir', 'Sreenath Bhasi', 'Balu Varghese'],
      director: 'Chidambaram',
      sections: ['trending', 'popular'],
      paletteAccent: '#22C55E',
      isDemoCatalogue: true,
      isDemo: true,
    },
  ];

  const theatres: Theatre[] = [
    {
      id: 'tht_cinegalaxy',
      name: 'CineGalaxy Multiplex (Demo Theatre)',
      shortName: 'CineGalaxy',
      district: 'HITEC Cyber Corridor',
      address: 'Plot 42, Mindspace Skywalk, Madhapur',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4448, lng: 78.3782 },
      imageUrl: 'svg:theatre_cinegalaxy',
      auditoriumImageUrl: 'svg:aud_cinegalaxy',
      screens: [
        { id: 'scr_cg_1', name: 'Galaxy IMAX Laser 1', format: 'IMAX Laser 3D', capacity: 120 },
        { id: 'scr_cg_2', name: 'Atmos Nebula Hall 2', format: 'Dolby Atmos', capacity: 96 },
        { id: 'scr_cg_3', name: '4DX Motion Pod 3', format: '4DX Motion', capacity: 80 },
        { id: 'scr_cg_4', name: 'Cosmos Boutique 4', format: '4K Laser', capacity: 60 },
      ],
      accessibilityFeatures: [
        'High-speed glass elevators from basement EV parking to all 4 levels',
        'Wheelchair companion seating in Row A & middle transfer rows',
        'Induction hearing loops & closed-caption visors at IMAX Concierge',
        'Step-free tactile corridors and accessible washrooms on every wing',
      ],
      facilities: [
        {
          id: 'fac_cg_ext',
          name: 'Orbital Skybridge & Neon Canopy',
          category: 'exterior',
          description: 'Covered valet arrival plaza directly beneath the HITEC skywalk with EV fast-chargers.',
          accessible: true,
          imageUrl: 'svg:theatre_cinegalaxy',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Curated architectural concept visual (Demo Theatre).',
        },
        {
          id: 'fac_cg_lobby',
          name: 'Neon Atria & Express QR Kiosks',
          category: 'lobby',
          description: 'Two-level glass atrium with cyber-lit ticket kiosks and quiet waiting pods.',
          accessible: true,
          imageUrl: 'svg:theatre_cinegalaxy',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Lobby architecture visual.',
        },
        {
          id: 'fac_cg_aud',
          name: 'Galaxy IMAX Laser 72ft Curved Screen',
          category: 'auditorium',
          description: 'Dual 4K laser IMAX projection with 64-channel spatial audio and steep stadium sightlines.',
          accessible: true,
          imageUrl: 'svg:aud_cinegalaxy',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° Three.js 3D spatial viewport with hotspots and zoom.',
        },
        {
          id: 'fac_cg_food',
          name: 'Cyber Grill & Seat-Delivery Kitchen',
          category: 'food_court',
          description: 'Fresh popcorn, fries, burgers, wood-fired pizza, and cold drinks delivered to your seat.',
          accessible: true,
          imageUrl: '/src/assets/images/snacks_cinema_gourmet_1797261460841.jpg',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Concession photography.',
        },
        {
          id: 'fac_cg_park',
          name: 'Underground Valet & EV Supercharging',
          category: 'parking',
          description: '320 covered spaces with 24 EV fast-charging bays beside glass Elevator Bank A.',
          accessible: true,
          imageUrl: 'svg:theatre_cinegalaxy',
          has360Panorama: false,
          panoramaNote: 'Parking facility specification.',
        },
      ],
      isDemo: true,
    },
    {
      id: 'tht_royal_screens',
      name: 'Royal Screens (Demo Theatre)',
      shortName: 'Royal Screens',
      district: 'Banjara Hills Road 12',
      address: '12 Heritage Avenue, Banjara Hills',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4139, lng: 78.4381 },
      imageUrl: 'svg:theatre_royal_screens',
      auditoriumImageUrl: 'svg:aud_royal_screens',
      screens: [
        { id: 'scr_rs_1', name: 'Maharaja Dolby Vision 1', format: 'Dolby Vision', capacity: 96 },
        { id: 'scr_rs_2', name: 'Regal Velvet Hall 2', format: 'Dolby Atmos', capacity: 80 },
        { id: 'scr_rs_3', name: 'Crown Suite 3', format: 'Gold Recliner', capacity: 48 },
      ],
      accessibilityFeatures: [
        'Ground-level carriage portico with automatic doors',
        'Dedicated wheelchair spaces in Row A & middle transfer row',
        'Induction hearing loops across all 3 heritage auditoriums',
      ],
      facilities: [
        {
          id: 'fac_rs_lobby',
          name: 'Maharaja Marble Foyer & Royal Tea Bar',
          category: 'lobby',
          description: 'Brass-trimmed art deco lounge with step-free carpeted ramps.',
          accessible: true,
          imageUrl: 'svg:theatre_royal_screens',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Royal heritage lobby visual.',
        },
        {
          id: 'fac_rs_aud',
          name: 'Maharaja Dolby Vision Auditorium',
          category: 'auditorium',
          description: 'Dual-laser HDR Dolby Vision projection with 64-speaker velvet acoustic panelling.',
          accessible: true,
          imageUrl: 'svg:aud_royal_screens',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° 3D auditorium geometry available.',
        },
        {
          id: 'fac_rs_food',
          name: 'Nizami Snack Lounge & Seat Service',
          category: 'food_court',
          description: 'Fresh popcorn, fries, burgers, nachos, and cold beverages delivered to seats.',
          accessible: true,
          imageUrl: '/src/assets/images/snacks_cinema_gourmet_1797261460841.jpg',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Concession photograph.',
        },
      ],
      isDemo: true,
    },
    {
      id: 'tht_purple_cinema',
      name: 'Purple Cinema (Demo Theatre)',
      shortName: 'Purple Cinema',
      district: 'Jubilee Film Nagar',
      address: '214 Studio Circle, Jubilee Hills',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4296, lng: 78.4064 },
      imageUrl: 'svg:theatre_purple_cinema',
      auditoriumImageUrl: 'svg:aud_purple_cinema',
      screens: [
        { id: 'scr_pc_1', name: 'Violet Laser Hall 1', format: '4K Laser', capacity: 80 },
        { id: 'scr_pc_2', name: 'Indie Noir Studio 2', format: '2D Plush', capacity: 60 },
        { id: 'scr_pc_3', name: "Director's Screening Room 3", format: 'Dolby Atmos', capacity: 48 },
      ],
      accessibilityFeatures: [
        'Studio promenade entrance with zero-threshold ramps',
        'Companion seating in Row A & Row D',
        'Audio description headsets & bilingual subtitle receivers',
      ],
      facilities: [
        {
          id: 'fac_pc_lobby',
          name: 'Amethyst Film Archive Gallery',
          category: 'lobby',
          description: 'Curated indie poster gallery and vinyl listening lounge.',
          accessible: true,
          imageUrl: 'svg:theatre_purple_cinema',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Boutique studio lounge.',
        },
        {
          id: 'fac_pc_aud',
          name: 'Amethyst Acoustic Stage',
          category: 'auditorium',
          description: 'Precision-tuned indie cinema room with velvet baffle acoustics.',
          accessible: true,
          imageUrl: 'svg:aud_purple_cinema',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° 3D auditorium view available.',
        },
      ],
      isDemo: true,
    },
    {
      id: 'tht_grand_arena',
      name: 'Grand Arena Cinemas (Demo Theatre)',
      shortName: 'Grand Arena',
      district: 'Gachibowli Financial Dist.',
      address: '900 Arena Boulevard, Financial District',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4368, lng: 78.3474 },
      imageUrl: 'svg:theatre_grand_arena',
      auditoriumImageUrl: 'svg:aud_grand_arena',
      screens: [
        { id: 'scr_ga_1', name: 'Arena Megaplex XL 1', format: 'Dolby Atmos', capacity: 120 },
        { id: 'scr_ga_2', name: 'Titan Laser Screen 2', format: '4K Laser', capacity: 96 },
        { id: 'scr_ga_3', name: 'Kinetic Surround 3', format: 'Dolby Digital', capacity: 80 },
        { id: 'scr_ga_4', name: 'Family Circle 4', format: '2D Plush', capacity: 60 },
        { id: 'scr_ga_5', name: 'Executive Pod 5', format: 'VIP Lounge', capacity: 48 },
      ],
      accessibilityFeatures: [
        'Dual wide-cabin elevators from multi-level Arena parking deck',
        'Wheelchair bays across all 5 stadium screens',
        'Family quiet-viewing lounge & accessible washrooms per wing',
      ],
      facilities: [
        {
          id: 'fac_ga_ext',
          name: 'Grand Arena Plinth & Metro Plaza',
          category: 'exterior',
          description: 'Broad pedestrian concourse with shaded pickup bays.',
          accessible: true,
          imageUrl: 'svg:theatre_grand_arena',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Arena exterior.',
        },
        {
          id: 'fac_ga_aud',
          name: 'Arena Megaplex XL Stadium Screen',
          category: 'auditorium',
          description: '120-seat stadium-pitch auditorium engineered for epic blockbusters.',
          accessible: true,
          imageUrl: 'svg:aud_grand_arena',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° 3D stadium auditorium view available.',
        },
      ],
      isDemo: true,
    },
    {
      id: 'tht_starview',
      name: 'StarView Multiplex (Demo Theatre)',
      shortName: 'StarView',
      district: 'Kukatpally Metro Hub',
      address: '55 Metro Concourse, KPHB Phase 3',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4849, lng: 78.3996 },
      imageUrl: 'svg:theatre_starview',
      auditoriumImageUrl: 'svg:aud_starview',
      screens: [
        { id: 'scr_sv_1', name: 'Starlight Main 1', format: '4K Laser', capacity: 80 },
        { id: 'scr_sv_2', name: 'Orbit Sound Hall 2', format: 'Dolby Atmos', capacity: 80 },
        { id: 'scr_sv_3', name: 'Horizon Screen 3', format: '2D Digital', capacity: 60 },
        { id: 'scr_sv_4', name: 'Mini Club 4', format: '2D Plush', capacity: 48 },
      ],
      accessibilityFeatures: [
        'Direct skybridge link from Kukatpally Metro concourse',
        'Step-free ramps into all 4 StarView auditoriums',
        'Value family wheelchair escort assistance desk',
      ],
      facilities: [
        {
          id: 'fac_sv_lobby',
          name: 'Starlight Metro Concourse Lounge',
          category: 'lobby',
          description: 'Bright neighborhood multiplex lobby with self-service QR gates.',
          accessible: true,
          imageUrl: 'svg:theatre_starview',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Concourse lobby.',
        },
        {
          id: 'fac_sv_aud',
          name: 'Starlight Main 4K Hall',
          category: 'auditorium',
          description: 'Crisp neighborhood 4K laser cinema with budget-friendly pricing.',
          accessible: true,
          imageUrl: 'svg:aud_starview',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° 3D auditorium view available.',
        },
      ],
      isDemo: true,
    },
    {
      id: 'tht_luxe_palace',
      name: 'Luxe Movie Palace (Demo Theatre)',
      shortName: 'Luxe Palace',
      district: 'Somajiguda Raj Bhavan Rd',
      address: '7 Imperial Enclave, Somajiguda',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4239, lng: 78.4584 },
      imageUrl: 'svg:theatre_luxe_palace',
      auditoriumImageUrl: 'svg:aud_luxe_palace',
      screens: [
        { id: 'scr_lp_1', name: 'Chandelier Gold 1', format: 'Dolby Vision', capacity: 60 },
        { id: 'scr_lp_2', name: 'Velvet Private 2', format: 'Gold Recliner', capacity: 48 },
        { id: 'scr_lp_3', name: 'Sovereign Lounge 3', format: 'Dolby Atmos', capacity: 48 },
      ],
      accessibilityFeatures: [
        'Private chauffeur drop-off & wheelchair concierge service',
        'Wide transfer-arm luxury recliners and elevator access',
        'Private accessible suites adjacent to Sovereign Lounge',
      ],
      facilities: [
        {
          id: 'fac_lp_lobby',
          name: 'Gilded Velvet Concierge Salon',
          category: 'lobby',
          description: 'Champagne-lit luxury reception lounge with attendant check-in.',
          accessible: true,
          imageUrl: 'svg:theatre_luxe_palace',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Luxury salon.',
        },
        {
          id: 'fac_lp_aud',
          name: 'Chandelier Gold Boutique Suite',
          category: 'auditorium',
          description: 'All-recliner intimate palace screening room with table-side dining service.',
          accessible: true,
          imageUrl: 'svg:aud_luxe_palace',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° 3D luxury suite view available.',
        },
      ],
      isDemo: true,
    },
    {
      id: 'tht_nova_cinemas',
      name: 'Nova Cinemas (Demo Theatre)',
      shortName: 'Nova Cinemas',
      district: 'Secunderabad Clock Tower',
      address: '108 Clock Tower Square, Secunderabad',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4417, lng: 78.4969 },
      imageUrl: 'svg:theatre_nova_cinemas',
      auditoriumImageUrl: 'svg:aud_nova_cinemas',
      screens: [
        { id: 'scr_nc_1', name: 'Nova Prime Hall 1', format: 'Dolby Atmos', capacity: 96 },
        { id: 'scr_nc_2', name: 'Classic Arch Screen 2', format: '4K Laser', capacity: 80 },
        { id: 'scr_nc_3', name: 'Matinee Hall 3', format: '2D Digital', capacity: 60 },
        { id: 'scr_nc_4', name: 'Twin Lounge 4', format: '2D Plush', capacity: 60 },
      ],
      accessibilityFeatures: [
        'East-wing elevator access from Clock Tower plaza',
        'Dedicated wheelchair seating in front & mid promenade rows',
        'Tactile signage & accessible ground-floor washrooms',
      ],
      facilities: [
        {
          id: 'fac_nc_lobby',
          name: 'Clock Tower Atrium Lounge',
          category: 'lobby',
          description: 'Heritage twin-city cinema atrium restored with neon accents.',
          accessible: true,
          imageUrl: 'svg:theatre_nova_cinemas',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Nova atrium.',
        },
        {
          id: 'fac_nc_aud',
          name: 'Nova Prime Dolby Atmos Room',
          category: 'auditorium',
          description: 'Mid-tier twin-city powerhouse known for crisp sound and generous legroom.',
          accessible: true,
          imageUrl: 'svg:aud_nova_cinemas',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° 3D auditorium view available.',
        },
      ],
      isDemo: true,
    },
    {
      id: 'tht_infinity_screens',
      name: 'Infinity Screens (Demo Theatre)',
      shortName: 'Infinity Screens',
      district: 'Kondapur Botanical Corridor',
      address: '303 Botanical Park Rd, Kondapur',
      city: 'Hyderabad (Demo Metro)',
      coordinates: { lat: 17.4601, lng: 78.3627 },
      imageUrl: 'svg:theatre_infinity_screens',
      auditoriumImageUrl: 'svg:aud_infinity_screens',
      screens: [
        { id: 'scr_is_1', name: 'Infinity Horizon IMAX 1', format: 'IMAX Laser 3D', capacity: 120 },
        { id: 'scr_is_2', name: 'Prism Atmos Hall 2', format: 'Dolby Atmos', capacity: 96 },
        { id: 'scr_is_3', name: 'Quantum Laser 3', format: '4K Laser', capacity: 80 },
        { id: 'scr_is_4', name: 'Spectrum Suite 4', format: 'Dolby Vision', capacity: 60 },
        { id: 'scr_is_5', name: 'Apex Pod 5', format: '2D Plush', capacity: 48 },
        { id: 'scr_is_6', name: 'Zenith Lounge 6', format: '4K Laser', capacity: 48 },
      ],
      accessibilityFeatures: [
        '3 high-speed accessible elevators serving all 6 screens',
        'Step-free tactile flooring & assistive listening transmitters',
        'Dedicated family & wheelchair concierge lounge on Level 2',
      ],
      facilities: [
        {
          id: 'fac_is_lobby',
          name: 'Infinity Botanical Sky-Lobby',
          category: 'lobby',
          description: '6-screen flagship concourse overlooking Kondapur botanical canopy.',
          accessible: true,
          imageUrl: 'svg:theatre_infinity_screens',
          has360Panorama: false,
          panoramaNote: 'Gallery Mode: Botanical sky-lobby.',
        },
        {
          id: 'fac_is_aud',
          name: 'Infinity Horizon 120-Seat IMAX',
          category: 'auditorium',
          description: 'Flagship IMAX Laser 3D auditorium with panoramic screen curvature.',
          accessible: true,
          imageUrl: 'svg:aud_infinity_screens',
          has360Panorama: true,
          panoramaNote: 'Interactive 360° 3D auditorium view available.',
        },
      ],
      isDemo: true,
    },
  ];

  const mkShow = (
    id: string,
    movieId: string,
    theatreId: string,
    screenId: string,
    screenName: string,
    date: string,
    startTime: string,
    durationMin: number,
    intervalMin: number,
    language: string,
    format: string,
    std: number,
    exc: number,
    vip: number,
    fee: number,
  ): Showtime => ({
    id,
    movieId,
    theatreId,
    screenId,
    screenName,
    date,
    startTime,
    durationMin,
    intervalMin,
    language,
    format,
    pricing: { Standard: std, Executive: exc, 'VIP Recliner': vip, Wheelchair: std },
    bookingFeePerTicket: fee,
    bookingStatus: 'open',
    sessionName: classifyShowSession(startTime, DEFAULT_SHOW_SESSIONS),
    isDemo: true,
  });

  // 100% non-overlapping daily schedules across 8 distinct demo theatres & selective movie availability
  const showtimes: Showtime[] = [
    // === TODAY — 1. CineGalaxy Multiplex ===
    mkShow('shw_cg1_morn', 'mov_eclipse_meridian', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', today, '09:00', 148, 15, 'English', 'IMAX Laser 3D', 300, 420, 670, 38),
    mkShow('shw_tel_rrr_1', 'mov_telugu_rrr', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', today, '12:30', 187, 15, 'Telugu', 'IMAX Laser 3D', 300, 430, 690, 38),
    mkShow('shw_1', 'mov_eclipse_meridian', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', today, '18:30', 148, 15, 'English', 'IMAX Laser 3D', 320, 460, 720, 38),
    mkShow('shw_tel_pushpa2_1', 'mov_telugu_pushpa_2', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', today, '21:45', 200, 15, 'Telugu', 'IMAX Laser 3D', 320, 460, 720, 38),

    mkShow('shw_cg2_morn', 'mov_telugu_baahubali_2', 'tht_cinegalaxy', 'scr_cg_2', 'Atmos Nebula Hall 2', today, '09:30', 167, 15, 'Telugu', 'Dolby Atmos', 290, 410, 640, 36),
    mkShow('shw_cg2_mat', 'mov_telugu_devara', 'tht_cinegalaxy', 'scr_cg_2', 'Atmos Nebula Hall 2', today, '13:15', 177, 15, 'Telugu', 'Dolby Atmos', 300, 420, 660, 36),
    mkShow('shw_cg2_aft', 'mov_tamil_vikram', 'tht_cinegalaxy', 'scr_cg_2', 'Atmos Nebula Hall 2', today, '17:00', 175, 15, 'Tamil', 'Dolby Atmos', 310, 440, 680, 36),
    mkShow('shw_cg2_eve', 'mov_obsidian_citadel', 'tht_cinegalaxy', 'scr_cg_2', 'Atmos Nebula Hall 2', today, '20:45', 162, 15, 'English', 'Dolby Atmos', 310, 440, 680, 36),

    mkShow('shw_cg3_morn', 'mov_telugu_rrr', 'tht_cinegalaxy', 'scr_cg_3', '4DX Motion Pod 3', today, '10:15', 187, 15, 'Telugu', '4DX Motion', 340, 470, 720, 38),
    mkShow('shw_cg3_aft', 'mov_eclipse_meridian', 'tht_cinegalaxy', 'scr_cg_3', '4DX Motion Pod 3', today, '14:30', 148, 15, 'English', '4DX Motion', 340, 470, 720, 38),
    mkShow('shw_cg3_eve', 'mov_telugu_pushpa_2', 'tht_cinegalaxy', 'scr_cg_3', '4DX Motion Pod 3', today, '19:00', 200, 15, 'Telugu', '4DX Motion', 350, 490, 740, 38),

    mkShow('shw_cg4_morn', 'mov_obsidian_citadel', 'tht_cinegalaxy', 'scr_cg_4', 'Cosmos Boutique 4', today, '11:00', 162, 15, 'English', '4K Laser', 280, 390, 600, 34),
    mkShow('shw_cg4_aft', 'mov_telugu_baahubali_2', 'tht_cinegalaxy', 'scr_cg_4', 'Cosmos Boutique 4', today, '16:00', 167, 15, 'Telugu', '4K Laser', 290, 410, 630, 34),

    // === TODAY — 2. Royal Screens ===
    mkShow('shw_tel_rrr_2', 'mov_telugu_rrr', 'tht_royal_screens', 'scr_rs_1', 'Maharaja Dolby Vision 1', today, '09:15', 187, 15, 'Telugu', 'Dolby Vision', 250, 370, 600, 34),
    mkShow('shw_rs1_mat', 'mov_telugu_baahubali_1', 'tht_royal_screens', 'scr_rs_1', 'Maharaja Dolby Vision 1', today, '13:30', 159, 15, 'Telugu', 'Dolby Vision', 260, 390, 620, 34),
    mkShow('shw_rs1_aft', 'mov_telugu_baahubali_2', 'tht_royal_screens', 'scr_rs_1', 'Maharaja Dolby Vision 1', today, '17:15', 167, 15, 'Telugu', 'Dolby Vision', 280, 410, 650, 34),
    mkShow('shw_rs1_ngt', 'mov_telugu_magadheera', 'tht_royal_screens', 'scr_rs_1', 'Maharaja Dolby Vision 1', today, '21:00', 166, 15, 'Telugu', 'Dolby Vision', 270, 400, 640, 34),

    mkShow('shw_rs2_morn', 'mov_hindi_dangal', 'tht_royal_screens', 'scr_rs_2', 'Regal Velvet Hall 2', today, '10:00', 161, 15, 'Hindi', 'Dolby Atmos', 250, 360, 580, 32),
    mkShow('shw_rs2_mat', 'mov_kannada_kantara', 'tht_royal_screens', 'scr_rs_2', 'Regal Velvet Hall 2', today, '14:00', 148, 15, 'Kannada', 'Dolby Atmos', 260, 380, 600, 32),
    mkShow('shw_rs2_eve', 'mov_telugu_rrr', 'tht_royal_screens', 'scr_rs_2', 'Regal Velvet Hall 2', today, '18:30', 187, 15, 'Telugu', 'Dolby Atmos', 280, 420, 670, 35),
    mkShow('shw_rs2_ngt', 'mov_glass_sea', 'tht_royal_screens', 'scr_rs_2', 'Regal Velvet Hall 2', today, '22:15', 152, 15, 'English', 'Dolby Atmos', 260, 380, 600, 32),

    mkShow('shw_rs3_mat', 'mov_telugu_baahubali_2', 'tht_royal_screens', 'scr_rs_3', 'Crown Suite 3', today, '12:15', 167, 15, 'Telugu', 'Gold Recliner', 310, 440, 670, 35),
    mkShow('shw_rs3_aft', 'mov_telugu_baahubali_1', 'tht_royal_screens', 'scr_rs_3', 'Crown Suite 3', today, '16:30', 159, 15, 'Telugu', 'Gold Recliner', 310, 440, 670, 35),

    // === TODAY — 3. Purple Cinema ===
    mkShow('shw_pc1_morn', 'mov_telugu_arya', 'tht_purple_cinema', 'scr_pc_1', 'Violet Laser Hall 1', today, '09:30', 150, 12, 'Telugu', '4K Laser', 190, 280, 460, 24),
    mkShow('shw_pc1_mat', 'mov_telugu_arya_2', 'tht_purple_cinema', 'scr_pc_1', 'Violet Laser Hall 1', today, '13:00', 155, 12, 'Telugu', '4K Laser', 200, 290, 480, 24),
    mkShow('shw_pc1_aft', 'mov_kannada_kantara', 'tht_purple_cinema', 'scr_pc_1', 'Violet Laser Hall 1', today, '16:30', 148, 15, 'Kannada', '4K Laser', 210, 310, 500, 25),
    mkShow('shw_pc1_eve', 'mov_malayalam_manjummel', 'tht_purple_cinema', 'scr_pc_1', 'Violet Laser Hall 1', today, '20:00', 135, 12, 'Malayalam', '4K Laser', 210, 310, 500, 25),

    mkShow('shw_pc2_morn', 'mov_telugu_hi_nanna', 'tht_purple_cinema', 'scr_pc_2', 'Indie Noir Studio 2', today, '10:15', 155, 12, 'Telugu', '2D Plush', 195, 285, 470, 22),
    mkShow('shw_pc2_mat', 'mov_rue_saint_honore', 'tht_purple_cinema', 'scr_pc_2', 'Indie Noir Studio 2', today, '13:45', 126, 10, 'French / English', '2D Plush', 200, 295, 480, 22),
    mkShow('shw_pc2_aft', 'mov_velvet_frequency', 'tht_purple_cinema', 'scr_pc_2', 'Indie Noir Studio 2', today, '17:00', 134, 10, 'English', '2D Plush', 210, 305, 495, 22),
    mkShow('shw_pc2_eve', 'mov_nocturne_violet', 'tht_purple_cinema', 'scr_pc_2', 'Indie Noir Studio 2', today, '20:30', 118, 10, 'English / Portuguese', '2D Plush', 210, 305, 495, 22),

    mkShow('shw_pc3_morn', 'mov_telugu_eega', 'tht_purple_cinema', 'scr_pc_3', "Director's Screening Room 3", today, '11:15', 145, 12, 'Telugu', 'Dolby Atmos', 220, 320, 520, 26),
    mkShow('shw_pc3_aft', 'mov_hindi_znmd', 'tht_purple_cinema', 'scr_pc_3', "Director's Screening Room 3", today, '15:15', 155, 15, 'Hindi', 'Dolby Atmos', 220, 320, 520, 26),
    mkShow('shw_pc3_eve', 'mov_telugu_arya', 'tht_purple_cinema', 'scr_pc_3', "Director's Screening Room 3", today, '19:15', 150, 12, 'Telugu', 'Dolby Atmos', 220, 320, 520, 26),

    // === TODAY — 4. Grand Arena Cinemas ===
    mkShow('shw_ga1_morn', 'mov_telugu_pushpa_1', 'tht_grand_arena', 'scr_ga_1', 'Arena Megaplex XL 1', today, '09:00', 179, 15, 'Telugu', 'Dolby Atmos', 220, 320, 540, 28),
    mkShow('shw_ga1_mat', 'mov_telugu_baahubali_2', 'tht_grand_arena', 'scr_ga_1', 'Arena Megaplex XL 1', today, '13:00', 167, 15, 'Telugu', 'Dolby Atmos', 240, 350, 570, 29),
    mkShow('shw_ga1_aft', 'mov_telugu_salaar', 'tht_grand_arena', 'scr_ga_1', 'Arena Megaplex XL 1', today, '17:00', 175, 15, 'Telugu', 'Dolby Atmos', 250, 370, 600, 30),
    mkShow('shw_ga1_ngt', 'mov_telugu_devara', 'tht_grand_arena', 'scr_ga_1', 'Arena Megaplex XL 1', today, '21:00', 177, 15, 'Telugu', 'Dolby Atmos', 250, 370, 600, 30),

    mkShow('shw_ga2_morn', 'mov_eclipse_meridian', 'tht_grand_arena', 'scr_ga_2', 'Titan Laser Screen 2', today, '09:45', 148, 15, 'English', '4K Laser', 230, 330, 550, 28),
    mkShow('shw_ga2_mat', 'mov_hindi_3_idiots', 'tht_grand_arena', 'scr_ga_2', 'Titan Laser Screen 2', today, '13:30', 170, 15, 'Hindi', '4K Laser', 230, 330, 550, 28),
    mkShow('shw_ga2_eve', 'mov_eclipse_meridian', 'tht_grand_arena', 'scr_ga_2', 'Titan Laser Screen 2', today, '18:00', 148, 15, 'English', '4K Laser', 260, 380, 610, 30),
    mkShow('shw_ga2_ngt', 'mov_obsidian_citadel', 'tht_grand_arena', 'scr_ga_2', 'Titan Laser Screen 2', today, '21:30', 162, 15, 'English', '4K Laser', 260, 380, 610, 30),

    mkShow('shw_ga3_morn', 'mov_telugu_pushpa_1', 'tht_grand_arena', 'scr_ga_3', 'Kinetic Surround 3', today, '11:30', 179, 15, 'Telugu', 'Dolby Digital', 220, 320, 540, 28),
    mkShow('shw_ga3_aft', 'mov_telugu_salaar', 'tht_grand_arena', 'scr_ga_3', 'Kinetic Surround 3', today, '16:15', 175, 15, 'Telugu', 'Dolby Digital', 230, 340, 560, 28),
    mkShow('shw_ga4_morn', 'mov_hindi_3_idiots', 'tht_grand_arena', 'scr_ga_4', 'Family Circle 4', today, '10:30', 170, 15, 'Hindi', '2D Plush', 210, 310, 520, 28),
    mkShow('shw_ga5_eve', 'mov_obsidian_citadel', 'tht_grand_arena', 'scr_ga_5', 'Executive Pod 5', today, '19:30', 162, 15, 'English', 'VIP Lounge', 280, 390, 610, 30),

    // === TODAY — 5. StarView Multiplex ===
    mkShow('shw_tel_rrr_morn', 'mov_telugu_rrr', 'tht_starview', 'scr_sv_1', 'Starlight Main 1', today, '09:15', 187, 15, 'Telugu', '4K Laser', 160, 240, 400, 18),
    mkShow('shw_sv1_mat', 'mov_telugu_pushpa_1', 'tht_starview', 'scr_sv_1', 'Starlight Main 1', today, '13:15', 179, 15, 'Telugu', '4K Laser', 170, 250, 410, 18),
    mkShow('shw_tel_pushpa2_2', 'mov_telugu_pushpa_2', 'tht_starview', 'scr_sv_1', 'Starlight Main 1', today, '17:30', 200, 15, 'Telugu', '4K Laser', 185, 270, 430, 20),
    mkShow('shw_sv1_ngt', 'mov_telugu_salaar', 'tht_starview', 'scr_sv_1', 'Starlight Main 1', today, '21:45', 175, 15, 'Telugu', '4K Laser', 180, 260, 420, 20),

    mkShow('shw_sv2_morn', 'mov_telugu_arya', 'tht_starview', 'scr_sv_2', 'Orbit Sound Hall 2', today, '09:45', 150, 12, 'Telugu', 'Dolby Atmos', 160, 240, 390, 18),
    mkShow('shw_sv2_mat', 'mov_hindi_3_idiots', 'tht_starview', 'scr_sv_2', 'Orbit Sound Hall 2', today, '13:45', 170, 15, 'Hindi', 'Dolby Atmos', 175, 255, 415, 19),
    mkShow('shw_tel_rrr_3', 'mov_telugu_rrr', 'tht_starview', 'scr_sv_2', 'Orbit Sound Hall 2', today, '18:15', 187, 15, 'Telugu', 'Dolby Atmos', 185, 270, 430, 20),

    mkShow('shw_sv3_morn', 'mov_malayalam_manjummel', 'tht_starview', 'scr_sv_3', 'Horizon Screen 3', today, '10:45', 135, 12, 'Malayalam', '2D Digital', 160, 235, 385, 18),
    mkShow('shw_sv3_aft', 'mov_telugu_pushpa_1', 'tht_starview', 'scr_sv_3', 'Horizon Screen 3', today, '15:30', 179, 15, 'Telugu', '2D Digital', 170, 250, 410, 18),
    mkShow('shw_sv4_eve', 'mov_malayalam_manjummel', 'tht_starview', 'scr_sv_4', 'Mini Club 4', today, '19:15', 135, 12, 'Malayalam', '2D Plush', 170, 250, 410, 18),

    // === TODAY — 6. Luxe Movie Palace ===
    mkShow('shw_lp1_morn', 'mov_eclipse_meridian', 'tht_luxe_palace', 'scr_lp_1', 'Chandelier Gold 1', today, '10:00', 148, 15, 'English', 'Dolby Vision', 360, 520, 820, 45),
    mkShow('shw_lp1_mat', 'mov_obsidian_citadel', 'tht_luxe_palace', 'scr_lp_1', 'Chandelier Gold 1', today, '14:00', 162, 15, 'English', 'Dolby Vision', 380, 540, 840, 45),
    mkShow('shw_lp1_eve', 'mov_eclipse_meridian', 'tht_luxe_palace', 'scr_lp_1', 'Chandelier Gold 1', today, '18:15', 148, 15, 'English', 'Dolby Vision', 390, 560, 860, 45),
    mkShow('shw_lp1_ngt', 'mov_solaris_protocol', 'tht_luxe_palace', 'scr_lp_1', 'Chandelier Gold 1', today, '21:45', 141, 12, 'Japanese / English', 'Dolby Vision', 380, 540, 840, 45),

    mkShow('shw_lp2_morn', 'mov_rue_saint_honore', 'tht_luxe_palace', 'scr_lp_2', 'Velvet Private 2', today, '11:15', 126, 10, 'French / English', 'Gold Recliner', 360, 520, 820, 45),
    mkShow('shw_lp2_aft', 'mov_telugu_hi_nanna', 'tht_luxe_palace', 'scr_lp_2', 'Velvet Private 2', today, '15:00', 155, 12, 'Telugu', 'Gold Recliner', 370, 530, 830, 45),
    mkShow('shw_lp2_eve', 'mov_velvet_frequency', 'tht_luxe_palace', 'scr_lp_2', 'Velvet Private 2', today, '19:00', 134, 10, 'English', 'Gold Recliner', 380, 540, 840, 45),
    mkShow('shw_5', 'mov_rue_saint_honore', 'tht_luxe_palace', 'scr_lp_2', 'Velvet Private 2', today, '22:30', 126, 10, 'French / English', 'Gold Recliner', 380, 550, 850, 45),

    mkShow('shw_lp3_mat', 'mov_hindi_znmd', 'tht_luxe_palace', 'scr_lp_3', 'Sovereign Lounge 3', today, '12:30', 155, 15, 'Hindi', 'Dolby Atmos', 360, 520, 820, 45),
    mkShow('shw_lp3_aft', 'mov_nocturne_violet', 'tht_luxe_palace', 'scr_lp_3', 'Sovereign Lounge 3', today, '17:15', 118, 10, 'English / Portuguese', 'Dolby Atmos', 370, 530, 830, 45),

    // === TODAY — 7. Nova Cinemas ===
    mkShow('shw_nc1_morn', 'mov_telugu_baahubali_1', 'tht_nova_cinemas', 'scr_nc_1', 'Nova Prime Hall 1', today, '09:00', 159, 15, 'Telugu', 'Dolby Atmos', 180, 270, 440, 22),
    mkShow('shw_nc1_mat', 'mov_telugu_pushpa_1', 'tht_nova_cinemas', 'scr_nc_1', 'Nova Prime Hall 1', today, '12:45', 179, 15, 'Telugu', 'Dolby Atmos', 190, 285, 460, 23),
    mkShow('shw_nc1_aft', 'mov_hindi_3_idiots', 'tht_nova_cinemas', 'scr_nc_1', 'Nova Prime Hall 1', today, '17:00', 170, 15, 'Hindi', 'Dolby Atmos', 195, 290, 465, 24),
    mkShow('shw_nc1_ngt', 'mov_hindi_dangal', 'tht_nova_cinemas', 'scr_nc_1', 'Nova Prime Hall 1', today, '21:00', 161, 15, 'Hindi', 'Dolby Atmos', 195, 290, 465, 24),

    mkShow('shw_nc2_morn', 'mov_telugu_arya', 'tht_nova_cinemas', 'scr_nc_2', 'Classic Arch Screen 2', today, '10:00', 150, 12, 'Telugu', '4K Laser', 180, 265, 435, 22),
    mkShow('shw_nc2_mat', 'mov_telugu_arya_2', 'tht_nova_cinemas', 'scr_nc_2', 'Classic Arch Screen 2', today, '13:45', 155, 12, 'Telugu', '4K Laser', 185, 275, 445, 22),
    mkShow('shw_nc2_eve', 'mov_telugu_magadheera', 'tht_nova_cinemas', 'scr_nc_2', 'Classic Arch Screen 2', today, '18:00', 166, 14, 'Telugu', '4K Laser', 200, 295, 470, 24),

    mkShow('shw_nc3_morn', 'mov_telugu_hi_nanna', 'tht_nova_cinemas', 'scr_nc_3', 'Matinee Hall 3', today, '11:30', 155, 12, 'Telugu', '2D Digital', 180, 270, 440, 22),
    mkShow('shw_nc3_aft', 'mov_telugu_baahubali_1', 'tht_nova_cinemas', 'scr_nc_3', 'Matinee Hall 3', today, '16:00', 159, 15, 'Telugu', '2D Digital', 190, 280, 455, 22),

    // === TODAY — 8. Infinity Screens ===
    mkShow('shw_is1_morn', 'mov_eclipse_meridian', 'tht_infinity_screens', 'scr_is_1', 'Infinity Horizon IMAX 1', today, '09:30', 148, 12, 'English', 'IMAX Laser 3D', 250, 360, 580, 30),
    mkShow('shw_is1_mat', 'mov_telugu_pushpa_2', 'tht_infinity_screens', 'scr_is_1', 'Infinity Horizon IMAX 1', today, '13:00', 200, 15, 'Telugu', 'IMAX Laser 3D', 260, 380, 600, 30),
    mkShow('shw_3', 'mov_eclipse_meridian', 'tht_infinity_screens', 'scr_is_1', 'Infinity Horizon IMAX 1', today, '19:45', 148, 12, 'English', 'IMAX Laser 3D', 280, 400, 620, 32),
    mkShow('shw_is1_ngt', 'mov_telugu_salaar', 'tht_infinity_screens', 'scr_is_1', 'Infinity Horizon IMAX 1', today, '22:45', 175, 15, 'Telugu', 'IMAX Laser 3D', 270, 390, 610, 32),

    mkShow('shw_is2_morn', 'mov_telugu_baahubali_1', 'tht_infinity_screens', 'scr_is_2', 'Prism Atmos Hall 2', today, '10:15', 159, 15, 'Telugu', 'Dolby Atmos', 235, 345, 560, 29),
    mkShow('shw_is2_mat', 'mov_solaris_protocol', 'tht_infinity_screens', 'scr_is_2', 'Prism Atmos Hall 2', today, '14:15', 141, 10, 'Japanese / English', 'Dolby Atmos', 240, 355, 575, 29),
    mkShow('shw_is2_eve', 'mov_tamil_vikram', 'tht_infinity_screens', 'scr_is_2', 'Prism Atmos Hall 2', today, '18:15', 175, 12, 'Tamil', 'Dolby Atmos', 255, 375, 595, 30),

    mkShow('shw_is3_morn', 'mov_kannada_kantara', 'tht_infinity_screens', 'scr_is_3', 'Quantum Laser 3', today, '11:00', 148, 15, 'Kannada', '4K Laser', 225, 330, 540, 28),
    mkShow('shw_is3_aft', 'mov_malayalam_manjummel', 'tht_infinity_screens', 'scr_is_3', 'Quantum Laser 3', today, '15:00', 135, 12, 'Malayalam', '4K Laser', 230, 340, 550, 28),
    mkShow('shw_is3_eve', 'mov_telugu_eega', 'tht_infinity_screens', 'scr_is_3', 'Quantum Laser 3', today, '19:00', 145, 12, 'Telugu', '4K Laser', 235, 345, 560, 28),

    mkShow('shw_is4_mat', 'mov_glass_sea', 'tht_infinity_screens', 'scr_is_4', 'Spectrum Suite 4', today, '12:15', 152, 12, 'English', 'Dolby Vision', 240, 355, 575, 30),
    mkShow('shw_is5_aft', 'mov_telugu_salaar', 'tht_infinity_screens', 'scr_is_5', 'Apex Pod 5', today, '17:45', 175, 15, 'Telugu', '2D Plush', 245, 360, 580, 28),

    // === TOMORROW — Highlights Across Distinct Theatres ===
    mkShow('shw_tom_cg1_1', 'mov_telugu_baahubali_2', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', tomorrow, '09:15', 167, 15, 'Telugu', 'IMAX Laser 3D', 300, 420, 670, 38),
    mkShow('shw_tom_cg1_2', 'mov_eclipse_meridian', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', tomorrow, '12:45', 148, 15, 'English', 'IMAX Laser 3D', 310, 440, 690, 38),
    mkShow('shw_7', 'mov_obsidian_citadel', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', tomorrow, '19:00', 162, 15, 'English', 'IMAX Laser 3D', 320, 460, 720, 38),
    mkShow('shw_tel_devara_1', 'mov_telugu_devara', 'tht_cinegalaxy', 'scr_cg_2', 'Atmos Nebula Hall 2', tomorrow, '21:15', 177, 15, 'Telugu', 'Dolby Atmos', 310, 440, 680, 36),

    mkShow('shw_tel_bb2_1', 'mov_telugu_baahubali_2', 'tht_royal_screens', 'scr_rs_1', 'Maharaja Dolby Vision 1', tomorrow, '18:00', 167, 15, 'Telugu', 'Dolby Vision', 280, 410, 650, 34),
    mkShow('shw_kannada_kantara_1', 'mov_kannada_kantara', 'tht_royal_screens', 'scr_rs_2', 'Regal Velvet Hall 2', tomorrow, '19:00', 148, 15, 'Kannada', 'Dolby Atmos', 270, 400, 630, 32),

    mkShow('shw_tel_hinanna_1', 'mov_telugu_hi_nanna', 'tht_purple_cinema', 'scr_pc_2', 'Indie Noir Studio 2', tomorrow, '16:30', 155, 12, 'Telugu', '2D Plush', 200, 295, 480, 22),
    mkShow('shw_tom_pc1_2', 'mov_telugu_arya_2', 'tht_purple_cinema', 'scr_pc_1', 'Violet Laser Hall 1', tomorrow, '19:45', 155, 12, 'Telugu', '4K Laser', 210, 310, 500, 24),

    mkShow('shw_tel_bb2_2', 'mov_telugu_baahubali_2', 'tht_grand_arena', 'scr_ga_1', 'Arena Megaplex XL 1', tomorrow, '19:15', 167, 15, 'Telugu', 'Dolby Atmos', 240, 350, 580, 29),
    mkShow('shw_tom_ga2_1', 'mov_eclipse_meridian', 'tht_grand_arena', 'scr_ga_2', 'Titan Laser Screen 2', tomorrow, '15:30', 148, 15, 'English', '4K Laser', 240, 350, 570, 29),

    mkShow('shw_tom_sv1_1', 'mov_telugu_rrr', 'tht_starview', 'scr_sv_1', 'Starlight Main 1', tomorrow, '10:00', 187, 15, 'Telugu', '4K Laser', 165, 245, 405, 18),
    mkShow('shw_tel_salaar_1', 'mov_telugu_salaar', 'tht_starview', 'scr_sv_1', 'Starlight Main 1', tomorrow, '22:00', 175, 15, 'Telugu', '4K Laser', 185, 270, 430, 20),

    mkShow('shw_tom_lp1_1', 'mov_eclipse_meridian', 'tht_luxe_palace', 'scr_lp_1', 'Chandelier Gold 1', tomorrow, '19:00', 148, 15, 'English', 'Dolby Vision', 390, 560, 860, 45),
    mkShow('shw_tom_nc1_1', 'mov_hindi_3_idiots', 'tht_nova_cinemas', 'scr_nc_1', 'Nova Prime Hall 1', tomorrow, '16:15', 170, 15, 'Hindi', 'Dolby Atmos', 190, 285, 460, 23),
    mkShow('shw_tom_is1_1', 'mov_telugu_salaar', 'tht_infinity_screens', 'scr_is_1', 'Infinity Horizon IMAX 1', tomorrow, '18:30', 175, 15, 'Telugu', 'IMAX Laser 3D', 275, 395, 615, 32),

    // === DAY AFTER TOMORROW — Highlights ===
    mkShow('shw_day3_cg1_1', 'mov_telugu_rrr', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', dayAfter, '12:30', 187, 15, 'Telugu', 'IMAX Laser 3D', 300, 430, 690, 38),
    mkShow('shw_day3_cg1_2', 'mov_eclipse_meridian', 'tht_cinegalaxy', 'scr_cg_1', 'Galaxy IMAX Laser 1', dayAfter, '18:30', 148, 15, 'English', 'IMAX Laser 3D', 320, 460, 720, 38),
    mkShow('shw_day3_rs2_1', 'mov_hindi_dangal', 'tht_royal_screens', 'scr_rs_2', 'Regal Velvet Hall 2', dayAfter, '16:45', 161, 15, 'Hindi', 'Dolby Atmos', 260, 385, 610, 32),
    mkShow('shw_day3_pc3_1', 'mov_hindi_znmd', 'tht_purple_cinema', 'scr_pc_3', "Director's Screening Room 3", dayAfter, '15:15', 155, 15, 'Hindi', 'Dolby Atmos', 220, 320, 520, 26),
    mkShow('shw_day3_ga2_1', 'mov_eclipse_meridian', 'tht_grand_arena', 'scr_ga_2', 'Titan Laser Screen 2', dayAfter, '17:00', 148, 15, 'English', '4K Laser', 250, 365, 595, 30),
    mkShow('shw_day3_sv1_1', 'mov_telugu_pushpa_1', 'tht_starview', 'scr_sv_1', 'Starlight Main 1', dayAfter, '14:00', 179, 15, 'Telugu', '4K Laser', 170, 250, 410, 18),
    mkShow('shw_day3_lp1_1', 'mov_obsidian_citadel', 'tht_luxe_palace', 'scr_lp_1', 'Chandelier Gold 1', dayAfter, '20:00', 162, 15, 'English', 'Dolby Vision', 390, 560, 860, 45),
    mkShow('shw_day3_nc2_1', 'mov_telugu_magadheera', 'tht_nova_cinemas', 'scr_nc_2', 'Classic Arch Screen 2', dayAfter, '18:00', 166, 14, 'Telugu', '4K Laser', 195, 290, 465, 24),
    mkShow('shw_day3_is2_1', 'mov_tamil_vikram', 'tht_infinity_screens', 'scr_is_2', 'Prism Atmos Hall 2', dayAfter, '19:30', 175, 12, 'Tamil', 'Dolby Atmos', 255, 375, 595, 30),
  ];

  const seatInventory: Record<string, SeatInventoryRecord> = {
    'tht_cinegalaxy::scr_cg_1::C4': {
      key: 'tht_cinegalaxy::scr_cg_1::C4',
      theatreId: 'tht_cinegalaxy',
      screenId: 'scr_cg_1',
      seatId: 'C4',
      condition: 'Needs Cleaning',
      maintenanceNote: 'Cup holder spill reported after morning screening',
      updatedAt: new Date(Date.now() - 3600000).toISOString(),
    },
    'tht_cinegalaxy::scr_cg_1::E8': {
      key: 'tht_cinegalaxy::scr_cg_1::E8',
      theatreId: 'tht_cinegalaxy',
      screenId: 'scr_cg_1',
      seatId: 'E8',
      condition: 'Damaged',
      maintenanceNote: 'Recliner actuator awaiting replacement part',
      updatedAt: new Date(Date.now() - 7200000).toISOString(),
    },
    'tht_infinity_screens::scr_is_1::B5': {
      key: 'tht_infinity_screens::scr_is_1::B5',
      theatreId: 'tht_infinity_screens',
      screenId: 'scr_is_1',
      seatId: 'B5',
      condition: 'Unavailable',
      maintenanceNote: 'Acoustic sensor calibration bay',
      updatedAt: new Date(Date.now() - 10800000).toISOString(),
    },
  };

  const b1Id = 'BKG-2026-8412';
  const b2Id = 'BKG-2026-8499';
  const b3Id = 'BKG-2026-8105';

  const bookings: Booking[] = [
    {
      id: b1Id,
      userId: 'usr_demo_customer',
      userName: 'Alex Mercer',
      userEmail: 'alex.demo@moviemagic.local',
      showtimeId: 'shw_1',
      movieId: 'mov_eclipse_meridian',
      movieTitle: 'Eclipse of Meridian',
      theatreId: 'tht_cinegalaxy',
      theatreName: 'CineGalaxy Multiplex (Demo Theatre)',
      screenName: 'Galaxy IMAX Laser 1',
      date: today,
      startTime: '18:30',
      durationMin: 148,
      intervalMin: 15,
      seats: ['D5', 'D6'],
      seatSubtotal: 640,
      bookingFee: 76,
      taxAmount: 128.88,
      totalAmount: 844.88,
      paymentMode: 'demo',
      paymentStatus: 'demo_paid',
      bookingStatus: 'confirmed',
      qrToken: signQrToken('MM-TKT', b1Id),
      statusHistory: [
        {
          status: 'confirmed',
          timestamp: new Date(Date.now() - 5400000).toISOString(),
          note: 'Demo booking confirmed & digital QR issued',
        },
      ],
      isDemo: true,
      createdAt: new Date(Date.now() - 5400000).toISOString(),
    },
    {
      id: b2Id,
      userId: 'usr_demo_customer',
      userName: 'Alex Mercer',
      userEmail: 'alex.demo@moviemagic.local',
      showtimeId: 'shw_tel_rrr_1',
      movieId: 'mov_telugu_rrr',
      movieTitle: 'RRR',
      theatreId: 'tht_cinegalaxy',
      theatreName: 'CineGalaxy Multiplex (Demo Theatre)',
      screenName: 'Galaxy IMAX Laser 1',
      date: today,
      startTime: '12:30',
      durationMin: 187,
      intervalMin: 15,
      seats: ['H4', 'H5'],
      seatSubtotal: 1380,
      bookingFee: 76,
      taxAmount: 262.08,
      totalAmount: 1718.08,
      paymentMode: 'demo',
      paymentStatus: 'demo_paid',
      bookingStatus: 'confirmed',
      qrToken: signQrToken('MM-TKT', b2Id),
      statusHistory: [
        {
          status: 'confirmed',
          timestamp: new Date(Date.now() - 86400000).toISOString(),
          note: 'Demo booking confirmed & digital QR issued',
        },
      ],
      isDemo: true,
      createdAt: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: b3Id,
      userId: 'usr_demo_customer',
      userName: 'Alex Mercer',
      userEmail: 'alex.demo@moviemagic.local',
      showtimeId: 'shw_3',
      movieId: 'mov_eclipse_meridian',
      movieTitle: 'Eclipse of Meridian',
      theatreId: 'tht_infinity_screens',
      theatreName: 'Infinity Screens (Demo Theatre)',
      screenName: 'Infinity Horizon IMAX 1',
      date: today,
      startTime: '19:45',
      durationMin: 148,
      intervalMin: 12,
      seats: ['E4'],
      seatSubtotal: 400,
      bookingFee: 32,
      taxAmount: 77.76,
      totalAmount: 509.76,
      paymentMode: 'demo',
      paymentStatus: 'refund_pending',
      bookingStatus: 'cancelled',
      qrToken: signQrToken('MM-TKT', b3Id),
      statusHistory: [
        {
          status: 'confirmed',
          timestamp: new Date(Date.now() - 172800000).toISOString(),
          note: 'Demo booking confirmed',
        },
        {
          status: 'cancelled',
          timestamp: new Date(Date.now() - 43200000).toISOString(),
          note: 'Cancelled by guest — Demo refund pending',
        },
      ],
      isDemo: true,
      createdAt: new Date(Date.now() - 172800000).toISOString(),
    },
  ];

  // --- COMPLETE ACCURATELY MAPPED SNACKS + REALISTIC CINEMA COMBOS (INR ₹) ---
  const snacks: SnackItem[] = [
    {
      id: 'snk_classic_popcorn',
      name: 'Classic Popcorn',
      description: 'Freshly popped golden cinema kernels finished with warm salted butter.',
      category: 'Popcorn',
      price: 180,
      prepTimeMin: 3,
      calories: 440,
      imageUrl: '/src/assets/images/snack_classic_popcorn_1797262597667.jpg',
      available: true,
      accentColor: '#D8B56A',
      isDemo: true,
    },
    {
      id: 'snk_cheese_popcorn',
      name: 'Cheese Popcorn',
      description: 'Crisp gourmet kernels tumbled in aged white & sharp cheddar cheese dust.',
      category: 'Popcorn',
      price: 220,
      prepTimeMin: 4,
      calories: 490,
      imageUrl: 'svg:cheese_popcorn',
      available: true,
      accentColor: '#F59E0B',
      isDemo: true,
    },
    {
      id: 'snk_caramel_popcorn',
      name: 'Caramel Popcorn',
      description: 'Kettle-glazed heirloom corn coated in rich burnt-butter sea salt caramel.',
      category: 'Popcorn',
      price: 240,
      prepTimeMin: 4,
      calories: 530,
      imageUrl: 'svg:caramel_popcorn',
      available: true,
      accentColor: '#D8B56A',
      isDemo: true,
    },
    {
      id: 'snk_coca_cola',
      name: 'Coca-Cola / Cold Drink',
      description: 'Ice-cold classic sparkling cola served over crystal ice with chilled condensation.',
      category: 'Cold Drinks',
      price: 130,
      prepTimeMin: 2,
      calories: 140,
      imageUrl: '/src/assets/images/snack_cold_drinks_1797262599096.jpg',
      available: true,
      accentColor: '#EF4444',
      drinkSizes: [
        { label: 'Regular (350ml)', priceDelta: 0 },
        { label: 'Large (550ml)', priceDelta: 50 },
      ],
      isDemo: true,
    },
    {
      id: 'snk_sprite',
      name: 'Sprite',
      description: 'Crisp, caffeine-free lemon-lime sparkling refresher served chilled with lime zest.',
      category: 'Cold Drinks',
      price: 130,
      prepTimeMin: 2,
      calories: 135,
      imageUrl: 'svg:sprite_drink',
      available: true,
      accentColor: '#22C55E',
      drinkSizes: [
        { label: 'Regular (350ml)', priceDelta: 0 },
        { label: 'Large (550ml)', priceDelta: 50 },
      ],
      isDemo: true,
    },
    {
      id: 'snk_french_fries',
      name: 'French Fries',
      description: 'Golden double-fried shoestring potatoes tossed in flaky sea salt with herb dip.',
      category: 'Snacks',
      price: 170,
      prepTimeMin: 6,
      calories: 380,
      imageUrl: '/src/assets/images/snack_french_fries_1797262598307.jpg',
      available: true,
      accentColor: '#F59E0B',
      isDemo: true,
    },
    {
      id: 'snk_veg_burger',
      name: 'Veg Burger',
      description: 'Crispy spiced vegetable patty with melted cheddar, crisp lettuce, tomato, and truffle mayo on brioche.',
      category: 'Snacks',
      price: 240,
      prepTimeMin: 8,
      calories: 560,
      imageUrl: '/src/assets/images/snack_veg_burger_1797262597779.jpg',
      available: true,
      accentColor: '#22C55E',
      isDemo: true,
    },
    {
      id: 'snk_pizza',
      name: 'Pizza',
      description: 'Wood-fired artisan margherita cinema flatbread with mozzarella, San Marzano tomato, and fresh basil.',
      category: 'Snacks',
      price: 340,
      prepTimeMin: 10,
      calories: 720,
      imageUrl: '/src/assets/images/snack_artisan_pizza_1797262599263.jpg',
      available: true,
      accentColor: '#EF4444',
      isDemo: true,
    },
    {
      id: 'snk_nachos',
      name: 'Nachos',
      description: 'Crunchy tortilla chips layered with warm cheddar queso, sliced jalapeños, salsa, and crema.',
      category: 'Snacks',
      price: 230,
      prepTimeMin: 5,
      calories: 590,
      imageUrl: '/src/assets/images/snack_loaded_nachos_1797262599225.jpg',
      available: true,
      accentColor: '#F59E0B',
      isDemo: true,
    },
    {
      id: 'snk_chocolate',
      name: 'Chocolate',
      description: '72% artisan dark chocolate squares & sea-salt caramel truffles crafted for theatre snacking.',
      category: 'Desserts',
      price: 160,
      prepTimeMin: 2,
      calories: 320,
      imageUrl: 'svg:dark_chocolate',
      available: true,
      accentColor: '#B56CFF',
      isDemo: true,
    },

    // --- REALISTIC CINEMA COMBO MEALS ---
    {
      id: 'cmb_popcorn_drink',
      name: 'Popcorn + Cold Drink Combo',
      description: 'Classic buttered popcorn paired with your choice of ice-cold Coca-Cola or Sprite.',
      category: 'Combo Meals',
      price: 259,
      prepTimeMin: 4,
      calories: 580,
      imageUrl: '/src/assets/images/snacks_cinema_gourmet_1797261460841.jpg',
      available: true,
      accentColor: '#D8B56A',
      isCombo: true,
      comboItems: [
        { snackId: 'snk_classic_popcorn', name: 'Classic Popcorn', quantity: 1, unitPrice: 180 },
        { snackId: 'snk_coca_cola', name: 'Cold Drink (Coca-Cola / Sprite)', quantity: 1, unitPrice: 130 },
      ],
      individualTotal: 310,
      savingsAmount: 51,
      drinkVariants: ['Coca-Cola / Cold Drink', 'Sprite'],
      drinkSizes: [
        { label: 'Regular (350ml)', priceDelta: 0 },
        { label: 'Large (550ml)', priceDelta: 50 },
      ],
      isDemo: true,
    },
    {
      id: 'cmb_fries_drink',
      name: 'French Fries + Cold Drink Combo',
      description: 'Crispy salted French fries with herb dip and a chilled Coca-Cola or Sprite.',
      category: 'Combo Meals',
      price: 249,
      prepTimeMin: 6,
      calories: 520,
      imageUrl: 'svg:combo_fries_drink',
      available: true,
      accentColor: '#F59E0B',
      isCombo: true,
      comboItems: [
        { snackId: 'snk_french_fries', name: 'French Fries', quantity: 1, unitPrice: 170 },
        { snackId: 'snk_coca_cola', name: 'Cold Drink (Coca-Cola / Sprite)', quantity: 1, unitPrice: 130 },
      ],
      individualTotal: 300,
      savingsAmount: 51,
      drinkVariants: ['Coca-Cola / Cold Drink', 'Sprite'],
      drinkSizes: [
        { label: 'Regular (350ml)', priceDelta: 0 },
        { label: 'Large (550ml)', priceDelta: 50 },
      ],
      isDemo: true,
    },
    {
      id: 'cmb_popcorn_fries_drink',
      name: 'Popcorn + Fries + Cold Drink Trio',
      description: 'The complete solo cinema trio: Classic Popcorn, golden French Fries, and a chilled Cold Drink.',
      category: 'Combo Meals',
      price: 399,
      prepTimeMin: 6,
      calories: 960,
      imageUrl: 'svg:combo_trio',
      available: true,
      accentColor: '#8B5CF6',
      isCombo: true,
      comboItems: [
        { snackId: 'snk_classic_popcorn', name: 'Classic Popcorn', quantity: 1, unitPrice: 180 },
        { snackId: 'snk_french_fries', name: 'French Fries', quantity: 1, unitPrice: 170 },
        { snackId: 'snk_coca_cola', name: 'Cold Drink (Coca-Cola / Sprite)', quantity: 1, unitPrice: 130 },
      ],
      individualTotal: 480,
      savingsAmount: 81,
      drinkVariants: ['Coca-Cola / Cold Drink', 'Sprite'],
      drinkSizes: [
        { label: 'Regular (350ml)', priceDelta: 0 },
        { label: 'Large (550ml)', priceDelta: 50 },
      ],
      isDemo: true,
    },
    {
      id: 'cmb_burger_fries_drink',
      name: 'Burger + Fries + Cold Drink Meal',
      description: 'Gourmet crispy Veg Burger served with sea-salt French Fries and a chilled Cold Drink.',
      category: 'Combo Meals',
      price: 449,
      prepTimeMin: 9,
      calories: 1080,
      imageUrl: 'svg:combo_burger_meal',
      available: true,
      accentColor: '#22C55E',
      isCombo: true,
      comboItems: [
        { snackId: 'snk_veg_burger', name: 'Veg Burger', quantity: 1, unitPrice: 240 },
        { snackId: 'snk_french_fries', name: 'French Fries', quantity: 1, unitPrice: 170 },
        { snackId: 'snk_coca_cola', name: 'Cold Drink (Coca-Cola / Sprite)', quantity: 1, unitPrice: 130 },
      ],
      individualTotal: 540,
      savingsAmount: 91,
      drinkVariants: ['Coca-Cola / Cold Drink', 'Sprite'],
      drinkSizes: [
        { label: 'Regular (350ml)', priceDelta: 0 },
        { label: 'Large (550ml)', priceDelta: 50 },
      ],
      isDemo: true,
    },
    {
      id: 'cmb_family_feast',
      name: 'Family Cinema Combo',
      description: 'Built for 4 guests: 2× Classic Popcorn, 1× Caramel Popcorn, 4× Cold Drinks, 1× Nachos, and 1× French Fries.',
      category: 'Combo Meals',
      price: 1299,
      prepTimeMin: 10,
      calories: 3250,
      imageUrl: 'svg:combo_family',
      available: true,
      accentColor: '#D8B56A',
      isCombo: true,
      comboItems: [
        { snackId: 'snk_classic_popcorn', name: 'Classic Popcorn', quantity: 2, unitPrice: 180 },
        { snackId: 'snk_caramel_popcorn', name: 'Caramel Popcorn', quantity: 1, unitPrice: 240 },
        { snackId: 'snk_coca_cola', name: 'Cold Drinks (Coca-Cola / Sprite)', quantity: 4, unitPrice: 130 },
        { snackId: 'snk_nachos', name: 'Nachos', quantity: 1, unitPrice: 230 },
        { snackId: 'snk_french_fries', name: 'French Fries', quantity: 1, unitPrice: 170 },
      ],
      individualTotal: 1520,
      savingsAmount: 221,
      drinkVariants: ['Coca-Cola / Cold Drink', 'Sprite', 'Mixed (2 Cola + 2 Sprite)'],
      drinkSizes: [
        { label: 'Regular (350ml)', priceDelta: 0 },
        { label: 'Large (550ml)', priceDelta: 150 },
      ],
      isDemo: true,
    },
  ];

  const ord1Id = 'SNK-2026-3041';
  const ord2Id = 'SNK-2026-3048';

  const snackOrders: SnackOrder[] = [
    {
      id: ord1Id,
      userId: 'usr_demo_customer',
      userName: 'Alex Mercer',
      bookingId: b1Id,
      theatreId: 'tht_cinegalaxy',
      theatreName: 'CineGalaxy Multiplex (Demo Theatre)',
      screenName: 'Galaxy IMAX Laser 1',
      seats: ['D5', 'D6'],
      items: [
        {
          snackId: 'cmb_popcorn_fries_drink',
          name: 'Popcorn + Fries + Cold Drink Trio',
          quantity: 1,
          unitPrice: 399,
          isCombo: true,
          drinkVariant: 'Coca-Cola / Cold Drink',
          drinkSize: 'Regular (350ml)',
          includedBreakdown: [
            { name: 'Classic Popcorn', quantity: 1 },
            { name: 'French Fries', quantity: 1 },
            { name: 'Cold Drink (Coca-Cola / Sprite)', quantity: 1 },
          ],
        },
        { snackId: 'snk_chocolate', name: 'Chocolate', quantity: 1, unitPrice: 160 },
      ],
      totalAmount: 559,
      stage: 'preparing',
      stageTimestamps: {
        order_placed: new Date(Date.now() - 480000).toISOString(),
        order_accepted: new Date(Date.now() - 360000).toISOString(),
        preparing: new Date(Date.now() - 180000).toISOString(),
      },
      estimatedPrepMin: 8,
      estimatedDeliveryAt: new Date(Date.now() + 420000).toISOString(),
      assignedStaffName: 'Maya Lin',
      snackQrToken: signQrToken('MM-SNK', ord1Id),
      notes: 'Extra napkins please',
      isDemo: true,
      createdAt: new Date(Date.now() - 480000).toISOString(),
    },
    {
      id: ord2Id,
      userId: 'usr_demo_customer',
      userName: 'Alex Mercer',
      bookingId: b2Id,
      theatreId: 'tht_cinegalaxy',
      theatreName: 'CineGalaxy Multiplex (Demo Theatre)',
      screenName: 'Galaxy IMAX Laser 1',
      seats: ['H4', 'H5'],
      items: [
        {
          snackId: 'cmb_burger_fries_drink',
          name: 'Burger + Fries + Cold Drink Meal',
          quantity: 1,
          unitPrice: 449,
          isCombo: true,
          drinkVariant: 'Sprite',
          drinkSize: 'Regular (350ml)',
          includedBreakdown: [
            { name: 'Veg Burger', quantity: 1 },
            { name: 'French Fries', quantity: 1 },
            { name: 'Cold Drink (Coca-Cola / Sprite)', quantity: 1 },
          ],
        },
      ],
      totalAmount: 449,
      stage: 'order_placed',
      stageTimestamps: {
        order_placed: new Date(Date.now() - 90000).toISOString(),
      },
      estimatedPrepMin: 11,
      estimatedDeliveryAt: new Date(Date.now() + 600000).toISOString(),
      snackQrToken: signQrToken('MM-SNK', ord2Id),
      isDemo: true,
      createdAt: new Date(Date.now() - 90000).toISOString(),
    },
  ];

  const notifications: NotificationRecord[] = [
    {
      id: 'ntf_1',
      userId: 'usr_demo_customer',
      type: 'booking',
      title: 'Demo Booking Confirmed — Eclipse of Meridian',
      message: `Seats D5, D6 reserved at CineGalaxy Multiplex for ${today} at 18:30.`,
      read: false,
      channels: { inApp: 'delivered', email: 'demo_simulated', sms: 'demo_simulated' },
      createdAt: new Date(Date.now() - 5400000).toISOString(),
    },
    {
      id: 'ntf_2',
      userId: 'usr_demo_customer',
      type: 'snack',
      title: 'Snack Order Preparing — SNK-2026-3041',
      message: 'Maya Lin is preparing your Popcorn + Fries + Cold Drink Trio for Seats D5, D6.',
      read: false,
      channels: { inApp: 'delivered', email: 'demo_simulated', sms: 'demo_simulated' },
      createdAt: new Date(Date.now() - 180000).toISOString(),
    },
    {
      id: 'ntf_3',
      userId: 'usr_demo_customer',
      type: 'cancellation',
      title: 'Booking Cancelled — Refund Pending (Demo)',
      message: 'Booking BKG-2026-8105 was cancelled. Demo refund status is marked as pending.',
      read: true,
      channels: { inApp: 'delivered', email: 'demo_simulated', sms: 'demo_simulated' },
      createdAt: new Date(Date.now() - 43200000).toISOString(),
    },
  ];

  const accessibilityRequests: AccessibilityRequest[] = [
    {
      id: 'acc_1',
      userId: 'usr_demo_customer',
      userName: 'Alex Mercer',
      theatreId: 'tht_cinegalaxy',
      theatreName: 'CineGalaxy Multiplex (Demo Theatre)',
      bookingId: b1Id,
      requestType: 'assistive_listening',
      details: 'Closed-caption glasses ready at concierge desk 15 mins prior to show.',
      status: 'assigned',
      createdAt: new Date(Date.now() - 3200000).toISOString(),
    },
  ];

  const maintenanceReports: SeatMaintenanceReport[] = [
    {
      id: 'mnt_1',
      theatreId: 'tht_cinegalaxy',
      theatreName: 'CineGalaxy Multiplex (Demo Theatre)',
      screenId: 'scr_cg_1',
      screenName: 'Galaxy IMAX Laser 1',
      seatId: 'E8',
      condition: 'Damaged',
      note: 'Recliner actuator awaiting replacement part',
      reportedBy: 'Maya Lin (Theatre Staff)',
      reportedAt: new Date(Date.now() - 7200000).toISOString(),
      resolved: false,
    },
    {
      id: 'mnt_2',
      theatreId: 'tht_cinegalaxy',
      theatreName: 'CineGalaxy Multiplex (Demo Theatre)',
      screenId: 'scr_cg_1',
      screenName: 'Galaxy IMAX Laser 1',
      seatId: 'C4',
      condition: 'Needs Cleaning',
      note: 'Cup holder spill reported after matinee',
      reportedBy: 'Maya Lin (Theatre Staff)',
      reportedAt: new Date(Date.now() - 3600000).toISOString(),
      resolved: false,
    },
  ];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    sessionConfigs: DEFAULT_SHOW_SESSIONS,
    users,
    movies,
    theatres,
    showtimes,
    seatLocks: [],
    seatInventory,
    bookings,
    snacks,
    snackOrders,
    notifications,
    accessibilityRequests,
    maintenanceReports,
  };
}

let cachedStore: StoreState | null = null;

function mergeUpgradedDemoCatalogue(existing: StoreState): StoreState {
  const fresh = createDemoDataset();
  const prodMovies = existing.movies.filter((m) => !m.isDemo);
  const prodTheatres = existing.theatres.filter((t) => !t.isDemo);
  const prodShowtimes = existing.showtimes.filter((s) => !s.isDemo);
  const prodSnacks = existing.snacks.filter((s) => !s.isDemo);
  const prodUsers = existing.users.filter((u) => !u.isDemo);
  const prodBookings = existing.bookings.filter((b) => !b.isDemo);
  const prodOrders = existing.snackOrders.filter((o) => !o.isDemo);
  const needsTheatreRefresh = (existing.schemaVersion || 1) < 6;

  return {
    ...existing,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    sessionConfigs:
      existing.sessionConfigs && existing.sessionConfigs.length > 0
        ? existing.sessionConfigs
        : fresh.sessionConfigs,
    users: [...fresh.users, ...prodUsers],
    movies: [...fresh.movies, ...prodMovies],
    theatres: [...fresh.theatres, ...prodTheatres],
    showtimes: [...fresh.showtimes, ...prodShowtimes],
    seatInventory: needsTheatreRefresh ? fresh.seatInventory : existing.seatInventory,
    snacks: [...fresh.snacks, ...prodSnacks],
    bookings: [...fresh.bookings, ...prodBookings],
    snackOrders: [...fresh.snackOrders, ...prodOrders],
    notifications: needsTheatreRefresh || existing.notifications.length === 0 ? fresh.notifications : existing.notifications,
    accessibilityRequests:
      needsTheatreRefresh || existing.accessibilityRequests.length === 0
        ? fresh.accessibilityRequests
        : existing.accessibilityRequests,
    maintenanceReports:
      needsTheatreRefresh || existing.maintenanceReports.length === 0
        ? fresh.maintenanceReports
        : existing.maintenanceReports,
  };
}

function ensureStoreLoaded(): StoreState {
  if (cachedStore) return cachedStore;
  fs.mkdirSync(DATA_DIR, { recursive: true });

  // 1. Primary local SQLite database
  if (hasSqliteSeededData()) {
    try {
      const loaded = loadStateFromSqlite();
      if ((loaded.schemaVersion || 1) < CURRENT_SCHEMA_VERSION) {
        cachedStore = mergeUpgradedDemoCatalogue(loaded);
        persistStore(cachedStore);
        addLog('info', 'sqlite', 'Upgraded SQLite database schema to v6 (8 Distinct Demo Theatres & Dynamic Seat Layouts).');
      } else {
        cachedStore = loaded;
      }
      pruneExpiredLocks(cachedStore);
      return cachedStore;
    } catch (err) {
      addLog('warn', 'sqlite', `SQLite read warning: ${(err as Error).message}`);
    }
  }

  // 2. Migrate from legacy store.json into SQLite if present
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreState;
      cachedStore = mergeUpgradedDemoCatalogue(parsed);
      persistStore(cachedStore);
      addLog('info', 'sqlite', 'Migrated local JSON dataset into SQLite database (movie_magic.db).');
      pruneExpiredLocks(cachedStore);
      return cachedStore;
    } catch {
      addLog('warn', 'store', 'Legacy JSON store unreadable; seeding fresh SQLite database.');
    }
  }

  // 3. Initial safe seed into SQLite
  cachedStore = createDemoDataset();
  persistStore(cachedStore);
  addLog('info', 'sqlite', 'Seeded initial Movie Magic SQLite database (movie_magic.db).');
  return cachedStore;
}

export function pruneExpiredLocks(store: StoreState) {
  const now = Date.now();
  const before = store.seatLocks.length;
  store.seatLocks = store.seatLocks.filter((lock) => new Date(lock.lockedUntil).getTime() > now);
  if (store.seatLocks.length !== before) {
    persistStore(store);
  }
}

export function getStore(): StoreState {
  const store = ensureStoreLoaded();
  pruneExpiredLocks(store);
  return store;
}

export function persistStore(store: StoreState) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  saveStateToSqlite(store);
  cachedStore = store;
}

export function resetDemoDataOnly(): { preservedProductionCount: number } {
  const current = ensureStoreLoaded();
  const freshDemo = createDemoDataset();

  const prodUsers = current.users.filter((u) => !u.isDemo);
  const prodMovies = current.movies.filter((m) => !m.isDemo);
  const prodTheatres = current.theatres.filter((t) => !t.isDemo);
  const prodShowtimes = current.showtimes.filter((s) => !s.isDemo);
  const prodBookings = current.bookings.filter((b) => !b.isDemo);
  const prodSnacks = current.snacks.filter((s) => !s.isDemo);
  const prodOrders = current.snackOrders.filter((o) => !o.isDemo);

  const next: StoreState = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    sessionConfigs: current.sessionConfigs?.length ? current.sessionConfigs : freshDemo.sessionConfigs,
    users: [...freshDemo.users, ...prodUsers],
    movies: [...freshDemo.movies, ...prodMovies],
    theatres: [...freshDemo.theatres, ...prodTheatres],
    showtimes: [...freshDemo.showtimes, ...prodShowtimes],
    seatLocks: current.seatLocks.filter((l) => prodShowtimes.some((s) => s.id === l.showtimeId)),
    seatInventory: freshDemo.seatInventory,
    bookings: [...freshDemo.bookings, ...prodBookings],
    snacks: [...freshDemo.snacks, ...prodSnacks],
    snackOrders: [...freshDemo.snackOrders, ...prodOrders],
    notifications: freshDemo.notifications,
    accessibilityRequests: freshDemo.accessibilityRequests,
    maintenanceReports: freshDemo.maintenanceReports,
  };

  persistStore(next);
  const preservedProductionCount =
    prodUsers.length + prodMovies.length + prodTheatres.length + prodBookings.length + prodOrders.length;
  addLog('info', 'demo', `Demo dataset reset cleanly. Preserved ${preservedProductionCount} production records.`);
  return { preservedProductionCount };
}

export function sanitizeUser(user: StoredUser): UserProfile {
  const { passwordHash: _h, passwordSalt: _s, ...profile } = user;
  return profile;
}

export const SNACK_STAGE_SEQUENCE: SnackDeliveryStage[] = [
  'order_placed',
  'order_accepted',
  'preparing',
  'ready_for_delivery',
  'staff_delivering',
  'delivered',
];
