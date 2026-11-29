// KoreaPoliticsAPI release → kpa_apply (see the kpa_import migration).
//
//   mode=latest     the repo's latest release; skipped when kpa_imports already has its tag
//   tag=v2026.10.22 a given release, for pinning or rolling back
//   force=1         apply even when the tag was applied before
//
// Every file is checked against manifest.json before anything is written.

import { kstToday } from "../_shared/dates.ts";
import type { FetchLike } from "../_shared/http.ts";
import type { Postgrest } from "../_shared/postgrest.ts";

export const KPA_REPO = "Seungpyo1007/KoreaPoliticsAPI";
export const SCHEMA_VERSION = 1;

/** The licences public.portraits accepts. */
const ASSEMBLY_LICENSES = new Set(["unconfirmed", "kogl-1", "permitted"]);

/**
 * The files this pass reads. people.json maps a photo's person to a mona_cd, names the
 * local heads and gives every Assembly member's profile; terms.json says who sits in the
 * Assembly and who holds a local office today; offices.json is read for the 시·도 and
 * 시·군·구 offices only.
 */
export const KPA_FILES = [
  "parties.json",
  "ruling_periods.json",
  "pledges.json",
  "photos.json",
  "people.json",
  "terms.json",
  "offices.json",
] as const;

/**
 * Files a release may lack. committees.json arrived in v2026.11.29; an older release,
 * pinned to roll back, leaves member_committees as it was instead of failing.
 */
export const KPA_OPTIONAL_FILES = ["committees.json"] as const;

/** KPA's office types for local government heads, and the level each one is stored as. */
const LOCAL_LEVELS: Record<string, "metro" | "local"> = {
  "metro-head": "metro",
  "local-head": "local",
};

export interface KpaIngestDeps {
  db: Postgrest;
  fetch: FetchLike;
  now?: () => Date;
}

type J = Record<string, unknown>;

interface Release {
  tag_name: string;
  assets: { name: string; browser_download_url: string }[];
}

export interface Manifest {
  tag: string;
  schema_version: number;
  files: Record<string, { records: number; sha256: string }>;
}

const TAG = /^v\d{4}\.\d{2}\.\d{2}(\.\d+)?$/;

