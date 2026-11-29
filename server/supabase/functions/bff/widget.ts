// What the home-screen widgets show, in one small response: the member, the next few
// meetings, and the latest plenary vote. The widget calls this itself on its own refresh,
// so it carries only what fits on the widget.
//
// The party comparison is never sent here, switch or no switch: a widget has no room for
// the method that has to go with it.

import { loadPartyBook } from "./parties.ts";
import { loadIncumbent, scheduleItem, upcoming } from "./schedule.ts";
import { buildVotes } from "./votes.ts";
import type { ReadStore } from "./store.ts";
import { kstToday } from "../_shared/dates.ts";

export const WIDGET_DAYS = 14;
export const WIDGET_ITEMS = 3;

export async function buildWidget(store: ReadStore, districtId: string, now: Date) {
  const member = await loadIncumbent(store, districtId);
  const [{ rows, source }, votes, book] = await Promise.all([
    upcoming(store, member, now, WIDGET_DAYS),
    buildVotes(store, districtId, 1, false),
    loadPartyBook(store),
  ]);
  const vote = votes.items[0];
  return {
    member: {
      name: member.name,
      party: member.party,
      partyInfo: book.info(member.party, kstToday(now)),
    },
    next: rows.slice(0, WIDGET_ITEMS).map(scheduleItem),
    // Each block keeps its own source: the widget shows "기준" per block.
    scheduleSource: source,
    lastVote: vote
      ? {
        billName: vote.billName as string,
        result: vote.result as string,
        votedOn: vote.votedOn as string,
        billUrl: vote.billUrl as string,
      }
      : null,
    voteSource: votes.source,
  };
}
