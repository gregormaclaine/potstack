import { getSearchSnippets } from "@/lib/session-filtering";
import type { UnifiedSession } from "@/types";

const FIELD_LABELS = { notes: "Notes", location: "Location" };

/** Shows why a session matched a free-text search, with the searched words highlighted. */
export default function SearchSnippets({ session, text }: { session: UnifiedSession; text: string }) {
  return getSearchSnippets(session, text).map(({ field, parts, cutBefore, cutAfter }) => (
    <p key={field} className="mt-1 max-w-md text-xs text-zinc-500 [overflow-wrap:anywhere]">
      <span className="text-zinc-600">{FIELD_LABELS[field]}: </span>
      {cutBefore && "…"}
      {parts.map((part, i) =>
        part.matched
          ? <mark key={i} className="rounded-sm bg-amber-400/20 text-amber-200">{part.text}</mark>
          : part.text
      )}
      {cutAfter && "…"}
    </p>
  ));
}
