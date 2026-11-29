// The sitting member's calendar (#109 follow-up): plenary sittings, and meetings of the
// committees they sit on now, from the Assembly's schedule feed. Committee meetings include
// subcommittees the member may not be on, so the app calls this "소속 위원회 일정" and not
// the member's own.

import { kstToday } from "../_shared/dates.ts";
import { ApiError } from "../_shared/envelope.ts";
import { sourceMeta } from "../_shared/provenance.ts";
import type { MemberRec, ReadStore, ScheduleRec } from "./store.ts";

export const SCHEDULE_DAYS_DEFAULT = 14;
export const SCHEDULE_DAYS_MAX = 31;

export function parseScheduleDays(raw: string | null): number {
  if (raw === null || raw.trim() === "") return SCHEDULE_DAYS_DEFAULT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > SCHEDULE_DAYS_MAX) {
    throw new ApiError("bad_request", `days must be an integer 1-${SCHEDULE_DAYS_MAX}.`);
  }
  return n;
}

const DAY_MS = 86_400_000;

export function scheduleItem(s: ScheduleRec) {
  return {
    id: s.id,
    kind: s.kind,
    title: s.title,
    date: s.held_on,
    // As published ("14:00", "13:00~16:00"); not parsed, so nothing is invented.
    time: s.time_text,
    meeting: s.meeting_div,
    committee: s.committee,
    place: s.place,
  };
}

export async function loadIncumbent(store: ReadStore, districtId: string): Promise<MemberRec> {
  const district = await store.district(districtId);
  if (!district) throw new ApiError("not_found", "No such district.");
  const member = await store.incumbent(districtId);
  if (!member) throw new ApiError("not_found", "No sitting member for this district.");
  return member;
}

/** Today (KST) through `days - 1` days on. */
export async function upcoming(store: ReadStore, member: MemberRec, now: Date, days: number) {
  const from = kstToday(now);
  const to = kstToday(new Date(now.getTime() + (days - 1) * DAY_MS));
  const rows = await store.memberSchedule(member.mona_cd, from, to);
  const latest = rows.reduce<string | null>(
    (a, r) => (r.fetched_at && (!a || r.fetched_at > a) ? r.fetched_at : a),
    null,
  );
  return { rows, from, to, source: sourceMeta(rows[0]?.source_url, latest) };
}

/**
 * GET /districts/{id}/schedule?days=N. `committees` names the seats the committee meetings
 * were picked by, so the app can say why a meeting is listed. An empty window has no rows
 * to take a source from, and says so with `source: null`.
 */
export async function buildSchedule(store: ReadStore, districtId: string, now: Date, days: number) {
  const member = await loadIncumbent(store, districtId);
  const [{ rows, from, to, source }, seats] = await Promise.all([
    upcoming(store, member, now, days),
    store.memberCommittees(member.mona_cd),
  ]);
  return {
    name: member.name,
    from,
    to,
    committees: seats.filter((c) => c.assembly === 22 && c.ends_on === null).map((c) =>
      c.committee
    ),
    items: rows.map(scheduleItem),
    source,
  };
}
