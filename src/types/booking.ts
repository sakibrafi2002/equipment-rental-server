import { ObjectId } from "mongodb";
import { RentalType } from "./equipment";

export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled";
export type PaymentStatus = "unpaid" | "paid";

export interface Booking {
  equipmentId: ObjectId;
  equipmentName: string;
  equipmentImage: string;
  owner: { name: string; email: string };
  customer: { name: string; email: string };
  startDate: string;
  endDate: string;
  quantity: number;
  rentalType: RentalType;
  unitPrice: number;
  billingUnits: number;
  totalAmount: number;
  contactNumber: string;
  deliveryAddress: string;
  notes: string;
  paymentStatus: PaymentStatus;
  status: BookingStatus;
  stripeSessionId: string | null;
  createdAt: Date;
  paidAt: Date | null;
}

export interface Payment {
  bookingId: ObjectId;
  customerEmail: string;
  ownerEmail: string;
  amount: number;
  currency: string;
  stripeSessionId: string;
  paymentIntentId: string | null;
  status: "succeeded";
  createdAt: Date;
}