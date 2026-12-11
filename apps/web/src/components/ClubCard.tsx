import { ArrowUpRight, Check, Lock, Users } from 'lucide-react'
import type { ClubCardData, ClubBadgeStatus } from '../api/clubs.types'
import { clubTone, getClubInitials } from '../utils/clubPresentation'

export function ClubCover({
  club,
  className = "",
  big = false,
}: {
  club: ClubCardData;
  className?: string;
  big?: boolean;
}) {
  const [bg, fg] = club.tone ?? clubTone(club.id);
  const initials = getClubInitials(club.name);
  const size = big
    ? initials.length <= 2
      ? "text-[16rem]"
      : initials.length === 3
        ? "text-[11rem]"
        : "text-[8rem]"
    : initials.length <= 2
      ? "text-[8rem]"
      : initials.length === 3
        ? "text-[6rem]"
        : "text-[4.5rem]";
  return (
    <div
      className={`relative isolate overflow-hidden ${className}`}
      style={{ background: bg, color: fg }}
    >
      {club.imageUrl && (
        <img
          src={club.imageUrl}
          alt=""
          loading="lazy"
          className="absolute inset-0 -z-10 h-full w-full object-cover opacity-40 mix-blend-multiply"
        />
      )}
      <span
        aria-hidden="true"
        className={`absolute -bottom-6 -right-1 select-none font-display italic leading-none opacity-90 ${size}`}
      >
        {initials}
      </span>
    </div>
  );
}

type ClubCardProps = {
  club: ClubCardData;
  onClick?: () => void;
  isPlaceholder?: boolean;
  badgeStatus?: ClubBadgeStatus;
  i?: number;
};
export default function ClubCard({
  club,
  onClick,
  isPlaceholder = false,
  badgeStatus = null,
  i = 0,
}: ClubCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      style={{ animationDelay: `${i * 60}ms` }}
      className="anim-rise group flex w-full flex-col overflow-hidden rounded-3xl border border-ink/10 bg-card text-left transition duration-300 hover:-translate-y-1 hover:shadow-[0_18px_40px_-18px_rgba(26,16,40,0.35)] disabled:cursor-default"
    >
      <div className="relative">
        <ClubCover club={club} className="h-40" />
        <span className="absolute right-3 top-3 rounded-full bg-card/95 px-3 py-1 text-xs font-bold shadow-sm">
          {club.registrationStatus === "SCHEDULED"
            ? "Registration scheduled"
            : club.registrationStatus === "CLOSED" ||
                club.registrationStatus === "CLOSED_EARLY"
              ? "Registration closed"
              : (club.registrationStatus === "OPEN" ||
                    club.registrationStatus === "ALWAYS_OPEN") &&
                  club.membershipPrice !== null &&
                  club.membershipCurrency
                ? `From ${club.membershipPrice} ${club.membershipCurrency}`
                : "Fee unavailable"}
        </span>
        {isPlaceholder && (
          <span className="absolute left-3 top-3 rounded-full bg-butter px-3 py-1 text-xs font-bold">
            Preview
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-paper-2 px-2.5 py-1 text-xs font-semibold">
            {club.scope}
          </span>
          {badgeStatus === "member" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-xs font-semibold text-[#16342a]">
              <Check size={12} strokeWidth={3} /> Member
            </span>
          )}
          {badgeStatus === "pending" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-butter px-2.5 py-1 text-xs font-semibold">
              Pending
            </span>
          )}
          {badgeStatus === "not-eligible" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-ink/10 px-2.5 py-1 text-xs font-semibold">
              <Lock size={11} /> Not eligible
            </span>
          )}
        </div>
        <h3 className="mt-3 font-display text-[1.7rem] leading-[1.05]">
          {club.name}
        </h3>
        <p className="mt-2 line-clamp-2 text-sm text-ink-2">
          {club.description}
        </p>
        <div className="mt-auto flex items-center justify-between pt-5 text-sm">
          <span className="inline-flex items-center gap-1.5 text-ink-2">
            <Users size={14} />{" "}
{club.members === undefined
  ? "Members unavailable"
  : `${club.members.toLocaleString("en-US")} ${
      club.members === 1 ? "member" : "members"
    }`}
          </span>
          <span
            aria-hidden="true"
            className="grid size-9 place-items-center rounded-full bg-ink text-paper transition group-hover:bg-rose group-hover:text-white"
          >
            <ArrowUpRight size={16} />
          </span>
        </div>
      </div>
    </button>
  );
}
