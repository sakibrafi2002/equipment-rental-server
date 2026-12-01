import { getDB } from "../config/db";
import { getStripe } from "../config/stripe";
import { markBookingPaid } from "../services/payment.service";
import {
  cancelUnpaidBooking,
  completeBooking,
} from "../services/booking.service";
import { Booking } from "../types/booking";

const bookingsCollection = () => getDB().collection<Booking>("bookings");

function abandonedAfterMinutes(): number {
  const value = Number(process.env.ABANDONED_AFTER_MINUTES);
  return Number.isFinite(value) && value > 0 ? value : 40;
}

// Paid bookings whose last rental day has passed become "completed"
export async function completeFinishedBookings(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);

  const due = await bookingsCollection()
    .find(
      { status: "confirmed", paymentStatus: "paid", endDate: { $lt: today } },
      { projection: { _id: 1 } }
    )
    .toArray();

  let completed = 0;
  for (const booking of due) {
    if (await completeBooking(booking._id)) completed++;
  }
  return completed;
}

// Old unpaid bookings: ask Stripe first, so a real payment is never lost
export async function settleAbandonedBookings(): Promise<{
  paidLate: number;
  cancelled: number;
}> {
  const cutoff = new Date(Date.now() - abandonedAfterMinutes() * 60 * 1000);

  const stale = await bookingsCollection()
    .find({
      status: "pending",
      paymentStatus: "unpaid",
      createdAt: { $lt: cutoff },
    })
    .toArray();

  let paidLate = 0;
  let cancelled = 0;

  for (const booking of stale) {
    if (booking.stripeSessionId) {
      try {
        const session = await getStripe().checkout.sessions.retrieve(
          booking.stripeSessionId
        );
        if (session.payment_status === "paid") {
          await markBookingPaid(booking, session);
          paidLate++;
          continue;
        }
      } catch (error) {
        // If we cannot check, we never cancel: try again on the next run
        console.error(`[jobs] Could not check booking ${booking._id}:`, error);
        continue;
      }
    }

    if (await cancelUnpaidBooking(booking._id)) cancelled++;
  }

  return { paidLate, cancelled };
}

export async function runBookingJobs(): Promise<{
  completed: number;
  paidLate: number;
  cancelled: number;
}> {
  const completed = await completeFinishedBookings();
  const { paidLate, cancelled } = await settleAbandonedBookings();

  if (completed || paidLate || cancelled) {
    console.log(
      `[jobs] completed: ${completed}, paid late: ${paidLate}, cancelled: ${cancelled}`
    );
  }
  return { completed, paidLate, cancelled };
}