import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Investor } from "@/lib/models/Investor";
import { Employee } from "@/lib/models/Employee";
import { User } from "@/lib/models/User";
import { verifyAccessToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

function getToken(req: Request): string | null {
  const cookieHeader = req.headers.get("cookie");
  if (cookieHeader) {
    const match = cookieHeader.match(/accessToken=([^;]+)/);
    if (match) return match[1];
  }
  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    if (authHeader.startsWith("Bearer ")) return authHeader.substring(7).trim();
    return authHeader.trim();
  }
  return null;
}

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Find an active employee by their employee code (case-insensitive, exact). */
async function findEmployeeByCode(code: string) {
  const clean = code.trim();
  if (!clean) return null;
  return Employee.findOne({
    employeeCode: { $regex: `^${escapeRegex(clean)}$`, $options: "i" },
    status: { $in: ["Active", "Notice Period"] },
  })
    .select("firstName lastName employeeCode")
    .lean();
}

function authInvestor(req: Request) {
  const token = getToken(req);
  if (!token) return null;
  try {
    return verifyAccessToken(token);
  } catch {
    return null;
  }
}

/** GET ?code=EMP-0001 → check a referral code before saving (returns the employee's name). */
export async function GET(req: Request) {
  try {
    await connectToDatabase();
    if (!authInvestor(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const code = new URL(req.url).searchParams.get("code") || "";
    const emp: any = await findEmployeeByCode(code);
    if (!emp) return NextResponse.json({ success: false, error: "Invalid referral code. Please check the employee code." }, { status: 404 });

    return NextResponse.json({
      success: true,
      data: { employeeCode: emp.employeeCode, name: `${emp.firstName || ""} ${emp.lastName || ""}`.trim() },
    });
  } catch (e) {
    console.error("Referral lookup error:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST { code, investorId? } → a self-registered investor adds an employee referral code.
 * Only allowed while the investment has no referral yet (cannot overwrite an existing one).
 */
export async function POST(req: Request) {
  try {
    await connectToDatabase();
    const payload = authInvestor(req);
    if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const role = String(payload.role || "").toUpperCase();
    if (role !== "INVESTOR") return NextResponse.json({ error: "Only investors can add a referral code here." }, { status: 403 });

    const { code, investorId } = await req.json().catch(() => ({}));
    if (!code || !String(code).trim()) return NextResponse.json({ error: "Referral code is required." }, { status: 400 });

    const user = await User.findById(payload.userId);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    let investor = investorId
      ? await Investor.findOne({ _id: investorId, userId: user._id })
      : await Investor.findOne({ userId: user._id }).sort({ createdAt: -1 });
    if (!investor && !investorId) {
      investor = await Investor.findOne({ email: { $regex: `^${escapeRegex(user.email)}$`, $options: "i" } }).sort({ createdAt: -1 });
    }
    if (!investor) return NextResponse.json({ error: "Investor profile not found" }, { status: 404 });

    if (investor.referralEmployeeId) {
      return NextResponse.json({ error: "A referral code is already linked to this investment." }, { status: 409 });
    }

    const emp: any = await findEmployeeByCode(String(code));
    if (!emp) return NextResponse.json({ error: "Invalid referral code. Please check the employee code." }, { status: 404 });

    const name = `${emp.firstName || ""} ${emp.lastName || ""}`.trim();
    investor.referralEmployeeId = emp._id;
    investor.referralEmployeeName = name;
    investor.set("debentureForm.referralCode", emp.employeeCode);
    await investor.save();

    return NextResponse.json({
      success: true,
      message: `Referral code ${emp.employeeCode} (${name}) added.`,
      data: { referralEmployeeId: emp._id, referralEmployeeName: name, referralCode: emp.employeeCode },
    });
  } catch (e) {
    console.error("Referral save error:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
