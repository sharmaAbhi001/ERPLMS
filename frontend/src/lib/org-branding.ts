import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";

type OrgBranding = {
  name: string;
  displayName?: string | null;
  slug: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
};

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export type SignInBrand = {
  name: string;
  logoUrl?: string;
  accent?: string;
  loading: boolean;
};

/** Public branding for the signed-out pages. Without a slug it is the ERPLMS brand. */
export function useSignInBrand(orgSlug?: string): SignInBrand {
  const [branding, setBranding] = useState<OrgBranding | null>(null);
  const [loading, setLoading] = useState(Boolean(orgSlug));

  useEffect(() => {
    if (!orgSlug) {
      setBranding(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    apiGet<OrgBranding>(`/organizations/public/${orgSlug}`)
      .then((data) => active && setBranding(data))
      .catch(() => active && setBranding(null))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [orgSlug]);

  const color = branding?.primaryColor;
  return {
    name: orgSlug ? branding?.displayName || branding?.name || "your school" : "ERPLMS",
    logoUrl: branding?.logoUrl ?? undefined,
    accent: color && HEX.test(color) ? color : undefined,
    loading,
  };
}
