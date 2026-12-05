begin;

-- One row per user message or assistant response.
-- Ownership and editable/frozen status belong to the attached message.
create table public.ai_chat_turns (
  id uuid primary key default gen_random_uuid(),

  chat_message_id uuid not null
    references public.ai_chats (message_id) on delete cascade,

  -- The future checked write RPCs assign positions under the topic lock.
  position integer not null,

  role text not null,
  content text not null,

  -- A user message and its assistant response share this request ID.
  -- Retries must reuse it rather than creating duplicate turns.
  request_id uuid not null,

  created_at timestamptz not null default now(),

  constraint ai_chat_turns_position_positive
    check (position > 0),

  constraint ai_chat_turns_role_valid
    check (role in ('user', 'assistant')),

  constraint ai_chat_turns_content_not_blank
    check (content ~ '[^[:space:]]'),

  constraint ai_chat_turns_position_unique
    unique (chat_message_id, position),

  constraint ai_chat_turns_request_role_unique
    unique (chat_message_id, request_id, role)
);

-- The unique indexes support ordered history and request lookups by chat.
alter table public.ai_chat_turns enable row level security;

revoke all on table public.ai_chat_turns
  from public, anon, authenticated, service_role;

grant select on public.ai_chat_turns to authenticated;

-- The topic_messages SELECT policy also enforces workspace access.
-- Sharing the attached message never exposes its conversation turns.
create policy "Authors can read own AI chat turns"
  on public.ai_chat_turns
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.topic_messages m
      where m.id = ai_chat_turns.chat_message_id
        and m.created_by = (select auth.uid())
    )
  );

-- No application writes are enabled in this migration. The next checkpoint
-- adds checked RPCs for user submission and server-controlled reply writes,
-- including request state, retries and finalization checks.

commit;
