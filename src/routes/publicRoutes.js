import { Router } from "express";
import { readStore } from "../data/store.js";
import { readLocalization } from "../data/localizationStore.js";

export const publicRouter = Router();

publicRouter.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

publicRouter.get("/site", (_req, res) => {
  const data = readStore();
  res.json(data);
});

publicRouter.get("/localization", (_req, res) => {
  const data = readLocalization();
  res.json(data);
});

publicRouter.get("/blog", (req, res) => {
  const data = readStore();
  const tag = String(req.query.tag || "").trim().toLowerCase();
  let posts = [...data.blogPosts].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));

  if (tag) {
    posts = posts.filter((post) => post.tags.some((item) => item.toLowerCase() === tag));
  }

  res.json(posts);
});

publicRouter.get("/blog/:slug", (req, res) => {
  const data = readStore();
  const post = data.blogPosts.find((item) => item.slug === req.params.slug);

  if (!post) {
    return res.status(404).json({ message: "Blog post not found" });
  }

  return res.json(post);
});

publicRouter.get("/relax", (req, res) => {
  const data = readStore();
  const tag = String(req.query.tag || "").trim().toLowerCase();

  const items = tag
    ? data.relaxHighlights.filter((item) => item.tag.toLowerCase() === tag)
    : data.relaxHighlights;

  res.json(items);
});

publicRouter.get("/booking/config", (_req, res) => {
  const data = readStore();
  res.json(data.booking);
});

publicRouter.get("/booking/calendar", (_req, res) => {
  res.json({
    months: [
      { month: "2026-03", occupancy: 0.45 },
      { month: "2026-04", occupancy: 0.62 },
      { month: "2026-05", occupancy: 0.7 }
    ],
    note: "Placeholder data. Connect an external booking engine or Supabase tables for real availability."
  });
});

publicRouter.post("/booking/request", (req, res) => {
  const payload = req.body;
  res.json({
    message: "Booking request received (demo mode)",
    payload,
    next: "Persist this request into Supabase table booking_requests"
  });
});
