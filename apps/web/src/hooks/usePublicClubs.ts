import { useCallback, useEffect, useState } from 'react'
import type { Club, PaginatedClubsResponse } from '../api/clubs.types'
import { clubTone } from '../utils/clubPresentation'

// Shared by Home and Directory: keep live NestJS/PostgreSQL records.
export function useClubs() {
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch("/api/clubs?page=1&limit=100", {
          signal: controller.signal,
        });
        if (!response.ok)
          throw new Error(
            "Could not load clubs. Check that the API is running.",
          );
        const first: PaginatedClubsResponse = await response.json();
        const all = [...first.data];
        for (let page = 2; page <= first.meta.totalPages; page++) {
          const next = await fetch(`/api/clubs?page=${page}&limit=100`, {
            signal: controller.signal,
          });
          if (!next.ok) throw new Error("Could not load additional clubs.");
          const result: PaginatedClubsResponse = await next.json();
          all.push(...result.data);
        }
        const activeClubs = all.filter((c) => c.status === "ACTIVE");

        const active: Club[] = await Promise.all(
          activeClubs.map(async (c) => {
            let membershipPrice: string | null = null;
            let membershipCurrency: string | null = null;
            let registrationStatus: string | null = null;

            try {
              const response = await fetch(
                `/api/clubs/${c.id}/membership/availability`,
                { signal: controller.signal },
              );

              if (response.ok) {
                const availability: {
                  status: string;
                  effectiveFees: {
                    firstTimeFee: string;
                    renewalFee: string;
                    currency: string;
                  } | null;
                } = await response.json();

                registrationStatus = availability.status;

                if (availability.effectiveFees) {
                  const firstTime = Number(
                    availability.effectiveFees.firstTimeFee,
                  );
                  const renewal = Number(availability.effectiveFees.renewalFee);

                  if (
                    Number.isFinite(firstTime) &&
                    Number.isFinite(renewal) &&
                    firstTime > 0 &&
                    renewal > 0
                  ) {
                    membershipPrice = Math.min(firstTime, renewal).toFixed(2);
                    membershipCurrency = availability.effectiveFees.currency;
                  }
                }
              }
            } catch (error) {
              if (controller.signal.aborted) throw error;
              // Preserve the club card even if pricing is unavailable.
            }

            return {
              id: c.id,
              name: c.name,
              description: c.description,
              scope:
                c.classification === "MAJOR_BASED"
                  ? "major"
                  : c.classification === "FACULTY_BASED"
                    ? "faculty"
                    : "general",
              imageUrl: c.logoUrl || undefined,
              members: c.memberCount,
              labels: (c.labels ?? []).map((x) => x.label.name),
              eligibleMajors: (c.eligibleMajors ?? []).map((x) => x.major.name),
              facultyName: c.faculty?.name ?? null,
              membershipPrice,
              membershipCurrency,
              registrationStatus,
              tone: clubTone(c.id),
            };
          }),
        );
        if (!controller.signal.aborted) {
          setClubs(active);
          setError(null);
        }
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(
            reason instanceof Error ? reason.message : "Could not load clubs",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { clubs, loading, error, retry };
}
