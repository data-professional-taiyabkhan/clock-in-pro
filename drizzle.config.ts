import { defineConfig } from "drizzle-kit";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be set in your .env file");
}

export default defineConfig({
  out: "./migrations",
  schema: "./shared/schema.ts",
  dialect: "postgresql",
  // Sign-in sessions belong to connect-pg-simple. Without this line, db:push offers to delete them.
  tablesFilter: ["!user_sessions"],
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});
