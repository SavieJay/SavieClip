import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { env } from "./env";
import { currencyFromHeaders } from "./currency";
import { withNext } from "./next-path";

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    usePlural: true,
    schema: {
      users: schema.users,
      sessions: schema.sessions,
      accounts: schema.accounts,
      verifications: schema.verifications,
    },
  }),
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  databaseHooks: {
    user: {
      create: {
        after: async (user, ctx) => {
          const currency = ctx?.headers ? currencyFromHeaders(ctx.headers) : "USD";
          await db.insert(schema.profiles).values({ userId: user.id, currency }).onConflictDoNothing();
          await db
            .insert(schema.creditLedger)
            .values({ userId: user.id, delta: env.SIGNUP_BONUS_SECONDS, reason: "signup_bonus", refId: user.id })
            .onConflictDoNothing();
        },
      },
    },
  },
  plugins: [nextCookies()],
});

export type SessionUser = { id: string; name: string; email: string };

export async function getUser(): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email } = session.user;
  return { id, name, email };
}

/** For pages: sends signed-out visitors to the login page, and back to `next` afterwards. */
export async function requireUser(next?: string): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect(withNext("/login", next));
  return user;
}
