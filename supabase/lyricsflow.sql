-- Personal LyricFlow installation. Run in the project's SQL Editor as postgres.
-- Add approved login addresses separately. Never commit a real address or key.
begin;
create schema if not exists lyricflow_private;
revoke all on schema lyricflow_private from public, anon, authenticated;
create table if not exists lyricflow_private.members (
  email text primary key check (email = lower(trim(email)) and length(email) > 3)
);
alter table lyricflow_private.members enable row level security;
revoke all on lyricflow_private.members from public, anon, authenticated;

create or replace function public.lyricflow_allowed()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    join lyricflow_private.members m on m.email = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.lyricflow_allowed() from public, anon;
grant execute on function public.lyricflow_allowed() to authenticated;

create table if not exists public.lyricflow_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  item_key text not null check (length(item_key) between 1 and 4000),
  payload jsonb,
  revision bigint generated always as identity,
  updated_at timestamptz not null default now(),
  primary key (user_id,kind,item_key)
);
alter table public.lyricflow_records drop constraint if exists lyricflow_records_kind_check;
alter table public.lyricflow_records add constraint lyricflow_records_kind_check
  check (kind in ('song','words','groups','missed','grammar','likes','marked','positions','setting','chat','card','viewed','analysis','quiz'));
create index if not exists lyricflow_by_revision on public.lyricflow_records(user_id,revision);
alter table public.lyricflow_records enable row level security;
revoke all on public.lyricflow_records from public, anon, authenticated;
grant select on public.lyricflow_records to authenticated;
drop policy if exists lyricflow_read_own on public.lyricflow_records;
create policy lyricflow_read_own on public.lyricflow_records for select to authenticated
  using (user_id = (select auth.uid()) and (select public.lyricflow_allowed()));

-- Serialized per account. Keep tombstones to prevent stale devices resurrecting deletions.
-- Delete + insert assigns a new identity revision. All writes run in this transaction.
create or replace function public.lyricflow_exchange(since bigint, changes jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  item jsonb;
  incoming jsonb;
  prev public.lyricflow_records%rowtype;
  conflicts jsonb := '[]';
  result jsonb;
begin
  if me is null or not public.lyricflow_allowed() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if since is null or since < 0 or changes is null or jsonb_typeof(changes) <> 'array'
     or jsonb_array_length(changes) > 500 then raise exception 'invalid batch'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text,0));
  for item in select jsonb_array_elements(changes) loop
    if not (item ? 'value') then raise exception 'missing value'; end if;
    incoming := nullif(item->'value','null'::jsonb);
    select * into prev from public.lyricflow_records
      where user_id = me and kind = item->>'type' and item_key = item->>'key';
    if found then
      if prev.payload is not distinct from incoming then continue; end if;
      if coalesce((item->>'seed')::boolean,false) or prev.revision <> coalesce((item->>'base')::bigint,0) then
        if prev.payload is null then continue; end if;
        if prev.kind = 'chat' and incoming is not null then
          select prev.payload || coalesce(jsonb_agg(v order by ord),'[]'::jsonb) into incoming
            from jsonb_array_elements(incoming) with ordinality a(v,ord)
            where not (prev.payload @> jsonb_build_array(v));
        elsif prev.kind = 'viewed' and incoming is not null then
          if (prev.payload->>'viewedAt')::bigint >= (incoming->>'viewedAt')::bigint then continue; end if;
        elsif prev.kind = 'song' then
          if not coalesce((item->>'seed')::boolean,false) then
            conflicts := conflicts || jsonb_build_array(prev.item_key);
          end if;
          continue;
        elsif coalesce((item->>'seed')::boolean,false) then continue;
        end if;
      end if;
      if prev.payload is not distinct from incoming then continue; end if;
      delete from public.lyricflow_records where user_id=me and kind=prev.kind and item_key=prev.item_key;
    end if;
    insert into public.lyricflow_records(user_id,kind,item_key,payload)
      values(me,item->>'type',item->>'key',incoming);
  end loop;
  select jsonb_build_object(
    'store',me,'cursor',coalesce(max(revision),since),'conflicts',conflicts,
    'rows',coalesce(jsonb_agg(jsonb_build_object('type',kind,'key',item_key,'value',payload,'version',revision)
      order by revision),'[]'::jsonb)) into result
    from public.lyricflow_records where user_id=me and revision>since;
  return result;
end;
$$;
revoke all on function public.lyricflow_exchange(bigint,jsonb) from public, anon;
grant execute on function public.lyricflow_exchange(bigint,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit)
  values ('lyricflow-audio','lyricflow-audio',false,52428800)
  on conflict(id) do nothing;
drop policy if exists lyricflow_audio_read on storage.objects;
create policy lyricflow_audio_read on storage.objects for select to authenticated
  using (bucket_id='lyricflow-audio' and (storage.foldername(name))[1]=(select auth.uid()::text)
    and (select public.lyricflow_allowed()));
drop policy if exists lyricflow_audio_write on storage.objects;
create policy lyricflow_audio_write on storage.objects for insert to authenticated
  with check (bucket_id='lyricflow-audio' and (storage.foldername(name))[1]=(select auth.uid()::text)
    and (select public.lyricflow_allowed()));
commit;
select (select relrowsecurity from pg_class where oid='public.lyricflow_records'::regclass) as rls_enabled,
  (select not public from storage.buckets where id='lyricflow-audio') as audio_private,
  has_function_privilege('anon','public.lyricflow_exchange(bigint,jsonb)','execute') as anonymous_sync,
  public.lyricflow_allowed() as anonymous_allowed;
