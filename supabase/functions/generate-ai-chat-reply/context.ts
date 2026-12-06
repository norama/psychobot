import type { SupabaseContext } from "@supabase/server";
import {
  TextGenerationError,
  type TextInputMessage,
} from "../_shared/openai.ts";

// Deliberately excludes the admin client: all reads use the caller's RLS.
type UserContext = Pick<SupabaseContext, "supabase" | "userClaims">;

type MessageRow = {
  id: string;
  topic_id: string;
  title: string | null;
  content: string;
  status: "draft" | "final" | "shared";
  created_by: string;
};

type TurnRow = TextInputMessage & {
  chat_message_id: string;
  position: number;
  request_id: string;
};

type SourceContext = {
  id: string;
  title: string | null;
  content: string;
  // Present only for the caller's own source nodes.
  history?: TextInputMessage[];
};

export type ChatContext = {
  node: { id: string; title: string | null; content: string };
  openingInstructions: string;
  history: TextInputMessage[];
  sources: SourceContext[];
};

const MAX_SOURCES = 30;
const MAX_CONTEXT_TURNS = 200;
const MAX_CONTEXT_LENGTH = 60_000;
const MESSAGE_COLUMNS = "id, topic_id, title, content, status, created_by";

function readError(operation: string, code?: string): never {
  console.error("AI chat context read failed", {
    operation,
    code: code ?? "UNKNOWN",
  });
  throw new TextGenerationError("Nepodařilo se načíst podklady pro chat.", 500);
}

function unavailable(): never {
  throw new TextGenerationError(
    "Chat nebo jeho zdroj nebyl nalezen nebo k němu nemáte přístup.",
    404,
  );
}

function contextTooLong(): never {
  // Reject the whole context rather than silently dropping older turns.
  throw new TextGenerationError(
    "Podklady pro chat jsou příliš dlouhé. Zahajte nové zkoumání z kratšího shrnutí.",
    413,
  );
}

export async function loadChatContext(
  ctx: UserContext,
  chatMessageId: string,
  requestId: string,
): Promise<ChatContext> {
  const userId = ctx.userClaims?.id;
  if (!userId) {
    throw new TextGenerationError("Přihlaste se prosím znovu.", 401);
  }

  const db = ctx.supabase;
  const [messageResult, chatResult, linksResult] = await Promise.all([
    db.from("topic_messages")
      .select(MESSAGE_COLUMNS)
      .eq("id", chatMessageId)
      .eq("created_by", userId)
      .maybeSingle()
      .overrideTypes<MessageRow | null, { merge: false }>(),
    db.from("ai_chats")
      .select("opening_instructions")
      .eq("message_id", chatMessageId)
      .maybeSingle()
      .overrideTypes<{ opening_instructions: string } | null, { merge: false }>(),
    db.from("ai_chat_sources")
      .select("source_message_id")
      .eq("chat_message_id", chatMessageId)
      .order("source_message_id")
      .limit(MAX_SOURCES + 1)
      .overrideTypes<{ source_message_id: string }[], { merge: false }>(),
  ]);

  if (messageResult.error) readError("node", messageResult.error.code);
  if (chatResult.error) readError("chat", chatResult.error.code);
  if (linksResult.error) readError("origins", linksResult.error.code);

  const message = messageResult.data;
  const chat = chatResult.data;
  const links = linksResult.data;

  if (!message || !chat) unavailable();
  if (message.status !== "draft") {
    throw new TextGenerationError("Tento chat je již uzavřený.", 409);
  }
  if (links === null) readError("origins");
  if (links.length > MAX_SOURCES) contextTooLong();

  const sourceIds = links.map(({ source_message_id }) => source_message_id);
  let sources: MessageRow[] = [];

  if (sourceIds.length > 0) {
    const { data, error } = await db.from("topic_messages")
      .select(MESSAGE_COLUMNS)
      .eq("topic_id", message.topic_id)
      .in("id", sourceIds)
      .overrideTypes<MessageRow[], { merge: false }>();

    if (error || data === null) readError("source nodes", error?.code);
    if (
      data.length !== sourceIds.length ||
      data.some((source) =>
        source.status === "draft" ||
        (source.created_by !== userId && source.status !== "shared")
      )
    ) unavailable();

    const byId = new Map(data.map((source) => [source.id, source]));
    sources = sourceIds.map((id) => byId.get(id)!);
  }

  // Never query another participant's chat, even when their node is shared.
  // Follow only direct origins, without traversing their own source links.
  const historyIds = [
    chatMessageId,
    ...sources.filter((source) => source.created_by === userId)
      .map((source) => source.id),
  ];
  const { data: turns, error: turnsError } = await db.from("ai_chat_turns")
    .select("chat_message_id, position, role, content, request_id")
    .in("chat_message_id", historyIds)
    .order("chat_message_id")
    .order("position")
    .limit(MAX_CONTEXT_TURNS + 1)
    .overrideTypes<TurnRow[], { merge: false }>();

  if (turnsError || turns === null) readError("turns", turnsError?.code);
  if (turns.length > MAX_CONTEXT_TURNS) contextTooLong();

  const turnsByChat = new Map<string, TurnRow[]>();
  for (const turn of turns) {
    const history = turnsByChat.get(turn.chat_message_id) ?? [];
    history.push(turn);
    turnsByChat.set(turn.chat_message_id, history);
  }

  const currentTurns = turnsByChat.get(chatMessageId) ?? [];
  const latest = currentTurns.at(-1);
  if (latest?.role !== "user" || latest.request_id !== requestId) {
    throw new TextGenerationError(
      "Stav chatu se změnil. Obnovte konverzaci a zkuste to znovu.",
      409,
    );
  }

  const asHistory = (rows: TurnRow[]): TextInputMessage[] =>
    rows.map(({ role, content }) => ({ role, content }));

  const context: ChatContext = {
    node: { id: message.id, title: message.title, content: message.content },
    openingInstructions: chat.opening_instructions,
    // The submitted user turn is already saved here; do not append it again.
    history: asHistory(currentTurns),
    sources: sources.map((source) => ({
      id: source.id,
      title: source.title,
      content: source.content,
      ...(source.created_by === userId
        ? { history: asHistory(turnsByChat.get(source.id) ?? []) }
        : {}),
    })),
  };

  if (JSON.stringify(context).length > MAX_CONTEXT_LENGTH) contextTooLong();
  return context;
}
