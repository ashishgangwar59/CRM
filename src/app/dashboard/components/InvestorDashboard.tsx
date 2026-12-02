"use client";

import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DollarSign, Upload, CheckCircle2, Clock, XCircle, FileText, TrendingUp, ShieldCheck, CheckSquare, Award, IndianRupee, CalendarDays } from "lucide-react";
import PaymentBondModal from "../investors/PaymentBondModal";
import DashboardPhotoSignatureUploader from "@/components/DashboardPhotoSignatureUploader";
import { useKyc, KycVerifyButton, KycVerifyDialog } from "@/components/kyc/KycVerify";
import InvestmentPayPanel from "@/components/payments/InvestmentPayPanel";

export function InvestorDashboard() {
  const [allInvestments, setAllInvestments] = useState<any[]>([]);
  const [investor, setInvestor] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showBondModal, setShowBondModal] = useState(false);
  const [showQuickModal, setShowQuickModal] = useState(false);
  const [quickAmount, setQuickAmount] = useState<number>(0);

  // Form states
  const [investmentAmount, setInvestmentAmount] = useState<number>(0);
  const [kycDocs, setKycDocs] = useState({
    aadharNumber: "",
    aadharDocUrl: "",
    panNumber: "",
    panDocUrl: "",
    marksheet10thUrl: "",
    marksheet12thUrl: "",
    graduationUrl: "",
    postGraduationUrl: "",
    bankPassbookUrl: "",
    bankName: "",
    accountNumber: "",
    ifscCode: "",
    branchName: "",
    passportPhotoUrl: "",
    signatureUrl: "",
  });

  const [bondAccepted, setBondAccepted] = useState(false);
  const [signatureText, setSignatureText] = useState("");

  // Optional employee referral code (for self-registered investors)
  const [hasReferral, setHasReferral] = useState(false);
  const [referralCode, setReferralCode] = useState("");
  const [referralPreview, setReferralPreview] = useState<string>("");
  const [referralError, setReferralError] = useState<string>("");
  const [referralSaving, setReferralSaving] = useState(false);

  const checkReferral = async () => {
    setReferralError("");
    setReferralPreview("");
    if (!referralCode.trim()) return;
    try {
      const res = await fetch(`/api/investors/referral?code=${encodeURIComponent(referralCode.trim())}`);
      const json = await res.json();
      if (json.success) setReferralPreview(`${json.data.name} (${json.data.employeeCode})`);
      else setReferralError(json.error || "Invalid referral code.");
    } catch {
      setReferralError("Could not check the referral code.");
    }
  };

  const saveReferral = async () => {
    if (!referralCode.trim()) {
      setReferralError("Please enter the employee referral code.");
      return;
    }
    setReferralSaving(true);
    setReferralError("");
    try {
      const res = await fetch("/api/investors/referral", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: referralCode.trim(), investorId: investor?._id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Could not add referral code.");
      const patch = {
        referralEmployeeId: json.data.referralEmployeeId,
        referralEmployeeName: json.data.referralEmployeeName,
        debentureForm: { ...(investor?.debentureForm || {}), referralCode: json.data.referralCode },
      };
      setInvestor((prev: any) => ({ ...prev, ...patch }));
      setAllInvestments((prev) => prev.map((inv: any) => (inv._id === investor?._id ? { ...inv, ...patch } : inv)));
      setHasReferral(false);
      setReferralCode("");
      setReferralPreview("");
      setMsg({ type: "success", text: json.message || "Referral code added." });
    } catch (e: any) {
      setReferralError(e.message || "Could not add referral code.");
    } finally {
      setReferralSaving(false);
    }
  };

  const [bondTemplate, setBondTemplate] = useState<string>("");

  // Government KYC (Aadhaar OTP + PAN + document match)
  const kyc = useKyc("investor");
  const [kycDialog, setKycDialog] = useState<null | "aadhaar" | "pan">(null);
  const recordKycStatus = investor?.kycVerification?.status;
  const kycApprovedOnRecord = recordKycStatus === "Verified" || recordKycStatus === "Manual Override";
  const kycSessionVerified = kyc.view?.overallStatus === "Verified";
  const kycOk = !kyc.enabled || kycApprovedOnRecord || kycSessionVerified || Boolean(kyc.view?.allowManualReviewFallback);
  const kycDocsHandled = kyc.enabled && Boolean(kyc.view?.requireDocumentMatch);

  // Fill verified Aadhaar / PAN details into the KYC form as each step completes.
  useEffect(() => {
    if (!kyc.enabled || !kyc.view) return;
    const v = kyc.view;
    const aOk = v.aadhaar.status === "Verified";
    const pOk = v.pan.status === "Verified" && v.overallStatus !== "Failed";
    setKycDocs((prev) => ({
      ...prev,
      ...(aOk ? { aadharNumber: v.aadhaar.masked || prev.aadharNumber } : {}),
      ...(pOk ? { panNumber: v.pan.number || prev.panNumber } : {}),
      ...(v.documents.aadhaar.status === "Matched" ? { aadharDocUrl: v.documents.aadhaar.url } : {}),
      ...(v.documents.pan.status === "Matched" ? { panDocUrl: v.documents.pan.url } : {}),
    }));
  }, [kyc.enabled, kyc.view]);

  const loadInvestmentData = (data: any) => {
    setInvestor(data);
    setInvestmentAmount(data.investmentAmount || 0);
    setKycDocs({
      aadharNumber: data.kycDocs?.aadharNumber || "",
      aadharDocUrl: data.kycDocs?.aadharDocUrl || "",
      panNumber: data.kycDocs?.panNumber || "",
      panDocUrl: data.kycDocs?.panDocUrl || "",
      marksheet10thUrl: data.kycDocs?.marksheet10thUrl || "",
      marksheet12thUrl: data.kycDocs?.marksheet12thUrl || "",
      graduationUrl: data.kycDocs?.graduationUrl || "",
      postGraduationUrl: data.kycDocs?.postGraduationUrl || "",
      bankPassbookUrl: data.kycDocs?.bankPassbookUrl || "",
      bankName: data.kycDocs?.bankName || "",
      accountNumber: data.kycDocs?.accountNumber || "",
      ifscCode: data.kycDocs?.ifscCode || "",
      branchName: data.kycDocs?.branchName || "",
      passportPhotoUrl: data.debentureForm?.passportPhotoUrl || data.kycDocs?.passportPhotoUrl || "",
      signatureUrl: data.debentureForm?.signatureUrl || data.kycDocs?.signatureUrl || "",
    });
    setBondAccepted(!!data.bondAgreement?.accepted);
    setSignatureText(data.bondAgreement?.signatureText || data.fullName || "");
  };

  const fetchProfile = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/investors/me");
      const json = await res.json();
      if (json.success && json.allInvestments && json.allInvestments.length > 0) {
        setAllInvestments(json.allInvestments);
        loadInvestmentData(json.allInvestments[0]);
      }

      // Fetch SystemSettings for dynamic legal bond agreement text
      const settingsRes = await fetch("/api/settings");
      const settingsJson = await settingsRes.json();
      if (settingsJson.success && settingsJson.data?.investorLegalBondTemplate) {
        setBondTemplate(settingsJson.data.investorLegalBondTemplate);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: string) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];

    // Client-side PDF & Image check
    const isImageOrPdf = file.type.startsWith("image/") || file.type === "application/pdf" || /\.(pdf|jpg|jpeg|png|webp)$/i.test(file.name);
    if (!isImageOrPdf) {
      setMsg({ type: "error", text: "Invalid file type. Only PDF documents and image files (JPG, PNG, WEBP) are allowed." });
      return;
    }

    // Client-side 15MB limit check (15 * 1024 * 1024 bytes)
    const MAX_SIZE = 15 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setMsg({ type: "error", text: `File "${file.name}" exceeds the maximum allowed size of 15MB.` });
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/employees/upload", { method: "POST", body: formData });
      const json = await res.json();
      if (json.success) {
        setKycDocs((prev) => ({ ...prev, [field]: json.url }));
        setMsg({ type: "success", text: `PDF uploaded successfully for ${field}!` });
      } else {
        setMsg({ type: "error", text: json.error || "Upload failed." });
      }
    } catch (err) {
      setMsg({ type: "error", text: "Error uploading document." });
    }
  };

  const handleSubmitAll = async () => {
    setSaving(true);
    setMsg(null);

    if (!kycOk) {
      setMsg({ type: "error", text: "Please verify your Aadhaar and PAN using the Verify buttons next to those fields." });
      setSaving(false);
      setKycDialog(kyc.aadhaarComplete ? "pan" : "aadhaar");
      return;
    }

    if (!kycDocs.aadharDocUrl || !kycDocs.panDocUrl || !kycDocs.bankPassbookUrl) {
      setMsg({ type: "error", text: "Please upload mandatory docs: Aadhar, PAN, and Bank Passbook." });
      setSaving(false);
      return;
    }

    if (!bondAccepted || !signatureText.trim()) {
      setMsg({ type: "error", text: "You must accept the Bond Agreement and enter your signature name." });
      setSaving(false);
      return;
    }

    try {
      const res = await fetch("/api/investors/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          investorId: investor._id,
          investmentAmount,
          kycDocs,
          bondAgreement: {
            accepted: bondAccepted,
            signatureText,
          },
        }),
      });

      const json = await res.json();
      if (json.success) {
        setMsg({ type: "success", text: "Your investor details, KYC documents, and Bond Agreement were successfully submitted to Admin for verification!" });
        setInvestor(json.data);
      } else {
        setMsg({ type: "error", text: json.error || "Failed to submit details. Please try again." });
      }
    } catch (e) {
      setMsg({ type: "error", text: "An error occurred while submitting details. Please try again." });
    } finally {
      setSaving(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  useEffect(() => {
    if (msg) {
      const timer = setTimeout(() => setMsg(null), 6000);
      return () => clearTimeout(timer);
    }
  }, [msg]);
  const handleQuickSubmit = async () => {
    if (!quickAmount || quickAmount <= 0) {
      setMsg({ type: "error", text: "Please enter a valid investment amount." });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        fullName: investor.fullName,
        email: investor.email,
        phone: investor.phone,
        noOfDebentures: 1,
        faceValue: quickAmount,
        totalApplicationAmount: quickAmount,
        investmentDate: new Date().toISOString().split("T")[0],
        bondMaturityDate: "",
        monthlyGrowthPercentage: investor.monthlyGrowthPercentage || 1.333,
        panNumber: investor.kycDocs?.panNumber || "PANPENDING",
      };

      const res = await fetch("/api/debenture-application", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        setMsg({ type: "success", text: "New investment added successfully!" });
        setShowQuickModal(false);
        setQuickAmount(0);
        fetchProfile();
      } else {
        setMsg({ type: "error", text: json.error || "Failed to add investment." });
      }
    } catch (e: any) {
      setMsg({ type: "error", text: e.message || "An error occurred." });
    } finally {
      setSaving(false);
    }
  };

  if (!investor) return <div className="p-8">Investor profile not found. Please log in again.</div>;

  const monthlyReturnAmount = investor.status === "Verified" ? (investor.investmentAmount * (investor.monthlyGrowthPercentage || 2.5)) / 100 : 0;

  const investmentDate = investor.investmentDate ? new Date(investor.investmentDate) : null;
  const maturityDate = investor.bondMaturityDate ? new Date(investor.bondMaturityDate) : null;
  let durationDays = 0;
  let durationMonths = investor.bondMaturityMonths || 1;
  if (investmentDate && maturityDate) {
    durationDays = Math.ceil((maturityDate.getTime() - investmentDate.getTime()) / (1000 * 60 * 60 * 24) + 1) + 1;
  } else {
    durationDays = durationMonths * 30; // fallback
  }

  return (
    <div className="space-y-6 w-full pb-24">
      {/* Investments Selector */}
      <div className="flex flex-wrap gap-2 items-center justify-between bg-white p-4 border border-[#eee] rounded-xl shadow-sm">
        <div className="flex flex-wrap gap-2">
          {allInvestments.map((inv, idx) => (
            <Button
              key={inv._id}
              variant={investor._id === inv._id ? "default" : "outline"}
              onClick={() => loadInvestmentData(inv)}
              className={investor._id === inv._id ? "bg-[#134086] text-white" : "border-[#134086] text-dark"}
            >
              Investment {idx + 1} ({inv.investorCode})
            </Button>
          ))}
        </div>
        <Button
          variant="outline"
          onClick={() => window.open("/debenture-application?existing=true", "_blank")}
          className="border-indigo-500 text-indigo-700 font-bold bg-indigo-50 hover:bg-indigo-100 mr-2"
        >
          📷 Update Photo & Signature
        </Button>
        <Button
          variant="outline"
          onClick={() => setShowQuickModal(true)}
          className="border-amber-500 text-dark "
        >
          + Add New Investment
        </Button>
      </div>

      {showQuickModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h2 className="text-xl font-bold text-[#134086]">Quick Investment</h2>
            <p className="text-sm text-zinc-500">Enter the amount for your new investment. Your existing profile details will be used.</p>
            <div className="space-y-2">
              <Label>Investment Amount (₹)</Label>
              <Input
                type="number"
                placeholder="e.g. 50000"
                value={quickAmount || ""}
                onChange={(e) => setQuickAmount(Number(e.target.value))}
              />
            </div>
            <div className="flex gap-3 justify-end pt-2">
              <Button variant="outline" onClick={() => setShowQuickModal(false)} disabled={saving}>Cancel</Button>
              <Button onClick={handleQuickSubmit} disabled={saving || quickAmount <= 0} className="bg-[#134086] text-white">
                {saving ? "Adding..." : "Confirm Investment"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Header banner */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-6 bg-white border border-[#eee] rounded-xl text-zinc-900 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-zinc-900">{investor.fullName}</h1>
            <span className="text-xs bg-emerald-50 text-[#00a65a] font-mono px-2 py-0.5 rounded border border-emerald-200 font-bold">
              {investor.investorCode}
            </span>
          </div>
          <p className="text-sm text-zinc-500 mt-1">Email: {investor.email} • Phone: {investor.phone}</p>
        </div>

        <div className="flex items-center gap-3">
          {investor.status === "Verified" && (
            <Button
              onClick={() => setShowBondModal(true)}
              className="bg-amber-500 hover:bg-amber-600 text-white font-bold shadow-md flex items-center gap-2"
            >
              <Award className="w-4 h-4" />
              Download Payment Bond (PDF)
            </Button>
          )}
          <div className="text-right">
            <p className="text-xs text-zinc-400 uppercase font-semibold">Verification Status</p>
            <div className="flex items-center gap-1.5 mt-0.5">
              {investor.status === "Verified" ? (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#00a65a] text-white flex items-center gap-1 shadow-sm">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                </span>
              ) : investor.status === "Rejected" ? (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-600 text-white flex items-center gap-1 shadow-sm">
                  <XCircle className="w-3.5 h-3.5" /> Rejected
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-orange-500 text-white flex items-center gap-1 shadow-sm">
                  <Clock className="w-3.5 h-3.5" /> Pending Admin Review
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Toast Popup Notification */}
      {msg && (
        <div
          id="investor-toast-notification"
          className={`fixed top-6 right-6 z-50 p-4 rounded-xl border font-bold text-sm flex items-center gap-3 shadow-2xl backdrop-blur-md max-w-md animate-in slide-in-from-top-5 duration-300 ${msg.type === "success"
            ? "bg-emerald-950/95 border-emerald-500 text-emerald-100 ring-2 ring-emerald-500/40"
            : "bg-rose-950/95 border-rose-500 text-rose-100 ring-2 ring-rose-500/40"
            }`}
        >
          {msg.type === "success" ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
          ) : (
            <XCircle className="w-6 h-6 text-rose-400 shrink-0" />
          )}

          <div className="flex-1">
            <p className="text-sm font-black tracking-wide uppercase">
              {msg.type === "success" ? "🎉 SUBMISSION SUCCESSFUL" : "⚠️ SUBMISSION FAILED"}
            </p>
            <p className="text-xs font-normal mt-0.5 opacity-90">{msg.text}</p>
          </div>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => setMsg(null)}
            className="text-xs text-zinc-300 hover:text-white hover:bg-white/10 h-7 w-7 p-0 rounded-full"
          >
            ✕
          </Button>
        </div>
      )}

      {/* Verified Status Performance Card */}
      {investor.status === "Verified" && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Investment Cost</p>
                  <h3 className="text-3xl font-bold mt-2 text-zinc-900 dark:text-zinc-50 flex items-center">
                    <IndianRupee className="w-6 h-6 mr-1 text-zinc-400" />
                    {investor.investmentAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h3>
                </div>
                <div className="p-3 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-xl">
                  <DollarSign className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Monthly Growth Rate</p>
                  <h3 className="text-3xl font-bold mt-2 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    {investor.monthlyGrowthPercentage || 1.33}%
                  </h3>
                </div>
                <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 rounded-xl">
                  <TrendingUp className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Est. Monthly Return Payout</p>
                  <h3 className="text-3xl font-bold mt-2 text-indigo-600 dark:text-indigo-400 flex items-center">
                    <IndianRupee className="w-6 h-6 mr-1" />
                    {monthlyReturnAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-lg text-zinc-500 font-normal ml-1">/ mo</span>
                  </h3>
                </div>
                <div className="p-3 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 rounded-xl">
                  <IndianRupee className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">Maturity Period</p>
                  <h3 className="text-3xl font-bold mt-2 text-amber-600 dark:text-amber-400 flex items-center">
                    {durationDays} <span className="text-lg text-zinc-500 font-normal ml-1">Days</span>
                  </h3>

                </div>
                <div className="p-3 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 rounded-xl">
                  <CalendarDays className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Pay the investment online (Razorpay) or submit a bank-transfer UTR – hidden when payments are disabled */}
      <InvestmentPayPanel key={investor._id} investorId={investor._id} />

      {/* Step 1: Investment Amount */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-indigo-500" /> 1. Investment Amount (RS)
          </CardTitle>
          <CardDescription>Enter the total amount in RS you intend to invest.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-md space-y-2">
            <Label htmlFor="investmentAmount">Invest RS Amount (₹)</Label>
            <Input
              id="investmentAmount"
              type="number"
              placeholder="e.g. 100000"
              value={investmentAmount}
              onChange={(e) => setInvestmentAmount(Number(e.target.value))}
              disabled
            />
          </div>
        </CardContent>
      </Card>

      {/* Optional: Employee referral code (only when none is linked yet) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Award className="w-5 h-5 text-indigo-500" /> Referral Code (Optional)
          </CardTitle>
          <CardDescription>If an employee referred you, add their employee code. Leave it off if you registered on your own.</CardDescription>
        </CardHeader>
        <CardContent>
          {investor.referralEmployeeId ? (
            <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Referred by <b>{investor.referralEmployeeName || "Employee"}</b>
              {investor.debentureForm?.referralCode && <span className="font-mono">({investor.debentureForm.referralCode})</span>}
            </div>
          ) : (
            <div className="max-w-md space-y-3">
              <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
                <button
                  type="button"
                  role="switch"
                  aria-checked={hasReferral}
                  onClick={() => { setHasReferral(!hasReferral); setReferralError(""); setReferralPreview(""); }}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${hasReferral ? "bg-indigo-600" : "bg-zinc-300"}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${hasReferral ? "translate-x-5" : "translate-x-0.5"}`} />
                </button>
                I have a referral code
              </label>

              {hasReferral && (
                <div className="space-y-2">
                  <Label htmlFor="referralCode">Employee Referral Code</Label>
                  <div className="flex gap-2">
                    <Input
                      id="referralCode"
                      placeholder="e.g. EMP-0001"
                      value={referralCode}
                      onChange={(e) => { setReferralCode(e.target.value); setReferralPreview(""); setReferralError(""); }}
                      onBlur={checkReferral}
                    />
                    <Button type="button" onClick={saveReferral} disabled={referralSaving || !referralCode.trim()}>
                      {referralSaving ? "Saving..." : "Add"}
                    </Button>
                  </div>
                  {referralPreview && <p className="text-xs font-semibold text-emerald-700">Employee: {referralPreview}</p>}
                  {referralError && <p className="text-xs font-semibold text-rose-600">{referralError}</p>}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Government KYC verification – shown until the investor is verified */}
      {kyc.enabled && kycApprovedOnRecord ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
          <ShieldCheck className="h-5 w-5" />
          {recordKycStatus === "Manual Override" ? "KYC approved by Admin." : "Aadhaar & PAN verified with government records."}
          {investor.kycVerification?.aadhaarMasked && <span className="font-normal">Aadhaar {investor.kycVerification.aadhaarMasked} · PAN {investor.kycVerification.panNumber}</span>}
        </div>
      ) : null}

      {/* Aadhaar / PAN government verification popup (opened from the Verify buttons) */}
      {!kycApprovedOnRecord && (
        <KycVerifyDialog
          kyc={kyc}
          step={kycDialog || "aadhaar"}
          open={kycDialog !== null}
          onClose={() => setKycDialog(null)}
          onSwitchStep={(step) => setKycDialog(step)}
          initialAadhaar={kycDocs.aadharNumber}
          initialPan={kycDocs.panNumber}
          applicantName={investor.fullName}
        />
      )}

      {/* Step 2: Mandatory & Optional KYC Documents */}
      <Card className="border-zinc-200 dark:border-zinc-800 shadow-md overflow-hidden">
        <CardHeader className="bg-zinc-50 dark:bg-zinc-950/60 border-b border-zinc-200 dark:border-zinc-800">
          <CardTitle className="text-xl font-bold flex items-center gap-2 text-zinc-900 dark:text-zinc-50">
            <FileText className="w-5 h-5 text-indigo-500" /> 2. KYC PDF Document Uploads
          </CardTitle>
          <CardDescription className="text-zinc-500 dark:text-zinc-400">
            Only <span className="font-semibold text-indigo-600 dark:text-indigo-400">PDF documents up to 15MB</span> are accepted. Mandatory: Aadhar, PAN, 10th & 12th Marksheets, and Bank Passbook.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

            {/* Reusable Upload Zone Renderer */}
            {[
              { field: "aadharDocUrl", label: "Aadhar Card Document", req: true, numField: "aadharNumber", numPlaceholder: "Enter 12-digit Aadhar Number", numVal: kycDocs.aadharNumber, numKey: "aadharNumber", statusKey: "aadhar" },
              { field: "panDocUrl", label: "PAN Card Document", req: true, numField: "panNumber", numPlaceholder: "Enter 10-digit PAN Number", numVal: kycDocs.panNumber, numKey: "panNumber", statusKey: "pan" },
              { field: "marksheet10thUrl", label: "10th Marksheet PDF (Optional)", req: false, statusKey: "marksheet10th" },
              { field: "marksheet12thUrl", label: "12th Marksheet PDF (Optional)", req: false, statusKey: "marksheet12th" },
              { field: "graduationUrl", label: "Graduation Marksheet (Optional)", req: false, statusKey: "graduation" },
              { field: "postGraduationUrl", label: "Post Graduation Marksheet (Optional)", req: false, statusKey: "postGraduation" },
            ].map((item) => {
              const fileUrl = (kycDocs as any)[item.field];
              const docStatus = investor.docVerifications?.[item.statusKey as keyof typeof investor.docVerifications];
              // Aadhaar / PAN number + card come from the government KYC verification above.
              const kycManaged = kyc.enabled && (item.statusKey === "aadhar" || item.statusKey === "pan");

              return (
                <div key={item.field} className="p-4 border rounded-xl bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-indigo-400 dark:hover:border-indigo-600 transition-all space-y-3 shadow-sm">
                  <div className="flex justify-between items-center">
                    <Label className="font-bold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      {item.label}
                      {item.req ? (
                        <span className="text-[10px] bg-[#134086] text-rose-300 font-bold px-1.5 py-0.5 rounded border border-rose-800">REQUIRED</span>
                      ) : (
                        <span className="text-[10px] bg-[#ff0000] text-white font-medium px-1.5 py-0.5 rounded">OPTIONAL</span>
                      )}
                    </Label>

                    {docStatus && (
                      <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${docStatus === "Approved" ? "bg-green text-emerald-400 border border-emerald-800" :
                        docStatus === "Rejected" ? "bg-[#134086] text-rose-400 border border-rose-800" :
                          "bg-green text-amber-400 border border-amber-800"
                        }`}>
                        {docStatus}
                      </span>
                    )}
                  </div>

                  {item.numField && (
                    <div className="flex items-center gap-2">
                    <Input
                      placeholder={item.numPlaceholder}
                      value={item.numVal}
                      onChange={(e) => setKycDocs({ ...kycDocs, [item.numKey]: e.target.value })}
                      disabled={investor.status === "Verified" || docStatus === "Approved" || kycManaged}
                      className="bg-zinc-50 dark:bg-green text-sm disabled:opacity-75"
                    />
                    {kycManaged && !kycApprovedOnRecord && (
                      <KycVerifyButton
                        kyc={kyc}
                        step={item.statusKey === "aadhar" ? "aadhaar" : "pan"}
                        onClick={() => setKycDialog(item.statusKey === "aadhar" ? "aadhaar" : "pan")}
                        className="h-9"
                      />
                    )}
                    </div>
                  )}
                  {kycManaged && (
                    <p className="text-[11px] font-semibold text-indigo-600">
                      {kycApprovedOnRecord ? "Verified with government records." : kycDocsHandled ? "Click Verify to check this number and upload the card." : "Click Verify to check this number."}
                    </p>
                  )}

                  {/* Attractive Drag/Drop Zone */}
                  <label className={`group border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center transition-all ${docStatus === "Approved"
                    ? "bg-white border-[#00a65a] cursor-not-allowed opacity-90"
                    : docStatus === "Rejected"
                      ? "bg-[#fafafa] border-[#eee] hover:border-rose-400 cursor-pointer"
                      : fileUrl
                        ? "bg-emerald-50/50 border-[#00a65a] cursor-pointer"
                        : "bg-white border-[#eee] hover:border-[#00a65a] hover:bg-emerald-50/20 cursor-pointer"
                    }`}>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      className="hidden"
                      onChange={(e) => handleFileUpload(e, item.field)}
                      disabled={investor.status === "Verified" || docStatus === "Approved" || (kycManaged && kycDocsHandled)}
                    />

                    {docStatus === "Approved" ? (
                      <div className="flex items-center gap-2 text-[#00a65a] font-extrabold text-xs">
                        <CheckCircle2 className="w-5 h-5 shrink-0 text-[#00a65a]" />
                        <span>VERIFIED & APPROVED BY ADMIN</span>
                      </div>
                    ) : docStatus === "Rejected" ? (
                      <div className="flex flex-col items-center text-center space-y-1 text-rose-600">
                        <Upload className="w-6 h-6 text-rose-600 group-hover:scale-110 transition-transform" />
                        <p className="text-xs font-bold">
                          Document Rejected by Admin. <span className="underline">Click to Re-upload PDF</span>
                        </p>
                        <p className="text-[11px] text-rose-500">PDF files only (Max 15MB limit)</p>
                      </div>
                    ) : fileUrl ? (
                      <div className="flex flex-col items-center gap-1 text-[#00a65a] font-bold text-xs">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 shrink-0" />
                          <span>PDF Document Attached</span>
                        </div>
                        <a 
                          href={fileUrl} 
                          target="_blank" 
                          rel="noreferrer" 
                          onClick={(e) => e.stopPropagation()} 
                          className="text-xs text-indigo-600 underline font-semibold mt-1 hover:text-indigo-800"
                        >
                          👁️ View Document
                        </a>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center text-center space-y-1">
                        <Upload className="w-6 h-6 text-[#00a65a] group-hover:scale-110 transition-transform" />
                        <p className="text-xs font-semibold text-zinc-700">
                          Click to upload <span className="text-[#00a65a] font-bold">PDF</span>
                        </p>
                        <p className="text-[11px] text-zinc-400">PDF files only (Max 15MB limit)</p>
                      </div>
                    )}
                  </label>
                </div>
              );
            })}

            {/* Bank Passbook & Account Details (Full Width Card) */}
            <div className="p-5 border rounded-xl bg-white border-[#eee] md:col-span-2 space-y-4 shadow-sm">
              <div className="flex justify-between items-center border-b border-[#eee] pb-2">
                <Label className="font-bold text-base text-zinc-900 flex items-center gap-2">
                  Bank Details & Passbook PDF *
                  <span className="text-[10px] bg-rose-50 text-rose-600 font-bold px-1.5 py-0.5 rounded border border-[#eee]">REQUIRED</span>
                </Label>
                {investor.docVerifications?.bankPassbook && (
                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${investor.docVerifications.bankPassbook === "Approved" ? "bg-emerald-50 text-[#00a65a] border border-[#eee]" :
                    investor.docVerifications.bankPassbook === "Rejected" ? "bg-rose-50 text-rose-600 border border-[#eee]" :
                      "bg-amber-50 text-amber-600 border border-[#eee]"
                    }`}>
                    {investor.docVerifications.bankPassbook}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input placeholder="Bank Name" value={kycDocs.bankName} onChange={(e) => setKycDocs({ ...kycDocs, bankName: e.target.value })} disabled={investor.status === "Verified" || investor.docVerifications?.bankPassbook === "Approved"} className="bg-white border-[#eee] disabled:opacity-75" />
                <Input placeholder="Account Number" value={kycDocs.accountNumber} onChange={(e) => setKycDocs({ ...kycDocs, accountNumber: e.target.value })} disabled={investor.status === "Verified" || investor.docVerifications?.bankPassbook === "Approved"} className="bg-white border-[#eee] disabled:opacity-75" />
                <Input placeholder="IFSC Code" value={kycDocs.ifscCode} onChange={(e) => setKycDocs({ ...kycDocs, ifscCode: e.target.value })} disabled={investor.status === "Verified" || investor.docVerifications?.bankPassbook === "Approved"} className="bg-white border-[#eee] disabled:opacity-75" />
                <Input placeholder="Branch Name" value={kycDocs.branchName} onChange={(e) => setKycDocs({ ...kycDocs, branchName: e.target.value })} disabled={investor.status === "Verified" || investor.docVerifications?.bankPassbook === "Approved"} className="bg-white border-[#eee] disabled:opacity-75" />
              </div>

              <label className={`group border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center transition-all ${investor.docVerifications?.bankPassbook === "Approved"
                ? "bg-white border-[#00a65a] cursor-not-allowed opacity-90"
                : investor.docVerifications?.bankPassbook === "Rejected"
                  ? "bg-[#fafafa] border-[#eee] hover:border-rose-400 cursor-pointer"
                  : kycDocs.bankPassbookUrl
                    ? "bg-emerald-50/50 border-[#00a65a] cursor-pointer"
                    : "bg-white border-[#eee] hover:border-[#00a65a] hover:bg-emerald-50/20 cursor-pointer"
                }`}>
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => handleFileUpload(e, "bankPassbookUrl")}
                  disabled={investor.status === "Verified" || investor.docVerifications?.bankPassbook === "Approved"}
                />

                {investor.docVerifications?.bankPassbook === "Approved" ? (
                  <div className="flex items-center gap-2 text-[#00a65a] font-extrabold text-xs">
                    <CheckCircle2 className="w-5 h-5 shrink-0 text-[#00a65a]" />
                    <span>BANK PASSBOOK VERIFIED & APPROVED BY ADMIN</span>
                  </div>
                ) : investor.docVerifications?.bankPassbook === "Rejected" ? (
                  <div className="flex flex-col items-center text-center space-y-1 text-rose-400">
                    <Upload className="w-6 h-6 text-rose-400 group-hover:scale-110 transition-transform" />
                    <p className="text-xs font-bold">
                      Bank Passbook Rejected by Admin. <span className="underline">Click to Re-upload PDF</span>
                    </p>
                    <p className="text-[11px] text-rose-300">PDF files only (Max 15MB limit)</p>
                  </div>
                ) : kycDocs.bankPassbookUrl ? (
                  <div className="flex items-center gap-2 text-emerald-500 font-bold text-xs">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span>Bank Passbook PDF Attached (Max 15MB)</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center text-center space-y-1">
                    <Upload className="w-6 h-6 text-indigo-500 group-hover:scale-110 transition-transform" />
                    <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Click to upload <span className="text-indigo-600 dark:text-indigo-400 font-bold">Bank Passbook / Cheque PDF</span>
                    </p>
                    <p className="text-[11px] text-zinc-400">Only PDF files up to 15MB accepted</p>
                  </div>
                )}
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Step 3: Bound / Bond Form Agreement */}
      <Card className="border-[#eee] bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg font-bold flex items-center gap-2 text-[#00a65a]">
            <ShieldCheck className="w-5 h-5" /> 3. Investor Legal Bond Agreement
          </CardTitle>
          <CardDescription>Review terms and check box with your signature to accept the investor bond.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="p-4 bg-white border border-[#eee] rounded-lg text-xs leading-relaxed max-h-56 overflow-y-auto font-mono text-zinc-700 whitespace-pre-wrap">
            {bondTemplate ? (
              bondTemplate
            ) : (
              <>
                <p className="font-bold text-sm mb-2 text-zinc-900">INVESTOR CAPITAL BOND AGREEMENT TERMS</p>
                <p>1. The Investor agrees to invest the specified amount (RS) into the capital fund.</p>
                <p>2. Monthly returns will be computed at the agreed rate ({investor.monthlyGrowthPercentage || 2.5}% per month) subject to verification.</p>
                <p>3. All uploaded KYC documents (Aadhar, PAN, Marksheets & Bank Details) are verified by Key Admin before activation.</p>
                <p>4. By checking the box below, the investor digitally signs and confirms all submitted information is accurate.</p>
              </>
            )}
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="bondCheck"
                checked={bondAccepted}
                onChange={(e) => setBondAccepted(e.target.checked)}
                disabled={investor.status === "Verified"}
                className="w-4 h-4 text-[#00a65a] rounded"
              />
              <label htmlFor="bondCheck" className="text-sm font-semibold cursor-pointer">
                I have read, understood, and accept all terms of the Investor Bond Agreement *
              </label>
            </div>

            <div className="max-w-md space-y-1.5">
              <Label htmlFor="sigText">Digital Signature (Enter Full Name) *</Label>
              <Input
                id="sigText"
                placeholder="Type your full name as signature"
                value={signatureText}
                onChange={(e) => setSignatureText(e.target.value)}
                disabled={investor.status === "Verified"}
                className="bg-white border-[#eee]"
              />
            </div>

            <DashboardPhotoSignatureUploader kycDocs={kycDocs} setKycDocs={setKycDocs} investor={investor} />
          </div>
        </CardContent>
      </Card>

      {/* Submit Button */}
      {investor.status !== "Verified" && (
        <div className="flex justify-end">
          <Button onClick={handleSubmitAll} disabled={saving} className="bg-[#134086] hover:bg-[#0f336c] text-white font-bold px-8 py-3 text-base">
            {saving ? "Submitting..." : "Submit All Details for Admin Verification"}
          </Button>
        </div>
      )}
      {/* Payment Bond Modal for verified investor */}
      {showBondModal && investor && (
        <PaymentBondModal
          investor={investor}
          onClose={() => setShowBondModal(false)}
        />
      )}
    </div>
  );
}
