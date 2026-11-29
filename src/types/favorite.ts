import { ObjectId } from "mongodb";

export interface Favorite {
  userEmail: string;
  equipmentId: ObjectId;
  createdAt: Date;
}