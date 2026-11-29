// Read access for the BFF. One interface, two implementations: PostgREST (prod)
// and in-memory (tests / contract checks). Aggregations that are SQL functions
// in prod (see migration: bff_* functions) are mirrored in MemoryStore.

import { inList, type Postgrest } from "../_shared/postgrest.ts";
import { kstYearMonth } from "../_shared/dates.ts";
import { latest } from "../_shared/provenance.ts";
import type { PartyRec, RulingPeriodRec } from "./parties.ts";

interface Sourced {
  source_url: string | null;
  fetched_at: string | null;
}

export interface DistrictRec extends Sourced {
  id: string;
  sg_id: string;
  sgg_code: string;
  sd_name: string;
  sgg_name: string;
  display_name: string;
  name_key: string;
  /** NEC's display order; read only where the whole list is drawn. */
  s_order?: number | null;
}

/** A portrait whose licence someone confirmed: where it is served, and its credit. */
export interface PortraitView {
  url: string;
  credit: string;
}

/** The portraits table as the store reads it (see the portraits migration). */
export interface PortraitRec {
  mona_cd: string;
  storage_path: string;
  license?: "unconfirmed" | "kogl-1" | "permitted";
  attribution?: string | null;
}

/** Only a licensed copy leaves; an unconfirmed one, or no copy, is null. */
export function portraitView(row: PortraitRec | null | undefined, base: string | null) {
  if (!row || !base || !row.attribution || (row.license ?? "unconfirmed") === "unconfirmed") {
    return null;
  }
  return { url: `${base}${row.storage_path}`, credit: row.attribution };
}

export interface MemberRec extends Sourced {
  mona_cd: string;
  name: string;
  party: string | null;
  reele_gbn: string | null;
  photo_url: string | null;
  /** Filled by incumbent(): the approved copy, or null. */
  portrait?: PortraitView | null;
  district_id: string | null;
  is_current: boolean;
  /** ORIG_NM as a name key; null for 비례대표. Read only by memberList. */
  district_key?: string | null;
}

/**
 * The Assembly's current member list as stored: when it was last read, and whether any
 * 지역구 member in it names a 선거구 that no district matched. A seat is only called vacant
 * when the list was read and every 지역구 member in it was placed.
 */
export interface MemberListStatus {
  fetched_at: string | null;
  unplaced: boolean;
}

export interface BillRec extends Sourced {
  bill_id: string;
  bill_name: string;
  age: number;
  rst_mona_cd: string | null;
  /** 제안자 as the Assembly writes it ("홍길동의원 등 10인"). Read by the thread view. */
  proposer?: string | null;
  /** 소관위원회. Read by the direction view; the profile does not select it. */
  committee?: string | null;
  propose_dt: string | null;
  committee_dt: string | null;
  cmt_proc_dt: string | null;
  proc_result: string | null;
  /** The bill's own page on likms, when the Assembly gave one. */
  detail_link?: string | null;
}

/** One 대표발의 bill as the direction view counts it: its 소관위원회 only. */
export interface BillCommitteeRec {
  committee: string | null;
  fetched_at: string | null;
}

/**
 * The most bills one member's term is read with. PostgREST caps a response at
 * the project's max-rows (1000 by default); no member has come near that many
 * 대표발의 bills in one term.
 */
export const MAX_TERM_BILLS = 1000;

export interface VoteRec extends Sourced {
  bill_id: string;
  mona_cd: string;
  result: string;
  vote_at: string;
}

export interface AttendanceRec extends Sourced {
  mona_cd: string;
  meeting_date: string;
  meeting_label: string;
  status: string;
}

/** One month of a rate: numerator/denominator plus the latest fetch time. */
export interface MonthlyRate {
  month: string; // YYYY-MM (KST)
  numerator: number;
  denominator: number;
  source_url: string | null;
  fetched_at: string | null;
}

export interface ElectionRec extends Sourced {
  sg_id: string;
  sg_typecode: number;
  sg_name: string;
  vote_date: string | null;
  term: number | null;
  count_status: "none" | "counting" | "final";
}

export interface ResultRec extends Sourced {
  sg_id: string;
  sg_typecode: number;
  huboid: string;
  name_key: string;
  name: string;
  party: string | null;
  share: number | null;
  is_winner: boolean;
}

export interface LineageRec {
  district_id: string;
  sg_id: string;
  name_key: string;
}

/** A 선거구's final count (district_counts). `candidates` is [{name, party, votes}]. */
export interface CountRec extends Sourced {
  sg_id: string;
  sg_typecode: number;
  name_key: string;
  district_id: string | null;
  valid_votes: number;
  candidates: unknown;
  counted_share: number;
}

