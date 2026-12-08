import { Employee } from "@/lib/models/Employee";
import { Team } from "@/lib/models/Team";
import { User } from "@/lib/models/User";
import { Investor } from "@/lib/models/Investor";
import { IncentiveConfiguration } from "@/lib/models/IncentiveConfiguration";

/**
 * Business = Verified investors' "Invest RS Amount", counted in the month of the
 * Investment Date (falls back to the verification date), credited to the referring employee.
 * Shared by the payroll engine and Incentive Management so both show the same numbers.
 */

const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Employee IDs (as strings) of all members of the teams owned by this employee. */
export async function getOwnedTeamMemberEmployeeIds(employee: any): Promise<{ isOwner: boolean; memberEmployeeIds: string[] }> {
  if (!employee?.email) return { isOwner: false, memberEmployeeIds: [] };

  // Team.owner / Team.members reference User documents; Employees are linked to Users by email.
  const ownerUser = await User.findOne({ email: new RegExp(`^${escapeRegex(employee.email.trim())}$`, "i") }).select("_id");
  if (!ownerUser) return { isOwner: false, memberEmployeeIds: [] };

  const teams = await Team.find({ owner: ownerUser._id }).select("members");
  if (teams.length === 0) return { isOwner: false, memberEmployeeIds: [] };

  const memberUserIds = new Set<string>();
  teams.forEach(t => (t.members || []).forEach((m: any) => memberUserIds.add(m.toString())));
  memberUserIds.delete(ownerUser._id.toString()); // owner's own business is covered by personal incentive
  if (memberUserIds.size === 0) return { isOwner: true, memberEmployeeIds: [] };

  const memberUsers = await User.find({ _id: { $in: Array.from(memberUserIds) } }).select("email");
  const emails = memberUsers.map(u => (u as any).email).filter(Boolean);
  if (emails.length === 0) return { isOwner: true, memberEmployeeIds: [] };

  const memberEmployees = await Employee.find({
    $or: emails.map(e => ({ email: new RegExp(`^${escapeRegex(String(e).trim())}$`, "i") })),
  }).select("_id");
  const memberEmployeeIds = memberEmployees
    .map(e => e._id.toString())
    .filter(id => id !== employee._id.toString());

  return { isOwner: true, memberEmployeeIds };
}

