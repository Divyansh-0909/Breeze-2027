"use client";

import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Calendar,
  Users,
  Download,
  Mail,
  Banknote,
} from "lucide-react";

import AdminSidebarShell, {
  type AdminNavGroup,
} from "@/components/admin/admin-sidebar-shell";

const NAV_GROUPS: AdminNavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/admin/breeze-admin", label: "Transactions", icon: LayoutDashboard, exact: true },
      { href: "/admin/breeze-admin/payments", label: "Payments", icon: Banknote },
    ],
  },
  {
    label: "Management",
    items: [
      { href: "/admin/breeze-admin/events", label: "Events", icon: Calendar },
      { href: "/admin/breeze-admin/users", label: "Access & Roles", icon: Users },
    ],
  },
  {
    label: "Resources",
    items: [
      { href: "/admin/breeze-admin/contact", label: "Contact Inquiries", icon: Mail },
      { href: "/admin/breeze-admin/download", label: "Downloads Centre", icon: Download },
    ],
  },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const supabase = createClient();
  const [userEmail, setUserEmail] = useState<string>("");

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user?.email) {
        setUserEmail(data.user.email);
      }
    });
  }, [supabase]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push("/admin/login");
  };

  return (
    <AdminSidebarShell
      brandTitle="Breeze Admin"
      statusLabel="Live"
      navGroups={NAV_GROUPS}
      userDisplayName={userEmail || "Admin"}
      userSubtitle="Super Admin"
      userInitial={userEmail ? userEmail.charAt(0).toUpperCase() : "A"}
      userSubtitleIcon="shield"
      onLogout={handleLogout}
    >
      {children}
    </AdminSidebarShell>
  );
}
