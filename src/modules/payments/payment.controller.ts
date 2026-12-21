import { asyncHandler } from "../../utils/asyncHandler.js";
import { toObjectId } from "../../utils/objectId.js";
import { getUser } from "../../utils/ownership.js";
import { paginationQuery } from "../../utils/pagination.js";
import type { IdParams } from "../../utils/schemas.js";
import { getValidated } from "../../utils/validated.js";
import type { z } from "zod";
import type { PaymentsQuery, verifyBodySchema } from "./payment.schema.js";
import * as service from "./payment.service.js";

export const postCheckout = asyncHandler(async (req, res) => {
  const { params } = getValidated<{ params: { bookingId: string } }>(res);
  const data = await service.createCheckout(getUser(req), toObjectId(params.bookingId));
  res.json({ success: true, data });
});

export const postVerify = asyncHandler(async (req, res) => {
  const { body } = getValidated<{ body: z.infer<typeof verifyBodySchema> }>(res);
  res.json({ success: true, data: await service.verifyPayment(getUser(req), body.sessionId) });
});

export const getMine = asyncHandler(async (req, res) => {
  const { query } = getValidated<{ query: PaymentsQuery }>(res);
  const { items, meta } = await service.listCustomerPayments(getUser(req), query);
  res.json({ success: true, data: items, meta });
});

export const getManager = asyncHandler(async (req, res) => {
  const { query } = getValidated<{ query: PaymentsQuery }>(res);
  const { items, meta } = await service.listManagerPayments(getUser(req), query);
  res.json({ success: true, data: items, meta });
});

export const getSummary = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.managerSummary(getUser(req)) });
});

export const getAwaiting = asyncHandler(async (req, res) => {
  const { query } = getValidated<{ query: z.infer<typeof paginationQuery> }>(res);
  const { items, meta } = await service.listAwaiting(getUser(req), query);
  res.json({ success: true, data: items, meta });
});

export const getOne = asyncHandler(async (req, res) => {
  const { params } = getValidated<{ params: IdParams }>(res);
  res.json({ success: true, data: await service.getTransaction(toObjectId(params.id), getUser(req)) });
});