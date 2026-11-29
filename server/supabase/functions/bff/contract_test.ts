// Contract tests: responses built from rows the real ingest pipeline produced,
// checked against a TS mirror of the app's Dart parsers.

import { assert, assertEquals } from "@std/assert";
import { findKeyedUrls } from "../_shared/provenance.ts";
import {
  validateAddressSuggestions,
  validateCommunity,
  validateDirectionReport,
  validateDistrictLocal,
  validateDistrictProfile,
  validateElectionResults,
  validateEnvelope,
  validateHistoryRecord,
  validateLocalProfile,
  validateMemberBills,
  validateMemberDetail,
  validateMemberVotes,
  validatePledgeBoard,
  validateReviewBoard,
  validateSchedule,
  validateThread,
  validateWidget,
} from "./contract.ts";
import { windowStart } from "./bills.ts";
import { createHandler } from "./handler.ts";
import { MemoryStore } from "./store.ts";
import { signedOut } from "../../../testdata/fake_auth.ts";
import { fakeUpstream } from "../../../testdata/fake_upstream.ts";
import { JONGNO, MAPO_A, MAPO_B, NOW, runPipeline, toTables } from "../../../testdata/pipeline.ts";

async function setup(overrides: Record<string, () => Response> = {}) {
  const { db, requests } = await runPipeline();
  const up = fakeUpstream(overrides);
  const handler = createHandler({
    store: new MemoryStore(toTables(db)),
    fetch: up.fetch,
    jusoKey: "JUSO-SECRET",
    vworldKey: "VWORLD-SECRET",
    now: () => NOW,
    ...signedOut(),
  });
  const get = async (path: string) => {
    const res = await handler(new Request(`https://ref.supabase.co/functions/v1/bff${path}`));
    return { res, body: await res.json() };
  };
  return { get, ingestRequests: requests, up };
}

function assertClean(body: unknown) {
  assertEquals(findKeyedUrls(body), [], "no keyed URL may reach the client");
  const text = JSON.stringify(body);
  for (
    const secret of [
      "SECRET",
      "TEST-NEC-KEY",
      "TEST-ASSEMBLY-KEY",
      "KEY=",
      "ServiceKey=",
      "confmKey=",
    ]
  ) {
    assert(!text.includes(secret), secret);
  }
}

Deno.test("profile: matches the DistrictProfile contract", async () => {
  const { get, ingestRequests } = await setup();
  // Sanity: the pipeline did send keys upstream…
  assert(ingestRequests.some((u) => u.includes("KEY=TEST-ASSEMBLY-KEY")));
  const { res, body } = await get(`/districts/${MAPO_B}/profile`);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Cache-Control"), "public, max-age=300");
  assertEquals(validateEnvelope(body, false), []);
  assertEquals(body.servedAt, NOW.toISOString());
  assertEquals(validateDistrictProfile(body.data), []);
  assertClean(body); // …and none of them come back out.

  const d = body.data;
  assertEquals(d.district, { id: MAPO_B, displayName: "서울 마포구 을" });
  assertEquals(d.incumbent.name, "가상 의원");
  assertEquals(d.incumbent.summary, "재선");
  // No licensed copy yet: no portrait (see portraits_test.ts for an approved one).
  assertEquals(d.incumbent.portraitUrl, undefined);
  const stats = Object.fromEntries(
    d.incumbent.stats.map((
      s: { label: string; value: { value: number } },
    ) => [s.label, s.value.value]),
  );
  // 24 meetings, 21 출석 → 87.5 %; 3 sponsored bills; 1 of 2 valid curated pledges fulfilled.
  assertEquals(stats, { "출석률": 87.5, "발의 법안": 3, "공약 이행": 50 });
  assertEquals(d.incumbent.record.bills.items.map((b: { stage: string }) => b.stage), [
    "접수",
    "위원회 심사",
    "원안가결",
  ]);
  assertEquals(d.incumbent.record.bills.items[2].stamp, "3월 2일");
  assertEquals(d.incumbent.record.attendance.points.map((p: { label: string }) => p.label), [
    "2월",
    "3월",
    "4월",
    "5월",
    "6월",
    "7월",
  ]);
  assertEquals(d.incumbent.record.votes.points, [{ label: "5월", value: 100 }]);
  assertEquals(d.candidates.map((c: { name: string }) => c.name), ["가상 후보 가"]);
  assertEquals(d.candidates[0].stats, []);
  for (const url of [d.source.sourceUrl, d.incumbent.record.bills.source.sourceUrl]) {
    assert(url.startsWith("https://open.assembly.go.kr/portal/data/service/"));
  }
});

