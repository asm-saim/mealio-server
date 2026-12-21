import { randomBytes } from "node:crypto";
import { todayInDhaka } from "./dates.js";

// e.g. TXN-20261221-3F9A1C2B (unique index in the database is the final guarantee)
export const generateTransactionId = () =>
  `TXN-${todayInDhaka().replaceAll("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;