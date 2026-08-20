import {RootState} from 'renderer/store';
import {configureStore} from '@reduxjs/toolkit';
import {DEFAULT_PROFILE_ID} from 'common/profiles';

// The slice reads electron-store at import time, so the mock has to be in place
// before the import runs.
const {storeState, mockGet, mockSet} = vi.hoisted(() => {
  const state: Record<string, unknown> = {
    'deviceManager.activeDevices': ['10008'],
    'deviceManager.customDevices': [],
    'deviceManager.previewSuites': [{id: 'default', name: 'Default', devices: ['10008', '10013']}],
  };

  // electron-store reads cross the IPC boundary, so every get yields a fresh
  // object rather than a shared reference. Mirror that here.
  const get = vi.fn((key: string) => structuredClone(state[key]));
  const set = vi.fn((key: string, value: unknown) => {
    state[key] = value;
  });

  window.electron.store.get = get as never;
  window.electron.store.set = set as never;

  return {storeState: state, mockGet: get, mockSet: set};
});

// eslint-disable-next-line import/first
import deviceManagerReducer, {
  setDeviceProfile,
  removeProfileAssignments,
  selectDeviceProfileId,
  selectActiveSuite,
} from './index';

const createStore = () =>
  configureStore({
    reducer: {
      deviceManager: deviceManagerReducer,
    },
  });

const resetSuites = (suites: unknown) => {
  storeState['deviceManager.previewSuites'] = suites;
};

beforeEach(() => {
  mockGet.mockClear();
  mockSet.mockClear();
  resetSuites([{id: 'default', name: 'Default', devices: ['10008', '10013']}]);
});

describe('device profile assignment', () => {
  it('defaults a device with no assignment to the default profile', () => {
    const store = createStore();

    expect(selectDeviceProfileId('10008')(store.getState() as RootState)).toBe(DEFAULT_PROFILE_ID);
  });

  it('assigns a device to a profile and persists it', () => {
    const store = createStore();

    store.dispatch(setDeviceProfile({suite: 'default', deviceId: '10008', profileId: 'abc'}));

    expect(selectDeviceProfileId('10008')(store.getState() as RootState)).toBe('abc');
    expect(mockSet).toHaveBeenCalledWith('deviceManager.previewSuites', expect.anything());
  });

  it('leaves other devices in the suite alone', () => {
    const store = createStore();

    store.dispatch(setDeviceProfile({suite: 'default', deviceId: '10008', profileId: 'abc'}));

    expect(selectDeviceProfileId('10013')(store.getState() as RootState)).toBe(DEFAULT_PROFILE_ID);
  });

  it('stores no entry when assigning back to the default profile', () => {
    const store = createStore();

    store.dispatch(setDeviceProfile({suite: 'default', deviceId: '10008', profileId: 'abc'}));
    store.dispatch(
      setDeviceProfile({suite: 'default', deviceId: '10008', profileId: DEFAULT_PROFILE_ID})
    );

    // An absent entry already means "default", so storing it would be redundant.
    expect(selectActiveSuite(store.getState() as RootState).deviceProfiles).toEqual({});
    expect(selectDeviceProfileId('10008')(store.getState() as RootState)).toBe(DEFAULT_PROFILE_ID);
  });

  it('ignores an unknown suite', () => {
    const store = createStore();

    store.dispatch(setDeviceProfile({suite: 'nope', deviceId: '10008', profileId: 'abc'}));

    expect(selectDeviceProfileId('10008')(store.getState() as RootState)).toBe(DEFAULT_PROFILE_ID);
  });

  describe('removeProfileAssignments', () => {
    it('drops assignments for a deleted profile', () => {
      const store = createStore();
      store.dispatch(setDeviceProfile({suite: 'default', deviceId: '10008', profileId: 'abc'}));
      store.dispatch(setDeviceProfile({suite: 'default', deviceId: '10013', profileId: 'xyz'}));

      store.dispatch(removeProfileAssignments('abc'));

      expect(selectDeviceProfileId('10008')(store.getState() as RootState)).toBe(
        DEFAULT_PROFILE_ID
      );
      expect(selectDeviceProfileId('10013')(store.getState() as RootState)).toBe('xyz');
    });

    it('does not write when nothing referenced the profile', () => {
      const store = createStore();
      mockSet.mockClear();

      store.dispatch(removeProfileAssignments('abc'));

      expect(mockSet).not.toHaveBeenCalled();
    });
  });
});