Deno.test("profile: attendance/votes omitted when there is no data; bills kept", async () => {
  const { get } = await setup();
  const { res, body } = await get(`/districts/${MAPO_A}/profile`);
  assertEquals(res.status, 200);
  assertEquals(validateDistrictProfile(body.data), []);
  const record = body.data.incumbent.record;
  assert(!("attendance" in record));
  assertEquals(record.votes.points, [{ label: "5월", value: 100 }]); // 기권 is participation
  assertEquals(record.bills.items, []);
  const labels = body.data.incumbent.stats.map((s: { label: string }) => s.label);
  // No attendance; the pledge board lists only 「판정 전」 pledges, so no 공약 이행.
  assertEquals(labels, ["발의 법안"]);
  assertClean(body);
});

Deno.test("history: matches the HistoryRecord contract", async () => {
  const { get } = await setup();
  const { res, body } = await get(`/districts/${MAPO_B}/history`);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Cache-Control"), "public, max-age=300");
  assertEquals(validateHistoryRecord(body.data), []);
  assertClean(body);
  const h = body.data;
  assertEquals(h.elections.rows.map((r: { term: number; share: number }) => [r.term, r.share]), [
    [20, 44.1],
    [21, 46.8],
    [22, 45.2],
  ]);
  assertEquals(
    h.elections.rows[1].winner.id,
    h.legislator.incumbent.id,
    "firstWinYear can find the incumbent",
  );
  assertEquals(h.elections.rows[0].winner.id.startsWith("nec-20160413-"), true);
  assert(!h.elections.rows.some((r: { ongoing?: boolean }) => r.ongoing));
  assertEquals(h.elections.source.sourceUrl, "https://www.data.go.kr/data/15000864/openapi.do");
  assertEquals(h.region.events.map((e: { year: number | null }) => e.year), [1944, null]);
  assertEquals(h.legislator.events.slice(0, 2).map((e: { mark: string }) => e.mark), [
    "2020",
    "2024",
  ]);
  assertEquals(h.legislator.events.at(-1), {
    mark: "7월",
    title: "도시공원 보전 및 이용에 관한 법률 일부개정법률안",
    detail: "7월 9일 · 접수",
  });
});

Deno.test("history: ongoing row only while counting; empty region still sourced", async () => {
  const { db } = await runPipeline();
  const tables = toTables(db);
  tables.elections = tables.elections.map((e) =>
    e.sg_id === "20280412" ? { ...e, count_status: "counting" } : e
  );
  const handler = createHandler({
    store: new MemoryStore(tables),
    fetch: fakeUpstream().fetch,
    jusoKey: "",
    vworldKey: "",
    now: () => NOW,
    ...signedOut(),
  });
  const body =
    await (await handler(new Request(`https://r/functions/v1/bff/districts/${MAPO_A}/history`)))
      .json();
  assertEquals(validateHistoryRecord(body.data), []);
  assertEquals(body.data.elections.rows.at(-1), { term: 23, year: 2028, ongoing: true });
  assertEquals(body.data.region.events, []);
  assert(body.data.region.source.sourceUrl.startsWith("https://www.data.go.kr/"));
});

