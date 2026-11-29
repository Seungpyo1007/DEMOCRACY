// A TS mirror of the app's Dart parsers' required-field rules
// (app/lib/src/core/provenance/source_metadata.dart, features/district/domain/*,
// features/history/domain/history_record.dart, features/pledges/domain/pledge.dart,
// features/results/domain/*, features/reviews/domain/resident_review.dart,
// features/reviews/domain/discussion.dart,
// features/reviews/data/remote_*).
// Returns a list of violations; empty = the app would parse it.
//
// One deliberate difference: `record.attendance` / `record.votes` are optional
// (the app is making them optional); `record.bills` stays required.

type J = Record<string, unknown>;
const isMap = (v: unknown): v is J => v !== null && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

function source(v: unknown, field: string, errs: string[]) {
  if (!isMap(v)) return errs.push(`${field}: no source object`);
  if (!nonEmpty(v.sourceUrl)) return errs.push(`${field}: sourceUrl missing`);
  let u: URL;
  try {
    u = new URL(v.sourceUrl);
  } catch {
    return errs.push(`${field}: sourceUrl not a URL`);
  }
  if (!["http:", "https:"].includes(u.protocol) || u.host === "") {
    errs.push(`${field}: sourceUrl not absolute http(s)`);
  }
  if (!nonEmpty(v.fetchedAt) || Number.isNaN(Date.parse(v.fetchedAt))) {
    errs.push(`${field}: fetchedAt missing or unparseable`);
  }
}

function sourcedValue(v: unknown, field: string, errs: string[]) {
  if (!isMap(v)) return errs.push(`${field}: no value object`);
  if (typeof v.value !== "number") errs.push(`${field}: value not a number`);
  source(v, field, errs);
}

function series(v: unknown, field: string, errs: string[]) {
  if (!isMap(v)) return errs.push(`${field}: series not an object`);
  const pts = Array.isArray(v.points) ? v.points : [];
  if (pts.length === 0) errs.push(`${field}: series needs at least one point`);
  pts.forEach((p, i) => {
    if (!isMap(p) || !nonEmpty(p.label) || typeof p.value !== "number") {
      errs.push(`${field}.points[${i}]: needs label and numeric value`);
    }
  });
  source(v.source, field, errs);
}

/**
 * PartyRef.fromJson: `partyInfo` is optional and read defensively (an app without it reads
 * `party` alone), but when sent it must be well formed and name the same party as `party`.
 */
