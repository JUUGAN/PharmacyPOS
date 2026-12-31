import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Extract the IP-check logic as a pure function so it can be tested independently
function isSafaricomIp(ip: string, skipCheck = false): boolean {
  if (skipCheck) return true;
  return ip.startsWith("196.201.214.") || ip.startsWith("196.201.213.");
}

describe("isSafaricomIp — Safaricom IP allowlist", () => {
  it("accepts known Safaricom 196.201.214.x range", () => {
    expect(isSafaricomIp("196.201.214.200")).toBe(true);
    expect(isSafaricomIp("196.201.214.1")).toBe(true);
  });

  it("accepts known Safaricom 196.201.213.x range", () => {
    expect(isSafaricomIp("196.201.213.44")).toBe(true);
  });

  it("rejects unrecognised IPs", () => {
    expect(isSafaricomIp("127.0.0.1")).toBe(false);
    expect(isSafaricomIp("10.0.0.1")).toBe(false);
    expect(isSafaricomIp("196.201.215.1")).toBe(false); // adjacent range, not Safaricom
  });

  it("allows all IPs when skipCheck=true (sandbox mode)", () => {
    expect(isSafaricomIp("127.0.0.1", true)).toBe(true);
    expect(isSafaricomIp("evil.host.example", true)).toBe(true);
  });
});
