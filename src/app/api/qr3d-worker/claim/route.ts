import { NextResponse } from "next/server";
import { claimQr3dJob, isQr3dWorker } from "@/lib/qr3d-jobs";

/** Воркер спрашивает задание (он за NAT, поэтому ходит к нам сам). 204 — очередь пуста. */
export async function POST(request: Request) {
  if (!isQr3dWorker(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const job = await claimQr3dJob();
  return job ? NextResponse.json(job) : new NextResponse(null, { status: 204 });
}