function partyInfo(holder: J, field: string, errs: string[]) {
  const p = holder.partyInfo;
  if (p === undefined || p === null) return;
  if (!isMap(p)) return errs.push(`${field}.partyInfo: not an object`);
  if (!nonEmpty(p.name)) errs.push(`${field}.partyInfo.name: required`);
  if (typeof holder.party === "string" && p.name !== holder.party) {
    errs.push(`${field}.partyInfo.name: must match party`);
  }
  if (p.color !== null && !(typeof p.color === "string" && /^#[0-9A-F]{6}$/.test(p.color))) {
    errs.push(`${field}.partyInfo.color: #RRGGBB or null`);
  }
  if (p.side !== null && p.side !== "ruling" && p.side !== "opposition") {
    errs.push(`${field}.partyInfo.side: ruling, opposition or null`);
  }
}

function politician(v: unknown, field: string, errs: string[]) {
  if (!isMap(v)) return errs.push(`${field}: not an object`);
  if (typeof v.id !== "string" || typeof v.name !== "string") {
    errs.push(`${field}: id and name are required`);
  }
  for (const k of ["party", "summary", "portraitUrl", "portraitCredit"]) {
    if (v[k] !== undefined && v[k] !== null && typeof v[k] !== "string") {
      errs.push(`${field}.${k}: must be a string`);
    }
  }
  partyInfo(v, field, errs);
  if (Array.isArray(v.stats)) {
    v.stats.forEach((s, i) => {
      if (!isMap(s) || !nonEmpty(s.label)) return errs.push(`${field}.stats[${i}]: label required`);
      sourcedValue(s.value, `${field}.stats.${s.label}`, errs);
    });
  }
  if (isMap(v.record)) {
    const r = v.record;
    if (!isMap(r.bills)) {
      errs.push(`${field}.record.bills: required when record is present`);
    } else {
      const items = Array.isArray(r.bills.items) ? r.bills.items : [];
      items.forEach((b, i) => {
        if (!isMap(b) || !nonEmpty(b.id) || !nonEmpty(b.title)) {
          errs.push(`${field}.record.bills.items[${i}]: needs id and title`);
        }
      });
      source(r.bills.source, `${field}.record.bills`, errs);
    }
    if (r.attendance !== undefined) series(r.attendance, `${field}.record.attendance`, errs);
    if (r.votes !== undefined) series(r.votes, `${field}.record.votes`, errs);
  }
}

function district(v: unknown, errs: string[]) {
  if (!isMap(v)) return errs.push("district: block required");
  if (!nonEmpty(v.id) || !nonEmpty(v.displayName)) errs.push("district: id and displayName");
}

export function validateDistrictProfile(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["profile: not an object"];
  district(json.district, errs);
  // A vacant seat has no incumbent, and says so; anything else must name one.
  if (json.vacant === true) {
    if (json.incumbent !== null && json.incumbent !== undefined) {
      errs.push("incumbent: a vacant seat has none");
    }
  } else {
    politician(json.incumbent ?? {}, "incumbent", errs);
  }
  if (json.candidates !== undefined && !Array.isArray(json.candidates)) {
    errs.push("candidates: not a list");
  }
  (Array.isArray(json.candidates) ? json.candidates : []).forEach((c, i) =>
    politician(c, `candidates[${i}]`, errs)
  );
  source(json.source, "district", errs);
  return errs;
}

export function validateHistoryRecord(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["history: not an object"];
  district(json.district, errs);

  const region = json.region;
  if (!isMap(region)) {
    errs.push("region: block required");
  } else {
    (Array.isArray(region.events) ? region.events : []).forEach((e, i) => {
      if (!isMap(e) || !nonEmpty(e.title)) return errs.push(`region.events[${i}]: title`);
      if (e.year !== null && e.year !== undefined && !Number.isInteger(e.year)) {
        errs.push(`region.events[${i}]: year neither int nor null`);
      }
      if (e.source !== undefined) source(e.source, `region.events[${i}]`, errs);
    });
    source(region.source, "region", errs);
  }

  const elections = json.elections;
  if (!isMap(elections)) {
    errs.push("elections: block required");
  } else {
    (Array.isArray(elections.rows) ? elections.rows : []).forEach((r, i) => {
      if (!isMap(r) || !Number.isInteger(r.term) || !Number.isInteger(r.year)) {
        return errs.push(`elections.rows[${i}]: term and year`);
      }
      if (r.ongoing === true) return;
      const w = r.winner;
      if (!isMap(w) || !nonEmpty(w.name) || typeof r.share !== "number") {
        return errs.push(`elections.rows[${i}]: decided row needs winner and share`);
      }
      partyInfo(w, `elections.rows[${i}].winner`, errs);
    });
    source(elections.source, "elections", errs);
  }

  // null: nobody on record and nothing said; {vacant, source}: the seat is empty.
  const leg = json.legislator;
  if (leg === null) {
    // ok
  } else if (!isMap(leg)) {
    errs.push("legislator: block or null required");
  } else if (leg.vacant === true) {
    if (leg.incumbent !== undefined) errs.push("legislator: a vacant seat has no incumbent");
    source(leg.source, "legislator", errs);
  } else {
    const inc = leg.incumbent;
    if (!isMap(inc) || typeof inc.id !== "string" || typeof inc.name !== "string") {
      errs.push("legislator.incumbent: id and name");
    } else {
      partyInfo(inc, "legislator.incumbent", errs);
    }
    (Array.isArray(leg.events) ? leg.events : []).forEach((e, i) => {
      if (!isMap(e) || !nonEmpty(e.mark) || !nonEmpty(e.title)) {
        errs.push(`legislator.events[${i}]: mark and title`);
      }
    });
    source(leg.source, "legislator", errs);
  }
  return errs;
}

const PLEDGE_STATUSES = ["notJudged", "fulfilled", "inProgress", "unfulfilled", "reversed"];

export function validatePledgeBoard(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["pledges: not an object"];
  (Array.isArray(json.pledges) ? json.pledges : []).forEach((p, i) => {
    const f = `pledges[${i}]`;
    if (!isMap(p) || typeof p.id !== "string" || !nonEmpty(p.title)) {
      return errs.push(`${f}: id and title`);
    }
    if (!PLEDGE_STATUSES.includes(p.status as string)) errs.push(`${f}: unknown status`);
    if (
      p.status === "notJudged" &&
      (p.judgement !== undefined || p.evidenceUrl !== undefined)
    ) {
      errs.push(`${f}: notJudged carries no judgement or evidenceUrl`);
    }
    if (p.status === "reversed") {
      let okUrl = false;
      try {
        okUrl = typeof p.evidenceUrl === "string" && !!new URL(p.evidenceUrl);
      } catch { /* invalid */ }
      if (!okUrl) errs.push(`${f}: reversed requires evidenceUrl`);
    }
    source(p.source, f, errs);
    const j = p.judgement;
    if (isMap(j) && Array.isArray(j.steps) && j.steps.length > 0) {
      j.steps.forEach((s, k) => {
        if (!isMap(s) || !nonEmpty(s.actor)) errs.push(`${f}.judgement.steps[${k}]: actor`);
      });
      source(j.source, `${f}.judgement`, errs);
    }
  });
  source(json.source, "pledgeBoard", errs);
  return errs;
}

/**
 * DirectionReport (features/ai_match/domain/direction_report.dart). Each block
 * is optional -- null or absent is 준비 중 -- but a block that is present must
 * parse. The BFF serves `trend` only; `stances` and `issues` are model output
 * and must stay null until something produces them with a disclosure.
 */
export function validateDirectionReport(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["direction: not an object"];
  const t = json.trend;
  if (t !== null && t !== undefined) {
    if (!isMap(t)) {
      errs.push("trend: not an object");
    } else {
      for (const k of ["legislatorName", "fromTerm", "toTerm", "summary"]) {
        if (typeof t[k] !== "string") errs.push(`trend.${k}: must be a string`);
      }
      if (!Number.isInteger(t.billCount)) errs.push("trend.billCount: must be an int");
      for (const k of ["fromCount", "toCount", "excludedCount"]) {
        if (t[k] !== undefined && t[k] !== null && !Number.isInteger(t[k])) {
          errs.push(`trend.${k}: must be an int when present`);
        }
      }
      (Array.isArray(t.fields) ? t.fields : []).forEach((f, i) => {
        const share = (v: unknown) => v === null || typeof v === "number";
        if (!isMap(f) || !nonEmpty(f.label) || !share(f.from) || !share(f.to)) {
          return errs.push(`trend.fields[${i}]: needs label and from/to as number or null`);
        }
        if (f.from === null && f.to === null) errs.push(`trend.fields[${i}]: no term at all`);
      });
      source(t.source, "direction.trend", errs);
    }
  }
  for (const k of ["stances", "issues"]) {
    if (json[k] !== null && json[k] !== undefined) {
      errs.push(`${k}: model output is not served`);
    }
  }
  return errs;
}

const isoDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * MemberBills (features/ai_match/domain/member_bills.dart): the incumbent's bills in a window,
 * the raw text the app's on-device AI reads. Every bill needs an id, a title, a KST date and its
 * own presentable link, because the app cites each one back to the reader by that link.
 */
export function validateMemberBills(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["bills: not an object"];
  const l = json.legislator;
  if (!isMap(l) || !nonEmpty(l.id) || !nonEmpty(l.name)) errs.push("legislator: id and name");
  if (!isoDate(json.since)) errs.push("since: YYYY-MM-DD");
  if (!Array.isArray(json.bills)) errs.push("bills: list required");
  (Array.isArray(json.bills) ? json.bills : []).forEach((b, i) => {
    if (!isMap(b) || !nonEmpty(b.id) || !nonEmpty(b.title)) {
      return errs.push(`bills[${i}]: id and title`);
    }
    if (!isoDate(b.proposedOn)) errs.push(`bills[${i}].proposedOn: YYYY-MM-DD`);
    if (b.committee !== null && b.committee !== undefined && typeof b.committee !== "string") {
      errs.push(`bills[${i}].committee: string or null`);
    }
    // A bill carries its link; its fetch time is the list's.
    source(
      { sourceUrl: b.sourceUrl, fetchedAt: "1970-01-01T00:00:00Z" },
      `bills[${i}]`,
      errs,
    );
  });
  source(json.source, "bills", errs);
  return errs;
}

/** KstInstant.parse: parseable, and stating its offset (Z or ±hh:mm). */
function offsetTimestamp(v: unknown): boolean {
  return nonEmpty(v) && !Number.isNaN(Date.parse(v)) && /(Z|[+-]\d{2}:?\d{2})$/.test(v);
}

const isRate = (v: unknown, max = 100) => typeof v === "number" && v >= 0 && v <= max;

/** PollDisclosure.fromJson: all the 제108조제5항 items, or the series does not parse. */
function pollDisclosure(v: unknown, field: string, errs: string[]) {
  if (!isMap(v)) return errs.push(`${field}.disclosure: required`);
  for (const k of ["client", "pollster", "samplingMethod", "surveyMethod"]) {
    if (!nonEmpty(v[k])) errs.push(`${field}.disclosure.${k}: required`);
  }
  for (const k of ["fieldStart", "fieldEnd"]) {
    if (!offsetTimestamp(v[k])) errs.push(`${field}.disclosure.${k}: timestamp with offset`);
  }
  if (!Number.isInteger(v.sampleSize) || (v.sampleSize as number) <= 0) {
    errs.push(`${field}.disclosure.sampleSize: positive int`);
  }
  if (!isRate(v.marginOfError, 50)) errs.push(`${field}.disclosure.marginOfError: 0..50`);
  for (const k of ["confidenceLevel", "responseRate"]) {
    if (!isRate(v[k])) errs.push(`${field}.disclosure.${k}: 0..100`);
  }
  for (const k of ["questionnaire", "nesdcRegistration"]) {
    let okUrl = false;
    try {
      const u = new URL(v[k] as string);
      okUrl = ["http:", "https:"].includes(u.protocol) && u.host !== "";
    } catch { /* invalid */ }
    if (!okUrl) errs.push(`${field}.disclosure.${k}: absolute http(s) URL`);
  }
  source(v.source, `${field}.disclosure`, errs);
}

/**
 * RawElectionResults.fromJson (features/results/domain/election_results.dart,
 * election_schedule.dart, poll_disclosure.dart). The schedule key must be
 * present: null states that no election is pending, absence fails to parse.
 */
export function validateElectionResults(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["results: not an object"];

  if (!("electionSchedule" in json)) {
    errs.push("electionSchedule: key required (null when no election is pending)");
  } else if (json.electionSchedule !== null) {
    const s = json.electionSchedule;
    if (!isMap(s)) {
      errs.push("electionSchedule: object or null");
    } else {
      if (!offsetTimestamp(s.pollsClose)) errs.push("electionSchedule.pollsClose: with offset");
      if (
        s.electionName !== undefined && s.electionName !== null &&
        typeof s.electionName !== "string"
      ) {
        errs.push("electionSchedule.electionName: must be a string");
      }
      source(s.source, "electionSchedule", errs);
    }
  }
  if (
    json.electionName !== undefined && json.electionName !== null &&
    typeof json.electionName !== "string"
  ) {
    errs.push("electionName: must be a string");
  }
  if (json.live !== undefined && json.live !== null && typeof json.live !== "boolean") {
    errs.push("live: must be a boolean");
  }
  // Optional so a fixture without it still parses; when present it must be a source.
  if (json.overallSource !== undefined && json.overallSource !== null) {
    source(json.overallSource, "overallSource", errs);
  }

  (Array.isArray(json.districts) ? json.districts : []).forEach((d, i) => {
    const f = `districts[${i}]`;
    if (!isMap(d) || !nonEmpty(d.districtId) || typeof d.districtName !== "string") {
      return errs.push(`${f}: districtId and districtName`);
    }
    if (typeof d.countedShare !== "number") errs.push(`${f}: countedShare not a number`);
    (Array.isArray(d.tallies) ? d.tallies : []).forEach((t, k) => {
      if (!isMap(t) || !nonEmpty(t.name) || typeof t.share !== "number") {
        return errs.push(`${f}.tallies[${k}]: name and share`);
      }
      if (t.party !== undefined && t.party !== null && typeof t.party !== "string") {
        errs.push(`${f}.tallies[${k}].party: must be a string`);
      }
      partyInfo(t, `${f}.tallies[${k}]`, errs);
    });
    source(d.source, f, errs);
  });

  (Array.isArray(json.historical) ? json.historical : []).forEach((p, i) => {
    if (!isMap(p) || !Number.isInteger(p.year) || typeof p.share !== "number") {
      errs.push(`historical[${i}]: int year and numeric share`);
    }
  });

  (Array.isArray(json.polls) ? json.polls : []).forEach((p, i) => {
    const f = `polls[${i}]`;
    if (!isMap(p) || !nonEmpty(p.label)) return errs.push(`${f}: label`);
    (Array.isArray(p.points) ? p.points : []).forEach((pt, k) => {
      if (!isMap(pt) || !Number.isInteger(pt.year) || typeof pt.share !== "number") {
        errs.push(`${f}.points[${k}]: int year and numeric share`);
      }
    });
    pollDisclosure(p.disclosure, f, errs);
  });
  return errs;
}

export function validateAddressSuggestions(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json) || !Array.isArray(json.suggestions)) return ["suggestions: list required"];
  json.suggestions.forEach((s, i) => {
    if (!isMap(s) || !nonEmpty(s.address)) return errs.push(`suggestions[${i}]: address`);
    const d = s.district;
    if (!isMap(d) || !nonEmpty(d.id) || !nonEmpty(d.displayName)) {
      errs.push(`suggestions[${i}]: district id/displayName`);
    }
    // Optional: an app from before #98 never reads it.
    if (s.local !== undefined) localPair(s.local, `suggestions[${i}].local`, errs);
  });
  return errs;
}

