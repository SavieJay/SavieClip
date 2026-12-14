import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { authorizeUrl, availableProviders, pkce, type ConnectProvider } from "@/lib/social/oauth";

export async function GET(_req: Request, ctx: RouteContext<"/api/social/[provider]/connect">) {
  const { provider } = await ctx.params;
  const user = await getUser();
  if (!user) return NextResponse.redirect(`${env.BETTER_AUTH_URL}/login`);
  if (!availableProviders().includes(provider as ConnectProvider)) {
    return NextResponse.redirect(`${env.BETTER_AUTH_URL}/accounts?error=${encodeURIComponent("That platform isn't set up on this server yet.")}`);
  }
  const state = randomBytes(16).toString("base64url");
  const { verifier, challenge } = pkce();
  const res = NextResponse.redirect(authorizeUrl(provider as ConnectProvider, state, challenge));
  // Tied to the browser that started, so another site can't finish a connection into this account.
  res.cookies.set(`sc_oauth_${provider}`, JSON.stringify({ state, verifier, userId: user.id }), {
    httpOnly: true,
    sameSite: "lax",
    secure: env.BETTER_AUTH_URL.startsWith("https://"),
    path: `/api/social/${provider}`,
    maxAge: 600,
  });
  return res;
}
