import type { SupabaseContext } from "@supabase/server";
import { TextGenerationError } from "../_shared/openai.ts";
import { loadChatContext } from "./context.ts";
import { generateChatReply } from "./generate.ts";

type ReplyContext = Pick<
  SupabaseContext,
  "supabase" | "supabaseAdmin" | "userClaims"
>;

type ReplyResult =
  | { status: "completed"; assistant_turn_id: string; content: string }
  | { status: "busy"; lease_expires_at: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unexpectedResult(operation: string): never {
  console.error("AI chat reply returned an unexpected result", { operation });
  throw new TextGenerationError(
    "Nepodařilo se potvrdit stav odpovědi. Zkuste to znovu se stejnou zprávou.",
    500,
  );
}

function rpcError(operation: string, code?: string): never {
  switch (code) {
    case "42501":
      throw new TextGenerationError(
        "Chat nebyl nalezen nebo k němu nemáte přístup.",
        404,
      );
    case "22023":
      throw new TextGenerationError("Neplatný požadavek na odpověď chatu.", 400);
    case "23514":
      throw new TextGenerationError(
        "Tento uzel neumožňuje přidání zprávy do chatu.",
        409,
      );
    case "55000":
      throw new TextGenerationError(
        "Pokus o odpověď již není aktuální. Obnovte konverzaci a zkuste to znovu.",
        409,
      );
    default:
      console.error("AI chat reply RPC failed", {
        operation,
        code: code ?? "UNKNOWN",
      });
      throw new TextGenerationError(
        "Odpověď se nepodařilo dokončit. Zkuste to znovu se stejnou zprávou.",
        500,
      );
  }
}

async function readSavedReply(
  ctx: ReplyContext,
  chatMessageId: string,
  requestId: string,
  assistantTurnId: string,
): Promise<ReplyResult> {
  // Read through the caller's RLS, even when the ID came from a server RPC.
  const { data, error } = await ctx.supabase.from("ai_chat_turns")
    .select("id, content")
    .eq("id", assistantTurnId)
    .eq("chat_message_id", chatMessageId)
    .eq("request_id", requestId)
    .eq("role", "assistant")
    .maybeSingle()
    .overrideTypes<{ id: string; content: string } | null, { merge: false }>();

  if (error) rpcError("read saved reply", error.code);
  if (!data) {
    throw new TextGenerationError(
      "Odpověď nebyla nalezena nebo k ní nemáte přístup.",
      404,
    );
  }

  return { status: "completed", assistant_turn_id: data.id, content: data.content };
}

export async function processChatReply(
  ctx: ReplyContext,
  chatMessageId: string,
  requestId: string,
  userTurnId: string,
): Promise<ReplyResult> {
  const userId = ctx.userClaims?.id;
  if (!userId) {
    throw new TextGenerationError("Přihlaste se prosím znovu.", 401);
  }

  // Owner identity comes exclusively from verified authentication.
  const request = {
    p_chat_message_id: chatMessageId,
    p_request_id: requestId,
    p_user_id: userId,
  };
  const { data, error: claimError } = await ctx.supabaseAdmin.rpc(
    "claim_ai_chat_reply",
    request,
  );
  if (claimError) rpcError("claim", claimError.code);

  const claim: unknown = data;
  if (!isRecord(claim)) unexpectedResult("claim");

  // A retry after successful completion never calls the model again.
  if (claim.status === "completed") {
    if (typeof claim.assistant_turn_id !== "string") {
      unexpectedResult("completed claim");
    }
    return await readSavedReply(ctx, chatMessageId, requestId, claim.assistant_turn_id);
  }

  if (claim.status === "busy") {
    if (typeof claim.lease_expires_at !== "string") {
      unexpectedResult("busy claim");
    }
    return { status: "busy", lease_expires_at: claim.lease_expires_at };
  }

  if (
    claim.status !== "claimed" ||
    typeof claim.attempt_id !== "string" ||
    claim.user_turn_id !== userTurnId
  ) unexpectedResult("new claim");

  const attempt = { ...request, p_attempt_id: claim.attempt_id };
  try {
    const context = await loadChatContext(ctx, chatMessageId, requestId);
    const content = await generateChatReply(context);

    // The RPC rechecks ownership, editability and the unexpired attempt.
    // It commits the assistant turn and completed status atomically.
    const { data: assistantTurnId, error: completeError } =
      await ctx.supabaseAdmin.rpc("complete_ai_chat_reply", {
        ...attempt,
        p_content: content,
      });
    if (completeError) rpcError("complete", completeError.code);
    if (typeof assistantTurnId !== "string") unexpectedResult("complete");

    // Return only a persisted reply, never an unsaved provider response.
    return await readSavedReply(ctx, chatMessageId, requestId, assistantTurnId);
  } catch (error) {
    try {
      const { error: failError } = await ctx.supabaseAdmin.rpc(
        "fail_ai_chat_reply",
        attempt,
      );
      if (failError) {
        // A frozen chat rejects cleanup too. Preserve the original failure.
        console.warn("AI chat reply failure cleanup rejected", {
          code: failError.code,
        });
      }
      // False is expected when completion won or a newer attempt took over.
    } catch {
      // If cleanup is unavailable, the lease still permits eventual retry.
      console.warn("AI chat reply failure cleanup unavailable");
    }
    throw error;
  }
}
