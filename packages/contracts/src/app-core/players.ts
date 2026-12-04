import { z } from 'zod';

const displayName = z.string().trim().min(1).max(40);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const initials = z.string().min(1).max(3);

export const CreatePlayerInput = z.strictObject({ displayName, color, initials });
export type CreatePlayerInput = z.infer<typeof CreatePlayerInput>;

/** First start in local mode: the same fields as a new player, who becomes "me". */
export const SetUpProfileInput = CreatePlayerInput;
export type SetUpProfileInput = CreatePlayerInput;

/** Changes the given fields of a player; at least one must be given. */
export const RenamePlayerInput = z
  .strictObject({
    playerId: z.string().min(1),
    displayName: displayName.optional(),
    color: color.optional(),
    initials: initials.optional(),
  })
  .refine((i) => i.displayName !== undefined || i.color !== undefined || i.initials !== undefined, {
    message: 'give at least one of displayName, color, initials',
  });
export type RenamePlayerInput = z.infer<typeof RenamePlayerInput>;

export const PlayerView = z
  .strictObject({ id: z.string(), displayName, color, initials, isMe: z.boolean() })
  .readonly();
export type PlayerView = z.infer<typeof PlayerView>;

/** "Me" on this device (`profile.setUp`, `profile.get`): the acting player's id and view. */
export const ProfileView = z
  .strictObject({ actor: z.string().min(1), player: PlayerView })
  .readonly();
export type ProfileView = z.infer<typeof ProfileView>;
