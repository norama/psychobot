import type { TopicMessageInput } from "@/db/topicMessages";

export function formatMessageText(message: TopicMessageInput): string {
    const title = message.title?.trim();
    if (!title) return message.content;

    const escapedTitle = ["\\", "`", "*", "_", "[", "]", "<", ">", "~"].reduce(
        (text, character) => text.replaceAll(character, `\\${character}`),
        title.replace(/[\r\n]+/g, " "),
    );

    return `**${escapedTitle}**\n${message.content}`;
}

export function getMessageLabel(
    message: TopicMessageInput,
    defaultLabel: string,
) {
    const content = message.content.replace(/\s+/g, " ").trim();
    const excerpt = content.length > 80
        ? `${content.slice(0, 80).trimEnd()}…`
        : content;

    return message.title?.trim() || excerpt || defaultLabel;
}
