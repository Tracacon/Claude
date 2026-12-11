import { describe, expect, it } from "vitest";
import { trustedPushEndpoint } from "@/lib/push-endpoint";

describe("Ziele für Browser-Mitteilungen", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/subscription",
    "https://updates.push.services.mozilla.com/wpush/v2/subscription",
    "https://web.push.apple.com/subscription",
    "https://client.notify.windows.com/subscription",
  ])("erlaubt den Browserdienst %s", (endpoint) => expect(trustedPushEndpoint(endpoint)).not.toBeNull());

  it.each([
    "https://example.com/notifications",
    "http://fcm.googleapis.com/notifications",
    "https://fcm.googleapis.com:444/notifications",
  ])("weist ungeeignete Ziele zurück", (endpoint) => expect(trustedPushEndpoint(endpoint)).toBeNull());
});
