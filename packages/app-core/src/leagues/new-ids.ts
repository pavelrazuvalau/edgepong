import type { CoreDeps } from '../shared/deps.js';
import {
  parseLeagueId,
  parseMembershipId,
  type LeagueId,
  type MembershipId,
} from '../shared/ids.js';

type IdDeps = Pick<CoreDeps, 'ids'>;

export function newLeagueId(deps: IdDeps): LeagueId {
  const id = parseLeagueId(deps.ids.next());
  if (id === null) throw new TypeError('IdGenerator returned an id that is not a UUID v7');
  return id;
}

export function newMembershipId(deps: IdDeps): MembershipId {
  const id = parseMembershipId(deps.ids.next());
  if (id === null) throw new TypeError('IdGenerator returned an id that is not a UUID v7');
  return id;
}
