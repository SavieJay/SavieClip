import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Platform } from "@/db/schema";
import { env } from "@/lib/env";

/*
 * Connecting accounts with each platform's official OAuth.
 *
 * NOT YET RUN AGAINST THE PLATFORMS: each needs a developer app (and, for TikTok and Meta, an
 * app review) before it can be tested. URLs and fields follow each platform's documented OAuth
 * flow; check every one with a real developer app before launch.
 */

export type ConnectProvider = "youtube" | "tiktok" | "meta" | "x" | "test";

export type ConnectedAccount = {
  platform: Platform;
  externalId: string;
  name: string;
  avatarUrl?: string | null;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: Date | null;
  refreshExpiresAt?: Date | null;
  meta?: Record<string, string>;
};

export const PROVIDER_LABEL: Record<ConnectProvider, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  meta: "Facebook & Instagram",
  x: "X",
  test: "Test channel",
};

/** Which ways of connecting are set up on this server. */
export function availableProviders(): ConnectProvider[] {
  const out: ConnectProvider[] = [];
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) out.push("youtube");
  if (env.TIKTOK_CLIENT_KEY && env.TIKTOK_CLIENT_SECRET) out.push("tiktok");
  if (env.META_APP_ID && env.META_APP_SECRET) out.push("meta");
  if (env.X_CLIENT_ID && env.X_CLIENT_SECRET) out.push("x");
  if (env.SOCIAL_FAKE) out.push("test");
  return out;
}

const redirectUri = (p: ConnectProvider) => `${env.BETTER_AUTH_URL}/api/social/${p}/callback`;
const graph = () => `https://graph.facebook.com/${env.META_GRAPH_VERSION}`;
const inSeconds = (s: number | undefined) => (s ? new Date(Date.now() + s * 1000) : null);