/** A handler over the pipeline's rows, changed by `edit`. */
async function handlerOver(edit: (t: ReturnType<typeof toTables>) => void) {
  const { db } = await runPipeline();
  const tables = toTables(db);
  edit(tables);
  const handler = createHandler({
    store: new MemoryStore(tables),
    fetch: fakeUpstream().fetch,
    jusoKey: "",
    vworldKey: "",
    now: () => NOW,
    ...signedOut(),
  });
  return async (path: string) => {
    const res = await handler(new Request(`https://r/functions/v1/bff${path}`));
    return { status: res.status, body: await res.json() };
  };
}

Deno.test("history: an event from another document than the timeline names it", async () => {
  const get = await handlerOver(() => {});
  const { body } = await get(`/districts/${MAPO_B}/history`);
  assertEquals(validateHistoryRecord(body.data), []);
  assertEquals(body.data.region.events[0].source.sourceUrl, "https://www.mapo.go.kr/");
  const bad = structuredClone(body.data);
  bad.region.events[0].source = { sourceUrl: "", fetchedAt: "x" };
  assert(validateHistoryRecord(bad).length > 0);
});

Deno.test("vacant seat: history keeps the place and its elections; profile says vacant", async () => {
  // Nobody in the Assembly's current list sits for 마포구 을, and every 지역구 member was placed.
  const get = await handlerOver((t) => {
    t.members = t.members.filter((m) => m.district_id !== MAPO_B);
  });
  const history = await get(`/districts/${MAPO_B}/history`);
  assertEquals(history.status, 200);
  assertEquals(validateHistoryRecord(history.body.data), []);
  const h = history.body.data;
  assertEquals(h.legislator, {
    vacant: true,
    source: {
      sourceUrl:
        "https://open.assembly.go.kr/portal/data/service/selectAPIServicePage.do/OWSSC6001134T516707",
      fetchedAt: "2026-09-24T03:00:00.000Z",
    },
  });
  assertEquals(h.elections.rows.length, 3);
  assert(h.elections.rows.every((r: { winner: { id: string } }) => r.winner.id.startsWith("nec-")));
  assertEquals(h.region.events.length, 2);

  const profile = await get(`/districts/${MAPO_B}/profile`);
  assertEquals(profile.status, 200);
  assertEquals(validateDistrictProfile(profile.body.data), []);
  assertEquals(profile.body.data.incumbent, null);
  assertEquals(profile.body.data.vacant, true);
  assertEquals(profile.body.data.source, h.legislator.source);
  assert(Array.isArray(profile.body.data.candidates));

  const direction = await get(`/districts/${MAPO_B}/direction`);
  assertEquals(direction.status, 200);
  assertEquals(validateDirectionReport(direction.body.data), []);
  assertEquals(direction.body.data.trend, null);

  // The validator holds a vacant profile to its word.
  const both = { ...profile.body.data, incumbent: { id: "x", name: "y" } };
  assertEquals(validateDistrictProfile(both), ["incumbent: a vacant seat has none"]);
  assert(validateDistrictProfile({ ...profile.body.data, vacant: false }).length > 0);
});

Deno.test("seat not placed: nothing is said about it, the rest of history stays", async () => {
  // A current 지역구 member whose ORIG_NM matched no district: the empty seat may be theirs.
  const get = await handlerOver((t) => {
    t.members = t.members.filter((m) => m.district_id !== MAPO_B);
    t.members.push({
      ...t.members[0],
      mona_cd: "LOST0001",
      district_key: "서울없는구",
      district_id: null,
    });
  });
  const history = await get(`/districts/${MAPO_B}/history`);
  assertEquals(history.status, 200);
  assertEquals(validateHistoryRecord(history.body.data), []);
  assertEquals(history.body.data.legislator, null);
  assertEquals(history.body.data.elections.rows.length, 3);
  const profile = await get(`/districts/${MAPO_B}/profile`);
  assertEquals([profile.status, profile.body.error.code], [404, "not_found"]);
});