/** LocalRef.fromJson: a 2-digit 시·도 or 5-digit 시·군·구 code, and the office's name. */
function localRef(v: unknown, level: "metro" | "local", field: string, errs: string[]) {
  if (v === null) return;
  if (!isMap(v)) return errs.push(`${field}: object or null`);
  if (!(level === "metro" ? /^[0-9]{2}$/ : /^[0-9]{5}$/).test(String(v.id))) {
    errs.push(`${field}.id: ${level === "metro" ? 2 : 5}-digit code`);
  }
  if (v.level !== level) errs.push(`${field}.level: ${level}`);
  if (!nonEmpty(v.name) || !nonEmpty(v.displayName)) errs.push(`${field}: name/displayName`);
}

function localPair(v: unknown, field: string, errs: string[]) {
  if (!isMap(v)) return errs.push(`${field}: object required`);
  localRef(v.metro, "metro", `${field}.metro`, errs);
  localRef(v.local, "local", `${field}.local`, errs);
}

/** DistrictLocal.fromJson: GET /districts/{id}/local. */
export function validateDistrictLocal(json: unknown): string[] {
  const errs: string[] = [];
  localPair(json, "local", errs);
  if (isMap(json) && typeof json.needsAddress !== "boolean") {
    errs.push("needsAddress: bool required");
  }
  return errs;
}

