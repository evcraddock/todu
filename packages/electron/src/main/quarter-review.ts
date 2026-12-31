import type { QuarterPlanInput, QuarterReviewInput } from "@todu/core";
import type { Todu } from "@todu/engine";

type QuarterEvidence = Extract<
  Awaited<ReturnType<Todu["planning"]["getQuarterEvidence"]>>,
  { ok: true }
>["value"];

/** Keep records intact unless a single record exceeds the entire batch budget. */
function* encodeRecord(
  kind: string,
  index: number,
  value: unknown,
  budget: number,
): Generator<string> {
  const record = JSON.stringify({ kind, value });
  if (Buffer.byteLength(record) <= budget) {
    yield record;
    return;
  }

  // Measure the escaped fragment, not the original text. Keep Unicode pairs together.
  let part = 0;
  function* split(fragment: string): Generator<string> {
    const encoded = JSON.stringify({ kind, index, part, fragment });
    if (Buffer.byteLength(encoded) <= budget) {
      yield encoded;
      part++;
      return;
    }
    let middle = Math.floor(fragment.length / 2);
    if (/[\uDC00-\uDFFF]/.test(fragment[middle])) middle--;
    if (middle <= 0) throw new Error("The selected model cannot fit a quarter evidence fragment.");
    yield* split(fragment.slice(0, middle));
    yield* split(fragment.slice(middle));
  }
  yield* split(JSON.stringify(value));
}

function* batches(collections: Record<string, readonly unknown[]>, budget: number) {
  let records: string[] = [];
  let bytes = 2; // The enclosing JSON array.
  for (const [kind, values] of Object.entries(collections)) {
    for (const [index, value] of values.entries()) {
      for (const record of encodeRecord(kind, index, value, budget - 2)) {
        const size = Buffer.byteLength(record);
        if (records.length && bytes + 1 + size > budget) {
          yield `[${records.join(",")}]`;
          records = [];
          bytes = 2;
        }
        bytes += size + (records.length ? 1 : 0);
        records.push(record);
      }
    }
  }
  if (records.length) yield `[${records.join(",")}]`;
}

/** Both quarterly workflows use the same ceiling in the worker and at the provider. */
export function quarterReviewOutputLimit(contextWindow: number) {
  return Math.min(8192, Math.floor(contextWindow / 4));
}

/** Only evidence is condensed. The final review always sees the user's original words. */
export async function quarterReviewContent(
  originalPlan: QuarterPlanInput | null,
  reflections: Omit<QuarterReviewInput, "analysis">,
  evidence: QuarterEvidence,
  contextWindow: number,
  summarize: (content: string) => Promise<string>,
): Promise<string> {
  // Allow one token per UTF-8 byte even for dense identifiers and punctuation.
  // The longer prompt is ~3.9 KB. Allow extra framing space, scaling down on small models.
  const instructions = Math.min(4608, Math.ceil(contextWindow / 4));
  const budget = Math.min(
    256_000,
    contextWindow - instructions - quarterReviewOutputLimit(contextWindow),
  );
  const direct = JSON.stringify({ originalPlan, reflections, ...evidence });
  if (Buffer.byteLength(direct) <= budget) return direct;

  const { bounds, counts, evidenceLimits, ...collections } = evidence;
  const finalInput = (evidenceSummaries: string[]) =>
    JSON.stringify({
      originalPlan,
      reflections,
      bounds,
      counts,
      evidenceLimits,
      journalEntryCount: evidence.journal.length,
      evidenceSummaries,
    });
  if (Buffer.byteLength(finalInput([])) >= budget) {
    throw new Error("The original plan and reflections need a model with a larger context window.");
  }

  let inputs: Record<string, readonly unknown[]> = collections;
  let previousSize = Infinity;
  // Summaries can themselves span multiple requests. Bound the work even for a verbose model.
  for (let round = 0; round < 8; round++) {
    const summaries: string[] = [];
    for (const batch of batches(inputs, budget)) {
      const summary = await summarize(batch);
      if (!summary.trim()) throw new Error("The model returned an empty quarter evidence summary.");
      summaries.push(summary);
    }
    const content = finalInput(summaries);
    const size = Buffer.byteLength(content);
    if (size <= budget) return content;
    if (size >= previousSize) break;
    previousSize = size;
    inputs = { evidenceSummaries: summaries };
  }
  throw new Error("The model could not condense all quarter evidence enough for the final review.");
}
