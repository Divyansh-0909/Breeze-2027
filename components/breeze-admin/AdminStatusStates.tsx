import { AlertCircle, ShieldAlert } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";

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
