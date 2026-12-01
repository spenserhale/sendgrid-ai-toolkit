export const CREDENTIAL_KEYS = ["SENDGRID_ACCOUNTS", "SENDGRID_API_KEY"] as const;
export const VENDOR_IDS = ["accounts", "default"] as const;
export type VendorId = (typeof VENDOR_IDS)[number];
export function vendorCredentialKeys(id: VendorId): readonly string[] {
  return [id === "accounts" ? "SENDGRID_ACCOUNTS" : "SENDGRID_API_KEY"];
}
export function vendorForCredentialKey(key: string): VendorId | undefined {
  return key === "SENDGRID_ACCOUNTS"
    ? "accounts"
    : key === "SENDGRID_API_KEY"
      ? "default"
      : undefined;
}
