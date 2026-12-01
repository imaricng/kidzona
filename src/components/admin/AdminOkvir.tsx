"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { AdminNav } from "@/components/admin/AdminNav";

const STORAGE_KEY = "kz_admin_sidebar_skriven";

/**
 * Okvir administracije s mogućnošću sakrivanja bočnog izbornika na desktopu.
 * Stanje se pamti u localStorage kako bi ostalo isto pri prebacivanju stranica.
 */
export function AdminOkvir({
  korisnikIme,
  korisnikRola,
  odjavaLabel,
  odjavaAction,
  mobilnaTraka,
  children,
}: {
  korisnikIme: string;
  korisnikRola: string;
  odjavaLabel: string;
  odjavaAction: () => Promise<void>;
  mobilnaTraka: React.ReactNode;
  children: React.ReactNode;
}) {
  const [skriven, setSkriven] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "1") setSkriven(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  function prebaci() {
    setSkriven((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

  return (
    <div className="min-h-screen bg-paper">
      <div className="flex">
        {/* Sidebar (desktop) */}
        {!skriven && (
          <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-black/5 bg-white p-4 md:flex">
            <div className="mb-6 flex items-center justify-between gap-2">
              <Link href="/" className="flex items-center gap-2 font-display text-lg font-extrabold text-brand-600">
                <Logo size="sm" />
              </Link>
              <button
                type="button"
                onClick={prebaci}
                title="Sakrij izbornik"
                aria-label="Sakrij izbornik"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-ink-400 transition hover:bg-brand-50 hover:text-brand-700"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9 4v16" />
                  <path d="M15 10l-2 2 2 2" />
                </svg>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <AdminNav />
            </div>
            <div className="mt-4 border-t border-black/5 pt-4">
              <p className="px-3 text-sm font-medium text-ink-700">{korisnikIme}</p>
              <p className="px-3 text-xs text-ink-400">{korisnikRola}</p>
              <form action={odjavaAction}>
                <button type="submit" className="mt-2 w-full rounded-xl px-3 py-2 text-left text-sm text-ink-500 hover:bg-red-50 hover:text-red-600">
                  ↪ {odjavaLabel}
                </button>
              </form>
            </div>
          </aside>
        )}

        <div className="min-w-0 flex-1">
          {mobilnaTraka}

          <main className="p-4 sm:p-6 lg:p-8">
            {skriven && (
              <div className="mb-4 hidden md:block">
                <button
                  type="button"
                  onClick={prebaci}
                  title="Prikaži izbornik"
                  aria-label="Prikaži izbornik"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-sm font-medium text-ink-600 shadow-sm ring-1 ring-black/10 transition hover:bg-brand-50 hover:text-brand-700"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M9 4v16" />
                    <path d="M13 10l2 2-2 2" />
                  </svg>
                  Izbornik
                </button>
              </div>
            )}
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