Deno.test("results: matches the RawElectionResults contract", async () => {
  const { get } = await setup();
  const { res, body } = await get(`/districts/${MAPO_B}/results`);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Cache-Control"), "public, max-age=300");
  assertEquals(validateEnvelope(body, false), []);
  assertEquals(validateElectionResults(body.data), []);
  assertClean(body);

  const r = body.data;
  assertEquals(r.electionName, "제22대 국회의원선거");
  // Explicitly null: no election pending. A missing key would not parse.
  assert("electionSchedule" in r);
  assertEquals(r.electionSchedule, null);
  assertEquals([r.overallCountedShare, r.live, r.polls], [100, false, []]);
  // The national share cites the count feed, dated by its oldest district count.
  const oldest = r.districts.map((d: { source: { fetchedAt: string } }) => d.source.fetchedAt)
    .sort()[0];
  assertEquals(r.overallSource, {
    sourceUrl: "https://www.data.go.kr/data/15000900/openapi.do",
    fetchedAt: oldest,
  });
  // Every district with a count, in NEC's order; the app selects its own.
  assertEquals(
    r.districts.map((d: { districtName: string }) => d.districtName),
    ["서울 종로구", "서울 마포구 갑", "서울 마포구 을", "대구 동구군위군 을"],
  );
  const mapo = r.districts.find((d: { districtId: string }) => d.districtId === MAPO_B);
  assertEquals(mapo.countedShare, 100);
  // No parties on record in the pipeline fixture: names as before, with no colour and no side.
  const none = (name: string) => ({ name, color: null, side: null });
  assertEquals(mapo.tallies, [
    { name: "가상 의원", party: "가나당", partyInfo: none("가나당"), share: 45.2 },
    { name: "가상 후보 나", party: "나다당", partyInfo: none("나다당"), share: 40.6 },
    { name: "가상 후보 다", party: "무소속", partyInfo: none("무소속"), share: 14.2 },
  ]);
  assertEquals(mapo.source.sourceUrl, "https://www.data.go.kr/data/15000900/openapi.do");
  // The winner's share per election, from the counts: the same line the
  // history route draws from the winners.
  assertEquals(r.historical, [
    { year: 2016, share: 44.1 },
    { year: 2020, share: 46.8 },
    { year: 2024, share: 45.2 },
  ]);
});

Deno.test("results: unmatched years are left out; lineage decides; no count is not_found", async () => {
  const { db } = await runPipeline();
  const handlerFor = (t: ReturnType<typeof toTables>) =>
    createHandler({
      store: new MemoryStore(t),
      fetch: fakeUpstream().fetch,
      jusoKey: "",
      vworldKey: "",
      now: () => NOW,
      ...signedOut(),
    });
  const get = async (t: ReturnType<typeof toTables>, id: string) => {
    const res = await handlerFor(t)(
      new Request(`https://r/functions/v1/bff/districts/${id}/results`),
    );
    return { status: res.status, body: await res.json() };
  };

  // 마포구 갑 has no 20·21대 count under its name: one point, not three.
  let t = toTables(db);
  assertEquals((await get(t, MAPO_A)).body.data.historical, [{ year: 2024, share: 50.3 }]);

  // Curated lineage points 갑's 21대 at 을's 선거구.
  t = toTables(db);
  t.lineage = [{ district_id: MAPO_A, sg_id: "20200415", name_key: "서울마포구을" }];
  assertEquals((await get(t, MAPO_A)).body.data.historical, [
    { year: 2020, share: 46.8 },
    { year: 2024, share: 50.3 },
  ]);

  // An unsourced count is dropped from the map, and the district it was for
  // gets no half payload.
  t = toTables(db);
  t.counts = t.counts.map((c) => c.name_key === "서울마포구을" ? { ...c, source_url: null } : c);
  const other = await get(t, JONGNO);
  assertEquals(validateElectionResults(other.body.data), []);
  assert(!other.body.data.districts.some((d: { districtId: string }) => d.districtId === MAPO_B));
  const mine = await get(t, MAPO_B);
  assertEquals([mine.status, mine.body.error.code], [404, "not_found"]);
});

