import {expect,it} from 'vitest';
import {deskCode,validDeskCode,newDeskCode,deskGuestPath} from '@/lib/desk-wait';
it('normalises only separators and accepts 96-bit uppercase claim codes',()=>{
 expect(deskCode('aaab-bbbb cccccccc dddddddd')).toBe('AAABBBBBCCCCCCCCDDDDDDDD');
 const codes=Array.from({length:100},newDeskCode);expect(new Set(codes).size).toBe(100);expect(codes.every(validDeskCode)).toBe(true);
 expect(validDeskCode('K123')).toBe(false);expect(validDeskCode('Z'.repeat(24))).toBe(false);
});
it('uses a public path with no private token or arbitrary redirect',()=>{
 expect(deskGuestPath('event')).toBe('/einlass/event?tageskasse=1');
 expect(deskGuestPath('event',true)).toBe('/einlass/event?tageskasse=1&probe=1');
});
