"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Award, Plus, Trash2, TrendingUp } from "lucide-react";

const formatINR = (n: number) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;

export default function IncentiveManagementPage() {
  const [incentives, setIncentives] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<any[]>([]);

  // Form State
  const [targetType, setTargetType] = useState("Employee");
  const [targetId, setTargetId] = useState("");
  const [designationName, setDesignationName] = useState("");
  const [incentiveType, setIncentiveType] = useState("Percentage");
  const [value, setValue] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Total Business per employee for the selected month
  const [monthYear, setMonthYear] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [businessRows, setBusinessRows] = useState<any[]>([]);
  const [businessLoading, setBusinessLoading] = useState(true);
  const [businessSearch, setBusinessSearch] = useState("");
  const [businessPage, setBusinessPage] = useState(1);
  const [businessPageSize, setBusinessPageSize] = useState(10);
  const [companyMonths, setCompanyMonths] = useState<any[] | null>(null);

  useEffect(() => {
    fetchIncentives();
    fetchEmployees();
  }, []);

  useEffect(() => {
    fetchBusiness();
  }, [monthYear]);

  const fetchBusiness = async () => {
    setBusinessLoading(true);
    try {
      const res = await fetch(`/api/incentives/business?monthYear=${monthYear}`);
      const data = await res.json();
      setBusinessRows(Array.isArray(data?.rows) ? data.rows : []);
      setCompanyMonths(Array.isArray(data?.companyMonths) ? data.companyMonths : null);
    } catch (e) {
      console.error(e);
      setBusinessRows([]);
    } finally {
      setBusinessLoading(false);
    }
  };

  const businessById = useMemo(() => {
    const map = new Map<string, any>();
    businessRows.forEach(r => map.set(r.employeeId, r));
    return map;
  }, [businessRows]);

  const filteredBusinessRows = useMemo(() => {
    const q = businessSearch.trim().toLowerCase();
    if (!q) return businessRows;
    return businessRows.filter(r =>
      r.name.toLowerCase().includes(q) ||
      r.employeeCode.toLowerCase().includes(q) ||
      (r.designation || "").toLowerCase().includes(q)
    );
  }, [businessRows, businessSearch]);

  // Back to page 1 when the month, search or page size changes.
  useEffect(() => { setBusinessPage(1); }, [monthYear, businessSearch, businessPageSize]);

  const businessTotalPages = Math.max(1, Math.ceil(filteredBusinessRows.length / businessPageSize));
  const currentBusinessPage = Math.min(businessPage, businessTotalPages);
  const pagedBusinessRows = useMemo(
    () => filteredBusinessRows.slice((currentBusinessPage - 1) * businessPageSize, currentBusinessPage * businessPageSize),
    [filteredBusinessRows, currentBusinessPage, businessPageSize]
  );

  const businessTotals = useMemo(() => filteredBusinessRows.reduce((t, r) => ({
    personalBusiness: t.personalBusiness + r.personalBusiness,
    personalIncentive: t.personalIncentive + r.personalIncentive,
    teamBusiness: t.teamBusiness + r.teamBusiness,
    teamIncentive: t.teamIncentive + r.teamIncentive,
    totalIncentive: t.totalIncentive + r.totalIncentive,
  }), { personalBusiness: 0, personalIncentive: 0, teamBusiness: 0, teamIncentive: 0, totalIncentive: 0 }), [filteredBusinessRows]);

  /** Business a rule applies to: own business for Employee rules, team business for Team Owner rules. */
  const ruleBusiness = (type: string, empId?: string) => {
    const row = empId ? businessById.get(empId) : undefined;
    if (!row) return null;
    return type === "TeamOwner" ? row.teamBusiness : row.personalBusiness;
  };
  const calcIncentive = (incType: string, val: number, business: number) =>
    incType === "Percentage" ? Math.round((business * (Number(val) || 0)) / 100) : Number(val) || 0;

  const selectedRow = targetId ? businessById.get(targetId) : undefined;
  const previewBusiness = (targetType === "Employee" || targetType === "TeamOwner") && targetId
    ? ruleBusiness(targetType, targetId)
    : null;

  const fetchIncentives = async () => {
    try {
      const res = await fetch(`/api/incentives`);
      const data = await res.json();
      setIncentives(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchEmployees = async () => {
    try {
      const res = await fetch("/api/employees?limit=100000");
      const data = await res.json();
      if (data.success) {
        setEmployees(data.data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = {
        targetType,
        targetId: targetType === "Employee" || targetType === "TeamOwner" ? targetId : undefined,
        designationName: targetType === "Designation" ? designationName : undefined,
        incentiveType,
        value: Number(value),
        effectiveDate
      };

      const res = await fetch("/api/incentives", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        setIsDialogOpen(false);
        fetchIncentives();
        fetchBusiness();
      } else {
        const err = await res.json();
        alert("Error: " + err.error);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to remove this incentive rule?")) return;
    setIsSubmitting(true);
    try {
      await fetch(`/api/incentives/${id}`, { method: "DELETE" });
      fetchIncentives();
      fetchBusiness();
    } catch (e) {
      console.error(e);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-6 w-full space-y-6">
      {isSubmitting && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-white font-medium">Processing...</p>
        </div>
      )}
      <div className="flex justify-between items-center bg-gradient-to-r from-[#061d31] to-[#092b49] p-8 rounded-2xl shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10">
          <Award size={120} />
        </div>
        <div className="z-10 text-white">
          <h1 className="text-4xl font-bold mb-2">Incentive Management</h1>
          <p className="text-zinc-300">Configure hierarchical rules for personal and team incentives.</p>
        </div>

        <Button size="lg" onClick={() => setIsDialogOpen(true)} className="z-10 bg-[#bd922d] hover:bg-[#e2bd59] text-white font-bold shadow-xl shadow-[#bd922d]/20 transition-all hover:scale-105">
          <Plus className="mr-2 h-5 w-5" /> Add Incentive Rule
        </Button>
      </div>

      {isDialogOpen && (
        <div className="fixed inset-0 bg-black/60 z-50 flex justify-center items-center backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-950 p-6 rounded-2xl shadow-2xl w-full max-w-lg relative border border-zinc-200 dark:border-zinc-800">
            <button onClick={() => setIsDialogOpen(false)} className="absolute top-4 right-4 text-zinc-500 hover:text-black dark:hover:text-white">✕</button>
            <h2 className="text-xl font-bold mb-4 dark:text-white">Configure New Incentive Rule</h2>

            <form onSubmit={handleSubmit} className="space-y-4 pt-2">
              <div className="space-y-2">
                <label className="text-sm font-semibold">Target Level</label>
                <select
                  className="w-full p-2.5 border rounded-lg dark:bg-zinc-900 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-[#bd922d]"
                  value={targetType}
                  onChange={(e) => setTargetType(e.target.value)}
                >
                  <option value="Employee">Specific Employee</option>
                  <option value="TeamOwner">Team Owner</option>
                  <option value="Designation">By Designation</option>
                  <option value="Default">System Default</option>
                </select>
              </div>

              {(targetType === "Employee" || targetType === "TeamOwner") && (
                <div className="space-y-2">
                  <label className="text-sm font-semibold">Select Employee {targetType === "TeamOwner" && "(Optional - Leave empty for ALL Team Owners)"}</label>
                  <select
                    className="w-full p-2.5 border rounded-lg dark:bg-zinc-900 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-[#bd922d]"
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                  >
                    <option value="">Select an Employee...</option>
                    {employees.map(emp => (
                      <option key={emp._id} value={emp._id}>{emp.firstName} {emp.lastName} ({emp.employeeCode})</option>
                    ))}
                  </select>
                </div>
              )}

              {targetType === "Designation" && (
                <div className="space-y-2">
                  <label className="text-sm font-semibold">Designation Title</label>
                  <Input
                    placeholder="e.g., Senior Executive"
                    value={designationName}
                    onChange={e => setDesignationName(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-semibold">Incentive Type</label>
                  <select
                    className="w-full p-2.5 border rounded-lg dark:bg-zinc-900 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-[#bd922d]"
                    value={incentiveType}
                    onChange={(e) => setIncentiveType(e.target.value)}
                  >
                    <option value="Percentage">Percentage (%)</option>
                    <option value="Fixed">Fixed Amount (₹)</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold">Value</label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder={incentiveType === "Percentage" ? "1.5" : "5000"}
                    value={value}
                    onChange={e => setValue(e.target.value)}
                    required
                  />
                </div>
              </div>

              {(targetType === "Employee" || targetType === "TeamOwner") && targetId && (
                <div className="rounded-xl border border-[#bd922d]/40 bg-[#bd922d]/5 p-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold flex items-center gap-1.5">
                      <TrendingUp className="w-4 h-4 text-[#bd922d]" />
                      {targetType === "TeamOwner" ? "Team Total Business" : "Total Business"}
                    </span>
                    <input
                      type="month"
                      value={monthYear}
                      onChange={e => e.target.value && setMonthYear(e.target.value)}
                      className="px-2 py-1 border rounded-md text-xs dark:bg-zinc-900 dark:border-zinc-700"
                    />
                  </div>
                  {businessLoading ? (
                    <p className="text-zinc-500">Calculating business...</p>
                  ) : previewBusiness === null ? (
                    <p className="text-zinc-500">No business data for this employee.</p>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">
                          {targetType === "TeamOwner"
                            ? `Business of ${selectedRow?.teamMemberCount || 0} team member(s)`
                            : "Own business (verified investors)"}
                        </span>
                        <span className="font-bold">{formatINR(previewBusiness)}</span>
                      </div>
                      {targetType === "TeamOwner" && selectedRow && !selectedRow.isTeamOwner && (
                        <p className="text-red-500 text-xs">This employee does not own any team, so no team incentive will be paid.</p>
                      )}
                      <div className="flex justify-between border-t pt-2 dark:border-zinc-700">
                        <span className="text-zinc-500">
                          Incentive {incentiveType === "Percentage" ? `(${value || 0}% of business)` : "(fixed)"}
                        </span>
                        <span className="font-bold text-[#bd922d] text-base">
                          {formatINR(calcIncentive(incentiveType, Number(value), previewBusiness))}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <label className="text-sm font-semibold">Effective Date</label>
                <Input
                  type="date"
                  value={effectiveDate}
                  onChange={e => setEffectiveDate(e.target.value)}
                  required
                />
              </div>

              <div className="pt-4 flex justify-end">
                <Button type="submit" className="bg-[#bd922d] hover:bg-[#e2bd59] text-white font-bold w-full">
                  Save Rule
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Card className="shadow-lg border-zinc-200 dark:border-zinc-800">
        <CardHeader>
          <CardTitle className="text-xl text-[#092b49] dark:text-zinc-100 flex items-center">
            Active Incentive Configuration Hierarchy
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-xl border dark:border-zinc-800 overflow-hidden">
            <Table>
              <TableHeader className="bg-zinc-50 dark:bg-zinc-900/50">
                <TableRow>
                  <TableHead className="font-bold">Target Level</TableHead>
                  <TableHead className="font-bold">Specific Entity</TableHead>
                  <TableHead className="font-bold">Incentive Applied</TableHead>
                  <TableHead className="font-bold text-right">Total Business ({monthYear})</TableHead>
                  <TableHead className="font-bold text-right">Calculated Incentive</TableHead>
                  <TableHead className="font-bold">Effective Date</TableHead>
                  <TableHead className="font-bold">Status</TableHead>
                  <TableHead className="font-bold text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-12">
                      <div className="flex items-center justify-center gap-3 text-zinc-500">
                        <div className="w-6 h-6 border-2 border-[#092b49] border-t-transparent rounded-full animate-spin"></div>
                        Loading Incentives...
                      </div>
                    </TableCell>
                  </TableRow>
                ) : incentives.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="text-center py-10 text-zinc-500">No incentive rules configured yet.</TableCell></TableRow>
                ) : (
                  incentives.map((rule) => (
                    <TableRow key={rule._id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50">
                      <TableCell className="dark:text-zinc-100">
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full ${rule.targetType === 'Employee' ? 'bg-[#092b49] text-white' : rule.targetType === 'TeamOwner' ? 'bg-[#bd922d] text-white' : 'bg-gray-200 text-gray-800 dark:bg-zinc-800 dark:text-zinc-200'}`}>
                          {rule.targetType}
                        </span>
                      </TableCell>
                      <TableCell className="font-medium dark:text-zinc-100">
                        {rule.targetType === "Employee" && rule.targetId
                          ? `${rule.targetId.firstName} ${rule.targetId.lastName} (${rule.targetId.employeeCode})`
                          : rule.targetType === "TeamOwner" && rule.targetId
                            ? `${rule.targetId.firstName} ${rule.targetId.lastName} (Owner Override)`
                            : rule.targetType === "Designation"
                              ? rule.designationName
                              : "All / Global Default"}
                      </TableCell>
                      <TableCell className="dark:text-zinc-100">
                        <div className="text-lg font-bold text-[#bd922d]">
                          {rule.incentiveType === "Percentage" ? `${rule.value}%` : `₹${rule.value.toLocaleString()}`}
                        </div>
                      </TableCell>
                      {(() => {
                        const empId = rule.targetId?._id || rule.targetId;
                        const business = (rule.targetType === "Employee" || rule.targetType === "TeamOwner") && empId
                          ? ruleBusiness(rule.targetType, String(empId))
                          : null;
                        if (business === null) {
                          return (
                            <>
                              <TableCell className="text-right text-xs text-zinc-500">Per employee (see below)</TableCell>
                              <TableCell className="text-right text-xs text-zinc-500">—</TableCell>
                            </>
                          );
                        }
                        return (
                          <>
                            <TableCell className="text-right font-medium dark:text-zinc-100">{formatINR(business)}</TableCell>
                            <TableCell className="text-right font-bold text-[#bd922d]">
                              {rule.isActive ? formatINR(calcIncentive(rule.incentiveType, rule.value, business)) : "—"}
                            </TableCell>
                          </>
                        );
                      })()}
                      <TableCell className="dark:text-zinc-100">{new Date(rule.effectiveDate).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <span className={`px-2 py-1 text-xs font-semibold rounded-full border ${rule.isActive ? "border-green-500 text-green-500 bg-green-50 dark:bg-green-950/30" : "border-red-500 text-red-500 bg-red-50 dark:bg-red-950/30"}`}>
                          {rule.isActive ? "Active" : "Inactive"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" onClick={() => handleDelete(rule._id)} className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {companyMonths && (() => {
        const current = companyMonths[companyMonths.length - 1];
        const yearTotal = companyMonths.reduce((t, r) => t + r.totalBusiness, 0);
        const maxMonth = Math.max(1, ...companyMonths.map(r => r.totalBusiness));
        const monthLabel = (k: string) => {
          const [y, m] = k.split("-").map(Number);
          return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
        };
        return (
          <Card className="shadow-lg border-zinc-200 dark:border-zinc-800">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-xl text-[#092b49] dark:text-zinc-100 flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-[#bd922d]" /> Company Business (Month-wise)
                  </CardTitle>
                  <p className="text-xs text-zinc-500 mt-1">Verified investors&apos; Invest RS Amount, by month of Investment Date. Last 12 months up to the selected month.</p>
                </div>
                <input
                  type="month"
                  value={monthYear}
                  onChange={e => e.target.value && setMonthYear(e.target.value)}
                  className="h-10 px-3 border rounded-md text-sm dark:bg-zinc-900 dark:border-zinc-700"
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl border dark:border-zinc-800 p-4">
                  <div className="text-xs text-zinc-500">Company Business · {monthLabel(current.monthYear)}</div>
                  <div className="text-2xl font-bold text-[#092b49] dark:text-zinc-100">{formatINR(current.totalBusiness)}</div>
                  <div className="text-xs text-zinc-500">{current.investorCount} verified investor(s)</div>
                </div>
                <div className="rounded-xl border dark:border-zinc-800 p-4">
                  <div className="text-xs text-zinc-500">By Employees (referred)</div>
                  <div className="text-2xl font-bold text-[#bd922d]">{formatINR(current.employeeBusiness)}</div>
                </div>
                <div className="rounded-xl border dark:border-zinc-800 p-4">
                  <div className="text-xs text-zinc-500">Direct / Self</div>
                  <div className="text-2xl font-bold dark:text-zinc-100">{formatINR(current.directBusiness)}</div>
                </div>
                <div className="rounded-xl border dark:border-zinc-800 p-4">
                  <div className="text-xs text-zinc-500">Last 12 Months Total</div>
                  <div className="text-2xl font-bold dark:text-zinc-100">{formatINR(yearTotal)}</div>
                </div>
              </div>
              <div className="rounded-xl border dark:border-zinc-800 overflow-x-auto">
                <Table>
                  <TableHeader className="bg-zinc-50 dark:bg-zinc-900/50">
                    <TableRow>
                      <TableHead className="font-bold">Month</TableHead>
                      <TableHead className="font-bold text-right">Investors</TableHead>
                      <TableHead className="font-bold text-right">By Employees</TableHead>
                      <TableHead className="font-bold text-right">Direct / Self</TableHead>
                      <TableHead className="font-bold text-right">Company Business</TableHead>
                      <TableHead className="font-bold w-[30%]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...companyMonths].reverse().map(r => (
                      <TableRow
                        key={r.monthYear}
                        onClick={() => setMonthYear(r.monthYear)}
                        className={`cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900/50 ${r.monthYear === monthYear ? "bg-[#bd922d]/10" : ""}`}
                        title="Show employee business for this month"
                      >
                        <TableCell className="font-medium dark:text-zinc-100">{monthLabel(r.monthYear)}</TableCell>
                        <TableCell className="text-right dark:text-zinc-100">{r.investorCount}</TableCell>
                        <TableCell className="text-right dark:text-zinc-100">{formatINR(r.employeeBusiness)}</TableCell>
                        <TableCell className="text-right dark:text-zinc-100">{formatINR(r.directBusiness)}</TableCell>
                        <TableCell className="text-right font-bold text-[#092b49] dark:text-zinc-100">{formatINR(r.totalBusiness)}</TableCell>
                        <TableCell>
                          <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                            <div className="h-full bg-[#bd922d]" style={{ width: `${(r.totalBusiness / maxMonth) * 100}%` }} />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-zinc-50 dark:bg-zinc-900/50 font-bold">
                      <TableCell className="dark:text-zinc-100">Total</TableCell>
                      <TableCell className="text-right dark:text-zinc-100">{companyMonths.reduce((t, r) => t + r.investorCount, 0)}</TableCell>
                      <TableCell className="text-right dark:text-zinc-100">{formatINR(companyMonths.reduce((t, r) => t + r.employeeBusiness, 0))}</TableCell>
                      <TableCell className="text-right dark:text-zinc-100">{formatINR(companyMonths.reduce((t, r) => t + r.directBusiness, 0))}</TableCell>
                      <TableCell className="text-right text-[#bd922d]">{formatINR(yearTotal)}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        );
      })()}

      <Card className="shadow-lg border-zinc-200 dark:border-zinc-800">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-xl text-[#092b49] dark:text-zinc-100 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-[#bd922d]" /> Employee Total Business &amp; Incentive
              </CardTitle>
              <p className="text-xs text-zinc-500 mt-1">
                Business = Invest RS Amount of <strong>Verified</strong> investors referred by the employee, in the month of the Investment Date. Team business = business of the owner&apos;s team members.
                Incentive is calculated from the active rules above (salary-structure fixed incentives are added at payroll).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Input
                placeholder="Search employee..."
                value={businessSearch}
                onChange={e => setBusinessSearch(e.target.value)}
                className="w-48"
              />
              <input
                type="month"
                value={monthYear}
                onChange={e => e.target.value && setMonthYear(e.target.value)}
                className="h-10 px-3 border rounded-md text-sm dark:bg-zinc-900 dark:border-zinc-700"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-xl border dark:border-zinc-800 overflow-x-auto">
            <Table>
              <TableHeader className="bg-zinc-50 dark:bg-zinc-900/50">
                <TableRow>
                  <TableHead className="font-bold">Employee</TableHead>
                  <TableHead className="font-bold text-right">Own Business</TableHead>
                  <TableHead className="font-bold">Personal Rule</TableHead>
                  <TableHead className="font-bold text-right">Personal Incentive</TableHead>
                  <TableHead className="font-bold text-right">Team Business</TableHead>
                  <TableHead className="font-bold">Team Owner Rule</TableHead>
                  <TableHead className="font-bold text-right">Team Incentive</TableHead>
                  <TableHead className="font-bold text-right">Total Incentive</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {businessLoading ? (
                  <TableRow><TableCell colSpan={8} className="text-center py-10 text-zinc-500">Calculating business...</TableCell></TableRow>
                ) : filteredBusinessRows.length === 0 ? (
                  <TableRow><TableCell colSpan={8} className="text-center py-10 text-zinc-500">No employees found.</TableCell></TableRow>
                ) : (
                  <>
                    {pagedBusinessRows.map(row => {
                      const ruleText = (rule: any) => rule ? (rule.incentiveType === "Percentage" ? `${rule.value}%` : formatINR(rule.value)) : "—";
                      return (
                        <TableRow key={row.employeeId} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/50">
                          <TableCell className="dark:text-zinc-100">
                            <div className="font-medium">{row.name}</div>
                            <div className="text-xs text-zinc-500">
                              {row.employeeCode}{row.designation ? ` · ${row.designation}` : ""}
                              {row.isTeamOwner && <span className="ml-1 px-1.5 py-0.5 rounded bg-[#bd922d] text-white text-[10px]">Team Owner · {row.teamMemberCount}</span>}
                            </div>
                          </TableCell>
                          <TableCell className="text-right dark:text-zinc-100">{formatINR(row.personalBusiness)}</TableCell>
                          <TableCell className="text-xs dark:text-zinc-300">
                            {ruleText(row.personalRule)}
                            {row.personalRule && <div className="text-zinc-500">{row.personalRule.source}</div>}
                          </TableCell>
                          <TableCell className="text-right font-semibold dark:text-zinc-100">{formatINR(row.personalIncentive)}</TableCell>
                          <TableCell className="text-right dark:text-zinc-100">{row.isTeamOwner ? formatINR(row.teamBusiness) : "—"}</TableCell>
                          <TableCell className="text-xs dark:text-zinc-300">
                            {row.isTeamOwner ? ruleText(row.teamRule) : "—"}
                            {row.isTeamOwner && row.teamRule && <div className="text-zinc-500">{row.teamRule.source}</div>}
                          </TableCell>
                          <TableCell className="text-right font-semibold dark:text-zinc-100">{row.isTeamOwner ? formatINR(row.teamIncentive) : "—"}</TableCell>
                          <TableCell className="text-right font-bold text-[#bd922d]">{formatINR(row.totalIncentive)}</TableCell>
                        </TableRow>
                      );
                    })}
                    <TableRow className="bg-zinc-50 dark:bg-zinc-900/50 font-bold">
                      <TableCell className="dark:text-zinc-100">Total (all {filteredBusinessRows.length})</TableCell>
                      <TableCell className="text-right dark:text-zinc-100">{formatINR(businessTotals.personalBusiness)}</TableCell>
                      <TableCell />
                      <TableCell className="text-right dark:text-zinc-100">{formatINR(businessTotals.personalIncentive)}</TableCell>
                      <TableCell className="text-right dark:text-zinc-100">{formatINR(businessTotals.teamBusiness)}</TableCell>
                      <TableCell />
                      <TableCell className="text-right dark:text-zinc-100">{formatINR(businessTotals.teamIncentive)}</TableCell>
                      <TableCell className="text-right text-[#bd922d]">{formatINR(businessTotals.totalIncentive)}</TableCell>
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </div>

          {!businessLoading && filteredBusinessRows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 text-sm">
              <div className="flex items-center gap-2 text-zinc-500">
                <span>Rows per page</span>
                <select
                  value={businessPageSize}
                  onChange={e => setBusinessPageSize(Number(e.target.value))}
                  className="h-9 px-2 border rounded-md dark:bg-zinc-900 dark:border-zinc-700"
                >
                  {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
                <span>
                  Showing {(currentBusinessPage - 1) * businessPageSize + 1}–{Math.min(currentBusinessPage * businessPageSize, filteredBusinessRows.length)} of {filteredBusinessRows.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" disabled={currentBusinessPage <= 1} onClick={() => setBusinessPage(1)}>First</Button>
                <Button variant="outline" size="sm" disabled={currentBusinessPage <= 1} onClick={() => setBusinessPage(p => Math.max(1, p - 1))}>Previous</Button>
                <span className="px-2 font-medium dark:text-zinc-200">Page {currentBusinessPage} of {businessTotalPages}</span>
                <Button variant="outline" size="sm" disabled={currentBusinessPage >= businessTotalPages} onClick={() => setBusinessPage(p => Math.min(businessTotalPages, p + 1))}>Next</Button>
                <Button variant="outline" size="sm" disabled={currentBusinessPage >= businessTotalPages} onClick={() => setBusinessPage(businessTotalPages)}>Last</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
