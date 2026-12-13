import { FLOOR_DEALERS, standLabel } from "./event-floor-plan";
import type { StandShop } from "./tour-stands";

type Match = Pick<StandShop, "odoo_partner_id" | "stand_nr" | "nickname">;
export function reviewStands(rows: readonly Match[], participants: readonly number[]) {
  return FLOOR_DEALERS.map(stand => {
    const direct = rows.filter(r => r.stand_nr === stand.nr);
    const booking = rows.filter(r => r.stand_nr === null && stand.odoo !== undefined && r.odoo_partner_id === stand.odoo);
    const accounts = direct.length ? direct : booking;
    return {
      nr: stand.nr, label: standLabel(stand.nr), name: stand.name,
      nickname: accounts.length === 1 ? accounts[0].nickname : null,
      ambiguous: accounts.length > 1, participating: participants.includes(stand.nr),
    };
  });
}
