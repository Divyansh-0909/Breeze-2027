import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";

export type FloatingAlertVariant = "default" | "destructive" | "success" | "warning" | "info";

/** Fixed top-right floating alert container stacked above modals and sheets without shifting layout. */
export function FloatingAlertStack({ children }: { children: ReactNode }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 top-14 z-[400] flex w-[calc(100%-2rem)] max-w-md flex-col gap-2"
    >
      {children}
    </div>
  );
}

/** Dismissible status alert designed to sit inside FloatingAlertStack. */
export function FloatingStatusAlert({
  variant,
  title,
  message,
  onDismiss,
  dismissLabel = "Dismiss alert",
}: {
  variant: FloatingAlertVariant;
  title: string;
  message: string;
  onDismiss: () => void;
  dismissLabel?: string;
}) {
  const Icon =
    variant === "success"
      ? CheckCircle2
      : variant === "warning"
        ? AlertTriangle
        : variant === "info"
          ? Info
          : AlertCircle;

  return (
    <Alert
      variant={variant}
      className="pointer-events-auto shadow-2xl shadow-black/80 animate-in fade-in slide-in-from-top-2 duration-150"
    >
      <Icon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
      <AlertAction>
        <button
          type="button"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className="admin-squircle-xs p-1 opacity-75 transition-colors hover:bg-white/10 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </AlertAction>
    </Alert>
  );
}

export function DatabaseConnectingAlert({ retryHref }: { retryHref: string }) {
  return (
    <div className="mx-auto max-w-[600px] px-8 py-16">
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>Database Connecting</AlertTitle>
        <AlertDescription>
          The database pooler is warming up. Please refresh the page in a few seconds.
        </AlertDescription>
        <AlertAction>
          <a
            href={retryHref}
            className="admin-squircle-sm inline-block bg-[#e5e5e5] px-3 py-1.5 text-[12px] font-medium text-[#0a0a0a] transition-colors hover:bg-[#d4d4d4]"
          >
            Retry
          </a>
        </AlertAction>
      </Alert>
    </div>
  );
}

export function ClubAccessDeniedAlert() {
  return (
    <div className="mx-auto max-w-[600px] px-8 py-16">
      <Alert variant="warning">
        <ShieldAlert />
        <AlertTitle>Access Denied</AlertTitle>
        <AlertDescription>
          Your account is not assigned to any club role.
        </AlertDescription>
      </Alert>
    </div>
  );
}