async function get(fetchFn: FetchLike, url: string, accept: string): Promise<Uint8Array> {
  const res = await fetchFn(url, {
    headers: { Accept: accept, "User-Agent": "democracy-ingest-kpa" },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`${url} answered ${res.status}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function parse(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(`${name}: not JSON`);
  }
}

/** Checks one file against its manifest entry and returns the parsed array. */
export async function verifyFile(
  manifest: Manifest,
  name: string,
  bytes: Uint8Array,
): Promise<J[]> {
  const entry = manifest.files[name];
  if (!entry) throw new Error(`${name}: not in the manifest`);
  const sum = await sha256Hex(bytes);
  if (sum !== entry.sha256.toLowerCase()) {
    throw new Error(`${name}: sha256 ${sum} does not match the manifest`);
  }
  const data = parse(bytes, name);
  if (!Array.isArray(data)) throw new Error(`${name}: not an array`);
  if (data.length !== entry.records) {
    throw new Error(`${name}: ${data.length} records, the manifest says ${entry.records}`);
  }
  return data as J[];
}

export function checkManifest(raw: unknown, tag: string): Manifest {
  const m = raw as Manifest;
  if (!m || typeof m !== "object" || typeof m.files !== "object" || m.files === null) {
    throw new Error("manifest.json: no files map");
  }
  if (m.schema_version !== SCHEMA_VERSION) {
    throw new Error(
      `manifest.json: schema_version ${m.schema_version}, this function reads ${SCHEMA_VERSION}`,
    );
  }
  if (m.tag !== tag) throw new Error(`manifest.json: tag ${m.tag}, release is ${tag}`);
  return m;
}

/**
 * The colour valid on `today`: among entries whose `from` is null (no start known) or not
 * after today, the one that started last. None means no colour.
 */
export function pickColor(colors: unknown, today: string): J | null {
  const list = (Array.isArray(colors) ? colors : []) as J[];
  let best: J | null = null;
  for (const c of list) {
    const from = c.from as string | null | undefined;
    if (from && from > today) continue;
    const bestFrom = (best?.from as string | null | undefined) ?? "";
    if (!best || (from ?? "") >= bestFrom) best = c;
  }
  return best;
}

const PUBLISHERS: [string, string][] = [
  ["nec.go.kr", "중앙선거관리위원회"],
  ["assembly.go.kr", "국회사무처"],
];

/** Who published a source, from its domain. An unknown domain is shown as the host. */
export function publisherFor(url: string): string {
  const host = new URL(url).host.toLowerCase();
  for (const [domain, name] of PUBLISHERS) {
    if (host === domain || host.endsWith(`.${domain}`)) return name;
  }
  return host.replace(/^www\./, "");
}

/** A KPA `checked_at` date is a Korean calendar day. */
function kstMidnight(date: unknown, field: string): string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`${field}: checked_at must be YYYY-MM-DD`);
  }
  return `${date}T00:00:00+09:00`;
}

function firstUrl(v: unknown, field: string): string {
  const url = Array.isArray(v) ? v[0] : undefined;
  if (typeof url !== "string" || !url) throw new Error(`${field}: no source_urls`);
  return url;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function day(v: unknown, field: string): string {
  if (typeof v !== "string" || !DAY.test(v)) throw new Error(`${field} must be YYYY-MM-DD`);
  return v;
}

function optionalText(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** SNS and homepage links, kept only as http(s) URLs. Anything else refuses the release. */
function links(v: unknown, field: string): Record<string, string> {
  if (v === undefined || v === null) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw new Error(`${field}: links is not a map`);
  const out: Record<string, string> = {};
  for (const [kind, url] of Object.entries(v as J)) {
    if (typeof url !== "string" || !/^https?:\/\/[^\s/]+/.test(url)) {
      throw new Error(`${field}: ${kind} link is not an http(s) URL`);
    }
    out[kind] = url;
  }
  return out;
}

export interface Dump {
  parties: J[];
  rulingPeriods: J[];
  pledges: J[];
  photos: J[];
  people: J[];
  terms: J[];
  offices: J[];
  /** Absent in releases before committees.json existed. */
  committees?: J[] | null;
}

/** Turns the dump into kpa_apply's arguments. Throws on anything kpa_apply cannot take. */
export function toApplyArgs(dump: Dump, today: string) {
  const partyName = new Map<string, string>();
  for (const p of dump.parties) partyName.set(String(p.id), String(p.name));

  // One row per name. The record that started last gives the row its kpa_id and note
  // (a record without a period goes after the dated ones), since results look parties up
  // by name and recent elections are the ones shown.
  const started = (p: J) => String((p.period as J | undefined)?.starts_on ?? "");
  const order = (a: J, b: J) =>
    started(b).localeCompare(started(a)) || String(a.id).localeCompare(String(b.id));
  const byName = new Map<string, J[]>();
  for (const p of [...dump.parties].sort(order)) {
    const name = String(p.name ?? "");
    if (!name || !p.id) throw new Error(`parties: a record without id or name`);
    byName.set(name, [...(byName.get(name) ?? []), p]);
  }
  const sameName: { name: string; kpaIds: string[] }[] = [];
  const parties = [...byName.entries()].map(([name, records]) => {
    if (records.length > 1) sameName.push({ name, kpaIds: records.map((r) => String(r.id)) });
    const p = records[0];
    const color = records.map((r) => pickColor(r.colors, today)).find((c) => c) ?? null;
    let predecessor: string | null = null;
    if (p.predecessor) {
      predecessor = partyName.get(String(p.predecessor)) ?? null;
      if (!predecessor) throw new Error(`parties ${p.id}: predecessor ${p.predecessor} unknown`);
    }
    return {
      kpa_id: String(p.id),
      name,
      color: color ? color.hex : null,
      color_source_url: color ? firstUrl(color.source_urls, `parties ${p.id} colour`) : null,
      color_checked_at: color ? color.checked_at : null,
      predecessor,
      note: typeof p.note === "string" ? p.note : null,
    };
  });

  const rulingPeriods = dump.rulingPeriods.map((r) => {
    let party: string | null = null;
    if (r.party_id !== null && r.party_id !== undefined) {
      party = partyName.get(String(r.party_id)) ?? null;
      if (!party) throw new Error(`ruling_periods ${r.starts_on}: party ${r.party_id} unknown`);
    }
    return {
      starts_on: r.starts_on,
      ends_on: r.ends_on ?? null,
      party_name: party,
      president: r.president,
      note: typeof r.note === "string" ? r.note : null,
      source_url: firstUrl(r.source_urls, `ruling_periods ${r.starts_on}`),
    };
  });

  // pledge_boards holds the sitting Assembly, whose districts KPA names by NEC code. A
  // board for an earlier term (assembly/<slug>-<term>) has nowhere to go and is counted,
  // and so is a board for any other office (president, local heads) KPA ships.
  let pastTermBoards = 0;
  let otherOfficeBoards = 0;
  const current = dump.pledges.filter((b) => {
    const office = String(b.office ?? "");
    if (/^assembly\/nec-[0-9a-z]+$/.test(office)) return true;
    if (/^assembly\/[0-9a-z-]+-\d{1,2}$/.test(office)) {
      pastTermBoards++;
      return false;
    }
    if (/^[a-z-]+\/[0-9a-z-]+$/.test(office) && !office.startsWith("assembly/")) {
      otherOfficeBoards++;
      return false;
    }
    throw new Error(`pledges: office ${b.office} is not <type>/<id>`);
  });

  const seen = new Set<string>();
  const boards = current.map((b) => {
    const office = /^assembly\/(nec-[0-9a-z]+)$/.exec(String(b.office))!;
    const sourceUrl = firstUrl(b.source_urls, `pledges ${b.office}`);
    const list = (Array.isArray(b.pledges) ? b.pledges : []) as J[];
    return {
      district_id: office[1],
      source_url: sourceUrl,
      publisher: publisherFor(sourceUrl),
      fetched_at: kstMidnight(b.checked_at, `pledges ${b.office}`),
      pledges: list.map((p, i) => {
        const id = String(p.id ?? "");
        if (!id || typeof p.title !== "string" || !p.title) {
          throw new Error(`pledges ${b.office}: pledge ${i} needs id and title`);
        }
        if (seen.has(id)) throw new Error(`pledges: id ${id} appears twice`);
        seen.add(id);
        return { id, title: p.title, page: p.page ?? null, sort: i };
      }),
    };
  });

  const monaCd = new Map<string, string | null>();
  for (const p of dump.people) {
    const ids = p.external_ids as J | undefined;
    monaCd.set(
      String(p.id),
      typeof ids?.assembly_mona_cd === "string" ? ids.assembly_mona_cd : null,
    );
  }
  const sitting = new Set<string>();
  for (const t of dump.terms) {
    const open = t.ends_on === null || t.ends_on === undefined || String(t.ends_on) >= today;
    if (String(t.office ?? "").startsWith("assembly/") && open) sitting.add(String(t.person_id));
  }
  // portraits holds copies of the sitting members' Assembly photos, so only their
  // licences apply. A Commons photo (cc-by, cc-by-sa) is someone else's file and a
  // former member has no portrait row; both are left out.
  const photos = dump.photos.filter((p) =>
    ASSEMBLY_LICENSES.has(String(p.license)) && sitting.has(String(p.person_id))
  ).map((p) => ({
    person_id: String(p.person_id),
    mona_cd: monaCd.get(String(p.person_id)) ?? null,
    license: p.license,
    attribution: p.attribution ?? null,
    license_checked_at: kstMidnight(p.checked_at, `photos ${p.person_id}`),
    license_note: typeof p.decision === "string" ? p.decision : null,
  }));

  // Everyone KPA links to an Assembly member code, sitting or not: the member page shows
  // earlier terms too. Both tables are KPA's and replaced whole.
  const memberProfiles = dump.people.filter((p) => monaCd.get(String(p.id))).map((p) => {
    const field = `people ${p.id}`;
    const name = optionalText(p.name);
    if (!name) throw new Error(`${field}: no name`);
    const gender = p.gender ?? null;
    if (gender !== null && gender !== "male" && gender !== "female") {
      throw new Error(`${field}: gender ${gender} is not male or female`);
    }
    return {
      mona_cd: monaCd.get(String(p.id))!,
      kpa_person_id: String(p.id),
      name,
      name_hanja: optionalText(p.name_hanja),
      name_en: optionalText(p.name_en),
      gender,
      links: links(p.links, field),
      source_url: firstUrl(p.source_urls, field),
      checked_at: day(p.checked_at, `${field} checked_at`),
    };
  });

  const memberCommittees = dump.committees == null ? null : dump.committees.flatMap((c) => {
    const field = `committees ${c.person_id}`;
    const mona = monaCd.get(String(c.person_id));
    if (!mona) throw new Error(`${field}: no Assembly member code`);
    const sourceUrl = firstUrl(c.source_urls, field);
    const checkedAt = day(c.checked_at, `${field} checked_at`);
    const list = (Array.isArray(c.memberships) ? c.memberships : []) as J[];
    return list.map((m) => {
      const assembly = m.assembly;
      if (typeof assembly !== "number" || !Number.isInteger(assembly) || assembly < 1) {
        throw new Error(`${field}: assembly ${assembly} is not a term number`);
      }
      const committee = optionalText(m.committee);
      if (!committee) throw new Error(`${field}: a membership without a committee`);
      const startsOn = day(m.from, `${field} ${committee} from`);
      const endsOn = m.to === null || m.to === undefined
        ? null
        : day(m.to, `${field} ${committee} to`);
      if (endsOn !== null && endsOn < startsOn) {
        throw new Error(`${field} ${committee}: ends before it starts`);
      }
      return {
        mona_cd: mona,
        assembly,
        committee,
        starts_on: startsOn,
        ends_on: endsOn,
        source_url: sourceUrl,
        checked_at: checkedAt,
      };
    });
  });

  const localOffices = dump.offices.filter((o) => String(o.type) in LOCAL_LEVELS).map((o) => {
    const level = LOCAL_LEVELS[String(o.type)];
    const code = String(o.id ?? "");
    if (!(level === "metro" ? /^[0-9]{2}$/ : /^[0-9]{5}$/).test(code)) {
      throw new Error(
        `offices ${o.type}/${o.id}: id is not a ${level === "metro" ? 2 : 5}-digit code`,
      );
    }
    if (typeof o.name !== "string" || !o.name || typeof o.sido !== "string" || !o.sido) {
      throw new Error(`offices ${o.type}/${o.id} needs name and sido`);
    }
    return {
      id: `${o.type}/${code}`,
      level,
      code,
      sido: o.sido,
      name: o.name,
      source_url: firstUrl(o.source_urls, `offices ${o.type}/${o.id}`),
      checked_at: o.checked_at,
    };
  });

  // The holder is the open term; if KPA ever lists two, the later start wins.
  const officeIds = new Set(localOffices.map((o) => o.id));
  const personName = new Map(dump.people.map((p) => [String(p.id), String(p.name ?? "")]));
  const holder = new Map<string, J>();
  for (const t of dump.terms) {
    const office = String(t.office ?? "");
    if (!(office.split("/")[0] in LOCAL_LEVELS)) continue;
    if (t.ends_on !== null && t.ends_on !== undefined && String(t.ends_on) < today) continue;
    if (!officeIds.has(office)) throw new Error(`terms ${office}: no such office`);
    const seen = holder.get(office);
    if (!seen || String(t.starts_on) > String(seen.starts_on)) holder.set(office, t);
  }
  const localHeads = [...holder.entries()].map(([office, t]) => {
    const name = personName.get(String(t.person_id));
    if (!name) throw new Error(`terms ${office}: person ${t.person_id} unknown`);
    let party: string | null = null;
    if (t.party_id !== null && t.party_id !== undefined) {
      party = partyName.get(String(t.party_id)) ?? null;
      if (!party) throw new Error(`terms ${office}: party ${t.party_id} unknown`);
    }
    return {
      office_id: office,
      kpa_person_id: String(t.person_id),
      name,
      party,
      starts_on: t.starts_on,
      how: String(t.how ?? "elected"),
      election_id: typeof t.election_id === "string" ? t.election_id : null,
      source_url: firstUrl(t.source_urls, `terms ${office}`),
      checked_at: t.checked_at,
    };
  });

  return {
    parties,
    rulingPeriods,
    boards,
    photos,
    sameName,
    pastTermBoards,
    otherOfficeBoards,
    localOffices,
    localHeads,
    memberProfiles,
    memberCommittees,
  };
}

async function release(deps: KpaIngestDeps, tag: string | null): Promise<Release> {
  const path = tag ? `tags/${tag}` : "latest";
  const bytes = await get(
    deps.fetch,
    `https://api.github.com/repos/${KPA_REPO}/releases/${path}`,
    "application/vnd.github+json",
  );
  const r = parse(bytes, "release") as Release;
  if (!r || typeof r.tag_name !== "string" || !Array.isArray(r.assets)) {
    throw new Error("GitHub answered without tag_name or assets");
  }
  return r;
}

export async function runKpaIngest(mode: string, deps: KpaIngestDeps, url: URL) {
  const pinned = url.searchParams.get("tag");
  if (pinned !== null && !TAG.test(pinned)) {
    throw new RangeError(`tag ${pinned} is not vYYYY.MM.DD`);
  }
  if (pinned === null && mode !== "latest") throw new RangeError("mode=latest or tag=<tag>");
  const force = url.searchParams.get("force") === "1";

  const rel = await release(deps, pinned);
  const tag = rel.tag_name;
  if (!force) {
    const done = await deps.db.select("kpa_imports", { select: "tag", tag: `eq.${tag}` });
    if (done.length > 0) return { tag, skipped: "already applied" };
  }

  const asset = (name: string) => {
    const a = rel.assets.find((x) => x.name === name);
    if (!a) throw new Error(`release ${tag} has no ${name}`);
    return get(deps.fetch, a.browser_download_url, "application/octet-stream");
  };

  const manifest = checkManifest(parse(await asset("manifest.json"), "manifest.json"), tag);
  const files: Record<string, J[]> = {};
  for (const name of KPA_FILES) files[name] = await verifyFile(manifest, name, await asset(name));
  // An optional file is read when the manifest lists it, and then checked like the rest.
  for (const name of KPA_OPTIONAL_FILES) {
    if (manifest.files[name]) files[name] = await verifyFile(manifest, name, await asset(name));
  }

  const today = kstToday(deps.now?.() ?? new Date());
  const args = toApplyArgs({
    parties: files["parties.json"],
    rulingPeriods: files["ruling_periods.json"],
    pledges: files["pledges.json"],
    photos: files["photos.json"],
    people: files["people.json"],
    terms: files["terms.json"],
    offices: files["offices.json"],
    committees: files["committees.json"] ?? null,
  }, today);

  const applied = await deps.db.rpc<J>("kpa_apply", {
    p_tag: tag,
    p_schema_version: manifest.schema_version,
    p_files: manifest.files,
    p_parties: args.parties,
    p_ruling_periods: args.rulingPeriods,
    p_boards: args.boards,
    p_photos: args.photos,
    p_local_offices: args.localOffices,
    p_local_heads: args.localHeads,
    p_member_profiles: args.memberProfiles,
    p_member_committees: args.memberCommittees,
  });
  return {
    tag,
    ...applied,
    partiesSharingName: args.sameName,
    pastTermBoards: args.pastTermBoards,
    otherOfficeBoards: args.otherOfficeBoards,
  };
}
