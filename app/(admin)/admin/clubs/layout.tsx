"use client";

import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Calendar, Users } from "lucide-react";

import AdminSidebarShell, {
  type AdminNavGroup,
} from "@/components/admin/admin-sidebar-shell";

const NAV_GROUPS: AdminNavGroup[] = [
  {
    label: "Dashboard",
    items: [
      { href: "/admin/clubs", label: "My Events", icon: Calendar, exact: true },
      { href: "/admin/clubs/participants", label: "Participants", icon: Users },
    ],
  },
];

export default function ClubLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const supabase = createClient();
  const [userEmail, setUserEmail] = useState<string>("");
  const [clubName, setClubName] = useState<string>("");

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (data?.user?.email) {
        setUserEmail(data.user.email);
        const { data: role } = await supabase
          .from("Roles")
          .select("club_name")
          .eq("id", data.user.id)
          .maybeSingle();
        if (role?.club_name) {
          setClubName(role.club_name);
        }
      }
    });
  }, [supabase]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push("/admin/login");
  };

  const userInitial = clubName
    ? clubName.charAt(0).toUpperCase()
    : userEmail
      ? userEmail.charAt(0).toUpperCase()
      : "C";

  return (
    <AdminSidebarShell
      brandTitle="Club Panel"
      statusLabel="Connected"
      navGroups={NAV_GROUPS}
      userDisplayName={clubName || "Club Admin"}
      userSubtitle={userEmail || "Representative"}
      userInitial={userInitial}
      userSubtitleIcon="building"
      onLogout={handleLogout}
    >
      {children}
    </AdminSidebarShell>
  );
}
