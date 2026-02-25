import fs from "fs";
import Papa from "papaparse";
import { db } from "../src/lib/db";

async function migrate() {
  console.log("Starting migration...");

  // Create table
  await db.execute(`
    CREATE TABLE IF NOT EXISTS sources (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      country TEXT NOT NULL,
      type TEXT NOT NULL,
      pollutants TEXT NOT NULL,
      rate_peak REAL NOT NULL,
      rate_normal REAL NOT NULL,
      height REAL NOT NULL
    )
  `);

  const csvData = fs.readFileSync("./sources.csv", "utf8");
  const parsed = Papa.parse(csvData, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
  });

  const sources = parsed.data as any[];

  console.log(`Found ${sources.length} sources in CSV. Migrating...`);

  for (const source of sources) {
    try {
      await db.execute({
        sql: `INSERT OR REPLACE INTO sources (id, name, lat, lon, country, type, pollutants, rate_peak, rate_normal, height)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          source.id,
          source.name,
          source.lat,
          source.lon,
          source.country,
          source.type,
          source.pollutants,
          source.rate_peak,
          source.rate_normal,
          source.height,
        ],
      });
    } catch (error) {
      console.error(`Error migrating source ${source.id}:`, error);
    }
  }

  console.log("Migration complete!");
}

migrate().catch(console.error);
