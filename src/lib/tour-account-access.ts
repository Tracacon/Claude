/** Die Altersgrenze wird beim Onboarding als 16+ bestätigt, nicht durch einen
 *  vom Browser gesendeten Wert. Das ist eine Selbstauskunft, keine Altersprüfung. */
export function hasTourAccountAccess(profile: { nickname?: string | null; age_confirmed_at?: string | null; terms_accepted_at?: string | null } | null): boolean {
  return Boolean(profile?.nickname && profile.age_confirmed_at && profile.terms_accepted_at);
}
