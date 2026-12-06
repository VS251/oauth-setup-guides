import { requestGuide } from "@/lib/service";
import { getStore, serviceDeps } from "@/lib/runtime";

// One research run takes ~2 minutes (measured 112s); leave headroom.
export const maxDuration = 300;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ status: 400, error: "Send JSON: { app, passcode }." }, { status: 400 });
  }
  const { app, passcode } = (body ?? {}) as { app?: unknown; passcode?: unknown };
  if (typeof app !== "string" || typeof passcode !== "string") {
    return Response.json({ status: 400, error: "Send JSON: { app, passcode }." }, { status: 400 });
  }
  const store = getStore();
  if (!store) return Response.json({ status: 503, error: "Storage is not configured." }, { status: 503 });

  const result = await requestGuide(app, passcode, serviceDeps(store));
  return Response.json(result, { status: result.status });
}
