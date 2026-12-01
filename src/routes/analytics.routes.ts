import { Router } from "express";
import { Document } from "mongodb";
import { getDB } from "../config/db";
import { verifyToken, verifyAdmin, verifyOwner } from "../middleware/auth";

const router = Router();

const MONTHS = 6;

// The last N months, oldest first, as "YYYY-MM" (UTC): ["2026-06", ..., "2026-11"]
function lastMonths(count: number): string[] {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - index), 1)
    );
    return date.toISOString().slice(0, 7);
  });
}

// The first moment of the oldest month in the window
function windowStart(count: number): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1), 1)
  );
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// { "2026-11": 5, ... } from aggregation rows like { _id: "2026-11", bookings: 5 }
function toMap(rows: Document[], key: string): Map<string, number> {
  return new Map(
    rows.map((row): [string, number] => [String(row._id), Number(row[key])])
  );
}

// Counts documents grouped by a field: { pending: 2, approved: 9, ... }
async function countsBy(
  collection: string,
  field: string,
  match: Document = {}
): Promise<Record<string, number>> {
  const rows = await getDB()
    .collection(collection)
    .aggregate([
      { $match: match },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    ])
    .toArray();

  return Object.fromEntries(rows.map((row) => [String(row._id), Number(row.count)]));
}

// Admin: platform-wide analytics
router.get("/admin", verifyToken, verifyAdmin, async (_req, res) => {
  const db = getDB();
  const since = windowStart(MONTHS);
  const months = lastMonths(MONTHS);

  const [
    totalUsers,
    totalEquipment,
    pendingApprovals,
    totalBookings,
    completedRentals,
    revenueRows,
    monthlyBookingRows,
    monthlyRevenueRows,
    equipmentByStatus,
    usersByRole,
  ] = await Promise.all([
    db.collection("user").countDocuments(),
    db.collection("equipment").countDocuments(),
    db.collection("equipment").countDocuments({ status: "pending" }),
    db.collection("bookings").countDocuments({ paymentStatus: "paid" }),
    db.collection("bookings").countDocuments({ status: "completed" }),
    db
      .collection("payments")
      .aggregate([{ $group: { _id: null, total: { $sum: "$amount" } } }])
      .toArray(),
    db
      .collection("bookings")
      .aggregate([
        { $match: { paymentStatus: "paid", paidAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
            bookings: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    db
      .collection("payments")
      .aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            revenue: { $sum: "$amount" },
          },
        },
      ])
      .toArray(),
    countsBy("equipment", "status"),
    countsBy("user", "role"),
  ]);

  const bookingsByMonth = toMap(monthlyBookingRows, "bookings");
  const revenueByMonth = toMap(monthlyRevenueRows, "revenue");

  res.json({
    totals: {
      totalUsers,
      totalEquipment,
      totalBookings,
      pendingApprovals,
      completedRentals,
      totalRevenue: round2(Number(revenueRows[0]?.total ?? 0)),
    },
    monthly: months.map((month) => ({
      month,
      bookings: bookingsByMonth.get(month) ?? 0,
      revenue: round2(revenueByMonth.get(month) ?? 0),
    })),
    equipmentByStatus: {
      pending: equipmentByStatus.pending ?? 0,
      approved: equipmentByStatus.approved ?? 0,
      rejected: equipmentByStatus.rejected ?? 0,
    },
    usersByRole: {
      customer: usersByRole.customer ?? 0,
      owner: usersByRole.owner ?? 0,
      admin: usersByRole.admin ?? 0,
    },
  });
});

// Owner: analytics for my own equipment and rentals
router.get("/owner", verifyToken, verifyOwner, async (req, res) => {
  const db = getDB();
  const email = req.user!.email;
  const since = windowStart(MONTHS);
  const months = lastMonths(MONTHS);

  const [
    totalListedEquipment,
    completedRentals,
    activeRentals,
    earningsRows,
    monthlyEarningRows,
    equipmentByStatus,
  ] = await Promise.all([
    db.collection("equipment").countDocuments({ "owner.email": email }),
    db.collection("bookings").countDocuments({ "owner.email": email, status: "completed" }),
    db.collection("bookings").countDocuments({ "owner.email": email, status: "confirmed" }),
    db
      .collection("payments")
      .aggregate([
        { $match: { ownerEmail: email } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ])
      .toArray(),
    db
      .collection("payments")
      .aggregate([
        { $match: { ownerEmail: email, createdAt: { $gte: since } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            earnings: { $sum: "$amount" },
          },
        },
      ])
      .toArray(),
    countsBy("equipment", "status", { "owner.email": email }),
  ]);

  const earningsByMonth = toMap(monthlyEarningRows, "earnings");

  res.json({
    totals: {
      totalListedEquipment,
      completedRentals,
      activeRentals,
      totalEarnings: round2(Number(earningsRows[0]?.total ?? 0)),
    },
    monthly: months.map((month) => ({
      month,
      earnings: round2(earningsByMonth.get(month) ?? 0),
    })),
    equipmentByStatus: {
      pending: equipmentByStatus.pending ?? 0,
      approved: equipmentByStatus.approved ?? 0,
      rejected: equipmentByStatus.rejected ?? 0,
    },
  });
});

export default router;