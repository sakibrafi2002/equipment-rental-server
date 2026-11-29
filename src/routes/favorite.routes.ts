import { Router } from "express";
import { getDB } from "../config/db";
import { verifyToken, verifyRenter } from "../middleware/auth";
import { toObjectId } from "../utils/object-id";
import { Equipment } from "../types/equipment";
import { Favorite } from "../types/favorite";

const router = Router();

const favoritesCollection = () => getDB().collection<Favorite>("favorites");

// Customer: the ids of all my favorite equipment
router.get("/ids", verifyToken, verifyRenter, async (req, res) => {
  const favorites = await favoritesCollection()
    .find({ userEmail: req.user!.email })
    .toArray();
  res.json(favorites.map((favorite) => String(favorite.equipmentId)));
});

// Customer: my favorites with the full equipment details
router.get("/", verifyToken, verifyRenter, async (req, res) => {
  const favorites = await favoritesCollection()
    .aggregate([
      { $match: { userEmail: req.user!.email } },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: "equipment",
          localField: "equipmentId",
          foreignField: "_id",
          as: "equipment",
        },
      },
      { $unwind: "$equipment" },
      { $match: { "equipment.status": "approved" } },
      { $project: { _id: 0, equipmentId: 1, createdAt: 1, equipment: 1 } },
    ])
    .toArray();

  res.json(favorites);
});

// Customer: add equipment to my favorites
router.post("/:equipmentId", verifyToken, verifyRenter, async (req, res) => {
  const equipmentId = toObjectId(req.params.equipmentId);
  if (!equipmentId) {
    res.status(400).json({ message: "Invalid equipment id." });
    return;
  }

  const equipment = await getDB()
    .collection<Equipment>("equipment")
    .findOne({ _id: equipmentId, status: "approved" });
  if (!equipment) {
    res.status(404).json({ message: "Equipment not found." });
    return;
  }

  await favoritesCollection().updateOne(
    { userEmail: req.user!.email, equipmentId },
    { $setOnInsert: { createdAt: new Date() } },
    { upsert: true }
  );
  res.status(201).json({ message: "Added to favorites." });
});

// Customer: remove equipment from my favorites
router.delete("/:equipmentId", verifyToken, verifyRenter, async (req, res) => {
  const equipmentId = toObjectId(req.params.equipmentId);
  if (!equipmentId) {
    res.status(400).json({ message: "Invalid equipment id." });
    return;
  }

  await favoritesCollection().deleteOne({
    userEmail: req.user!.email,
    equipmentId,
  });
  res.json({ message: "Removed from favorites." });
});

export default router;