-- "رؤى تحققت": public, anonymous stories of dreams that came true.
-- The dreamer shares one story per order (after marking it fulfilled), an admin
-- reviews it, then everyone can read it. Reads (once per reader) and favorites
-- are counted by triggers, so lists cost one query and no extra calls.

alter table public.app_settings
  add column if not exists feature_fulfilled_stories boolean not null default true;

create table public.fulfilled_stories (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,      -- never shown publicly
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  dream_text text not null check (length(dream_text) between 10 and 3000),
  interpretation text check (length(interpretation) <= 3000),
  fulfillment text not null check (length(fulfillment) between 10 and 3000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reads_count int not null default 0,
  favorites_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index fulfilled_stories_public_idx on public.fulfilled_stories (published_at desc) where status = 'approved';
create index fulfilled_stories_mofaser_idx on public.fulfilled_stories (mofaser_id, published_at desc) where status = 'approved';
create index fulfilled_stories_pending_idx on public.fulfilled_stories (created_at) where status = 'pending';

alter table public.fulfilled_stories enable row level security;
-- Approved stories are public (also to signed-out visitors, e.g. a future public web page).
create policy stories_read on public.fulfilled_stories for select
  using (status = 'approved' or user_id = auth.uid() or public.is_admin());
-- No insert/update/delete policies: writes go through the functions below.

-- The dreamer's id is never readable by clients (approved stories are public).
revoke select on public.fulfilled_stories from anon, authenticated;
grant select (id, order_id, mofaser_id, dream_text, interpretation, fulfillment, status,
              reads_count, favorites_count, created_at, updated_at, published_at)
  on public.fulfilled_stories to anon, authenticated;

create table public.story_favorites (
  story_id uuid not null references public.fulfilled_stories (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
alter table public.story_favorites enable row level security;
create policy story_fav_read on public.story_favorites for select using (user_id = auth.uid());
create policy story_fav_insert on public.story_favorites for insert with check (
  user_id = auth.uid() and public.feature_enabled('fulfilled_stories')
  and exists (select 1 from public.fulfilled_stories s where s.id = story_id and s.status = 'approved'));
create policy story_fav_delete on public.story_favorites for delete using (user_id = auth.uid());

create table public.story_reads (
  story_id uuid not null references public.fulfilled_stories (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (story_id, user_id)
);
alter table public.story_reads enable row level security; -- written only by record_story_read()

create or replace function public.story_counters() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'story_reads' then
    update public.fulfilled_stories set reads_count = reads_count + 1 where id = new.story_id;
  elsif tg_op = 'INSERT' then
    update public.fulfilled_stories set favorites_count = favorites_count + 1 where id = new.story_id;
  else
    update public.fulfilled_stories set favorites_count = greatest(favorites_count - 1, 0) where id = old.story_id;
  end if;
  return null;
end $$;
create trigger story_reads_count after insert on public.story_reads
  for each row execute function public.story_counters();
create trigger story_favorites_count after insert or delete on public.story_favorites
  for each row execute function public.story_counters();

-- Each signed-in reader counts once per story (opening it again doesn't inflate the number).
create or replace function public.record_story_read(sid uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.story_reads (story_id, user_id)
  select sid, auth.uid()
   where auth.uid() is not null
     and exists (select 1 from public.fulfilled_stories where id = sid and status = 'approved' and user_id <> auth.uid())
  on conflict do nothing;
$$;

-- Dreamer shares (or edits) the story of a fulfilled order. Edits go back to review.
create or replace function public.share_fulfilled_story(oid uuid, dream text, interpretation_text text, fulfillment_text text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare o public.orders; sid uuid;
begin
  perform public.require_feature('fulfilled_stories');
  select * into o from public.orders where id = oid and user_id = auth.uid();
  if not found then raise exception 'order not found'; end if;
  if o.dream_fulfilled_at is null then raise exception 'mark the dream as fulfilled first'; end if;
  insert into public.fulfilled_stories (order_id, user_id, mofaser_id, dream_text, interpretation, fulfillment)
  values (oid, o.user_id, o.mofaser_id,
          public.mask_contact_info(trim(dream)),
          nullif(public.mask_contact_info(trim(coalesce(interpretation_text, ''))), ''),
          public.mask_contact_info(trim(fulfillment_text)))
  on conflict (order_id) do update
     set dream_text = excluded.dream_text, interpretation = excluded.interpretation,
         fulfillment = excluded.fulfillment, status = 'pending', updated_at = now(), published_at = null
  returning id into sid;
  perform public.notify_admins('✨ قصة رؤيا تحققت بانتظار المراجعة', left(trim(fulfillment_text), 140),
                               jsonb_build_object('type', 'story', 'story_id', sid));
  return sid;
end $$;

create or replace function public.review_fulfilled_story(sid uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s public.fulfilled_stories;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update public.fulfilled_stories
     set status = case when approve then 'approved' else 'rejected' end,
         published_at = case when approve then now() else null end, updated_at = now()
   where id = sid returning * into s;
  if not found then raise exception 'story not found'; end if;
  insert into public.notifications (user_id, title, body, data)
  values (s.user_id,
          case when approve then '✨ نُشرت قصتك في «رؤى تحققت»' else 'لم تُنشر قصتك' end,
          case when approve then 'شكرًا لمشاركتك، قصتك تلهم غيرك' else 'يمكنك تعديلها وإرسالها مرة أخرى' end,
          jsonb_build_object('type', 'story', 'story_id', sid));
  if approve then
    insert into public.notifications (user_id, title, body, data)
    values (s.mofaser_id, '✨ رؤيا تحققت من تفسيرك', left(s.fulfillment, 140), jsonb_build_object('type', 'story', 'story_id', sid));
  end if;
end $$;

-- Dreamer can withdraw their story at any time.
create or replace function public.delete_my_story(sid uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.fulfilled_stories where id = sid and user_id = auth.uid();
$$;
