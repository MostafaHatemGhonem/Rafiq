import { NextResponse } from "next/server";
import { getXpRulesCatalog } from "@/server/modules/points";

export async function GET() {
  return NextResponse.json(getXpRulesCatalog());
}
