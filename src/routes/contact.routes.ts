import { Router } from "express";
import { getDB } from "../config/db";
import { ContactMessage } from "../types/contact";

const router = Router();

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

// Public: save a message from the Contact Us form
router.post("/", async (req, res) => {
  const body = req.body ?? {};

  // Honeypot: bots fill in this hidden field, real people never see it
  if (text(body.website)) {
    res.status(201).json({ message: "Thank you! Your message has been sent." });
    return;
  }

  const name = text(body.name);
  const email = text(body.email);
  const subject = text(body.subject);
  const message = text(body.message);

  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ message: "Please enter your name." });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
    res.status(400).json({ message: "Please enter a valid email address." });
    return;
  }
  if (subject.length < 3 || subject.length > 120) {
    res.status(400).json({ message: "Please enter a subject (3 to 120 characters)." });
    return;
  }
  if (message.length < 10 || message.length > 2000) {
    res.status(400).json({ message: "Your message must be 10 to 2000 characters." });
    return;
  }

  const contact: ContactMessage = {
    name,
    email,
    subject,
    message,
    createdAt: new Date(),
  };
  await getDB().collection<ContactMessage>("contacts").insertOne(contact);

  res.status(201).json({ message: "Thank you! Your message has been sent." });
});

export default router;