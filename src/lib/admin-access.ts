export const adminEmail = "vasoguiracordoba@gmail.com";

type AdminClaims = {
  email?: string;
  app_metadata?: Record<string, unknown>;
  amr?: Array<string | { method: string }>;
  is_anonymous?: boolean;
};

export function canAccessAdmin(claims: AdminClaims | null | undefined): boolean {
  return claims?.email?.toLowerCase() === adminEmail &&
    claims.app_metadata?.provider === "google" &&
    claims.is_anonymous !== true &&
    (claims.amr?.some(entry => typeof entry === "object" && entry?.method === "oauth") ?? false);
}