/** "YYYY-MM" month an investor's business belongs to: Investment Date, else verified date, else created date (IST). */
function investorMonthKey(inv: any): string | null {
  const d = String(inv.investmentDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 7);
  const fallback = inv.verifiedAt || inv.createdAt;
  if (!fallback) return null;
  const ist = new Date(new Date(fallback).getTime() + 330 * 60 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}`;
}

export interface VerifiedInvestment {
  investorId: string;
  monthKey: string;
  amount: number;
  referrerEmployeeId: string | null; // null = Direct / Self
}

/** All Verified investors with their business month, amount and referring employee. */
export async function loadVerifiedInvestments(): Promise<VerifiedInvestment[]> {
  const [investors, employees] = await Promise.all([
    Investor.find({ status: "Verified" })
      .select("_id investmentAmount investmentDate verifiedAt createdAt referralEmployeeId debentureForm.referralCode")
      .lean(),
    Employee.find({}).select("_id employeeCode").lean(),
  ]);
  const empIdByCode = new Map<string, string>();
  employees.forEach((e: any) => {
    if (e.employeeCode) empIdByCode.set(String(e.employeeCode).trim().toUpperCase(), e._id.toString());
  });

  const rows: VerifiedInvestment[] = [];
  investors.forEach((inv: any) => {
    const monthKey = investorMonthKey(inv);
    if (!monthKey) return;
    const byId = inv.referralEmployeeId?.toString();
    const byCode = inv.debentureForm?.referralCode
      ? empIdByCode.get(String(inv.debentureForm.referralCode).trim().toUpperCase())
      : undefined;
    rows.push({
      investorId: inv._id.toString(),
      monthKey,
      amount: Number(inv.investmentAmount) || 0,
      referrerEmployeeId: byId || byCode || null,
    });
  });
  return rows;
}

/** Business per employee (Verified investors they referred) for one month. */
export async function getBusinessByEmployeeForMonth(monthYear: string): Promise<Map<string, number>> {
  const key = String(monthYear || "").slice(0, 7);
  const map = new Map<string, number>();
  (await loadVerifiedInvestments()).forEach(v => {
    if (v.monthKey !== key || !v.referrerEmployeeId) return;
    map.set(v.referrerEmployeeId, (map.get(v.referrerEmployeeId) || 0) + v.amount);
  });
  return map;
}

/** Total business of the given employees for the month. */
export async function getReferredBusinessForMonth(employeeIds: string[], monthYear: string): Promise<number> {
  if (employeeIds.length === 0) return 0;
  const map = await getBusinessByEmployeeForMonth(monthYear);
  return employeeIds.reduce((sum, id) => sum + (map.get(id) || 0), 0);
}

export interface CompanyMonthBusiness {
  monthYear: string;
  totalBusiness: number;
  investorCount: number;
  employeeBusiness: number; // referred by an employee
  directBusiness: number;   // Direct / Self
}

/** Company business month-wise for every month from `fromMonth` to `toMonth` (inclusive, "YYYY-MM"). */
export async function getCompanyBusinessByMonth(fromMonth: string, toMonth: string): Promise<CompanyMonthBusiness[]> {
  const months: string[] = [];
  let [y, m] = fromMonth.split("-").map(Number);
  const [ty, tm] = toMonth.split("-").map(Number);
  while ((y < ty || (y === ty && m <= tm)) && months.length < 240) {
    months.push(`${y}-${String(m).padStart(2, "0")}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  const byMonth = new Map<string, CompanyMonthBusiness>(months.map(k => [k, {
    monthYear: k, totalBusiness: 0, investorCount: 0, employeeBusiness: 0, directBusiness: 0,
  }]));
  (await loadVerifiedInvestments()).forEach(v => {
    const row = byMonth.get(v.monthKey);
    if (!row) return;
    row.totalBusiness += v.amount;
    row.investorCount += 1;
    if (v.referrerEmployeeId) row.employeeBusiness += v.amount;
    else row.directBusiness += v.amount;
  });
  return months.map(k => byMonth.get(k)!);
}

