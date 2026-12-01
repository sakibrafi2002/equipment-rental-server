import Stripe from "stripe";
import { WithId } from "mongodb";
import { getDB } from "../config/db";
import { Booking, Payment } from "../types/booking";

// Marks a booking as paid and records the transaction (safe to call more than once)
export async function markBookingPaid(
  booking: WithId<Booking>,
  session: Stripe.Checkout.Session
): Promise<void> {
  await getDB()
    .collection<Booking>("bookings")
    .updateOne(
      { _id: booking._id, paymentStatus: "unpaid", status: "pending" },
      {
        $set: {
          paymentStatus: "paid",
          status: "confirmed",
          paidAt: new Date(),
        },
      }
    );

  await getDB()
    .collection<Payment>("payments")
    .updateOne(
      { stripeSessionId: session.id },
      {
        $setOnInsert: {
          bookingId: booking._id,
          customerEmail: booking.customer.email,
          ownerEmail: booking.owner.email,
          amount: (session.amount_total ?? 0) / 100,
          currency: session.currency ?? "usd",
          paymentIntentId:
            typeof session.payment_intent === "string"
              ? session.payment_intent
              : null,
          status: "succeeded",
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
}