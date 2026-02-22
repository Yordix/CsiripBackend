import swaggerJsdoc from "swagger-jsdoc";
import { config } from "./config.js";

export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Endr?d Vend?gh?z API",
      version: "1.0.0",
      description: "Demo backend admin funkci?kkal ?s Supabase-el?k?sz?t?ssel"
    },
    servers: [
      { url: process.env.API_BASE_URL || "https://csirip-backend.vercel.app" },
      { url: `http://localhost:${config.port}` }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT"
        }
      }
    }
  },
  apis: ["./src/routes/*.js"]
});
