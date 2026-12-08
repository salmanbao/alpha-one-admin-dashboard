import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "healthy",
    service: "trader",
    ts: new Date().toISOString(),
  });
}
