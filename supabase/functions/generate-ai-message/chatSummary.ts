import type { SupabaseContext } from "@supabase/server";
import {
  TextGenerationError,
  type TextInputMessage,
} from "../_shared/openai.ts";

// All reads use the caller's permissions; no admin client is available here.
type UserContext = Pick<SupabaseContext, "supabase" | "userClaims">;
type TurnRow = TextInputMessage & { position: number };

const MAX_CHAT_SUMMARY_TURNS = 200;

function unavailable(): never {
  throw new TextGenerationError(
    "Konverzace nebyla nalezena nebo k ní nemáte přístup.",
    404,
  );
}

function readError(operation: string, code?: string): never {
  console.error("AI summary chat read failed", { operation, code: code ?? "UNKNOWN" });
  throw new TextGenerationError(
    "Nepodařilo se načíst konverzaci pro shrnutí.",
    500,
  );
}

export async function loadChatSummaryTurns(
  ctx: UserContext,
  topicId: string,
  chatMessageId: string,
): Promise<TextInputMessage[]> {
  const userId = ctx.userClaims?.id;
  if (!userId) {
    throw new TextGenerationError("Přihlaste se prosím znovu.", 401);
  }

  const db = ctx.supabase;

  // A shared node owned by someone else never grants access to their chat.
  const { data: message, error: messageError } = await db
    .from("topic_messages")
    .select("id")
    .eq("id", chatMessageId)
    .eq("topic_id", topicId)
    .eq("created_by", userId)
    .maybeSingle()
    .overrideTypes<{ id: string } | null, { merge: false }>();

  if (messageError) readError("node", messageError.code);
  if (!message) unavailable();

  const { data: chat, error: chatError } = await db
    .from("ai_chats")
    .select("message_id")
    .eq("message_id", chatMessageId)
    .maybeSingle()
    .overrideTypes<{ message_id: string } | null, { merge: false }>();

  if (chatError) readError("chat", chatError.code);
  if (!chat) unavailable();

  // Read only this conversation, without traversing origins or summary sources.
  // Pending/failed user turns are still the author's saved words.
  const { data: turns, error: turnsError } = await db
    .from("ai_chat_turns")
    .select("position, role, content")
    .eq("chat_message_id", chatMessageId)
    .order("position")
    .limit(MAX_CHAT_SUMMARY_TURNS + 1)
    .overrideTypes<TurnRow[], { merge: false }>();

  if (turnsError || turns === null) readError("turns", turnsError?.code);
  if (turns.length > MAX_CHAT_SUMMARY_TURNS) {
    throw new TextGenerationError(
      "Konverzace je pro shrnutí příliš dlouhá. Pokračujte novým zkoumáním z kratšího shrnutí.",
      413,
    );
  }

  return turns.map(({ role, content }) => ({ role, content }));
}
