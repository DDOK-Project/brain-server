-- Run this in the Supabase SQL editor before using Gmail tracking.
-- LinkedIn tables are unchanged.

create table if not exists public.gmail_messages (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.team_members (id) on delete cascade,
  sender_email text not null,
  candidate_email text not null,
  status text not null default 'pending' check (status in ('pending', 'Replied', 'Failed')),
  sent_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gmail_messages_sender_email_check check (position('@' in sender_email) > 1),
  constraint gmail_messages_candidate_email_check check (position('@' in candidate_email) > 1)
);

create index if not exists gmail_messages_member_sent_idx
  on public.gmail_messages (member_id, sent_at desc);

create index if not exists gmail_messages_reply_lookup_idx
  on public.gmail_messages (member_id, sender_email, candidate_email, status);

alter table public.gmail_messages enable row level security;

grant select, insert, update, delete on public.gmail_messages to authenticated;

drop policy if exists gmail_messages_select on public.gmail_messages;
create policy gmail_messages_select
  on public.gmail_messages
  for select
  to authenticated
  using (
    member_id = auth.uid()
    or exists (
      select 1
      from public.team_members
      where id = auth.uid()
        and role = 'admin'
    )
  );

drop policy if exists gmail_messages_insert on public.gmail_messages;
create policy gmail_messages_insert
  on public.gmail_messages
  for insert
  to authenticated
  with check (
    member_id = auth.uid()
    and exists (
      select 1
      from public.team_members
      where id = auth.uid()
        and role = 'member'
    )
  );

drop policy if exists gmail_messages_update on public.gmail_messages;
create policy gmail_messages_update
  on public.gmail_messages
  for update
  to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid());

drop policy if exists gmail_messages_delete on public.gmail_messages;
create policy gmail_messages_delete
  on public.gmail_messages
  for delete
  to authenticated
  using (
    member_id = auth.uid()
    or exists (
      select 1
      from public.team_members
      where id = auth.uid()
        and role = 'admin'
    )
  );

create or replace function public.daily_report_gmail_counts(
  first_day date,
  last_day date,
  only_member uuid default null
)
returns table (
  member_id uuid,
  member_name text,
  email_connect integer,
  email_reply integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    members.id,
    members.name,
    count(*)::integer,
    count(*) filter (where messages.status = 'Replied')::integer
  from public.gmail_messages as messages
  join public.team_members as members on members.id = messages.member_id
  where exists (
      select 1
      from public.team_members as caller
      where caller.id = auth.uid()
        and caller.role in ('admin', 'member')
    )
    and messages.sent_at >= (first_day::timestamp + time '06:00') at time zone 'Asia/Tokyo'
    and messages.sent_at < ((last_day + 1)::timestamp + time '06:00') at time zone 'Asia/Tokyo'
    and (only_member is null or messages.member_id = only_member)
  group by members.id, members.name;
$$;

grant execute on function public.daily_report_gmail_counts(date, date, uuid) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'gmail_messages'
  ) then
    alter publication supabase_realtime add table public.gmail_messages;
  end if;
end $$;
