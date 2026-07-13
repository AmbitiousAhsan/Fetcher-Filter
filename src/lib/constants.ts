/** Result statuses from the PRD */
export const RESULT_STATUSES = [
  "CLEAN",
  "NEEDS_REVIEW",
  "BLOCKED_STAFFING_AGENCY",
  "BLOCKED_CLOSED_CLIENT",
  "BLOCKED_HOT_LEAD",
  "DUPLICATE_RUNNING",
  "DUPLICATE_BATCH",
  "EXTERNAL_APPLY",
  "EXPIRED_OR_UNAVAILABLE",
  "INVALID_JOB_PAGE",
  "INVALID_ROW",
  "SOURCE_NOT_SELECTED",
  "FETCH_ERROR",
] as const;

export type ResultStatus = (typeof RESULT_STATUSES)[number];

export const STATUS_COLORS: Record<ResultStatus, string> = {
  CLEAN: "green",
  NEEDS_REVIEW: "yellow",
  BLOCKED_STAFFING_AGENCY: "red",
  BLOCKED_CLOSED_CLIENT: "red",
  BLOCKED_HOT_LEAD: "red",
  DUPLICATE_RUNNING: "gray",
  DUPLICATE_BATCH: "gray",
  EXTERNAL_APPLY: "red",
  EXPIRED_OR_UNAVAILABLE: "red",
  INVALID_JOB_PAGE: "red",
  INVALID_ROW: "red",
  SOURCE_NOT_SELECTED: "red",
  FETCH_ERROR: "yellow",
};

export const LEGAL_SUFFIXES = [
  "llc",
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "ltd",
  "limited",
  "llp",
  "plc",
  "co",
  "company",
  "pc",
  "pllc",
] as const;

export const JOB_SOURCES = [
  "INDEED",
  "ZIPRECRUITER",
  "SIMPLYHIRED",
  "GLASSDOOR",
] as const;

export type JobSource = (typeof JOB_SOURCES)[number];

export const US_STATES = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
  { code: "DC", name: "District of Columbia" },
] as const;

export const DEFAULT_JOB_TITLES = [
  "Medical Biller",
  "Medical Billing Specialist",
  "Medical Coder",
  "Medical Coding Specialist",
  "Billing Coordinator",
  "Revenue Cycle Specialist",
  "AR Specialist",
  "Accounts Receivable Specialist",
  "Patient Account Representative",
  "Claims Specialist",
  "Denial Management Specialist",
  "Medical Billing Manager",
  "RCM Specialist",
  "Healthcare Billing Analyst",
  "Insurance Verification Specialist",
];

export const RUNNING_DB_ACTIVE_DAYS = 60;

export type CsvRow = {
  date: string;
  companyName: string;
  jobTitle: string;
  jobLink: string;
  checkbox: string;
  extraColumn: string;
  rowNumber: number;
};

export type ImportMode = "REPLACE" | "ADD" | "UPDATE";

export type ListType =
  | "CLOSED_CLIENT"
  | "HOT_LEAD"
  | "STAFFING_AGENCY"
  | "RUNNING"
  | "FRESH"
  | "JOB_TITLES";
