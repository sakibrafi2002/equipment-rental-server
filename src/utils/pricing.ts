import { RentalType } from "../types/equipment";

const DAY_MS = 24 * 60 * 60 * 1000;

export function isDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Both the start day and the end day are counted
export function countDays(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  return Math.round((end - start) / DAY_MS) + 1;
}

// Rental periods are rounded up to a whole day, week or month
export function billingUnits(rentalType: RentalType, days: number): number {
  if (rentalType === "Weekly") return Math.ceil(days / 7);
  if (rentalType === "Monthly") return Math.ceil(days / 30);
  return days;
}