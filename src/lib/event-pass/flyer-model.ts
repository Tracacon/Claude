import { registerOpen, type Bucket, type Round } from "./model";

export type FlyerReceipt = {
  status: "saved";
  number: string;
  bucket: Bucket;
  startsAt: string;
};
export type FlyerResult = FlyerReceipt | { status: "idle" | "closed" | "unavailable" };
export type RoundTally = { bucket: Bucket; count: number };

export function pickFlyerRound(pool: readonly Round[], now = Date.now()) {
  const open = pool.find(round => registerOpen(round, now));
  return { open, featured: open ?? pool.find(round => now < Date.parse(round.cutoff_at)) ?? pool.at(-1) };
}
