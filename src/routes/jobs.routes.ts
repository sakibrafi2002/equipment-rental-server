import crypto from "crypto";
import { Request, Response, Router } from "express";
import { runBookingJobs } from "../jobs/booking.jobs";

const router = Router();

function safeEqual(a: string, b: string): boolean {
  const first = Buffer.from(a);
  const second = Buffer.from(b);
  return first.length === second.length && crypto.timingSafeEqual(first, second);
}

async function handleRun(req: Request, res: Response) {
  const secret = process.env.CRON_SECRET;
  const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
  const provided = bearer || String(req.headers["x-cron-secret"] ?? "");

  if (!secret || !provided || !safeEqual(provided, secret)) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  const result = await runBookingJobs();
  res.json(result);
}

router.get("/run", handleRun);
router.post("/run", handleRun);

export default router;