/**
 * Which past-election rows belong to a district: its curated lineage for an
 * election when there is one, else the same name_key.
 */
function inLineage(district: DistrictRec, lineage: LineageRec[]) {
  return (r: { sg_id: string; name_key: string }) => {
    const o = lineage.filter((l) => l.sg_id === r.sg_id);
    return o.length > 0
      ? o.some((l) => l.name_key === r.name_key)
      : r.name_key === district.name_key;
  };
}

export interface CandidateRec extends Sourced {
  sg_id: string;
  sg_typecode: number;
  huboid: string;
  kind: "preliminary" | "final";
  name_key: string;
  name: string;
  party: string | null;
  status: string | null;
  career1: string | null;
}

export interface RegionTimelineRec extends Sourced {
  district_id: string;
}

export interface RegionEventRec extends Sourced {
  district_id: string;
  year: number | null;
  title: string;
  detail: string | null;
  sort: number;
}

export interface PledgeBoardRec extends Sourced {
  district_id: string;
}

export interface PledgeRec extends Sourced {
  id: string;
  district_id: string;
  title: string;
  category: string | null;
  status: string;
  evidence_url: string | null;
  judgement: unknown;
  sort: number;
}

export interface AreaRec {
  election_sg_id: string;
  sgg_code: string;
  /** 10-digit 행정동 code, or a 5-digit 시군구 code when the whole 시군구 is one district. */
  hdong_code: string;
  hdong_name: string | null;
  sigungu_code: string;
}

export interface LocalHeadRec {
  office_id: string;
  name: string;
  party: string | null;
  starts_on: string;
  how: string;
  election_id: string | null;
  source_url: string;
  checked_at: string;
}

/** A 시·도 or 시·군·구 head's office, with whoever holds it (null when nobody does). */
export interface LocalOfficeRec {
  id: string;
  level: "metro" | "local";
  code: string;
  sido: string;
  name: string;
  source_url: string;
  checked_at: string;
  head: LocalHeadRec | null;
}

/** member_profiles: what KPA gathered about a member code. */
export interface MemberProfileRec {
  mona_cd: string;
  name: string;
  name_hanja: string | null;
  name_en: string | null;
  links: Record<string, string>;
  source_url: string;
  checked_at: string;
}

/** member_committees: one committee seat. ends_on is null while it is held. */
export interface MemberCommitteeRec {
  mona_cd: string;
  assembly: number;
  committee: string;
  starts_on: string;
  ends_on: string | null;
  source_url: string;
  checked_at: string;
}

export interface ScheduleRec {
  id: string;
  kind: string;
  title: string;
  held_on: string;
  time_text: string | null;
  meeting_div: string | null;
  committee: string | null;
  place: string | null;
  source_url: string;
  fetched_at: string | null;
}

export interface PartyMajorityRec {
  bill_id: string;
  majority: string | null;
  voters: number;
}

export interface BridgeRec {
  bjd_code: string;
  hdong_code: string;
}

export const ATTENDED_STATUSES = ["출석"];
export const NON_PARTICIPATION = "불참";

