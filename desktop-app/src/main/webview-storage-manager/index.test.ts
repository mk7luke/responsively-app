import {DEFAULT_PROFILE_ID} from '../../common/profiles';

import {destroyProfileStorage, getPartitionStorageDirName} from './index';

describe('getPartitionStorageDirName', () => {
  // Verified empirically against Electron 43: session.fromPartition strips the
  // 'persist:' prefix and lowercases the remainder when it names the directory
  // under <userData>/Partitions/. If this ever changes, destroyProfileStorage
  // would silently fail to remove a deleted profile's data from disk.
  it('strips the persist: prefix and lowercases the remainder', () => {
    expect(getPartitionStorageDirName('persist:profile-Test-ABC-123')).toBe('profile-test-abc-123');
  });

  it('lowercases a partition with no persist: prefix', () => {
    expect(getPartitionStorageDirName('profile-Mixed-Case')).toBe('profile-mixed-case');
  });
});

describe('destroyProfileStorage', () => {
  // Guards the critical safety invariant: the default profile maps to the
  // default Electron session, which holds the user's real (non-profile)
  // browsing data. Destroying it would be catastrophic, so it must always be
  // refused before any session or filesystem API is touched.
  it('refuses to destroy the default profile', async () => {
    const result = await destroyProfileStorage({profileId: DEFAULT_PROFILE_ID});
    expect(result).toEqual({done: false});
  });

  it('refuses when no profile id is effectively provided (treated as default)', async () => {
    const result = await destroyProfileStorage({profileId: undefined as unknown as string});
    expect(result).toEqual({done: false});
  });
});