Deno.test("pledges: curated board with unsourced / unevidenced items dropped", async () => {
  const { get } = await setup();
  const { res, body } = await get(`/districts/${MAPO_B}/pledges`);
  assertEquals(res.status, 200);
  assertEquals(validatePledgeBoard(body.data), []);
  assertEquals(body.data.pledges.map((p: { id: string }) => p.id), ["p1", "p2", "p5"]);
  assertEquals(body.data.pledges[2].status, "notJudged");
  assertEquals(body.data.pledges[1].judgement.steps[0].actor, "큐레이터 검토");
  assertClean(body);

  const other = await get(`/districts/${JONGNO}/pledges`);
  assertEquals(other.res.status, 404);
  assertEquals(other.body.error.code, "not_curated");
  assertEquals(validateEnvelope(other.body, true), []);
});

Deno.test("direction: 21대 vs 22대 field shares from 소관위원회, and nothing else", async () => {
  const { get } = await setup();
  const { res, body } = await get(`/districts/${MAPO_B}/direction`);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Cache-Control"), "public, max-age=300");
  assertEquals(validateEnvelope(body, false), []);
  assertEquals(validateDirectionReport(body.data), []);
  assertClean(body);

  const t = body.data.trend;
  // 21대: 보건복지 ×2, 국토교통 ×1, one bill not yet referred (left out).
  // 22대: 국토교통 ×3.
  assertEquals(
    [t.legislatorName, t.fromTerm, t.toTerm, t.billCount, t.fromCount, t.toCount, t.excludedCount],
    ["가상 의원", "21대", "22대", 6, 3, 3, 1],
  );
  assertEquals(t.fields, [
    { label: "복지·보건", from: 66.7, to: 0 },
    { label: "국토·교통", from: 33.3, to: 100 },
  ]);
  assertEquals(
    t.summary,
    "21대에는 복지·보건 분야 법안 비중이 가장 컸고(67%), 22대에는 국토·교통 분야 비중이 가장 큽니다(100%).",
  );
  assertEquals(
    t.source.sourceUrl,
    "https://open.assembly.go.kr/portal/data/service/selectAPIServicePage.do/OK7XM1000938DS17215",
  );
  // Model output is not produced here.
  assertEquals([body.data.stances, body.data.issues], [null, null]);
  assert(!JSON.stringify(body.data).includes("AI"));
});

Deno.test("direction: a term with no counted bills has no point, not a zero", async () => {
  const { get } = await setup();
  const { body } = await get(`/districts/${MAPO_A}/direction`);
  assertEquals(validateDirectionReport(body.data), []);
  const t = body.data.trend;
  assertEquals([t.fromCount, t.toCount], [1, 0]);
  assertEquals(t.fields, [{ label: "환경·노동", from: 100, to: null }]);
  assertEquals(
    t.summary,
    "21대에는 환경·노동 분야 법안 비중이 가장 컸습니다(100%). 22대에는 집계된 대표발의 법안이 없습니다.",
  );
});

Deno.test("direction: no trend until the 21대 has been loaded", async () => {
  const { db } = await runPipeline();
  const tables = toTables(db);
  tables.bills = tables.bills.filter((b) => b.age !== 21);
  const handler = createHandler({
    store: new MemoryStore(tables),
    fetch: fakeUpstream().fetch,
    jusoKey: "",
    vworldKey: "",
    now: () => NOW,
    ...signedOut(),
  });
  const res = await handler(
    new Request(`https://r/functions/v1/bff/districts/${MAPO_B}/direction`),
  );
  const body = await res.json();
  assertEquals(res.status, 200);
  assertEquals(validateDirectionReport(body.data), []);
  assertEquals(
    body.data.trend,
    null,
    "no 21대 rows is a gap in the data, not a fact about the member",
  );
});

