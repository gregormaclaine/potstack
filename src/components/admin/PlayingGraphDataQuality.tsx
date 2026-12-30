import type { IdentityConflict, PlayingGraphPlayerRef, PossibleSamePerson } from "@/lib/playing-graph";

/** Two read-only lists showing where the Playing Graph is incomplete or its identity data is wrong. */
export default function PlayingGraphDataQuality({
  possibleSamePerson,
  identityConflicts,
}: {
  possibleSamePerson: PossibleSamePerson[];
  identityConflicts: IdentityConflict[];
}) {
  return (
    <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <ListCard
        title="Possible same person"
        count={possibleSamePerson.length}
        description="Players of users who have played together that share a name but are not confirmed as the same person. Names never merge anyone."
        empty="No unconfirmed name matches."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-left text-xs text-zinc-500">
              <th className="pb-2 font-medium">Player</th>
              <th className="pb-2 font-medium">Player</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {possibleSamePerson.map(({ players: [first, second] }) => (
              <tr key={`${first.playerId}-${second.playerId}`}>
                <td className="py-2.5">
                  <PlayerWithHolder player={first} />
                </td>
                <td className="py-2.5">
                  <PlayerWithHolder player={second} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListCard>

      <ListCard
        title="Identity conflicts"
        count={identityConflicts.length}
        description="Players that would resolve to more than one account. The accounts are kept as separate people."
        empty="No identity conflicts."
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-left text-xs text-zinc-500">
              <th className="pb-2 font-medium">Accounts</th>
              <th className="pb-2 font-medium">Players</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {identityConflicts.map((conflict) => (
              <tr key={conflict.accounts.map((account) => account.userId).join("-")} className="align-top">
                <td className="py-2.5 text-emerald-400">
                  {conflict.accounts.map((account) => `@${account.username}`).join(" and ")}
                </td>
                <td className="py-2.5">
                  <ul className="space-y-1">
                    {conflict.players.map((player) => (
                      <li key={player.playerId}>
                        <PlayerWithHolder player={player} />
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListCard>
    </div>
  );
}

function PlayerWithHolder({ player }: { player: PlayingGraphPlayerRef }) {
  return (
    <>
      <span className="font-medium text-zinc-200">{player.name}</span>
      <span className="ml-1 text-xs text-zinc-500">({player.holderUsername})</span>
    </>
  );
}

function ListCard({
  title,
  count,
  description,
  empty,
  children,
}: {
  title: string;
  count: number;
  description: string;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
      <h3 className="mb-1 text-sm font-semibold text-zinc-300">
        {title}
        {count > 0 && (
          <span className="ml-2 rounded-full bg-amber-900/40 px-2 py-0.5 text-xs font-medium text-amber-400">
            {count}
          </span>
        )}
      </h3>
      <p className="mb-3 text-xs text-zinc-500">{description}</p>
      {count === 0 ? <p className="text-sm text-zinc-500">{empty}</p> : children}
    </div>
  );
}
