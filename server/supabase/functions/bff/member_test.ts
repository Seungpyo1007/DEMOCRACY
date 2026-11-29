// The sitting member's page: names, links and committee seats from KoreaPoliticsAPI.

import { assertEquals } from "@std/assert";
import { validateMemberDetail } from "./contract.ts";
import { createHandler } from "./handler.ts";
import { memberLinks } from "./member.ts";
import { MemoryStore } from "./store.ts";
import { signedOut } from "../../../testdata/fake_auth.ts";
import { fakeUpstream } from "../../../testdata/fake_upstream.ts";
import { MAPO_A, MAPO_B, NOW, runPipeline, toTables } from "../../../testdata/pipeline.ts";

async function setup() {
  const { db } = await runPipeline();
  const handler = createHandler({
    store: new MemoryStore(toTables(db)),
    fetch: fakeUpstream().fetch,
    jusoKey: "J",
    vworldKey: "V",
    now: () => NOW,
    ...signedOut(),
  });
  return async (path: string) => {
    const res = await handler(new Request(`https://ref.supabase.co/functions/v1/bff${path}`));
    return { status: res.status, body: await res.json() };
  };
}

Deno.test("member: names, links and committees, each with its source", async () => {
  const get = await setup();
  const { status, body } = await get(`/districts/${MAPO_B}/member`);
  assertEquals(status, 200);
  assertEquals(validateMemberDetail(body.data), []);
  assertEquals(body.data.name, "가상 의원");
  assertEquals(body.data.profile.nameHanja, "假想 議員");
  assertEquals(body.data.profile.links.map((l: { label: string }) => l.label), ["블로그", "X"]);
  assertEquals(body.data.profile.source.fetchedAt, "2026-10-21T15:00:00.000Z");
  // Latest seat first.
  assertEquals(body.data.committees.items, [
    { assembly: 22, name: "행정안전위원회", startsOn: "2024-06-10", endsOn: null },
    { assembly: 21, name: "국토교통위원회", startsOn: "2020-06-15", endsOn: "2022-05-29" },
  ]);
});

Deno.test("member: a member KPA has not reached gets the page without those blocks", async () => {
  const get = await setup();
  const { status, body } = await get(`/districts/${MAPO_A}/member`);
  assertEquals(status, 200);
  assertEquals(validateMemberDetail(body.data), []);
  assertEquals([body.data.profile, body.data.committees], [null, null]);
});

Deno.test("member: an unknown district is a 404", async () => {
  const get = await setup();
  const { status, body } = await get("/districts/nec-9999999/member");
  assertEquals(status, 404);
  assertEquals(body.error.code, "not_found");
});

Deno.test("memberLinks: known kinds in a fixed order, others after, non-http dropped", () => {
  assertEquals(
    memberLinks({
      twitter: "https://twitter.com/a",
      mastodon: "https://social.example/@a",
      blog: "https://blog.example/a",
      facebook: "javascript:alert(1)",
    }),
    [
      { kind: "blog", label: "블로그", url: "https://blog.example/a" },
      { kind: "twitter", label: "X", url: "https://twitter.com/a" },
      { kind: "mastodon", label: "mastodon", url: "https://social.example/@a" },
    ],
  );
  assertEquals(memberLinks(null), []);
});
