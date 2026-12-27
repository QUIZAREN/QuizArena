-- Migration 000016: Unified Internal Messaging System (Admin, Enseignant, Élève)
-- Tables: conversations, messages
-- Includes RLS privacy isolation, read tracking, admin action RPC, and Realtime publication.

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  creator_role public.user_role not null,
  subject text not null check (length(trim(subject)) > 0),
  category text not null check (
    category in (
      'Matière',
      'Affectation',
      'Changement de groupe',
      'Problème technique',
      'Réclamation',
      'Autre'
    )
  ),
  status text not null default 'open' check (status in ('open', 'pending', 'resolved', 'closed')),
  metadata jsonb not null default '{}'::jsonb,
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conversations_creator_updated
  on public.conversations (creator_id, last_message_at desc);
create index if not exists idx_conversations_status_updated
  on public.conversations (status, last_message_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  sender_role public.user_role not null,
  body text not null check (length(trim(body)) > 0),
  action_type text,
  action_payload jsonb,
  is_read_by_admin boolean not null default false,
  is_read_by_creator boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conv_created
  on public.messages (conversation_id, created_at asc);
create index if not exists idx_messages_unread_admin
  on public.messages (conversation_id)
  where is_read_by_admin = false;
create index if not exists idx_messages_unread_creator
  on public.messages (conversation_id)
  where is_read_by_creator = false;

drop trigger if exists set_conversations_updated_at on public.conversations;
create trigger set_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

create or replace function public.sync_conversation_on_message_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sender_role = 'admin' then
    new.is_read_by_admin := true;
  else
    new.is_read_by_creator := true;
  end if;

  update public.conversations
     set last_message_at = new.created_at,
         last_message_preview = left(trim(new.body), 140),
         status = case
           when new.sender_role <> 'admin' and status = 'pending' then 'open'
           else status
         end
   where id = new.conversation_id;

  return new;
end;
$$;

revoke all on function public.sync_conversation_on_message_insert() from public, anon, authenticated;

drop trigger if exists trg_sync_conversation_on_message on public.messages;
create trigger trg_sync_conversation_on_message
  before insert on public.messages
  for each row execute function public.sync_conversation_on_message_insert();

-- ---------------------------------------------------------------------------
-- RLS Policies
-- ---------------------------------------------------------------------------
alter table public.conversations enable row level security;
revoke all on public.conversations from anon;

drop policy if exists conversations_admin_all on public.conversations;
create policy conversations_admin_all
  on public.conversations
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists conversations_creator_select on public.conversations;
create policy conversations_creator_select
  on public.conversations
  for select
  to authenticated
  using (creator_id = (select auth.uid()));

drop policy if exists conversations_creator_insert on public.conversations;
create policy conversations_creator_insert
  on public.conversations
  for insert
  to authenticated
  with check (
    creator_id = (select auth.uid())
    and public.current_user_role() in ('teacher', 'student')
    and creator_role = public.current_user_role()
  );

alter table public.messages enable row level security;
revoke all on public.messages from anon;

drop policy if exists messages_admin_all on public.messages;
create policy messages_admin_all
  on public.messages
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists messages_creator_select on public.messages;
create policy messages_creator_select
  on public.messages
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and c.creator_id = (select auth.uid())
    )
  );

drop policy if exists messages_creator_insert on public.messages;
create policy messages_creator_insert
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and sender_role = public.current_user_role()
    and exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and c.creator_id = (select auth.uid())
        and c.status <> 'closed'
    )
  );

-- ---------------------------------------------------------------------------
-- Secure RPCs: read receipts & administrative actions
-- ---------------------------------------------------------------------------
create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conv public.conversations;
begin
  select * into v_conv from public.conversations where id = p_conversation_id;
  if v_conv.id is null then
    return;
  end if;

  if public.is_admin() then
    update public.messages
       set is_read_by_admin = true
     where conversation_id = p_conversation_id
       and is_read_by_admin = false;
  elsif v_conv.creator_id = auth.uid() then
    update public.messages
       set is_read_by_creator = true
     where conversation_id = p_conversation_id
       and is_read_by_creator = false;
  else
    raise exception 'Forbidden: you cannot access this conversation.';
  end if;
end;
$$;

revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

