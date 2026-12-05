begin;

alter table public.ai_chat_turns
  add column reply_status text,
  add column attempt_id uuid,
  add column lease_expires_at timestamptz,
  add constraint ai_chat_turns_reply_state_valid check (
    (
      role = 'assistant'
      and reply_status is null
      and attempt_id is null
      and lease_expires_at is null
    )
    or
    (
      role = 'user'
      and reply_status is not null
      and reply_status in ('pending', 'completed', 'failed')
      and (
        (attempt_id is null and lease_expires_at is null)
        or
        (
          reply_status = 'pending'
          and attempt_id is not null
          and lease_expires_at is not null
        )
      )
    )
  );

-- Failed requests still need a reply: retry before submitting a new turn.
create unique index ai_chat_turns_one_unanswered_idx
  on public.ai_chat_turns (chat_message_id)
  where role = 'user' and reply_status in ('pending', 'failed');

-- Service callers may execute only the explicitly granted entry points.
-- Table writes remain revoked, including for service_role.
grant usage on schema psychobot_private to service_role;

-- Internal service helper. p_user_id must come from the Edge Function's
-- authenticated user, never from an unverified request-body owner field.
-- A service JWT does not supply that user's auth.uid(), so ownership and
-- workspace membership are checked explicitly instead.
create function psychobot_private.lock_ai_chat_for_user(
  p_chat_message_id uuid,
  p_user_id uuid
)
returns public.topic_messages
language plpgsql security invoker set search_path = '' as $$
declare
  v_topic_id uuid;
  v_message public.topic_messages;
begin
  if p_user_id is null then
    raise exception 'User is required' using errcode = '42501';
  end if;

  select m.topic_id into v_topic_id
  from public.topic_messages m
  join public.ai_chats c on c.message_id = m.id
  join public.topics t on t.id = m.topic_id
  join public.workspaces w on w.id = t.workspace_id
  where m.id = p_chat_message_id
    and m.created_by = p_user_id
    and p_user_id in (w.client_id, w.therapist_id);

  if not found then
    raise exception 'Chat not found or access denied' using errcode = '42501';
  end if;

  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Message writes require READ COMMITTED isolation'
      using errcode = '25000';
  end if;

  -- Exactly the same lock key used by psychobot_private.lock_topic.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'psychobot:topic:' || v_topic_id::text, 0
    )
  );

  -- Recheck after waiting; recursive finalization uses this same lock.
  select m.* into v_message
  from public.topic_messages m
  join public.ai_chats c on c.message_id = m.id
  join public.topics t on t.id = m.topic_id
  join public.workspaces w on w.id = t.workspace_id
  where m.id = p_chat_message_id
    and m.topic_id = v_topic_id
    and m.created_by = p_user_id
    and p_user_id in (w.client_id, w.therapist_id);

  if not found then
    raise exception 'Chat not found or access denied' using errcode = '42501';
  end if;

  return v_message;
end;
$$;

revoke all on function psychobot_private.lock_ai_chat_for_user(uuid, uuid)
  from public, anon, authenticated, service_role;

