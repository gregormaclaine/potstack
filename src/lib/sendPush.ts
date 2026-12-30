import { sendNotification, WebPushError } from "web-push";
import type { PushDevice } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { PushMessage } from "@/lib/pushDecision";
import { isPushServiceEndpoint } from "@/lib/pushService";

const SEND_TIMEOUT_MS = 10_000;

/** Where tapping a Push leads. public/sw.js can't import this, so it has its own copy: keep them the same. */
const FEED_URL = "/notifications";

/** What the service worker (public/sw.js) receives. */
interface PushPayload extends PushMessage {
  url: string;
  /** The recipient's Unread count, shown on the app icon. */
  badge: number;
  /** A Push with the same tag replaces the earlier one on the device. */
  tag: string;
}

interface VapidDetails {
  subject: string;
  publicKey: string;
  privateKey: string;
}

interface SendPushArgs {
  recipientUserId: number;
  notificationId: number;
  tag: string;
  message: PushMessage;
}

/**
 * Pushes one Notification to all of its recipient's Push Devices. Does nothing
 * when Push is not configured. Never rejects, so callers needn't await it.
 */
export async function sendPush({
  recipientUserId,
  notificationId,
  tag,
  message,
}: SendPushArgs): Promise<void> {
  const vapidDetails = readVapidDetails();
  if (!vapidDetails) return;

  try {
    const devices = await prisma.pushDevice.findMany({ where: { userId: recipientUserId } });
    if (devices.length === 0) return;

    const payload: PushPayload = {
      ...message,
      url: FEED_URL,
      badge: await prisma.notification.count({ where: { userId: recipientUserId, read: false } }),
      tag,
    };
    const body = JSON.stringify(payload);
    await Promise.all(devices.map((device) => sendToDevice(device, body, vapidDetails)));
  } catch (error) {
    console.error(`Failed to push Notification ${notificationId}`, error);
  }
}

function readVapidDetails(): VapidDetails | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { subject, publicKey, privateKey } : null;
}

/** Never rejects, so that one bad Push Device can't affect the others. */
async function sendToDevice(device: PushDevice, body: string, vapidDetails: VapidDetails): Promise<void> {
  try {
    if (!isPushServiceEndpoint(device.endpoint)) {
      console.error(`Push Device ${device.id} is not on a known push service; not sending`);
      return;
    }

    try {
      await sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        body,
        { vapidDetails, timeout: SEND_TIMEOUT_MS },
      );
    } catch (error) {
      if (!(error instanceof WebPushError)) throw error;
      if (error.statusCode === 404 || error.statusCode === 410) {
        await prisma.pushDevice.deleteMany({ where: { id: device.id } });
      } else {
        // The error itself holds the endpoint, which is a secret, so log only the response.
        console.error(`Push service refused Push Device ${device.id}: ${error.statusCode} ${error.body}`);
      }
      return;
    }

    // updateMany, because the Push Device may have been removed in the meantime.
    await prisma.pushDevice.updateMany({ where: { id: device.id }, data: { lastPushAt: new Date() } });
  } catch (error) {
    console.error(`Failed to push to Push Device ${device.id}`, error);
  }
}
