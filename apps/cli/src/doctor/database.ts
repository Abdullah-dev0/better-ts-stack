import fs from "fs-extra";
import path from "node:path";
import type { Client } from "pg";

import type { Database } from "../types";
import type { Check } from "./index";

async function prismaMigrations(
  client: Client,
  dir: string,
  schema: string
): Promise<Check | undefined> {
  const folder = path.join(dir, "prisma/migrations");
  if (!(await fs.pathExists(folder))) return;
  const names: string[] = [];
  for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
    if (
      entry.isDirectory() &&
      (await fs.pathExists(path.join(folder, entry.name, "migration.sql")))
    ) {
      names.push(entry.name);
    }
  }
  if (!names.length) return;

  const { escapeIdentifier } = await import("pg");
  const table = escapeIdentifier(schema) + '."_prisma_migrations"';
  const { rows } = await client
    .query<{ migration_name: string; finished_at: Date | null }>(
      `SELECT migration_name, finished_at FROM ${table} WHERE rolled_back_at IS NULL`
    )
    .catch(emptyHistory);
  const failed = rows.filter((row) => !row.finished_at);
  if (failed.length) {
    return {
      status: "fail",
      message: `Unfinished Prisma migrations: ${failed.map((row) => row.migration_name).join(", ")}`,
    };
  }
  const applied = new Set(rows.map((row) => row.migration_name));
  return migrationStatus(
    "Prisma",
    names.filter((name) => !applied.has(name))
  );
}

// Drizzle's PostgreSQL migrator uses the last applied journal timestamp.
async function drizzleMigrations(client: Client, dir: string) {
  for (const folder of ["migrations", "drizzle"]) {
    const journal = path.join(dir, folder, "meta/_journal.json");
    if (!(await fs.pathExists(journal))) continue;
    const { entries } = (await fs.readJson(journal)) as {
      entries: { when: number; tag: string }[];
    };
    const { rows } = await client
      .query<{ latest: string | null }>(
        "SELECT max(created_at) AS latest FROM drizzle.__drizzle_migrations"
      )
      .catch(emptyHistory);
    const latest = Number(rows[0]?.latest ?? 0);
    return migrationStatus(
      "Drizzle",
      entries.filter((entry) => entry.when > latest).map((entry) => entry.tag)
    );
  }
  return undefined;
}

// A new database has no history table until the first migration.
function emptyHistory(error: NodeJS.ErrnoException): { rows: never[] } {
  if (error.code !== "42P01") throw error;
  return { rows: [] };
}

function migrationStatus(orm: string, pending: string[]): Check {
  return pending.length
    ? {
        status: "warn",
        message: `Pending ${orm} migrations: ${pending.join(", ")}`,
      }
    : { status: "pass", message: `No pending ${orm} migrations` };
}

async function postgres(
  url: string,
  database: Database,
  dir: string
): Promise<Check[]> {
  const { Client } = await import("pg");
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
    await client.query("SELECT 1");
    const checks: Check[] = [
      { status: "pass", message: "PostgreSQL connection verified" },
    ];
    try {
      let migration;
      if (database === "prisma") {
        const schema = new URL(url).searchParams.get("schema") || "public";
        migration = await prismaMigrations(client, dir, schema);
      } else if (database === "drizzle") {
        migration = await drizzleMigrations(client, dir);
      }
      if (migration) checks.push(migration);
    } catch {
      checks.push({
        status: "warn",
        message:
          "Could not read migration history. Check the migration files and database permissions",
      });
    }
    return checks;
  } finally {
    await client.end();
  }
}

export async function checkDatabase(
  url: string,
  database: Database,
  dir: string
): Promise<Check[]> {
  const mongo = /^mongodb(\+srv)?:\/\//i.test(url);
  try {
    if (mongo) {
      const { MongoClient } = await import("mongodb");
      const client = new MongoClient(url);
      try {
        await client.db().command({ ping: 1 });
        return [{ status: "pass", message: "MongoDB ping succeeded" }];
      } finally {
        await client.close();
      }
    }
    if (/^postgres(ql)?:\/\//i.test(url))
      return await postgres(url, database, dir);
    return [
      {
        status: "warn",
        message:
          "Database check needs a PostgreSQL or MongoDB connection string",
      },
    ];
  } catch {
    // Driver errors can include credentials and host names.
    return [
      {
        status: "fail",
        message: `${mongo ? "MongoDB" : "PostgreSQL"} connection failed. Check the server, URL and credentials`,
      },
    ];
  }
}
