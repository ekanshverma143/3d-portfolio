import { getRedis } from "@/lib/analytics/server";

export type Booking = {
  id: string;
  start: number;
  end: number;
  name: string;
  email: string;
  whatsapp: string;
  focus: string;
  amount: number;
  status: "pending" | "paid" | "cancelled";
  orderId?: string;
  paymentId?: string;
  at: number;
};

const LIST = "workshop:bookings";
export const slotKey = (start: number) => `workshop:slot:${start}`;
const RESERVE_SECONDS = 15 * 60;

export const bookingId = () => Math.random().toString(36).slice(2, 10);

export async function loadBookings(): Promise<{ configured: boolean; bookings: Booking[] }> {
  const redis = getRedis();
  if (!redis) return { configured: false, bookings: [] };
  try {
    const rows = await redis.lrange<string | Booking>(LIST, 0, 499);
    const bookings = rows
      .map((row) => {
        if (typeof row === "string") {
          try {
            return JSON.parse(row) as Booking;
          } catch {
            return null;
          }
        }
        return row as Booking;
      })
      .filter((b): b is Booking => Boolean(b && b.id && typeof b.start === "number"));
    return { configured: true, bookings };
  } catch {
    return { configured: true, bookings: [] };
  }
}

export async function addBooking(booking: Booking): Promise<{ ok: boolean }> {
  const redis = getRedis();
  if (!redis) return { ok: false };
  try {
    await redis.lpush(LIST, JSON.stringify(booking));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function updateBooking(id: string, patch: Partial<Booking>): Promise<{ ok: boolean }> {
  const redis = getRedis();
  if (!redis) return { ok: false };
  try {
    const { bookings } = await loadBookings();
    const next = bookings.map((b) => (b.id === id ? { ...b, ...patch } : b));
    const p = redis.pipeline();
    p.del(LIST);
    for (const b of next) p.rpush(LIST, JSON.stringify(b));
    await p.exec();
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/** Holds a slot while the booker pays. Only one person can hold a given slot. */
export async function reserveSlot(start: number, id: string): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return false;
  try {
    const res = await redis.set(slotKey(start), id, { nx: true, ex: RESERVE_SECONDS });
    return res === "OK";
  } catch {
    return false;
  }
}

/** Once the money has cleared the slot is held for good. */
export async function confirmSlot(start: number, id: string): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(slotKey(start), id);
  } catch {
    // The booking record is the source of truth; the lock is an optimisation.
  }
}

export async function releaseSlot(start: number): Promise<void> {
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.del(slotKey(start));
  } catch {
    // ignore
  }
}

/** Owner cancels a booking: the record stays for the history, the slot frees up. */
export async function cancelBooking(id: string): Promise<{ ok: boolean; start?: number }> {
  const { bookings } = await loadBookings();
  const booking = bookings.find((b) => b.id === id);
  if (!booking) return { ok: false };
  const res = await updateBooking(id, { status: "cancelled" });
  if (!res.ok) return { ok: false };
  await releaseSlot(booking.start);
  return { ok: true, start: booking.start };
}
