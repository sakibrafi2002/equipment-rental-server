import { Router } from "express";
import { getDB } from "../config/db";
import { verifyToken } from "../middleware/auth";

const router = Router();

const usersCollection = () => getDB().collection("user");

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// Any logged-in user: read my profile
router.get("/", verifyToken, async (req, res) => {
  const user = await usersCollection().findOne({ email: req.user!.email });
  if (!user) {
    res.status(404).json({ message: "User not found." });
    return;
  }

  res.json({
    name: user.name ?? "",
    email: user.email,
    image: user.image ?? null,
    phone: user.phone ?? "",
    address: user.address ?? "",
    role: user.role ?? "customer",
  });
});

// Any logged-in user: update my profile
router.put("/", verifyToken, async (req, res) => {
  const name = text(req.body?.name);
  const image = text(req.body?.image);
  const phone = text(req.body?.phone);
  const address = text(req.body?.address);

  if (name.length < 2 || name.length > 60) {
    res.status(400).json({ message: "Name must be between 2 and 60 characters." });
    return;
  }
  if (image && !/^https?:\/\//.test(image)) {
    res.status(400).json({ message: "Image must be a valid http(s) link." });
    return;
  }
  if (phone && !/^[0-9+()\-\s]{7,20}$/.test(phone)) {
    res.status(400).json({ message: "Please enter a valid phone number." });
    return;
  }
  if (address.length > 200) {
    res.status(400).json({ message: "Address can be at most 200 characters." });
    return;
  }

  await usersCollection().updateOne(
    { email: req.user!.email },
    { $set: { name, image: image || null, phone, address, updatedAt: new Date() } }
  );
  res.json({ message: "Profile updated." });
});

export default router;