export interface ReadStore {
  district(id: string): Promise<DistrictRec | null>;
  districtsBySggCodes(sgId: string, codes: string[]): Promise<DistrictRec[]>;
  incumbent(districtId: string): Promise<MemberRec | null>;
  memberList(): Promise<MemberListStatus>;
  billCount(monaCd: string, age: number): Promise<{ count: number; fetched_at: string | null }>;
  recentBills(monaCd: string, age: number, limit: number): Promise<BillRec[]>;
  /** Bills the member led in a term, proposed on or after a KST date, newest first. */
  billsSince(monaCd: string, age: number, sinceIsoDate: string, limit: number): Promise<BillRec[]>;
  /** The committee of every bill the member led in a term. */
  billCommittees(monaCd: string, age: number): Promise<BillCommitteeRec[]>;
  monthlyVoteParticipation(monaCd: string, months: number): Promise<MonthlyRate[]>;
  monthlyAttendance(monaCd: string, months: number): Promise<MonthlyRate[]>;
  attendanceSince(monaCd: string, sinceIsoDate: string): Promise<MonthlyRate | null>;
  generalElections(): Promise<ElectionRec[]>;
  resultsFor(district: DistrictRec): Promise<ResultRec[]>;
  /** Every district of an election, in NEC's order. */
  districtsOf(sgId: string): Promise<DistrictRec[]>;
  /** Every 선거구's final count in one election. */
  countsOf(sgId: string): Promise<CountRec[]>;
  /** This district's final counts across elections, through its lineage. */
  countHistory(district: DistrictRec): Promise<CountRec[]>;
  upcomingCandidates(district: DistrictRec, todayIso: string): Promise<CandidateRec[]>;
  regionTimeline(
    districtId: string,
  ): Promise<{ timeline: RegionTimelineRec; events: RegionEventRec[] } | null>;
  pledgeBoard(districtId: string): Promise<{ board: PledgeBoardRec; pledges: PledgeRec[] } | null>;
  areasForSigungu(sgId: string, sigunguCodes: string[]): Promise<AreaRec[]>;
  bridgeFor(bjdCodes: string[]): Promise<BridgeRec[]>;
  /** Every area row of one district. */
  areasOfDistrict(sgId: string, sggCode: string): Promise<AreaRec[]>;
  /** The 시·도 and 시·군·구 offices with these region codes, each with its holder. */
  localOffices(codes: string[]): Promise<LocalOfficeRec[]>;
  memberProfile(monaCd: string): Promise<MemberProfileRec | null>;
  /** A member's plenary votes in a term, latest first. */
  recentVotes(monaCd: string, age: number, limit: number): Promise<VoteRec[]>;
  /** The bills with these ids, for their names and links. */
  billsByIds(ids: string[]): Promise<BillRec[]>;
  /**
   * How the rest of the member's party voted on each bill: the most common of 찬성, 반대,
   * 기권, or null on a tie. A bill no one else in the party voted on is left out.
   */
  partyMajorities(monaCd: string, billIds: string[]): Promise<PartyMajorityRec[]>;
  /** Every committee seat of a member, latest start first. */
  memberCommittees(monaCd: string): Promise<MemberCommitteeRec[]>;
  /**
   * Plenary sittings, and meetings of the committees the member sits on now, between two
   * KST days inclusive, in date and time order.
   */
  memberSchedule(monaCd: string, from: string, to: string): Promise<ScheduleRec[]>;
  /** Every party on record and every ruling period; both are small curated tables. */
  partyBook(): Promise<{ parties: PartyRec[]; periods: RulingPeriodRec[] }>;
}

// ---------------------------------------------------------------- memory

export interface MemoryTables {
  districts: DistrictRec[];
  members: MemberRec[];
  bills: BillRec[];
  votes: VoteRec[];
  attendance: AttendanceRec[];
  elections: ElectionRec[];
  results: ResultRec[];
  counts: CountRec[];
  lineage: LineageRec[];
  candidates: CandidateRec[];
  regionTimelines: RegionTimelineRec[];
  regionEvents: RegionEventRec[];
  pledgeBoards: PledgeBoardRec[];
  pledges: PledgeRec[];
  areas: AreaRec[];
  bridge: BridgeRec[];
  portraits: PortraitRec[];
  parties: PartyRec[];
  rulingPeriods: RulingPeriodRec[];
  localOffices: Omit<LocalOfficeRec, "head">[];
  localHeads: LocalHeadRec[];
  memberProfiles: MemberProfileRec[];
  memberCommittees: MemberCommitteeRec[];
  schedule: ScheduleRec[];
}

export function emptyTables(): MemoryTables {
  return {
    districts: [],
    members: [],
    bills: [],
    votes: [],
    attendance: [],
    elections: [],
    results: [],
    counts: [],
    lineage: [],
    candidates: [],
    regionTimelines: [],
    regionEvents: [],
    pledgeBoards: [],
    pledges: [],
    areas: [],
    bridge: [],
    portraits: [],
    parties: [],
    rulingPeriods: [],
    localOffices: [],
    localHeads: [],
    memberProfiles: [],
    memberCommittees: [],
    schedule: [],
  };
}

function lastMonths(rates: Map<string, MonthlyRate>, months: number): MonthlyRate[] {
  return [...rates.values()].sort((a, b) => a.month.localeCompare(b.month)).slice(-months);
}

export class MemoryStore implements ReadStore {
  constructor(
    readonly t: MemoryTables,
    /** Where the 'portraits' bucket is served; tests pass one to see portraits. */
    private readonly portraitBase: string | null = null,
  ) {}

