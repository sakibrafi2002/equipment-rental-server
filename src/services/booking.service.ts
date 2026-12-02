import { ObjectId } from "mongodb";
import { getDB } from "../config/db";
import { getStripe } from "../config/stripe";
import { Booking } from "../types/booking";
import { Equipment } from "../types/equipment";
import { notifyBookingCompleted } from "./notification.service";

const bookingsCollection = () => getDB().collection<Booking>("bookings");
const equipmentCollection = () => getDB().collection<Equipment>("equipment");

// A paid, confirmed booking is finished: the equipment is back and can be rented again
export async function completeBooking(id: ObjectId): Promise<boolean> {
  const booking = await bookingsCollection().findOneAndUpdate(
    { _id: id, status: "confirmed", paymentStatus: "paid" },
    { $set: { status: "completed" } },
  );
  if (!booking) return false;

  await equipmentCollection().updateOne(
    { _id: booking.equipmentId },
    { $inc: { availableQuantity: booking.quantity } },
  );

  // Wait for the emails so they are sent before a serverless function stops
  try {
    await notifyBookingCompleted({ ...booking, status: "completed" });
  } catch (error) {
    console.error("Could not send completion emails:", error);
  }
  return true;
}

// An unpaid, pending booking is dropped: release the reserved quantity
export async function cancelUnpaidBooking(id: ObjectId): Promise<boolean> {
  const booking = await bookingsCollection().findOneAndUpdate(
    { _id: id, status: "pending", paymentStatus: "unpaid" },
    { $set: { status: "cancelled" } },
  );
  if (!booking) return false;

  await equipmentCollection().updateOne(
    { _id: booking.equipmentId },
    { $inc: { availableQuantity: booking.quantity } },
  );

  if (booking.stripeSessionId) {
    try {
      await getStripe().checkout.sessions.expire(booking.stripeSessionId);
    } catch {
      // Already expired or completed, nothing more to do
    }
  }
  return true;
}
