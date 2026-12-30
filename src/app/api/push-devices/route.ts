import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { isPushServiceEndpoint } from "@/lib/pushService";

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 256;
const MAX_USER_AGENT_LENGTH = 512;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseEndpoint(body: unknown): string | null {
  if (!isRecord(body) || typeof body.endpoint !== "string") return null;
  const { endpoint } = body;
  if (endpoint.length > MAX_ENDPOINT_LENGTH || !URL.canParse(endpoint)) return null;
  return new URL(endpoint).protocol === "https:" ? endpoint : null;
}

function parseKeys(body: unknown): { p256dh: string; auth: string } | null {
  if (!isRecord(body) || !isRecord(body.keys)) return null;
  const { p256dh, auth } = body.keys;
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (!p256dh || !auth) return null;
  if (p256dh.length > MAX_KEY_LENGTH || auth.length > MAX_KEY_LENGTH) return null;
  return { p256dh, auth };
}

// The body is a serialised browser PushSubscription.
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.isImpersonating) {
    return NextResponse.json(
      { error: "Cannot turn on Push while impersonating" },
      { status: 403 },
    );
  }
  const userId = Number(session.user.id);

  const body: unknown = await request.json().catch(() => null);
  const endpoint = parseEndpoint(body);
  const keys = parseKeys(body);
  if (!endpoint || !isPushServiceEndpoint(endpoint) || !keys) {
    return NextResponse.json({ error: "Invalid push subscription" }, { status: 400 });
  }

  const existing = await prisma.pushDevice.findUnique({
    where: { endpoint },
    select: { userId: true },
  });

  const device = {
    userId,
    ...keys,
    userAgent: request.headers.get("user-agent")?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
  };
  await prisma.pushDevice.upsert({
    where: { endpoint },
    create: { endpoint, ...device },
    update: device,
  });

  // The client re-registers whenever it reads its Push state, so only count the
  // times this device actually became one of the user's Push Devices.
  if (existing?.userId !== userId) {
    captureEvent(session.user.name ?? `userId[${userId}]`, "push enabled", {
      movedFromAnotherUser: existing !== null,
    });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // An admin's own device stays theirs while they impersonate someone, and must
  // still be removed if they sign out without stopping first.
  const userId = Number(session.impersonatorId ?? session.user.id);
  const username = session.impersonatorName ?? session.user.name;

  const endpoint = parseEndpoint(await request.json().catch(() => null));
  if (!endpoint) {
    return NextResponse.json({ error: "Invalid endpoint" }, { status: 400 });
  }

  const { count } = await prisma.pushDevice.deleteMany({ where: { endpoint, userId } });

  if (count > 0) {
    captureEvent(username ?? `userId[${userId}]`, "push disabled");
  }

  return NextResponse.json({ ok: true });
}
