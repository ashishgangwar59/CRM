import crypto from "crypto";
import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { addLog, findSession, getKycConfig, kycErrorResponse, plainPath } from "@/lib/kyc/service";
import { KycUserError } from "@/lib/kyc/types";

export const dynamic = "force-dynamic";

const AUTHORIZE_URL = "https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize";

export function getPublicOrigin(req: Request): string {
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (envUrl) return envUrl;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host");
  if (host) return `${proto}://${host}`;
  return new URL(req.url).origin;
}

/**
 * Starts the DigiLocker (MeriPehchaan) OAuth 2.0 + PKCE flow for Aadhaar verification.
 * Query params: ?token=<publicKycToken>&returnTo=/path
 */
export async function GET(req: Request) {
  try {
    await connectToDatabase();
    const config = await getKycConfig();
    if (!config.enabled || config.provider !== "apisetu") {
      throw new KycUserError("API Setu KYC is not enabled.", 400);
    }

    const clientId = (config.digilockerClientId || config.clientId || "").trim();
    if (!clientId) {
      throw new KycUserError("DigiLocker Client ID is not configured in Settings → Integrations → KYC.", 503);
    }

    const url = new URL(req.url);
    const token = url.searchParams.get("token") || undefined;
    const rawReturnTo = url.searchParams.get("returnTo") || "/";
    const returnTo = rawReturnTo.startsWith("/") ? rawReturnTo : "/";

    const session = await findSession(req, token, { create: true });
    if (!session.consentAt) session.consentAt = new Date();

    if (session.aadhaar?.status === "Verified") {
      return NextResponse.redirect(new URL(returnTo, getPublicOrigin(req)));
    }

    const state = crypto.randomBytes(24).toString("hex");
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");

    const origin = getPublicOrigin(req);
    const redirectUri = `${origin}/api/kyc/apisetu/digilocker/callback`;

    session.aadhaar = {
      ...plainPath(session, "aadhaar"),
      providerRef: JSON.stringify({ state, codeVerifier, returnTo, redirectUri }),
      error: "",
    };
    addLog(session, "aadhaar.digilocker-start", "redirected");
    session.markModified("aadhaar");
    await session.save();

    const authUrl = new URL(AUTHORIZE_URL);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");

    return NextResponse.redirect(authUrl.toString());
  } catch (e) {
    const { body, status } = kycErrorResponse(e);
    return NextResponse.json(body, { status });
  }
}
