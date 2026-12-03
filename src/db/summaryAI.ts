import { db } from "./supabase";
import type { TopicMessage, TopicMessageInput } from "./topicMessages";
import { handleError } from "./util";

export type GeneratedSummary = {
    content: string;
    sources: Pick<TopicMessage, "id" | "title">[];
};

type GenerateSummaryInput = {
    topicId: string;
    sourceIds: string[];
    instructions: string;
    draft: TopicMessageInput | null;
};

export async function generateSummary(
    input: GenerateSummaryInput,
): Promise<GeneratedSummary> {
    const { data, error } = await db.functions.invoke<GeneratedSummary>(
        "generate-ai-message",
        {
            body: {
                topic_id: input.topicId,
                source_ids: input.sourceIds,
                instructions: input.instructions,
                draft: input.draft,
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
