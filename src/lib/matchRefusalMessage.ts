import type { MatchRefusal } from "@/lib/matching";

/** Why a Match was refused, in words for the user who chose it. */
export function matchRefusalMessage(refusal: MatchRefusal): string {
  switch (refusal.reason) {
    case "repeated":
      return "This player was changed more than once.";
    case "own_entry":
      return "This player is you.";
    case "not_shared":
      return "This player isn't in any session shared with you.";
    case "has_account":
      return "This player is already matched through their account.";
    case "blank_name":
      return "Enter a name.";
    case "unknown_target":
      return "Target player not found.";
    case "recorder":
      return "That is your player for the user who shared these sessions, who is already in them.";
    case "taken": {
      const names = refusal.clashes.map((clash) => (clash.with === "recorder" ? "the recorder" : `"${clash.with.name}"`));
      return `That would be the same player as ${names.join(" and ")}, who is in the same session.`;
    }
  }
}
