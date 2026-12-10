import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db, user, session, account, verification } from "@acfb/db";
import { requireEnv } from "./env";
import { sendEmail } from "./temporal";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL ?? process.env.APP_URL ?? "http://localhost:3000",
  secret: requireEnv("BETTER_AUTH_SECRET"),
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user, session, account, verification },
  }),
  emailAndPassword: {
    enabled: true,
    // Accounts are created by Admins (or the seed), never by public sign-up.
    disableSignUp: true,
    minPasswordLength: 10,
    // Set / reset password by email (new clients from the public form get this link on submit).
    resetPasswordTokenExpiresIn: 60 * 60 * 24 * 3,
    sendResetPassword: async ({ user: u, url }) => {
      await sendEmail({
        to: u.email,
        subject: "Set your password — ACF Builder",
        text: `Hi ${u.name},\n\nSet your password to follow your website's progress, review the design and approve it:\n\n${url}\n\nThe link works for 3 days. If you didn't ask for this, ignore this email.`,
      });
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
  },
  plugins: [nextCookies()],
});
