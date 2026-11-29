// The sitting member's page (#109): names, SNS links and committee seats, from what
// KoreaPoliticsAPI gathered out of the Assembly's open data. Only records, each block with
// its source; nothing here is scored or ranked.

import { ApiError } from "../_shared/envelope.ts";
import { sourceMeta } from "../_shared/provenance.ts";
import type { MemberCommitteeRec, ReadStore } from "./store.ts";

/** The link kinds KPA uses, in the order shown. An unknown kind goes last under its key. */
const LINK_LABELS: [string, string][] = [
  ["homepage", "홈페이지"],
  ["blog", "블로그"],
  ["facebook", "페이스북"],
  ["youtube", "유튜브"],
  ["instagram", "인스타그램"],
  ["twitter", "X"],
];

export function memberLinks(links: Record<string, string> | null) {
  const entries = Object.entries(links ?? {});
  const rank = (kind: string) => {
    const i = LINK_LABELS.findIndex(([k]) => k === kind);
    return i < 0 ? LINK_LABELS.length : i;
  };
  return entries
    .filter(([, url]) => /^https?:\/\//.test(url))
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([kind, url]) => ({
      kind,
      label: LINK_LABELS.find(([k]) => k === kind)?.[1] ?? kind,
      url,
    }));
}

const kstDay = (date: string) => `${date}T00:00:00+09:00`;

function committeesBlock(rows: MemberCommitteeRec[]) {
  if (rows.length === 0) return null;
  // The rows come from one KPA file; the latest check speaks for all of them.
  const latest = rows.reduce((a, b) => (b.checked_at > a.checked_at ? b : a));
  const source = sourceMeta(latest.source_url, kstDay(latest.checked_at));
  if (!source) return null;
  return {
    items: rows.map((c) => ({
      assembly: c.assembly,
      name: c.committee,
      startsOn: c.starts_on,
      endsOn: c.ends_on,
    })),
    source,
  };
}

/**
 * GET /districts/{id}/member. A member KPA has no profile for still gets the page, with
 * profile and committees null, so a gap in KPA is shown as one and not as an error.
 */
export async function buildMember(store: ReadStore, districtId: string) {
  const district = await store.district(districtId);
  if (!district) throw new ApiError("not_found", "No such district.");
  const member = await store.incumbent(districtId);
  const source = member ? sourceMeta(member.source_url, member.fetched_at) : null;
  if (!member || !source) throw new ApiError("not_found", "No sitting member for this district.");

  const [profile, committees] = await Promise.all([
    store.memberProfile(member.mona_cd),
    store.memberCommittees(member.mona_cd),
  ]);
  const profileSource = profile ? sourceMeta(profile.source_url, kstDay(profile.checked_at)) : null;

  return {
    name: member.name,
    source,
    profile: profile && profileSource
      ? {
        nameHanja: profile.name_hanja,
        nameEn: profile.name_en,
        links: memberLinks(profile.links),
        source: profileSource,
      }
      : null,
    committees: committeesBlock(committees),
  };
}
