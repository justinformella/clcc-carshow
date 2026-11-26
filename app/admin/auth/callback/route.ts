import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createServerClient as createServiceClient } from "@/lib/supabase-server";
import { escapeLike } from "@/lib/escapeLike";
import { safeRedirectPath } from "@/lib/safeRedirect";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  // Only allow redirects back to this site.
  const safeDest = safeRedirectPath(searchParams.get("next"), request.nextUrl.origin);
  const response = NextResponse.redirect(new URL(safeDest, request.url));

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  // Verify user is in the admins table
  const { data: admin } = await supabase
    .from("admins")
    .select("id, email")
    .ilike("email", escapeLike(user.email))
    .maybeSingle();

  if (!admin || String(admin.email).toLowerCase() !== user.email.toLowerCase()) {
    await supabase.auth.signOut();
    return NextResponse.redirect(
      new URL("/admin/login?error=not_admin", request.url)
    );
  }

  // Update last login time (use service role to bypass RLS)
  const serviceClient = createServiceClient();
  await serviceClient
    .from("admins")
    .update({ last_login_at: new Date().toISOString() })
    .ilike("email", escapeLike(user.email));

  return response;
}
