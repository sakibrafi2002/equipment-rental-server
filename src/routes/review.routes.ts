import { Router } from "express";
import { getDB } from "../config/db";
import { Review } from "../types/review";

const router = Router();

// Public: latest customer reviews (default 6, at most 12)
router.get("/", async (req, res) => {
  const requested = Number(req.query.limit);
  const limit = Number.isInteger(requested)
    ? Math.min(12, Math.max(1, requested))
    : 6;

  const reviews = await getDB()
    .collection<Review>("reviews")
    .find()
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();

  res.json(reviews);
});

export default router;