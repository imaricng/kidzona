declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
    fbq?: ((...args: unknown[]) => void) & {
      disablePushState?: boolean;
      allowDuplicatePageViews?: boolean;
    };
    __kzTrackMeta?: (event: string, params?: Record<string, unknown>, eventId?: string) => boolean;
  }
}

export {};
