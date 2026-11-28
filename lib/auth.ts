import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { prisma } from "@/lib/prisma";
import { MIN_PASSWORD_LENGTH, getPasswordError } from "@/lib/password";

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    autoSignIn: true,
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    },
  },
  hooks: {
    // Server-side enforcement of the uppercase/lowercase rules.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return;

      const body = ctx.body as { password?: unknown } | undefined;
      const password = typeof body?.password === "string" ? body.password : "";
      const message = getPasswordError(password);

      if (message) {
        throw new APIError("BAD_REQUEST", { message });
      }
    }),
  },
});