import { Employee } from "@/lib/models/Employee";
import { SalaryStructure } from "@/lib/models/SalaryStructure";
import { IncentiveConfiguration } from "@/lib/models/IncentiveConfiguration";
import { TaxConfiguration } from "@/lib/models/TaxConfiguration";
import { PfConfiguration } from "@/lib/models/PfConfiguration";
import { DeductionConfiguration } from "@/lib/models/DeductionConfiguration";
import { PayrollAuditLog } from "@/lib/models/PayrollAuditLog";
import mongoose from "mongoose";
import { getDaysInMonth } from "@/lib/dateUtils";
import { getOwnedTeamMemberEmployeeIds, getReferredBusinessForMonth } from "@/lib/incentiveBusiness";

export async function calculatePayrollForEmployee(
  employeeId: string, 
  monthYear: string, 
  eligibleRevenue: number = 0, 
  teamGeneratedRevenue: number = 0,
  totalDays: number = 30, 
  LOPDays: number = 0,
  triggerAudit: boolean = true,
  adminUserId?: string,
  manualIncentive: number = 0
) {
  // 1. Get Employee & Salary Structure
  const employee = await Employee.findById(employeeId);
  if (!employee) throw new Error("Employee not found");
  
  let structure = await SalaryStructure.findOne({ employeeId, monthYear });
  if (!structure) {
    structure = await SalaryStructure.findOne({ employeeId }).sort({ createdAt: -1 });
  }
  if (!structure) throw new Error("Salary structure not found for employee");

  // 2. Fixed Earnings (Prorated for LOP)
  if (!totalDays || totalDays <= 0) totalDays = getDaysInMonth(monthYear);
  LOPDays = Math.min(Math.max(0, LOPDays || 0), totalDays);
  const paidDays = totalDays - LOPDays;
  const prorationFactor = Math.max(0, paidDays / totalDays);

  // Round each prorated component before adding them so the displayed
  // component total does not differ from gross salary by ₹1 due to decimals.
  const basic = Math.round((structure.basic || 0) * prorationFactor);
  const hra = Math.round((structure.hra || 0) * prorationFactor);
  const travelAllowance = Math.round((structure.travelAllowance || 0) * prorationFactor);

  // Only fixed salary components are prorated for paid days. Incentives are
  // calculated independently below and must not be reduced by paid days.
  const specialAllowance = 0;
  const metroAllowance = 0;
  const totalFixedEarnings = basic + hra + travelAllowance;

  // 3 & 4. Calculate Personal Incentive (Priority: Employee -> Designation -> Default)
  let personalIncentive = 0;
  
  // A. Employee Specific Override
  let pIncentiveConfig = await IncentiveConfiguration.findOne({ targetType: "Employee", targetId: employeeId, isActive: true }).sort({ createdAt: -1 });
  
  // B. Designation Specific
  if (!pIncentiveConfig && employee.designation) {
    pIncentiveConfig = await IncentiveConfiguration.findOne({ targetType: "Designation", designationName: employee.designation, isActive: true }).sort({ createdAt: -1 });
  }
  
  // C. System Default
  if (!pIncentiveConfig) {
    pIncentiveConfig = await IncentiveConfiguration.findOne({ targetType: "Default", isActive: true }).sort({ createdAt: -1 });
  }

  if (pIncentiveConfig) {
    if (pIncentiveConfig.incentiveType === "Percentage" && !(eligibleRevenue > 0)) {
      // No revenue entered manually: use the business referred by this employee this month.
      eligibleRevenue = await getReferredBusinessForMonth([employee._id.toString()], monthYear);
    }
    if (pIncentiveConfig.incentiveType === "Fixed") {
      personalIncentive = pIncentiveConfig.value;
    } else if (pIncentiveConfig.incentiveType === "Percentage") {
      personalIncentive = (eligibleRevenue * pIncentiveConfig.value) / 100;
    }
  }

  // Add any one-time manual ad-hoc incentive provided by the admin this month
  personalIncentive += manualIncentive;
  // Add fixed self incentive from salary structure
  personalIncentive += (structure.incentive || 0);

  // 5. Calculate Team Business Incentive (If they are a Team Owner)
  let teamBusinessIncentive = 0;
  const { isOwner, memberEmployeeIds } = await getOwnedTeamMemberEmployeeIds(employee);

  if (isOwner) {
    // Team owner specific override, else the general rule for ALL team owners.
    // A general rule may be stored without targetId or with targetId: null.
    let toIncentiveConfig = await IncentiveConfiguration.findOne({ targetType: "TeamOwner", targetId: employee._id, isActive: true }).sort({ createdAt: -1 });
    if (!toIncentiveConfig) {
      toIncentiveConfig = await IncentiveConfiguration.findOne({ targetType: "TeamOwner", targetId: null, isActive: true }).sort({ createdAt: -1 });
    }

    if (toIncentiveConfig) {
      if (toIncentiveConfig.incentiveType === "Percentage") {
        // Team business = revenue entered by admin, else paid investments referred by team members this month.
        if (!(teamGeneratedRevenue > 0)) {
          teamGeneratedRevenue = await getReferredBusinessForMonth(memberEmployeeIds, monthYear);
        }
        teamBusinessIncentive = (teamGeneratedRevenue * toIncentiveConfig.value) / 100;
      } else {
        teamBusinessIncentive = toIncentiveConfig.value;
      }
    }
  }

  // Add fixed team/branch incentive from salary structure based on designation
  if (employee.designation && employee.designation.toLowerCase().includes("branch head")) {
    teamBusinessIncentive += (structure.fullBranchIncentive || 0);
  } else {
    teamBusinessIncentive += (structure.teamIncentive || 0);
  }

  // 6. Gross Salary
  const grossSalary = totalFixedEarnings + personalIncentive + teamBusinessIncentive;

  // 7. Calculate PF
  let pfAmount = 0;
  const pfConfig = await PfConfiguration.findOne({ isActive: true });
  if (pfConfig) {
    const basisAmount = pfConfig.calculationBasis === "Basic" ? basic : grossSalary;
    let cappedAmount = basisAmount;
    if (pfConfig.isCapped && pfConfig.ceilingAmount) {
      cappedAmount = Math.min(basisAmount, pfConfig.ceilingAmount);
    }
    pfAmount = (cappedAmount * pfConfig.employeePercentage) / 100;
  }

  // 8. Calculate Tax
  let taxAmount = 0;
  const annualizedGross = grossSalary * 12;
  const taxConfig = await TaxConfiguration.findOne({ isActive: true }).sort({ createdAt: -1 });
  
  if (taxConfig && annualizedGross > taxConfig.thresholdAmount) {
    let totalAnnualTax = 0;
    for (const slab of taxConfig.slabs) {
      if (annualizedGross > slab.minAmount) {
        let taxableInSlab = 0;
        if (slab.maxAmount && annualizedGross > slab.maxAmount) {
          taxableInSlab = slab.maxAmount - slab.minAmount;
        } else {
          taxableInSlab = annualizedGross - slab.minAmount;
        }
        totalAnnualTax += (taxableInSlab * slab.percentage) / 100;
      }
    }
    taxAmount = totalAnnualTax / 12; // Monthly TDS Deduction
  }

  // 9. Calculate Other Deductions (PTax, etc)
  let otherDeductions = 0;
  let ptax = 0;
  const dedConfigs = await DeductionConfiguration.find({ isActive: true });
  
  for (const ded of dedConfigs) {
    let dedAmount = 0;
    if (ded.deductionType === "Fixed") {
      dedAmount = ded.value;
    } else if (ded.deductionType === "Percentage") {
      const basis = ded.calculationBasis === "Basic" ? basic : grossSalary;
      dedAmount = (basis * ded.value) / 100;
    }
    
    if (ded.deductionName.toLowerCase().includes("professional tax") || ded.deductionName.toLowerCase().includes("ptax")) {
      ptax += dedAmount;
    } else {
      otherDeductions += dedAmount;
    }
  }

  // 11. Loss of Pay Amount (for display purposes)
  const baseFixed = (structure.basic || 0) + (structure.hra || 0) + (structure.travelAllowance || 0);
  const lopAmount = baseFixed - totalFixedEarnings;

  // 12. Total Deductions
  const advanceSalary = structure.advanceSalaryDrawn || 0;
  const totalDeductions = pfAmount + taxAmount + ptax + otherDeductions + advanceSalary;

  // 13. Net Salary
  const netSalary = grossSalary - totalDeductions;

  const result = {
    earnings: {
      basic: Math.round(basic),
      hra: Math.round(hra),
      specialAllowance: Math.round(specialAllowance),
      metroAllowance: Math.round(metroAllowance),
      travelAllowance: Math.round(travelAllowance),
      bonus: 0,
      personalIncentive: Math.round(personalIncentive),
      teamBusinessIncentive: Math.round(teamBusinessIncentive),
      otherEarnings: 0,
      overtimeAmount: 0
    },
    deductions: {
      pf: Math.round(pfAmount),
      esi: 0,
      professionalTax: Math.round(ptax),
      incomeTax: Math.round(taxAmount),
      loan: 0,
      advance: 0,
      advanceSalaryDrawn: Math.round(advanceSalary),
      // LOP is already reflected through paid-day proration; do not deduct it again.
      unpaidLeaveDeduction: 0,
      otherDeductions: Math.round(otherDeductions)
    },
    grossSalary: Math.round(grossSalary),
    totalDeductions: Math.round(totalDeductions),
    netSalary: Math.round(netSalary),
    paidDays,
    totalDays,
    monthYear
  };

  // Optional Audit Trail
  if (triggerAudit && adminUserId) {
    await PayrollAuditLog.create({
      actionType: "Calculation",
      entityType: "Payroll",
      employeeId: employeeId,
      newValues: result,
      reason: `Automated Payroll Run for ${monthYear}`,
      changedBy: adminUserId
    });
  }

  return result;
}
