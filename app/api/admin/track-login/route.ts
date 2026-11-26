import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createServerClient } from "@/lib/supabase-server";
import { escapeLike } from "@/lib/escapeLike";

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;

  // Record the login for the signed-in admin only; never trust an email from the body.
  if (auth.role === "internal") {
    return NextResponse.json({ error: "Not a user session" }, { status: 400 });
  }
  const email = auth.email;

  try {
    const supabase = createServerClient();
    await supabase
      .from("admins")
      .update({ last_login_at: new Date().toISOString() })
      .ilike("email", escapeLike(email));

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
