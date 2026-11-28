import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase-server";
import { getCurrentEvent } from "@/lib/events";

export async function POST(request: NextRequest) {
  const { code, email } = await request.json();

  if (!code || !email) {
    return NextResponse.json({ valid: false, error: "Code and email are required" }, { status: 400 });
  }

  const supabase = createServerClient();
  const event = await getCurrentEvent(supabase);

  const { data: promo, error } = await supabase
    .from("promo_codes")
    .select("code, email, used, kind, discount_cents, expires_at")
    .eq("code", String(code).toUpperCase().trim())
    .eq("event_id", event.id)
    .maybeSingle();

  if (error || !promo) {
    return NextResponse.json({ valid: false, error: "Invalid promo code" });
  }

  if (promo.used) {
    return NextResponse.json({ valid: false, error: "This code has already been used" });
  }

  if (promo.email.toLowerCase() !== String(email).toLowerCase().trim()) {
    return NextResponse.json({ valid: false, error: "This code is not associated with your email address" });
  }

  if (promo.kind === "early_bird") {
    if (promo.expires_at && Date.now() > new Date(promo.expires_at).getTime()) {
      return NextResponse.json({ valid: false, error: "This early-bird code has expired" });
    }
    return NextResponse.json({
      valid: true,
      code: promo.code,
      kind: "early_bird",
      discount_cents: promo.discount_cents,
      expires_at: promo.expires_at,
    });
  }

  return NextResponse.json({ valid: true, code: promo.code, kind: "free_car" });
}
