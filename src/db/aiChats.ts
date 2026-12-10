import { FunctionsHttpError } from "@supabase/supabase-js";
import { db } from "./supabase";
import { handleError } from "./util";

export type AIChat = {
    message_id: string;
    opening_instructions: string;
    created_at: string;
};

export type AIChatReference = Pick<AIChat, "message_id">;

export type AIChatSource = {
    chat_message_id: string;
    source_message_id: string;
};

type AIChatTurnBase = {
    id: string;
    chat_message_id: string;
    position: number;
    content: string;
    request_id: string;
    created_at: string;
};

export type AIChatTurn =
    & AIChatTurnBase
    & (
        | {
            role: "user";
            reply_status: "pending" | "completed" | "failed";
            lease_expires_at: string | null;
        }
        | {
            role: "assistant";
            reply_status: null;
            lease_expires_at: null;
        }
    );

type AIChatReplyIdentity = {
    request_id: string;
    user_turn_id: string;
};

export type CompletedAIChatReply = AIChatReplyIdentity & {
    status: "completed";
    assistant_turn_id: string;
    content: string;
};

export type BusyAIChatReply = AIChatReplyIdentity & {
    status: "busy";
    lease_expires_at: string;
    message: string;
};

export type AIChatReply = CompletedAIChatReply | BusyAIChatReply;

export type GenerateAIChatReplyInput = {
    chatMessageId: string;
    requestId: string;
    content: string;
};

// RLS returns chat references only for nodes owned by the current user.
// The topic list needs presence flags, not private opening instructions.
export async function getAIChatMessageIds(
    messageIds: string[],
    signal?: AbortSignal,
): Promise<string[]> {
    if (messageIds.length === 0) return [];

    const query = db.from("ai_chats")
        .select("message_id")
        .in("message_id", messageIds)
        .order("message_id");

    if (signal) query.abortSignal(signal);

    const { data, error } = await query.overrideTypes<
        AIChatReference[],
        { merge: false }
    >();
    if (error) throw error;
    if (data === null) throw new Error("Invalid AI chat references response");
    return data.map((d) => d.message_id);
}

// Lists the finalized source each chat node was created from; RLS limits it to
// the caller's own chats.
export async function getAIChatSourcesForMessages(
    chatMessageIds: string[],
    signal?: AbortSignal,
): Promise<AIChatSource[]> {
    if (chatMessageIds.length === 0) return [];

    const query = db.from("ai_chat_sources")
        .select("chat_message_id, source_message_id")
        .in("chat_message_id", chatMessageIds);

    if (signal) query.abortSignal(signal);

    const { data, error } = await query.overrideTypes<
        AIChatSource[],
        { merge: false }
    >();
    if (error) throw error;
    if (data === null) throw new Error("Invalid AI chat sources response");
    return data;
}

// Null means that no attached chat is visible to the caller.
export async function getAIChat(
    messageId: string,
    signal?: AbortSignal,
): Promise<AIChat | null> {
    const query = db.from("ai_chats")
        .select("message_id, opening_instructions, created_at")
        .eq("message_id", messageId);

    if (signal) query.abortSignal(signal);

    const { data, error } = await query.maybeSingle()
        .overrideTypes<AIChat | null, { merge: false }>();
    if (error) throw error;
    return data;
}

export async function getAIChatSources(
    chatMessageId: string,
    signal?: AbortSignal,
): Promise<AIChatSource[]> {
    const query = db.from("ai_chat_sources")
        .select("chat_message_id, source_message_id")
        .eq("chat_message_id", chatMessageId)
        .order("source_message_id");

    if (signal) query.abortSignal(signal);

    const { data, error } = await query.overrideTypes<
        AIChatSource[],
        { merge: false }
    >();
    if (error) throw error;
    if (data === null) throw new Error("Invalid AI chat sources response");
    return data;
}

export async function getAIChatTurns(
    chatMessageId: string,
    signal?: AbortSignal,
): Promise<AIChatTurn[]> {
    const query = db.from("ai_chat_turns")
        .select(
            "id, chat_message_id, position, role, content, request_id, created_at, reply_status, lease_expires_at",
        )
        .eq("chat_message_id", chatMessageId)
        .order("position");

    if (signal) query.abortSignal(signal);

    const { data, error } = await query.overrideTypes<
        AIChatTurn[],
        { merge: false }
    >();
    if (error) throw error;
    if (data === null) throw new Error("Invalid AI chat turns response");
    return data;
}

export async function attachAIChat(
    messageId: string,
    openingInstructions = "",
): Promise<string> {
    const { data, error } = await db.rpc("attach_ai_chat", {
        p_message_id: messageId,
        p_opening_instructions: openingInstructions,
    });
    if (error) throw error;
    if (!isNonblankString(data)) {
        throw new Error("Invalid AI chat attachment response");
    }
    return data;
}

export async function createAIChatFromSource(
    sourceMessageId: string,
    openingInstructions = "",
): Promise<string> {
    const { data, error } = await db.rpc("create_ai_chat_from_source", {
        p_source_message_id: sourceMessageId,
        p_opening_instructions: openingInstructions,
    });
    if (error) throw error;
    if (!isNonblankString(data)) {
        throw new Error("Invalid AI chat creation response");
    }
    return data;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonblankString(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}

function hasReplyIdentity(value: Record<string, unknown>, requestId: string) {
    return isNonblankString(value.request_id) &&
        value.request_id.toLowerCase() === requestId.toLowerCase() &&
        isNonblankString(value.user_turn_id);
}

function isCompletedReply(
    value: unknown,
    requestId: string,
): value is CompletedAIChatReply {
    return isRecord(value) && value.status === "completed" &&
        hasReplyIdentity(value, requestId) &&
        isNonblankString(value.assistant_turn_id) &&
        isNonblankString(value.content);
}

function isBusyReply(
    value: unknown,
    requestId: string,
): value is BusyAIChatReply {
    return isRecord(value) && value.status === "busy" &&
        hasReplyIdentity(value, requestId) &&
        isNonblankString(value.lease_expires_at) &&
        Number.isFinite(Date.parse(value.lease_expires_at)) &&
        isNonblankString(value.message);
}

export async function generateAIChatReply(
    input: GenerateAIChatReplyInput,
): Promise<AIChatReply> {
    const { data, error } = await db.functions.invoke<unknown>(
        "generate-ai-chat-reply",
        {
            body: {
                chat_message_id: input.chatMessageId,
                request_id: input.requestId,
                content: input.content,
            },
        },
    );

    if (
        error instanceof FunctionsHttpError &&
        Number(error.context.status) === 409
    ) {
        // Inspect a copy so handleError can still read ordinary error messages.
        const body: unknown = await error.context.clone().json().catch(() =>
            null
        );
        if (isBusyReply(body, input.requestId)) return body;
    }

    if (error) await handleError(error);
    if (!isCompletedReply(data, input.requestId)) {
        throw new Error("Invalid AI chat reply response");
    }
    return data;
}
