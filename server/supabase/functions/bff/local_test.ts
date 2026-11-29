// 시·도지사 and 구청장·시장·군수: address search, the saved-district answer, the profile.

import { assertEquals } from "@std/assert";
import {
  validateAddressSuggestions,
  validateDistrictLocal,
  validateLocalProfile,
} from "./contract.ts";
import { createHandler } from "./handler.ts";
import { headTitle, localFor } from "./local.ts";
import { MemoryStore } from "./store.ts";
import { signedOut } from "../../../testdata/fake_auth.ts";
import { fakeUpstream } from "../../../testdata/fake_upstream.ts";
import { JONGNO, MAPO_B, NOW, runPipeline, toTables } from "../../../testdata/pipeline.ts";

async function setup() {
  const { db } = await runPipeline();
  const tables = toTables(db);
  tables.parties = [{
    name: "더불어민주당",
    color: "#003B95",
    color_source_url: "https://theminjoo.kr/",
    color_checked_at: "2026-10-07",
    aliases: [],
  }];
  const store = new MemoryStore(tables);
  const handler = createHandler({
    store,
    fetch: fakeUpstream().fetch,
    jusoKey: "J",
    vworldKey: "V",
    now: () => NOW,
    ...signedOut(),
  });
  const get = async (path: string) => {
    const res = await handler(new Request(`https://ref.supabase.co/functions/v1/bff${path}`));
    return { status: res.status, body: await res.json() };
  };
  return { get, store };
}

Deno.test("local: 도지사, 시장, 구청장, 군수", () => {
  assertEquals(headTitle("metro", "서울특별시"), "장");
  assertEquals(headTitle("metro", "경기도"), "지사");
  assertEquals(headTitle("metro", "제주특별자치도"), "지사");
  assertEquals(headTitle("metro", "전남광주통합특별시"), "장");
  assertEquals(headTitle("local", "마포구"), "청장");
  assertEquals(headTitle("local", "수원시"), "장");
  assertEquals(headTitle("local", "군위군"), "수");
});

Deno.test("local: address search carries both offices", async () => {
  const { get } = await setup();
  const { body } = await get(`/address/search?q=${encodeURIComponent("마포구 월드컵북로")}`);
  assertEquals(validateAddressSuggestions(body.data), []);
  const [mapo] = body.data.suggestions;
  assertEquals(mapo.local, {
    metro: { id: "11", level: "metro", name: "서울특별시", displayName: "서울특별시장" },
    local: { id: "11440", level: "local", name: "마포구", displayName: "서울특별시 마포구청장" },
  });
  const jongno = body.data.suggestions.find((s: { district: { id: string } }) =>
    s.district.id === JONGNO
  );
  assertEquals(jongno.local.local.displayName, "서울특별시 종로구청장");
});

Deno.test("local: a 일반구 goes to its city, 세종 has no 시·군·구 head, 광주 codes move", async () => {
  const { store } = await setup();
  const found = await localFor(store, ["41111", "36110", "29140"]);
  assertEquals(found.get("41111")!.local!.displayName, "경기도 수원시장");
  assertEquals(found.get("41111")!.metro!.displayName, "경기도지사");
  assertEquals(found.get("36110"), {
    metro: { id: "36", level: "metro", name: "세종특별자치시", displayName: "세종특별자치시장" },
    local: null,
  });
  // 2024 code for 광주 서구: the 시·도 is now 12, the old 시·군·구 code matches nothing.
  assertEquals(found.get("29140")!.metro!.id, "12");
  assertEquals(found.get("29140")!.local, null);
});

Deno.test("local: profile of a held office, with party colour", async () => {
  const { get } = await setup();
  const { status, body } = await get("/local/11440/profile");
  assertEquals(status, 200);
  assertEquals(validateLocalProfile(body.data), []);
  assertEquals(body.data.office.displayName, "서울특별시 마포구청장");
  assertEquals(body.data.head.name, "유동균");
  assertEquals(body.data.head.partyInfo.color, "#003B95");
  assertEquals(body.data.head.startsOn, "2026-07-01");
  assertEquals(body.data.head.source.sourceUrl, "https://www.data.go.kr/data/15000864/openapi.do");
});

Deno.test("local: an office nobody holds answers with head null", async () => {
  const { get } = await setup();
  const { status, body } = await get("/local/11110/profile");
  assertEquals(status, 200);
  assertEquals(validateLocalProfile(body.data), []);
  assertEquals(body.data.head, null);
});

Deno.test("local: unknown codes and malformed paths", async () => {
  const { get } = await setup();
  assertEquals((await get("/local/99999/profile")).body.error.code, "not_found");
  assertEquals((await get("/local/mapo/profile")).body.error.code, "not_found");
  assertEquals((await get("/local/123/profile")).body.error.code, "not_found");
});

Deno.test("local: a saved district inside one 시·군·구 gets both", async () => {
  const { get } = await setup();
  const { status, body } = await get(`/districts/${MAPO_B}/local`);
  assertEquals(status, 200);
  assertEquals(validateDistrictLocal(body.data), []);
  assertEquals(body.data.metro.id, "11");
  assertEquals(body.data.local.id, "11440");
  assertEquals(body.data.needsAddress, false);
});

Deno.test("local: a saved district across 시·군·구 asks for an address", async () => {
  const { get, store } = await setup();
  // Put part of 마포구을 in 종로구 for this test.
  store.t.areas.push({
    election_sg_id: "20240410",
    sgg_code: store.t.districts.find((d) => d.id === MAPO_B)!.sgg_code,
    hdong_code: "1111051500",
    hdong_name: "청운효자동",
    sigungu_code: "11110",
  });
  const { body } = await get(`/districts/${MAPO_B}/local`);
  assertEquals(validateDistrictLocal(body.data), []);
  assertEquals(body.data.metro.id, "11");
  assertEquals(body.data.local, null);
  assertEquals(body.data.needsAddress, true);
});
