import type { UserRole } from '../types';

export type AppRoute =
  | 'home'
  | 'auth'
  | 'movies'
  | 'movie-detail'
  | 'theatres'
  | 'predictor'
  | 'explorer'
  | 'compare'
  | 'seats'
  | 'checkout'
  | 'ticket'
  | 'snacks'
  | 'tracker'
  | 'notifications'
  | 'bookings'
  | 'accessibility'
  | 'maintenance'
  | 'staff'
  | 'admin'
  | 'aws'
  | 'category';

export interface CategoryFeatureItem {
  number: number;
  title: string;
  description: string;
  route: AppRoute;
  roles: UserRole[];
}

export interface MenuCategory {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  features: CategoryFeatureItem[];
}

export const MENU_CATEGORIES: MenuCategory[] = [
  {
    id: 'movies-discovery',
    number: 1,
    title: 'Movies & Discovery',
    subtitle: 'Curated film catalog, TMDB integration, trailers & member sign-in',
    features: [
      {
        number: 1,
        title: 'Homepage, Login & Signup',
        description: '3D cinema entrance, role-based authentication, registration & profile settings.',
        route: 'auth',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 2,
        title: 'Movie Search & Details',
        description: 'Filter by genre, language, and collection, or search live TMDB when configured.',
        route: 'movies',
        roles: ['customer', 'staff', 'admin'],
      },
    ],
  },
  {
    id: 'theatre-experience',
    number: 2,
    title: 'Theatre & Show Experience',
    subtitle: 'Venues, runtime end-time math, interactive 3D auditorium & price comparison',
    features: [
      {
        number: 3,
        title: 'Theatre Discovery & Showtime Selection',
        description: 'Explore demo theatres, screen formats, dates, and live seat availability.',
        route: 'theatres',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 4,
        title: 'Movie Timing & End-Time Predictor',
        description: 'Start + Runtime + Interval predictor with midnight crossover & remaining countdown.',
        route: 'predictor',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 5,
        title: 'Theatre 360° Explorer & Facilities Directory',
        description: 'Interactive 3D auditorium walkthrough, lobby stills, lifts, parking & facilities.',
        route: 'explorer',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 6,
        title: 'All Theatre Movie Price Comparison',
        description: 'Compare seat tiers, booking fees, and total payable prices side-by-side.',
        route: 'compare',
        roles: ['customer', 'staff', 'admin'],
      },
    ],
  },
  {
    id: 'booking-tickets',
    number: 3,
    title: 'Booking & Digital Tickets',
    subtitle: 'Real-time seat locking, demo checkout, and scannable QR entry passes',
    features: [
      {
        number: 7,
        title: 'Interactive Seat Selection',
        description: 'Visual auditorium map with real-time 5-minute seat locks and tier pricing.',
        route: 'seats',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 8,
        title: 'Ticket Booking & Payment',
        description: 'Server-verified breakdown with explicit Demo Payment Mode & Stripe readiness.',
        route: 'checkout',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 9,
        title: 'Digital QR Movie Ticket',
        description: 'Signed scannable ticket QR with duplicate-scan entry protection.',
        route: 'ticket',
        roles: ['customer', 'staff', 'admin'],
      },
    ],
  },
  {
    id: 'snacks-delivery',
    number: 4,
    title: 'Snacks & Delivery',
    subtitle: 'In-seat concession ordering, snack QR validation & 6-stage runner tracking',
    features: [
      {
        number: 10,
        title: 'Snack Menu & Ordering',
        description: 'Artisanal popcorn, bites, and craft drinks delivered straight to your seat.',
        route: 'snacks',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 11,
        title: 'Snack QR Generation & Verification',
        description: 'Unique signed snack-order QR linked to your booking and verified by staff.',
        route: 'staff',
        roles: ['staff', 'admin'],
      },
      {
        number: 12,
        title: 'Staff Dashboard & Seat Delivery',
        description: 'Operational queue for staff to accept, prepare, deliver, and scan QR passes.',
        route: 'staff',
        roles: ['staff', 'admin'],
      },
      {
        number: 13,
        title: 'Live Tracker & Moving Animation',
        description: 'Visual 6-stage progress path synchronized with live staff order status.',
        route: 'tracker',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 14,
        title: 'Estimated Delivery Countdown',
        description: 'Real-time preparation & delivery countdown timer tied to order milestones.',
        route: 'tracker',
        roles: ['customer', 'staff', 'admin'],
      },
    ],
  },
  {
    id: 'account-notifications',
    number: 5,
    title: 'Account & Notifications',
    subtitle: 'In-app alerts, email/SMS provider status, booking history & cancellations',
    features: [
      {
        number: 15,
        title: 'Website, Email & SMS Notifications',
        description: 'Real-time in-app inbox plus accurate Email/SMS delivery provider status.',
        route: 'notifications',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 16,
        title: 'Booking History & Cancellation',
        description: 'Upcoming and past reservations, status timeline, ticket download & refunds.',
        route: 'bookings',
        roles: ['customer', 'staff', 'admin'],
      },
    ],
  },
  {
    id: 'admin-smart-services',
    number: 6,
    title: 'Admin & Smart Services',
    subtitle: 'Cinema operations console, accessibility concierge & seat maintenance',
    features: [
      {
        number: 17,
        title: 'Admin Dashboard',
        description: 'Live revenue analytics, movies, showtimes, snacks, users & demo reset.',
        route: 'admin',
        roles: ['admin'],
      },
      {
        number: 18,
        title: 'Smart Accessibility Assistant',
        description: 'Wheelchair-friendly seat recommendations, lifts, washrooms & escort requests.',
        route: 'accessibility',
        roles: ['customer', 'staff', 'admin'],
      },
      {
        number: 19,
        title: 'Smart Seat Maintenance',
        description: 'Track Clean, Needs Cleaning, Damaged & Unavailable seats with booking lockouts.',
        route: 'maintenance',
        roles: ['staff', 'admin'],
      },
    ],
  },
  {
    id: 'aws-deployment',
    number: 7,
    title: 'AWS & Deployment',
    subtitle: 'Cloud environment status, DynamoDB/SNS/EC2/IAM readiness & server logs',
    features: [
      {
        number: 20,
        title: 'AWS Integration & Deployment',
        description: 'Live health diagnostics, environment readiness & structured server log viewer.',
        route: 'aws',
        roles: ['customer', 'staff', 'admin'],
      },
    ],
  },
];
