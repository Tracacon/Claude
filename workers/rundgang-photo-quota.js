import { DurableObject } from "cloudflare:workers";

const perAccount = 30, dailyTotal = 100;
const dayMs = 86_400_000;

export class RundgangFotoKontingent extends DurableObject {
  async reserve(account) {
    // A single named object per environment enforces the limit across regions.
    const day = Math.floor(Date.now() / dayMs);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(day + ":" + account));
    const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    return this.ctx.storage.transaction(async txn => {
      let quota = await txn.get("quota");
      // A call that crossed midnight while hashing must not reset a newer quota.
      if (quota?.day > day) return false;
      if (quota?.day !== day) quota = { day, total: 0, accounts: {} };
      const count = quota.accounts[key] ?? 0;
      if (quota.total >= dailyTotal || count >= perAccount) return false;
      quota.accounts[key] = count + 1;
      quota.total++;
      await txn.put("quota", quota);
      return true;
    });
  }
}