/** [start, end) of a "YYYY-MM" month in UTC, or null when invalid. */
export function getMonthRange(monthYear: string): { start: Date; end: Date } | null {
  const match = /^(\d{4})-(\d{2})/.exec(monthYear || "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { start: new Date(Date.UTC(year, month - 1, 1)), end: new Date(Date.UTC(year, month, 1)) };
}

export interface EmployeeBusinessRow {
  employeeId: string;
  name: string;
  employeeCode: string;
  designation: string;
  personalBusiness: number;
  personalRule: { source: string; incentiveType: string; value: number } | null;
  personalIncentive: number;
  isTeamOwner: boolean;
  teamMemberCount: number;
  teamBusiness: number;
  teamRule: { source: string; incentiveType: string; value: number } | null;
  teamIncentive: number;
  totalBusiness: number;
  totalIncentive: number;
}

/**
 * Per-employee Total Business for the month and the rule-based incentive it earns,
 * following the same hierarchy as the payroll engine:
 *  - Personal: Employee rule -> Designation rule -> Default rule, applied to own business.
 *  - Team owner: owner-specific TeamOwner rule -> general TeamOwner rule, applied to team members' business.
 * Fixed incentives from the salary structure and manual ad-hoc amounts are not included here.
 */
export async function getEmployeeBusinessSummary(monthYear: string, onlyEmployeeIds?: string[]): Promise<EmployeeBusinessRow[]> {
  if (!getMonthRange(monthYear)) throw new Error("Invalid month. Use YYYY-MM.");

  const employeeQuery: any = { status: { $in: ["Active", "Notice Period"] } };
  if (onlyEmployeeIds) employeeQuery._id = { $in: onlyEmployeeIds };
  const employees = await Employee.find(employeeQuery)
    .select("_id firstName lastName employeeCode designation email")
    .sort({ firstName: 1 })
    .lean();

  // All employees (any status) for email lookups (Team users -> employees).
  const allEmployees = await Employee.find({}).select("_id email").lean();
  const empIdByEmail = new Map<string, string>();
  allEmployees.forEach((e: any) => {
    if (e.email) empIdByEmail.set(String(e.email).trim().toLowerCase(), e._id.toString());
  });

  // 1. Business per employee = Verified investors they referred, in this month.
  const businessByEmployee = await getBusinessByEmployeeForMonth(monthYear);

  // 2. Teams: owner/member are Users, linked to Employees by email.
  const [teams, users] = await Promise.all([
    Team.find({}).select("owner members").lean(),
    User.find({}).select("_id email").lean(),
  ]);
  const empIdByUserId = new Map<string, string>();
  users.forEach((u: any) => {
    const empId = u.email ? empIdByEmail.get(String(u.email).trim().toLowerCase()) : undefined;
    if (empId) empIdByUserId.set(u._id.toString(), empId);
  });

  const teamMembersByOwner = new Map<string, Set<string>>();
  teams.forEach((t: any) => {
    const ownerEmpId = empIdByUserId.get(t.owner?.toString());
    if (!ownerEmpId) return;
    const set = teamMembersByOwner.get(ownerEmpId) || new Set<string>();
    (t.members || []).forEach((m: any) => {
      const memberEmpId = empIdByUserId.get(m.toString());
      if (memberEmpId && memberEmpId !== ownerEmpId) set.add(memberEmpId);
    });
    teamMembersByOwner.set(ownerEmpId, set);
  });

  // 3. Active rules (newest first, so the latest rule wins).
  const rules = await IncentiveConfiguration.find({ isActive: true }).sort({ createdAt: -1 }).lean();
  const employeeRule = new Map<string, any>();
  const ownerRule = new Map<string, any>();
  const designationRule = new Map<string, any>();
  let defaultRule: any = null;
  let globalOwnerRule: any = null;
  rules.forEach((r: any) => {
    const tid = r.targetId?.toString();
    if (r.targetType === "Employee" && tid && !employeeRule.has(tid)) employeeRule.set(tid, r);
    else if (r.targetType === "TeamOwner" && tid && !ownerRule.has(tid)) ownerRule.set(tid, r);
    else if (r.targetType === "TeamOwner" && !tid && !globalOwnerRule) globalOwnerRule = r;
    else if (r.targetType === "Designation" && r.designationName && !designationRule.has(r.designationName)) designationRule.set(r.designationName, r);
    else if (r.targetType === "Default" && !defaultRule) defaultRule = r;
  });

  const applyRule = (rule: any, business: number) => {
    if (!rule) return 0;
    return rule.incentiveType === "Percentage" ? (business * (Number(rule.value) || 0)) / 100 : Number(rule.value) || 0;
  };
  const describe = (rule: any, source: string) =>
    rule ? { source, incentiveType: rule.incentiveType, value: Number(rule.value) || 0 } : null;

  // 4. Build rows.
  return employees.map((e: any) => {
    const id = e._id.toString();
    const personalBusiness = businessByEmployee.get(id) || 0;

    let pRule: any = employeeRule.get(id);
    let pSource = "Employee";
    if (!pRule && e.designation) { pRule = designationRule.get(e.designation); pSource = "Designation"; }
    if (!pRule) { pRule = defaultRule; pSource = "Default"; }

    const members = teamMembersByOwner.get(id);
    const isTeamOwner = !!members;
    let teamBusiness = 0;
    let tRule: any = null;
    let tSource = "";
    if (isTeamOwner) {
      members!.forEach(m => { teamBusiness += businessByEmployee.get(m) || 0; });
      tRule = ownerRule.get(id);
      tSource = "Owner Override";
      if (!tRule) { tRule = globalOwnerRule; tSource = "All Team Owners"; }
    }

    const personalIncentive = Math.round(applyRule(pRule, personalBusiness));
    const teamIncentive = Math.round(applyRule(tRule, teamBusiness));

    return {
      employeeId: id,
      name: `${e.firstName || ""} ${e.lastName || ""}`.trim(),
      employeeCode: e.employeeCode || "",
      designation: e.designation || "",
      personalBusiness,
      personalRule: describe(pRule, pSource),
      personalIncentive,
      isTeamOwner,
      teamMemberCount: members?.size || 0,
      teamBusiness,
      teamRule: describe(tRule, tSource),
      teamIncentive,
      totalBusiness: personalBusiness + teamBusiness,
      totalIncentive: personalIncentive + teamIncentive,
    };
  });
}
