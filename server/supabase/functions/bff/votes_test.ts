// The sitting member's plenary votes, and the party comparison behind its switch.

import { assertEquals } from "@std/assert";
import { validateMemberVotes } from "./contract.ts";
import { createHandler } from "./handler.ts";
import { MemoryStore, type MemoryTables } from "./store.ts";
import { parseVoteLimit } from "./votes.ts";
import { signedOut } from "../../../testdata/fake_auth.ts";
import { fakeUpstream } from "../../../testdata/fake_upstream.ts";
import { MAPO_B, NOW, runPipeline, toTables } from "../../../testdata/pipeline.ts";

const SRC = "https://open.assembly.go.kr/portal/openapi/nojepdqqaweusdfbi";

/**
 * A second bill on which 가상 의원 (가나당) voted 반대. 가상 의원 셋 (가나당) and 가상 의원 둘
 * (다라당) voted 찬성.
 */
function withSecondBill(t: MemoryTables) {
  t.bills.push({
    bill_id: "PRC_FAKE0002",
    bill_name: "가상 법 일부개정법률안",
    age: 22,
    rst_mona_cd: null,
    propose_dt: "2026-04-01",
    committee_dt: null,
    cmt_proc_dt: null,
    proc_result: "원안가결",
    detail_link: "https://likms.assembly.go.kr/bill/billDetail.do?billId=PRC_FAKE0002",
    source_url: SRC,
    fetched_at: "2026-07-30T00:00:00Z",
  });
  const vote = (mona: string, result: string) => ({
    bill_id: "PRC_FAKE0002",
    mona_cd: mona,
    result,
    vote_at: "2026-06-02T06:30:00Z",
    source_url: SRC,
    fetched_at: "2026-07-30T00:00:00Z",
  });
  t.votes.push(vote("FAKE0001", "반대"), vote("FAKE0002", "찬성"), vote("FAKE0003", "찬성"));
}

async function setup(votePartyComparison: boolean) {
  const { db } = await runPipeline();
  const tables = toTables(db);
  withSecondBill(tables);
  const handler = createHandler({
    store: new MemoryStore(tables),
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

Deno.test("votes: each vote with its bill and date, latest first", async () => {
  const get = await setup(false);
  const { status, body } = await get(`/districts/${MAPO_B}/votes`);
  assertEquals(status, 200);
  assertEquals(validateMemberVotes(body.data), []);
  assertEquals(
    body.data.items.map((v: { billId: string; result: string; votedOn: string }) => [
      v.billId,
      v.result,
      v.votedOn,
    ]),
    [["PRC_FAKE0002", "반대", "2026-06-02"], ["PRC_FAKE0001", "찬성", "2026-05-12"]],
  );
  assertEquals(
    body.data.items[0].billUrl,
    "https://likms.assembly.go.kr/bill/billDetail.do?billId=PRC_FAKE0002",
  );
});

Deno.test("votes: with the switch off nothing about the party is sent", async () => {
  const get = await setup(false);
  const { body } = await get(`/districts/${MAPO_B}/votes`);
  assertEquals("partyComparison" in body.data, false);
  assertEquals(body.data.items.some((v: object) => "party" in v), false);
});

Deno.test("votes: with the switch on each vote carries the party's majority", async () => {
  const get = await setup(true);
  const { body } = await get(`/districts/${MAPO_B}/votes`);
  assertEquals(validateMemberVotes(body.data), []);
  assertEquals(body.data.partyComparison.party, "가나당");
  // Only 가상 의원 셋 shares the party; 가상 의원 둘's 찬성 is another party's.
  assertEquals(body.data.items[0].party, { majority: "찬성", voters: 1 });
});

Deno.test("votes: limit is checked", async () => {
  assertEquals(parseVoteLimit(null), 30);
  assertEquals(parseVoteLimit("5"), 5);
  const get = await setup(false);
  assertEquals((await get(`/districts/${MAPO_B}/votes?limit=0`)).status, 400);
  assertEquals((await get(`/districts/${MAPO_B}/votes?limit=101`)).status, 400);
  const { body } = await get(`/districts/${MAPO_B}/votes?limit=1`);
  assertEquals(body.data.items.length, 1);
});
