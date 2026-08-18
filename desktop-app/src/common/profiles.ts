/**
 * Profiles let each device pane run against an isolated browsing session, so the
 * same site can be logged in as different users in different panes.
 *
 * The default profile deliberately maps to the *default* Electron session (no
 * partition) rather than a named one. Giving it a named partition would orphan
 * the cookies of every existing user on upgrade.
 */

export const DEFAULT_PROFILE_ID = 'default';

export const PROFILE_PARTITION_PREFIX = 'persist:profile-';

export interface Profile {
  id: string;
  name: string;
  color: string;
}

export const PROFILE_COLORS = [
  '#64748b', // slate
  '#ef4444', // red
  '#f97316', // orange
  '#eab308', // yellow
  '#22c55e', // green
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#a855f7', // purple
];

export const DEFAULT_PROFILE: Profile = {
  id: DEFAULT_PROFILE_ID,
  name: 'Default',
  color: PROFILE_COLORS[0],
};

export const isDefaultProfile = (profileId: string | undefined | null) =>
  profileId == null || profileId === DEFAULT_PROFILE_ID;

/**
 * Returns the webview partition for a profile, or undefined for the default
 * profile so that its panes keep using the default session.
 */
export const getPartitionForProfile = (profileId: string | undefined | null): string | undefined =>
  isDefaultProfile(profileId) ? undefined : `${PROFILE_PARTITION_PREFIX}${profileId}`;

/**
 * Inverse of getPartitionForProfile. Returns the default profile id for the
 * default session so callers always get a usable profile id back.
 */
export const getProfileIdForPartition = (partition: string | undefined | null): string =>
  partition == null || !partition.startsWith(PROFILE_PARTITION_PREFIX)
    ? DEFAULT_PROFILE_ID
    : partition.slice(PROFILE_PARTITION_PREFIX.length);
