import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db";
import { getStripe } from "../config/stripe";
import { verifyToken, verifyRenter, verifyOwner } from "../middleware/auth";
import { toObjectId } from "../utils/object-id";
import { billingUnits, countDays, isDateString } from "../utils/pricing";
import { Equipment, RentalType } from "../types/equipment";
import { Booking } from "../types/booking";

const router = Router();

const bookingsCollection = () => getDB().collection<Booking>("bookings");
const equipmentCollection = () => getDB().collection<Equipment>("equipment");

const MAX_DAYS = 365;
const CHECKOUT_MINUTES = 35;
const UNIT_LABEL: Record<RentalType, string> = {
  Daily: "day",
  Weekly: "week",
  Monthly: "month",
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// Customer: create a booking and start the Stripe payment
router.post("/", verifyToken, verifyRenter, async (req, res) => {
  const body = req.body ?? {};
  const equipmentId = toObjectId(body.equipmentId);
  const startDate = text(body.startDate);
  const endDate = text(body.endDate);
  const quantity = Number(body.quantity);
  const contactNumber = text(body.contactNumber);
  const deliveryAddress = text(body.deliveryAddress);
  const notes = text(body.notes);

  const clientUrl = process.env.CLIENT_URL;
  if (!clientUrl) {
    res.status(500).json({ message: "Server is not configured correctly." });
    return;
  }

  if (!equipmentId) {
    res.status(400).json({ message: "Invalid equipment." });
    return;
  }
  if (!isDateString(startDate) || !isDateString(endDate)) {
    res.status(400).json({ message: "Please choose valid start and end dates." });
    return;
  }

  // One day of tolerance so time zones never block a booking for "today"
  const earliestStart = new Date(Date.now() - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  if (startDate < earliestStart) {
    res.status(400).json({ message: "The start date cannot be in the past." });
    return;
  }
  if (endDate < startDate) {
    res.status(400).json({ message: "The end date must be on or after the start date." });
    return;
  }

  const days = countDays(startDate, endDate);
  if (days > MAX_DAYS) {
    res.status(400).json({ message: `A rental can be at most ${MAX_DAYS} days.` });
    return;
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    res.status(400).json({ message: "Quantity must be a whole number of at least 1." });
    return;
  }
  if (!/^[0-9+()\-\s]{7,20}$/.test(contactNumber)) {
    res.status(400).json({ message: "Please enter a valid contact number." });
    return;
  }
  if (deliveryAddress.length < 5) {
    res.status(400).json({ message: "Please enter a delivery address." });
    return;
  }
  if (notes.length > 500) {
    res.status(400).json({ message: "Notes can be at most 500 characters." });
    return;
  }

  const equipment = await equipmentCollection().findOne({
    _id: equipmentId,
    status: "approved",
  });
  if (!equipment) {
    res.status(404).json({ message: "Equipment not found." });
    return;
  }

  // Reserve the quantity in one atomic step so it can never be oversold
  const reserved = await equipmentCollection().findOneAndUpdate(
    { _id: equipmentId, status: "approved", availableQuantity: { $gte: quantity } },
    { $inc: { availableQuantity: -quantity } }
  );
  if (!reserved) {
    res.status(409).json({
      message: "Not enough quantity is available for this equipment.",
    });
    return;
  }

  const units = billingUnits(equipment.rentalType, days);
  const totalAmount =
    Math.round(equipment.rentalPrice * units * quantity * 100) / 100;

  const customerAccount = await getDB()
    .collection("user")
    .findOne({ email: req.user!.email });

  let bookingId: ObjectId | null = null;

  try {
    const booking: Booking = {
      equipmentId,
      equipmentName: equipment.name,
      equipmentImage: equipment.image,
      owner: { name: equipment.owner.name, email: equipment.owner.email },
      customer: {
        name: customerAccount?.name ?? "",
        email: req.user!.email,
      },
      startDate,
      endDate,
      quantity,
      rentalType: equipment.rentalType,
      unitPrice: equipment.rentalPrice,
      billingUnits: units,
      totalAmount,
      contactNumber,
      deliveryAddress,
      notes,
      paymentStatus: "unpaid",
      status: "pending",
      stripeSessionId: null,
      createdAt: new Date(),
      paidAt: null,
    };

    const inserted = await bookingsCollection().insertOne(booking);
    bookingId = inserted.insertedId;

    const unitLabel = UNIT_LABEL[equipment.rentalType];
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: req.user!.email,
      client_reference_id: String(bookingId),
      metadata: { bookingId: String(bookingId) },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(totalAmount * 100),
            product_data: {
              name: equipment.name,
              description: `${quantity} x ${units} ${unitLabel}${units === 1 ? "" : "s"} (${startDate} to ${endDate})`,
            },
          },
        },
      ],
      success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/payment/cancelled?booking_id=${bookingId}`,
      expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
    });

    await bookingsCollection().updateOne(
      { _id: bookingId },
      { $set: { stripeSessionId: session.id } }
    );

    res.status(201).json({ bookingId, url: session.url, totalAmount });
  } catch (error) {
    // Undo everything so the quantity is not stuck
    if (bookingId) {
      await bookingsCollection().deleteOne({ _id: bookingId });
    }
    await equipmentCollection().updateOne(
      { _id: equipmentId },
      { $inc: { availableQuantity: quantity } }
    );
    console.error("Could not start checkout:", error);
    res.status(502).json({
      message: "Could not start the payment. Please try again.",
    });
  }
});

// Customer: cancel an unpaid booking and release the reserved quantity
router.post("/:id/cancel", verifyToken, verifyRenter, async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) {
    res.status(400).json({ message: "Invalid booking id." });
    return;
  }

  const booking = await bookingsCollection().findOneAndUpdate(
    {
      _id: id,
      "customer.email": req.user!.email,
      status: "pending",
      paymentStatus: "unpaid",
    },
    { $set: { status: "cancelled" } }
  );

  if (booking) {
    await equipmentCollection().updateOne(
      { _id: booking.equipmentId },
      { $inc: { availableQuantity: booking.quantity } }
    );

    // Close the Stripe page so it can no longer be paid
    if (booking.stripeSessionId) {
      try {
        await getStripe().checkout.sessions.expire(booking.stripeSessionId);
      } catch {
        // Already expired or completed, nothing more to do
      }
    }

    res.json({ message: "Booking cancelled." });
    return;
  }

  const existing = await bookingsCollection().findOne({
    _id: id,
    "customer.email": req.user!.email,
  });
  if (!existing) {
    res.status(404).json({ message: "Booking not found." });
    return;
  }
  if (existing.status === "cancelled") {
    res.json({ message: "Booking was already cancelled." });
    return;
  }

  res.status(409).json({ message: "This booking can no longer be cancelled." });
});

// Customer: my bookings, newest first, with pagination
router.get("/mine", verifyToken, verifyRenter, async (req, res) => {
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit) || 10)));
  const filter = { "customer.email": req.user!.email };

  const [items, total] = await Promise.all([
    bookingsCollection()
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    bookingsCollection().countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

// Owner: bookings made on my equipment, newest first, with pagination
router.get("/owner", verifyToken, verifyOwner, async (req, res) => {
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit) || 10)));
  const filter = { "owner.email": req.user!.email };

  const [items, total] = await Promise.all([
    bookingsCollection()
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    bookingsCollection().countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

export default router;