begin;

-- Remove the old signatures, callers before callees.
drop function public.create_ai_chat_from_source(uuid, text);
drop function public.attach_ai_chat(uuid, text);
drop function psychobot_private.create_ai_chat_from_source(uuid, text);
drop function psychobot_private.attach_ai_chat(uuid, text);

-- Also removes the check constraint belonging to this column.
alter table public.ai_chats
  drop column opening_instructions;

-- Attach to an own editable message; repeated attachment is idempotent.
create function psychobot_private.attach_ai_chat(
  p_message_id uuid
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_message public.topic_messages;
begin
  v_message := psychobot_private.lock_message(p_message_id);
  perform psychobot_private.require_editable(v_message);

  insert into public.ai_chats (message_id)
  values (v_message.id)
  on conflict (message_id) do nothing;

  return v_message.id;
end;
$$;

create function public.attach_ai_chat(
  p_message_id uuid
)
returns uuid
language sql security invoker set search_path = '' as $$
  select psychobot_private.attach_ai_chat(p_message_id);
$$;

revoke all on function psychobot_private.attach_ai_chat(uuid)
  from public, anon, authenticated, service_role;
grant execute on function psychobot_private.attach_ai_chat(uuid)
  to authenticated;

revoke all on function public.attach_ai_chat(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.attach_ai_chat(uuid)
  to authenticated;

-- Each successful call creates a separate private root message.
create function psychobot_private.create_ai_chat_from_source(
  p_source_message_id uuid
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
    raise exception 'Message not found or access denied'
      using errcode = '42501';
  end if;

  perform psychobot_private.lock_topic(v_topic_id);

  -- Recheck after waiting for the topic lock.
  select m.* into v_source
  from public.topic_messages m
  where m.id = p_source_message_id
    and m.topic_id = v_topic_id
    and (m.created_by = auth.uid() or m.status = 'shared');

  if not found then
    raise exception 'Message not found or access denied'
      using errcode = '42501';
  end if;

  if v_source.status not in ('final', 'shared') then
    raise exception 'Start a separate chat only from a finalized message'
      using errcode = '23514';
  end if;

  v_message_id := psychobot_private.create_topic_message(
    v_source.topic_id, v_source.content, v_source.title
  );

  perform psychobot_private.attach_ai_chat(v_message_id);

  perform psychobot_private.add_ai_chat_sources(
    v_message_id, array[v_source.id]
  );

  return v_message_id;
end;
$$;

create function public.create_ai_chat_from_source(
  p_source_message_id uuid
)
returns uuid
language sql security invoker set search_path = '' as $$
  select psychobot_private.create_ai_chat_from_source(p_source_message_id);
$$;

revoke all on function psychobot_private.create_ai_chat_from_source(uuid)
  from public, anon, authenticated, service_role;
grant execute on function psychobot_private.create_ai_chat_from_source(uuid)
  to authenticated;

revoke all on function public.create_ai_chat_from_source(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.create_ai_chat_from_source(uuid)
  to authenticated;

notify pgrst, 'reload schema';

commit;