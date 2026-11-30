import { redirect } from "next/navigation";

export default function ApprovedTransactionsPage() {
  redirect("/admin/breeze-admin?tab=approved");
}
