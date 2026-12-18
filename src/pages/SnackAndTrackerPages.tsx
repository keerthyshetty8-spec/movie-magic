import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Coffee,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
} from 'lucide-react';
import type {
  Booking,
  SnackCategory,
  SnackDeliveryStage,
  SnackItem,
  SnackOrder,
  UserProfile,
} from '../types';
import type { AppRoute } from '../lib/categories';
import { apiFetch } from '../lib/api';
import { ArtworkRenderer } from '../components/ArtworkRenderer';
import { QrCodeCanvas } from '../components/QrCodeCanvas';
import { formatINR, DEMO_CURRENCY_NOTICE } from '../lib/currency';

/* ---------- FEATURES 1 & 2: ACCURATELY MAPPED SNACK MENU & REALISTIC COMBOS ---------- */
interface SnacksPageProps {
  snacks: SnackItem[];
  bookings: Booking[];
  user: UserProfile | null;
  initialBookingId?: string;
  onOrderCreated: (order: SnackOrder) => void;
  onNavigate: (route: AppRoute, param?: string) => void;
}

const CATEGORIES: Array<'All' | SnackCategory> = [
  'All',
  'Popcorn',
  'Cold Drinks',
  'Snacks',
  'Desserts',
  'Combo Meals',
];

interface CartLine {
  lineKey: string;
  snackId: string;
  quantity: number;
  drinkVariant?: string;
  drinkSize?: string;
}

