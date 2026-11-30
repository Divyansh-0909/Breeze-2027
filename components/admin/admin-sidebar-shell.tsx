"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Loader2,
  LogOut,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";

export interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

interface AdminSidebarShellProps {
  brandTitle: string;
  statusLabel: string;
  navGroups: AdminNavGroup[];
  userDisplayName: string;
  userSubtitle: string;
  userInitial: string;
  userSubtitleIcon: "shield" | "building";
  onLogout: () => void | Promise<void>;
  children: React.ReactNode;
}

function isNavItemActive(pathname: string, href: string, exact?: boolean) {
  if (exact) return pathname === href;
  return pathname.startsWith(href);
}

function AdminSidebarInner({
  brandTitle,
  statusLabel,
  navGroups,
  userDisplayName,
  userSubtitle,
  userInitial,
  userSubtitleIcon,
  onLogout,
  children,
}: AdminSidebarShellProps) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile, state } = useSidebar();
  const [navigatingHref, setNavigatingHref] = useState<string | null>(null);

  useEffect(() => {
    setNavigatingHref(null);
  }, [pathname]);

  const activeLabel = useMemo(() => {
    for (const group of navGroups) {
      for (const item of group.items) {
        if (isNavItemActive(pathname, item.href, item.exact)) {
          return item.label;
        }
      }
    }
    return brandTitle;
  }, [brandTitle, navGroups, pathname]);

  return (
    <>
      {navigatingHref && (
        <div className="fixed left-0 right-0 top-0 z-[999] h-[2px] animate-pulse bg-gradient-to-r from-neutral-500 via-white to-neutral-300" />
      )}

      <Sidebar variant="inset" collapsible="offcanvas" className="border-r-0">
        <SidebarHeader className="h-[52px] justify-center border-b border-[#1e1e1e] px-3 py-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded"
                style={{ background: "#1a1a1a", border: "1px solid #2a2a2a" }}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#e5e5e5"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              </div>
              <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-[#e5e5e5]">
                {brandTitle}
              </span>
            </div>

            <div
              className="flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium"
              style={{
                background: "#161616",
                border: "1px solid #222",
                color: "#34d399",
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{statusLabel}</span>
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent className="px-1 py-2">
          {navGroups.map((group) => (
            <SidebarGroup key={group.label} className="px-1.5 py-1.5">
              <SidebarGroupLabel className="h-6 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#555]">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => {
                    const active = isNavItemActive(
                      pathname,
                      item.href,
                      item.exact
                    );
                    const isLoadingThis = navigatingHref === item.href && !active;
                    const Icon = item.icon;

                    return (
                      <SidebarMenuItem key={item.href}>
                        <SidebarMenuButton
                          asChild
                          isActive={active}
                          tooltip={item.label}
                          className="admin-squircle-sm h-auto px-2.5 py-[7px] text-[13px] font-medium text-[#777] transition-colors duration-100 hover:bg-[#161616] hover:text-[#aaa] data-[active=true]:bg-[#1a1a1a] data-[active=true]:text-[#e5e5e5]"
                        >
                          <Link
                            href={item.href}
                            onClick={() => {
                              if (!active) setNavigatingHref(item.href);
                              if (isMobile) setOpenMobile(false);
                            }}
                          >
                            <Icon
                              className="h-[15px] w-[15px] shrink-0"
                              strokeWidth={1.8}
                              style={{ opacity: active ? 1 : 0.6 }}
                            />
                            <span className="flex-1 truncate">{item.label}</span>
                            {isLoadingThis && (
                              <Loader2 className="ml-auto h-3 w-3 shrink-0 animate-spin text-neutral-400" />
                            )}
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter className="space-y-1.5 border-t border-[#1e1e1e] p-2">
          <div
            className="admin-squircle-sm flex items-center gap-2.5 px-2.5 py-2"
            style={{ background: "#141414", border: "1px solid #1d1d1d" }}
          >
            <div
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-neutral-200"
              style={{ background: "#222" }}
            >
              {userInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-medium text-[#d5d5d5]">
                {userDisplayName}
              </p>
              <div className="flex items-center gap-1 text-[10px] text-[#666]">
                {userSubtitleIcon === "shield" ? (
                  <ShieldCheck className="h-[10px] w-[10px] shrink-0 text-emerald-400" />
                ) : (
                  <Building2 className="h-[10px] w-[10px] shrink-0 text-neutral-400" />
                )}
                <span className="truncate">{userSubtitle}</span>
              </div>
            </div>
          </div>

          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={onLogout}
                className="admin-squircle-sm h-auto px-2.5 py-[7px] text-[12px] font-medium text-[#777] transition-colors duration-100 hover:bg-[#181414] hover:text-[#f87171]"
              >
                <LogOut className="h-[14px] w-[14px] shrink-0" strokeWidth={1.8} />
                <span>Sign out</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0 bg-[#0a0a0a] md:border md:border-[#1e1e1e]">
        <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b border-[#1e1e1e] bg-[#0a0a0a] transition-[width,height] ease-linear md:rounded-t-xl">
          <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
            <SidebarTrigger className="admin-squircle-sm -ml-1 text-[#888] hover:bg-[#1a1a1a] hover:text-[#e5e5e5]" />
            <Separator orientation="vertical" className="mx-2 h-4 bg-[#262626]" />
            <span className="truncate text-sm font-medium text-[#e5e5e5]">
              {activeLabel}
            </span>

            {(isMobile || state === "collapsed") && (
              <div
                className="ml-auto flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-medium"
                style={{
                  background: "#161616",
                  border: "1px solid #222",
                  color: "#34d399",
                }}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>{statusLabel}</span>
              </div>
            )}
          </div>
        </header>

        <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      </SidebarInset>
    </>
  );
}

export default function AdminSidebarShell(props: AdminSidebarShellProps) {
  return (
    <SidebarProvider className="admin-sidebar-theme">
      <AdminSidebarInner {...props} />
    </SidebarProvider>
  );
}
