import { apiRequest } from "@/lib/api";

export const supportIssueTypes = [
  { value: "profile", label: "Profile or account" },
  { value: "payment", label: "Payment or booking" },
  { value: "listing", label: "Event listing" },
  { value: "other", label: "Other" },
] as const;

export type SupportIssueType = (typeof supportIssueTypes)[number]["value"];

export function isSupportIssueType(value: string): value is SupportIssueType {
  return supportIssueTypes.some((issue) => issue.value === value);
}

export function normalizeSupportPhone(value: string): string {
  return value.replace(/[^0-9]/g, "").slice(0, 10);
}

export type SupportRequestInput = {
  name: string;
  phone: string;
  email: string;
  place: string;
  issueType: SupportIssueType;
  description: string;
};

export async function createSupportRequest(input: SupportRequestInput): Promise<void> {
  await apiRequest<{ ok: true }>("/support/requests", { method: "POST", body: input });
}
