import crypto from "crypto";
import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { KycSession } from "@/lib/models/KycSession";
import { addLog, evaluateSession, getKycConfig, plainPath } from "@/lib/kyc/service";
import { getPublicOrigin } from "../start/route";

export const dynamic = "force-dynamic";

const TOKEN_URL = "https://digilocker.meripehchaan.gov.in/public/oauth2/2/token";
const EAADHAAR_URL = "https://digilocker.meripehchaan.gov.in/public/oauth2/3/xml/eaadhaar";

function xmlAttr(tagBody: string, attr: string): string {
  const m = tagBody.match(new RegExp(`\\b${attr}=["']([^"']*)["']`, "i"));
  return m ? m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').trim() : "";
}

function parseEaadhaarXml(xml: string) {
  const uidDataMatch = xml.match(/<UidData\b([^>]*)>/i);
  const poiMatch = xml.match(/<Poi\b([^>]*)\/?>/i);
  const poaMatch = xml.match(/<Poa\b([^>]*)\/?>/i);

  const uid = uidDataMatch ? xmlAttr(uidDataMatch[1], "uid") : "";
  const poi = poiMatch ? poiMatch[1] : "";
  const poa = poaMatch ? poaMatch[1] : "";

  const name = xmlAttr(poi, "name");
  const dob = xmlAttr(poi, "dob");
  const gender = xmlAttr(poi, "gender");

  const careOf = xmlAttr(poa, "co");
  const house = xmlAttr(poa, "house");
  const street = xmlAttr(poa, "street");
  const lm = xmlAttr(poa, "lm");
  const loc = xmlAttr(poa, "loc");
  const vtc = xmlAttr(poa, "vtc");
  const dist = xmlAttr(poa, "dist");
  const state = xmlAttr(poa, "state");
  const pinCode = xmlAttr(poa, "pc");
  const address = [house, street, lm, loc, vtc, dist, state, pinCode].filter(Boolean).join(", ");
  const last4 = uid.replace(/\D/g, "").slice(-4);

  return { name, dob, gender, careOf, address, city: dist || vtc, state, pinCode, last4 };
}

function redirectWithError(origin: string, returnTo: string, message: string) {
  const target = new URL(returnTo.startsWith("/") ? returnTo : "/", origin);
  target.searchParams.set("kyc_error", message);
  return NextResponse.redirect(target.toString());
}

/**
 * DigiLocker OAuth 2.0 callback: exchanges authorization code for access token,
 * pulls e-Aadhaar XML, saves verified Aadhaar details, and redirects back to the form.
 */
export async function GET(req: Request) {
  const origin = getPublicOrigin(req);
  const url = new URL(req.url);
  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error") || "";

  if (!state) {
    return redirectWithError(origin, "/", oauthError || "Missing DigiLocker state parameter.");
  }

  await connectToDatabase();
  const session = await KycSession.findOne({ "aadhaar.providerRef": { $regex: state } });
  if (!session) {
    return redirectWithError(origin, "/", "Verification session expired. Please try again.");
  }

  let refData: { state?: string; codeVerifier?: string; returnTo?: string; redirectUri?: string } = {};
  try {
    refData = JSON.parse(session.aadhaar?.providerRef || "{}");
  } catch {
    return redirectWithError(origin, "/", "Invalid verification session state.");
  }

  if (refData.state !== state) {
    return redirectWithError(origin, refData.returnTo || "/", "DigiLocker state mismatch. Please try again.");
  }

  const returnTo = refData.returnTo || "/";
  if (oauthError || !code) {
    const msg = oauthError || "DigiLocker authorization was cancelled.";
    session.aadhaar = { ...plainPath(session, "aadhaar"), providerRef: undefined, error: msg };
    addLog(session, "aadhaar.digilocker-callback", "cancelled", msg);
    session.markModified("aadhaar");
    await session.save();
    return redirectWithError(origin, returnTo, msg);
  }

  try {
    const config = await getKycConfig();
    const clientId = (config.digilockerClientId || config.clientId || "").trim();
    const clientSecret = (config.digilockerClientSecret || "").trim();
    if (!clientId || !clientSecret) {
      throw new Error("DigiLocker Client ID or Client Secret is missing in Settings.");
    }

    const tokenBody = new URLSearchParams({
      code,
      grant_type: "authorization_code",
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: refData.redirectUri || `${origin}/api/kyc/apisetu/digilocker/callback`,
      ...(refData.codeVerifier ? { code_verifier: refData.codeVerifier } : {}),
    });

    const tokenRes = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: tokenBody.toString(),
    });
    const tokenJson: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson?.access_token) {
      throw new Error(tokenJson?.error_description || tokenJson?.error || "Failed to exchange DigiLocker authorization code.");
    }

    const xmlRes = await fetch(EAADHAAR_URL, {
      method: "GET",
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const xmlText = await xmlRes.text();
    if (!xmlRes.ok || !xmlText.includes("<UidData")) {
      throw new Error("Could not fetch e-Aadhaar XML from DigiLocker.");
    }

    // Verify DigiLocker HMAC header if provided
    const hmacHeader = xmlRes.headers.get("hmac");
    if (hmacHeader && clientSecret) {
      const expected = crypto.createHmac("sha256", clientSecret).update(xmlText).digest("base64");
      if (hmacHeader !== expected) {
        console.warn("[KYC] DigiLocker e-Aadhaar HMAC mismatch");
      }
    }

    const details = parseEaadhaarXml(xmlText);
    if (!details.name) {
      throw new Error("Aadhaar name could not be parsed from DigiLocker response.");
    }

    session.aadhaar = {
      ...plainPath(session, "aadhaar"),
      status: "Verified",
      providerRef: undefined,
      last4: details.last4 || session.aadhaar?.last4,
      name: details.name,
      dob: details.dob,
      gender: details.gender,
      address: details.address,
      city: details.city,
      state: details.state,
      pinCode: details.pinCode,
      careOf: details.careOf,
      verifiedAt: new Date(),
      error: "",
    };
    addLog(session, "aadhaar.digilocker-callback", "verified", details.last4 ? `****${details.last4}` : undefined);
    evaluateSession(session, config);
    session.markModified("aadhaar");
    await session.save();

    const okUrl = new URL(returnTo.startsWith("/") ? returnTo : "/", origin);
    okUrl.searchParams.set("kyc", "aadhaar_ok");
    return NextResponse.redirect(okUrl.toString());
  } catch (e: any) {
    const msg = e?.message || "DigiLocker Aadhaar verification failed.";
    session.aadhaar = { ...plainPath(session, "aadhaar"), providerRef: undefined, error: msg };
    addLog(session, "aadhaar.digilocker-callback", "failed", msg);
    session.markModified("aadhaar");
    await session.save();
    return redirectWithError(origin, returnTo, msg);
  }
}