/** PKCE (X requires it): a random verifier kept in a cookie, and its SHA-256 sent to the platform. */
export function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function authorizeUrl(p: ConnectProvider, state: string, challenge: string): string {
  switch (p) {
    case "youtube":
      return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID!,
        redirect_uri: redirectUri(p),
        response_type: "code",
        scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
        access_type: "offline",
        prompt: "consent", // so Google always returns a refresh token
        include_granted_scopes: "true",
        state,
      })}`;
    case "tiktok":
      return `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({
        client_key: env.TIKTOK_CLIENT_KEY!,
        response_type: "code",
        scope: "user.info.basic,video.upload,video.publish",
        redirect_uri: redirectUri(p),
        state,
      })}`;
    case "meta":
      return `https://www.facebook.com/${env.META_GRAPH_VERSION}/dialog/oauth?${new URLSearchParams({
        client_id: env.META_APP_ID!,
        redirect_uri: redirectUri(p),
        response_type: "code",
        scope: [
          "pages_show_list",
          "pages_read_engagement",
          "pages_manage_posts",
          "instagram_basic",
          "instagram_content_publish",
          "business_management",
        ].join(","),
        state,
      })}`;
    case "x":
      return `https://x.com/i/oauth2/authorize?${new URLSearchParams({
        response_type: "code",
        client_id: env.X_CLIENT_ID!,
        redirect_uri: redirectUri(p),
        scope: "tweet.read tweet.write users.read media.write offline.access",
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      })}`;
    case "test":
      return `${env.BETTER_AUTH_URL}/api/social/test/callback?${new URLSearchParams({ state, code: "test" })}`;
  }
}

async function json<T>(res: Response, what: string): Promise<T> {
  const body = (await res.json().catch(() => null)) as T | null;
  if (!res.ok || !body) throw new Error(`${what} failed (${res.status}): ${JSON.stringify(body)?.slice(0, 300)}`);
  return body;
}

const form = (fields: Record<string, string>) => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(fields).toString(),
});

/** Swaps the code from the platform's redirect for tokens, and reads who the account is. */
export async function exchange(p: ConnectProvider, code: string, verifier: string): Promise<ConnectedAccount[]> {
  switch (p) {
    case "youtube": {
      const t = await json<{ access_token: string; refresh_token?: string; expires_in?: number }>(
        await fetch(
          "https://oauth2.googleapis.com/token",
          form({
            code,
            client_id: env.GOOGLE_CLIENT_ID!,
            client_secret: env.GOOGLE_CLIENT_SECRET!,
            redirect_uri: redirectUri(p),
            grant_type: "authorization_code",
          }),
        ),
        "Google token",
      );
      const ch = await json<{ items?: { id: string; snippet: { title: string; thumbnails?: { default?: { url: string } } } }[] }>(
        await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", {
          headers: { Authorization: `Bearer ${t.access_token}` },
        }),
        "YouTube channel",
      );
      const c = ch.items?.[0];
      if (!c) throw new Error("This Google account has no YouTube channel. Create one, then connect again.");
      return [
        {
          platform: "youtube",
          externalId: c.id,
          name: c.snippet.title,
          avatarUrl: c.snippet.thumbnails?.default?.url,
          accessToken: t.access_token,
          refreshToken: t.refresh_token,
          tokenExpiresAt: inSeconds(t.expires_in),
        },
      ];
    }
    case "tiktok": {
      const t = await json<{
        access_token: string;
        refresh_token: string;
        expires_in: number;
        refresh_expires_in: number;
        open_id: string;
      }>(
        await fetch(
          "https://open.tiktokapis.com/v2/oauth/token/",
          form({
            client_key: env.TIKTOK_CLIENT_KEY!,
            client_secret: env.TIKTOK_CLIENT_SECRET!,
            code,
            grant_type: "authorization_code",
            redirect_uri: redirectUri(p),
          }),
        ),
        "TikTok token",
      );
      const u = await json<{ data?: { user?: { open_id: string; display_name: string; avatar_url?: string } } }>(
        await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url", {
          headers: { Authorization: `Bearer ${t.access_token}` },
        }),
        "TikTok user",
      );
      return [
        {
          platform: "tiktok",
          externalId: t.open_id,
          name: u.data?.user?.display_name ?? "TikTok",
          avatarUrl: u.data?.user?.avatar_url,
          accessToken: t.access_token,
          refreshToken: t.refresh_token,
          tokenExpiresAt: inSeconds(t.expires_in),
          refreshExpiresAt: inSeconds(t.refresh_expires_in),
        },
      ];
    }
    case "meta": {
      const short = await json<{ access_token: string }>(
        await fetch(
          `${graph()}/oauth/access_token?${new URLSearchParams({
            client_id: env.META_APP_ID!,
            client_secret: env.META_APP_SECRET!,
            redirect_uri: redirectUri(p),
            code,
          })}`,
        ),
        "Meta token",
      );
      // A long-lived user token gives Page tokens that don't expire.
      const long = await json<{ access_token: string }>(
        await fetch(
          `${graph()}/oauth/access_token?${new URLSearchParams({
            grant_type: "fb_exchange_token",
            client_id: env.META_APP_ID!,
            client_secret: env.META_APP_SECRET!,
            fb_exchange_token: short.access_token,
          })}`,
        ),
        "Meta long-lived token",
      );
      const pages = await json<{
        data: {
          id: string;
          name: string;
          access_token: string;
          picture?: { data?: { url?: string } };
          instagram_business_account?: { id: string; username?: string; profile_picture_url?: string };
        }[];
      }>(
        await fetch(
          `${graph()}/me/accounts?${new URLSearchParams({
            fields: "id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}",
            access_token: long.access_token,
          })}`,
        ),
        "Facebook Pages",
      );
      if (pages.data.length === 0) {
        throw new Error("No Facebook Pages were shared. Posting needs a Page (and, for Instagram, a professional account linked to it).");
      }
      const out: ConnectedAccount[] = [];
      for (const page of pages.data) {
        out.push({
          platform: "facebook",
          externalId: page.id,
          name: page.name,
          avatarUrl: page.picture?.data?.url,
          accessToken: page.access_token,
        });
        const ig = page.instagram_business_account;
        if (ig) {
          out.push({
            platform: "instagram",
            externalId: ig.id,
            name: ig.username ? `@${ig.username}` : `${page.name} (Instagram)`,
            avatarUrl: ig.profile_picture_url,
            accessToken: page.access_token,
            meta: { pageId: page.id },
          });
        }
      }
      return out;
    }
    case "x": {
      const basic = Buffer.from(`${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`).toString("base64");
      const t = await json<{ access_token: string; refresh_token?: string; expires_in?: number }>(
        await fetch("https://api.x.com/2/oauth2/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${basic}` },
          body: new URLSearchParams({
            code,
            grant_type: "authorization_code",
            redirect_uri: redirectUri(p),
            code_verifier: verifier,
            client_id: env.X_CLIENT_ID!,
          }).toString(),
        }),
        "X token",
      );
      const me = await json<{ data: { id: string; name: string; username: string; profile_image_url?: string } }>(
        await fetch("https://api.x.com/2/users/me?user.fields=profile_image_url", {
          headers: { Authorization: `Bearer ${t.access_token}` },
        }),
        "X user",
      );
      return [
        {
          platform: "x",
          externalId: me.data.id,
          name: `@${me.data.username}`,
          avatarUrl: me.data.profile_image_url,
          accessToken: t.access_token,
          refreshToken: t.refresh_token,
          tokenExpiresAt: inSeconds(t.expires_in),
        },
      ];
    }
    case "test": {
      const id = randomBytes(2).toString("hex").toUpperCase();
      return [
        {
          platform: "test",
          externalId: `test-${id}-${randomBytes(4).toString("hex")}`,
          name: `Test channel ${id}`,
          accessToken: `test-token-${randomBytes(8).toString("hex")}`,
          tokenExpiresAt: new Date(Date.now() + 90 * 864e5),
        },
      ];
    }
  }
}
