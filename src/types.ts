export type UserRole = 'customer' | 'staff' | 'admin';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  accessibilityNeed?: string;
  isDemo: boolean;
  createdAt: string;
}

export type MovieSection = 'trending' | 'now_showing' | 'coming_soon' | 'popular' | 'recommended' | 'telugu_demo';

export interface Movie {
  id: string;
  title: string;
  tagline: string;
  description: string;
  genres: string[];
  language: string;
  runtimeMin: number;
  releaseDate: string;
  releaseYear: number;
  rating: number | null;
  ratingSource?: string;
  ageRating: string;
  posterUrl: string;
  backdropUrl: string;
  trailerUrl: string;
  cast: string[];
  director: string;
  sections: MovieSection[];
  paletteAccent: string;
  isTeluguCollection?: boolean;
  isDemoCatalogue?: boolean;
  isDemo: boolean;
}

export interface TheatreFacility {
  id: string;
  name: string;
  category: 'exterior' | 'lobby' | 'auditorium' | 'screen' | 'seating' | 'parking' | 'washrooms' | 'food_court' | 'lifts' | 'wheelchair';
  description: string;
  accessible: boolean;
  imageUrl?: string;
  has360Panorama: boolean;
  panoramaNote: string;
}

export interface TheatreScreen {
  id: string;
  name: string;
  format: string;
  capacity: number;
}

export interface Theatre {
  id: string;
  name: string;
  shortName: string;
  district: string;
  address: string;
  city: string;
  coordinates: { lat: number; lng: number };
  imageUrl: string;
  auditoriumImageUrl: string;
  screens: TheatreScreen[];
  facilities: TheatreFacility[];
  accessibilityFeatures: string[];
  isDemo: boolean;
}

export type SeatTier = 'Standard' | 'Executive' | 'VIP Recliner' | 'Wheelchair';
export type SeatCondition = 'Clean' | 'Needs Cleaning' | 'Damaged' | 'Unavailable';
export type ShowSessionName = 'Morning' | 'Matinee' | 'Afternoon' | 'Evening' | 'Night';
export type ShowtimeBookingStatus = 'open' | 'paused' | 'cancelled';

export interface ShowSessionConfig {
  id: ShowSessionName;
  label: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface Showtime {
  id: string;
  movieId: string;
  theatreId: string;
  screenId: string;
  screenName: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm (24h)
  durationMin: number;
  intervalMin: number;
  language: string;
  format: string;
  pricing: Record<SeatTier, number>;
  bookingFeePerTicket: number;
  availableSeatsCount?: number;
  bookingStatus?: ShowtimeBookingStatus;
  sessionName?: ShowSessionName;
  isDemo: boolean;
}

export interface SeatStatusInfo {
  seatId: string;
  row: string;
  number: number;
  tier: SeatTier;
  accessible: boolean;
  condition: SeatCondition;
  bookingState: 'available' | 'locked' | 'booked' | 'maintenance';
  lockedByUserId?: string;
  lockedUntil?: string;
  lastUpdatedAt?: string;
  maintenanceNote?: string;
}

export interface BookingStatusHistoryEntry {
  status: string;
  timestamp: string;
  note: string;
}

export interface Booking {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  showtimeId: string;
  movieId: string;
  movieTitle: string;
  theatreId: string;
  theatreName: string;
  screenName: string;
  date: string;
  startTime: string;
  durationMin?: number;
  intervalMin?: number;
  seats: string[];
  seatSubtotal: number;
  bookingFee: number;
  taxAmount: number;
  totalAmount: number;
  paymentMode: 'demo' | 'stripe_test';
  paymentStatus: 'demo_paid' | 'stripe_paid' | 'refund_pending' | 'refunded';
  bookingStatus: 'confirmed' | 'checked_in' | 'cancelled';
  qrToken: string;
  qrVerifiedAt?: string;
  qrVerifiedBy?: string;
  statusHistory: BookingStatusHistoryEntry[];
  isDemo: boolean;
  createdAt: string;
}

export type SnackCategory = 'Popcorn' | 'Cold Drinks' | 'Snacks' | 'Desserts' | 'Combo Meals';

export interface ComboIncludedItem {
  snackId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface SnackItem {
  id: string;
  name: string;
  description: string;
  category: SnackCategory;
  price: number;
  prepTimeMin: number;
  calories: number;
  imageUrl: string;
  available: boolean;
  accentColor: string;
  isCombo?: boolean;
  comboItems?: ComboIncludedItem[];
  individualTotal?: number;
  savingsAmount?: number;
  drinkVariants?: string[];
  drinkSizes?: Array<{ label: string; priceDelta: number }>;
  isDemo: boolean;
}

export type SnackDeliveryStage =
  | 'order_placed'
  | 'order_accepted'
  | 'preparing'
  | 'ready_for_delivery'
  | 'staff_delivering'
  | 'delivered';

export interface SnackOrderItem {
  snackId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  isCombo?: boolean;
  drinkVariant?: string;
  drinkSize?: string;
  includedBreakdown?: Array<{ name: string; quantity: number }>;
}

export interface SnackOrder {
  id: string;
  userId: string;
  userName: string;
  bookingId: string;
  theatreId: string;
  theatreName: string;
  screenName: string;
  seats: string[];
  items: SnackOrderItem[];
  totalAmount: number;
  stage: SnackDeliveryStage;
  stageTimestamps: Partial<Record<SnackDeliveryStage, string>>;
  estimatedPrepMin: number;
  estimatedDeliveryAt: string;
  assignedStaffName?: string;
  snackQrToken: string;
  qrVerifiedAt?: string;
  qrVerifiedBy?: string;
  notes?: string;
  isDemo: boolean;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  type: 'booking' | 'cancellation' | 'snack' | 'delivery' | 'accessibility' | 'system';
  title: string;
  message: string;
  read: boolean;
  channels: {
    inApp: 'delivered';
    email: 'demo_simulated' | 'sent' | 'not_configured';
    sms: 'demo_simulated' | 'sent' | 'not_configured';
  };
  createdAt: string;
}

export interface AccessibilityRequest {
  id: string;
  userId: string;
  userName: string;
  theatreId: string;
  theatreName: string;
  bookingId?: string;
  requestType: 'wheelchair_escort' | 'accessible_seating' | 'assistive_listening' | 'lift_assistance';
  details: string;
  status: 'requested' | 'assigned' | 'completed';
  createdAt: string;
}

export interface SeatMaintenanceReport {
  id: string;
  theatreId: string;
  theatreName: string;
  screenId: string;
  screenName: string;
  seatId: string;
  condition: SeatCondition;
  note: string;
  reportedBy: string;
  reportedAt: string;
  resolved: boolean;
}

export interface IntegrationStatus {
  demoModeActive: boolean;
  tmdb: { configured: boolean; label: string };
  googleMaps: { configured: boolean; label: string };
  stripe: { configured: boolean; mode: 'demo' | 'test'; label: string };
  aws: {
    dynamodb: { configured: boolean; region?: string; tablePrefix?: string };
    sns: { configured: boolean; topicArnConfigured: boolean };
    ec2: { configured: boolean; runtime: string };
    cloudwatch: { configured: boolean; logBufferCount: number };
    iam: { configured: boolean; note: string };
  };
  notifications: {
    emailProviderConfigured: boolean;
    smsProviderConfigured: boolean;
  };
}

export interface ServerLogEntry {
  id: string;
  level: 'info' | 'warn' | 'error';
  area: string;
  message: string;
  timestamp: string;
}
