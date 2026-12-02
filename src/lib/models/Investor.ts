import mongoose, { Schema, Document, Model } from "mongoose";

export interface IInvestor extends Document {
  investorCode: string; // INV-0001
  userId?: mongoose.Types.ObjectId; // Linked User account
  fullName: string;
  email: string;
  phone: string;
  investmentAmount: number; // Invest RS amount
  monthlyGrowthPercentage: number; // e.g. 2.5%
  
  status: "Pending" | "Verified" | "Rejected";
  rejectionReason?: string;

  // KYC Documents
  kycDocs: {
    aadharNumber?: string;
    aadharDocUrl?: string;
    panNumber?: string;
    panDocUrl?: string;
    marksheet10thUrl?: string;
    marksheet12thUrl?: string;
    graduationUrl?: string; // Optional
    postGraduationUrl?: string; // Optional
    bankPassbookUrl?: string;
    signatureUrl?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
    branchName?: string;
  };

  // Investment payment totals (kept in sync by lib/payments/service.ts)
  payment?: {
    status: "Unpaid" | "Partially Paid" | "Paid";
    amountPaid: number;
    pendingVerificationAmount: number;
    lastPaidAt?: Date;
  };

  // Government KYC verification (Aadhaar OTP + PAN + uploaded document match)
  kycVerification?: {
    status: "Not Started" | "Verified" | "Needs Review" | "Manual Override";
    sessionId?: mongoose.Types.ObjectId;
    aadhaarMasked?: string;
    aadhaarName?: string;
    aadhaarDob?: string;
    panNumber?: string;
    panName?: string;
    panAadhaarLinked?: boolean | null;
    nameMatchScore?: number;
    documentsMatched?: boolean;
    provider?: string;
    verifiedAt?: Date;
    overriddenBy?: mongoose.Types.ObjectId;
    overrideReason?: string;
    overriddenAt?: Date;
  };

  // Document Approval Statuses (one-by-one verification)
  docVerifications?: {
    aadhar?: "Approved" | "Rejected" | "Pending";
    pan?: "Approved" | "Rejected" | "Pending";
    marksheet10th?: "Approved" | "Rejected" | "Pending";
    marksheet12th?: "Approved" | "Rejected" | "Pending";
    graduation?: "Approved" | "Rejected" | "Pending";
    postGraduation?: "Approved" | "Rejected" | "Pending";
    bankPassbook?: "Approved" | "Rejected" | "Pending";
  };
  // Debenture Application Form Details
  debentureForm?: {
    referralCode?: string; // employee code of the referring employee
    applicationNo?: string;
    applicationDate?: string;
    fatherSpouseName?: string;
    dob?: string;
    address?: string;
    city?: string;
    state?: string;
    pinCode?: string;
    occupation?: string;
    typeOfDebenture?: string;
    typeSecured?: boolean;
    typeNonConvertible?: boolean;
    typeRedeemable?: boolean;
    faceValue?: number;
    noOfDebentures?: number;
    numDebenturesWords?: string;
    totalApplicationAmount?: number;
    totalApplicationAmountWords?: string;
    modeOfPayment?: string;
    paymentModeOther?: string;
    bankName?: string;
    accountNo?: string;
    ifscCode?: string;
    chequeDdNo?: string;
    chequeDdDate?: string;
    transactionUtrNo?: string;
    drawnOnBank?: string;
    place?: string;
    passportPhotoUrl?: string;
    signatureUrl?: string;
    nomineeName?: string;
    nomineeRelation?: string;
    nomineeAge?: string;
    nomineeDocUrl?: string;
  };
  nomineeName?: string;
  nomineeRelation?: string;
  nomineeAge?: string;
  nomineeDocUrl?: string;
  investmentDate?: string;
  bondMaturityMonths?: number;
  bondMaturityDate?: string;

  // Referral tracking (which employee submitted/referred this investor application)
  referralEmployeeId?: mongoose.Types.ObjectId;
  referralEmployeeName?: string;

  bondAgreement: {
    accepted: boolean;
    signatureText?: string;
    acceptedAt?: Date;
  };