/** LocalProfile.fromJson: GET /local/{code}/profile. head is null when nobody holds it. */
export function validateLocalProfile(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["profile: object required"];
  const o = json.office;
  if (!isMap(o)) {
    errs.push("office: object required");
  } else {
    localRef(o, o.level === "metro" ? "metro" : "local", "office", errs);
    if (!nonEmpty(o.sido)) errs.push("office.sido: required");
  }
  source(json.source, "source", errs);
  const h = json.head;
  if (h !== null) {
    if (!isMap(h)) return [...errs, "head: object or null"];
    if (!nonEmpty(h.name)) errs.push("head.name: required");
    if (!nonEmpty(h.party)) errs.push("head.party: required");
    partyInfo(h, "head", errs);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(h.startsOn))) errs.push("head.startsOn: date");
    if (!nonEmpty(h.how)) errs.push("head.how: required");
    source(h.source, "head.source", errs);
  }
  return errs;
}

/** MemberDetail.fromJson: GET /districts/{id}/member. profile and committees may be null. */
export function validateMemberDetail(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["member: object required"];
  if (!nonEmpty(json.name)) errs.push("name: required");
  source(json.source, "source", errs);
  const p = json.profile;
  if (p !== null) {
    if (!isMap(p)) return [...errs, "profile: object or null"];
    for (const k of ["nameHanja", "nameEn"]) {
      if (p[k] !== null && !nonEmpty(p[k])) errs.push(`profile.${k}: string or null`);
    }
    const links = Array.isArray(p.links) ? p.links : null;
    if (links === null) errs.push("profile.links: list required");
    links?.forEach((l, i) => {
      if (!isMap(l) || !nonEmpty(l.kind) || !nonEmpty(l.label)) {
        return errs.push(`profile.links[${i}]: kind and label`);
      }
      if (!nonEmpty(l.url) || !/^https?:\/\//.test(l.url)) {
        errs.push(`profile.links[${i}].url: http(s) URL`);
      }
    });
    source(p.source, "profile.source", errs);
  }
  const c = json.committees;
  if (c !== null) {
    if (!isMap(c)) return [...errs, "committees: object or null"];
    const items = Array.isArray(c.items) ? c.items : [];
    if (items.length === 0) errs.push("committees.items: at least one, or committees null");
    items.forEach((m, i) => {
      const f = `committees.items[${i}]`;
      if (!isMap(m)) return errs.push(`${f}: object`);
      if (!Number.isInteger(m.assembly) || (m.assembly as number) < 1) errs.push(`${f}.assembly`);
      if (!nonEmpty(m.name)) errs.push(`${f}.name: required`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(m.startsOn))) errs.push(`${f}.startsOn: date`);
      if (m.endsOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(m.endsOn))) {
        errs.push(`${f}.endsOn: date or null`);
      }
    });
    source(c.source, "committees.source", errs);
  }
  return errs;
}

