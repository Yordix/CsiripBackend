import cors from "cors";
import express from "express";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { config } from "./config.js";
import { publicRouter } from "./routes/publicRoutes.js";
import { authRouter } from "./routes/authRoutes.js";
import { adminRouter } from "./routes/adminRoutes.js";
import { swaggerSpec } from "./swagger.js";

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      // allow non-browser requests (curl, server-to-server)
      if (!origin) return callback(null, true);

      const normalized = String(origin).replace(/\/+$/, "");
      if (config.frontendOrigins.includes(normalized)) {
        return callback(null, true);
      }

      return callback(new Error(`Origin not allowed by CORS: ${origin}`));
    }
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));

app.use("/api", publicRouter);
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
});

app.listen(config.port, () => {
  console.log(`Backend started on http://localhost:${config.port}`);
  console.log(`Swagger docs: http://localhost:${config.port}/api/docs`);
});
