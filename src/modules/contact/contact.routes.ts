import { Router } from "express";
import { z } from "zod";
import { collections } from "../../config/db.js";
import { contactLimiter } from "../../middlewares/rateLimit.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

const SUBJECTS = [
  "General inquiry",
  "Booking help",
  "Payment question",
  "Become a catering partner",
  "Other",
] as const;

const contactSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(120),
  subject: z.enum(SUBJECTS, "Please choose a subject"),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(1000),
  website: z.string().max(200).optional(), // honeypot: real users never fill this
});

router.post(
  "/",
  contactLimiter,
  validate({ body: contactSchema }),
  asyncHandler(async (req, res) => {
    const { website, ...data } = req.body as z.infer<typeof contactSchema>;

    // A filled honeypot means a bot: pretend it worked, save nothing
    if (!website) {
      await collections.contacts().insertOne({ ...data, createdAt: new Date() });
    }

    res.status(201).json({
      success: true,
      message: "Thanks for reaching out. We will get back to you soon.",
    });
  })
);

export default router;