const VOTE_RESULTS = ["찬성", "반대", "기권", "불참"];

const SCHEDULE_KINDS = ["본회의", "위원회", "전원위"];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function scheduleItem(v: unknown, f: string, errs: string[]) {
  if (!isMap(v)) return errs.push(`${f}: object`);
  if (!nonEmpty(v.id) || !nonEmpty(v.title)) errs.push(`${f}: id and title`);
  if (!SCHEDULE_KINDS.includes(String(v.kind))) errs.push(`${f}.kind: 본회의/위원회/전원위`);
  if (!ISO_DAY.test(String(v.date))) errs.push(`${f}.date: YYYY-MM-DD`);
  if (v.kind === "위원회" && !nonEmpty(v.committee)) errs.push(`${f}.committee: required`);
  for (const k of ["time", "meeting", "committee", "place"]) {
    if (v[k] !== null && typeof v[k] !== "string") errs.push(`${f}.${k}: string or null`);
  }
}

/** MemberSchedule.fromJson: GET /districts/{id}/schedule. */
export function validateSchedule(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["schedule: object required"];
  if (!nonEmpty(json.name)) errs.push("name: required");
  if (!ISO_DAY.test(String(json.from)) || !ISO_DAY.test(String(json.to))) {
    errs.push("from/to: YYYY-MM-DD");
  }
  if (!Array.isArray(json.committees) || !json.committees.every(nonEmpty)) {
    errs.push("committees: list of names");
  }
  const items = Array.isArray(json.items) ? json.items : null;
  if (items === null) return [...errs, "items: list required"];
  if (items.length > 0 || json.source !== null) source(json.source, "source", errs);
  items.forEach((v, i) => scheduleItem(v, `items[${i}]`, errs));
  return errs;
}

