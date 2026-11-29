import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isLoginRoute = pathname === "/admin/login";
  const isBreezeAdminApi = pathname === "/api/breeze-admin" || pathname.startsWith("/api/breeze-admin/");
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const isBreezeAdminPage = pathname === "/admin/breeze-admin" || pathname.startsWith("/admin/breeze-admin/");
  if (!isAdminPage && !isBreezeAdminApi) return NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) {
    if (isBreezeAdminApi) return NextResponse.json({ error: "Authentication unavailable" }, { status: 503 });
    if (isLoginRoute) return NextResponse.next({ request });
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  let supabaseResponse = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const redirectWithCookies = (path: string, params?: Record<string, string>) => {
    const url = new URL(path, request.url);
    for (const [name, value] of Object.entries(params ?? {})) url.searchParams.set(name, value);

    const response = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach(cookie => response.cookies.set(cookie));
    return response;
  };

  if (!user) {
    if (isLoginRoute) return supabaseResponse;
    if (isBreezeAdminApi) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return redirectWithCookies("/admin/login");
  }

  let { data: role } = await supabase.from("Roles").select("club_name").eq("id", user.id).maybeSingle();
  if (!role?.club_name && user.email) {
    const { data } = await supabase.from("Roles").select("club_name").ilike("email", user.email).maybeSingle();
    role = data;
  }

  if (!role?.club_name) {
    if (isLoginRoute) return supabaseResponse;
    if (isBreezeAdminApi) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return redirectWithCookies("/admin/login", { error: "no_role" });
  }

  if (role.club_name !== "BREEZE") {
    if (isBreezeAdminApi) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (isBreezeAdminPage || isLoginRoute) return redirectWithCookies("/admin/clubs");
  }
  if (isLoginRoute) return redirectWithCookies("/admin/breeze-admin");

  return supabaseResponse;
}
