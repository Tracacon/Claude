import {expect,it} from 'vitest';
import QRCode from 'qrcode';
import sharp from 'sharp';
import jsQR from 'jsqr';
import {entryScanCode,entryScanPayload,entryRange} from '@/lib/entry-wait';
it('Prüf-QR ist eigener Code, kein Login-Link oder fremdes Ticket',async()=>{const v='ABCDEF0123456789ABCDEF0123456789';const qr=await QRCode.toBuffer(entryScanPayload(v),{width:320,margin:4});const {data,info}=await sharp(qr).ensureAlpha().raw().toBuffer({resolveWithObject:true});const read=jsQR(new Uint8ClampedArray(data),info.width,info.height)?.data;expect(entryScanCode(read??'')).toBe(v);expect(entryScanCode('https://www.eventim.de/123')).toBeNull();expect(entryScanCode('https://tracacon.de/#einlass=ABCDEF0123456789')).toBeNull();expect(entryScanCode('TRACACON:E:ABC')).toBeNull();expect(entryRange(4,6)).toBe('E 4–6');expect(entryRange(2,2)).toBe('E 2');});