export function SnacksPage({
  snacks,
  bookings,
  user,
  initialBookingId,
  onOrderCreated,
  onNavigate,
}: SnacksPageProps) {
  const activeBookings = bookings.filter((b) => b.bookingStatus !== 'cancelled');
  const [category, setCategory] = useState<'All' | SnackCategory>('All');
  const [selectedVariantByItem, setSelectedVariantByItem] = useState<Record<string, string>>({});
  const [selectedSizeByItem, setSelectedSizeByItem] = useState<Record<string, string>>({});
  const [cartLines, setCartLines] = useState<Record<string, CartLine>>({});
  const [selectedBookingId, setSelectedBookingId] = useState(initialBookingId || activeBookings[0]?.id || '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedBookingId && activeBookings[0]) {
      setSelectedBookingId(activeBookings[0].id);
    }
  }, [activeBookings, selectedBookingId]);

  const visibleSnacks = snacks.filter((s) => s.available && (category === 'All' || s.category === category));

  const getActiveVariant = (item: SnackItem): string | undefined => {
    if (!item.drinkVariants || item.drinkVariants.length === 0) return undefined;
    return selectedVariantByItem[item.id] || item.drinkVariants[0];
  };

  const getActiveSize = (item: SnackItem): string | undefined => {
    if (!item.drinkSizes || item.drinkSizes.length === 0) return undefined;
    return selectedSizeByItem[item.id] || item.drinkSizes[0].label;
  };

  const getSizeDelta = (item: SnackItem, sizeLabel?: string): number => {
    if (!item.drinkSizes || !sizeLabel) return 0;
    return item.drinkSizes.find((s) => s.label === sizeLabel)?.priceDelta || 0;
  };

  const buildLineKey = (snackId: string, variant?: string, size?: string) =>
    `${snackId}::${variant || ''}::${size || ''}`;

  const adjustItemQty = (item: SnackItem, delta: number) => {
    const variant = getActiveVariant(item);
    const size = getActiveSize(item);
    const key = buildLineKey(item.id, variant, size);

    setCartLines((prev) => {
      const existing = prev[key];
      const nextQty = Math.max(0, Math.min(10, (existing?.quantity || 0) + delta));
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[key];
        return clone;
      }
      return {
        ...prev,
        [key]: {
          lineKey: key,
          snackId: item.id,
          quantity: nextQty,
          drinkVariant: variant,
          drinkSize: size,
        },
      };
    });
  };

  const adjustCartLine = (lineKey: string, delta: number) => {
    setCartLines((prev) => {
      const existing = prev[lineKey];
      if (!existing) return prev;
      const nextQty = Math.max(0, Math.min(10, existing.quantity + delta));
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[lineKey];
        return clone;
      }
      return { ...prev, [lineKey]: { ...existing, quantity: nextQty } };
    });
  };

  const resolvedCartEntries = useMemo(() => {
    return Object.values(cartLines)
      .map((line) => {
        const snack = snacks.find((s) => s.id === line.snackId);
        if (!snack) return null;
        const sizeDelta = getSizeDelta(snack, line.drinkSize);
        const unitPrice = Number((snack.price + sizeDelta).toFixed(2));
        return { ...line, snack, unitPrice, lineTotal: Number((unitPrice * line.quantity).toFixed(2)) };
      })
      .filter((v): v is NonNullable<typeof v> => v !== null);
  }, [cartLines, snacks]);

  const cartTotal = resolvedCartEntries.reduce((sum, item) => sum + item.lineTotal, 0);

  const handlePlaceOrder = async () => {
    if (submitting) return;
    if (!user) {
      onNavigate('auth');
      return;
    }
    if (!selectedBookingId) {
      setError('Select an active ticket booking so theatre runners know your exact seat.');
      return;
    }
    if (resolvedCartEntries.length === 0) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: SnackOrder }>('/api/snack-orders', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: selectedBookingId,
          items: resolvedCartEntries.map((e) => ({
            snackId: e.snack.id,
            quantity: e.quantity,
            drinkVariant: e.drinkVariant,
            drinkSize: e.drinkSize,
          })),
          notes: notes.trim() || undefined,
        }),
      });
      setCartLines({});
      setNotes('');
      onOrderCreated(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place snack order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Cinema Snacks, Cold Drinks & Combos
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Order distinct popcorn, cold drinks, fries, burgers, pizza, nachos, chocolate, or value combos linked directly to your booked seat. · <span className="text-[#D8B56A]">Demo Prices (INR ₹)</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('tracker')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#120D20] border border-white/15 hover:border-[#D8B56A] text-[#F5F2FA]"
        >
          <Truck className="w-4 h-4 text-[#D8B56A]" />
          <span>Track Active Deliveries</span>
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-[#120D20] border border-white/10 w-fit">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              category === cat ? 'bg-[#8B5CF6] text-[#F5F2FA]' : 'text-[#A9A1B5] hover:text-[#F5F2FA]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Menu Grid */}
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleSnacks.map((item) => {
            const activeVariant = getActiveVariant(item);
            const activeSize = getActiveSize(item);
            const lineKey = buildLineKey(item.id, activeVariant, activeSize);
            const qty = cartLines[lineKey]?.quantity || 0;
            const sizeDelta = getSizeDelta(item, activeSize);
            const effectivePrice = item.price + sizeDelta;
            const effectiveIndividualTotal = item.individualTotal ? item.individualTotal + sizeDelta : undefined;

            return (
              <div
                key={item.id}
                className="rounded-xl border border-white/10 bg-[#120D20] overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#08070D]">
                  <ArtworkRenderer
                    src={item.imageUrl}
                    alt={item.name}
                    title={item.name}
                    subtitle={item.category}
                    kind="snack"
                    className="w-full h-full"
                  />
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#A9A1B5]">
                      <span className="text-[#B56CFF] font-medium">{item.category}</span>
                      <span className="font-mono-tabular">{item.prepTimeMin}m prep · {item.calories} kcal</span>
                    </div>
                    <h2 className="font-display text-base font-semibold text-[#F5F2FA]">{item.name}</h2>
                    <p className="text-xs text-[#A9A1B5] line-clamp-2">{item.description}</p>

                    {/* Realistic Combo Itemization & Savings */}
                    {item.isCombo && item.comboItems && (
                      <div className="rounded-lg bg-[#08070D] border border-white/10 p-2.5 space-y-1">
                        <p className="text-[11px] font-semibold text-[#D8B56A]">Included in Combo:</p>
                        <ul className="space-y-0.5 text-[11px] text-[#F5F2FA]">
                          {item.comboItems.map((ci) => (
                            <li key={`${item.id}_${ci.snackId}`} className="flex justify-between">
                              <span>
                                <span className="font-mono-tabular text-[#D8B56A]">{ci.quantity}×</span> {ci.name}
                              </span>
                              <span className="font-mono-tabular text-[#A9A1B5]">
                                {formatINR(ci.unitPrice * ci.quantity)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Drink Variant Selector */}
                    {item.drinkVariants && item.drinkVariants.length > 0 && (
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#A9A1B5]">Drink Selection</label>
                        <select
                          aria-label={`${item.name} drink selection`}
                          value={activeVariant}
                          onChange={(e) =>
                            setSelectedVariantByItem((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="w-full rounded-md bg-[#08070D] border border-white/15 px-2.5 py-1.5 text-xs text-[#F5F2FA]"
                        >
                          {item.drinkVariants.map((variant) => (
                            <option key={variant} value={variant}>
                              {variant}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Drink Size Selector */}
                    {item.drinkSizes && item.drinkSizes.length > 0 && (
                      <div className="space-y-1">
                        <label className="block text-[11px] text-[#A9A1B5]">Cup Size</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {item.drinkSizes.map((sz) => (
                            <button
                              key={sz.label}
                              type="button"
                              onClick={() =>
                                setSelectedSizeByItem((prev) => ({ ...prev, [item.id]: sz.label }))
                              }
                              className={`px-2 py-1.5 rounded-md text-[11px] font-medium border transition-colors ${
                                activeSize === sz.label
                                  ? 'bg-[#8B5CF6] text-[#F5F2FA] border-[#8B5CF6]'
                                  : 'bg-[#08070D] text-[#A9A1B5] border-white/15 hover:text-[#F5F2FA]'
                              }`}
                            >
                              {sz.label.split(' ')[0]}
                              {sz.priceDelta > 0 ? ` +${formatINR(sz.priceDelta)}` : ''}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-white/10">
                    <div>
                      <span className="font-mono-tabular text-base font-bold text-[#D8B56A]">
                        {formatINR(effectivePrice)}
                      </span>
                      {item.isCombo && effectiveIndividualTotal && item.savingsAmount && item.savingsAmount > 0 && (
                        <p className="text-[11px] font-mono-tabular">
                          <span className="line-through text-[#A9A1B5] mr-1.5">
                            {formatINR(effectiveIndividualTotal)}
                          </span>
                          <span className="text-emerald-300 font-semibold">
                            Save {formatINR(item.savingsAmount)}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.name}`}
                        onClick={() => adjustItemQty(item, -1)}
                        className="w-8 h-8 rounded-lg border border-white/15 bg-[#08070D] flex items-center justify-center text-[#F5F2FA] hover:border-[#8B5CF6]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-5 text-center font-mono-tabular text-sm font-semibold text-[#F5F2FA]">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.name}`}
                        onClick={() => adjustItemQty(item, 1)}
                        className="w-8 h-8 rounded-lg bg-[#8B5CF6] hover:bg-[#B56CFF] flex items-center justify-center text-[#F5F2FA]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Seat Delivery Cart */}
        <aside className="lg:col-span-4 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-5 sticky top-20">
          <h2 className="font-display text-lg font-semibold text-[#F5F2FA] flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#D8B56A]" />
            <span>Seat Delivery Cart</span>
          </h2>

          {error && (
            <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {!user ? (
            <div className="rounded-lg border border-white/10 bg-[#08070D] p-4 space-y-3 text-xs text-[#A9A1B5]">
              <p>Sign in with your booking account (or Demo Customer) to link snacks to your seat.</p>
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="w-full py-2 rounded-lg bg-[#8B5CF6] text-[#F5F2FA] font-semibold"
              >
                Sign In / Demo Login
              </button>
            </div>
          ) : activeBookings.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-[#08070D] p-4 space-y-3 text-xs text-[#A9A1B5]">
              <p>You need an active ticket booking before ordering in-seat delivery.</p>
              <button
                type="button"
                onClick={() => onNavigate('movies')}
                className="w-full py-2 rounded-lg bg-[#8B5CF6] text-[#F5F2FA] font-semibold"
              >
                Book Movie Tickets First
              </button>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">
                Deliver to Booked Seat
              </label>
              <select
                value={selectedBookingId}
                onChange={(e) => setSelectedBookingId(e.target.value)}
                className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs text-[#F5F2FA]"
              >
                {activeBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.movieTitle} · {b.screenName} · Seats {b.seats.join(', ')}
                  </option>
                ))}
              </select>
            </div>
          )}

          {resolvedCartEntries.length === 0 ? (
            <p className="text-xs text-[#A9A1B5] py-4 border-y border-white/10">
              Your tray is empty. Add popcorn, cold drinks, burgers, pizza, or combos from the menu.
            </p>
          ) : (
            <div className="space-y-3 border-y border-white/10 py-4">
              {resolvedCartEntries.map((entry) => (
                <div key={entry.lineKey} className="space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-[#F5F2FA] font-medium">
                        <span className="font-mono-tabular text-[#D8B56A]">{entry.quantity}×</span> {entry.snack.name}
                      </p>
                      {(entry.drinkVariant || entry.drinkSize) && (
                        <p className="text-[11px] text-[#B56CFF]">
                          {[entry.drinkVariant, entry.drinkSize].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {entry.snack.isCombo && entry.snack.comboItems && (
                        <p className="text-[11px] text-[#A9A1B5]">
                          Includes:{' '}
                          {entry.snack.comboItems
                            .map((ci) => `${ci.quantity * entry.quantity}× ${ci.name}`)
                            .join(', ')}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="font-mono-tabular text-[#F5F2FA] font-semibold">
                        {formatINR(entry.lineTotal)}
                      </p>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          aria-label={`Remove one ${entry.snack.name}`}
                          onClick={() => adjustCartLine(entry.lineKey, -1)}
                          className="p-1 rounded border border-white/10 text-[#A9A1B5] hover:text-[#F5F2FA]"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Add one ${entry.snack.name}`}
                          onClick={() => adjustCartLine(entry.lineKey, 1)}
                          className="p-1 rounded border border-white/10 text-[#A9A1B5] hover:text-[#F5F2FA]"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${entry.snack.name}`}
                          onClick={() => adjustCartLine(entry.lineKey, -entry.quantity)}
                          className="p-1 rounded border border-white/10 text-rose-300 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#A9A1B5] mb-1.5">
              Delivery Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Deliver at interval, extra napkins"
              className="w-full rounded-lg bg-[#08070D] border border-white/15 px-3 py-2 text-xs text-[#F5F2FA]"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm text-[#A9A1B5]">Order Total</span>
            <span className="font-mono-tabular text-xl font-bold text-[#D8B56A]">
              {formatINR(cartTotal)}
            </span>
          </div>
          <p className="text-[11px] text-[#A9A1B5]">{DEMO_CURRENCY_NOTICE}</p>

          <button
            type="button"
            disabled={resolvedCartEntries.length === 0 || !activeBookings.length || submitting}
            onClick={handlePlaceOrder}
            className="w-full py-3 rounded-lg text-sm font-semibold bg-[#8B5CF6] hover:bg-[#B56CFF] text-[#F5F2FA] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <Coffee className="w-4 h-4" />
            <span>{submitting ? 'Confirming Order...' : 'Place Seat-Delivery Order'}</span>
          </button>
        </aside>
      </div>
    </div>
  );
}

/* ---------- FEATURES 7, 11, 13 & 14: COMPLETE 6-STAGE LIVE SNACK TRACKER & QR ---------- */
interface TrackerPageProps {
  orders: SnackOrder[];
  user: UserProfile | null;
  initialOrderId?: string;
  onRefresh: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

const STAGES: Array<{ key: SnackDeliveryStage; label: string }> = [
  { key: 'order_placed', label: 'Order Placed' },
  { key: 'order_accepted', label: 'Order Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready_for_delivery', label: 'Ready for Pickup' },
  { key: 'staff_delivering', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

export function TrackerPage({
  orders,
  user,
  initialOrderId,
  onRefresh,
  onNavigate,
}: TrackerPageProps) {
  const [selectedOrderId, setSelectedOrderId] = useState(initialOrderId || orders[0]?.id || '');
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    if (initialOrderId) setSelectedOrderId(initialOrderId);
  }, [initialOrderId]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!user) return;
    const poll = setInterval(() => {
      onRefresh().catch(() => {});
    }, 4000);
    return () => clearInterval(poll);
  }, [user, onRefresh]);

  if (!user) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#F5F2FA]">Sign In to Track Snack Delivery</h1>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Sign In / Demo Login
        </button>
      </div>
    );
  }

  const order = orders.find((o) => o.id === selectedOrderId) || orders[0];

  if (!order) {
    return (
      <div className="max-w-[760px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#F5F2FA]">No Active Snack Orders</h1>
        <p className="text-sm text-[#A9A1B5]">Order from the concession menu to watch live staff fulfillment progress.</p>
        <button
          type="button"
          onClick={() => onNavigate('snacks')}
          className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-[#8B5CF6] text-[#F5F2FA]"
        >
          Open Snack Menu
        </button>
      </div>
    );
  }

  const stageIdx = Math.max(0, STAGES.findIndex((s) => s.key === order.stage));
  const progressPct = (stageIdx / (STAGES.length - 1)) * 100;
  const remainingSec =
    order.stage === 'delivered'
      ? 0
      : Math.max(0, Math.floor((new Date(order.estimatedDeliveryAt).getTime() - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F5F2FA]">
            Live Seat-Delivery Tracker & Countdown
          </h1>
          <p className="text-sm text-[#A9A1B5] mt-1">
            Auto-syncing live from Staff Operations (non-GPS theatre runner stages). Delivery completes only when confirmed by staff or Snack QR scan.
          </p>
        </div>

        <select
          aria-label="Select snack order"
          value={order.id}
          onChange={(e) => setSelectedOrderId(e.target.value)}
          className="rounded-lg bg-[#120D20] border border-white/15 px-3.5 py-2 text-xs text-[#F5F2FA] font-mono-tabular"
        >
          {orders.map((o) => {
            const label = STAGES.find((st) => st.key === o.stage)?.label || o.stage;
            return (
              <option key={o.id} value={o.id}>
                {o.id} · Seats {o.seats.join(', ')} ({label})
              </option>
            );
          })}
        </select>
      </div>

      {/* Moving Progress Track & Countdown */}
      <div className="rounded-2xl border border-[#8B5CF6]/35 bg-[#120D20] p-6 sm:p-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-mono-tabular text-xs text-[#D8B56A] font-semibold">
              {order.id} · Linked Ticket {order.bookingId} · {order.theatreName}
            </p>
            <h2 className="font-display text-2xl font-bold text-[#F5F2FA]">
              {order.screenName} · Seats {order.seats.join(', ')}
            </h2>
            <p className="text-xs text-[#A9A1B5]">
              {order.assignedStaffName ? `Assigned Runner: ${order.assignedStaffName}` : 'Awaiting kitchen acceptance & runner assignment'}
            </p>
          </div>

          <div className="rounded-xl bg-[#08070D] border border-[#D8B56A]/40 px-5 py-3 text-right">
            <p className="text-[11px] text-[#A9A1B5] flex items-center justify-end gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#D8B56A]" />
              <span>Estimated Delivery Countdown</span>
            </p>
            <p className="font-mono-tabular text-3xl font-bold text-[#F5F2FA] mt-0.5">
              {order.stage === 'delivered'
                ? 'Delivered'
                : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
            </p>
          </div>
        </div>

        {/* Visual Moving Path */}
        <div className="relative pt-8 pb-4">
          <div className="relative h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#8B5CF6] via-[#B56CFF] to-[#D8B56A] transition-all duration-700 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Moving Delivery Runner Token */}
          <div
            className="absolute top-0 -translate-x-1/2 transition-all duration-700 ease-out"
            style={{ left: `${progressPct}%` }}
          >
            <div className="w-9 h-9 rounded-full bg-[#8B5CF6] border-2 border-[#D8B56A] shadow-[0_0_18px_rgba(139,92,246,0.7)] flex items-center justify-center text-[#F5F2FA]">
              {order.stage === 'delivered' ? (
                <CheckCircle2 className="w-4 h-4 text-[#D8B56A]" />
              ) : (
                <Truck className="w-4 h-4" />
              )}
            </div>
          </div>

          {/* 6 Stages Labels */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 mt-6">
            {STAGES.map((st, idx) => {
              const reached = idx <= stageIdx;
              const current = idx === stageIdx;
              const ts = order.stageTimestamps[st.key];
              return (
                <div
                  key={st.key}
                  className={`rounded-lg border p-3 transition-colors ${
                    current
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/15'
                      : reached
                      ? 'border-[#D8B56A]/40 bg-[#08070D]'
                      : 'border-white/5 bg-[#08070D]/40 opacity-55'
                  }`}
                >
                  <p className="font-mono-tabular text-[11px] text-[#D8B56A]">
                    Stage {idx + 1}
                  </p>
                  <p className="text-xs font-semibold text-[#F5F2FA] mt-0.5">{st.label}</p>
                  <p className="font-mono-tabular text-[11px] text-[#A9A1B5] mt-1">
                    {ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Pending'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Order Details + Snack QR */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <div className="md:col-span-7 rounded-xl border border-white/10 bg-[#120D20] p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#F5F2FA]">Tray Breakdown</h3>
          <div className="divide-y divide-white/10">
            {order.items.map((it, i) => (
              <div key={`${it.snackId}_${i}`} className="py-3 space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#F5F2FA] font-medium">
                    <span className="font-mono-tabular text-[#D8B56A]">{it.quantity}×</span> {it.name}
                  </span>
                  <span className="font-mono-tabular text-[#F5F2FA]">
                    {formatINR(it.quantity * it.unitPrice)}
                  </span>
                </div>
                {(it.drinkVariant || it.drinkSize) && (
                  <p className="text-xs text-[#B56CFF]">
                    {[it.drinkVariant, it.drinkSize].filter(Boolean).join(' · ')}
                  </p>
                )}
                {it.includedBreakdown && it.includedBreakdown.length > 0 && (
                  <p className="text-xs text-[#A9A1B5]">
                    Combo items: {it.includedBreakdown.map((b) => `${b.quantity}× ${b.name}`).join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-between pt-3 border-t border-white/10 text-base font-bold">
            <span className="text-[#F5F2FA]">Total (Demo INR)</span>
            <span className="font-mono-tabular text-[#D8B56A]">{formatINR(order.totalAmount)}</span>
          </div>
          {order.notes && (
            <p className="text-xs text-[#A9A1B5]">Note: {order.notes}</p>
          )}
        </div>

        <div className="md:col-span-5 rounded-xl border border-white/10 bg-[#120D20] p-6 flex flex-col items-center justify-center text-center gap-3">
          <p className="text-xs text-[#D8B56A] font-semibold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Snack Delivery QR Verification</span>
          </p>
          <QrCodeCanvas value={order.snackQrToken} size={165} label={`Snack QR ${order.id}`} />
          <p className="text-xs text-[#A9A1B5] max-w-[250px]">
            Staff runner scans this code upon seat handoff to confirm delivery and prevent duplicate completion.
          </p>
        </div>
      </div>
    </div>
  );
}