/** WidgetSnapshot.fromJson (and the native widgets): GET /districts/{id}/widget. */
export function validateWidget(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["widget: object required"];
  const m = json.member;
  if (!isMap(m) || !nonEmpty(m.name)) errs.push("member.name: required");
  else partyInfo(m, "member", errs);
  const next = Array.isArray(json.next) ? json.next : null;
  if (next === null || next.length > 3) errs.push("next: list of at most 3");
  next?.forEach((v, i) => scheduleItem(v, `next[${i}]`, errs));
  if ((next?.length ?? 0) > 0 || json.scheduleSource !== null) {
    source(json.scheduleSource, "scheduleSource", errs);
  }
  const v = json.lastVote;
  if (v !== null) {
    if (!isMap(v)) errs.push("lastVote: object or null");
    else {
      if (!nonEmpty(v.billName)) errs.push("lastVote.billName");
      if (!VOTE_RESULTS.includes(String(v.result))) errs.push("lastVote.result");
      if (!ISO_DAY.test(String(v.votedOn))) errs.push("lastVote.votedOn");
      if (!nonEmpty(v.billUrl) || !/^https?:\/\//.test(v.billUrl)) errs.push("lastVote.billUrl");
      source(json.voteSource, "voteSource", errs);
    }
  }
  if ("party" in json || "partyComparison" in json) errs.push("no party comparison on a widget");
  return errs;
}

/**
 * MemberVotes.fromJson: GET /districts/{id}/votes. `party` on an item and
 * `partyComparison` are sent only while the comparison is switched on, and then together.
 */
export function validateMemberVotes(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["votes: object required"];
  if (!nonEmpty(json.name)) errs.push("name: required");
  const items = Array.isArray(json.items) ? json.items : null;
  if (items === null) return [...errs, "items: list required"];
  if (items.length > 0 || json.source !== null) source(json.source, "source", errs);
  const comparing = json.partyComparison !== undefined;
  if (comparing) {
    const c = json.partyComparison;
    if (!isMap(c) || !nonEmpty(c.method)) errs.push("partyComparison: method required");
  }
  items.forEach((v, i) => {
    const f = `items[${i}]`;
    if (!isMap(v)) return errs.push(`${f}: object`);
    if (!nonEmpty(v.billId) || !nonEmpty(v.billName)) errs.push(`${f}: billId and billName`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v.votedOn))) errs.push(`${f}.votedOn: date`);
    if (!VOTE_RESULTS.includes(String(v.result))) errs.push(`${f}.result: 찬성/반대/기권/불참`);
    if (!nonEmpty(v.billUrl) || !/^https?:\/\//.test(v.billUrl)) errs.push(`${f}.billUrl`);
    if (!comparing && v.party !== undefined) errs.push(`${f}.party: sent without partyComparison`);
    if (comparing && v.party !== null) {
      const p = v.party;
      if (!isMap(p)) return errs.push(`${f}.party: object or null`);
      if (p.majority !== null && !["찬성", "반대", "기권"].includes(String(p.majority))) {
        errs.push(`${f}.party.majority: 찬성/반대/기권 or null`);
      }
      if (!Number.isInteger(p.voters) || (p.voters as number) < 1) errs.push(`${f}.party.voters`);
    }
  });
  return errs;
}

