import type { RequestHandler } from "express";
import { ObjectId, type Document, type Filter } from "mongodb";
import { errors, jwtVerify } from "jose";
import { collections } from "../config/db.js";
import { env } from "../config/env.js";
import { jwks } from "../config/jwks.js";
import { ROLES } from "../types/auth.js";
import { ApiError } from "../utils/apiError.js";

const getBearerToken = (header?: string) => {
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : null;
};

function mapJoseError(err: unknown): ApiError {
  if (err instanceof errors.JWTExpired) {
    return ApiError.unauthorized("Session expired. Please sign in again.");
  }
  if (err instanceof errors.JWKSTimeout) {
    console.error("JWKS request timed out:", env.AUTH_JWKS_URL);
    return new ApiError(503, "Authentication service unavailable. Please try again.");
  }
  if (err instanceof errors.JOSEError) {
    // A generic JOSE error here usually means the JWKS endpoint could not be read
    if (err.code === "ERR_JOSE_GENERIC") {
      console.error("Could not read JWKS:", err.message);
      return new ApiError(503, "Authentication service unavailable. Please try again.");
    }
    return ApiError.unauthorized("Invalid authentication token");
  }
  console.error("Unexpected JWT verification error:", err);
  return new ApiError(503, "Authentication service unavailable. Please try again.");
}

// Better Auth stores the id as _id; depending on the adapter it can be an ObjectId or a string
function findUserById(id: string) {
  const filter = (
    id.length === 24 && ObjectId.isValid(id)
      ? { $or: [{ _id: new ObjectId(id) }, { _id: id }] }
      : { _id: id }
  ) as Filter<Document>;
  return collections.users().findOne(filter);
}

export const verifyJWT: RequestHandler = async (req, _res, next) => {
  try {
    const token = getBearerToken(req.headers.authorization);
    if (!token) throw ApiError.unauthorized("Missing authentication token");

    let payload;
    try {
      ({ payload } = await jwtVerify(token, jwks, {
        issuer: env.AUTH_ISSUER,
        audience: env.AUTH_ISSUER,
      }));
    } catch (err) {
      throw mapJoseError(err);
    }

    const userId = String(payload.sub ?? payload.id ?? "");
    if (!userId) throw ApiError.unauthorized("Invalid authentication token");

    // Source of truth for role and status is the database, not the token
    const user = await findUserById(userId);
    if (!user) throw ApiError.unauthorized("Account not found");
    if (user.isActive === false) {
      throw ApiError.forbidden("Your account has been deactivated. Please contact support.");
    }

    req.user = {
      id: String(user._id),
      email: user.email,
      name: user.name,
      role: ROLES.includes(user.role) ? user.role : "customer",
      image: user.image ?? null,
    };
    next();
  } catch (err) {
    next(err);
  }
};