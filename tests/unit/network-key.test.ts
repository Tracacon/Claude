import { describe, expect, it } from "vitest";
import { networkKey } from "@/lib/network-key";

describe("Kennung des Internetanschlusses", () => {
  it("IPv4 bleibt, wie sie ist", () => {
    expect(networkKey("203.0.113.7")).toBe("203.0.113.7");
    expect(networkKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
  it("IPv6: gleiche vordere Hälfte ist derselbe Anschluss, egal wie geschrieben", () => {
    const key = networkKey("2001:db8:0:12::1");
    expect(key).toBe("2001:db8:0:12::/64");
    for (const ip of ["2001:DB8:0:12:aaaa:bbbb:cccc:dddd", "2001:0db8:0000:0012:1:2:3:4", "2001:db8:0:12::"]) expect(networkKey(ip)).toBe(key);
    expect(networkKey("2001:db8:0:13::1")).not.toBe(key);
    expect(networkKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
  });
});
