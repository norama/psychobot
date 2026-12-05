begin;

-- Chat identity and lifecycle belong to the attached topic_messages row.
create table public.ai_chats (
  message_id uuid primary key
    references public.topic_messages (id) on delete cascade,
  opening_instructions text not null default '',
  created_at timestamptz not null default now(),
  constraint ai_chats_instructions_length
    check (char_length(opening_instructions) <= 4000)
);

-- Origin links do not participate in summary trees or recursive freezing.
-- Only finalized, accessible messages can be added as sources.
create table public.ai_chat_sources (
  chat_message_id uuid not null
    references public.ai_chats (message_id) on delete cascade,
  source_message_id uuid not null
    references public.topic_messages (id),
  primary key (chat_message_id, source_message_id),
  constraint ai_chat_sources_no_self_reference
    check (chat_message_id <> source_message_id)
);

create index ai_chat_sources_source_idx
  on public.ai_chat_sources (source_message_id);

alter table public.ai_chats enable row level security;
alter table public.ai_chat_sources enable row level security;

revoke all on table public.ai_chats, public.ai_chat_sources
  from public, anon, authenticated, service_role;
grant select on public.ai_chats, public.ai_chat_sources to authenticated;

-- The topic_messages SELECT policy also enforces workspace access.
-- Sharing the attached message never exposes its chat or origin links.
create policy "Authors can read own AI chats"
  on public.ai_chats for select to authenticated
  using (
    exists (
      select 1 from public.topic_messages m
      where m.id = ai_chats.message_id
        and m.created_by = (select auth.uid())
    )
  );

create policy "Authors can read own AI chat sources"
  on public.ai_chat_sources for select to authenticated
  using (
    exists (
      select 1 from public.topic_messages m
      where m.id = ai_chat_sources.chat_message_id
        and m.created_by = (select auth.uid())
    )
  );

-- Internal operation used only while constructing a new chat.
-- Supports multiple sources without exposing source editing to callers.
create function psychobot_private.add_ai_chat_sources(
  p_chat_message_id uuid,
  p_source_message_ids uuid[]
)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_message public.topic_messages;
begin
  v_message := psychobot_private.lock_message(p_chat_message_id);
  perform psychobot_private.require_editable(v_message);

  if not exists (
    select 1 from public.ai_chats c
    where c.message_id = v_message.id
  ) then
    raise exception 'Chat not found' using errcode = '23514';
  end if;

  if p_source_message_ids is null then
    raise exception 'Source IDs must not be null' using errcode = '22023';
  end if;

  if p_chat_message_id = any(p_source_message_ids) then
    raise exception 'A chat cannot reference itself' using errcode = '23514';
  end if;

  -- The target topic is locked. All accepted sources are in that topic,
  -- so concurrent application message writes use the same lock.
  if exists (
    select 1
    from unnest(p_source_message_ids) as requested(source_id)
    left join public.topic_messages m on m.id = requested.source_id
    where m.id is null
      or m.topic_id <> v_message.topic_id
      or m.status not in ('final', 'shared')
      or (m.created_by <> auth.uid() and m.status <> 'shared')
  ) then
    raise exception 'Sources must be accessible finalized messages in this topic'
      using errcode = '23514';
  end if;

  -- Follow origin links only. UNION terminates even if a corrupt cycle exists.
  if exists (
    with recursive reachable(id) as (
      select requested.source_id
      from unnest(p_source_message_ids) as requested(source_id)
      union
      select s.source_message_id
      from public.ai_chat_sources s
      join reachable r on r.id = s.chat_message_id
    )
    select 1 from reachable where id = p_chat_message_id
  ) then
    raise exception 'Chat sources would create a cycle' using errcode = '23514';
  end if;

  insert into public.ai_chat_sources (chat_message_id, source_message_id)
  select distinct p_chat_message_id, requested.source_id
  from unnest(p_source_message_ids) as requested(source_id)
  on conflict (chat_message_id, source_message_id) do nothing;
end;
$$;

revoke all on function psychobot_private.add_ai_chat_sources(uuid, uuid[])
  from public, anon, authenticated, service_role;

-- Attach to an existing own draft. Repeating this leaves the existing
-- attachment and its original instructions unchanged.
create function psychobot_private.attach_ai_chat(
  p_message_id uuid,
  p_opening_instructions text default ''
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_message public.topic_messages;
begin
  v_message := psychobot_private.lock_message(p_message_id);
  perform psychobot_private.require_editable(v_message);

  if p_opening_instructions is null
     or char_length(p_opening_instructions) > 4000 then
    raise exception 'Opening instructions must contain at most 4000 characters'
      using errcode = '22023';
  end if;

  insert into public.ai_chats (message_id, opening_instructions)
  values (v_message.id, p_opening_instructions)
  on conflict (message_id) do nothing;

  return v_message.id;
end;
$$;

create function public.attach_ai_chat(
  p_message_id uuid,
  p_opening_instructions text default ''
)
returns uuid
language sql security invoker set search_path = '' as $$
  select psychobot_private.attach_ai_chat(p_message_id, p_opening_instructions);
$$;

revoke all on function psychobot_private.attach_ai_chat(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function psychobot_private.attach_ai_chat(uuid, text)
  to authenticated;

revoke all on function public.attach_ai_chat(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.attach_ai_chat(uuid, text)
  to authenticated;

-- A finalized source starts a separate exploration. Each successful call
-- creates a fresh private root message; no summary_sources rows are added.
create function psychobot_private.create_ai_chat_from_source(
  p_source_message_id uuid,
  p_opening_instructions text default ''
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_topic_id uuid;
  v_source public.topic_messages;
  v_message_id uuid;
begin
  select m.topic_id into v_topic_id
  from public.topic_messages m
  where m.id = p_source_message_id
    and (m.created_by = auth.uid() or m.status = 'shared');

  if not found then
    raise exception 'Message not found or access denied' using errcode = '42501';
  end if;

  perform psychobot_private.lock_topic(v_topic_id);

  -- Recheck accessibility and status after waiting for the topic lock.
  select m.* into v_source
  from public.topic_messages m
  where m.id = p_source_message_id
    and m.topic_id = v_topic_id
    and (m.created_by = auth.uid() or m.status = 'shared');

  if not found then
    raise exception 'Message not found or access denied' using errcode = '42501';
  end if;

  if v_source.status not in ('final', 'shared') then
    raise exception 'Start a separate chat only from a finalized message'
      using errcode = '23514';
  end if;

  -- Reuse existing creation and attachment checks. Reacquiring the same
  -- transaction-scoped topic lock within this transaction is safe.
  v_message_id := psychobot_private.create_topic_message(
    v_source.topic_id, v_source.content, v_source.title
  );

  perform psychobot_private.attach_ai_chat(
    v_message_id, p_opening_instructions
  );

  perform psychobot_private.add_ai_chat_sources(
    v_message_id, array[v_source.id]
  );

  return v_message_id;
end;
$$;

create function public.create_ai_chat_from_source(
  p_source_message_id uuid,
  p_opening_instructions text default ''
)
returns uuid
language sql security invoker set search_path = '' as $$
  select psychobot_private.create_ai_chat_from_source(
    p_source_message_id, p_opening_instructions
  );
$$;

revoke all on function psychobot_private.create_ai_chat_from_source(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function psychobot_private.create_ai_chat_from_source(uuid, text)
  to authenticated;

revoke all on function public.create_ai_chat_from_source(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_ai_chat_from_source(uuid, text)
  to authenticated;

commit;