-- User submission is idempotent for the same chat, request ID and text.
-- Reusing a request ID with different text is an error.
create function psychobot_private.submit_ai_chat_turn(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_content text
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_message public.topic_messages;
  v_existing public.ai_chat_turns;
  v_position integer;
  v_id uuid;
begin
  v_message := psychobot_private.lock_message(p_chat_message_id);
  perform psychobot_private.require_editable(v_message);

  if not exists (
    select 1 from public.ai_chats where message_id = v_message.id
  ) then
    raise exception 'Message has no attached chat' using errcode = '23514';
  end if;

  if p_request_id is null or p_content is null
     or p_content !~ '[^[:space:]]'
     or char_length(p_content) > 20000 then
    raise exception 'Request ID and nonblank text of at most 20000 characters are required'
      using errcode = '22023';
  end if;

  select * into v_existing
  from public.ai_chat_turns
  where chat_message_id = v_message.id
    and request_id = p_request_id and role = 'user';

  if found then
    if v_existing.content is distinct from p_content then
      raise exception 'Request ID was already used with different text'
        using errcode = '22023';
    end if;
    return v_existing.id;
  end if;

  if exists (
    select 1 from public.ai_chat_turns
    where chat_message_id = v_message.id
      and role = 'user' and reply_status in ('pending', 'failed')
  ) then
    raise exception 'Retry the unanswered turn before submitting another'
      using errcode = '55000';
  end if;

  select coalesce(max(position), 0) + 1 into v_position
  from public.ai_chat_turns where chat_message_id = v_message.id;

  insert into public.ai_chat_turns (
    chat_message_id, position, role, content, request_id, reply_status
  ) values (
    v_message.id, v_position, 'user', p_content, p_request_id, 'pending'
  ) returning id into v_id;

  return v_id;
end;
$$;

create function public.submit_ai_chat_turn(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_content text
)
returns uuid
language sql security invoker set search_path = '' as $$
  select psychobot_private.submit_ai_chat_turn(
    p_chat_message_id, p_request_id, p_content
  );
$$;

revoke all on function psychobot_private.submit_ai_chat_turn(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function psychobot_private.submit_ai_chat_turn(uuid, uuid, text)
  to authenticated;
revoke all on function public.submit_ai_chat_turn(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_ai_chat_turn(uuid, uuid, text)
  to authenticated;

-- Claim before calling OpenAI, then release the DB transaction. A second
-- caller sees busy until the lease expires or this attempt records failure.
create function psychobot_private.claim_ai_chat_reply(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_message public.topic_messages;
  v_turn public.ai_chat_turns;
  v_assistant_id uuid;
  v_attempt_id uuid;
  v_now timestamptz;
  v_expires_at timestamptz;
begin
  v_message := psychobot_private.lock_ai_chat_for_user(
    p_chat_message_id, p_user_id
  );
  perform psychobot_private.require_editable(v_message);

  select * into v_turn from public.ai_chat_turns
  where chat_message_id = v_message.id
    and request_id = p_request_id and role = 'user';

  if not found then
    raise exception 'User turn not found' using errcode = '22023';
  end if;

  if v_turn.reply_status = 'completed' then
    select id into v_assistant_id from public.ai_chat_turns
    where chat_message_id = v_message.id
      and request_id = p_request_id and role = 'assistant';
    if not found then
      raise exception 'Completed request has no assistant turn'
        using errcode = '23514';
    end if;
    return jsonb_build_object(
      'status', 'completed', 'assistant_turn_id', v_assistant_id
    );
  end if;

  v_now := clock_timestamp();
  if v_turn.reply_status = 'pending'
     and v_turn.attempt_id is not null
     and v_turn.lease_expires_at > v_now then
    return jsonb_build_object(
      'status', 'busy', 'lease_expires_at', v_turn.lease_expires_at
    );
  end if;

  v_attempt_id := gen_random_uuid();
  v_expires_at := v_now + interval '2 minutes';

  update public.ai_chat_turns
  set reply_status = 'pending', attempt_id = v_attempt_id,
      lease_expires_at = v_expires_at
  where id = v_turn.id;

  return jsonb_build_object(
    'status', 'claimed', 'user_turn_id', v_turn.id,
    'attempt_id', v_attempt_id, 'lease_expires_at', v_expires_at
  );
end;
$$;

create function public.claim_ai_chat_reply(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_user_id uuid
)
returns jsonb
language sql security invoker set search_path = '' as $$
  select psychobot_private.claim_ai_chat_reply(
    p_chat_message_id, p_request_id, p_user_id
  );
$$;

revoke all on function psychobot_private.claim_ai_chat_reply(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function psychobot_private.claim_ai_chat_reply(uuid, uuid, uuid)
  to service_role;
revoke all on function public.claim_ai_chat_reply(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_ai_chat_reply(uuid, uuid, uuid)
  to service_role;

-- Save only a current, unexpired attempt on an editable chat. The assistant
-- row and completed status are committed together, never partially.
create function psychobot_private.complete_ai_chat_reply(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_user_id uuid,
  p_attempt_id uuid,
  p_content text
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_message public.topic_messages;
  v_turn public.ai_chat_turns;
  v_assistant public.ai_chat_turns;
  v_position integer;
  v_id uuid;
begin
  v_message := psychobot_private.lock_ai_chat_for_user(
    p_chat_message_id, p_user_id
  );
  perform psychobot_private.require_editable(v_message);

  if p_attempt_id is null or p_content is null
     or p_content !~ '[^[:space:]]' then
    raise exception 'Attempt ID and nonblank reply are required'
      using errcode = '22023';
  end if;

  select * into v_turn from public.ai_chat_turns
  where chat_message_id = v_message.id
    and request_id = p_request_id and role = 'user';

  if not found then
    raise exception 'User turn not found' using errcode = '22023';
  end if;

  if v_turn.reply_status = 'completed' then
    select * into v_assistant from public.ai_chat_turns
    where chat_message_id = v_message.id
      and request_id = p_request_id and role = 'assistant';
    if not found then
      raise exception 'Completed request has no assistant turn'
        using errcode = '23514';
    end if;
    if v_assistant.content is distinct from p_content then
      raise exception 'Reply was already saved with different text'
        using errcode = '22023';
    end if;
    return v_assistant.id;
  end if;

  if v_turn.reply_status <> 'pending'
     or v_turn.attempt_id is distinct from p_attempt_id
     or v_turn.lease_expires_at is null
     or v_turn.lease_expires_at <= clock_timestamp() then
    raise exception 'Reply attempt is no longer current or has expired'
      using errcode = '55000';
  end if;

  select coalesce(max(position), 0) + 1 into v_position
  from public.ai_chat_turns where chat_message_id = v_message.id;

  insert into public.ai_chat_turns (
    chat_message_id, position, role, content, request_id
  ) values (
    v_message.id, v_position, 'assistant', p_content, p_request_id
  ) returning id into v_id;

  update public.ai_chat_turns
  set reply_status = 'completed', attempt_id = null, lease_expires_at = null
  where id = v_turn.id;

  return v_id;
end;
$$;

create function public.complete_ai_chat_reply(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_user_id uuid,
  p_attempt_id uuid,
  p_content text
)
returns uuid
language sql security invoker set search_path = '' as $$
  select psychobot_private.complete_ai_chat_reply(
    p_chat_message_id, p_request_id, p_user_id, p_attempt_id, p_content
  );
$$;

revoke all on function psychobot_private.complete_ai_chat_reply(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;
grant execute on function psychobot_private.complete_ai_chat_reply(
  uuid, uuid, uuid, uuid, text
) to service_role;
revoke all on function public.complete_ai_chat_reply(
  uuid, uuid, uuid, uuid, text
) from public, anon, authenticated, service_role;
grant execute on function public.complete_ai_chat_reply(
  uuid, uuid, uuid, uuid, text
) to service_role;

-- False means this attempt no longer controls the request. In particular,
-- a delayed failure must never clear a newer claim or undo a saved reply.
create function psychobot_private.fail_ai_chat_reply(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_user_id uuid,
  p_attempt_id uuid
)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_message public.topic_messages;
  v_turn public.ai_chat_turns;
begin
  v_message := psychobot_private.lock_ai_chat_for_user(
    p_chat_message_id, p_user_id
  );
  perform psychobot_private.require_editable(v_message);

  if p_attempt_id is null then
    raise exception 'Attempt ID is required' using errcode = '22023';
  end if;

  select * into v_turn from public.ai_chat_turns
  where chat_message_id = v_message.id
    and request_id = p_request_id and role = 'user';

  if not found then
    raise exception 'User turn not found' using errcode = '22023';
  end if;

  if v_turn.reply_status <> 'pending'
     or v_turn.attempt_id is distinct from p_attempt_id then
    return false;
  end if;

  update public.ai_chat_turns
  set reply_status = 'failed', attempt_id = null, lease_expires_at = null
  where id = v_turn.id;

  return true;
end;
$$;

create function public.fail_ai_chat_reply(
  p_chat_message_id uuid,
  p_request_id uuid,
  p_user_id uuid,
  p_attempt_id uuid
)
returns boolean
language sql security invoker set search_path = '' as $$
  select psychobot_private.fail_ai_chat_reply(
    p_chat_message_id, p_request_id, p_user_id, p_attempt_id
  );
$$;

revoke all on function psychobot_private.fail_ai_chat_reply(uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function psychobot_private.fail_ai_chat_reply(uuid, uuid, uuid, uuid)
  to service_role;
revoke all on function public.fail_ai_chat_reply(uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fail_ai_chat_reply(uuid, uuid, uuid, uuid)
  to service_role;

commit;
