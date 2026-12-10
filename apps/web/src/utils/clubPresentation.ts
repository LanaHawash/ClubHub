import type { ClubScope } from '../api/clubs.types'

// Kept for existing ClubPage.tsx compatibility; card covers use Figma tone pairs.
export const coverColors: Record<string, string> = {
  "Language Resource Center": "bg-lilac",
  "Engineers Without Borders": "bg-mint",
  "Institute of Electrical and Electronics Engineers": "bg-butter",
  "Palestinian Medical Students' Association": "bg-rose/30",
  "Medical Laboratory Students' Association": "bg-paper-2",
};

export function scopeLabel(scope: ClubScope): string {
  return scope === "major"
    ? "By major"
    : scope === "faculty"
      ? "By faculty"
      : "General interest";
}

// Color pairs copied from Figma's data.ts, never randomly generated at render time.
// The original demo clubs have their specified pair; new DB clubs use a deterministic pair.
const FIGMA_TONES = [
  ["#2a1744", "#f5d968"],
  ["#ef6c9c", "#1a1028"],
  ["#cdbcff", "#241539"],
  ["#a8e6cf", "#16342a"],
  ["#f5d968", "#241539"],
  ["#f9d3e1", "#5a1333"],
  ["#241539", "#ef6c9c"],
  ["#7a1f3d", "#f9d3e1"],
  ["#f5d968", "#1a1028"],
] as const;
export function clubTone(clubId: string): readonly [string, string] {
  let hash = 0;
  for (const char of clubId)
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return FIGMA_TONES[(hash >>> 0) % FIGMA_TONES.length];
}

// Figma's original acronym/cover sizing behavior (no arbitrary letter color).
export function getClubInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(
      (w) =>
        /^[A-Za-z0-9]/.test(w) &&
        !["of", "the", "and", "for"].includes(w.toLowerCase()),
    )
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}
