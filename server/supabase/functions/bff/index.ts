// Entry point for the `bff` edge function.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by the
// platform; the rest are `supabase secrets set`.
import { createAuth } from "../_shared/auth.ts";
import { createPostgrest } from "../_shared/postgrest.ts";
import { PostgrestAccountStore } from "./account_store.ts";
import { PostgrestCommunityStore } from "./community_store.ts";
import { createHandler } from "./handler.ts";
import { PostgrestStore } from "./store.ts";

const env = (name: string) => Deno.env.get(name) ?? "";

const db = createPostgrest(fetch, env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
const handler = createHandler({
  store: new PostgrestStore(
    db,
    `${env("SUPABASE_URL").replace(/\/$/, "")}/storage/v1/object/public/portraits/`,
  ),
  accounts: new PostgrestAccountStore(db),
  community: new PostgrestCommunityStore(db),
  auth: createAuth(
    fetch,
    env("SUPABASE_URL"),
    env("SUPABASE_ANON_KEY"),
    env("SUPABASE_SERVICE_ROLE_KEY"),
  ),
  fetch,
  jusoKey: env("JUSO_API_KEY"),
  vworldKey: env("VWORLD_KEY"),
  vworldDomain: Deno.env.get("VWORLD_DOMAIN") || undefined,
  // `supabase secrets set VOTE_PARTY_COMPARISON=1` once the legal check allows it.
  votePartyComparison: env("VOTE_PARTY_COMPARISON") === "1",
  // Error class names only: no query strings, coordinates or addresses.
  logError: (message) => console.error(message),
});

Deno.serve(handler);
