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
