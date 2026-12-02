import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { User } from "@/lib/models/User";
import { Investor } from "@/lib/models/Investor";
import { Employee } from "@/lib/models/Employee";
import { Counter } from "@/lib/models/Counter";
import { DebentureContactOtp } from "@/lib/models/DebentureContactOtp";
import { verifyAccessToken } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { requireVerifiedKyc, investorSummary, maskAadhaar } from "@/lib/kyc/service";
import { KycUserError } from "@/lib/kyc/types";
import { createPayToken } from "@/lib/payments/service";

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

async function getNextApplicationNo() {
  const counter = await Counter.findByIdAndUpdate(
    { _id: "debentureAppNo" },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `APP-${counter.seq.toString().padStart(5, "0")}`;
}

export async function POST(req: Request) {
  try {
    await connectToDatabase();
    console.log("Processing debenture application...");
    const data = await req.json();

    const {
      fullName,
      email,
      phone,
      fatherSpouseName,
      dob,
      address,
      city,
      state,
      pinCode,
      panNumber,
      aadharNumber,
      occupation,
      typeOfDebenture,
      typeSecured,
      typeNonConvertible,
      typeRedeemable,
      faceValue,
      noOfDebentures,
      numDebenturesWords,
      totalApplicationAmount,
      totalApplicationAmountWords,
      modeOfPayment,
      paymentModeOther,
      bankName,
      accountNo,
      ifscCode,
      chequeDdNo,
      chequeDdDate,
      transactionUtrNo,
      drawnOnBank,
      place,
      declDay,
      declMonth,
      declYear,
      passportPhotoUrl,
      signatureUrl,
      panDocUrl,
      aadharDocUrl,
      bankPassbookUrl,
      refEmpCode,
      nomineeName,
      nomineeRelation,
      nomineeAge,
      nomineeDocUrl,
      investmentDate,
      bondMaturityDate,
      monthlyGrowthPercentage,
    } = data;

    // --- Validation Rules ---
    if (!fullName || !fullName.trim()) {
      return NextResponse.json({ error: "Full Name (Applicant) is required." }, { status: 400 });
    }

    if (!email || !email.trim()) {
      return NextResponse.json({ error: "Email Address is required." }, { status: 400 });
    }
    const cleanEmail = email.toLowerCase().trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    if (!phone || !phone.trim()) {
      return NextResponse.json({ error: "Mobile Phone Number is required." }, { status: 400 });
    }
    const cleanPhone = phone.trim().replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      return NextResponse.json({ error: "Please enter a valid 10-digit mobile number." }, { status: 400 });
    }

    // Check authentication for existing users
    let authenticatedUserId = null;
    let authenticatedUserRole = null;
    const token = getToken(req);
    if (token) {
      try {
        const payload = verifyAccessToken(token);
        if (payload && payload.userId) {
          authenticatedUserId = payload.userId;
          authenticatedUserRole = payload.role;
        }
      } catch (e) {
        // invalid token, ignore
      }
    }

    // A logged-in investor adding another investment from their dashboard has already proved
    // their identity by logging in – no email/mobile OTP needed when it's their own account email.
    let isOwnInvestorAccount = false;
    if (authenticatedUserId && String(authenticatedUserRole || "").toUpperCase() === "INVESTOR") {
      const loggedInUser: any = await User.findById(authenticatedUserId).select("email").lean();
      isOwnInvestorAccount = Boolean(loggedInUser?.email && String(loggedInUser.email).toLowerCase().trim() === cleanEmail);
    }

    if (data.skipContactVerification !== true && !isOwnInvestorAccount) {
      const now = new Date();
      const [verifiedEmail, verifiedPhone] = await Promise.all([
        DebentureContactOtp.findOne({
          channel: "email",
          target: cleanEmail,
          verifiedAt: { $ne: null },
          expiresAt: { $gt: now },
        }),
        DebentureContactOtp.findOne({
          channel: "phone",
          target: cleanPhone,
          verifiedAt: { $ne: null },
          expiresAt: { $gt: now },
        }),
      ]);
      if (!verifiedEmail || !verifiedPhone) {
        return NextResponse.json(
          { error: "Verify your email and mobile number, or select direct submission." },
          { status: 403 }
        );
      }
    }

    if (panNumber && panNumber.trim().length > 0 && panNumber.trim().length !== 10) {
      return NextResponse.json({ error: "PAN Number must be 10 characters." }, { status: 400 });
    }

    if (!noOfDebentures || Number(noOfDebentures) <= 0) {
      return NextResponse.json({ error: "No. of Debentures Applied must be greater than 0." }, { status: 400 });
    }

    const calculatedTotal = Number(faceValue || 1000) * Number(noOfDebentures || 1);

    // --- Government KYC (Aadhaar OTP + PAN + document match) ---
    // When enabled in Settings → Integrations → KYC, the application is only accepted
    // with a verified KYC session (or an investor already verified / approved by admin).
    let existingInvestorKyc: any = null;
    if (authenticatedUserId && String(authenticatedUserRole || "").toUpperCase() === "INVESTOR") {
      const prior: any = await Investor.findOne({
        userId: authenticatedUserId,
        "kycVerification.status": { $in: ["Verified", "Manual Override"] },
      }).sort({ createdAt: -1 }).select("kycVerification kycDocs").lean();
      if (prior) existingInvestorKyc = { ...prior.kycVerification, kycDocs: prior.kycDocs };
    }

    let kycResult: any;
    try {
      kycResult = await requireVerifiedKyc(req, {
        kycToken: data.kycToken,
        applicantName: fullName,
        existingInvestorKyc,
      });
    } catch (kycError: any) {
      if (kycError instanceof KycUserError) {
        return NextResponse.json({ error: kycError.message, kycRequired: true }, { status: kycError.status });
      }
      throw kycError;
    }

    // Values taken from the verified KYC override whatever the browser sent.
    let kycPanNumber = panNumber ? String(panNumber).toUpperCase().trim() : "";
    let kycAadhaarNumber = aadharNumber ? String(aadharNumber).trim() : "";
    let kycPanDocUrl = panDocUrl || "";
    let kycAadhaarDocUrl = aadharDocUrl || "";
    let kycVerification: any = undefined;
    let kycAutoApproved = false;

    if (kycResult.enabled) {
      if (kycResult.session) {
        const s = kycResult.session;
        kycVerification = investorSummary(s, kycResult.status);
        if (s.pan?.number) kycPanNumber = s.pan.number;
        if (s.aadhaar?.last4) kycAadhaarNumber = maskAadhaar(s.aadhaar.last4);
        if (s.documents?.pan?.url) kycPanDocUrl = s.documents.pan.url;
        if (s.documents?.aadhaar?.url) kycAadhaarDocUrl = s.documents.aadhaar.url;
        kycAutoApproved = kycResult.status === "Verified" && kycVerification.documentsMatched;
      } else if (kycResult.existing) {
        const ex = kycResult.existing;
        kycVerification = { ...ex };
        delete kycVerification.kycDocs;
        if (ex.panNumber) kycPanNumber = ex.panNumber;
        if (ex.aadhaarMasked) kycAadhaarNumber = ex.aadhaarMasked;
        kycPanDocUrl = kycPanDocUrl || ex.kycDocs?.panDocUrl || "";
        kycAadhaarDocUrl = kycAadhaarDocUrl || ex.kycDocs?.aadharDocUrl || "";
        kycAutoApproved = ex.status === "Verified" && Boolean(ex.documentsMatched);
      }
    }

    // Check if user already exists with this email
    const existingUser = await User.findOne({ email: cleanEmail });
    // If user exists, we will simply link the new investment to their existing account.
    // Removed strict checks to allow multiple submissions and employees using the same email.

    // Resolve referral employee if provided
    let referralEmployeeId = undefined;
    let referralEmployeeName = undefined;
    let referralCode: string | undefined = undefined;
    if (refEmpCode) {
      const cleanRef = refEmpCode.trim();
      const emp = await Employee.findOne({
        $or: [
          { employeeCode: cleanRef },
          { employeeId: cleanRef },
          { email: cleanRef.toLowerCase() },
          { officeEmail: cleanRef.toLowerCase() },
        ],
      });
      if (emp) {
        referralEmployeeId = emp._id;
        referralEmployeeName = `${emp.firstName} ${emp.lastName}`.trim();
        referralCode = emp.employeeCode;
      }
    }

    // Create login User account for Investor if they don't exist
    let userId = null;
    if (existingUser) {
      userId = existingUser._id;
    } else {
      const hashedPassword = await bcrypt.hash("Investor@123", 10);
      const user = await User.create({
        email: cleanEmail,
        password: hashedPassword,
        role: "INVESTOR",
        accessibleModules: ["Investor Details", "Profile"],
      });
      userId = user._id;
    }

    let investorCode = await getNextInvestorCode();
    let applicationNo = data.applicationNo && data.applicationNo.trim() ? data.applicationNo.trim() : await getNextApplicationNo();

    const applicationDateStr = declDay && declMonth && declYear
      ? `${declYear}-${declMonth.padStart(2, '0')}-${declDay.padStart(2, '0')}`
      : new Date().toISOString().split("T")[0];

    let investor;
    let retries = 5;

    while (retries > 0) {
      try {
        investor = await Investor.create({
          investorCode,
          userId,
          fullName: fullName.trim(),
          email: cleanEmail,
          phone: cleanPhone,
          investmentAmount: calculatedTotal,
          monthlyGrowthPercentage: Number(monthlyGrowthPercentage) || 1.333,
          status: "Pending",
          investmentDate: investmentDate || applicationDateStr,
          bondMaturityDate: bondMaturityDate || "",
          referralEmployeeId,
          referralEmployeeName,
          debentureForm: {
            ...(referralCode ? { referralCode } : {}),
            applicationNo,
            applicationDate: applicationDateStr,
            fatherSpouseName: fatherSpouseName ? fatherSpouseName.trim() : "",
            dob: dob || "",
            address: address ? address.trim() : "",
            city: city ? city.trim() : "",
            state: state ? state.trim() : "",
            pinCode: pinCode ? pinCode.trim() : "",
            occupation: occupation ? occupation.trim() : "",
            typeOfDebenture: typeOfDebenture || (typeSecured ? "Secured" : "Debenture"),
            typeSecured: Boolean(typeSecured),
            typeNonConvertible: Boolean(typeNonConvertible),
            typeRedeemable: Boolean(typeRedeemable),
            faceValue: Number(faceValue || 1000),
            noOfDebentures: Number(noOfDebentures || 1),
            numDebenturesWords: numDebenturesWords || "",
            totalApplicationAmount: calculatedTotal,
            totalApplicationAmountWords: totalApplicationAmountWords || "",
            modeOfPayment: modeOfPayment || "NEFT/RTGS",
            paymentModeOther: paymentModeOther || "",
            bankName: bankName || "",
            accountNo: accountNo || "",
            ifscCode: ifscCode || "",
            chequeDdNo: chequeDdNo || "",
            chequeDdDate: chequeDdDate || "",
            transactionUtrNo: transactionUtrNo || "",
            drawnOnBank: drawnOnBank || "",
            place: place || "",
            passportPhotoUrl: passportPhotoUrl || "",
            signatureUrl: signatureUrl || "",
            nomineeName: nomineeName ? nomineeName.trim() : "",
            nomineeRelation: nomineeRelation ? nomineeRelation.trim() : "",
            nomineeAge: nomineeAge ? nomineeAge.trim() : "",
            nomineeDocUrl: nomineeDocUrl || "",
          },
          nomineeName: nomineeName ? nomineeName.trim() : "",
          nomineeRelation: nomineeRelation ? nomineeRelation.trim() : "",
          nomineeAge: nomineeAge ? nomineeAge.trim() : "",
          nomineeDocUrl: nomineeDocUrl || "",
          kycDocs: {
            panNumber: kycPanNumber,
            aadharNumber: kycAadhaarNumber,
            panDocUrl: kycPanDocUrl,
            aadharDocUrl: kycAadhaarDocUrl,
            bankPassbookUrl: bankPassbookUrl || "",
            signatureUrl: signatureUrl || "",
            bankName: bankName || "",
            accountNumber: accountNo || "",
            ifscCode: ifscCode || "",
          },
          ...(kycVerification ? { kycVerification } : {}),
          docVerifications: {
            // Government-verified + document-matched KYC is approved automatically.
            aadhar: kycAutoApproved ? "Approved" : "Pending",
            pan: kycAutoApproved ? "Approved" : "Pending",
            marksheet10th: "Pending",
            marksheet12th: "Pending",
            bankPassbook: bankPassbookUrl ? "Pending" : "Pending",
          },
          bondAgreement: { accepted: true, signatureText: fullName },
        });
        break; // Successfully inserted
      } catch (error: any) {
        if (error.code === 11000 && retries > 1) {
          retries--;
          investorCode = await getNextInvestorCode();
          applicationNo = await getNextApplicationNo(); // Ensure a fresh one is generated
          continue;
        }
        throw error; // Throw the error if out of retries or not a duplicate key
      }
    }

    // Link the KYC session to the new investor/login so it is kept (no expiry) and reused on investor login.
    if (kycResult?.session && investor) {
      try {
        const s = kycResult.session;
        s.investorIds = [...(s.investorIds || []), investor._id];
        if (!s.userId && userId) s.userId = userId;
        s.expiresAt = undefined;
        await s.save();
      } catch (linkErr) {
        console.error("[KYC] Failed to link KYC session to investor:", linkErr);
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: "Debenture Application submitted and stored in Database successfully!",
        // payToken lets the applicant pay for this investment right away without logging in (valid 48h).
        data: { applicationNo, investorCode, investor, payToken: investor ? createPayToken(String(investor._id)) : undefined },
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Debenture Application API Error:", error);
    if (error.code === 11000) {
      return NextResponse.json({ error: `A duplicate record already exists. DB_ERROR: ${error.message}` }, { status: 400 });
    }
    return NextResponse.json({ error: error.message || "Failed to submit application." }, { status: 400 });
  }
}
