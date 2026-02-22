import dotenv from "dotenv";

dotenv.config();

function normalizeOrigin(origin) {
  return String(origin || "").trim().replace(/\/+$/, "");
}

const frontendOrigins = (process.env.FRONTEND_ORIGIN || "https://csirip.vercel.app,http://localhost:5173")
  .split(",")
  .map(normalizeOrigin)
  .filter(Boolean);

export const config = {
  port: Number(process.env.PORT || 4000),
  frontendOrigins,
  jwtSecret: process.env.JWT_SECRET || "change_this_secret",
  admin: {
    username: process.env.ADMIN_USERNAME || "admin",
    password: process.env.ADMIN_PASSWORD || "admin123"
  },
  supabase: {
    url: process.env.SUPABASE_URL || "",
    anonKey: process.env.SUPABASE_ANON_KEY || "",
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    imagesBucket: process.env.SUPABASE_IMAGES_BUCKET || "CsiripPics"
  }
};
