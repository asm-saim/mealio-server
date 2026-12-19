import type { Response } from "express";

// Reads what the validate() middleware stored (typed, and safe with Express 5 read-only req.query)
export const getValidated = <T>(res: Response) => res.locals.validated as T;