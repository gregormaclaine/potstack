import Link from "next/link";
import { notFound } from "next/navigation";
import PageWrapper from "@/components/layout/PageWrapper";
import MatchPlayers from "@/components/matches/MatchPlayers";
import Button from "@/components/ui/Button";

interface PageProps {
  params: Promise<{ id: string }>;
}

/** Where the user Matches everyone in the Shared Sessions from one accepted Player Link. */
export default async function MatchPlayersPage({ params }: PageProps) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  return (
    <PageWrapper>
      <h1 className="text-2xl font-bold text-zinc-100">Match Players</h1>
      <MatchPlayers key={id} linkId={Number(id)} />
      <div className="mt-6 flex justify-start">
        <Link href="/players">
          <Button variant="ghost" size="sm">← Back to Players</Button>
        </Link>
      </div>
    </PageWrapper>
  );
}
