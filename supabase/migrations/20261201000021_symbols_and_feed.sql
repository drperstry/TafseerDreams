-- Two free discovery features:
--   A. «رموز الأحلام» dream-symbols dictionary: admin-curated A–Z glossary,
--      searchable in Arabic (tashkeel/hamza/taa-marbuta insensitive), readable by everyone.
--   B. «رؤى مفسَّرة» public feed: after an order is answered the dreamer may publish
--      an anonymous snapshot of the dream + the interpreter's reply; admin reviews it.
-- Both are behind admin switches and cost one query per screen (no Edge Functions).

alter table public.app_settings
  add column if not exists feature_symbols boolean not null default true,
  add column if not exists feature_public_feed boolean not null default true;

-- ---------------------------------------------------------------------------
-- A. Dream symbols
-- ---------------------------------------------------------------------------

-- Arabic search normalisation: drop tashkeel (incl. dagger alef) and tatweel,
-- unify alef forms (أ إ آ ٱ → ا), ى → ي, ة → ه, lower-case Latin, squeeze spaces.
create or replace function public.normalize_ar(t text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select btrim(regexp_replace(lower(translate(
           regexp_replace(t, '[ً-ٰٟـ]', '', 'g'),
           'أإآٱىة', 'اااايه')), '\s+', ' ', 'g'));
$$;

-- Dictionary key: normalised name without a leading definite article «ال»
-- (so «الأسد» sorts and is filed under ا like «أسد»).
create or replace function public.symbol_key(t text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select public.normalize_ar(regexp_replace(btrim(t), '^ال(?=[^[:space:]]{2})', ''));
$$;

create table if not exists public.dream_symbols (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null check (length(btrim(name_ar)) between 1 and 80),
  name_en text check (length(name_en) <= 80),
  meaning_ar text not null check (length(btrim(meaning_ar)) between 1 and 5000),
  meaning_en text check (length(meaning_en) <= 5000),
  published boolean not null default false,
  sort int not null default 0,
  name_norm text generated always as (public.normalize_ar(name_ar)) stored,
  search_key text generated always as (public.symbol_key(name_ar)) stored,
  letter text generated always as (left(public.symbol_key(name_ar), 1)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dream_symbols_key_idx on public.dream_symbols (search_key text_pattern_ops) where published;
create index if not exists dream_symbols_letter_idx on public.dream_symbols (letter, sort, search_key) where published;

alter table public.dream_symbols enable row level security;
drop policy if exists symbols_read on public.dream_symbols;
create policy symbols_read on public.dream_symbols for select
  using ((published and (select public.feature_enabled('symbols'))) or (select public.is_admin()));
drop policy if exists symbols_insert on public.dream_symbols;
create policy symbols_insert on public.dream_symbols for insert to authenticated with check ((select public.is_admin()));
drop policy if exists symbols_update on public.dream_symbols;
create policy symbols_update on public.dream_symbols for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists symbols_delete on public.dream_symbols;
create policy symbols_delete on public.dream_symbols for delete to authenticated using ((select public.is_admin()));
grant select on public.dream_symbols to anon, authenticated;
grant insert, update, delete on public.dream_symbols to authenticated;

create or replace function public.dream_symbols_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists dream_symbols_touch on public.dream_symbols;
create trigger dream_symbols_touch before update on public.dream_symbols
  for each row execute function public.dream_symbols_touch();
revoke execute on function public.dream_symbols_touch() from public, anon, authenticated;

-- Search (anon too). Security invoker: RLS decides what is visible (admins also
-- see drafts). Prefix matches on the dictionary key / name come first.
create or replace function public.search_symbols(q text default null, letter text default null,
                                                 lim int default 50, off int default 0)
returns setof public.dream_symbols
language plpgsql stable set search_path = public as $$
declare
  qn text := nullif(public.normalize_ar(coalesce(q, '')), '');
  qk text := nullif(public.symbol_key(coalesce(q, '')), '');
  ln text := nullif(left(public.normalize_ar(coalesce(search_symbols.letter, '')), 1), '');
  esc_n text; esc_k text;
begin
  if not public.is_admin() then perform public.require_feature('symbols'); end if;
  esc_n := replace(replace(replace(coalesce(qn, ''), '\', '\\'), '%', '\%'), '_', '\_');
  esc_k := replace(replace(replace(coalesce(qk, qn, ''), '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select s.* from public.dream_symbols s
     where (qn is null
            or s.search_key like esc_k || '%'
            or s.name_norm like '%' || esc_n || '%'
            or lower(coalesce(s.name_en, '')) like '%' || esc_n || '%')
       and (ln is null or s.letter = ln)
     order by (qn is not null and (s.search_key like esc_k || '%' or s.name_norm like esc_n || '%')) desc,
              s.sort, s.search_key, s.id
     limit least(greatest(coalesce(lim, 50), 1), 100)
    offset greatest(coalesce(off, 0), 0);
end $$;
grant execute on function public.search_symbols(text, text, int, int) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- B. Public feed of interpreted dreams
-- ---------------------------------------------------------------------------

-- Interpreter consent (editable by the interpreter in Profile). Turning it off
-- also hides their already-published posts.
alter table public.profiles add column if not exists allow_public_feed boolean not null default true;

create table if not exists public.public_dreams (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,      -- never readable by clients
  mofaser_id uuid not null references public.profiles (id) on delete cascade,
  dream_text text not null check (length(dream_text) between 1 and 4000),
  interpretation text not null check (length(interpretation) between 1 and 6000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index if not exists public_dreams_public_idx on public.public_dreams (published_at desc) where status = 'approved';
create index if not exists public_dreams_mofaser_idx on public.public_dreams (mofaser_id, published_at desc) where status = 'approved';
create index if not exists public_dreams_pending_idx on public.public_dreams (created_at) where status = 'pending';
create index if not exists public_dreams_user_idx on public.public_dreams (user_id);

create or replace function public.feed_allowed(mofaser uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select allow_public_feed from public.profiles where id = mofaser), false);
$$;
grant execute on function public.feed_allowed(uuid) to anon, authenticated;

alter table public.public_dreams enable row level security;
drop policy if exists public_dreams_read on public.public_dreams;
create policy public_dreams_read on public.public_dreams for select using (
  (status = 'approved' and (select public.feature_enabled('public_feed')) and public.feed_allowed(mofaser_id))
  or user_id = (select auth.uid()) or (select public.is_admin()));
-- No insert/update/delete policies: writes go through the functions below.

revoke all on public.public_dreams from anon, authenticated;
grant select (id, order_id, mofaser_id, dream_text, interpretation, status, created_at, updated_at, published_at)
  on public.public_dreams to anon, authenticated;

-- Dreamer publishes (or refreshes) a snapshot of an answered order. The
-- interpretation is the interpreter's own text messages in that order's chat.
create or replace function public.share_to_public_feed(oid uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare o public.orders; txt text; dream text; pid uuid;
begin
  perform public.require_feature('public_feed');
  select * into o from public.orders where id = oid and user_id = auth.uid();
  if not found then raise exception 'order not found'; end if;
  if o.status not in ('answered', 'completed') then raise exception 'order_not_answered' using errcode = 'P0001'; end if;
  if not public.feed_allowed(o.mofaser_id) then raise exception 'interpreter_opted_out' using errcode = 'P0001'; end if;
  select string_agg(btrim(m.body), E'\n\n' order by m.created_at, m.id) into txt
    from public.messages m
   where m.conversation_id = o.conversation_id and m.sender_id = o.mofaser_id
     and m.kind = 'text' and length(btrim(coalesce(m.body, ''))) > 0;
  txt := btrim(left(public.mask_contact_info(coalesce(txt, '')), 6000));
  if txt = '' then raise exception 'no_interpretation' using errcode = 'P0001'; end if;
  dream := btrim(left(public.mask_contact_info(btrim(o.dream_text)), 4000));
  insert into public.public_dreams (order_id, user_id, mofaser_id, dream_text, interpretation)
  values (oid, o.user_id, o.mofaser_id, dream, txt)
  on conflict (order_id) do update
     set dream_text = excluded.dream_text, interpretation = excluded.interpretation,
         status = 'pending', updated_at = now(), published_at = null
  returning id into pid;
  perform public.notify_admins('🌙 رؤيا مفسَّرة بانتظار المراجعة', left(dream, 140),
                               jsonb_build_object('type', 'public_dream', 'post_id', pid));
  return pid;
end $$;

create or replace function public.review_public_dream(pid uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p public.public_dreams;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update public.public_dreams
     set status = case when approve then 'approved' else 'rejected' end,
         published_at = case when approve then now() else null end, updated_at = now()
   where id = pid returning * into p;
  if not found then raise exception 'post not found'; end if;
  insert into public.notifications (user_id, title, body, data)
  values (p.user_id,
          case when approve then '🌙 نُشرت رؤياك في «رؤى مفسَّرة»' else 'لم تُنشر رؤياك في «رؤى مفسَّرة»' end,
          case when approve then 'شكرًا لمشاركتك، تفسير رؤياك يفيد غيرك' else 'راجعتها الإدارة ولم توافق على نشرها' end,
          jsonb_build_object('type', 'public_dream', 'post_id', pid));
  if approve then
    insert into public.notifications (user_id, title, body, data)
    values (p.mofaser_id, '🌙 نُشر تفسيرك في «رؤى مفسَّرة»', left(p.dream_text, 140),
            jsonb_build_object('type', 'public_dream', 'post_id', pid));
  end if;
end $$;

-- Dreamer can withdraw at any time.
create or replace function public.delete_my_public_dream(pid uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.public_dreams where id = pid and user_id = auth.uid();
$$;

revoke execute on function public.share_to_public_feed(uuid) from public, anon;
revoke execute on function public.review_public_dream(uuid, boolean) from public, anon;
revoke execute on function public.delete_my_public_dream(uuid) from public, anon;
grant execute on function public.share_to_public_feed(uuid) to authenticated;
grant execute on function public.review_public_dream(uuid, boolean) to authenticated;
grant execute on function public.delete_my_public_dream(uuid) to authenticated;

-- English text for the feed's system notifications (see notifications_localize).
create or replace function public.public_feed_notification_en() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.profiles where id = new.user_id and locale = 'en') then
    new.title := case new.title
      when '🌙 رؤيا مفسَّرة بانتظار المراجعة' then '🌙 Interpreted dream awaiting review'
      when '🌙 نُشرت رؤياك في «رؤى مفسَّرة»' then '🌙 Your dream was published in "Interpreted dreams"'
      when 'لم تُنشر رؤياك في «رؤى مفسَّرة»' then 'Your dream was not published in "Interpreted dreams"'
      when '🌙 نُشر تفسيرك في «رؤى مفسَّرة»' then '🌙 Your interpretation was published in "Interpreted dreams"'
      else new.title end;
    new.body := case new.body
      when 'شكرًا لمشاركتك، تفسير رؤياك يفيد غيرك' then 'Thank you for sharing, your interpretation helps others'
      when 'راجعتها الإدارة ولم توافق على نشرها' then 'An admin reviewed it and did not approve it'
      else new.body end;
  end if;
  return new;
end $$;
drop trigger if exists notifications_feed_en on public.notifications;
create trigger notifications_feed_en before insert on public.notifications
  for each row when (new.title in ('🌙 رؤيا مفسَّرة بانتظار المراجعة', '🌙 نُشرت رؤياك في «رؤى مفسَّرة»',
                                   'لم تُنشر رؤياك في «رؤى مفسَّرة»', '🌙 نُشر تفسيرك في «رؤى مفسَّرة»'))
  execute function public.public_feed_notification_en();
revoke execute on function public.public_feed_notification_en() from public, anon, authenticated;
