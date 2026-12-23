import { Router } from "express";
import { aiLimiter } from "../../middlewares/rateLimit.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { getValidated } from "../../utils/validated.js";
import type { ChatInput } from "./ai.schema.js";
import { chatSchema } from "./ai.schema.js";
import { chat } from "./ai.service.js";

const router = Router();

// Public: the assistant also helps visitors who haven't signed up yet
router.post(
  "/chat",
  aiLimiter,
  validate({ body: chatSchema }),
  asyncHandler(async (_req, res) => {
    const { body } = getValidated<{ body: ChatInput }>(res);
    res.json({ success: true, data: await chat(body.messages) });
  })
);

export default router;
