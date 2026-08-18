import {createSlice, current, isDraft, PayloadAction} from '@reduxjs/toolkit';
import {DEFAULT_PROFILE, DEFAULT_PROFILE_ID, Profile} from 'common/profiles';
import type {RootState} from '../..';

export interface ProfilesState {
  profiles: Profile[];
}

const loadProfiles = (): Profile[] => {
  const profiles = window.electron.store.get('profiles') as Profile[] | undefined;

  if (!Array.isArray(profiles) || profiles.length === 0) {
    return [DEFAULT_PROFILE];
  }

  // The default profile is what every unassigned pane falls back to, so it must
  // always exist even if a stored config somehow lost it.
  if (!profiles.some((profile) => profile.id === DEFAULT_PROFILE_ID)) {
    return [DEFAULT_PROFILE, ...profiles];
  }

  return profiles;
};

const initialState: ProfilesState = {
  profiles: loadProfiles(),
};

// `current` unwraps the Immer draft so a plain array crosses the IPC boundary
// rather than a proxy.
const persist = (profiles: Profile[]) => {
  window.electron.store.set('profiles', isDraft(profiles) ? current(profiles) : profiles);
};

export const profilesSlice = createSlice({
  name: 'profiles',
  initialState,
  reducers: {
    addProfile(state, action: PayloadAction<Profile>) {
      state.profiles.push(action.payload);
      persist(state.profiles);
    },
    renameProfile(state, action: PayloadAction<{id: string; name: string}>) {
      const profile = state.profiles.find((p) => p.id === action.payload.id);
      if (profile == null) {
        return;
      }
      profile.name = action.payload.name;
      persist(state.profiles);
    },
    setProfileColor(state, action: PayloadAction<{id: string; color: string}>) {
      const profile = state.profiles.find((p) => p.id === action.payload.id);
      if (profile == null) {
        return;
      }
      profile.color = action.payload.color;
      persist(state.profiles);
    },
    deleteProfile(state, action: PayloadAction<string>) {
      // The default profile is the fallback for every unassigned pane and owns
      // the default session, so it cannot be deleted.
      if (action.payload === DEFAULT_PROFILE_ID) {
        return;
      }
      state.profiles = state.profiles.filter((profile) => profile.id !== action.payload);
      persist(state.profiles);
    },
  },
});

export const {addProfile, renameProfile, setProfileColor, deleteProfile} = profilesSlice.actions;

export const selectProfiles = (state: RootState) => state.profiles.profiles;

/**
 * Resolves a profile id to a profile, falling back to the default profile when
 * the id is unknown -- which is what a pane assigned to a since-deleted profile
 * hits.
 */
export const selectProfileById =
  (profileId: string | undefined | null) =>
  (state: RootState): Profile => {
    const {profiles} = state.profiles;

    return (
      profiles.find((profile) => profile.id === profileId) ??
      profiles.find((profile) => profile.id === DEFAULT_PROFILE_ID) ??
      DEFAULT_PROFILE
    );
  };

export default profilesSlice.reducer;
