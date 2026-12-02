import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import { ensureDB } from "./config/db";
import equipmentRoutes from "./routes/equipment.routes";
import adminRoutes from "./routes/admin.routes";
import reviewRoutes from "./routes/review.routes";
import favoriteRoutes from "./routes/favorite.routes";
import bookingRoutes from "./routes/booking.routes";
import paymentRoutes from "./routes/payment.routes";
import profileRoutes from "./routes/profile.routes";
import analyticsRoutes from "./routes/analytics.routes";
import contactRoutes from "./routes/contact.routes";
import jobsRoutes from "./routes/jobs.routes";

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());

app.get("/", (_req: Request, res: Response) => {
  res.send("Equipment Rental Platform server is running");
});

// Make sure the database is connected before any API route runs
app.use("/api", async (_req: Request, _res: Response, next: NextFunction) => {
  try {
    await ensureDB();
    next();
  } catch (error) {
    next(error);
  }
});

app.use("/api/equipment", equipmentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/jobs", jobsRoutes);

// Unknown routes
app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: "Route not found." });
});

// Any unexpected error becomes a clean JSON answer instead of a hanging request
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled error:", error);
  res.status(500).json({ message: "Internal server error." });
});

export default app;