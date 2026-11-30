import crypto from "crypto";
import { KycConfig, KycProvider, KycUserError } from "../types";

/**
 * Direct Government API Setu adapter (https://apisetu.gov.in) + DigiLocker (MeriPehchaan).
 *
 * - PAN verification: Direct REST call to API Setu Income Tax PAN endpoint
 *   using X-APISETU-CLIENTID and X-APISETU-APIKEY headers + consentArtifact.
 * - Aadhaar verification: Handled via DigiLocker OAuth 2.0 (PKCE) in
 *   /api/kyc/apisetu/digilocker/start and /api/kyc/apisetu/digilocker/callback,
 *   because API Setu does not expose a raw UIDAI Aadhaar OTP API.
 * - Document OCR: Not provided by API Setu (turn off "Require uploaded cards to match (OCR)"
 *   in Settings → Integrations → KYC when using API Setu).
 */

const APISETU_BASE_URL = "https://apisetu.gov.in";
const TIMEOUT_MS = 45_000;

/** Convert DD/MM/YYYY or YYYY-MM-DD to DD-MM-YYYY expected by API Setu. */
function toApiSetuDob(dob?: string): string {
  if (!dob) return "";
  const s = dob.trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
  const dmy = s.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  if (dmy) return `${dmy[1]}-${dmy[2]}-${dmy[3]}`;
  return s;
}

function findValue(obj: any, keys: string[], depth = 0): any {
  if (!obj || typeof obj !== "object" || depth > 6) return undefined;
  for (const key of keys) {
    const v = obj[key];
    if (v !== undefined && v !== null && v !== "" && typeof v !== "object") return v;
  }
  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") {
      const found = findValue(v, keys, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

export function createApiSetuProvider(config: KycConfig): KycProvider {
  if (!config.clientId || !config.apiToken) {
    console.error("[KYC] API Setu is selected but Client ID or API Key is empty (Settings → Integrations → KYC).");
    throw new KycUserError("KYC service is not configured (API Setu Client ID / API Key missing). Please contact support.", 503);
  }

  return {
    name: "apisetu",

    async generateAadhaarOtp() {
      throw new KycUserError("API Setu uses DigiLocker for Aadhaar verification. Please use 'Verify with DigiLocker'.");
    },

    async verifyAadhaarOtp() {
      throw new KycUserError("API Setu uses DigiLocker for Aadhaar verification. Please use 'Verify with DigiLocker'.");
    },

    async verifyPan(panNumber, hints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      const now = new Date();
      const from = new Date(now.getTime() - 60_000).toISOString();
      const to = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
      const txnId = crypto.randomUUID();
      const consentId = crypto.randomUUID();

      const payload = {
        txnId,
        format: "json",
        certificateParameters: {
          panno: panNumber,
          PANFullName: (hints?.expectedName || "").trim(),
          FullName: (hints?.expectedName || "").trim(),
          DOB: toApiSetuDob(hints?.expectedDob),
        },
        consentArtifact: {
          consent: {
            consentId,
            timestamp: now.toISOString(),
            dataConsumer: { id: config.clientId },
            dataProvider: { id: "in.gov.incometax" },
            purpose: { description: "KYC verification of PAN card" },
            user: {
              idType: "pan",
              idNumber: panNumber,
            },
            data: { id: panNumber },
            permission: {
              access: "VIEW",
              dateRange: { from, to },
              frequency: { unit: "YEAR", value: 1, repeats: 0 },
            },
          },
          signature: { signature: Buffer.from(consentId).toString("base64") },
        },
      };

      try {
        const res = await fetch(`${APISETU_BASE_URL}/certificate/v3/incometax/pancard`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-APISETU-CLIENTID": config.clientId!,
            "X-APISETU-APIKEY": config.apiToken,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        let body: any = null;
        const text = await res.text();
        try { body = JSON.parse(text); } catch { /* non-JSON */ }

        if (res.status === 401 || res.status === 403) {
          console.error("[KYC] API Setu auth error:", body || text);
          throw new KycUserError("API Setu authentication failed. Please check Client ID and API Key in Settings.", 503);
        }
        if (res.status === 404 || res.status === 400) {
          const msg = body?.errorDescription || body?.message || body?.error || "";
          console.warn("[KYC] API Setu PAN verification failed:", res.status, msg);
          return { valid: false };
        }
        if (!res.ok) {
          console.warn("[KYC] API Setu PAN HTTP error:", res.status, body || text);
          throw new KycUserError("Government PAN verification service is temporarily unavailable. Please try again later.", 503);
        }

        const returnedName = findValue(body, ["FullName", "PANFullName", "full_name", "name", "Name"]);
        const returnedDob = findValue(body, ["DOB", "dob", "date_of_birth"]);
        const linked = findValue(body, ["aadhaar_linked", "is_aadhaar_linked", "AadhaarLinked"]);

        return {
          valid: true,
          name: String(returnedName || hints?.expectedName || "").trim(),
          dob: returnedDob ? String(returnedDob) : hints?.expectedDob,
          aadhaarLinked: typeof linked === "boolean" ? linked : null,
        };
      } catch (e: any) {
        if (e instanceof KycUserError) throw e;
        if (e?.name === "AbortError") {
          throw new KycUserError("API Setu verification timed out. Please try again.", 504);
        }
        console.error("[KYC] API Setu network error:", e);
        throw new KycUserError("Could not reach API Setu. Please try again later.", 503);
      } finally {
        clearTimeout(timer);
      }
    },

    async ocrDocument() {
      throw new KycUserError(
        "API Setu does not support image OCR. Disable 'Require uploaded Aadhaar & PAN cards to match (OCR)' in Settings → Integrations → KYC."
      );
    },
  };
}
