import {RootState} from 'renderer/store';
import {configureStore} from '@reduxjs/toolkit';
import {type Mock} from 'vitest';
import {DEFAULT_PROFILE, DEFAULT_PROFILE_ID} from 'common/profiles';
import profilesReducer, {
  addProfile,
  renameProfile,
  setProfileColor,
  deleteProfile,
  selectProfiles,
  selectProfileById,
} from './index';

const mockStore = {
  get: vi.fn(),
  set: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  (window.electron.store.get as Mock) = mockStore.get;
  (window.electron.store.set as Mock) = mockStore.set;
});

describe('profilesSlice', () => {
  const createStore = () =>
    configureStore({
      reducer: {
        profiles: profilesReducer,
      },
    });

  const adminProfile = {id: 'abc', name: 'Admin', color: '#ef4444'};

  it('starts with the default profile', () => {
    const store = createStore();

    expect(selectProfiles(store.getState() as RootState)).toEqual([DEFAULT_PROFILE]);
  });

  it('adds a profile and persists it', () => {
    const store = createStore();

    store.dispatch(addProfile(adminProfile));

    expect(selectProfiles(store.getState() as RootState)).toEqual([DEFAULT_PROFILE, adminProfile]);
    expect(mockStore.set).toHaveBeenCalledWith('profiles', expect.anything());
  });

  it('renames a profile', () => {
    const store = createStore();
    store.dispatch(addProfile(adminProfile));

    store.dispatch(renameProfile({id: 'abc', name: 'Superuser'}));

    expect(selectProfileById('abc')(store.getState() as RootState).name).toBe('Superuser');
  });

  it('changes a profile colour', () => {
    const store = createStore();
    store.dispatch(addProfile(adminProfile));

    store.dispatch(setProfileColor({id: 'abc', color: '#22c55e'}));

    expect(selectProfileById('abc')(store.getState() as RootState).color).toBe('#22c55e');
  });

  it('deletes a profile', () => {
    const store = createStore();
    store.dispatch(addProfile(adminProfile));

    store.dispatch(deleteProfile('abc'));

    expect(selectProfiles(store.getState() as RootState)).toEqual([DEFAULT_PROFILE]);
  });

  it('refuses to delete the default profile', () => {
    const store = createStore();

    store.dispatch(deleteProfile(DEFAULT_PROFILE_ID));

    expect(selectProfiles(store.getState() as RootState)).toEqual([DEFAULT_PROFILE]);
  });

  describe('selectProfileById', () => {
    it('falls back to the default profile for a deleted profile', () => {
      const store = createStore();
      store.dispatch(addProfile(adminProfile));
      store.dispatch(deleteProfile('abc'));

      // A pane still assigned to the deleted profile must resolve to default
      // rather than breaking.
      expect(selectProfileById('abc')(store.getState() as RootState)).toEqual(DEFAULT_PROFILE);
    });

    it('falls back to the default profile for an unassigned pane', () => {
      const store = createStore();

      expect(selectProfileById(undefined)(store.getState() as RootState)).toEqual(DEFAULT_PROFILE);
    });
  });
});
