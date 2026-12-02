import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";

let _db: NodePgDatabase<typeof schema> | null = null;

/**
 * Lazy singleton: không kết nối (hay đọc env) ở lúc build.
 * Lần gọi API đầu tiên mới tạo pool.
 */
export function getDb(): NodePgDatabase<typeof schema> {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("Missing required environment variable: DATABASE_URL");
    }
    const pool = new Pool({
      connectionString: url,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    _db = drizzle(pool, { schema });
  }
  return _db;
}
