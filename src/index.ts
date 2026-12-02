import "dotenv/config";
import app from "./app";
import { ensureDB } from "./config/db";
import { startScheduler } from "./jobs/scheduler";

const port = process.env.PORT || 5000;

// On your computer (or any always-on host) we listen on a port.
// On Vercel, the exported app is used directly and this block is skipped.
if (!process.env.VERCEL) {
  ensureDB()
    .then(() => {
      app.listen(port, () => {
        console.log(`Server is running on port ${port}`);
        startScheduler();
      });
    })
    .catch((error) => {
      console.error("Failed to start the server:", error);
      process.exit(1);
    });
}

export default app;