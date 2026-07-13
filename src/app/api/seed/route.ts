import { json } from "@/lib/api";
import { execSync } from "child_process";
import path from "path";

export async function POST() {
  try {
    execSync("npx tsx prisma/seed.ts", {
      cwd: path.join(process.cwd()),
      stdio: "pipe",
    });
    return json({ ok: true, message: "Database seeded" });
  } catch (e) {
    return json(
      {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      },
      500
    );
  }
}
