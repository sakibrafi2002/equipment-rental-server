import { MongoClient, Db } from "mongodb";

let client: MongoClient;
let db: Db;

export async function connectDB(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is missing in the .env file");
  }

  client = new MongoClient(uri);
  await client.connect();

  db = client.db(process.env.DB_NAME || "equipment_rental");
  console.log("Connected to MongoDB");
  return db;
}

export function getDB(): Db {
  if (!db) {
    throw new Error("Database is not connected. Call connectDB() first.");
  }
  return db;
}

let connecting: Promise<Db> | null = null;

// Connects once and reuses the connection while the function stays warm
export function ensureDB(): Promise<Db> {
  if (!connecting) {
    connecting = connectDB().catch((error) => {
      connecting = null;
      throw error;
    });
  }
  return connecting;
}