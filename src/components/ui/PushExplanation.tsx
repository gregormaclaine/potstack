import { clsx } from "clsx";
import { PUSH_COPY } from "@/lib/pushCopy";
import type { PushState } from "@/lib/pushDevice";

/** What a Push state means and what the user can do about it, without its title. */
export default function PushExplanation({ state }: { state: PushState }) {
  const { summary, help } = PUSH_COPY[state];
  const List = help?.ordered ? "ol" : "ul";

  return (
    <>
      <p>{summary}</p>
      {help && (
        <List className={clsx("mt-2 space-y-1 pl-5", help.ordered ? "list-decimal" : "list-disc")}>
          {help.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </List>
      )}
      {help?.closing && <p className="mt-2">{help.closing}</p>}
    </>
  );
}
