import { Router } from "express";
import { getDB } from "../config/db";
import { getStripe } from "../config/stripe";
import { verifyToken, verifyRenter } from "../middleware/auth";
import { toObjectId } from "../utils/object-id";
import { Booking } from "../types/booking";
import { markBookingPaid } from "../services/payment.service";

const router = Router();

const bookingsCollection = () => getDB().collection<Booking>("bookings");
// const paymentsCollection = () => getDB().collection<Payment>("payments");

// Customer: confirm a Stripe payment after returning from Checkout
router.post("/confirm", verifyToken, verifyRenter, async (req, res) => {
  const sessionId =
    typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
  if (!sessionId.startsWith("cs_")) {
    res.status(400).json({ message: "Invalid payment session." });
    return;
  }

  // Ask Stripe directly. We never trust the browser to say it was paid.
  let session;
  try {
    session = await getStripe().checkout.sessions.retrieve(sessionId);
  } catch {
    res.status(404).json({ message: "Payment session not found." });
    return;
  }

  const bookingId = toObjectId(session.metadata?.bookingId);
  if (!bookingId) {
    res.status(400).json({ message: "This payment has no booking." });
    return;
  }

  const booking = await bookingsCollection().findOne({
    _id: bookingId,
    "customer.email": req.user!.email,
    stripeSessionId: session.id,
  });
  if (!booking) {
    res.status(404).json({ message: "Booking not found." });
    return;
  }

  if (session.payment_status !== "paid") {
    res.status(402).json({ message: "The payment has not been completed." });
    return;
  }

  // // Mark the booking as paid (this only changes it once)
  // await bookingsCollection().updateOne(
  //   { _id: bookingId, paymentStatus: "unpaid", status: "pending" },
  //   {
  //     $set: {
  //       paymentStatus: "paid",
  //       status: "confirmed",
  //       paidAt: new Date(),
  //     },
  //   }
  // );

  // // Record the transaction (only one record per Stripe session)
  // await paymentsCollection().updateOne(
  //   { stripeSessionId: session.id },
  //   {
  //     $setOnInsert: {
  //       bookingId,
  //       customerEmail: booking.customer.email,
  //       ownerEmail: booking.owner.email,
  //       amount: (session.amount_total ?? 0) / 100,
  //       currency: session.currency ?? "usd",
  //       paymentIntentId:
  //         typeof session.payment_intent === "string"
  //           ? session.payment_intent
  //           : null,
  //       status: "succeeded",
  //       createdAt: new Date(),
  //     },
  //   },
  //   { upsert: true }
  // );

  await markBookingPaid(booking, session);

  const updated = await bookingsCollection().findOne({ _id: bookingId });
  if (!updated || updated.status !== "confirmed") {
    res.status(409).json({
      message: "This booking was cancelled. Please contact support.",
    });
    return;
  }

  res.json(updated);
});

export default router;
