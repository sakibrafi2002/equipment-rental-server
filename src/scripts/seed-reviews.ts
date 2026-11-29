import "dotenv/config";
import { connectDB, getDB } from "../config/db";
import { Review } from "../types/review";

const SAMPLE_REVIEWS = [
  {
    customerName: "Rakib Hasan",
    rating: 5,
    comment:
      "The excavator arrived on time and in perfect condition. Booking and payment took less than five minutes.",
  },
  {
    customerName: "Mamun Mahmud",
    rating: 5,
    comment:
      "I rented a cinema camera kit for a weekend shoot. The owner was helpful and everything worked flawlessly.",
  },
  {
    customerName: "Rayhan Uddain",
    rating: 4,
    comment:
      "Great selection and fair prices. The cargo van saved us a lot of money during our office move.",
  },
  {
    customerName: "Sayem Abdullah",
    rating: 5,
    comment:
      "Renting a tractor by the month was a game changer for our small farm. Highly recommended.",
  },
  {
    customerName: "Mehedi Hasan",
    rating: 4,
    comment:
      "Clear pricing and flexible dates. The sound system was exactly what our event needed.",
  },
  {
    customerName: "Faisal Fardin",
    rating: 5,
    comment:
      "Easy to search, easy to book, and secure payment gave me real peace of mind.",
  },
];

async function seed() {
  await connectDB();
  const collection = getDB().collection<Review>("reviews");

  for (const [index, sample] of SAMPLE_REVIEWS.entries()) {
    const review: Review = {
      ...sample,
      customerImage: null,
      createdAt: new Date(Date.now() - index * 24 * 60 * 60 * 1000),
    };

    await collection.updateOne(
      { customerName: sample.customerName },
      { $setOnInsert: review },
      { upsert: true }
    );
    console.log(`Seeded review by ${sample.customerName}`);
  }
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exit(1);
  });