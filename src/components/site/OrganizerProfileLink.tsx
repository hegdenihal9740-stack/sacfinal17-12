import { Link } from "@tanstack/react-router";

export function OrganizerProfileLink({
  userId,
  username,
  className = "",
}: {
  userId: string;
  username?: string | null | undefined;
  className?: string;
}) {
  return (
    <Link
      to="/u/$handle"
      params={{ handle: userId }}
      aria-label={`View organizer profile${username ? ` @${username}` : ""}`}
      className={`inline-flex max-w-full break-all text-xs font-semibold text-foreground/80 underline decoration-dotted underline-offset-2 transition-colors hover:text-primary ${className}`}
    >
      {username ? `@${username}` : "View organizer profile"}
    </Link>
  );
}
