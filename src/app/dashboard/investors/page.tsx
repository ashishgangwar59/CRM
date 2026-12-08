"use client";

import { KycStatusBadge, KycDetailsCard, useKycEnabled } from "@/components/kyc/KycAdmin";
import { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Search, Plus, CheckCircle, XCircle, Clock, ExternalLink, ShieldCheck, Eye, Edit3, UserCheck, TrendingUp, AlertCircle, Trash2, Award, FileText, Download, Loader2, ListFilter, Calendar, IndianRupee } from "lucide-react";
import PaymentBondModal from "./PaymentBondModal";
import DebentureFormModal from "./DebentureFormModal";
import { useDebounce } from "@/hooks/useDebounce";
import { getDaysBetweenDates } from "@/lib/dateUtils";

function getInvestorMaturityDates(inv: any): { issueDateObj: Date, matDateObj: Date } {
  let issueDateObj: Date;
  if (inv.investmentDate) {
    if (typeof inv.investmentDate === "string" && inv.investmentDate.includes("-") && inv.investmentDate.length === 10) {
      const [y, m, d] = inv.investmentDate.split("-").map(Number);
      issueDateObj = new Date(y, m - 1, d);
    } else {
      issueDateObj = new Date(inv.investmentDate);
    }
  } else {
    issueDateObj = inv.investmentDate ? new Date(inv.investmentDate) : new Date();
  }

  let matDateObj: Date;
  if (inv.bondMaturityDate) {
    matDateObj = new Date(inv.bondMaturityDate);
  } else {
    const maturityPeriodMonths = Number(inv.bondMaturityMonths) || 1;
    matDateObj = new Date(issueDateObj);
    matDateObj.setMonth(matDateObj.getMonth() + maturityPeriodMonths);
  }
  return { issueDateObj, matDateObj };
}

function calculateInvestorMaturityAmount(inv: any) {
  const amount = inv.investmentAmount || 0;
  const rate = inv.monthlyGrowthPercentage || 0;
  const days = getDaysBetweenDates(
    inv?.investmentDate,
    inv?.bondMaturityDate,
    true
  );
  const totalInterest = (amount * rate * days) / (100 * 30);
  return Math.round(amount + totalInterest) || 0;
}

