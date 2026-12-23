// Keep this version aligned with edit.html and terms.html.
export const TERMS_VERSION = '2026-12-24';

export function publishConsentError(value: Record<string, unknown>): string | null {
  if (value.termsAccepted !== true) return 'Agree to the Terms of Service and Privacy Policy, and confirm your permission to share the content.';
  if (value.confirmed !== true) return 'Confirm the deletion date and the unrecoverable private edit link before publishing.';
  if (value.termsVersion !== TERMS_VERSION) return 'The Terms of Service have changed. Reload the editor and review the current terms before publishing.';
  return null;
}