Deno.test("pledges: a list-only board carries no part of a verdict", async () => {
  const { get } = await setup();
  const { res, body } = await get(`/districts/${MAPO_A}/pledges`);
  assertEquals(res.status, 200);
  assertEquals(validatePledgeBoard(body.data), []);
  assertEquals(body.data.pledges.map((p: { id: string }) => p.id), ["j1", "j2"]);
  for (const p of body.data.pledges) {
    assertEquals(p.status, "notJudged");
    assert(!("judgement" in p), "no judgement on a 판정 전 pledge");
    assert(!("evidenceUrl" in p), "no evidence on a 판정 전 pledge");
  }
  assertClean(body);
});

Deno.test("profile: no 공약 이행 when nothing on the board is judged", async () => {
  const { get } = await setup();
  // MAPO_A has a curated board, but every pledge on it is 「판정 전」.
  assertEquals((await get(`/districts/${MAPO_A}/pledges`)).res.status, 200);
  const { body } = await get(`/districts/${MAPO_A}/profile`);
  assertEquals(validateDistrictProfile(body.data), []);
  const labels = body.data.incumbent.stats.map((s: { label: string }) => s.label);
  assert(!labels.includes("공약 이행"), `got ${labels}`);
});

Deno.test("address search: juso proxy mapped to districts, unmapped dropped", async () => {
  const { get, up } = await setup();
  const { res, body } = await get(`/address/search?q=${encodeURIComponent("마포구 월드컵북로")}`);
  assertEquals(res.status, 200);
  assertEquals(validateAddressSuggestions(body.data), []);
  assertClean(body);
  const got = body.data.suggestions.map((
    s: { address: string; district: { id: string } },
  ) => [s.address.split(" ").slice(1, 3).join(" "), s.district.id]);
  assertEquals(got, [
    ["마포구 월드컵북로", MAPO_B], // hemdNm 상암동
    ["마포구 신촌로", MAPO_B], // 법정동 노고산동 straddles 갑/을; hemdNm 서교동 decides
    // 신정동 without hemdNm: bridge yields 신수동(갑) and 서강동(을) → dropped
    ["마포구 성미산로", MAPO_B], // 성산동 → 성산1·2동, both 을
    ["종로구 사직로", JONGNO], // whole-시군구 district
    // 부산: no district_areas → dropped
  ]);
  assertEquals(body.data.suggestions[0].district.displayName, "서울 마포구 을");
  assert(up.requests.some((u) => u.includes("addInfoYn=Y")));
});

Deno.test("location: V-World 행정동 → district", async () => {
  const { get } = await setup();
  const { body } = await get("/location/district?lat=37.556&lng=126.901");
  assertEquals(body.data.district, { id: MAPO_B, displayName: "서울 마포구 을" });
  assertEquals(body.data.local.local.displayName, "서울특별시 마포구청장");
  assertClean(body);
});

Deno.test("location: off any road, the 법정동 decides through the bridge", async () => {
  const parcel = (bjd: string) => () =>
    Response.json({
      response: { status: "OK", result: [{ type: "parcel", structure: { level4LC: bjd } }] },
    });
  // 망원동 → 망원1동·망원2동, both 을.
  let { get } = await setup({ "api.vworld.kr": parcel("1144012300") });
  let { body } = await get("/location/district?lat=37.556&lng=126.901");
  assertEquals(body.data.district, { id: MAPO_B, displayName: "서울 마포구 을" });
  // 노고산동 straddles 갑/을: no guess.
  ({ get } = await setup({ "api.vworld.kr": parcel("1144011000") }));
  ({ body } = await get("/location/district?lat=37.556&lng=126.935"));
  assertEquals(body.error.code, "no_match");
});

