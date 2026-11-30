"use client";

import { useEffect, useRef } from "react";

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

/**
 * Šalje Google Ads događaj konverzije na stranici potvrde (/potvrda/[code]).
 * Poštuje Google Consent Mode v2 (bez kolačića dok korisnik ne da privolu)
 * i šalje događaj najviše jednom po rezervaciji u sesiji preglednika
 * (uz `transaction_id` za deduplikaciju na strani Google Adsa).
 */
export function GoogleAdsConversion({
  sendTo,
  value = 1.0,
  currency = "EUR",
  transactionId,
}: {
  sendTo: string;
  value?: number;
  currency?: string;
  transactionId?: string;
}) {
  const poslanoRef = useRef(false);

  useEffect(() => {
    if (!sendTo || poslanoRef.current) return;

    const kljuc = transactionId ? `kz_ads_conv_${transactionId}` : null;
    if (kljuc) {
      try {
        if (sessionStorage.getItem(kljuc)) {
          poslanoRef.current = true;
          return;
        }
      } catch {
        // privatni prozor ili blokiran sessionStorage
      }
    }

    const w = window as GtagWindow;
    w.dataLayer = w.dataLayer || [];
    const gtag: (...args: unknown[]) => void =
      typeof w.gtag === "function"
        ? w.gtag
        : function () {
            // gtag.js očekuje Arguments objekt u dataLayeru (ne običan niz).
            // eslint-disable-next-line prefer-rest-params
            w.dataLayer!.push(arguments);
          };

    gtag("event", "conversion", {
      send_to: sendTo,
      value,
      currency,
      ...(transactionId ? { transaction_id: transactionId } : {}),
    });

    poslanoRef.current = true;
    if (kljuc) {
      try {
        sessionStorage.setItem(kljuc, "1");
      } catch {
        // zanemari
      }
    }
  }, [sendTo, value, currency, transactionId]);

  return null;
}
