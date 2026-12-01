import { countries } from 'country-flag-icons';
import * as flags from 'country-flag-icons/react/3x2';

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const countryName = (code: string) => { try { return names.of(code) ?? code; } catch { return code; } };
export const flagOptions = countries.filter((code) => /^[A-Z]{2}$/.test(code)).map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));

export function FlagBadge({ code }: { code?: string }) {
  if (!code) return null;
  const Flag = (flags as Record<string, (props: { 'aria-hidden'?: boolean }) => React.JSX.Element>)[code];
  return Flag ? <span className="flag-badge" title={countryName(code)}><Flag aria-hidden /></span> : null;
}

export function FlagBackdrop({ code }: { code?: string }) {
  if (!code) return null;
  const Flag = (flags as Record<string, (props: { 'aria-hidden'?: boolean }) => React.JSX.Element>)[code];
  return Flag ? <span className="flag-backdrop" aria-hidden="true"><Flag aria-hidden /></span> : null;
}
