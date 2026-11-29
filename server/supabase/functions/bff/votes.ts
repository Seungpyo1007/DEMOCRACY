// The sitting member's plenary votes, bill by bill (#109).
//
// The record itself is the Assembly's: how the member voted, on what, and when. Next to
// it, and only while VOTE_PARTY_COMPARISON is on, each vote can carry how the rest of the
// member's party voted. That comparison waits for the legal check on showing a member's
// votes against their party's (docs/ELECTION_LAW.md), so with the switch off the field is
// not sent at all rather than sent empty.

import { ApiError } from "../_shared/envelope.ts";
import { kstToday } from "../_shared/dates.ts";
import { isPresentableSourceUrl, sourceMeta } from "../_shared/provenance.ts";
import { CURRENT_AGE } from "./builders.ts";
import type { ReadStore } from "./store.ts";

export const VOTES_DEFAULT = 30;
export const VOTES_MAX = 100;

export function parseVoteLimit(raw: string | null): number {
  if (raw === null || raw.trim() === "") return VOTES_DEFAULT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > VOTES_MAX) {
    throw new ApiError("bad_request", `limit must be an integer 1-${VOTES_MAX}.`);
  }
  return n;
}

/** How the comparison is made, sent with it so the app can show it word for word. */
export const PARTY_COMPARISON_METHOD =
  "같은 정당 현직 의원(본인 제외)의 찬성·반대·기권 중 가장 많은 표. 불참은 세지 않고, " +
  "동수면 다수 없음. 정당은 지금 소속 기준이라 표결 뒤 당적을 옮긴 의원은 다를 수 있음.";

export async function buildVotes(
  store: ReadStore,
  districtId: string,
  limit: number,
  partyComparison: boolean,
) {
  const district = await store.district(districtId);
  if (!district) throw new ApiError("not_found", "No such district.");
  const member = await store.incumbent(districtId);
  if (!member) throw new ApiError("not_found", "No sitting member for this district.");

  const votes = await store.recentVotes(member.mona_cd, CURRENT_AGE, limit);
  const ids = votes.map((v) => v.bill_id);
  const [bills, majorities] = await Promise.all([
    store.billsByIds(ids),
    partyComparison ? store.partyMajorities(member.mona_cd, ids) : Promise.resolve([]),
  ]);
  const billById = new Map(bills.map((b) => [b.bill_id, b]));
  const majorityById = new Map(majorities.map((m) => [m.bill_id, m]));

  // A vote whose bill is not stored yet has no title to show and is left out.
  const items = votes.flatMap((v) => {
    const bill = billById.get(v.bill_id);
    const link = bill && isPresentableSourceUrl(bill.detail_link) ? bill.detail_link : v.source_url;
    if (!bill || !isPresentableSourceUrl(link)) return [];
    const item: Record<string, unknown> = {
      billId: v.bill_id,
      billName: bill.bill_name,
      votedOn: kstToday(new Date(v.vote_at)),
      result: v.result,
      billUrl: link,
    };
    if (partyComparison) {
      const m = majorityById.get(v.bill_id);
      item.party = m ? { majority: m.majority, voters: m.voters } : null;
    }
    return [item];
  });

  const latest = votes.reduce<string | null>(
    (a, v) => (v.fetched_at && (!a || v.fetched_at > a) ? v.fetched_at : a),
    null,
  );
  const source = sourceMeta(votes[0]?.source_url, latest);
  return {
    name: member.name,
    items,
    source,
    ...(partyComparison
      ? { partyComparison: { party: member.party, method: PARTY_COMPARISON_METHOD } }
      : {}),
  };
}