  verifiedBy?: mongoose.Types.ObjectId;
  verifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const InvestorSchema: Schema<IInvestor> = new Schema(
  {
    investorCode: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    investmentAmount: { type: Number, default: 0 },
    monthlyGrowthPercentage: { type: Number, default: 2 }, // Default 2% monthly return

    status: {
      type: String,
      enum: ["Pending", "Verified", "Rejected"],
      default: "Pending",
    },
    rejectionReason: { type: String },

    kycDocs: {
      aadharNumber: { type: String },
      aadharDocUrl: { type: String },
      panNumber: { type: String },
      panDocUrl: { type: String },
      marksheet10thUrl: { type: String },
      marksheet12thUrl: { type: String },
      graduationUrl: { type: String },
      postGraduationUrl: { type: String },
      bankPassbookUrl: { type: String },
      signatureUrl: { type: String },
      bankName: { type: String },
      accountNumber: { type: String },
      ifscCode: { type: String },
      branchName: { type: String },
    },

    payment: {
      status: { type: String, enum: ["Unpaid", "Partially Paid", "Paid"], default: "Unpaid" },
      amountPaid: { type: Number, default: 0 },
      pendingVerificationAmount: { type: Number, default: 0 },
      lastPaidAt: { type: Date },
    },

    kycVerification: {
      status: { type: String, enum: ["Not Started", "Verified", "Needs Review", "Manual Override"], default: "Not Started" },
      sessionId: { type: Schema.Types.ObjectId, ref: "KycSession" },
      aadhaarMasked: { type: String },
      aadhaarName: { type: String },
      aadhaarDob: { type: String },
      panNumber: { type: String },
      panName: { type: String },
      panAadhaarLinked: { type: Boolean, default: null },
      nameMatchScore: { type: Number },
      documentsMatched: { type: Boolean },
      provider: { type: String },
      verifiedAt: { type: Date },
      overriddenBy: { type: Schema.Types.ObjectId, ref: "User" },
      overrideReason: { type: String },
      overriddenAt: { type: Date },
    },

    docVerifications: {
      aadhar: { type: String, enum: ["Approved", "Rejected", "Pending"], default: "Pending" },
      pan: { type: String, enum: ["Approved", "Rejected", "Pending"], default: "Pending" },
      marksheet10th: { type: String, enum: ["Approved", "Rejected", "Pending"], default: "Pending" },
      marksheet12th: { type: String, enum: ["Approved", "Rejected", "Pending"], default: "Pending" },
      graduation: { type: String, enum: ["Approved", "Rejected", "Pending"], default: "Pending" },
      postGraduation: { type: String, enum: ["Approved", "Rejected", "Pending"], default: "Pending" },
      bankPassbook: { type: String, enum: ["Approved", "Rejected", "Pending"], default: "Pending" },
    },

    debentureForm: {
      referralCode: { type: String },
      applicationNo: { type: String },
      applicationDate: { type: String },
      fatherSpouseName: { type: String },
      dob: { type: String },
      address: { type: String },
      city: { type: String },
      state: { type: String },
      pinCode: { type: String },
      occupation: { type: String },
      typeOfDebenture: { type: String },
      typeSecured: { type: Boolean, default: true },
      typeNonConvertible: { type: Boolean, default: false },
      typeRedeemable: { type: Boolean, default: false },
      faceValue: { type: Number },
      noOfDebentures: { type: Number },
      numDebenturesWords: { type: String },
      totalApplicationAmount: { type: Number },
      totalApplicationAmountWords: { type: String },
      modeOfPayment: { type: String },
      paymentModeOther: { type: String },
      bankName: { type: String },
      accountNo: { type: String },
      ifscCode: { type: String },
      chequeDdNo: { type: String },
      chequeDdDate: { type: String },
      transactionUtrNo: { type: String },
      drawnOnBank: { type: String },
      place: { type: String },
      passportPhotoUrl: { type: String },
      signatureUrl: { type: String },
      nomineeName: { type: String },
      nomineeRelation: { type: String },
      nomineeAge: { type: String },
      nomineeDocUrl: { type: String },
      officeReceivedOn: { type: String },
      officeReceivedBy: { type: String },
      officeAmountReceived: { type: Number },
      officePaymentMode: { type: String },
      officeRemark: { type: String },
      officeStatus: { type: String },
      officeAllottedNo: { type: String },
      verifiedName: { type: String },
      verifiedDesignation: { type: String },
      verifiedSignDate: { type: String },
      approvedName: { type: String },
      approvedDesignation: { type: String },
      approvedSignDate: { type: String },
    },
    nomineeName: { type: String },
    nomineeRelation: { type: String },
    nomineeAge: { type: String },
    nomineeDocUrl: { type: String },
    investmentDate: { type: String },
    bondMaturityMonths: { type: Number, default: 1 },
    bondMaturityDate: { type: String },

    referralEmployeeId: { type: Schema.Types.ObjectId, ref: "Employee" },
    referralEmployeeName: { type: String },

    bondAgreement: {
      accepted: { type: Boolean, default: false },
      signatureText: { type: String },
      acceptedAt: { type: Date },
    },

    verifiedBy: { type: Schema.Types.ObjectId, ref: "User" },
    verifiedAt: { type: Date },
  },
  { timestamps: true }
);

InvestorSchema.index({ createdAt: -1 });
InvestorSchema.index({ userId: 1 });
InvestorSchema.index({ email: 1 });
InvestorSchema.index({ referralEmployeeId: 1 });
InvestorSchema.index({ investorCode: 1 });
InvestorSchema.index({ phone: 1 });
InvestorSchema.index({ status: 1 });

// High-performance text index for massive scalability search queries
InvestorSchema.index({
  fullName: "text",
  email: "text",
  phone: "text",
  investorCode: "text",
  "debentureForm.applicationNo": "text"
});

// Clear the mongoose model cache for Investor so Next.js HMR picks up schema changes
if (mongoose.models.Investor) {
  delete mongoose.models.Investor;
}

export const Investor: Model<IInvestor> = mongoose.model<IInvestor>("Investor", InvestorSchema);