create or replace function public.admin_execute_conversation_action(
  p_conversation_id uuid,
  p_action_type text,
  p_payload jsonb default '{}'::jsonb
)
returns public.conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conv public.conversations;
  v_admin_name text;
  v_subject text;
  v_class_id uuid;
  v_class_name text;
  v_audit_text text;
begin
  if not public.is_admin() then
    raise exception 'Forbidden: admin access required.';
  end if;

  select * into v_conv from public.conversations where id = p_conversation_id;
  if v_conv.id is null then
    raise exception 'Conversation introuvable.';
  end if;

  select full_name into v_admin_name from public.profiles where id = auth.uid();
  v_admin_name := coalesce(v_admin_name, 'Administrateur');

  if p_action_type = 'approve_subject' then
    v_subject := nullif(trim(coalesce(p_payload ->> 'subject', '')), '');
    if v_subject is null then
      raise exception 'Matière requise.';
    end if;

    insert into public.teacher_subjects (teacher_id, subject, status, approved_by, approved_at)
    values (v_conv.creator_id, v_subject, 'approved', auth.uid(), now())
    on conflict (teacher_id, subject) do update
      set status = 'approved',
          approved_by = auth.uid(),
          approved_at = now();

    update public.profiles
       set subject = coalesce(subject, v_subject)
     where id = v_conv.creator_id
       and role = 'teacher';

    v_audit_text := format('Action administrative (%s) : matière « %s » approuvée.', v_admin_name, v_subject);

  elsif p_action_type = 'assign_class_subject' then
    v_subject := nullif(trim(coalesce(p_payload ->> 'subject', '')), '');
    v_class_id := nullif(trim(coalesce(p_payload ->> 'class_id', '')), '')::uuid;
    if v_subject is null or v_class_id is null then
      raise exception 'Groupe et matière requis.';
    end if;

    select name into v_class_name from public.classes where id = v_class_id;
    if v_class_name is null then
      raise exception 'Groupe introuvable.';
    end if;

    insert into public.teacher_class_subjects (teacher_id, class_id, subject, assigned_by)
    values (v_conv.creator_id, v_class_id, v_subject, auth.uid())
    on conflict (teacher_id, class_id, subject) do nothing;

    v_audit_text := format(
      'Action administrative (%s) : affectation au groupe « %s » pour la matière « %s ».',
      v_admin_name,
      v_class_name,
      v_subject
    );

  elsif p_action_type = 'transfer_student_group' then
    v_class_id := nullif(trim(coalesce(p_payload ->> 'class_id', '')), '')::uuid;
    if v_class_id is null then
      raise exception 'Groupe cible requis.';
    end if;

    select name into v_class_name from public.classes where id = v_class_id;
    if v_class_name is null then
      raise exception 'Groupe cible introuvable.';
    end if;

    delete from public.class_members where student_id = v_conv.creator_id;
    insert into public.class_members (class_id, student_id)
    values (v_class_id, v_conv.creator_id)
    on conflict (class_id, student_id) do nothing;

    v_audit_text := format(
      'Action administrative (%s) : élève transféré vers le groupe « %s ».',
      v_admin_name,
      v_class_name
    );

  elsif p_action_type = 'resolve_issue' then
    v_audit_text := format('Action administrative (%s) : demande marquée comme résolue.', v_admin_name);

  else
    raise exception 'Type d’action administrative inconnu.';
  end if;

  update public.conversations
     set status = 'resolved',
         resolved_by = auth.uid(),
         resolved_at = now()
   where id = p_conversation_id
   returning * into v_conv;

  insert into public.messages (
    conversation_id,
    sender_id,
    sender_role,
    body,
    action_type,
    action_payload,
    is_read_by_admin,
    is_read_by_creator
  ) values (
    p_conversation_id,
    auth.uid(),
    'admin',
    v_audit_text,
    p_action_type,
    coalesce(p_payload, '{}'::jsonb) || jsonb_build_object('executed_by', auth.uid(), 'executed_at', now()),
    true,
    false
  );

  return v_conv;
end;
$$;

revoke all on function public.admin_execute_conversation_action(uuid, text, jsonb) from public, anon;
grant execute on function public.admin_execute_conversation_action(uuid, text, jsonb) to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.conversations;
exception when others then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when others then null;
end $$;
