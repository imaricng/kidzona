"use client";

import { useEffect } from "react";
import { PRIVOLA_DOGADJAJ, procitajPrivolu } from "@/lib/privola";

type GtagWindow = Window & {
  gtag?: (...args: unknown[]) => void;
};

/**
 * Sinkronizira odluku iz GDPR bannera s Google Consent Mode v2.
 * Sam Google tag (gtag.js) učitava se u `<head>` u `layout.tsx` sa zadanim
 * stanjem `denied` (bez postavljanja kolačića) sve dok posjetitelj ne prihvati.
 */
export function GoogleAnalytics() {
  useEffect(() => {
    const osvjezi = () => {
      const stanje = procitajPrivolu() === "prihvaceno" ? "granted" : "denied";
      const gtag = (window as GtagWindow).gtag;
      if (typeof gtag === "function") {
        gtag("consent", "update", {
          ad_storage: stanje,
          ad_user_data: stanje,
          ad_personalization: stanje,
          analytics_storage: stanje,
        });
      }
    };
    window.addEventListener(PRIVOLA_DOGADJAJ, osvjezi);
    return () => window.removeEventListener(PRIVOLA_DOGADJAJ, osvjezi);
  }, []);

  return null;
}
