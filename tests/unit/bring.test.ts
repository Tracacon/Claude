import { describe, expect, it } from "vitest";
import { bringPath, bringReturn, bringSelection } from "@/lib/bring";

const id="c770cd6b-d38a-4269-ab29-d157e2c71f03";
const target=`/termine/${id}#mitbringen`;
describe("Karte zum richtigen Termin mitbringen",()=>{
  it("verwendet beim Login nur den geprüften Event-Schlüssel",()=>{
    expect(bringPath(id)).toBe(`/termine/${id}/mitbringen`);
    expect(bringReturn(target)).toBe(target);
    for(const input of ["", "https://example.org", "//example.org", id+"?a", id+"/x"]) {
      expect(bringPath(input)).toBeNull();
      expect(bringReturn(`/termine/${input}#mitbringen`)).toBeNull();
    }
  });
  it("erhält andere Zusagen und wählt jeden Termin höchstens einmal",()=>{
    const chosen=["vorhanden"];
    const pick=bringSelection(chosen,id,[{id}]);
    expect(pick).toEqual({selected:[...chosen,id],target,full:false});
    expect(bringSelection(pick.selected,id,[{id}])).toEqual(pick);
    expect(chosen).toEqual(["vorhanden"]);
    expect(bringSelection(chosen,id,[])).toEqual({selected:chosen,full:false,target:undefined});
  });
  it("entfernt bei zehn Terminen keine Zusage",()=>{
    const chosen=Array.from({length:10},(_,i)=>String(i));
    expect(bringSelection(chosen,id,[{id}])).toEqual({selected:chosen,full:true,target});
  });
});
