import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { saveAccounts } from "@/lib/social/accounts";
import { availableProviders, exchange, PROVIDER_LABEL, type ConnectProvider } from "@/lib/social/oauth";

const back = (query: string) => NextResponse.redirect(`${env.BETTER_AUTH_URL}/accounts?${query}`);

export async function GET(req: NextRequest, ctx: RouteContext<"/api/social/[provider]/callback">) {
  const { provider } = await ctx.params;
  const p = provider as ConnectProvider;
  if (!availableProviders().includes(p)) return back(`error=${encodeURIComponent("That platform isn't set up on this server yet.")}`);

  const user = await getUser();
  if (!user) return NextResponse.redirect(`${env.BETTER_AUTH_URL}/login`);

  const cookieName = `sc_oauth_${provider}`;
  let saved: { state: string; verifier: string; userId: string } | null = null;
  try {
    saved = JSON.parse(req.cookies.get(cookieName)?.value ?? "null");
  } catch {}
  const q = req.nextUrl.searchParams;
  const done = (res: NextResponse) => {
    res.cookies.delete({ name: cookieName, path: `/api/social/${provider}` });
    return res;
  };

  if (q.get("error")) {
    return done(back(`error=${encodeURIComponent(`${PROVIDER_LABEL[p]} wasn't connected: you cancelled or didn't allow access.`)}`));
  }
  if (!saved || saved.state !== q.get("state") || saved.userId !== user.id || !q.get("code")) {
    return done(back(`error=${encodeURIComponent("That sign-in link expired. Please try connecting again.")}`));
  }
  try {
    const accounts = await exchange(p, q.get("code")!, saved.verifier);
    await saveAccounts(user.id, accounts);
    return done(back(`connected=${accounts.length}`));
  } catch (err) {
    console.error(`social connect ${provider}`, err);
    const msg = err instanceof Error && !err.message.includes("failed (") ? err.message : `Couldn't connect ${PROVIDER_LABEL[p]}. Please try again.`;
    return done(back(`error=${encodeURIComponent(msg)}`));
  }
}
