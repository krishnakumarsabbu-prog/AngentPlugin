// Single source of truth for platform capability verification status (C3).
// Defaults to unverified (`null`) so the UI never claims stale or assumed dates as verified.

import type { PlatformCapabilities, PlatformId } from "../../types";

export interface CapabilityVerificationMeta {
  lastVerifiedAt: string | null;
  verifiedBy: string | null;
  source: string | null;
}

export const CAPABILITY_VERIFICATION: Record<PlatformId, CapabilityVerificationMeta> = {
  copilot: { lastVerifiedAt: null, verifiedBy: null, source: null },
  claude: { lastVerifiedAt: null, verifiedBy: null, source: null },
  cursor: { lastVerifiedAt: null, verifiedBy: null, source: null },
};

export function formatCapabilityBanner(cap: PlatformCapabilities): {
  verified: boolean;
  label: string;
  text: string;
} {
  if (!cap.lastVerified) {
    return {
      verified: false,
      label: "unverified",
      text: "Assumed platform capabilities, not verified in this build. Verify against current platform docs.",
    };
  }
  return {
    verified: true,
    label: `verified ${cap.lastVerified}`,
    text: `Verified ${cap.lastVerified}${cap.verifiedBy ? ` by ${cap.verifiedBy}` : ""}.`,
  };
}
