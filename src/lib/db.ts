import { createClient } from "@libsql/client";
import dotenv from "dotenv";

dotenv.config();

const url = process.env.TURSO_DATABASE_URL || "file:mapml.db";
const authToken = process.env.TURSO_AUTH_TOKEN;

export const db = createClient({
  url,
  authToken,
});

export interface IndustrialSource {
  id: number;
  name: string;
  lat: number;
  lon: number;
  country: string;
  type: string;
  pollutants: string;
  rate_peak: number;
  rate_normal: number;
  height: number;
}
