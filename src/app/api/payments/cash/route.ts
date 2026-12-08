import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { Investor } from "@/lib/models/Investor";
import { InvestmentPayment } from "@/lib/models/InvestmentPayment";
import { PaymentUserError } from "@/lib/payments/razorpay";
import {
  ADMIN_ROLES, getAuth, getInvestorBalance, investorSnapshot, markPaid, paymentErrorResponse, paymentView,
} from "@/lib/payments/service";

export const dynamic = "force-dynamic";

/**
 * POST { investorId, amount, paymentDate (YYYY-MM-DD), notes? }
 * Admin / Key Admin records cash received directly from the investor.
 * The payment is saved as Paid on the cash date: it gets a receipt, updates the
 * investor's paid / balance, and counts as business for the referring employee
 * (Incentive Management + salary slip incentive) in that month.
 */
export async function GET(req: Request) {
  try {
    await connectToDatabase();
    const auth = getAuth(req);
    if (!auth || !ADMIN_ROLES.has(auth.role)) throw new PaymentUserError("Only Admin / Key Admin can record cash payments.", 403);
    const investorId = new URL(req.url).searchParams.get("investorId") || "";
    if (!mongoose.Types.ObjectId.isValid(investorId)) throw new PaymentUserError("Investment not found.", 404);
    const investor = await Investor.findById(investorId);
    if (!investor) throw new PaymentUserError("Investment not found.", 404);
    return NextResponse.json({ success: true, data: await getInvestorBalance(investor) });
  } catch (e) {
    const { body, status } = paymentErrorResponse(e);
    return NextResponse.json(body, { status });
  }
}

export async function POST(req: Request) {
  try {
    await connectToDatabase();
    const auth = getAuth(req);
    if (!auth || !ADMIN_ROLES.has(auth.role)) throw new PaymentUserError("Only Admin / Key Admin can record cash payments.", 403);

    const body = await req.json();
    const investorId = String(body.investorId || "");
    if (!mongoose.Types.ObjectId.isValid(investorId)) throw new PaymentUserError("Investment not found.", 404);
    const investor = await Investor.findById(investorId);
    if (!investor) throw new PaymentUserError("Investment not found.", 404);

    const amount = Math.round(Number(body.amount) * 100) / 100;
    const paymentDate = String(body.paymentDate || "").trim();
    const notes = String(body.notes || "").trim().slice(0, 300);

    if (!Number.isFinite(amount) || amount < 1) throw new PaymentUserError("Enter a valid amount.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)) throw new PaymentUserError("Select the date the cash was received.");
    if (new Date(`${paymentDate}T00:00:00+05:30`).getTime() > Date.now()) throw new PaymentUserError("Cash date cannot be in the future.");

    const { balance } = await getInvestorBalance(investor);
    if (balance <= 0) throw new PaymentUserError("This investment is already fully paid (or payments are awaiting verification).");
    if (amount > balance) throw new PaymentUserError(`Amount cannot be more than the balance due (Rs ${balance.toLocaleString("en-IN")}).`);

    const cashRef = `CASH-${paymentDate.replace(/-/g, "")}-${Date.now().toString(36).toUpperCase()}`;
    const payment = await InvestmentPayment.create({
      ...investorSnapshot(investor),
      amount,
      method: "manual",
      status: "Created",
      manual: { utrNo: cashRef, paymentDate, mode: "Cash" },
      notes: notes || undefined,
      submittedBy: auth.userId,
    });

    const { payment: paid } = await markPaid(payment._id, {
      verifiedBy: new mongoose.Types.ObjectId(auth.userId) as any,
      verifiedAt: new Date(),
      paidAt: new Date(`${paymentDate}T12:00:00+05:30`),
    }, { req, actorUserId: auth.userId, action: "PAYMENT_CASH_RECORDED" });

    return NextResponse.json({
      success: true,
      message: `Cash payment of Rs ${amount.toLocaleString("en-IN")} recorded. Receipt ${paid?.receiptNo || ""} generated.`,
      data: paid ? paymentView(paid) : null,
    });
  } catch (e) {
    const { body, status } = paymentErrorResponse(e);
    return NextResponse.json(body, { status });
  }
}
