import { asyncHandler } from "../../utils/asyncHandler.js";
import { toObjectId } from "../../utils/objectId.js";
import { getUser } from "../../utils/ownership.js";
import type { IdParams } from "../../utils/schemas.js";
import { getValidated } from "../../utils/validated.js";
import type {
  CreateBookingInput,
  EventsQuery,
  EventStatusInput,
  ListBookingsQuery,
  RejectBookingInput,
} from "./booking.schema.js";
import * as service from "./booking.service.js";

export const postBooking = asyncHandler(async (req, res) => {
  const { body } = getValidated<{ body: CreateBookingInput }>(res);
  res.status(201).json({ success: true, data: await service.createBooking(getUser(req), body) });
});

export const getMine = asyncHandler(async (req, res) => {
  const { query } = getValidated<{ query: ListBookingsQuery }>(res);
  const { items, meta } = await service.listCustomerBookings(getUser(req), query);
  res.json({ success: true, data: items, meta });
});

export const getIncoming = asyncHandler(async (req, res) => {
  const { query } = getValidated<{ query: ListBookingsQuery }>(res);
  const { items, meta } = await service.listManagerBookings(getUser(req), query);
  res.json({ success: true, data: items, meta });
});

export const getOne = asyncHandler(async (req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  res.json({ success: true, data: await service.getBooking(toObjectId(params.id), getUser(req)) });
});

export const patchCancel = asyncHandler(async (req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  const data = await service.cancelBooking(toObjectId(params.id), getUser(req));
  res.json({ success: true, message: "Booking request cancelled", data });
});

export const patchAccept = asyncHandler(async (req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  const data = await service.acceptBooking(toObjectId(params.id), getUser(req));
  res.json({ success: true, message: "Booking accepted", data });
});

export const patchReject = asyncHandler(async (req, res) => {
  const { params, body } = getValidated<{ params: IdParams; body?: RejectBookingInput }>(res);
  const data = await service.rejectBooking(toObjectId(params.id), getUser(req), body?.reason);
  res.json({ success: true, message: "Booking declined", data });
});

export const getEvents = asyncHandler(async (req, res) => {
  const { query } = getValidated<{ query: EventsQuery }>(res);
  const { items, meta } = await service.listManagerEvents(getUser(req), query);
  res.json({ success: true, data: items, meta });
});

export const patchStatus = asyncHandler(async (req, res) => {
  const { params, body } = getValidated<{ params: IdParams; body: EventStatusInput }>(res);
  const data = await service.updateEventStatus(toObjectId(params.id), getUser(req), body.status);
  res.json({ success: true, message: "Event status updated", data });
});