/** ReviewBoard.fromJson: summary {average, respondents:int, axes[]}, reviews[]. */
export function validateReviewBoard(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["reviews: not an object"];
  const s = json.summary;
  if (!isMap(s) || typeof s.average !== "number" || !Number.isInteger(s.respondents)) {
    errs.push("summary: average and integer respondents");
  } else {
    (Array.isArray(s.axes) ? s.axes : []).forEach((a, i) => {
      if (!isMap(a) || typeof a.label !== "string" || typeof a.score !== "number") {
        errs.push(`summary.axes[${i}]: label and score`);
      }
    });
  }
  (Array.isArray(json.reviews) ? json.reviews : []).forEach((r, i) => {
    if (
      !isMap(r) || typeof r.id !== "string" || typeof r.body !== "string" ||
      typeof r.score !== "number"
    ) {
      return errs.push(`reviews[${i}]: id, body and score`);
    }
    if (r.author !== undefined && r.author !== null && typeof r.author !== "string") {
      errs.push(`reviews[${i}].author: must be a string`);
    }
    if (r.verifiedResident !== undefined && typeof r.verifiedResident !== "boolean") {
      errs.push(`reviews[${i}].verifiedResident: must be a boolean`);
    }
  });
  return errs;
}

/** The channel and threads: messages need id, author and body; threads id and title. */
export function validateCommunity(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["community: not an object"];
  if (!Array.isArray(json.messages)) errs.push("messages: list required");
  if (!Array.isArray(json.threads)) errs.push("threads: list required");
  (Array.isArray(json.messages) ? json.messages : []).forEach((m, i) => {
    if (!isMap(m) || !nonEmpty(m.id) || typeof m.author !== "string" || !nonEmpty(m.body)) {
      return errs.push(`messages[${i}]: id, author and body`);
    }
    for (const k of ["verifiedResident", "mine"]) {
      if (m[k] !== undefined && typeof m[k] !== "boolean") {
        errs.push(`messages[${i}].${k}: must be a boolean`);
      }
    }
  });
  (Array.isArray(json.threads) ? json.threads : []).forEach((t, i) => {
    if (!isMap(t) || !nonEmpty(t.id) || !nonEmpty(t.title)) {
      return errs.push(`threads[${i}]: id and title`);
    }
    if (t.replies !== undefined && !Number.isInteger(t.replies)) {
      errs.push(`threads[${i}].replies: must be an integer`);
    }
  });
  return errs;
}

