import { Router } from "express";
import { getDB } from "../config/db";
import { Document, Filter } from "mongodb";
import { verifyToken, verifyAdmin } from "../middleware/auth";
import { escapeRegex } from "../utils/escape-regex";
import { toObjectId } from "../utils/object-id";
import { Equipment, EquipmentStatus } from "../types/equipment";
import { Booking } from "../types/booking";
import { cancelUnpaidBooking, completeBooking } from "../services/booking.service";

const router = Router();

const equipmentCollection = () => getDB().collection<Equipment>("equipment");

const usersCollection = () => getDB().collection("user");

const ROLES = ["customer", "owner", "admin"];

// Matches the user whether its id is stored as an ObjectId or as text
function userIdFilter(id: string): Filter<Document> {
  const objectId = toObjectId(id);
  const filter = objectId
    ? { $or: [{ _id: objectId }, { _id: id }] }
    : { _id: id };

  // MongoDB's types only allow ObjectId ids, so we tell TypeScript this is intended
  return filter as unknown as Filter<Document>;
}

const STATUSES = ["pending", "approved", "rejected"];

// Admin: all equipment, optionally filtered by ?status=
router.get("/equipment", verifyToken, verifyAdmin, async (req, res) => {
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const filter = STATUSES.includes(status)
    ? { status: status as EquipmentStatus }
    : {};

  const items = await equipmentCollection()
    .find(filter)
    .sort({ createdAt: -1 })
    .toArray();
  res.json(items);
});

// Admin: approve or reject equipment
router.patch(
  "/equipment/:id/status",
  verifyToken,
  verifyAdmin,
  async (req, res) => {
    const id = toObjectId(req.params.id);
    if (!id) {
      res.status(400).json({ message: "Invalid equipment id." });
      return;
    }

    const status: unknown = req.body?.status;
    if (status !== "approved" && status !== "rejected") {
      res.status(400).json({ message: "Status must be approved or rejected." });
      return;
    }

    const result = await equipmentCollection().updateOne(
      { _id: id },
      { $set: { status } }
    );
    if (result.matchedCount === 0) {
      res.status(404).json({ message: "Equipment not found." });
      return;
    }

    res.json({ message: `Equipment ${status}.` });
  }
);

// Admin: all users, with search and pagination
router.get("/users", verifyToken, verifyAdmin, async (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit) || 10)));

  const pattern = new RegExp(escapeRegex(search), "i");
  const filter = search ? { $or: [{ name: pattern }, { email: pattern }] } : {};

  const [items, total] = await Promise.all([
    usersCollection()
      .find(filter, {
        projection: { name: 1, email: 1, role: 1, image: 1, createdAt: 1 },
      })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    usersCollection().countDocuments(filter),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

// Admin: change a user's role
router.patch("/users/:id/role", verifyToken, verifyAdmin, async (req, res) => {
  const role: unknown = req.body?.role;
  if (typeof role !== "string" || !ROLES.includes(role)) {
    res.status(400).json({ message: "Role must be customer, owner or admin." });
    return;
  }

  const user = await usersCollection().findOne(userIdFilter(String(req.params.id)));
  if (!user) {
    res.status(404).json({ message: "User not found." });
    return;
  }
  if (user.email === req.user!.email) {
    res.status(400).json({ message: "You cannot change your own role." });
    return;
  }

  await usersCollection().updateOne(
    { _id: user._id },
    { $set: { role, updatedAt: new Date() } }
  );
  res.json({ message: `Role changed to ${role}.` });
});


// Admin: delete a user (blocked while they still own equipment or have active bookings)
router.delete("/users/:id", verifyToken, verifyAdmin, async (req, res) => {
  const db = getDB();
  const user = await usersCollection().findOne(userIdFilter(String(req.params.id)));
  if (!user) {
    res.status(404).json({ message: "User not found." });
    return;
  }
  if (user.email === req.user!.email) {
    res.status(400).json({ message: "You cannot delete your own account." });
    return;
  }

  const ownsEquipment = await db
    .collection<Equipment>("equipment")
    .findOne({ "owner.email": user.email });
  if (ownsEquipment) {
    res.status(409).json({
      message: "This user still owns equipment. Delete their equipment first.",
    });
    return;
  }

  const activeBooking = await db.collection<Booking>("bookings").findOne({
    $or: [{ "customer.email": user.email }, { "owner.email": user.email }],
    status: { $in: ["pending", "confirmed"] },
  });
  if (activeBooking) {
    res.status(409).json({
      message: "This user has active bookings and cannot be deleted yet.",
    });
    return;
  }

  // Remove the login data, saved favorites, and then the user itself
  const userIds = [user._id, String(user._id)];
  await db.collection("session").deleteMany({ userId: { $in: userIds } });
  await db.collection("account").deleteMany({ userId: { $in: userIds } });
  await db.collection("favorites").deleteMany({ userEmail: user.email });
  await usersCollection().deleteOne({ _id: user._id });

  res.json({ message: "User deleted." });
});

// Admin: all bookings, newest first, with pagination
router.get("/bookings", verifyToken, verifyAdmin, async (req, res) => {
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit) || 10)));
  const bookings = getDB().collection<Booking>("bookings");

  const [items, total] = await Promise.all([
    bookings
      .find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    bookings.countDocuments(),
  ]);

  res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
});

// Admin: complete a paid booking or cancel an unpaid one
router.patch("/bookings/:id/status", verifyToken, verifyAdmin, async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) {
    res.status(400).json({ message: "Invalid booking id." });
    return;
  }

  const status: unknown = req.body?.status;
  if (status !== "completed" && status !== "cancelled") {
    res.status(400).json({ message: "Status must be completed or cancelled." });
    return;
  }

  const changed =
    status === "completed" ? await completeBooking(id) : await cancelUnpaidBooking(id);
  if (!changed) {
    res.status(409).json({
      message:
        "Only paid confirmed bookings can be completed, and only unpaid pending bookings can be cancelled.",
    });
    return;
  }

  res.json({ message: `Booking ${status}.` });
});

export default router;