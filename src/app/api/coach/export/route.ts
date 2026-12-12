import { NextResponse } from "next/server";
import { buildExport, exportAuthorized, exportRange } from "@/lib/coach-export";
import { addDays, todayLocal } from "@/lib/dates";
import * as db from "@/lib/db";
import { planFor } from "@/lib/plan";

export const dynamic = "force-dynamic";

/** Read-only training summary for the coach. `Authorization: Bearer $COACH_READ_TOKEN`; ?from=YYYY-MM-DD&to=YYYY-MM-DD. */
export async function GET(req: Request) {
  if (!exportAuthorized(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const range = exportRange(url.searchParams.get("from"), url.searchParams.get("to"), todayLocal());
  if (!range) return NextResponse.json({ error: "bad range (YYYY-MM-DD, at most 120 days)" }, { status: 400 });
  const [overrides, statuses, acts, wellness] = await Promise.all([
    db.overridesBetween(range.from, range.to), db.statusesBetween(range.from, range.to),
    db.activitiesBetween(range.from, range.to), db.wellnessBetween(range.from, range.to),
  ]);
  const plan = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) plan.push(planFor(d, overrides));
  return NextResponse.json(buildExport(range, plan, acts, statuses, wellness), { headers: { "cache-control": "no-store" } });
}