export default function AdminInvestorsPage() {
  const [investors, setInvestors] = useState<any[]>([]);
  const kycEnabled = useKycEnabled();
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [maturityFilter, setMaturityFilter] = useState("");
  const [maturityMonth, setMaturityMonth] = useState("");
  const [maturityFrom, setMaturityFrom] = useState("");
  const [maturityTo, setMaturityTo] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterMonth, setFilterMonth] = useState("");
  const [filterDays, setFilterDays] = useState("");
  const [filterFromDate, setFilterFromDate] = useState("");
  const [filterToDate, setFilterToDate] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [employees, setEmployees] = useState<any[]>([]);
  const debouncedSearch = useDebounce(search, 500);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  // Modal / Detail state
  const [selectedInvestor, setSelectedInvestor] = useState<any>(null);
  const [previewDoc, setPreviewDoc] = useState<{ key?: string; title: string; url: string; sub?: string; currentStatus?: string; investorId?: string } | null>(null);

  const isPdf = (url: string) => {
    if (!url) return false;
    return url.startsWith("data:application/pdf") || url.toLowerCase().includes(".pdf");
  };

  const openInNewWindow = (url: string) => {
    if (!url) return;
    if (url.startsWith("data:")) {
      try {
        const arr = url.split(",");
        const mimeMatch = arr[0].match(/:(.*?);/);
        const mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const blob = new Blob([u8arr], { type: mime });
        const blobUrl = URL.createObjectURL(blob);
        const win = window.open(blobUrl, "_blank");
        if (!win) {
          alert("Popup blocked! Please allow popups for this site.");
        }
      } catch (e) {
        console.error(e);
        window.open(url, "_blank");
      }
    } else {
      window.open(url, "_blank");
    }
  };
  const [bondModalInvestor, setBondModalInvestor] = useState<any>(null);
  const [debentureModalInvestor, setDebentureModalInvestor] = useState<any>(null);
  const [bondAutoDownload, setBondAutoDownload] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [quickAddModal, setQuickAddModal] = useState<any>(null);
  const [quickAmount, setQuickAmount] = useState<number>(0);
  // Record cash received directly from an investor (Admin / Key Admin)
  const [cashModal, setCashModal] = useState<any>(null);
  const [cashBalance, setCashBalance] = useState<{ amountDue: number; amountPaid: number; pendingVerificationAmount: number; balance: number } | null>(null);
  const [cashForm, setCashForm] = useState({ amount: "", paymentDate: "", notes: "" });
  const [cashError, setCashError] = useState("");
  const [showEditModal, setShowEditModal] = useState(false);
  const [rejectReasonInput, setRejectReasonInput] = useState("");
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [showDateFilterModal, setShowDateFilterModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ message: string, type: "success" | "error" } | null>(null);

  const todayIST = () => new Date(Date.now() + 330 * 60 * 1000).toISOString().split("T")[0];

  const openCashModal = async (inv: any) => {
    setCashModal(inv);
    setCashBalance(null);
    setCashError("");
    setCashForm({ amount: "", paymentDate: todayIST(), notes: "" });
    try {
      const res = await fetch(`/api/payments/cash?investorId=${inv._id}`);
      const json = await res.json();
      if (json.success) {
        setCashBalance(json.data);
        setCashForm(f => ({ ...f, amount: json.data.balance > 0 ? String(json.data.balance) : "" }));
      } else {
        setCashError(json.error || "Could not load the balance.");
      }
    } catch {
      setCashError("Could not load the balance.");
    }
  };

  const submitCashPayment = async () => {
    if (!cashModal) return;
    setCashError("");
    const amount = Number(cashForm.amount);
    if (!amount || amount <= 0) return setCashError("Enter a valid amount.");
    if (!cashForm.paymentDate) return setCashError("Select the date the cash was received.");
    setSubmitting(true);
    try {
      const res = await fetch("/api/payments/cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ investorId: cashModal._id, amount, paymentDate: cashForm.paymentDate, notes: cashForm.notes }),
      });
      const json = await res.json();
      if (json.success) {
        setCashModal(null);
        setToastMsg({ message: json.message || "Cash payment recorded.", type: "success" });
        setTimeout(() => setToastMsg(null), 4000);
        fetchInvestors();
      } else {
        setCashError(json.error || "Failed to record the cash payment.");
      }
    } catch {
      setCashError("Failed to record the cash payment.");
    } finally {
      setSubmitting(false);
    }
  };

  const fetchFullInvestorData = async (invId: string) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/investors/me?id=${invId}`);
      const json = await res.json();
      if (json.success) return json.data;
      alert("Failed to load complete investor data");
      return null;
    } catch (e) {
      console.error(e);
      alert("Error fetching complete investor data");
      return null;
    } finally {
      setActionLoading(false);
    }
  };

  const handleDocVerifyGlobal = async (investorId: string, key: string, docStatus: "Approved" | "Rejected") => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/investors/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          investorId,
          docVerifications: { [key]: docStatus },
        }),
      });
      const json = await res.json();
      if (json.success) {
        setSelectedInvestor(json.data);
        fetchInvestors();
        setPreviewDoc(prev => prev && prev.key === key ? { ...prev, currentStatus: docStatus } : prev);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setSubmitting(false);
    }
  };

  // Fetch Role
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setRole(data.role);
        }
      })
      .catch((err) => console.error("Error fetching role:", err));
  }, []);

  useEffect(() => {
    fetch("/api/employees?status=Active&slim=true")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) setEmployees(data.data || []);
      })
      .catch(console.error);
  }, []);

  // New investor form
  const [addForm, setAddForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    investmentAmount: 0,
    monthlyGrowthPercentage: 1.33,
    investmentDate: new Date().toISOString().split("T")[0],
    bondMaturityDate: "",
    nomineeName: "",
    nomineeRelation: "",
    nomineeAge: "",
  });

  const [editForm, setEditForm] = useState({
    investorId: "",
    fullName: "",
    email: "",
    phone: "",
    investmentAmount: 0,
    monthlyGrowthPercentage: 2.5,
    investmentDate: "",
    bondMaturityDate: "",
    nomineeName: "",
    nomineeRelation: "",
    nomineeAge: "",
    status: "",
  });

  const maturityQuery =
    `${maturityFilter ? `&maturityStatus=${maturityFilter}` : ""}` +
    `${maturityMonth ? `&maturityMonth=${maturityMonth}` : ""}` +
    `${maturityFrom ? `&maturityFrom=${maturityFrom}` : ""}` +
    `${maturityTo ? `&maturityTo=${maturityTo}` : ""}`;
  const hasMaturityDateFilter = !!(maturityMonth || maturityFrom || maturityTo);

  const fetchInvestors = async () => {
    setLoading(true);
    try {
      const query = `?search=${encodeURIComponent(debouncedSearch)}${statusFilter ? `&status=${statusFilter}` : ""}${maturityQuery}${employeeFilter ? `&referralEmployeeId=${encodeURIComponent(employeeFilter)}` : ""}&date=${filterDate}&month=${filterMonth}&days=${filterDays}&fromDate=${filterFromDate}&toDate=${filterToDate}&page=${page}&limit=${limit}`;
      const res = await fetch(`/api/investors/me${query}`);
      const json = await res.json();
      if (json.success) {
        if (json.allInvestments) {
          setInvestors(json.allInvestments);
        } else if (Array.isArray(json.data)) {
          setInvestors(json.data);
        } else if (json.data) {
          setInvestors([json.data]);
        } else {
          setInvestors([]);
        }
        if (json.pagination) {
          setTotalPages(json.pagination.totalPages || 1);
          setTotalItems(json.pagination.total || 0);
        } else {
          setTotalPages(1);
          setTotalItems(json.allInvestments ? json.allInvestments.length : (Array.isArray(json.data) ? json.data.length : (json.data ? 1 : 0)));
        }
      }
    } catch (e) {
      console.error("Fetch Investors Error:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter, maturityFilter, maturityMonth, maturityFrom, maturityTo, employeeFilter, filterDate, filterMonth, filterDays, filterFromDate, filterToDate, limit]);

  useEffect(() => {
    fetchInvestors();
  }, [debouncedSearch, statusFilter, maturityFilter, maturityMonth, maturityFrom, maturityTo, employeeFilter, filterDate, filterMonth, filterDays, filterFromDate, filterToDate, page, limit]);

  const handleAddInvestor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await fetch("/api/investors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(addForm),
      });
      const json = await res.json();
      if (json.success) {
        setShowAddModal(false);
        setAddForm({
          fullName: "",
          email: "",
          phone: "",
          investmentAmount: 0,
          monthlyGrowthPercentage: 1.33,
          investmentDate: new Date().toISOString().split("T")[0],
          bondMaturityDate: "",
          nomineeName: "",
          nomineeRelation: "",
          nomineeAge: ""
        });
        fetchInvestors();
        setToastMsg({ message: "Successfully added investor!", type: "success" });
        setTimeout(() => setToastMsg(null), 3000);
      } else {
        setMsg(json.error || "Failed to create investor.");
      }
    } catch (err) {
      setMsg("Failed to create investor.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (investorId: string, status: "Verified" | "Rejected", rejectionReason?: string) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/investors/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ investorId, status, rejectionReason }),
      });
      const json = await res.json();
      if (json.success) {
        setSelectedInvestor(json.data);
        setShowRejectBox(false);
        setRejectReasonInput("");
        fetchInvestors();
        // Auto-open bond modal is disabled per user request
        // if (status === "Verified") {
        //   setBondAutoDownload(true);
        //   setBondModalInvestor(json.data);
        // }
      } else {
        alert(json.error || "Action failed");
      }
    } catch (err) {
      alert("Error updating status");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/investors/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const json = await res.json();
      if (json.success) {
        setShowEditModal(false);
        fetchInvestors();
        if (json.data) {
          setInvestors((prev) => prev.map((inv) => inv._id === json.data._id ? json.data : inv));
          if (selectedInvestor?._id === editForm.investorId) {
            setSelectedInvestor(json.data);
          }
          if (bondModalInvestor?._id === editForm.investorId) {
            setBondModalInvestor(json.data);
          }
        }
      } else {
        alert(json.error || "Failed to update investor");
      }
    } catch (e) {
      alert("Error updating investor");
    } finally {
      setSubmitting(false);
    }
  };



  const handleDeleteInvestor = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to permanently delete investor "${name}"? This action cannot be undone.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/investors/me?id=${id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        setInvestors((prev) => prev.filter((inv) => inv._id !== id));
        if (selectedInvestor?._id === id) setSelectedInvestor(null);
      } else {
        alert(json.error || "Failed to delete investor.");
      }
    } catch (e) {
      console.error(e);
      alert("Error deleting investor.");
    }
  };

  const exportToExcel = async () => {
    try {
      // Fetch ALL data matching current filters by setting a huge limit
      const res = await fetch(`/api/investors/me?page=1&limit=100000&search=${encodeURIComponent(debouncedSearch)}${statusFilter ? `&status=${statusFilter}` : ""}${maturityQuery}${employeeFilter ? `&referralEmployeeId=${encodeURIComponent(employeeFilter)}` : ""}&date=${filterDate}&month=${filterMonth}&days=${filterDays}&fromDate=${filterFromDate}&toDate=${filterToDate}`);
      const json = await res.json();

      let dataToExport: any[] = [];
      if (json.success && json.data) {
        dataToExport = Array.isArray(json.data) ? json.data : [json.data];
      }

      if (dataToExport.length === 0) {
        alert("No data available to export.");
        return;
      }

      const headers = [
        "Investor Code",
        "Full Name",
        "Email",
        "Phone",
        "Status",
        "Investment Amount (Rs)",
        "Monthly Growth (%)",
        "Investment Date",
        "Bond Maturity Date",
        "Bond Maturity Amount",
        "Referred By",
        "Created At"
      ];

      const csvRows = [headers.join(",")];

      dataToExport.forEach((inv) => {
        const code = inv.investorCode || "";
        const name = `"${(inv.fullName || "").replace(/"/g, '""')}"`;
        const email = `"${(inv.email || "").replace(/"/g, '""')}"`;
        const phone = `"${(inv.phone || "").replace(/"/g, '""')}"`;
        const status = inv.status || "";
        const amount = inv.investmentAmount || 0;
        const rate = inv.monthlyGrowthPercentage || 0;
        let issueDateObj: Date;
        if (inv.verifiedAt) {
          issueDateObj = new Date(inv.verifiedAt);
        } else if (inv.investmentDate) {
          if (typeof inv.investmentDate === "string" && inv.investmentDate.includes("-") && inv.investmentDate.length === 10) {
            const [y, m, d] = inv.investmentDate.split("-").map(Number);
            issueDateObj = new Date(y, m - 1, d);
          } else {
            issueDateObj = new Date(inv.investmentDate);
          }
        } else {
          issueDateObj = inv.createdAt ? new Date(inv.createdAt) : new Date();
        }

        const invDate = issueDateObj.toLocaleDateString("en-GB");

        let matDateObj: Date;
        if (inv.bondMaturityDate) {
          matDateObj = new Date(inv.bondMaturityDate);
        } else {
          const maturityPeriodMonths = Number(inv.bondMaturityMonths) || 1;
          matDateObj = new Date(issueDateObj);
          matDateObj.setMonth(matDateObj.getMonth() + maturityPeriodMonths);
        }
        const matDate = matDateObj.toLocaleDateString("en-GB");
        const maturityAmount = calculateInvestorMaturityAmount(inv);

        const referredBy = `"${(inv.referralEmployeeName || inv.debentureForm?.referralCode || "").replace(/"/g, '""')}"`;
        const created = inv.createdAt ? new Date(inv.createdAt).toLocaleDateString("en-GB") : "";

        csvRows.push([code, name, email, phone, status, amount, rate, invDate, matDate, maturityAmount, referredBy, created].join(","));
      });

      const csvString = csvRows.join("\n");
      const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Investors_Export_${new Date().toISOString().split("T")[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      console.error("Export error:", e);
      alert("Failed to export data.");
    }
  };




  return (
    <div className="space-y-6 w-full mx-auto pb-24">
      {/* Title bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Investor Management</h1>
          <p className="text-zinc-500 dark:text-zinc-400">Review investor KYC docs, verify bond agreements, and set monthly growth rates.</p>
        </div>

        <Button onClick={() => setShowAddModal(true)} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
          <Plus className="w-4 h-4 mr-2" /> Add Investor
        </Button>
      </div>

      {/* Search & Filter Controls */}
      <div className={`flex flex-col gap-4 bg-white dark:bg-zinc-900 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 transition-opacity ${loading ? "opacity-50 pointer-events-none" : ""}`}>
        <div className="flex flex-col xl:flex-row items-center gap-4 w-full">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
            <Input
              placeholder="Search Investor Name, Email, Phone, Code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <select
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            className="h-10 w-full rounded-md border border-zinc-300 bg-white px-3 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 xl:w-64"
            aria-label="Filter investors by employee"
          >
            <option value="">All employees / Direct investors</option>
            {employees.map((employee) => (
              <option key={employee._id} value={employee._id}>
                {`${employee.firstName || ""} ${employee.lastName || ""}`.trim()} {employee.employeeCode ? `(${employee.employeeCode})` : ""}
              </option>
            ))}
          </select>

          <select
            value={maturityFilter}
            onChange={(e) => setMaturityFilter(e.target.value)}
            className={`h-10 w-full rounded-md border px-3 text-sm xl:w-52 ${maturityFilter || hasMaturityDateFilter ? "border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-500/10 dark:text-indigo-300" : "border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"}`}
            aria-label="Filter investors by maturity"
          >
            <option value="">All Maturities</option>
            <option value="done">Maturity Done</option>
            <option value="today">Maturing Today</option>
            <option value="due_soon">Due in 7 Days</option>
            <option value="due_30">Due in 30 Days</option>
            <option value="due_90">Due in 90 Days</option>
            <option value="this_month">Maturing This Month</option>
            <option value="next_month">Maturing Next Month</option>
            <option value="upcoming">All Upcoming</option>
          </select>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setStatusFilter("")}
                className={`cursor-pointer p-2 rounded-full transition-colors ${statusFilter === "" ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100" : "text-zinc-400 hover:bg-zinc-50 hover:text-zinc-900 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100"}`}
              >
                <ListFilter className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-zinc-800 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-zinc-700">
                All Status
              </div>
            </div>

            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setStatusFilter("Pending")}
                className={`cursor-pointer p-2 rounded-full transition-colors ${statusFilter === "Pending" ? "bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400" : "text-zinc-400 hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-500/10 dark:hover:text-amber-500"}`}
              >
                <Clock className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-amber-600 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-amber-700">
                Pending
              </div>
            </div>

            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setStatusFilter("Verified")}
                className={`cursor-pointer p-2 rounded-full transition-colors ${statusFilter === "Verified" ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400" : "text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-500"}`}
              >
                <CheckCircle className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-emerald-600 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-emerald-700">
                Verified
              </div>
            </div>

            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setStatusFilter("Rejected")}
                className={`cursor-pointer p-2 rounded-full transition-colors ${statusFilter === "Rejected" ? "bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400" : "text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-500"}`}
              >
                <XCircle className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-rose-600 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-rose-700">
                Rejected
              </div>
            </div>

            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setStatusFilter(statusFilter === "DebentureForms" ? "" : "DebentureForms")}
                className={`cursor-pointer p-2 rounded-full transition-colors ${statusFilter === "DebentureForms" ? "bg-indigo-100 text-[#134086] dark:bg-indigo-500/20 dark:text-indigo-400" : "text-zinc-400 hover:bg-indigo-50 hover:text-[#134086] dark:hover:bg-indigo-500/10 dark:hover:text-indigo-400"}`}
              >
                <FileText className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-[#134086] text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-[#0f326a]">
                Debenture Forms
              </div>
            </div>

            {/* Maturity Done filter */}
            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setMaturityFilter(maturityFilter === "done" ? "" : "done")}
                className={`cursor-pointer p-2 rounded-full transition-colors ${maturityFilter === "done" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400" : "text-zinc-400 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-400"}`}
              >
                <CheckCircle className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-emerald-700 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-emerald-800">
                Maturity Done
              </div>
            </div>

            {/* Due Soon (within 7 days) filter */}
            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setMaturityFilter(maturityFilter === "due_soon" ? "" : "due_soon")}
                className={`cursor-pointer p-2 rounded-full transition-colors ${maturityFilter === "due_soon" ? "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400" : "text-zinc-400 hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-500/10 dark:hover:text-amber-400"}`}
              >
                <AlertCircle className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-amber-600 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-amber-700">
                Due in 7 Days
              </div>
            </div>
            <div className="relative group flex items-center justify-center">
              <button
                onClick={() => setShowDateFilterModal(true)}
                className={`cursor-pointer p-2 rounded-full transition-colors ${(filterDays || filterMonth || filterDate || filterFromDate || filterToDate || hasMaturityDateFilter) ? "bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400" : "text-zinc-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-400"}`}
              >
                <Calendar className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-indigo-600 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-indigo-700">
                Filter by Date
              </div>
            </div>
            <div className="relative group flex items-center justify-center">
              <button
                onClick={exportToExcel}
                className="cursor-pointer p-2 rounded-full transition-colors text-zinc-400 hover:bg-[#00a65a]/10 hover:text-[#00a65a] dark:hover:bg-[#00a65a]/20"
              >
                <Download className="w-5 h-5" />
              </button>
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-[#00a65a] text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-[#008f4d]">
                Export to Excel
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Investor Code & Name</TableHead>
                <TableHead>Contact Email / Phone</TableHead>
                <TableHead>Referred By</TableHead>
                <TableHead className="min-w-[130px] whitespace-nowrap">Investment Date</TableHead>
                <TableHead>Invest RS Amount</TableHead>
                <TableHead>Monthly Growth %</TableHead>
                <TableHead className="min-w-[140px] whitespace-nowrap">Maturity Date</TableHead>
                <TableHead>Maturity Rs</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Bond Agreement</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={11} className="text-center py-10">
                    <div className="flex flex-col items-center justify-center text-zinc-500">
                      <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mb-2" />
                      <span>Loading investors...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : investors.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={11} className="text-center py-10 text-zinc-500">No investors found.</TableCell>
                </TableRow>
              ) : (
                investors.map((inv) => {
                  const maturityAmount = calculateInvestorMaturityAmount(inv);
                  const { issueDateObj, matDateObj } = getInvestorMaturityDates(inv);
                  const formatDateFormatted = (d: Date) => {
                    if (!d || isNaN(d.getTime())) return "-";
                    const day = String(d.getDate()).padStart(2, '0');
                    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
                    const month = months[d.getMonth()];
                    const year = d.getFullYear();
                    return `${day}-${month}-${year}`;
                  };
                  const formattedInvestmentDate = formatDateFormatted(issueDateObj);
                  const formattedMaturityDate = formatDateFormatted(matDateObj);
                  const today = new Date();
                  today.setHours(0, 0, 0, 0);
                  const tempMat = new Date(matDateObj);
                  tempMat.setHours(0, 0, 0, 0);
                  const daysToMaturity = Math.round((tempMat.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                  // console.log(daysToMaturity)

                  // Maturity status badge logic
                  let maturityBadge: { text: string; cls: string; pulse?: boolean } | null = null;
                  if (inv.status === "Verified") {
                    if (daysToMaturity < 0) {
                      maturityBadge = { text: "Done", cls: "bg-emerald-50 text-emerald-700 border-emerald-300" };
                    } else if (daysToMaturity == 0) {
                      maturityBadge = { text: "Matures Today", cls: "bg-rose-50 text-rose-600 border-rose-300", pulse: true };
                    } else if (daysToMaturity <= 7) {
                      maturityBadge = { text: `Due in ${daysToMaturity}d`, cls: "bg-amber-50 text-amber-700 border-amber-300" };
                    }
                  }

                  return (
                    <TableRow key={inv._id}>
                      <TableCell>
                        <div>
                          <p className="font-bold text-zinc-900 dark:text-zinc-100">{inv.fullName}</p>
                          <span className="text-xs font-mono text-indigo-600 dark:text-indigo-400 font-semibold">{inv.investorCode}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{inv.email}</p>
                        <p className="text-xs text-zinc-500">{inv.phone}</p>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs font-bold text-[#134086] bg-blue-50 px-2 py-1 rounded border border-blue-200">
                          {inv.referralEmployeeName || "Direct / Self"}
                        </span>
                        {inv.debentureForm?.referralCode && (
                          <p className="mt-1 text-[11px] font-mono font-semibold text-zinc-500">Ref: {inv.debentureForm.referralCode}</p>
                        )}
                      </TableCell>
                      <TableCell className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 min-w-[130px] whitespace-nowrap">
                        {formattedInvestmentDate}
                      </TableCell>
                      <TableCell className="font-bold text-zinc-900 dark:text-zinc-100">
                        ₹{(inv.investmentAmount || 0).toLocaleString()}
                      </TableCell>
                      <TableCell className="font-bold text-emerald-600 dark:text-emerald-400">
                        {inv.monthlyGrowthPercentage || 1.33}% / mo
                      </TableCell>
                      <TableCell className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 min-w-[140px] whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <span>{formattedMaturityDate}</span>
                          {maturityBadge && (
                            <span className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border font-bold w-max shadow-sm ${maturityBadge.cls} ${maturityBadge.pulse ? 'animate-pulse' : ''}`}>
                              {daysToMaturity < 0 ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                              {maturityBadge.text}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1.5">
                          <span className="font-bold text-indigo-600 dark:text-indigo-400">
                            ₹{maturityAmount.toLocaleString()}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold shadow-sm ${inv.status === "Verified" ? "bg-[#00a65a] text-white" :
                            inv.status === "Rejected" ? "bg-rose-600 text-white" :
                              "bg-orange-500 text-white"
                            }`}>
                            {inv.status}
                          </span>
                          {kycEnabled && <div><KycStatusBadge kyc={inv.kycVerification} /></div>}
                          {(() => {
                            const ps = inv.payment?.status || "Unpaid";
                            const pending = inv.payment?.pendingVerificationAmount > 0;
                            const cls = ps === "Paid" ? "bg-emerald-100 text-emerald-700" : ps === "Partially Paid" ? "bg-sky-100 text-sky-700" : "bg-zinc-100 text-zinc-500";
                            return (
                              <div className="flex flex-wrap gap-1">
                                <span className={"inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold " + cls}>
                                  {ps}{ps === "Partially Paid" ? " ₹" + Number(inv.payment?.amountPaid || 0).toLocaleString("en-IN") : ""}
                                </span>
                                {pending && <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">UTR to verify</span>}
                              </div>
                            );
                          })()}
                          {inv.docVerifications && (
                            <p className="text-[11px] text-zinc-500 font-medium">
                              Docs: <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                {["aadhar", "pan", "bankPassbook"].filter(k => inv.docVerifications?.[k as keyof typeof inv.docVerifications] === "Approved").length} / 3
                              </span> Approved
                            </p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {inv.bondAgreement?.accepted ? (
                          <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                            <CheckCircle className="w-3.5 h-3.5" /> Accepted ({inv.bondAgreement.signatureText})
                          </span>
                        ) : (
                          <span className="text-xs text-zinc-400 font-medium">Not Accepted</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="relative group flex items-center justify-center">
                            <button
                              onClick={() => setQuickAddModal(inv)}
                              className="cursor-pointer p-1.5 text-zinc-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-500/10 rounded transition-colors"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-zinc-800 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-zinc-700">
                              Add Investment
                            </div>
                          </div>
                          <div className="relative group flex items-center justify-center">
                            <button
                              onClick={async () => {
                                const fullData = await fetchFullInvestorData(inv._id);
                                if (fullData) setDebentureModalInvestor(fullData);
                              }}
                              className="cursor-pointer p-1.5 text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 rounded transition-colors"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-zinc-800 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-zinc-700">
                              View Form
                            </div>
                          </div>
                          <div className="relative group flex items-center justify-center">
                            <button
                              onClick={async () => {
                                const fullData = await fetchFullInvestorData(inv._id);
                                if (fullData) setSelectedInvestor(fullData);
                              }}
                              className="cursor-pointer p-1.5 text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 rounded transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-zinc-800 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-zinc-700">
                              View & Verify
                            </div>
                          </div>
                          <div className="relative group flex items-center justify-center">
                            <button
                              onClick={async () => {
                                const fullData = await fetchFullInvestorData(inv._id);
                                if (fullData) {
                                  setEditForm({
                                    investorId: fullData._id,
                                    fullName: fullData.fullName,
                                    email: fullData.email,
                                    phone: fullData.phone,
                                    investmentAmount: fullData.investmentAmount || 0,
                                    monthlyGrowthPercentage: fullData.monthlyGrowthPercentage || 1.33,
                                    investmentDate: fullData.investmentDate || (fullData.verifiedAt ? new Date(fullData.verifiedAt).toISOString().split("T")[0] : new Date(fullData.createdAt).toISOString().split("T")[0]),
                                    bondMaturityDate: fullData.bondMaturityDate || "",
                                    nomineeName: fullData.debentureForm?.nomineeName || fullData.nomineeName || "",
                                    nomineeRelation: fullData.debentureForm?.nomineeRelation || fullData.nomineeRelation || "",
                                    nomineeAge: fullData.debentureForm?.nomineeAge || fullData.nomineeAge || "",
                                    status: fullData.status || "",
                                  });
                                  setShowEditModal(true);
                                }
                              }}
                              className="cursor-pointer p-1.5 text-zinc-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-500/10 rounded transition-colors"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-zinc-800 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-zinc-700">
                              Edit Profile
                            </div>
                          </div>
                          {(role === "ADMIN" || role === "KEY_ADMIN") && inv.payment?.status !== "Paid" && (
                            <div className="relative group flex items-center justify-center">
                              <button
                                onClick={() => openCashModal(inv)}
                                className="cursor-pointer p-1.5 text-zinc-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 rounded transition-colors"
                              >
                                <IndianRupee className="w-4 h-4" />
                              </button>
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-zinc-800 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-zinc-700">
                                Record Cash Payment
                              </div>
                            </div>
                          )}
                          {(role === "ADMIN" || role === "KEY_ADMIN") && (
                            <div className="relative group flex items-center justify-center">
                              <button
                                onClick={() => handleDeleteInvestor(inv._id, inv.fullName)}
                                className="cursor-pointer p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-rose-600 text-white text-[10px] rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none z-10 font-medium tracking-wide shadow-xl border border-rose-700">
                                Delete
                              </div>
                            </div>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4} className="text-right font-bold text-lg">Total:</TableCell>
                <TableCell className="font-bold text-lg text-zinc-900 dark:text-zinc-100">
                  ₹{investors.reduce((sum, inv) => sum + (inv.investmentAmount || 0), 0).toLocaleString()}
                </TableCell>
                <TableCell></TableCell>
                <TableCell></TableCell>
                <TableCell className="font-bold text-lg text-indigo-600 dark:text-indigo-400">
                  ₹{investors.reduce((sum, inv) => sum + calculateInvestorMaturityAmount(inv), 0).toLocaleString()}
                </TableCell>
                <TableCell colSpan={3}></TableCell>
              </TableRow>
            </TableFooter>
          </Table>

          {/* Pagination Controls */}
          <div className="flex items-center justify-between p-4 border-t border-zinc-200 dark:border-zinc-800 text-sm text-zinc-500">
            <div className="flex items-center space-x-2">
              <span>Show</span>
              <select
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:text-zinc-50"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span>entries (Total: {totalItems})</span>
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(prev => Math.max(1, prev - 1))}
              >
                Previous
              </Button>
              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage(prev => Math.min(totalPages, prev + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* --- View & Verify KYC Modal --- */}
      {selectedInvestor && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden text-zinc-900 dark:text-zinc-100 shadow-2xl">
            <div className="flex justify-between items-start border-b pb-4 px-6 pt-6 dark:border-zinc-800 shrink-0">
              <div>
                <h2 className="text-2xl font-bold">{selectedInvestor.fullName}</h2>
                <p className="text-xs text-zinc-500 font-mono">{selectedInvestor.investorCode} • {selectedInvestor.email} • {selectedInvestor.phone}</p>
                <p className="text-xs text-zinc-500 font-mono mt-1">
                  <b>Aadhar:</b> {selectedInvestor.kycDocs?.aadharNumber || "N/A"} • <b>PAN:</b> {selectedInvestor.kycDocs?.panNumber || "N/A"}
                </p>
              </div>
              <Button variant="ghost" onClick={() => setSelectedInvestor(null)}>✕</Button>
            </div>

            <div className="overflow-y-auto flex-1 p-6 space-y-6">

              {/* Financial & Referral Details */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-zinc-50 dark:bg-zinc-950 p-4 rounded-lg border border-zinc-200 dark:border-zinc-800">
                <div>
                  <p className="text-xs text-zinc-500 font-semibold uppercase">Invested RS Amount</p>
                  <p className="text-xl font-black text-[#00a65a]">₹{(selectedInvestor.investmentAmount || 0).toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500 font-semibold uppercase">Monthly Growth Rate</p>
                  <p className="text-xl font-black text-[#134086]">{selectedInvestor.monthlyGrowthPercentage || 1.33}% / mo</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500 font-semibold uppercase">Referred By Employee</p>
                  <p className="text-sm font-extrabold text-[#134086]">
                    {selectedInvestor.referralEmployeeName || "Self Signup / Direct"}
                  </p>
                  {selectedInvestor.debentureForm?.referralCode && (
                    <p className="text-xs font-mono font-semibold text-zinc-500">Referral Code: {selectedInvestor.debentureForm.referralCode}</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-zinc-500 font-semibold uppercase">Status</p>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold text-white ${selectedInvestor.status === "Verified" ? "bg-[#00a65a]" :
                    selectedInvestor.status === "Rejected" ? "bg-rose-600" :
                      "bg-orange-500"
                    }`}>
                    {selectedInvestor.status}
                  </span>
                </div>
              </div>

              {/* Payment Bond Maturity Calculation Summary */}
              {(() => {

                const principal = Number(selectedInvestor.investmentAmount) || 0;
                const rate = Number(selectedInvestor.monthlyGrowthPercentage);
                // const months = Number(selectedInvestor.bondMaturityMonths);
                const days = getDaysBetweenDates(
                  selectedInvestor?.investmentDate,
                  selectedInvestor?.bondMaturityDate,
                  true
                );
                let issueDateObj: Date;
                if (selectedInvestor.verifiedAt) {
                  issueDateObj = new Date(selectedInvestor.verifiedAt);
                } else if (selectedInvestor.investmentDate) {
                  if (typeof selectedInvestor.investmentDate === "string" && selectedInvestor.investmentDate.includes("-") && selectedInvestor.investmentDate.length === 10) {
                    const [y, m, d] = selectedInvestor.investmentDate.split("-").map(Number);
                    issueDateObj = new Date(y, m - 1, d);
                  } else {
                    issueDateObj = new Date(selectedInvestor.investmentDate);
                  }
                } else {
                  issueDateObj = new Date(selectedInvestor.createdAt);
                }

                let maturityDateObj: Date;
                // let days = 0; // fallback
                let months = Number(selectedInvestor.bondMaturityMonths) || 1;
                let totalInterest = 0;

                if (selectedInvestor.bondMaturityDate) {
                  maturityDateObj = new Date(selectedInvestor.bondMaturityDate);


                  totalInterest = (principal * rate * days / (100 * 30));
                } else {
                  maturityDateObj = new Date(issueDateObj);
                  maturityDateObj.setMonth(maturityDateObj.getMonth() + months);
                  totalInterest = (principal * rate * days / (100 * 30));
                }

                const issueDateStr = issueDateObj.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
                const maturityDateStr = maturityDateObj.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });

                const getFormattedPeriod = (startDate: Date, endDate: Date, totalDays: number) => {
                  let years = endDate.getFullYear() - startDate.getFullYear();

                  let tempDate = new Date(startDate);
                  tempDate.setFullYear(startDate.getFullYear() + years);

                  if (tempDate.getTime() > endDate.getTime()) {
                    years--;
                    tempDate = new Date(startDate);
                    tempDate.setFullYear(startDate.getFullYear() + years);
                  }

                  if (years > 0) {
                    const remainingDays = Math.round((endDate.getTime() - tempDate.getTime()) / (1000 * 60 * 60 * 24));
                    let text = `${years} Year${years > 1 ? 's' : ''}`;
                    if (remainingDays > 0) {
                      text += ` ${remainingDays} Day${remainingDays > 1 ? 's' : ''}`;
                    }
                    return `${totalDays} Days (${text})`;
                  } else {
                    return `${totalDays} Days `;
                  }
                };
                const periodText = getFormattedPeriod(issueDateObj, maturityDateObj, days);

                const maturityAmount = principal + totalInterest;


                return (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-amber-50/50 dark:bg-amber-950/20 p-4 rounded-lg border border-amber-200 dark:border-amber-800/40">
                    <div>
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold uppercase">Investment Date</p>
                      <p className="font-bold font-mono text-zinc-900 dark:text-zinc-100">{issueDateStr}</p>
                    </div>
                    <div>
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold uppercase">Maturity Period</p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{periodText}</p>
                    </div>
                    <div>
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold uppercase">Maturity Date</p>
                      <p className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{maturityDateStr}</p>
                    </div>
                    <div>
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold uppercase">Amount Payable on Maturity</p>
                      <p className="text-sm font-black text-rose-600 dark:text-rose-400">₹{Math.round(maturityAmount)}/-</p>
                    </div>
                  </div>
                );
              })()}

              {/* Debenture Form Details (If submitted via Debenture Form) */}
              {selectedInvestor.debentureForm && (
                <div className="p-4 border border-[#eee] bg-white rounded-lg space-y-3 shadow-sm">
                  <div className="flex justify-between items-center border-b pb-2">
                    <h4 className="font-bold text-sm text-[#134086]">Debenture Application Form Details</h4>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-mono font-bold bg-blue-50 text-[#134086] px-2 py-0.5 rounded border border-blue-200">
                        App No: {selectedInvestor.debentureForm.applicationNo || "N/A"}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => setDebentureModalInvestor(selectedInvestor)}
                        className="bg-[#134086] hover:bg-[#134086] text-white font-bold text-xs h-7 px-2.5"
                      >
                        <FileText className="w-3.5 h-3.5 mr-1" /> View Full Sheet Form
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-zinc-500">Father/Spouse:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.fatherSpouseName || "N/A"}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">DOB:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.dob || "N/A"}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Address:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.address || "N/A"}, {selectedInvestor.debentureForm.city} ({selectedInvestor.debentureForm.pinCode})</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Occupation:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.occupation || "N/A"}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Debenture Type:</span>
                      <p className="font-bold text-[#134086]">{selectedInvestor.debentureForm.typeOfDebenture || "Secured"}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Applied Count:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.noOfDebentures} @ ₹{selectedInvestor.debentureForm.faceValue}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Payment Mode:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.modeOfPayment} (UTR: {selectedInvestor.debentureForm.transactionUtrNo || "N/A"})</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Bank:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.drawnOnBank || "N/A"}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Nominee Name:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.nomineeName || selectedInvestor.nomineeName || "N/A"}</p>
                    </div>
                    <div>
                      <span className="text-zinc-500">Nominee Relation:</span>
                      <p className="font-bold">{selectedInvestor.debentureForm.nomineeRelation || selectedInvestor.nomineeRelation || "N/A"}{selectedInvestor.debentureForm.nomineeAge ? ` (${selectedInvestor.debentureForm.nomineeAge})` : ""}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Government KYC verification details + manual override (only when KYC is enabled in Settings) */}
              {kycEnabled && (
                <KycDetailsCard
                  investorId={selectedInvestor._id}
                  kyc={selectedInvestor.kycVerification}
                  canOverride={["ADMIN", "KEY_ADMIN", "KEYADMIN"].includes(String(role || "").toUpperCase())}
                  onUpdated={(updated) => {
                    setSelectedInvestor((prev: any) => ({ ...prev, kycVerification: updated.kycVerification }));
                    fetchInvestors();
                  }}
                />
              )}

              {/* Uploaded Documents Check List with One-by-One Verification */}
              <div className="space-y-3">
                <h3 className="font-bold text-sm uppercase tracking-wider text-zinc-500">Uploaded KYC Documents & One-by-One Verification</h3>

                <div className="grid grid-cols-1 gap-3 text-sm">
                  {[
                    { key: "aadhar", title: "Aadhar Card", sub: `Name: ${selectedInvestor.fullName} | DOB: ${selectedInvestor.debentureForm?.dob || selectedInvestor.dateOfBirth || "N/A"} | Aadhar No: ${selectedInvestor.kycDocs?.aadharNumber || "N/A"}`, url: selectedInvestor.kycDocs?.aadharDocUrl, req: true },
                    { key: "pan", title: "PAN Card", sub: `Name: ${selectedInvestor.fullName} | Father/Spouse: ${selectedInvestor.debentureForm?.fatherSpouseName || "N/A"} | DOB: ${selectedInvestor.debentureForm?.dob || selectedInvestor.dateOfBirth || "N/A"} | PAN No: ${selectedInvestor.kycDocs?.panNumber || "N/A"}`, url: selectedInvestor.kycDocs?.panDocUrl, req: true },
                    { key: "marksheet10th", title: "10th Marksheet", sub: `Name: ${selectedInvestor.fullName} | DOB: ${selectedInvestor.debentureForm?.dob || selectedInvestor.dateOfBirth || "N/A"}`, url: selectedInvestor.kycDocs?.marksheet10thUrl, req: false },
                    { key: "marksheet12th", title: "12th Marksheet", sub: `Name: ${selectedInvestor.fullName} | DOB: ${selectedInvestor.debentureForm?.dob || selectedInvestor.dateOfBirth || "N/A"}`, url: selectedInvestor.kycDocs?.marksheet12thUrl, req: false },
                    { key: "graduation", title: "Graduation Marksheet", sub: `Name: ${selectedInvestor.fullName}`, url: selectedInvestor.kycDocs?.graduationUrl, req: false },
                    { key: "postGraduation", title: "Post Graduation Marksheet", sub: `Name: ${selectedInvestor.fullName}`, url: selectedInvestor.kycDocs?.postGraduationUrl, req: false },
                    { key: "bankPassbook", title: "Bank Passbook / Cheque", sub: `Name: ${selectedInvestor.fullName} | Bank: ${selectedInvestor.kycDocs?.bankName || "N/A"} | Ac: ${selectedInvestor.kycDocs?.accountNumber || "N/A"} | IFSC: ${selectedInvestor.kycDocs?.ifscCode || "N/A"}`, url: selectedInvestor.kycDocs?.bankPassbookUrl, req: true },
                    { key: "signature", title: "Applicant Signature", sub: `Name: ${selectedInvestor.fullName}`, url: selectedInvestor.debentureForm?.signatureUrl || selectedInvestor.kycDocs?.signatureUrl || selectedInvestor.signatureUrl, req: false },
                  ].map((docItem) => {
                    const currentStatus = selectedInvestor.docVerifications?.[docItem.key as keyof typeof selectedInvestor.docVerifications] || "Pending";

                    const handleDocVerifyLocal = (status: "Approved" | "Rejected") => handleDocVerifyGlobal(selectedInvestor._id, docItem.key, status);

                    return (
                      <div key={docItem.key} className="p-3.5 border rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold">{docItem.title}</p>
                            {docItem.sub && <span className="text-xs text-zinc-500 font-mono">({docItem.sub})</span>}
                            {docItem.req && <span className="text-[10px] bg-[#134086] text-white font-bold px-1.5 py-0.5 rounded">MANDATORY</span>}
                          </div>
                          {docItem.key !== "signature" && (
                            <div className="flex items-center gap-2 mt-1">
                              <span className={`text-xs font-bold px-2.5 py-1 rounded-md flex items-center gap-1 ${currentStatus === "Approved" ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30" :
                                currentStatus === "Rejected" ? "bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30" :
                                  "bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                                }`}>
                                {currentStatus === "Approved" && <CheckCircle className="w-3.5 h-3.5" />}
                                {currentStatus === "Rejected" && <XCircle className="w-3.5 h-3.5" />}
                                Status: {currentStatus}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          {docItem.url ? (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc({
                                key: docItem.key,
                                title: docItem.title,
                                url: docItem.url,
                                sub: docItem.sub,
                                currentStatus,
                                investorId: selectedInvestor._id
                              })}
                              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" /> View File
                            </button>
                          ) : (
                            <span className="text-xs text-white font-semibold bg-rose-400 px-2.5 py-1 rounded border border-rose-800">
                              Missing / Not Uploaded
                            </span>
                          )}

                          {docItem.key !== "signature" && (
                            <div className="flex items-center gap-1.5">
                              {(() => {
                                const isVerifiedReadOnly = selectedInvestor.status === "Verified" && role !== "ADMIN" && role !== "KEY_ADMIN";
                                return (
                                  <>
                                    <Button
                                      size="sm"
                                      disabled={submitting || !docItem.url || isVerifiedReadOnly}
                                      onClick={() => handleDocVerifyLocal("Approved")}
                                      className={`font-bold h-8 px-3 text-xs ${!docItem.url || isVerifiedReadOnly
                                        ? "bg-zinc-300 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed border-zinc-300"
                                        : currentStatus === "Approved"
                                          ? "bg-emerald-600 text-white  shadow-sm"
                                          : "bg-emerald-700/80 hover:bg-emerald-600 text-white opacity-90"
                                        }`}
                                    >
                                      <CheckCircle className="w-3.5 h-3.5 mr-1" /> {currentStatus === "Approved" ? "Approved ✔" : "Approve"}
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={submitting || !docItem.url || isVerifiedReadOnly}
                                      onClick={() => handleDocVerifyLocal("Rejected")}
                                      className={`h-8 px-3 text-xs font-bold ${!docItem.url || isVerifiedReadOnly
                                        ? "bg-zinc-200 dark:bg-zinc-800 text-zinc-400 cursor-not-allowed border-zinc-300"
                                        : currentStatus === "Rejected"
                                          ? "bg-rose-600 text-white border-rose-600 ring-2 ring-rose-400"
                                          : "bg-[#eee] text-rose-600 border-[#eee] hover:bg-rose-100"
                                        }`}
                                    >
                                      <XCircle className="w-3.5 h-3.5 mr-1" /> {currentStatus === "Rejected" ? "Rejected ❌" : "Reject"}
                                    </Button>
                                  </>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bond Agreement Status */}
              <div className="p-4 border rounded-lg bg-zinc-50 dark:bg-zinc-950 dark:border-zinc-800 space-y-1">
                <h4 className="font-bold text-sm">Bond Agreement Verification</h4>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Bond Checkbox Accepted: <span className="font-bold">{selectedInvestor.bondAgreement?.accepted ? "YES ✔" : "NO ❌"}</span>
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Digital Signature: <span className="font-bold font-mono">{selectedInvestor.bondAgreement?.signatureText || "N/A"}</span>
                </p>
              </div>

              {/* Reject reason box */}
              {showRejectBox && (
                <div className="space-y-2 p-4 border border-rose-300 bg-rose-50 dark:bg-rose-950/20 rounded-lg">
                  <Label className="text-rose-700 font-bold">Reason for Rejection *</Label>
                  <Input
                    placeholder="Enter rejection reason (e.g. Aadhar doc unreadable)"
                    value={rejectReasonInput}
                    onChange={(e) => setRejectReasonInput(e.target.value)}
                  />
                  <Button
                    size="sm"
                    className="bg-rose-600 hover:bg-rose-500 text-white font-bold"
                    onClick={() => handleUpdateStatus(selectedInvestor._id, "Rejected", rejectReasonInput)}
                    disabled={submitting || !rejectReasonInput.trim()}
                  >
                    Confirm Rejection
                  </Button>
                </div>
              )}

              {/* Admin verification actions */}
              {(() => {
                const hasUploadedDocs = !!(
                  selectedInvestor.kycDocs?.aadharDocUrl ||
                  selectedInvestor.kycDocs?.panDocUrl ||
                  selectedInvestor.kycDocs?.marksheet10thUrl ||
                  selectedInvestor.kycDocs?.marksheet12thUrl ||
                  selectedInvestor.kycDocs?.bankPassbookUrl
                );
                const hasAllMandatoryUploaded = !!(
                  selectedInvestor.kycDocs?.aadharDocUrl &&
                  selectedInvestor.kycDocs?.panDocUrl &&
                  selectedInvestor.kycDocs?.marksheet10thUrl &&
                  selectedInvestor.kycDocs?.marksheet12thUrl &&
                  selectedInvestor.kycDocs?.bankPassbookUrl
                );

                return (
                  <div className="space-y-2 border-t pt-4 dark:border-zinc-800">
                    {!hasUploadedDocs && (
                      <p className="text-xs text-rose-500 font-semibold text-right">
                        ⚠️ Investor has not uploaded any documents yet. Verification controls disabled.
                      </p>
                    )}
                    {hasUploadedDocs && !hasAllMandatoryUploaded && (
                      <p className="text-xs text-amber-500 font-semibold text-right">
                        ⚠️ Some mandatory documents are still missing from the investor.
                      </p>
                    )}

                    {(() => {
                      const isVerifiedReadOnly = selectedInvestor.status === "Verified" && role !== "ADMIN" && role !== "KEY_ADMIN";
                      return (
                        <div className="flex justify-end gap-3">
                          <Button
                            variant="outline"
                            className={`bg-[#eee] text-rose-600 border-[#eee] hover:bg-rose-100 font-bold ${!hasUploadedDocs || isVerifiedReadOnly ? "opacity-50 cursor-not-allowed" : ""
                              }`}
                            onClick={() => setShowRejectBox(!showRejectBox)}
                            disabled={submitting || !hasUploadedDocs || isVerifiedReadOnly}
                          >
                            Reject Investor Docs
                          </Button>
                          {(role === "ADMIN" || role === "KEY_ADMIN") ? (
                            <Button
                              className={`bg-emerald-600 hover:bg-emerald-500 text-white font-bold ${!hasAllMandatoryUploaded ? "opacity-50 cursor-not-allowed" : ""
                                }`}
                              onClick={() => handleUpdateStatus(selectedInvestor._id, "Verified")}
                              disabled={submitting || !hasAllMandatoryUploaded}
                            >
                              <CheckCircle className="w-4 h-4 mr-2" /> Verify All Docs & Approve
                            </Button>) : ""}
                          {(selectedInvestor.status === "Verified" || hasAllMandatoryUploaded) && (role === "ADMIN" || role === "KEY_ADMIN") && (
                            <Button
                              className="bg-amber-500 hover:bg-amber-600 text-white font-black shadow-md"
                              onClick={() => setBondModalInvestor(selectedInvestor)}
                            >
                              <Award className="w-4 h-4 mr-2" /> Download Payment Bond (PDF)
                            </Button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* --- Payment Bond Certificate PDF Modal --- */}
      {bondModalInvestor && (
        <PaymentBondModal
          investor={bondModalInvestor}
          autoDownload={bondAutoDownload}
          onClose={() => { setBondModalInvestor(null); setBondAutoDownload(false); }}
        />
      )}

      {/* --- Filled Physical Sheet Debenture Application Form Modal --- */}
      {debentureModalInvestor && (
        <DebentureFormModal
          investor={debentureModalInvestor}
          role={role}
          onClose={() => setDebentureModalInvestor(null)}
          onUpdate={() => {
            setDebentureModalInvestor(null);
            fetchInvestors();
          }}
        />
      )}

      {/* --- Record Cash Payment Modal (Admin / Key Admin) --- */}
      {cashModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 max-w-md w-full shadow-2xl border border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex items-start justify-between">
              <h2 className="text-xl font-bold text-[#134086] dark:text-indigo-400 flex items-center gap-2">
                <IndianRupee className="w-5 h-5" /> Record Cash Payment
              </h2>
              <Button variant="ghost" onClick={() => setCashModal(null)}>✕</Button>
            </div>
            <p className="text-sm text-zinc-500">
              Cash received directly from <strong>{cashModal.fullName}</strong> ({cashModal.investorCode}).
              It is saved as <strong>Paid</strong> with a receipt and counts as business for{" "}
              <strong>{cashModal.referralEmployeeName || "no employee (Direct / Self)"}</strong> in the month of the cash date.
            </p>

            {cashBalance ? (
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-zinc-50 dark:bg-zinc-800 p-2">
                  <div className="text-zinc-500">Investment</div>
                  <div className="font-bold">₹{Number(cashBalance.amountDue).toLocaleString("en-IN")}</div>
                </div>
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-500/10 p-2">
                  <div className="text-zinc-500">Paid</div>
                  <div className="font-bold text-emerald-700">₹{Number(cashBalance.amountPaid).toLocaleString("en-IN")}</div>
                </div>
                <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 p-2">
                  <div className="text-zinc-500">Balance</div>
                  <div className="font-bold text-amber-700">₹{Number(cashBalance.balance).toLocaleString("en-IN")}</div>
                </div>
              </div>
            ) : !cashError ? (
              <p className="text-sm text-zinc-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading balance...</p>
            ) : null}
            {cashBalance && cashBalance.pendingVerificationAmount > 0 && (
              <p className="text-xs text-amber-700">₹{Number(cashBalance.pendingVerificationAmount).toLocaleString("en-IN")} is waiting for UTR verification and is not included in the balance.</p>
            )}

            <div className="space-y-2">
              <Label>Cash Amount (₹) *</Label>
              <Input
                type="number"
                min={1}
                max={cashBalance?.balance || undefined}
                value={cashForm.amount}
                onChange={(e) => setCashForm({ ...cashForm, amount: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Cash Received On *</Label>
              <Input
                type="date"
                max={todayIST()}
                value={cashForm.paymentDate}
                onChange={(e) => setCashForm({ ...cashForm, paymentDate: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Notes (optional)</Label>
              <Input
                placeholder="e.g. Received by branch cashier, cash receipt no."
                maxLength={300}
                value={cashForm.notes}
                onChange={(e) => setCashForm({ ...cashForm, notes: e.target.value })}
              />
            </div>

            {cashError && <p className="text-sm text-rose-600">{cashError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCashModal(null)}>Cancel</Button>
              <Button
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={submitCashPayment}
                disabled={submitting || !cashBalance || cashBalance.balance <= 0}
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Record as Paid"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* --- Quick Investment Modal (Admin acting on behalf) --- */}
      {quickAddModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-900 rounded-xl p-6 max-w-md w-full shadow-2xl border border-zinc-200 dark:border-zinc-800 space-y-4">
            <h2 className="text-xl font-bold text-[#134086] dark:text-indigo-400">Quick Investment</h2>
            <p className="text-sm text-zinc-500">
              Enter the amount for a new investment on behalf of <strong>{quickAddModal.fullName}</strong>.
            </p>
            <div className="space-y-2">
              <Label>Investment Amount (₹)</Label>
              <Input
                type="number"
                placeholder="e.g. 50000"
                value={quickAmount || ""}
                onChange={(e) => setQuickAmount(Number(e.target.value))}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => { setQuickAddModal(null); setQuickAmount(0); }}>
                Cancel
              </Button>
              <Button
                className="bg-[#134086] hover:bg-[#0c1c3d] text-white"
                onClick={async () => {
                  if (!quickAmount || quickAmount <= 0) {
                    alert("Please enter a valid investment amount.");
                    return;
                  }
                  setSubmitting(true);
                  try {
                    const payload = {
                      fullName: quickAddModal.fullName,
                      email: quickAddModal.email,
                      phone: quickAddModal.phone,
                      noOfDebentures: 1,
                      faceValue: quickAmount,
                      totalApplicationAmount: quickAmount,
                      investmentDate: new Date().toISOString().split("T")[0],
                      bondMaturityDate: "",
                      monthlyGrowthPercentage: quickAddModal.monthlyGrowthPercentage || 1.333,
                      panNumber: quickAddModal.kycDocs?.panNumber || "PANPENDING",
                      // Keep the same referring employee so the new investment counts as their business.
                      refEmpCode: quickAddModal.debentureForm?.referralCode || "",
                    };
                    const res = await fetch("/api/debenture-application", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(payload),
                    });
                    const json = await res.json();
                    if (json.success) {
                      setQuickAddModal(null);
                      setQuickAmount(0);
                      fetchInvestors();
                    } else {
                      alert(json.error || "Failed to add investment.");
                    }
                  } catch (e) {
                    alert("Error adding investment.");
                  } finally {
                    setSubmitting(false);
                  }
                }}
                disabled={submitting}
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Submit"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* --- Add Investor Modal --- */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex justify-between items-center border-b pb-3 px-6 pt-6 dark:border-zinc-800 shrink-0">
              <h2 className="text-xl font-bold">Add New Investor</h2>
              <Button variant="ghost" onClick={() => setShowAddModal(false)}>✕</Button>
            </div>
            <div className="overflow-y-auto flex-1 p-6 space-y-4">

              {msg && <p className="text-xs text-rose-500">{msg}</p>}

              <form onSubmit={handleAddInvestor} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Full Name <span className="text-rose-500">*</span></Label>
                  <Input required className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.fullName} onChange={(e) => setAddForm({ ...addForm, fullName: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Email <span className="text-rose-500">*</span></Label>
                  <Input type="email" required className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.email} onChange={(e) => setAddForm({ ...addForm, email: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Phone <span className="text-rose-500">*</span></Label>
                  <Input required className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.phone} onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Invest RS Amount (₹)</Label>
                  <Input type="number" className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.investmentAmount} onChange={(e) => setAddForm({ ...addForm, investmentAmount: Number(e.target.value) })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Monthly Growth (%)</Label>
                  <Input type="number" step="0.1" className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.monthlyGrowthPercentage} onChange={(e) => setAddForm({ ...addForm, monthlyGrowthPercentage: Number(e.target.value) })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Issue / Investment Date</Label>
                  <Input type="date" className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.investmentDate} onChange={(e) => setAddForm({ ...addForm, investmentDate: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Bond Maturity Date (To Date)</Label>
                  <Input type="date" className="h-11 bg-zinc-50 dark:bg-zinc-800/50" min={addForm.investmentDate || undefined} value={addForm.bondMaturityDate} onChange={(e) => setAddForm({ ...addForm, bondMaturityDate: e.target.value })} />
                </div>

                {/* {addForm.investmentDate && addForm.bondMaturityDate && (
                  <div className="col-span-1 md:col-span-2 text-sm font-medium text-emerald-700 bg-emerald-50/80 dark:bg-emerald-500/10 dark:text-emerald-400 p-3 rounded-lg border border-emerald-100 dark:border-emerald-500/20 flex items-center justify-between shadow-sm">
                    <span>Total Duration:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 text-base">{days} Days</span>
                  </div>
                )} */}

                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Nominee Name</Label>
                  <Input className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.nomineeName} onChange={(e) => setAddForm({ ...addForm, nomineeName: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Nominee Relation</Label>
                  <Input className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.nomineeRelation} onChange={(e) => setAddForm({ ...addForm, nomineeRelation: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Nominee Age</Label>
                  <Input type="number" className="h-11 bg-zinc-50 dark:bg-zinc-800/50" value={addForm.nomineeAge} onChange={(e) => setAddForm({ ...addForm, nomineeAge: e.target.value })} />
                </div>

                <div className="col-span-1 md:col-span-2 flex justify-end gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800 mt-2">
                  <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>Cancel</Button>
                  <Button type="submit" disabled={submitting} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
                    {submitting ? "Saving..." : "Create Investor"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* --- Edit Investor Modal --- */}
      {showEditModal && (() => {
        const isVerifiedReadOnly = editForm.status === "Verified" && role !== "ADMIN" && role !== "KEY_ADMIN";

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="flex justify-between items-center border-b pb-3 px-6 pt-6 dark:border-zinc-800 shrink-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold">Edit Investor Profile</h2>
                  {isVerifiedReadOnly && (
                    <span className="text-xs bg-amber-100 text-amber-800 font-semibold px-2.5 py-0.5 rounded border border-amber-300">
                      Read-Only (Verified)
                    </span>
                  )}
                </div>
                <Button variant="ghost" onClick={() => setShowEditModal(false)}>✕</Button>
              </div>
              <div className="overflow-y-auto flex-1 p-6 space-y-4">
                {isVerifiedReadOnly && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-800 font-medium flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>This investor is <strong>Verified & Approved</strong>. Only Admin and Key Admin can modify these details.</span>
                  </div>
                )}

                <form onSubmit={handleEditSave} className="space-y-3">
                  <div className="space-y-1">
                    <Label>Full Name</Label>
                    <Input disabled={isVerifiedReadOnly} value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>Email</Label>
                    <Input disabled={isVerifiedReadOnly} type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label>Phone</Label>
                    <Input disabled={isVerifiedReadOnly} value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Invest RS Amount (₹)</Label>
                      <Input disabled={isVerifiedReadOnly} type="number" value={editForm.investmentAmount} onChange={(e) => setEditForm({ ...editForm, investmentAmount: Number(e.target.value) })} />
                    </div>
                    <div className="space-y-1">
                      <Label>Monthly Growth (%)</Label>
                      <Input disabled={isVerifiedReadOnly} type="number" step="0.1" value={editForm.monthlyGrowthPercentage} onChange={(e) => setEditForm({ ...editForm, monthlyGrowthPercentage: Number(e.target.value) })} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Investment Date</Label>
                      <Input disabled={isVerifiedReadOnly} type="date" value={editForm.investmentDate} onChange={(e) => setEditForm({ ...editForm, investmentDate: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label>Bond Maturity Date</Label>
                      <Input disabled={isVerifiedReadOnly} type="date" min={editForm.investmentDate || undefined} value={editForm.bondMaturityDate} onChange={(e) => setEditForm({ ...editForm, bondMaturityDate: e.target.value })} />
                    </div>
                  </div>
                  {editForm.investmentDate && editForm.bondMaturityDate && (
                    <div className="text-xs font-medium text-emerald-600 bg-emerald-50 p-2 rounded border border-emerald-100 flex items-center justify-between">
                      <span>Total Duration:</span>
                      <span className="font-bold">{getDaysBetweenDates(editForm.investmentDate, editForm.bondMaturityDate, true)} Days</span>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Nominee Name</Label>
                      <Input disabled={isVerifiedReadOnly} value={editForm.nomineeName} onChange={(e) => setEditForm({ ...editForm, nomineeName: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label>Nominee Relation</Label>
                      <Input disabled={isVerifiedReadOnly} value={editForm.nomineeRelation} onChange={(e) => setEditForm({ ...editForm, nomineeRelation: e.target.value })} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label>Nominee Age</Label>
                    <Input disabled={isVerifiedReadOnly} type="number" value={editForm.nomineeAge} onChange={(e) => setEditForm({ ...editForm, nomineeAge: e.target.value })} />
                  </div>

                  {/* Payment Bond Auto-Calculation Preview */}
                  {(() => {
                    const principal = Number(editForm.investmentAmount) || 0;
                    const rate = Number(editForm.monthlyGrowthPercentage) || 0;
                    const days = getDaysBetweenDates(
                      editForm?.investmentDate,
                      editForm?.bondMaturityDate,
                      true
                    );
                    let totalInterest = 0;
                    let matDateStr = "—";

                    if (editForm.investmentDate && editForm.bondMaturityDate) {
                      const invDate = new Date(editForm.investmentDate);
                      const matDate = new Date(editForm.bondMaturityDate);

                      let months = (matDate.getFullYear() - invDate.getFullYear()) * 12 + (matDate.getMonth() - invDate.getMonth());
                      let tempDate = new Date(invDate);
                      tempDate.setMonth(tempDate.getMonth() + months);
                      if (tempDate.getTime() > matDate.getTime()) {
                        months--;
                        tempDate = new Date(invDate);
                        tempDate.setMonth(tempDate.getMonth() + months);
                      }

                      totalInterest = (principal * rate * days / (100 * 30));

                      matDateStr = matDate.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
                    } else if (editForm.investmentDate) {
                      const invDate = new Date(editForm.investmentDate);
                      const months = 1;
                      const matDate = new Date(invDate);
                      matDate.setMonth(matDate.getMonth() + months);

                      const monthlyInterest = (principal * rate * days / (100 * 30));
                      totalInterest = monthlyInterest * 1;

                      matDateStr = matDate.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
                    }

                    const totalMaturityAmount = principal + totalInterest;

                    return (
                      <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs space-y-1 mt-2 text-amber-900 dark:text-amber-200">
                        <p className="font-bold uppercase text-[10px] tracking-wider text-amber-600 dark:text-amber-400">✦ Bond Maturity Auto-Calculation Preview ✦</p>
                        <div className="flex justify-between">
                          <span>Total Interest ({days} days @ {rate}%/mo):</span>
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">₹{Math.round(totalInterest)}</span>
                        </div>
                        <div className="flex justify-between border-t border-amber-500/20 pt-1 font-bold">
                          <span>Auto Maturity Date: <span className="text-indigo-600 dark:text-indigo-400 font-mono">{matDateStr}</span></span>
                          <span>Payable: <span className="text-rose-600 dark:text-rose-400 font-mono">₹{Math.round(totalMaturityAmount)}/-</span></span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex justify-end gap-2 pt-3">
                    <Button type="button" variant="outline" onClick={() => setShowEditModal(false)}>
                      {isVerifiedReadOnly ? "Close" : "Cancel"}
                    </Button>
                    {!isVerifiedReadOnly && (
                      <Button type="submit" disabled={submitting} className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold">
                        {submitting ? "Saving..." : "Save Changes"}
                      </Button>
                    )}
                  </div>
                </form>
              </div>
            </div>
          </div>
        );
      })()}

      {/* In-App Document Viewer Modal for Admin & KeyAdmin */}
      {previewDoc && (
        <div className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 print:hidden animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 rounded-md max-w-4xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl border border-zinc-200 dark:border-zinc-800">
            {/* Header */}
            <div className="bg-zinc-950 text-white px-5 py-3.5 flex justify-between items-center border-b border-zinc-800">
              <div className="flex flex-col">
                <span className="font-extrabold text-sm text-indigo-400 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-400" /> {previewDoc.title}
                </span>
                {previewDoc.sub && previewDoc.sub !== "Optional" && (
                  <span className="text-xs text-zinc-300 mt-1 flex items-center gap-2">
                    <span className="text-indigo-300 font-bold">Filled Details:</span>
                    <span className="bg-zinc-800 px-2 py-0.5 rounded font-mono border border-zinc-700">{previewDoc.sub}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center space-x-2">
                {previewDoc.investorId && previewDoc.key && (
                  <>
                    <Button
                      size="sm"
                      onClick={() => handleDocVerifyGlobal(previewDoc.investorId!, previewDoc.key!, "Approved")}
                      className={`font-bold text-xs ${previewDoc.currentStatus === "Approved" ? "bg-emerald-600 text-white border-none" : "bg-zinc-800 text-zinc-300 hover:bg-emerald-600 hover:text-white border-zinc-700"}`}
                    >
                      <CheckCircle className="w-3.5 h-3.5 mr-1" /> {previewDoc.currentStatus === "Approved" ? "Approved" : "Approve"}
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleDocVerifyGlobal(previewDoc.investorId!, previewDoc.key!, "Rejected")}
                      className={`font-bold text-xs ${previewDoc.currentStatus === "Rejected" ? "bg-rose-600 text-white border-none" : "bg-zinc-800 text-zinc-300 hover:bg-rose-600 hover:text-white border-zinc-700"}`}
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> {previewDoc.currentStatus === "Rejected" ? "Rejected" : "Reject"}
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  onClick={() => openInNewWindow(previewDoc.url)}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs ml-2"
                >
                  <Download className="w-3.5 h-3.5 mr-1" /> Open / Download
                </Button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="text-zinc-400 hover:text-white font-bold text-xl px-2 leading-none ml-2"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Body Viewer */}
            <div className="p-4 overflow-y-auto flex-1 flex items-center justify-center bg-zinc-950 min-h-[400px]">
              {isPdf(previewDoc.url) ? (
                <iframe
                  key={previewDoc.url}
                  src={previewDoc.url}
                  className="w-full h-[76vh] rounded-lg border border-zinc-800 bg-white shadow-xl"
                  title={previewDoc.title}
                />
              ) : (
                <img
                  key={previewDoc.url}
                  src={previewDoc.url}
                  alt={previewDoc.title}
                  className="max-h-[76vh] max-w-full object-contain rounded-lg shadow-2xl border border-zinc-800 bg-white p-2"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Action Loading Overlay */}
      {actionLoading && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex flex-col items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 px-6 py-4 rounded-xl shadow-2xl flex flex-col items-center gap-3 border border-zinc-200 dark:border-zinc-800">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600 dark:text-indigo-400" />
            <span className="font-semibold text-sm text-zinc-700 dark:text-zinc-200">Loading complete data...</span>
          </div>
        </div>
      )}

      {/* Date Filter Modal UI */}
      {showDateFilterModal && (
        <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800">
            <div className="p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-indigo-500" /> Filter by Date
              </h2>
              <button onClick={() => setShowDateFilterModal(false)} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300">
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Filter by Days */}
              <div className="space-y-2">
                <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Quick Select</Label>
                <select
                  className="w-full text-sm border border-zinc-200 rounded-lg px-4 py-2.5 bg-zinc-50 dark:bg-zinc-800/50 dark:border-zinc-700 outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow"
                  value={filterDays}
                  onChange={(e) => {
                    setFilterDays(e.target.value);
                    setFilterDate(""); setFilterMonth(""); setFilterFromDate(""); setFilterToDate("");
                  }}
                >
                  <option value="">All Time</option>
                  <option value="today">Today</option>
                  <option value="yesterday">Yesterday</option>
                  <option value="last7">Last 7 Days</option>
                  <option value="last30">Last 30 Days</option>
                </select>
              </div>

              {/* Filter by Month */}
              <div className="space-y-2">
                <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">By Month</Label>
                <Input
                  type="month"
                  className="w-full h-11 text-sm bg-zinc-50 dark:bg-zinc-800/50"
                  value={filterMonth}
                  onChange={(e) => {
                    setFilterMonth(e.target.value);
                    setFilterDays(""); setFilterDate(""); setFilterFromDate(""); setFilterToDate("");
                  }}
                />
              </div>

              {/* Exact Date */}
              <div className="space-y-2">
                <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Exact Date</Label>
                <Input
                  type="date"
                  className="w-full h-11 text-sm bg-zinc-50 dark:bg-zinc-800/50"
                  value={filterDate}
                  onChange={(e) => {
                    setFilterDate(e.target.value);
                    setFilterMonth(""); setFilterDays(""); setFilterFromDate(""); setFilterToDate("");
                  }}
                />
              </div>

              {/* Date Range */}
              <div className="space-y-2">
                <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Date Range</Label>
                <div className="flex items-center gap-3">
                  <Input
                    type="date"
                    className="flex-1 h-11 text-sm bg-zinc-50 dark:bg-zinc-800/50"
                    value={filterFromDate}
                    onChange={(e) => {
                      setFilterFromDate(e.target.value);
                      setFilterDays(""); setFilterMonth(""); setFilterDate("");
                    }}
                  />
                  <span className="text-zinc-400 font-medium text-sm">to</span>
                  <Input
                    type="date"
                    className="flex-1 h-11 text-sm bg-zinc-50 dark:bg-zinc-800/50"
                    value={filterToDate}
                    onChange={(e) => {
                      setFilterToDate(e.target.value);
                      setFilterDays(""); setFilterMonth(""); setFilterDate("");
                    }}
                  />
                </div>
              </div>

              {/* Maturity Date Filters */}
              <div className="space-y-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                <p className="text-sm font-bold text-indigo-600 dark:text-indigo-400">Maturity Date</p>
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Maturity Month</Label>
                  <Input
                    type="month"
                    className="w-full h-11 text-sm bg-zinc-50 dark:bg-zinc-800/50"
                    value={maturityMonth}
                    onChange={(e) => {
                      setMaturityMonth(e.target.value);
                      setMaturityFrom(""); setMaturityTo("");
                    }}
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">Maturity Date Range</Label>
                  <div className="flex items-center gap-3">
                    <Input
                      type="date"
                      className="flex-1 h-11 text-sm bg-zinc-50 dark:bg-zinc-800/50"
                      value={maturityFrom}
                      onChange={(e) => { setMaturityFrom(e.target.value); setMaturityMonth(""); }}
                    />
                    <span className="text-zinc-400 font-medium text-sm">to</span>
                    <Input
                      type="date"
                      className="flex-1 h-11 text-sm bg-zinc-50 dark:bg-zinc-800/50"
                      value={maturityTo}
                      onChange={(e) => { setMaturityTo(e.target.value); setMaturityMonth(""); }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-5 border-t border-zinc-100 dark:border-zinc-800 flex justify-end gap-3 bg-zinc-50/50 dark:bg-zinc-800/20">
              {(filterDays || filterMonth || filterDate || filterFromDate || filterToDate || hasMaturityDateFilter) && (
                <Button
                  variant="ghost"
                  onClick={() => { setFilterDays(""); setFilterMonth(""); setFilterDate(""); setFilterFromDate(""); setFilterToDate(""); setMaturityMonth(""); setMaturityFrom(""); setMaturityTo(""); }}
                  className="text-rose-500 hover:text-rose-600 hover:bg-rose-50 mr-auto font-semibold"
                >
                  Clear Filters
                </Button>
              )}
              <Button onClick={() => setShowDateFilterModal(false)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6">
                Apply & Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-4 right-4 z-[300] animate-in slide-in-from-bottom-5 fade-in duration-300">
          <div className={`px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 border ${toastMsg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/20 dark:border-emerald-500/30 dark:text-emerald-300' : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/20 dark:border-rose-500/30 dark:text-rose-300'}`}>
            {toastMsg.type === 'success' ? <CheckCircle className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
            <span className="font-medium text-sm">{toastMsg.message}</span>
            <button onClick={() => setToastMsg(null)} className="ml-2 opacity-70 hover:opacity-100">
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
