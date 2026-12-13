import { db } from "./supabase";
import type { TopicMessage, TopicMessageInput } from "./topicMessages";
import { handleError } from "./util";

export type GeneratedAIMessage = {
    content: string;
    sources: Pick<TopicMessage, "id" | "title">[];
};

type GenerateAIMessageInput = {
    topicId: string;
    sourceIds: string[];
    instructions: string;
    draft: TopicMessageInput | null;
    chatMessageId?: string;
};

export async function generateAIMessage(
    input: GenerateAIMessageInput,
): Promise<GeneratedAIMessage> {
    const { data, error } = await db.functions.invoke<GeneratedAIMessage>(
        "generate-ai-message",
        {
            body: {
                topic_id: input.topicId,
                source_ids: input.sourceIds,
                instructions: input.instructions,
                draft: input.draft,
                ...(input.chatMessageId
                    ? { chat_message_id: input.chatMessageId }
                    : {}),
            },
        },
    );

    if (error) await handleError(error);

    if (
        !data ||
        typeof data.content !== "string" ||
        !data.content.trim() ||
        !Array.isArray(data.sources) ||
        data.sources.some(
            (source) =>
                !source ||
                typeof source.id !== "string" ||
                (source.title !== null && typeof source.title !== "string"),
        )
    ) {
        throw new Error("Invalid summary response");
    }

    return data;
}