Deno.test("the app's own fixtures pass the validator (validator is not too strict)", async () => {
  const dir = new URL("../../../../app/assets/fixtures/", import.meta.url);
  let text: (n: string) => Promise<string>;
  try {
    await Deno.stat(dir);
    text = (n) => Deno.readTextFile(new URL(n, dir));
  } catch {
    return; // app/ not present next to server/
  }
  assertEquals(
    validateDistrictProfile(JSON.parse(await text("district_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validateHistoryRecord(JSON.parse(await text("history_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validatePledgeBoard(JSON.parse(await text("pledges_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(validateAddressSuggestions(JSON.parse(await text("address_suggestions.json"))), []);
  assertEquals(
    validateReviewBoard(JSON.parse(await text("reviews_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validateCommunity(JSON.parse(await text("community_fixture-seoul-mapo-b.json"))),
    [],
  );
  for (const n of [1, 2, 3]) {
    assertEquals(validateThread(JSON.parse(await text(`thread_fixture-thread-${n}.json`))), []);
  }
  assertEquals(
    validateMemberDetail(JSON.parse(await text("member_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validateMemberVotes(JSON.parse(await text("member_votes_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validateSchedule(JSON.parse(await text("member_schedule_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validateWidget(JSON.parse(await text("widget_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validateElectionResults(JSON.parse(await text("results_fixture-seoul-mapo-b.json"))),
    [],
  );
  // The offline fixture also carries sample AI blocks; only its trend is the served shape.
  const direction = JSON.parse(await text("ai_direction_fixture-seoul-mapo-b.json"));
  assertEquals(validateDirectionReport({ trend: direction.trend }), []);
  assertEquals(
    validateMemberBills(JSON.parse(await text("member_bills_fixture-seoul-mapo-b.json"))),
    [],
  );
  assertEquals(
    validateDistrictLocal(JSON.parse(await text("local_fixture-seoul-mapo-b.json"))),
    [],
  );
  for (const code of ["11", "11440"]) {
    assertEquals(validateLocalProfile(JSON.parse(await text(`local_profile_${code}.json`))), []);
  }
});

Deno.test("bills: the incumbent's 대표발의 bills in the last N KST months, each with its page", async () => {
  const { get } = await setup();
  const { res, body } = await get(`/districts/${MAPO_B}/bills`);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Cache-Control"), "public, max-age=300");
  assertEquals(validateEnvelope(body, false), []);
  assertEquals(validateMemberBills(body.data), []);
  assertClean(body);

  const d = body.data;
  // NOW is 2026-09-24: six calendar months is April through September.
  assertEquals([d.since, d.months, d.legislator.name], ["2026-04-01", 6, "가상 의원"]);
  // Newest first; the March bill is outside the window, another member's bill is not here.
  assertEquals(
    d.bills.map((b: { id: string; proposedOn: string }) => [b.id, b.proposedOn]),
    [["PRC_FAKE0003", "2026-07-09"], ["PRC_FAKE0002", "2026-06-03"]],
  );
  assertEquals(
    d.bills[0].sourceUrl,
    "http://likms.assembly.go.kr/bill/billDetail.do?billId=PRC_FAKE0003",
  );
  assertEquals(d.bills[0].committee, "국토교통위원회");
  assertEquals(
    d.source.sourceUrl,
    "https://open.assembly.go.kr/portal/data/service/selectAPIServicePage.do/OK7XM1000938DS17215",
  );

  const wider = await get(`/districts/${MAPO_B}/bills?months=12`);
  assertEquals(wider.body.data.since, "2025-10-01");
  assertEquals(wider.body.data.bills.length, 3);

  for (const months of ["0", "13", "2.5", "x"]) {
    const bad = await get(`/districts/${MAPO_B}/bills?months=${months}`);
    assertEquals([months, bad.res.status, bad.body.error.code], [months, 400, "bad_request"]);
  }
});

Deno.test("bills: windowStart counts calendar months in KST", () => {
  // 2026-08-31T16:00Z is already 9월 1일 in Seoul.
  assertEquals(windowStart(new Date("2026-08-31T16:00:00Z"), 1), "2026-09-01");
  assertEquals(windowStart(new Date("2026-08-31T14:00:00Z"), 1), "2026-08-01");
  assertEquals(windowStart(new Date("2026-02-10T00:00:00Z"), 6), "2025-09-01");
});

Deno.test("validator catches what the Dart parsers reject", () => {
  const bad = {
    district: { id: "x", displayName: "y" },
    source: { sourceUrl: "/relative", fetchedAt: "2026-01-01T00:00:00Z" },
    incumbent: {
      id: "a",
      name: "b",
      stats: [{ label: "출석률", value: { value: "92" } }],
      record: { attendance: { points: [] } },
    },
  };
  const errs = validateDistrictProfile(bad);
  assert(errs.some((e) => e.includes("sourceUrl not a URL") || e.includes("not absolute")));
  assert(errs.some((e) => e.includes("value not a number")));
  assert(errs.some((e) => e.includes("record.bills")));
  assert(errs.some((e) => e.includes("at least one point")));
  assert(
    validateHistoryRecord({
      district: {},
      region: {},
      elections: { rows: [{ term: 22, year: 2024 }] },
      legislator: {},
    }).length > 0,
  );
  assert(
    validatePledgeBoard({
      pledges: [{
        id: "1",
        title: "t",
        status: "reversed",
        source: { sourceUrl: "https://a.kr", fetchedAt: "2026-01-01" },
      }],
      source: { sourceUrl: "https://a.kr", fetchedAt: "2026-01-01" },
    }).some((e) => e.includes("evidenceUrl")),
  );
  const src = { sourceUrl: "https://a.kr", fetchedAt: "2026-01-01T00:00:00Z" };
  assert(validateElectionResults({ districts: [] }).some((e) => e.includes("electionSchedule")));
  assert(
    validateElectionResults({
      electionSchedule: { pollsClose: "2028-04-12T18:00:00", source: src },
    }).some((e) => e.includes("pollsClose")),
  );
  const errs2 = validateElectionResults({
    electionSchedule: null,
    districts: [{ districtId: "nec-1", districtName: "x", countedShare: 100, tallies: [{}] }],
    historical: [{ year: "2024", share: 1 }],
    polls: [{ label: "앱 내 조사", points: [], disclosure: { source: src } }],
  });
  assert(errs2.some((e) => e.includes("districts[0]: no source")));
  assert(errs2.some((e) => e.includes("tallies[0]")));
  assert(errs2.some((e) => e.includes("historical[0]")));
  assert(errs2.some((e) => e.includes("nesdcRegistration")));
  assert(
    validatePledgeBoard({
      pledges: [{
        id: "1",
        title: "t",
        status: "notJudged",
        evidenceUrl: "https://a.kr/e",
        source: src,
      }],
      source: src,
    }).some((e) => e.includes("notJudged")),
  );
  assert(
    validatePledgeBoard({
      pledges: [{ id: "1", title: "t", status: "kept", source: src }],
      source: src,
    }).some((e) => e.includes("unknown status")),
  );
  const direction = validateDirectionReport({
    trend: {
      legislatorName: "a",
      fromTerm: "21대",
      toTerm: "22대",
      billCount: 1.5,
      summary: "",
      fields: [{ label: "x", from: null, to: null }, { label: "", from: 1, to: 2 }],
    },
    stances: { candidates: [] },
  });
  assert(direction.some((e) => e.includes("billCount")));
  assert(direction.some((e) => e.includes("no term at all")));
  assert(direction.some((e) => e.includes("fields[1]")));
  assert(direction.some((e) => e.includes("direction.trend: no source")));
  assert(direction.some((e) => e.includes("stances")));
  assertEquals(validateDirectionReport({ trend: null }), []);
});
