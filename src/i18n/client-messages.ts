/**
 * Welche Texte an den Browser gehen. Ohne Auswahl trägt jede Seite alle Texte der App mit sich.
 * tests/unit/client-messages.test.ts geht alle Seiten durch und schlägt an, wenn hier ein Bereich fehlt.
 */

/** Nur auf dem Server benutzt (getTranslations): nie im Browser nötig */
export const SERVER_ONLY = [
  "Privacy", "EventPass", "EventPassVisit", "Stations", "StaffLog", "ShowCheck", "EventPassFlyer", "Activity", "EventPassRegie",
  "RoleChoice", "Stats", "AreaUX", "Bring", "World", "Badges", "MonitorFigures", "Legal", "Search", "ViewMode", "CommunityWelcome", "Meta",
] as const;

/** Nur in den Bereichen Team, Admin und Moderation; kommt dort über TeamMessages dazu */
export const TEAM_ONLY = [
  "Kasse", "Hall", "NumberDraw", "DealerOutreach", "ScanTest", "StaffStation", "Rechner", "Moderation", "TeamRoles", "Instagram", "Admin", "Roles",
] as const;

function without<T extends Record<string, unknown>>(messages: T, names: readonly string[]): Partial<T> {
  return Object.fromEntries(Object.entries(messages).filter(([name]) => !names.includes(name))) as Partial<T>;
}

export const guestMessages = <T extends Record<string, unknown>>(messages: T) => without(messages, [...SERVER_ONLY, ...TEAM_ONLY]);
export const teamMessages = <T extends Record<string, unknown>>(messages: T) => without(messages, SERVER_ONLY);
