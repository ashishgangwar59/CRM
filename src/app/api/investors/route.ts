import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Investor } from "@/lib/models/Investor";
import { User } from "@/lib/models/User";
import { Counter } from "@/lib/models/Counter";
import { Employee } from "@/lib/models/Employee";
import bcrypt from "bcryptjs";
import { verifyAccessToken } from "@/lib/auth";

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

async function getNextInvestorCode() {
  const counter = await Counter.findByIdAndUpdate(
    { _id: "investorCode" },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `INV-${counter.seq.toString().padStart(4, "0")}`;
}

// POST: Admin manually adds investor
export async function POST(req: Request) {
  try {
    await connectToDatabase();
    const token = getToken(req);
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const payload = verifyAccessToken(token);
    const role = (payload.role || "").toUpperCase().replace("_", "");
    if (role !== "KEYADMIN" && role !== "ADMIN" && role !== "MANAGER") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await req.json();
    const { fullName, email, phone, investmentAmount, monthlyGrowthPercentage, status, investmentDate, bondMaturityMonths, bondMaturityDate, nomineeName, nomineeRelation, nomineeAge } = data;

    if (!email || !email.trim()) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }
    if (!fullName || !fullName.trim()) {
      return NextResponse.json({ error: "Full Name is required" }, { status: 400 });
    }
    if (!phone || !phone.trim()) {
      return NextResponse.json({ error: "Phone number is required" }, { status: 400 });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return NextResponse.json({ error: "Email is already registered" }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash("Investor@123", 10);
    const user = await User.create({
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role: "INVESTOR",
      accessibleModules: ["Investor Details", "Profile"],
    });

    let referralEmployeeId = undefined;
    let referralEmployeeName = undefined;
    let referralCode: string | undefined = undefined;
    const creatorUser = await User.findById(payload.userId);
    if (creatorUser) {
      const emp = await Employee.findOne({ email: creatorUser.email });
      if (emp) {
        referralEmployeeId = emp._id;
        referralEmployeeName = `${emp.firstName} ${emp.lastName}`;
        referralCode = emp.employeeCode;
      }
    }

    const investorCode = await getNextInvestorCode();
    const investor = await Investor.create({
      investorCode,
      userId: user._id,
      fullName,
      email: email.toLowerCase().trim(),
      phone,
      investmentAmount: Number(investmentAmount || 0),
      monthlyGrowthPercentage: Number(monthlyGrowthPercentage || 2.5),
      investmentDate: investmentDate || new Date().toISOString().split("T")[0],
      bondMaturityMonths: Number(bondMaturityMonths) || 1,
      bondMaturityDate: bondMaturityDate || undefined,
      status: "Pending",
      kycDocs: {},
      docVerifications: {
        aadhar: "Pending",
        pan: "Pending",
        marksheet10th: "Pending",
        marksheet12th: "Pending",
        graduation: "Pending",
        postGraduation: "Pending",
        bankPassbook: "Pending",
      },
      bondAgreement: { accepted: false },
      nomineeName,
      nomineeRelation,
      nomineeAge,
      referralEmployeeId,
      referralEmployeeName,
      ...(referralCode ? { debentureForm: { referralCode } } : {}),
    });

    return NextResponse.json({ success: true, data: investor }, { status: 201 });
  } catch (error: any) {
    console.error("Admin Create Investor Error:", error);
    if (error.code === 11000) {
      return NextResponse.json({ error: `Duplicate Entry: ${error.message}` }, { status: 400 });
    }
    return NextResponse.json({ error: error.message || "Internal server error" }, { status: 500 });
  }
}
