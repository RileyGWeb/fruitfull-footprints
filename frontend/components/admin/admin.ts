// The Admin screen's pure bits: who is listed for a search, and what each person's row offers.
import type { Member } from '@/lib/types.ts';

/**
 * What a leader can do about someone getting in:
 * - `none`: no password yet, so give one;
 * - `readable`: their password can be read back to them;
 * - `hashed`: they have one, set before passwords were kept, so it can only be replaced.
 */
export type LoginState = 'none' | 'readable' | 'hashed';

export function loginState(member: Pick<Member, 'has_login' | 'can_reveal'>): LoginState {
  if (!member.has_login) return 'none';
  return member.can_reveal ? 'readable' : 'hashed';
}

/** Everyone whose name has the search in it (any case, any spaces around it), by name. All of them for a blank search. */
export function adminRows<T extends Pick<Member, 'name'>>(members: T[], search: string): T[] {
  const needle = search.trim().toLowerCase();
  return members
    .filter(m => !needle || m.name.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** “8 people · 6 can sign in · 2 without a password”. */
export function adminSummary(members: Pick<Member, 'has_login'>[]): string {
  const signIn = members.filter(m => m.has_login).length;
  const without = members.length - signIn;
  const parts = [`${members.length} ${members.length === 1 ? 'person' : 'people'}`, `${signIn} can sign in`];
  if (without > 0) parts.push(`${without} without a password`);
  return parts.join(' · ');
}
