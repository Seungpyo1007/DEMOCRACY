// The sitting member's calendar and the widget snapshot.

import { assertEquals } from "@std/assert";
import { validateSchedule, validateWidget } from "./contract.ts";
import { createHandler } from "./handler.ts";
import { MemoryStore } from "./store.ts";
import { parseScheduleDays } from "./schedule.ts";
import { signedOut } from "../../../testdata/fake_auth.ts";
import { fakeUpstream } from "../../../testdata/fake_upstream.ts";
import { MAPO_A, MAPO_B, NOW, runPipeline, toTables } from "../../../testdata/pipeline.ts";

async function setup(votePartyComparison = false) {
  const { db } = await runPipeline();
  const handler = createHandler({
    store: new MemoryStore(toTables(db)),
    fetch: fakeUpstream().fetch,
    jusoKey: "J",
    vworldKey: "V",
    now: () => NOW,
    votePartyComparison,
    ...signedOut(),
  });
  return async (path: string) => {
    const res = await handler(new Request(`https://ref.supabase.co/functions/v1/bff${path}`));
    return { status: res.status, body: await res.json() };
  };
}

type Item = { date: string; kind: string; committee: string | null; meeting: string | null };
const brief = (items: Item[]) =>
  items.map((i) => [i.date, i.kind, i.committee ?? "", i.meeting ?? ""].join(" "));

Deno.test("schedule: plenary sittings and the member's current committee only", async () => {
  const get = await setup();
  const { status, body } = await get(`/districts/${MAPO_B}/schedule`);
  assertEquals(status, 200);
  assertEquals(validateSchedule(body.data), []);
  assertEquals(body.data.committees, ["행정안전위원회"]);
  assertEquals([body.data.from, body.data.to], ["2026-09-24", "2026-10-07"]);
  // 국토교통위원회 was a 21대 seat; the 09-10 meeting is past; 기자회견 and 국회행사 are not kept;
  // the 10-02 sitting came back under the 09 month query and was dropped as another month's.
  assertEquals(brief(body.data.items), [
    "2026-09-25 본회의  본회의",
    "2026-09-29 위원회 행정안전위원회 전체회의",
    "2026-09-30 위원회 행정안전위원회 법안심사제1소위원회",
  ]);
  assertEquals(body.data.items[0].time, "14:00");
});

Deno.test("schedule: a member with no seats on record still gets the plenary sittings", async () => {
  const get = await setup();
  const { body } = await get(`/districts/${MAPO_A}/schedule`);
  assertEquals(validateSchedule(body.data), []);
  assertEquals(body.data.committees, []);
  assertEquals(brief(body.data.items), ["2026-09-25 본회의  본회의"]);
});

Deno.test("schedule: days is checked and narrows the window", async () => {
  assertEquals(parseScheduleDays(null), 14);
  const get = await setup();
  assertEquals((await get(`/districts/${MAPO_B}/schedule?days=0`)).status, 400);
  assertEquals((await get(`/districts/${MAPO_B}/schedule?days=32`)).status, 400);
  const { body } = await get(`/districts/${MAPO_B}/schedule?days=2`);
  assertEquals(body.data.to, "2026-09-25");
  assertEquals(body.data.items.length, 1);
});

Deno.test("widget: member, next three meetings and the latest vote", async () => {
  const get = await setup(true);
  const { status, body } = await get(`/districts/${MAPO_B}/widget`);
  assertEquals(status, 200);
  assertEquals(validateWidget(body.data), []);
  assertEquals(body.data.member.name, "가상 의원");
  assertEquals(body.data.member.party, "가나당");
  assertEquals(body.data.next.length, 3);
  assertEquals(body.data.lastVote.result, "찬성");
  assertEquals(body.data.lastVote.votedOn, "2026-05-12");
  // The comparison switch is on, and still nothing about the party's votes is sent.
  assertEquals(JSON.stringify(body.data).includes("majority"), false);
});
