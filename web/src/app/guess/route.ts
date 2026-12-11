// Guess-the-move entry: sends the reader to a random call in guess mode, one they have not guessed while any is left.
import { NextResponse, type NextRequest } from "next/server";
import { getCall, listCalls } from "@/lib/data";
import { dir } from "@/lib/format";
import { guessOrder } from "@/lib/guess";

/**
 * GET /guess -> redirect to /calls/<id>?guess=1 for the next call in the fixed beat/trail mix (guessOrder) whose top
 * moment moved (not flat) and is not in the cm_guesses cookie the replay writes, or a random one once all are
 * guessed. A call read at the next open has no in-call move, so its page opens as a plain replay.
 */
export async function GET(req: NextRequest) {
  let seen: Record<string, boolean> = {};
  try {
    const raw: unknown = JSON.parse(req.cookies.get("cm_guesses")?.value ?? "{}");
    if (raw && typeof raw === "object" && !Array.isArray(raw)) seen = raw as Record<string, boolean>;
  } catch { /* a malformed cookie is empty */ }
  const all = (await listCalls()).filter((c) => c.top_moment && dir(c.top_moment.adj_ret_5m) !== "flat");
  const order = guessOrder(all.map((c) => ({ id: c.id, up: c.top_moment!.adj_ret_5m > 0 })));
  // an open-reaction call opens as a plain replay and is never guessed, so it is skipped, not served forever
  let id: string | undefined;
  for (const i of order.filter((i) => !(i in seen))) {
    if (!(await getCall(i))?.open_reaction) { id = i; break; }
  }
  id ??= all[Math.floor(Math.random() * all.length)]?.id;
  return NextResponse.redirect(new URL(id ? `/calls/${id}?guess=1` : "/", req.url));
}
