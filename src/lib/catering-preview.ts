import type { DescBlock } from "./event-details";

export const NYCS_CATERING_EVENT = "c770cd6b-d38a-4269-ab29-d157e2c71f03";
export type MenuPreviewGroup = { label: string; items: string[] };
const groupLabels=["Speisen & Süßes","Alkoholfreie Getränke & Heißgetränke","Weitere Getränke"];

/** Extract only known public menu text from the Odoo event description already displayed on the public event page. */
export function nycsPublicMenu(blocks: readonly DescBlock[] = []): MenuPreviewGroup[] {
  const text=(b:DescBlock)=>b.parts.map(p=>p.text).join("").trim();
  const start=blocks.findIndex(b=>b.type==="h"&&text(b)==="Speisen & Getränke");
  if(start<0)return [];
  const groups:MenuPreviewGroup[]=[];
  let group:MenuPreviewGroup|undefined;
  for(const block of blocks.slice(start+1)){
    if(block.type==="h")break;
    const value=text(block);
    if(groupLabels.includes(value)&&block.type==="p"){group={label:value,items:[]};groups.push(group);}
    else if(block.type==="li"&&group&&/\d+,\d{2}\s*€$/.test(value)&&group.items.length<100)group.items.push(value);
    else if(block.type==="p")group=undefined;
  }
  return groups.filter(g=>g.items.length>0);
}
