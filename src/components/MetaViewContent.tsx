"use client";

import { useEffect, useRef } from "react";
import { trackMeta } from "@/lib/meta";

/**
 * Bilježi Meta Pixel `ViewContent` događaj jednom pri učitavanju stranice
 * (otporno na React Strict Mode; šalje se samo uz GDPR privolu).
 */
export function MetaViewContent({
  contentName,
  contentCategory,
}: {
  contentName: string;
  contentCategory: string;
}) {
  const poslanoRef = useRef<string | null>(null);

  useEffect(() => {
    const kljuc = `${contentName}::${contentCategory}`;
    if (poslanoRef.current === kljuc) return;
    if (trackMeta("ViewContent", { content_name: contentName, content_category: contentCategory })) {
      poslanoRef.current = kljuc;
    }
  }, [contentName, contentCategory]);

  return null;
}
