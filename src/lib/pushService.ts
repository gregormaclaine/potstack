// Endpoints come from the client, so without this list a user could make the
// server send requests to any address they like.
const PUSH_SERVICE_HOSTS = [
  "fcm.googleapis.com", // Chrome, Edge on Android, Samsung Internet
  "push.apple.com", // Safari and every iOS browser
  "push.services.mozilla.com", // Firefox
  "notify.windows.com", // Edge on Windows
];

/** Whether an endpoint belongs to a browser vendor's push service, on the standard HTTPS port. */
export function isPushServiceEndpoint(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port } = new URL(endpoint);
  return (
    protocol === "https:" &&
    port === "" &&
    PUSH_SERVICE_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))
  );
}
