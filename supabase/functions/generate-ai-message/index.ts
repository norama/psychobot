import { withSupabase } from "@supabase/server";
import { generateMessage, TextGenerationError } from "./generate.ts";
import { loadChatSummaryTurns } from "./chatSummary.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SOURCES = 30;

type SourceRequest = {
  topicId: string;
  sourceIds: string[];
  chatMessageId: string | null;
};

type SourceMessage = {
  id: string;
  title: string | null;
  content: string;
};

function parseSourceRequest(body: unknown): SourceRequest | null {
  if (
    typeof body !== "object" ||
    body === null ||
    !("topic_id" in body) ||
    typeof body.topic_id !== "string" ||
    !UUID.test(body.topic_id) ||
    !("source_ids" in body) ||
    !Array.isArray(body.source_ids) ||
    body.source_ids.length > MAX_SOURCES
  ) {
    return null;
  }

  const chatMessageId = "chat_message_id" in body
    ? body.chat_message_id
    : null;

  if (
    chatMessageId !== null &&
    (typeof chatMessageId !== "string" || !UUID.test(chatMessageId))
  ) return null;

  const sourceIds: string[] = [];

  for (const id of body.source_ids) {
    if (typeof id !== "string" || !UUID.test(id)) return null;
    sourceIds.push(id.toLowerCase());
  }

  if (new Set(sourceIds).size !== sourceIds.length) return null;

  return {
    topicId: body.topic_id.toLowerCase(),
    sourceIds,
    chatMessageId: chatMessageId === null ? null : chatMessageId.toLowerCase(),
  };
}

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") {
      return jsonResponse({ message: "Použijte metodu POST." }, 405);
    }

    const userId = ctx.userClaims?.id;

    if (!userId) {
      return jsonResponse({ message: "Přihlaste se prosím znovu." }, 401);
    }

    const body: unknown = await req.json().catch(() => null);
    const input = parseSourceRequest(body);

    if (!input) {
      return jsonResponse(
        {
          message:
            "Zadejte platné téma, nejvýše 30 různých zdrojových zpráv a případně platné ID chatu.",
        },
        400,
      );
    }

    // Chat write-ups and ordinary source-based summaries are separate actions.
    if (input.chatMessageId !== null && input.sourceIds.length > 0) {
      return jsonResponse(
        { message: "Pro shrnutí konverzace ponechte seznam zdrojových zpráv prázdný." },
        400,
      );
    }

    // Confirm access to the topic using the caller's RLS permissions.
    const { data: topic, error: topicError } = await ctx.supabase
      .from("topics")
      .select("id")
      .eq("id", input.topicId)
      .maybeSingle();

    if (topicError) {
      return jsonResponse(
        { message: "Nepodařilo se načíst téma." },
        500,
      );
    }

    if (!topic) {
      return jsonResponse(
        { message: "Téma nebylo nalezeno nebo k němu nemáte přístup." },
        404,
      );
    }

    let orderedMessages: SourceMessage[] = [];

    if (input.sourceIds.length > 0) {
      // Load only the caller's own messages from this topic.
      const { data: messages, error: messagesError } = await ctx.supabase
        .from("topic_messages")
        .select("id, title, content")
        .eq("topic_id", input.topicId)
        .eq("created_by", userId)
        .in("id", input.sourceIds)
        .overrideTypes<SourceMessage[], { merge: false }>();

      if (messagesError || messages === null) {
        return jsonResponse(
          { message: "Nepodařilo se načíst zdrojové zprávy." },
          500,
        );
      }

      if (messages.length !== input.sourceIds.length) {
        return jsonResponse(
          {
            message:
              "Některé zdrojové zprávy nejsou dostupné. Obnovte seznam zpráv a zkontrolujte výběr.",
          },
          404,
        );
      }

      const messagesById = new Map(
        messages.map((message) => [message.id, message]),
      );

      orderedMessages = input.sourceIds.map(
        (id) => messagesById.get(id)!,
      );
    }

    try {
      const conversation = input.chatMessageId === null
        ? []
        : await loadChatSummaryTurns(ctx, input.topicId, input.chatMessageId);

      const content = await generateMessage(orderedMessages, body, conversation);

      return jsonResponse({
        content,
        sources: orderedMessages.map(({ id, title }) => ({ id, title })),
      });
    } catch (error) {
      if (error instanceof TextGenerationError) {
        return jsonResponse({ message: error.message }, error.status);
      }

      return jsonResponse(
        { message: "Návrh AI se nepodařilo vytvořit." },
        500,
      );
    }
  }),
};
