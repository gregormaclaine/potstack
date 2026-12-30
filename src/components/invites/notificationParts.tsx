import Tooltip from "@/components/ui/Tooltip";
import { formatDate } from "@/lib/formatters";

/** What the cards of the Notification feed share. */

export function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

export function AdminIdBadge({ id }: { id: number }) {
  return (
    <Tooltip
      label="Notification ID"
      content={`ID: ${id}`}
      className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-zinc-800 text-[10px] text-zinc-500 hover:text-zinc-300 cursor-help"
    >
      #
    </Tooltip>
  );
}
