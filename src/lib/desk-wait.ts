export const deskCode = (value: string) => value.toUpperCase().replace(/[-\s]/g, "");
export const validDeskCode = (value: string) => /^[A-F0-9]{24}$/.test(value);
export function newDeskCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, "0")).join("").toUpperCase();
}
export function deskGuestPath(event: string, rehearsal = false) {
  return `/einlass/${event}?tageskasse=1${rehearsal ? "&probe=1" : ""}`;
}
export type DeskWaitStatus = { number: number; persons: number; status: "cancelled"|"finished"|"missed"|"called"|"paused"|"soon"|"waiting"; notify: boolean; canCancel: boolean; at: string; ahead: number|null };

export type DeskWaitSummary={groups:number;persons:number;estimatedMinutes?:number|null;next:{number:number;persons:number;called:boolean;warned:boolean}[]};
