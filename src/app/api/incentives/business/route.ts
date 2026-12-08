import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { verifyAccessToken } from "@/lib/auth";
import { User } from "@/lib/models/User";
import { Team } from "@/lib/models/Team";
import { Employee } from "@/lib/models/Employee";
import { getCompanyBusinessByMonth, getEmployeeBusinessSummary } from "@/lib/incentiveBusiness";

/**
 * GET /api/incentives/business?monthYear=YYYY-MM[&employeeId=...]
 * Per-employee Total Business for the month and the incentive it earns.
 * Admins see everyone plus company business for the 12 months ending at monthYear;
 * team owners see themselves and their team members.
 */
export async function GET(req: NextRequest) {
  try {
    await connectToDatabase();
    const token = req.headers.get("cookie")?.match(/accessToken=([^;]+)/)?.[1];
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const payload = verifyAccessToken(token);
    const userId = payload.userId;
    const role = (payload.role || "").toUpperCase().replace(/_/g, "");

    const searchParams = req.nextUrl.searchParams;
    const now = new Date();
    const monthYear = searchParams.get("monthYear") || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const employeeId = searchParams.get("employeeId");

    let allowedIds: string[] | undefined;
    if (role !== "ADMIN" && role !== "KEYADMIN") {
      const myTeams = await Team.find({ owner: userId }).select("members");
      if (myTeams.length === 0) return NextResponse.json({ error: "Unauthorized" }, { status: 403 });

      const userIds = [userId, ...myTeams.flatMap(t => (t.members || []).map((m: any) => m.toString()))];
      const users = await User.find({ _id: { $in: userIds } }).select("email");
      const emails = users.map(u => (u as any).email).filter(Boolean);
      const employees = await Employee.find({ email: { $in: emails } }).select("_id");
      allowedIds = employees.map(e => e._id.toString());
    }

    let ids = allowedIds;
    if (employeeId) {
      if (allowedIds && !allowedIds.includes(employeeId)) {
        return NextResponse.json({ error: "Unauthorized to view this employee" }, { status: 403 });
      }
      ids = [employeeId];
    }

    const rows = await getEmployeeBusinessSummary(monthYear, ids);

    let companyMonths = null;
    if (!allowedIds) {
      const [y, m] = monthYear.split("-").map(Number);
      const from = new Date(Date.UTC(y, m - 12, 1));
      const fromMonth = `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, "0")}`;
      companyMonths = await getCompanyBusinessByMonth(fromMonth, monthYear);
    }
    return NextResponse.json({ monthYear, rows, companyMonths });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
