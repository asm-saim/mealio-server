import { Router } from "express";
import { verifyJWT } from "../../middlewares/verifyJWT.js";
import { getUser } from "../../utils/ownership.js";

const router = Router();

router.get("/", verifyJWT, (req, res) => {
  res.json({
    success: true,
    data: getUser(req),
  });
});

export default router;
