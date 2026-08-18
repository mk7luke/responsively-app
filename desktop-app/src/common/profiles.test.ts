import {
  DEFAULT_PROFILE_ID,
  getPartitionForProfile,
  getProfileIdForPartition,
  isDefaultProfile,
} from './profiles';

describe('getPartitionForProfile', () => {
  // This guards the core invariant of the feature: the default profile must keep
  // using the default Electron session, otherwise every existing user loses
  // their cookies on upgrade.
  it('returns undefined for the default profile', () => {
    expect(getPartitionForProfile(DEFAULT_PROFILE_ID)).toBeUndefined();
  });

  it('returns undefined when no profile is assigned', () => {
    expect(getPartitionForProfile(undefined)).toBeUndefined();
    expect(getPartitionForProfile(null)).toBeUndefined();
  });

  it('returns a namespaced persistent partition for other profiles', () => {
    expect(getPartitionForProfile('abc')).toBe('persist:profile-abc');
  });
});

describe('getProfileIdForPartition', () => {
  it('maps the default session back to the default profile', () => {
    expect(getProfileIdForPartition(undefined)).toBe(DEFAULT_PROFILE_ID);
    expect(getProfileIdForPartition('')).toBe(DEFAULT_PROFILE_ID);
  });

  it('maps an unrelated partition to the default profile', () => {
    expect(getProfileIdForPartition('persist:something-else')).toBe(DEFAULT_PROFILE_ID);
  });

  it('round-trips a profile id', () => {
    const partition = getPartitionForProfile('abc') as string;
    expect(getProfileIdForPartition(partition)).toBe('abc');
  });
});

describe('isDefaultProfile', () => {
  it('treats a missing profile as the default profile', () => {
    expect(isDefaultProfile(undefined)).toBe(true);
    expect(isDefaultProfile(null)).toBe(true);
    expect(isDefaultProfile(DEFAULT_PROFILE_ID)).toBe(true);
    expect(isDefaultProfile('abc')).toBe(false);
  });
});
