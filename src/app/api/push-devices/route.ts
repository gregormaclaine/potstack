import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { captureEvent } from "@/lib/posthog";
import { isPushServiceEndpoint } from "@/lib/pushService";

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 256;
const MAX_USER_AGENT_LENGTH = 512;
/** Every Notification is sent to all of a user's Push Devices, so their number has to be bounded. */
const MAX_DEVICES_PER_USER = 10;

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

/** Removes the user's oldest Push Devices beyond the cap. */
async function evictOldestDevices(userId: number): Promise<number> {
  const excess = await prisma.pushDevice.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: MAX_DEVICES_PER_USER,
    select: { id: true },
  });
  if (excess.length === 0) return 0;
  const { count } = await prisma.pushDevice.deleteMany({
    where: { userId, id: { in: excess.map(({ id }) => id) } },
  });
  return count;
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
  const isRefresh = existing?.userId === userId;

  const device = {
    userId,
    ...keys,
    userAgent: request.headers.get("user-agent")?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
  };
  await prisma.pushDevice.upsert({
    where: { endpoint },
    create: { endpoint, ...device },
    // A device that moves here from another user is new to this one, so it must
    // not count as their oldest.
    update: isRefresh ? device : { ...device, createdAt: new Date(), lastPushAt: null },
  });

  const username = session.user.name ?? `userId[${userId}]`;
  if (isRefresh) {
    // Kept apart from "push enabled", which measures adoption.
    captureEvent(username, "push device refreshed");
  } else {
    // After the upsert rather than in a transaction with it, so that the last of
    // several simultaneous registrations sees them all.
    const evictedDevices = await evictOldestDevices(userId);
    captureEvent(username, "push enabled", {
      movedFromAnotherUser: existing !== null,
      evictedDevices,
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
