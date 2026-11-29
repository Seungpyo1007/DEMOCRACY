-- The Assembly's plenary and committee schedule (ALLSCHEDULE), for the member page and
-- the home-screen widget.
--
-- Only 본회의, 위원회 and 전원위 rows are kept. Press conferences and other events in the
-- same feed name their hosts in free text, which would need name matching to tie to a
-- member, so they wait.
--
-- A meeting can be moved or dropped. Each run replaces the months it fetched: rows in
-- those months that the run did not see again are deleted (ingest-assembly mode=schedule).

create table public.assembly_schedule (
  id          text primary key,          -- sha256 of kind, date, time, committee, title
  kind        text not null check (kind in ('본회의', '위원회', '전원위')),
  title       text not null,
  held_on     date not null,
  month       text not null,             -- 'YYYY-MM' of held_on: the unit a run replaces
  time_text   text,                      -- as published: "14:00", "13:00~16:00"
  meeting_div text,                      -- 전체회의, 법안심사소위원회, …
  committee   text,                      -- null for 본회의 and 전원위
  session     text,
  degree      text,
  place       text,
  source_url  text not null,
  publisher   text not null,
  fetched_at  timestamptz not null,
  check (kind <> '위원회' or committee is not null),
  check (month = to_char(held_on, 'YYYY-MM'))
);
create index assembly_schedule_held_on on public.assembly_schedule (held_on);
create index assembly_schedule_month on public.assembly_schedule (month);
create index assembly_schedule_committee on public.assembly_schedule (committee, held_on);

alter table public.assembly_schedule enable row level security;
revoke all on public.assembly_schedule from anon, authenticated;

-- What a sitting member has on the calendar between two days: every plenary sitting, plus
-- the meetings of the committees they sit on now (22대, no end date). Committee meetings
-- include subcommittees the member may not be on; the app says "소속 위원회 일정".
create or replace function public.bff_member_schedule(p_mona_cd text, p_from date, p_to date)
returns table (
  id text, kind text, title text, held_on date, time_text text, meeting_div text,
  committee text, place text, source_url text, fetched_at timestamptz
)
language sql stable set search_path = '' as $$
  select s.id, s.kind, s.title, s.held_on, s.time_text, s.meeting_div,
         s.committee, s.place, s.source_url, s.fetched_at
  from public.assembly_schedule s
  where s.held_on between p_from and p_to
    and (
      s.kind in ('본회의', '전원위')
      or s.committee in (
        select c.committee from public.member_committees c
        where c.mona_cd = p_mona_cd and c.assembly = 22 and c.ends_on is null
      )
    )
  order by s.held_on, s.time_text nulls last, s.kind, s.committee nulls first, s.title
$$;

revoke execute on function public.bff_member_schedule(text, date, date)
  from public, anon, authenticated;

-- Twice a day, 06:20 and 18:20 KST.
select cron.schedule('ingest-assembly-schedule', '20 9,21 * * *',
  $$select public.call_ingest('ingest-assembly', 'mode=schedule')$$);
