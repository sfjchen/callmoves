// Hidden blind labeling page (/label?k=<LABEL_KEY>, not in the nav): 1 flagged price event at a time with its price
// path and the 5 minutes of transcript before it, without anything CallMoves ranked or scored. ?o=<n> skips the first
// n unlabeled flags, ?f=<flag id> reopens 1 flag (saved or not) to change its answer.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LabelView from "@/components/label-view";
import { FLAGS, keyOk, labeledIds, queueOrder, savedLabel } from "@/lib/labels";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Label | CallMoves", robots: { index: false, follow: false } };

/**
 * Renders the requested flag, else the next unlabeled flag in queue order after the skipped ones, with my progress,
 * or a done note, and 404s without the key.
 */
export default async function LabelPage({ searchParams }: PageProps<"/label">) {
  const sp = await searchParams;
  if (!keyOk(sp.k)) notFound();
  const k = String(sp.k);
  const done = await labeledIds();
  const skip = Math.max(0, Math.floor(Number(sp.o)) || 0);
  const asked = typeof sp.f === "string" ? FLAGS.find((f) => f.id === sp.f) : undefined;
  if (asked) {
    return <LabelView key={asked.id} flag={asked} k={k} done={done.size} total={FLAGS.length} offset={skip}
      prior={await savedLabel(asked.id)} />;
  }
  const todo = FLAGS.filter((f) => !done.has(f.id)).sort((a, b) => queueOrder(a.id) - queueOrder(b.id));
  if (todo.length === 0) {
    return <p className="mx-auto max-w-3xl">All {FLAGS.length} flags are labeled. Thank you.</p>;
  }
  const o = Math.min(skip, todo.length - 1);
  return <LabelView key={todo[o].id} flag={todo[o]} k={k} done={done.size} total={FLAGS.length} offset={o} />;
}
