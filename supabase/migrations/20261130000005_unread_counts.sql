-- Unread counts for the tab badge + notifications bell in one cheap call.
-- Called on screen focus / app foreground only (no polling).
create index if not exists notifications_unread_idx
  on public.notifications (user_id) where read_at is null;

create or replace function public.my_unread_counts()
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'chats', (select count(*) from conversation_members me
                join messages m on m.conversation_id = me.conversation_id
               where me.user_id = auth.uid() and not me.muted
                 and m.created_at > me.last_read_at
                 and m.sender_id is distinct from auth.uid()),
    'notifications', (select count(*) from notifications
                       where user_id = auth.uid() and read_at is null)
  );
$$;

