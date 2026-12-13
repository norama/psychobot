import { generateAIMessage, type GeneratedAIMessage } from "@/db/messageAI";
import type { TopicMessage, TopicMessageInput } from "@/db/topicMessages";
import { useEffect, useRef, useState } from "react";

type UseMessageAIAssistantInput = {
    topicId: string;
    sources: Pick<TopicMessage, "id" | "title" | "content">[];
    value: TopicMessageInput;
    onChange: (value: TopicMessageInput) => void;
    disabled?: boolean;
    chatMessageId?: string;
};

// Shared AI assistance state/logic for both the new-message composer and the
// message editor. Rejecting a proposal or a failed generation never touches
// `value`, so the caller's edit buffer is preserved.
export function useMessageAIAssistant({
    topicId,
    sources,
    value,
    onChange,
    disabled = false,
    chatMessageId,
}: UseMessageAIAssistantInput) {
    const [enabled, setEnabled] = useState(false);
    const [instructions, setInstructions] = useState("");
    const [proposal, setProposal] = useState<GeneratedAIMessage | null>(null);
    const [generating, setGenerating] = useState(false);
    const [failed, setFailed] = useState(false);
    const requestRef = useRef<{ cancelled: boolean } | null>(null);

    const busy = disabled || generating || proposal !== null;
    const hasMaterial =
        Boolean(chatMessageId) ||
        sources.length > 0 ||
        value.content.trim().length > 0 ||
        instructions.trim().length > 0;

    useEffect(() => {
        return () => {
            if (requestRef.current) {
                requestRef.current.cancelled = true;
            }
        };
    }, []);

    async function handleGenerate() {
        if (!enabled || busy || requestRef.current || !hasMaterial) return;

        const request = { cancelled: false };
        requestRef.current = request;
        setGenerating(true);
        setFailed(false);

        try {
            const result = await generateAIMessage({
                topicId,
                sourceIds: sources.map((source) => source.id),
                instructions,
                draft: value.content.trim() ? { ...value } : null,
                chatMessageId,
            });

            if (!request.cancelled) {
                setProposal(result);
            }
        } catch {
            if (!request.cancelled) {
                setFailed(true);
            }
        } finally {
            if (requestRef.current === request) {
                requestRef.current = null;
            }

            if (!request.cancelled) {
                setGenerating(false);
            }
        }
    }

    function acceptProposal() {
        if (disabled || generating || proposal === null) return;

        onChange({ ...value, content: proposal.content });
        setProposal(null);
    }

    function closeProposal() {
        setProposal(null);
    }

    return {
        enabled,
        setEnabled,
        instructions,
        setInstructions,
        proposal,
        generating,
        failed,
        busy,
        disabled,
        hasMaterial,
        chatMode: Boolean(chatMessageId),
        handleGenerate,
        acceptProposal,
        closeProposal,
    };
}
