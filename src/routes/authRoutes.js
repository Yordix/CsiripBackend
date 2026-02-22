import { Router } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { requireAdmin } from "../middleware/auth.js";

export const authRouter = Router();

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Admin login
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               username:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: JWT token
 *       401:
 *         description: Invalid credentials
 */
authRouter.post("/login", (req, res) => {
  const { username, password } = req.body || {};

  if (username !== config.admin.username || password !== config.admin.password) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const token = jwt.sign(
    {
      sub: "admin-1",
      role: "admin",
      username: config.admin.username
    },
    config.jwtSecret,
    { expiresIn: "8h" }
  );

  return res.json({ token, role: "admin" });
});

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Validate current admin token
 *     tags: [Auth]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authenticated admin user
 *       401:
 *         description: Unauthorized
 */
authRouter.get("/me", requireAdmin, (req, res) => {
  return res.json({
    id: req.user.sub,
    username: req.user.username,
    role: req.user.role
  });
});