  district(id: string) {
    return Promise.resolve(this.t.districts.find((d) => d.id === id) ?? null);
  }
  districtsBySggCodes(sgId: string, codes: string[]) {
    return Promise.resolve(
      this.t.districts.filter((d) => d.sg_id === sgId && codes.includes(d.sgg_code)),
    );
  }
  incumbent(districtId: string) {
    const m = this.t.members.find((m) => m.is_current && m.district_id === districtId);
    if (!m) return Promise.resolve(null);
    const row = this.t.portraits.find((p) => p.mona_cd === m.mona_cd);
    return Promise.resolve({ ...m, portrait: portraitView(row, this.portraitBase) });
  }
  memberList() {
    const current = this.t.members.filter((m) => m.is_current);
    return Promise.resolve({
      fetched_at: latest(...current.map((m) => m.fetched_at)),
      unplaced: current.some((m) => !!m.district_key && !m.district_id),
    });
  }
  billCount(monaCd: string, age: number) {
    // fetched_at falls back to the latest bills ingest for the term, so a
    // member with no sponsored bills still gets a sourced zero.
    const all = this.t.bills.filter((b) => b.age === age);
    const rows = all.filter((b) => b.rst_mona_cd === monaCd);
    return Promise.resolve({
      count: rows.length,
      fetched_at: latest(...rows.map((r) => r.fetched_at)) ??
        latest(...all.map((r) => r.fetched_at)),
    });
  }
  recentBills(monaCd: string, age: number, limit: number) {
    return Promise.resolve(
      this.t.bills
        .filter((b) => b.rst_mona_cd === monaCd && b.age === age)
        .sort((a, b) =>
          (b.propose_dt ?? "").localeCompare(a.propose_dt ?? "") ||
          b.bill_id.localeCompare(a.bill_id)
        )
        .slice(0, limit),
    );
  }
  billsSince(monaCd: string, age: number, sinceIsoDate: string, limit: number) {
    return Promise.resolve(
      this.t.bills
        .filter((b) =>
          b.rst_mona_cd === monaCd && b.age === age && (b.propose_dt ?? "") >= sinceIsoDate
        )
        .sort((a, b) =>
          (b.propose_dt ?? "").localeCompare(a.propose_dt ?? "") ||
          b.bill_id.localeCompare(a.bill_id)
        )
        .slice(0, limit),
    );
  }
  billCommittees(monaCd: string, age: number) {
    return Promise.resolve(
      this.t.bills
        .filter((b) => b.rst_mona_cd === monaCd && b.age === age)
        .slice(0, MAX_TERM_BILLS)
        .map((b) => ({ committee: b.committee ?? null, fetched_at: b.fetched_at })),
    );
  }
  monthlyVoteParticipation(monaCd: string, months: number) {
    const map = new Map<string, MonthlyRate>();
    for (const v of this.t.votes.filter((v) => v.mona_cd === monaCd)) {
      const month = kstYearMonth(new Date(v.vote_at));
      const r = map.get(month) ??
        { month, numerator: 0, denominator: 0, source_url: v.source_url, fetched_at: null };
      r.denominator += 1;
      if (v.result !== NON_PARTICIPATION) r.numerator += 1;
      r.fetched_at = latest(r.fetched_at, v.fetched_at);
      map.set(month, r);
    }
    return Promise.resolve(lastMonths(map, months));
  }
  monthlyAttendance(monaCd: string, months: number) {
    const map = new Map<string, MonthlyRate>();
    for (const a of this.t.attendance.filter((a) => a.mona_cd === monaCd)) {
      const month = a.meeting_date.slice(0, 7);
      const r = map.get(month) ??
        { month, numerator: 0, denominator: 0, source_url: a.source_url, fetched_at: null };
      r.denominator += 1;
      if (ATTENDED_STATUSES.includes(a.status)) r.numerator += 1;
      r.fetched_at = latest(r.fetched_at, a.fetched_at);
      map.set(month, r);
    }
    return Promise.resolve(lastMonths(map, months));
  }
  attendanceSince(monaCd: string, since: string) {
    const rows = this.t.attendance.filter((a) => a.mona_cd === monaCd && a.meeting_date >= since);
    if (rows.length === 0) return Promise.resolve(null);
    return Promise.resolve({
      month: since.slice(0, 7),
      numerator: rows.filter((a) => ATTENDED_STATUSES.includes(a.status)).length,
      denominator: rows.length,
      source_url: rows[0].source_url,
      fetched_at: latest(...rows.map((r) => r.fetched_at)),
    });
  }
  generalElections() {
    return Promise.resolve(this.t.elections.filter((e) => e.sg_typecode === 2 && e.term !== null));
  }
  resultsFor(district: DistrictRec) {
    const belongs = inLineage(
      district,
      this.t.lineage.filter((l) => l.district_id === district.id),
    );
    return Promise.resolve(this.t.results.filter((r) => r.sg_typecode === 2 && belongs(r)));
  }
  districtsOf(sgId: string) {
    return Promise.resolve(
      this.t.districts
        .filter((d) => d.sg_id === sgId)
        .sort((a, b) =>
          (a.s_order ?? Infinity) - (b.s_order ?? Infinity) || a.id.localeCompare(b.id)
        ),
    );
  }
  countsOf(sgId: string) {
    return Promise.resolve(this.t.counts.filter((c) => c.sg_id === sgId && c.sg_typecode === 2));
  }
  countHistory(district: DistrictRec) {
    const belongs = inLineage(
      district,
      this.t.lineage.filter((l) => l.district_id === district.id),
    );
    return Promise.resolve(this.t.counts.filter((c) => c.sg_typecode === 2 && belongs(c)));
  }
  upcomingCandidates(district: DistrictRec, todayIso: string) {
    const upcoming = new Set(
      this.t.elections
        .filter((e) => e.sg_typecode === 2 && e.vote_date !== null && e.vote_date >= todayIso)
        .map((e) => e.sg_id),
    );
    return Promise.resolve(
      this.t.candidates.filter((c) =>
        upcoming.has(c.sg_id) && c.sg_typecode === 2 && c.name_key === district.name_key
      ),
    );
  }
  regionTimeline(districtId: string) {
    const timeline = this.t.regionTimelines.find((r) => r.district_id === districtId);
    if (!timeline) return Promise.resolve(null);
    return Promise.resolve({
      timeline,
      events: this.t.regionEvents
        .filter((e) => e.district_id === districtId)
        .sort((a, b) => a.sort - b.sort),
    });
  }
  pledgeBoard(districtId: string) {
    const board = this.t.pledgeBoards.find((b) => b.district_id === districtId);
    if (!board) return Promise.resolve(null);
    return Promise.resolve({
      board,
      pledges: this.t.pledges
        .filter((p) => p.district_id === districtId)
        .sort((a, b) => a.sort - b.sort),
    });
  }
  areasForSigungu(sgId: string, codes: string[]) {
    return Promise.resolve(
      this.t.areas.filter((a) => a.election_sg_id === sgId && codes.includes(a.sigungu_code)),
    );
  }
  bridgeFor(bjdCodes: string[]) {
    return Promise.resolve(this.t.bridge.filter((b) => bjdCodes.includes(b.bjd_code)));
  }
  areasOfDistrict(sgId: string, sggCode: string) {
    return Promise.resolve(
      this.t.areas.filter((a) => a.election_sg_id === sgId && a.sgg_code === sggCode),
    );
  }
  localOffices(codes: string[]) {
    return Promise.resolve(
      this.t.localOffices.filter((o) => codes.includes(o.code)).map((o): LocalOfficeRec => ({
        ...o,
        head: this.t.localHeads.find((h) => h.office_id === o.id) ?? null,
      })),
    );
  }
  memberProfile(monaCd: string) {
    return Promise.resolve(this.t.memberProfiles.find((p) => p.mona_cd === monaCd) ?? null);
  }
  recentVotes(monaCd: string, age: number, limit: number) {
    // bill_votes rows carry their term; a test row without one counts as this term.
    const ofTerm = (v: VoteRec) => ((v as VoteRec & { age?: number }).age ?? age) === age;
    return Promise.resolve(
      this.t.votes.filter((v) => v.mona_cd === monaCd && ofTerm(v))
        .sort((a, b) => b.vote_at.localeCompare(a.vote_at) || a.bill_id.localeCompare(b.bill_id))
        .slice(0, limit),
    );
  }
  billsByIds(ids: string[]) {
    return Promise.resolve(this.t.bills.filter((b) => ids.includes(b.bill_id)));
  }
  partyMajorities(monaCd: string, billIds: string[]) {
    const party = this.t.members.find((m) => m.mona_cd === monaCd && m.is_current)?.party;
    const mates = new Set(
      this.t.members.filter((m) => m.is_current && m.party === party && m.mona_cd !== monaCd)
        .map((m) => m.mona_cd),
    );
    const out: PartyMajorityRec[] = [];
    for (const id of billIds) {
      const tally = new Map<string, number>();
      for (const v of this.t.votes) {
        if (v.bill_id !== id || !mates.has(v.mona_cd) || v.result === NON_PARTICIPATION) continue;
        tally.set(v.result, (tally.get(v.result) ?? 0) + 1);
      }
      if (tally.size === 0) continue;
      const top = Math.max(...tally.values());
      const leaders = [...tally].filter(([, n]) => n === top);
      out.push({
        bill_id: id,
        majority: leaders.length === 1 ? leaders[0][0] : null,
        voters: [...tally.values()].reduce((a, b) => a + b, 0),
      });
    }
    return Promise.resolve(out);
  }
  memberCommittees(monaCd: string) {
    return Promise.resolve(
      this.t.memberCommittees.filter((c) => c.mona_cd === monaCd)
        .sort((a, b) =>
          b.starts_on.localeCompare(a.starts_on) || a.committee.localeCompare(b.committee)
        ),
    );
  }
  memberSchedule(monaCd: string, from: string, to: string) {
    const seats = new Set(
      this.t.memberCommittees
        .filter((c) => c.mona_cd === monaCd && c.assembly === 22 && c.ends_on === null)
        .map((c) => c.committee),
    );
    return Promise.resolve(
      this.t.schedule
        .filter((s) => s.held_on >= from && s.held_on <= to)
        .filter((s) => s.kind !== "위원회" || (s.committee !== null && seats.has(s.committee)))
        .sort((a, b) =>
          a.held_on.localeCompare(b.held_on) ||
          (a.time_text ?? "~").localeCompare(b.time_text ?? "~") ||
          a.kind.localeCompare(b.kind) ||
          (a.committee ?? "").localeCompare(b.committee ?? "") ||
          a.title.localeCompare(b.title)
        ),
    );
  }
  partyBook() {
    return Promise.resolve({ parties: this.t.parties, periods: this.t.rulingPeriods });
  }
}

