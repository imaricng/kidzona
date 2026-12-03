"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { zabiljeziIzvorPosjeta } from "@/lib/izvor";

/**
 * Automatski bilježi izvor posjeta (UTM parametre, `gclid`, `fbclid`, `referrer`)
 * u `sessionStorage` pri učitavanju javnih stranica.
 */
export function IzvorTracker() {
  const pathname = usePathname();

  useEffect(() => {
    zabiljeziIzvorPosjeta();
  }, [pathname]);

  return null;
}
