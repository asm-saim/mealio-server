import { z } from "zod";

export const chatSchema = z
  .object({
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.string().trim().min(1, "Message can't be empty").max(4000),
        })
      )
      .min(1, "Send at least one message")
      .max(12, "The conversation is too long"),
  })
  .refine((b) => b.messages[b.messages.length - 1].role === "user", {
    path: ["messages"],
    message: "The last message must come from the user",
  })
  .refine((b) => b.messages.every((m) => m.role !== "user" || m.content.length <= 1000), {
    path: ["messages"],
    message: "Messages can be up to 1000 characters",
  });

export type ChatInput = z.infer<typeof chatSchema>;