// ---------------------------------------------------------------- postgrest

const SRC = "source_url,fetched_at";

export class PostgrestStore implements ReadStore {
  constructor(
    private readonly db: Postgrest,
    /** `<SUPABASE_URL>/storage/v1/object/public/portraits/`. */
    private readonly portraitBase: string | null = null,
  ) {}

  async district(id: string) {
    const rows = await this.db.select<DistrictRec>("districts", {
      select: `id,sg_id,sgg_code,sd_name,sgg_name,display_name,name_key,${SRC}`,
      id: `eq.${id}`,
    });
    return rows[0] ?? null;
  }
  districtsBySggCodes(sgId: string, codes: string[]) {
    if (codes.length === 0) return Promise.resolve([]);
    return this.db.select<DistrictRec>("districts", {
      select: `id,sg_id,sgg_code,sd_name,sgg_name,display_name,name_key,${SRC}`,
      sg_id: `eq.${sgId}`,
      sgg_code: inList(codes),
    });
  }
  async incumbent(districtId: string) {
    const rows = await this.db.select<MemberRec & { copy: PortraitRec | null }>("members", {
      select: `mona_cd,name,party,reele_gbn,photo_url,district_id,is_current,${SRC},` +
        "copy:portraits(mona_cd,storage_path,license,attribution)",
      district_id: `eq.${districtId}`,
      is_current: "eq.true",
      limit: "1",
    });
    const row = rows[0];
    if (!row) return null;
    const { copy, ...member } = row;
    return { ...member, portrait: portraitView(copy, this.portraitBase) };
  }
  async memberList() {
    const [last, unplaced] = await Promise.all([
      this.db.select<{ fetched_at: string | null }>("members", {
        select: "fetched_at",
        is_current: "eq.true",
        order: "fetched_at.desc",
        limit: "1",
      }),
      this.db.select<{ mona_cd: string }>("members", {
        select: "mona_cd",
        is_current: "eq.true",
        district_key: "not.is.null",
        district_id: "is.null",
        limit: "1",
      }),
    ]);
    return { fetched_at: last[0]?.fetched_at ?? null, unplaced: unplaced.length > 0 };
  }
  async billCount(monaCd: string, age: number) {
    const rows = await this.db.rpc<{ count: number; fetched_at: string | null }[]>(
      "bff_bill_count",
      { p_mona_cd: monaCd, p_age: age },
    );
    return rows[0] ?? { count: 0, fetched_at: null };
  }
  recentBills(monaCd: string, age: number, limit: number) {
    return this.db.select<BillRec>("bills", {
      select:
        `bill_id,bill_name,age,rst_mona_cd,propose_dt,committee_dt,cmt_proc_dt,proc_result,${SRC}`,
      rst_mona_cd: `eq.${monaCd}`,
      age: `eq.${age}`,
      order: "propose_dt.desc.nullslast,bill_id.desc",
      limit: String(limit),
    });
  }
  billsSince(monaCd: string, age: number, sinceIsoDate: string, limit: number) {
    return this.db.select<BillRec>("bills", {
      select: `bill_id,bill_name,age,rst_mona_cd,committee,propose_dt,committee_dt,cmt_proc_dt,` +
        `proc_result,detail_link,${SRC}`,
      rst_mona_cd: `eq.${monaCd}`,
      age: `eq.${age}`,
      propose_dt: `gte.${sinceIsoDate}`,
      order: "propose_dt.desc.nullslast,bill_id.desc",
      limit: String(limit),
    });
  }
  billCommittees(monaCd: string, age: number) {
    return this.db.select<BillCommitteeRec>("bills", {
      select: "committee,fetched_at",
      rst_mona_cd: `eq.${monaCd}`,
      age: `eq.${age}`,
      limit: String(MAX_TERM_BILLS),
    });
  }
  monthlyVoteParticipation(monaCd: string, months: number) {
    return this.db.rpc<MonthlyRate[]>("bff_monthly_vote_participation", {
      p_mona_cd: monaCd,
      p_months: months,
    });
  }
  monthlyAttendance(monaCd: string, months: number) {
    return this.db.rpc<MonthlyRate[]>("bff_monthly_attendance", {
      p_mona_cd: monaCd,
      p_months: months,
    });
  }
  async attendanceSince(monaCd: string, since: string) {
    const rows = await this.db.rpc<MonthlyRate[]>("bff_attendance_since", {
      p_mona_cd: monaCd,
      p_since: since,
    });
    const r = rows[0];
    return r && r.denominator > 0 ? r : null;
  }
  generalElections() {
    return this.db.select<ElectionRec>("elections", {
      select: `sg_id,sg_typecode,sg_name,vote_date,term,count_status,${SRC}`,
      sg_typecode: "eq.2",
      term: "not.is.null",
    });
  }
  async resultsFor(district: DistrictRec) {
    const lineage = await this.db.select<LineageRec>("district_lineage", {
      select: "district_id,sg_id,name_key",
      district_id: `eq.${district.id}`,
    });
    const keys = [...new Set([district.name_key, ...lineage.map((l) => l.name_key)])];
    const rows = await this.db.select<ResultRec>("election_results", {
      select: `sg_id,sg_typecode,huboid,name_key,name,party,share,is_winner,${SRC}`,
      sg_typecode: "eq.2",
      name_key: inList(keys),
    });
    return rows.filter(inLineage(district, lineage));
  }
  districtsOf(sgId: string) {
    // 254 rows, under PostgREST's default row cap.
    return this.db.select<DistrictRec>("districts", {
      select: `id,sg_id,sgg_code,sd_name,sgg_name,display_name,name_key,s_order,${SRC}`,
      sg_id: `eq.${sgId}`,
      order: "s_order.asc.nullslast,id.asc",
    });
  }
  countsOf(sgId: string) {
    return this.db.select<CountRec>("district_counts", {
      select: `sg_id,sg_typecode,name_key,district_id,valid_votes,candidates,counted_share,${SRC}`,
      sg_id: `eq.${sgId}`,
      sg_typecode: "eq.2",
    });
  }
  async countHistory(district: DistrictRec) {
    const lineage = await this.db.select<LineageRec>("district_lineage", {
      select: "district_id,sg_id,name_key",
      district_id: `eq.${district.id}`,
    });
    const keys = [...new Set([district.name_key, ...lineage.map((l) => l.name_key)])];
    const rows = await this.db.select<CountRec>("district_counts", {
      select: `sg_id,sg_typecode,name_key,district_id,valid_votes,candidates,counted_share,${SRC}`,
      sg_typecode: "eq.2",
      name_key: inList(keys),
    });
    return rows.filter(inLineage(district, lineage));
  }
  async upcomingCandidates(district: DistrictRec, todayIso: string) {
    const elections = await this.db.select<{ sg_id: string }>("elections", {
      select: "sg_id",
      sg_typecode: "eq.2",
      vote_date: `gte.${todayIso}`,
    });
    if (elections.length === 0) return [];
    return this.db.select<CandidateRec>("candidates", {
      select: `sg_id,sg_typecode,huboid,kind,name_key,name,party,status,career1,${SRC}`,
      sg_typecode: "eq.2",
      sg_id: inList(elections.map((e) => e.sg_id)),
      name_key: `eq.${district.name_key}`,
    });
  }
  async regionTimeline(districtId: string) {
    const [timeline] = await this.db.select<RegionTimelineRec>("region_timelines", {
      select: `district_id,${SRC}`,
      district_id: `eq.${districtId}`,
    });
    if (!timeline) return null;
    const events = await this.db.select<RegionEventRec>("region_events", {
      select: `district_id,year,title,detail,sort,${SRC}`,
      district_id: `eq.${districtId}`,
      order: "sort.asc",
    });
    return { timeline, events };
  }
  async pledgeBoard(districtId: string) {
    const [board] = await this.db.select<PledgeBoardRec>("pledge_boards", {
      select: `district_id,${SRC}`,
      district_id: `eq.${districtId}`,
    });
    if (!board) return null;
    const pledges = await this.db.select<PledgeRec>("pledges", {
      select: `id,district_id,title,category,status,evidence_url,judgement,sort,${SRC}`,
      district_id: `eq.${districtId}`,
      order: "sort.asc",
    });
    return { board, pledges };
  }
  areasForSigungu(sgId: string, codes: string[]) {
    if (codes.length === 0) return Promise.resolve([]);
    return this.db.select<AreaRec>("district_areas", {
      select: "election_sg_id,sgg_code,hdong_code,hdong_name,sigungu_code",
      election_sg_id: `eq.${sgId}`,
      sigungu_code: inList(codes),
    });
  }
  bridgeFor(bjdCodes: string[]) {
    if (bjdCodes.length === 0) return Promise.resolve([]);
    return this.db.select<BridgeRec>("bjdong_hdong", {
      select: "bjd_code,hdong_code",
      bjd_code: inList(bjdCodes),
    });
  }
  areasOfDistrict(sgId: string, sggCode: string) {
    return this.db.select<AreaRec>("district_areas", {
      select: "election_sg_id,sgg_code,hdong_code,hdong_name,sigungu_code",
      election_sg_id: `eq.${sgId}`,
      sgg_code: `eq.${sggCode}`,
    });
  }
  async localOffices(codes: string[]) {
    if (codes.length === 0) return [];
    const rows = await this.db.select<
      Omit<LocalOfficeRec, "head"> & { local_heads: LocalHeadRec | LocalHeadRec[] | null }
    >("local_offices", {
      select: "id,level,code,sido,name,source_url,checked_at," +
        "local_heads(office_id,name,party,starts_on,how,election_id,source_url,checked_at)",
      code: inList(codes),
    });
    // office_id is local_heads' primary key, so PostgREST embeds one object, not a list.
    return rows.map(({ local_heads, ...o }) => ({
      ...o,
      head: Array.isArray(local_heads) ? local_heads[0] ?? null : local_heads,
    }));
  }
  recentVotes(monaCd: string, age: number, limit: number) {
    return this.db.select<VoteRec>("bill_votes", {
      select: `bill_id,mona_cd,result,vote_at,${SRC}`,
      mona_cd: `eq.${monaCd}`,
      age: `eq.${age}`,
      order: "vote_at.desc,bill_id.asc",
      limit: String(limit),
    });
  }
  billsByIds(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.select<BillRec>("bills", {
      select: "bill_id,bill_name,age,rst_mona_cd,propose_dt,committee_dt,cmt_proc_dt," +
        `proc_result,detail_link,${SRC}`,
      bill_id: inList(ids),
    });
  }
  partyMajorities(monaCd: string, billIds: string[]) {
    if (billIds.length === 0) return Promise.resolve([]);
    return this.db.rpc<PartyMajorityRec[]>("bff_party_majorities", {
      p_mona_cd: monaCd,
      p_bill_ids: billIds,
    });
  }
  async memberProfile(monaCd: string) {
    const rows = await this.db.select<MemberProfileRec>("member_profiles", {
      select: "mona_cd,name,name_hanja,name_en,links,source_url,checked_at",
      mona_cd: `eq.${monaCd}`,
    });
    return rows[0] ?? null;
  }
  memberCommittees(monaCd: string) {
    return this.db.select<MemberCommitteeRec>("member_committees", {
      select: "mona_cd,assembly,committee,starts_on,ends_on,source_url,checked_at",
      mona_cd: `eq.${monaCd}`,
      order: "starts_on.desc,committee.asc",
    });
  }
  memberSchedule(monaCd: string, from: string, to: string) {
    return this.db.rpc<ScheduleRec[]>("bff_member_schedule", {
      p_mona_cd: monaCd,
      p_from: from,
      p_to: to,
    });
  }
  async partyBook() {
    const [parties, periods] = await Promise.all([
      this.db.select<PartyRec>("parties", {
        select: "name,color,color_source_url,color_checked_at,aliases",
      }),
      this.db.select<RulingPeriodRec>("ruling_periods", {
        select: "starts_on,ends_on,party_name",
        order: "starts_on.asc",
      }),
    ]);
    return { parties, periods };
  }
}