/**
 * ThreadPage.fromJson: thread {id, title, source}, bill optional, replies[] with id, author
 * and body. nextCursor is a string or null.
 */
export function validateThread(json: unknown): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["thread page: not an object"];
  const t = json.thread;
  if (!isMap(t) || !nonEmpty(t.id) || !nonEmpty(t.title)) {
    errs.push("thread: id and title");
  } else {
    source(t.source, "thread.source", errs);
    if (t.replies !== undefined && !Number.isInteger(t.replies)) {
      errs.push("thread.replies: must be an integer");
    }
    const b = t.bill;
    if (b !== undefined && b !== null) {
      if (!isMap(b)) {
        errs.push("thread.bill: object or null");
      } else {
        for (const k of ["proposer", "committee", "stage", "proposedAt"]) {
          if (b[k] !== undefined && b[k] !== null && typeof b[k] !== "string") {
            errs.push(`thread.bill.${k}: must be a string`);
          }
        }
      }
    }
  }
  if (!Array.isArray(json.replies)) errs.push("replies: list required");
  (Array.isArray(json.replies) ? json.replies : []).forEach((r, i) => {
    if (!isMap(r) || !nonEmpty(r.id) || typeof r.author !== "string" || !nonEmpty(r.body)) {
      return errs.push(`replies[${i}]: id, author and body`);
    }
    for (const k of ["verifiedResident", "mine", "hidden"]) {
      if (r[k] !== undefined && typeof r[k] !== "boolean") {
        errs.push(`replies[${i}].${k}: must be a boolean`);
      }
    }
    if (r.createdAt !== undefined && Number.isNaN(Date.parse(String(r.createdAt)))) {
      errs.push(`replies[${i}].createdAt: unparseable`);
    }
  });
  if (json.nextCursor !== undefined && json.nextCursor !== null && !nonEmpty(json.nextCursor)) {
    errs.push("nextCursor: string or null");
  }
  return errs;
}

/** The envelope every BFF response shares. */
export function validateEnvelope(json: unknown, expectError: boolean): string[] {
  const errs: string[] = [];
  if (!isMap(json)) return ["envelope: not an object"];
  if (
    !nonEmpty(json.servedAt) || !/Z$/.test(json.servedAt) || Number.isNaN(Date.parse(json.servedAt))
  ) {
    errs.push("envelope: servedAt must be ISO-8601 UTC");
  }
  if (expectError) {
    const e = json.error;
    const codes = [
      "not_found",
      "no_match",
      "not_curated",
      "bad_request",
      "upstream",
      "internal",
      "unauthorized",
      "forbidden",
      "consent_required",
      "conflict",
      "too_soon",
      "residency_required",
      "content_rejected",
      "rate_limited",
    ];
    if (!isMap(e) || !codes.includes(e.code as string) || typeof e.message !== "string") {
      errs.push("envelope: error {code, message}");
    }
  } else if (!isMap(json.data)) {
    errs.push("envelope: data object required");
  }
  return errs;
}
