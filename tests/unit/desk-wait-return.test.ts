import {beforeEach,expect,it,vi} from 'vitest';
const m=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),delete:vi.fn()}));
vi.mock('server-only',()=>({}));vi.mock('next/headers',()=>({cookies:async()=>m}));
import {rememberDeskWait,takeDeskWait} from '@/lib/desk-wait-return';
const event='00000000-0000-4000-8000-00000000e001';
beforeEach(()=>vi.clearAllMocks());
it('stores only an event UUID, not code or arbitrary URL',async()=>{await rememberDeskWait('https://example.com/evil');expect(m.set).not.toHaveBeenCalled();await rememberDeskWait(event);expect(m.set).toHaveBeenCalledWith('tc_desk_wait_return',event,expect.objectContaining({httpOnly:true,sameSite:'lax',maxAge:1800}));});
it('consumes safe return after full authentication and rejects tampered route',async()=>{m.get.mockReturnValueOnce({value:event}).mockReturnValueOnce({value:'//example.com'});expect(await takeDeskWait()).toBe(`/einlass/${event}?tageskasse=1`);expect(await takeDeskWait()).toBe(null);expect(m.delete).toHaveBeenCalledTimes(2);});

it("returns to entry without embedding private credentials",async()=>{await rememberDeskWait(event,false);expect(m.set).toHaveBeenCalledWith("tc_desk_wait_return",`entry:${event}`,expect.objectContaining({httpOnly:true}));m.get.mockReturnValueOnce({value:`entry:${event}`});expect(await takeDeskWait()).toBe(`/einlass/${event}`);});
