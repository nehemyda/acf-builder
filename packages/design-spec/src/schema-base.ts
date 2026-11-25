import { z } from "zod";

/* ---------- Shared building blocks ---------- */

export const ICONS = [
  "check", "star", "heart", "shield-check", "clock", "phone", "map-pin", "calendar", "smile", "sparkles",
  "award", "users", "briefcase", "scale", "gavel", "utensils", "chef-hat", "wine", "leaf", "flame",
  "thumbs-up", "zap", "baby", "home", "credit-card", "badge-check", "handshake", "building", "graduation-cap",
  "message-circle", "camera", "coffee", "activity", "syringe", "stethoscope", "globe", "lock", "truck", "gift", "target",
  "arrow-right", "arrow-up-right", "quote", "sun", "dumbbell", "scissors", "wrench", "paw-print", "music", "book-open", "car", "ruler", "flower", "glasses",
] as const;
export type IconName = (typeof ICONS)[number];

export const BACKGROUNDS = ["background", "surface", "primary", "dark"] as const;

export const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "6-digit hex color");

export const Cta = z.object({
  label: z.string().min(1).max(30),
  url: z.string().min(1).max(300),
});
export type Cta = z.infer<typeof Cta>;

/** Uploaded asset, or a stock-photo search query resolved later. */
export const ImageRef = z.object({
  assetId: z.string().optional(),
  query: z.string().max(80).optional(),
  alt: z.string().max(140),
});
export type ImageRef = z.infer<typeof ImageRef>;

