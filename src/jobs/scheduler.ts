import cron from "node-cron";
import { runBookingJobs } from "./booking.jobs";

let running = false;

export function startScheduler(): void {
  if (process.env.ENABLE_CRON === "false") {
    console.log("[jobs] Scheduler is turned off (ENABLE_CRON=false).");
    return;
  }

  // Every 10 minutes
  cron.schedule("*/10 * * * *", async () => {
    if (running) return;
    running = true;

    try {
      await runBookingJobs();
    } catch (error) {
      console.error("[jobs] Booking jobs failed:", error);
    } finally {
      running = false;
    }
  });

  console.log("[jobs] Scheduler started: booking jobs run every 10 minutes.");
}