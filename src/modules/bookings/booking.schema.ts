import { z } from "zod";
import { addDays, isValidIsoDate, todayInDhaka } from "../../utils/dates.js";
import { objectIdSchema } from "../../utils/objectId.js";
import { paginationQuery } from "../../utils/pagination.js";

export const EVENT_TYPES = [
  "Wedding",
  "Corporate Event",
  "Birthday Party",
  "Outdoor Event",
  "Family Gathering",
  "Other",
] as const;

const STATUSES = [
  "pending",
  "confirmed",
  "preparation",
  "in_progress",
  "completed",
  "rejected",
  "cancelled",
] as const;

const BD_PHONE = /^(\+?88)?01[3-9]\d{8}$/;

export const createBookingSchema = z.object({
  packageId: objectIdSchema,
  eventType: z.enum(EVENT_TYPES, "Please choose an event type"),
  eventDate: z
    .string("Choose an event date")
    .refine(isValidIsoDate, "Enter a valid event date")
    .refine((d) => d >= addDays(todayInDhaka(), 1), "Event date must be tomorrow or later")
    .refine((d) => d <= addDays(todayInDhaka(), 730), "Event date must be within the next 2 years"),
  location: z
    .string()
    .trim()
    .min(5, "Enter the full event address (at least 5 characters)")
    .max(200, "Address must be 200 characters or fewer"),
  guestCount: z.coerce
    .number("Guest count must be a number")
    .int("Guest count must be a whole number")
    .min(1, "Guest count must be at least 1")
    .max(5000, "For events above 5,000 guests, please contact us"),
  contactPhone: z.string().trim().regex(BD_PHONE, "Enter a valid Bangladeshi mobile number"),
  specialRequirements: z.string().trim().max(500, "Keep special requirements under 500 characters").optional(),
});

export const listBookingsQuery = paginationQuery.extend({
  status: z.enum(["all", ...STATUSES]).default("all"),
});

export const incomingBookingsQuery = paginationQuery.extend({
  status: z.enum(["all", ...STATUSES]).default("pending"),
});

// The whole body is optional so a request with no body is fine
export const rejectBookingSchema = z
  .object({
    reason: z.string().trim().max(300, "Reason must be 300 characters or fewer").optional(),
  })
  .optional();

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuery>;
export type RejectBookingInput = z.infer<typeof rejectBookingSchema>;

export const eventsQuery = paginationQuery.extend({
  view: z.enum(["upcoming", "ongoing", "completed", "all"]).default("upcoming"),
});

export const eventStatusSchema = z.object({
  status: z.enum(["preparation", "in_progress", "completed"], "Choose a valid status"),
});

export type EventsQuery = z.infer<typeof eventsQuery>;
export type EventStatusInput = z.infer<typeof eventStatusSchema>;