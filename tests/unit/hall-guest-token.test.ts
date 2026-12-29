import {expect,it} from "vitest";
import { issueHallGuestToken, verifyHallGuestToken } from "@/lib/hall-guest-token";
const event="c770cd6b-d38a-4269-ab29-d157e2c71f03",secret="c".repeat(64),key="test-only",now=Date.now();
it("validates only signed, time-limited, event-scoped guest cookies",()=>{
  const token=issueHallGuestToken(event,secret,now+60000,key);
  expect(verifyHallGuestToken(token,key,now)).toEqual({event,secret,expires:now+60000});
  expect(verifyHallGuestToken(token.replace(secret,"d".repeat(64)),key,now)).toBeNull();
  expect(verifyHallGuestToken(token,"wrong",now)).toBeNull();
  expect(verifyHallGuestToken(token,key,now+60000)).toBeNull();
  expect(verifyHallGuestToken(issueHallGuestToken(event,secret,now+13*3600000,key),key,now)).toBeNull();
});
