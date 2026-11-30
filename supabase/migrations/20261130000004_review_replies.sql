-- Mofaser replies to reviews.
-- The reviews_reply policy lets the mofaser UPDATE their reviews; this guard
-- makes sure only the reply can change (no editing ratings/comments).
alter table public.reviews add column if not exists replied_at timestamptz;
alter table public.reviews add constraint reviews_reply_len check (length(mofaser_reply) <= 1000);

create or replace function public.guard_review_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.order_id is distinct from old.order_id or new.user_id is distinct from old.user_id
       or new.mofaser_id is distinct from old.mofaser_id or new.rating is distinct from old.rating
       or new.comment is distinct from old.comment or new.created_at is distinct from old.created_at then
      raise exception 'only the reply can be changed';
    end if;
  end if;
  new.mofaser_reply := nullif(btrim(new.mofaser_reply), '');
  if new.mofaser_reply is distinct from old.mofaser_reply then
    new.replied_at := case when new.mofaser_reply is null then null else now() end;
  else
    new.replied_at := old.replied_at;
  end if;
  return new;
end $$;
create trigger reviews_update_guard before update on public.reviews
  for each row execute function public.guard_review_update();
