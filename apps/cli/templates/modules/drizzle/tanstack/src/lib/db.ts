import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

config({ path: ".env" }); // or .env.local

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
// An idle connection the database closes, as in a restart, is reported as an
// error, which stops the process without a listener. The pool replaces it
pool.on("error", (error) => {
  console.error("Database connection error:", error.message);
});

export const db = drizzle(pool, { schema });
