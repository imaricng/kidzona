"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { PRIVOLA_DOGADJAJ, procitajPrivolu } from "@/lib/privola";
import { trackMeta } from "@/lib/meta";

function jeInternaPutanja(pathname: string): boolean {
  return /^\/(admin|portal)(\/|$)/.test(pathname);
}

/**
 * Sinkronizira odluku iz GDPR bannera s Meta Pixelom (`fbq('consent', ...)`)
 * i bilježi `PageView` pri klijentskim prijelazima između javnih stranica.
 *
 * U `layout.tsx` je postavljeno `fbq.disablePushState = true` prije `fbq('init')`
 * kako Meta Pixel ne bi automatski slao duple `PageView` događaje pri Next.js
 * klijentskoj navigaciji.
 */
export function MetaPixel() {
  const pathname = usePathname();
  const zadnjaPutanjaRef = useRef<string | null>(null);

  // Izloži `trackMeta` za postojeći globalni WhatsApp listener u `layout.tsx`.
  useEffect(() => {
    window.__kzTrackMeta = trackMeta;
    return () => {
      if (window.__kzTrackMeta === trackMeta) {
        delete window.__kzTrackMeta;
      }
    };
  }, []);

  // Prati klijentsku navigaciju (prvo učitavanje obrađuje skripta u <head>).
  // Ref čuva zadnju putanju pa ni React Strict Mode ne šalje dupli PageView.
  useEffect(() => {
    if (zadnjaPutanjaRef.current === null) {
      zadnjaPutanjaRef.current = pathname;
      return;
    }
    if (zadnjaPutanjaRef.current === pathname) return;
    zadnjaPutanjaRef.current = pathname;

    if (jeInternaPutanja(pathname)) return;
    trackMeta("PageView");
  }, [pathname]);

  // Reagira na promjenu privole u GDPR banneru bez osvježavanja stranice.
  useEffect(() => {
    const osvjezi = () => {
      if (typeof window.fbq !== "function") return;
      const prihvaceno = procitajPrivolu() === "prihvaceno";
      if (prihvaceno) {
        window.fbq("consent", "grant");
        if (!jeInternaPutanja(window.location.pathname)) {
          trackMeta("PageView");
        }
      } else {
        window.fbq("consent", "revoke");
      }
    };
    window.addEventListener(PRIVOLA_DOGADJAJ, osvjezi);
    return () => window.removeEventListener(PRIVOLA_DOGADJAJ, osvjezi);
  }, []);

  return null;
}
