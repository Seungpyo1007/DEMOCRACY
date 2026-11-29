-- How the rest of a member's party voted on the bills they voted on (#109).
--
-- Only read when the BFF's VOTE_PARTY_COMPARISON switch is on, which waits for the legal
-- check on showing a member's votes next to their party's (docs/ELECTION_LAW.md). The
-- plain record of each vote does not use this.
--
-- The party is the one members holds today, not the one at the time of the vote: the
-- Assembly's member list carries no party history. The member themselves is left out, so
-- the answer is what the others did. 불참 is not a position and is not counted. A tie, or
-- no other member of the party voting, gives no majority.

create or replace function public.bff_party_majorities(p_mona_cd text, p_bill_ids text[])
returns table (bill_id text, majority text, voters int)
language sql stable set search_path = '' as $$
  with me as (
    select party from public.members where mona_cd = p_mona_cd and is_current
  ),
  tally as (
    select v.bill_id, v.result, count(*)::int as n
    from public.bill_votes v
    join public.members m on m.mona_cd = v.mona_cd and m.is_current
    join me on m.party = me.party
    where v.bill_id = any (p_bill_ids)
      and v.mona_cd <> p_mona_cd
      and v.result <> '불참'
    group by v.bill_id, v.result
  ),
  ranked as (
    select bill_id, result, n,
           sum(n) over (partition by bill_id)::int as voters,
           rank() over (partition by bill_id order by n desc) as r,
           count(*) over (partition by bill_id, n) as same_n
    from tally
  )
  -- A tie leaves one row per bill with no majority.
  select distinct on (bill_id) bill_id, case when same_n = 1 then result end, voters
  from ranked
  where r = 1
  order by bill_id
$$;

revoke execute on function public.bff_party_majorities(text, text[])
  from public, anon, authenticated;
