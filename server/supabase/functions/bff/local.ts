// 시·도지사 and 구청장·시장·군수 for a place (#98).
//
// local_offices.code is a region code: two digits for a 시·도, five for a 시·군·구, the
// same five digits an address's admCd starts with. Two things keep it from being a plain
// lookup:
//  * a 일반구 (수원시 장안구, 41111) has no head of its own, its city (41110) does;
//  * 세종 and 제주 have no elected 시·군·구 head at all, so there is no local office.
// district_areas still carries the 2024 codes, from before 광주 and 전남 became
// 전남광주통합특별시 (12), so a district's 시·도 is mapped across; its 시·군·구 is only
// trusted when the code still exists.

import { ApiError } from "../_shared/envelope.ts";
import { sourceMeta } from "../_shared/provenance.ts";
import { CURRENT_DISTRICT_SG_ID } from "../_shared/district_names.ts";
import { loadPartyBook } from "./parties.ts";
import type { LocalOfficeRec, ReadStore } from "./store.ts";

/** 시·도 codes that no longer exist, and the one that replaced them. */
const SIDO_MERGED: Record<string, string> = { "29": "12", "46": "12" };

/** 시·도 with no elected 시·군·구 head: 세종 has none, 제주's 시장 are appointed. */
const NO_LOCAL_HEAD = new Set(["36", "50"]);

export interface LocalRef {
  id: string;
  level: "metro" | "local";
  name: string;
  displayName: string;
}

/** 도지사 for a 도, 시장 for a 시, 구청장, 군수. */
export function headTitle(level: "metro" | "local", name: string): string {
  if (level === "metro") return name.endsWith("도") ? "지사" : "장";
  if (name.endsWith("구")) return "청장";
  if (name.endsWith("군")) return "수";
  return "장";
}

export function localRef(o: LocalOfficeRec): LocalRef {
  const title = `${o.name}${headTitle(o.level, o.name)}`;
  return {
    id: o.code,
    level: o.level,
    name: o.name,
    // "서구청장" alone could be in six cities.
    displayName: o.level === "metro" ? title : `${o.sido} ${title}`,
  };
}

/** The candidate codes for one 시·군·구: itself, then its city when it is a 일반구. */
function localCodes(sigungu: string): string[] {
  const city = `${sigungu.slice(0, 4)}0`;
  return city === sigungu ? [sigungu] : [sigungu, city];
}

/** The 시·도 and 시·군·구 offices for 5-digit 시군구 codes, one entry per code. */
export async function localFor(
  store: ReadStore,
  sigungus: string[],
): Promise<Map<string, { metro: LocalRef | null; local: LocalRef | null }>> {
  const wanted = new Set<string>();
  for (const s of sigungus) {
    wanted.add(SIDO_MERGED[s.slice(0, 2)] ?? s.slice(0, 2));
    for (const c of localCodes(s)) wanted.add(c);
  }
  const offices = await store.localOffices([...wanted]);
  const byCode = new Map(offices.map((o) => [o.code, o]));
  const out = new Map<string, { metro: LocalRef | null; local: LocalRef | null }>();
  for (const s of sigungus) {
    const metro = byCode.get(SIDO_MERGED[s.slice(0, 2)] ?? s.slice(0, 2));
    const local = localCodes(s).map((c) => byCode.get(c)).find((o) => o?.level === "local");
    out.set(s, {
      metro: metro?.level === "metro" ? localRef(metro) : null,
      local: local ? localRef(local) : null,
    });
  }
  return out;
}

/**
 * The offices for a saved 국회의원 district, for users who picked one before #98. A
 * district never crosses a 시·도. Its 시·군·구 is only given when the whole district lies
 * in one; otherwise the app asks for an address.
 */
export async function buildDistrictLocal(store: ReadStore, districtId: string) {
  const district = await store.district(districtId);
  if (!district) throw new ApiError("not_found", "No such district.");
  const areas = await store.areasOfDistrict(CURRENT_DISTRICT_SG_ID, district.sgg_code);
  const sigungus = [...new Set(areas.map((a) => a.sigungu_code))];
  const found = await localFor(store, sigungus);
  const metros = new Set([...found.values()].map((f) => f.metro?.id ?? null));
  const locals = new Set([...found.values()].map((f) => f.local?.id ?? null));
  const first = found.values().next().value;
  const metro = metros.size === 1 ? first?.metro ?? null : null;
  const local = locals.size === 1 ? first?.local ?? null : null;
  // 세종 and 제주 have no 시·군·구 head, so there is nothing an address would add.
  const needsAddress = local === null && !(metro !== null && NO_LOCAL_HEAD.has(metro.id));
  return { metro, local, needsAddress };
}

/** The office and who holds it. No holder is a normal answer: vacant, or not known yet. */
export async function buildLocalProfile(store: ReadStore, code: string, now: Date) {
  const [office] = await store.localOffices([code]);
  if (!office) throw new ApiError("not_found", "No such office.");
  const source = sourceMeta(office.source_url, `${office.checked_at}T00:00:00+09:00`);
  if (!source) throw new ApiError("not_found", "No such office.");
  const book = await loadPartyBook(store);
  const h = office.head;
  let head = null;
  const headSource = h ? sourceMeta(h.source_url, `${h.checked_at}T00:00:00+09:00`) : null;
  if (h && headSource) {
    const partyInfo = book.info(h.party, now.toISOString().slice(0, 10));
    head = {
      name: h.name,
      party: partyInfo.name,
      partyInfo,
      startsOn: h.starts_on,
      how: h.how,
      ...(h.election_id ? { electionId: h.election_id } : {}),
      source: headSource,
    };
  }
  return { office: { ...localRef(office), sido: office.sido }, head, source };
}
