"use client";

/** Gumb za potvrdu (npr. brisanje) — traži potvrdu prije slanja forme. */
export function ConfirmSubmit({
  poruka,
  children,
  className,
  ariaLabel,
  title,
}: {
  poruka: string;
  children: React.ReactNode;
  className?: string;
  ariaLabel?: string;
  title?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      aria-label={ariaLabel}
      title={title}
      onClick={(e) => {
        if (!window.confirm(poruka)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
