import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { UserRole } from "@/types";
import { roleCanAccessPath, roleDestinations } from "@/lib/auth/roles";

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const protectedPath = /^\/(admin|tutor|student|parent|assisted)(\/|$)/.test(request.nextUrl.pathname);
  if (!protectedPath || !url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies: Array<{ name: string; value: string; options: CookieOptions }>) {
        cookies.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          response.cookies.set(name, value, options);
        });
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/", request.url));

  const { data: profile } = await supabase.from("users").select("role, is_suspended").eq("id", user.id).maybeSingle();
  if (profile?.is_suspended) return NextResponse.redirect(new URL("/?suspended=1", request.url));
  const role = profile?.role as UserRole | null;
  if (!role) return NextResponse.redirect(new URL("/", request.url));
  if (!roleCanAccessPath(role, request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL(roleDestinations[role], request.url));
  }
  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/tutor/:path*", "/student/:path*", "/parent/:path*", "/assisted/:path*"],
};
