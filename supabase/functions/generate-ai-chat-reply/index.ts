import { withSupabase } from "@supabase/server";
import { TextGenerationError } from "../_shared/openai.ts";
import { processChatReply } from "./reply.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_KEYS = new Set(["chat_message_id", "request_id", "content"]);
const MAX_CONTENT_LENGTH = 20_000;

type ChatReplyRequest = {
  chatMessageId: string;
  requestId: string;
  content: string;
};

function parseChatReplyRequest(body: unknown): ChatReplyRequest | null {
  if (
    typeof body !== "object" || body === null || Array.isArray(body)
  ) {
    return null;
  }

  const input = body as Record<string, unknown>;

  if (
    Object.keys(input).some((key) => !REQUEST_KEYS.has(key)) ||
    typeof input.chat_message_id !== "string" ||
    !UUID.test(input.chat_message_id) ||
    typeof input.request_id !== "string" ||
    !UUID.test(input.request_id) ||
    typeof input.content !== "string" ||
    input.content.length > MAX_CONTENT_LENGTH ||
    !input.content.trim()
  ) {
    return null;
  }

  return {
    chatMessageId: input.chat_message_id.toLowerCase(),
    requestId: input.request_id.toLowerCase(),
    // Keep the submitted text unchanged so an exact retry remains identical.
    content: input.content,
  };
}

function jsonResponse(body: unknown, status = 200) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (status === 405) headers.set("Allow", "POST");
  return Response.json(body, { status, headers });
}

function submissionErrorResponse(code?: string) {
  switch (code) {
    case "42501":
      return jsonResponse(
        { message: "Chat nebyl nalezen nebo k němu nemáte přístup." },
        404,
      );
    case "22023":
      return jsonResponse(
        {
          message:
            "Neplatný požadavek nebo jiný text se stejným identifikátorem požadavku.",
        },
        400,
      );
    case "23514":
      return jsonResponse(
        { message: "Tento uzel neumožňuje přidání zprávy do chatu." },
        409,
      );
    case "55000":
      return jsonResponse(
        { message: "Nejprve je potřeba dokončit předchozí zprávu v chatu." },
        409,
      );
    default:
      console.error("AI chat turn submission failed", {
        code: code ?? "UNKNOWN",
      });
      return jsonResponse(
        { message: "Zprávu do chatu se nepodařilo uložit." },
        500,
      );
  }
}

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") {
      return jsonResponse({ message: "Použijte metodu POST." }, 405);
    }

    if (!ctx.userClaims?.id) {
      return jsonResponse({ message: "Přihlaste se prosím znovu." }, 401);
    }

    const body: unknown = await req.json().catch(() => null);
    const input = parseChatReplyRequest(body);

    if (!input) {
      return jsonResponse(
        {
          message:
            "Zadejte platné identifikátory chatu a požadavku a neprázdnou zprávu o délce nejvýše 20 000 znaků.",
        },
        400,
      );
    }

    try {
      // The caller-scoped client preserves the authenticated user's identity.
      // The RPC checks ownership, workspace access, chat attachment and status.
      const { data: userTurnId, error } = await ctx.supabase.rpc(
        "submit_ai_chat_turn",
        {
          p_chat_message_id: input.chatMessageId,
          p_request_id: input.requestId,
          p_content: input.content,
        },
      );

      if (error) return submissionErrorResponse(error.code);

      if (typeof userTurnId !== "string") {
        console.error("AI chat submission returned no turn ID");
        return jsonResponse(
          { message: "Nepodařilo se potvrdit uložení zprávy do chatu." },
          500,
        );
      }

      const reply = await processChatReply(
        ctx,
        input.chatMessageId,
        input.requestId,
        userTurnId,
      );

      if (reply.status === "busy") {
        return jsonResponse({
          request_id: input.requestId,
          user_turn_id: userTurnId,
          ...reply,
          message: "Odpověď AI se právě vytváří. Zkuste to za chvíli znovu.",
        }, 409);
      }

      return jsonResponse({
        request_id: input.requestId,
        user_turn_id: userTurnId,
        ...reply,
      });
    } catch (error) {
      if (error instanceof TextGenerationError) {
        return jsonResponse({ message: error.message }, error.status);
      }

      console.error("AI chat request failed");
      return jsonResponse(
        { message: "Požadavek chatu se nepodařilo dokončit." },
        500,
      );
    }
  }),
};
