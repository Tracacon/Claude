export type StaffStationStatus = {
 deskMode:"locked"|"closed"|"waitlist"|"cash";
 entryMode:"unknown"|"closed"|"paused"|"open";
 occupancy:"unknown"|"ok"|"warn"|"full";
 canIssueDesk:boolean; entryDigital:boolean; inside:number|null; capacity:number|null;
};
export function staffHint(s:StaffStationStatus|null, lane:"desk"|"entry"){
 if(!s)return "offline";
 if(lane==="desk"){
  if(s.deskMode==="locked")return "locked";
  if(s.deskMode==="waitlist"&&s.canIssueDesk)return "waitlist";
  if(s.deskMode!=="cash")return "closed";
  return "cash";
 }
 return s.entryMode==="open"?(s.occupancy==="full"||s.occupancy==="unknown"?"entryCheck":"entryOpen"):s.entryMode==="paused"?"entryPaused":s.entryMode==="closed"?"entryClosed":"entryUnknown";
}
