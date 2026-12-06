export type TextInputMessage = {
  role: "user" | "assistant";
  content: string;
};

export type GenerateTextOptions = {
  model: string;
  instructions: string;
  input: TextInputMessage[];
};

export const AI_NOT_CONFIGURED_MESSAGE =
  "Asistence AI není správně nakonfigurována.";

const REQUEST_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_TOKENS = 4_096;

export class TextGenerationError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "TextGenerationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOutputText(body: unknown): string | null {
  if (
    !isRecord(body) ||
    body.status !== "completed" ||
    !Array.isArray(body.output)
  ) {
    return null;
  }

  const parts: string[] = [];

  for (const item of body.output) {
    if (
      !isRecord(item) ||
      item.type !== "message" ||
      !Array.isArray(item.content)
    ) {
      continue;
    }

    for (const part of item.content) {
      if (!isRecord(part)) continue;

      if (part.type === "refusal") return null;

      if (part.type === "output_text" && typeof part.text === "string") {
        parts.push(part.text);
      }
    }
  }

  return parts.join("\n\n").trim() || null;
}

/**
 * Calls the OpenAI Responses API. Returns the completed output text, or null
 * when the response has no complete text (for example, a refusal).
 * Throws TextGenerationError for configuration, provider, timeout, and network failures.
 */
export async function generateText(
  options: GenerateTextOptions,
): Promise<string | null> {
  const apiKey = Deno.env.get("OPENAI_API_KEY")?.trim();

  if (!apiKey) {
    throw new TextGenerationError(AI_NOT_CONFIGURED_MESSAGE, 500);
  }

  const { model } = options;
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        store: false,
        reasoning: { effort: "low" },
        max_output_tokens: MAX_OUTPUT_TOKENS,
        instructions: options.instructions,
        input: options.input,
      }),
    });

    if (!response.ok) {
      // Log diagnostic metadata only, without prompts, texts, or keys.
      console.error("OpenAI text generation request failed", {
        status: response.status,
        model,
        requestId: response.headers.get("x-request-id"),
      });

      throw new TextGenerationError(
        response.status === 429
          ? "AI je nyní vytížená nebo byl překročen limit služby. Zkuste to později."
          : "Návrh AI se nepodařilo vytvořit. Zkuste to znovu.",
        response.status === 429 ? 429 : 502,
      );
    }

    const result: unknown = await response.json();

    return readOutputText(result);
  } catch (error) {
    if (error instanceof TextGenerationError) throw error;

    throw new TextGenerationError(
      signal.aborted
        ? "Vytváření návrhu trvalo příliš dlouho. Zkuste to znovu."
        : "Nepodařilo se spojit se službou AI. Zkuste to znovu.",
      signal.aborted ? 504 : 502,
    );
  }
}
