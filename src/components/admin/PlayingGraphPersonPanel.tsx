import type { PlayingGraphPerson } from "@/lib/playing-graph";
import { clusterColor, countOf } from "./playingGraphDisplay";

/** The figures for the Person selected on the canvas. */
export default function PlayingGraphPersonPanel({
  person,
  onClose,
}: {
  person: PlayingGraphPerson;
  onClose: () => void;
}) {
  return (
    <aside
      aria-label={`Details for ${person.label}`}
      className="absolute top-2 right-2 bottom-2 w-72 max-w-[calc(100%-1rem)] overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950/95 p-4 text-sm text-zinc-300"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-zinc-100 break-words">{person.label}</h3>
          <p className="text-xs text-zinc-500">
            {person.userId === null ? "No account" : "Has an account"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="-mt-1 -mr-1 rounded px-2 py-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
        >
          ✕
        </button>
      </div>

      <p
        className="mt-3 flex items-center gap-2 font-medium"
        style={{ color: clusterColor(person.cluster) }}
      >
        <span
          className="inline-block w-3 h-3 rounded-full"
          style={{ backgroundColor: clusterColor(person.cluster) }}
        />
        Playing cluster {person.cluster}
      </p>

      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
        <dt className="text-zinc-400">Sessions attended</dt>
        <dd className="text-right tabular-nums text-zinc-100">{person.sessionsAttended}</dd>
        <dt className="text-zinc-400">People sat with</dt>
        <dd className="text-right tabular-nums text-zinc-100">{person.peopleSatWith}</dd>
        {person.playerCount !== null && (
          <>
            <dt className="text-zinc-500">Players on their list</dt>
            <dd className="text-right tabular-nums text-zinc-400">{person.playerCount}</dd>
          </>
        )}
      </dl>

      <h4 className="mt-4 text-xs font-medium text-zinc-500">Held as a player by</h4>
      {person.heldBy.length > 0 ? (
        <ul className="mt-1 space-y-0.5">
          {person.heldBy.map((holder, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="text-zinc-100">{holder.username}</span>
              <span className="text-zinc-400 text-right break-words min-w-0">
                as “{holder.playerName}”
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-zinc-500">No user holds a player for them.</p>
      )}

      <h4 className="mt-4 text-xs font-medium text-zinc-500">Plays most with</h4>
      {person.topCoAttendees.length > 0 ? (
        <ol className="mt-1 space-y-0.5">
          {person.topCoAttendees.map((other) => (
            <li key={other.personId} className="flex justify-between gap-3">
              <span className="text-zinc-100 break-words min-w-0">{other.label}</span>
              <span className="tabular-nums text-zinc-400 whitespace-nowrap">
                {countOf(other.sharedSessions, "session")}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-1 text-zinc-500">Nobody yet.</p>
      )}
    </aside>
  );
}
