import {createSlice, PayloadAction} from '@reduxjs/toolkit';
import {getDevicesMap, Device} from 'common/deviceList';
import {DEFAULT_PROFILE_ID} from 'common/profiles';
import type {RootState} from '../..';
import {sanitizeSuites} from './utils';

const activeDeviceIds: string[] = window.electron.store.get('deviceManager.activeDevices');

const DEFAULT_DEVICES: Device[] = activeDeviceIds.map((id) => getDevicesMap()[id]);

export interface PreviewSuite {
  id: string;
  name: string;
  devices: string[];
  /**
   * deviceId -> profileId. A device with no entry uses the default profile, so
   * suites saved before profiles existed keep working untouched.
   */
  deviceProfiles?: Record<string, string>;
}

export type PreviewSuites = PreviewSuite[];

export interface DeviceManagerState {
  devices: Device[];
  activeSuite: string;
  suites: PreviewSuites;
}

sanitizeSuites();

const initialState: DeviceManagerState = {
  devices: DEFAULT_DEVICES,
  activeSuite: 'default',
  suites: window.electron.store.get('deviceManager.previewSuites'),
};

export const deviceManagerSlice = createSlice({
  name: 'deviceManager',
  initialState,
  reducers: {
    setDevices: (state, action: PayloadAction<Device[]>) => {
      state.devices = action.payload;
      window.electron.store.set(
        'deviceManager.activeDevices',
        action.payload.map((device) => device.id)
      );
    },
    setSuiteDevices: (state, action: PayloadAction<{suite: string; devices: string[]}>) => {
      const {suite, devices} = action.payload;
      const suites: PreviewSuites = window.electron.store.get('deviceManager.previewSuites');
      const suiteIndex = suites.findIndex((s) => s.id === suite);
      if (suiteIndex === -1) {
        return;
      }
      suites[suiteIndex].devices = devices;
      state.suites = suites;
      window.electron.store.set('deviceManager.previewSuites', suites);
    },
    setActiveSuite(state, action: PayloadAction<string>) {
      state.activeSuite = action.payload;
    },
    addSuite(state, action: PayloadAction<PreviewSuite>) {
      const suites = window.electron.store.get('deviceManager.previewSuites');
      suites.push(action.payload);
      state.suites = suites;
      state.activeSuite = action.payload.id;
      window.electron.store.set('deviceManager.previewSuites', suites);
    },
    addSuites(state, action: PayloadAction<PreviewSuite[]>) {
      const existingSuites = window.electron.store.get('deviceManager.previewSuites');

      const suitesMap = new Map();
      action.payload.forEach((suite) => suitesMap.set(suite.name, suite));

      existingSuites.forEach((suite: PreviewSuite) => {
        if (!suitesMap.has(suite.name)) {
          suitesMap.set(suite.name, suite);
        }
      });

      const mergedSuites = Array.from(suitesMap.values());

      state.suites = mergedSuites;
      state.activeSuite = action.payload[0].id;
      window.electron.store.set('deviceManager.previewSuites', mergedSuites);
    },
    deleteSuite(state, action: PayloadAction<string>) {
      const suites: PreviewSuite[] = window.electron.store.get('deviceManager.previewSuites');
      const suiteIndex = suites.findIndex((s) => s.id === action.payload);
      if (suiteIndex === -1) {
        return;
      }
      suites.splice(suiteIndex, 1);
      state.suites = suites;
      state.activeSuite = suites[0].id;
      window.electron.store.set('deviceManager.previewSuites', suites);
    },
    setDeviceProfile(
      state,
      action: PayloadAction<{suite: string; deviceId: string; profileId: string}>
    ) {
      const {suite, deviceId, profileId} = action.payload;
      const suites: PreviewSuites = window.electron.store.get('deviceManager.previewSuites');
      const suiteIndex = suites.findIndex((s) => s.id === suite);
      if (suiteIndex === -1) {
        return;
      }

      const deviceProfiles = {...(suites[suiteIndex].deviceProfiles ?? {})};

      if (profileId === DEFAULT_PROFILE_ID) {
        // Storing the default assignment explicitly would be redundant: an
        // absent entry already resolves to the default profile.
        delete deviceProfiles[deviceId];
      } else {
        deviceProfiles[deviceId] = profileId;
      }

      const updatedSuites = suites.map((s, index) =>
        index === suiteIndex ? {...s, deviceProfiles} : s
      );

      state.suites = updatedSuites;
      window.electron.store.set('deviceManager.previewSuites', updatedSuites);
    },
    removeProfileAssignments(state, action: PayloadAction<string>) {
      const profileId = action.payload;
      const suites: PreviewSuites = window.electron.store.get('deviceManager.previewSuites');
      let changed = false;

      const updatedSuites = suites.map((suite) => {
        if (suite.deviceProfiles == null) {
          return suite;
        }

        const remaining = Object.fromEntries(
          Object.entries(suite.deviceProfiles).filter(
            ([, assignedProfile]) => assignedProfile !== profileId
          )
        );

        if (Object.keys(remaining).length === Object.keys(suite.deviceProfiles).length) {
          return suite;
        }

        changed = true;
        return {...suite, deviceProfiles: remaining};
      });

      if (!changed) {
        return;
      }

      state.suites = updatedSuites;
      window.electron.store.set('deviceManager.previewSuites', updatedSuites);
    },
    deleteAllSuites(state) {
      const defaultSuites = {
        id: 'default',
        name: 'Default',
        devices: ['10008', '10013', '10015'],
      };
      const suites: PreviewSuite[] = window.electron.store.get('deviceManager.previewSuites');
      window.electron.store.set('deviceManager.previewSuites', [defaultSuites]);
      state.suites = [defaultSuites];
    },
  },
});

// Action creators are generated for each case reducer function
export const {
  setDevices,
  setSuiteDevices,
  setActiveSuite,
  addSuite,
  addSuites,
  deleteSuite,
  setDeviceProfile,
  removeProfileAssignments,
  deleteAllSuites,
} = deviceManagerSlice.actions;

export const selectSuites = (state: RootState) => state.deviceManager.suites;

export const selectActiveSuite = (state: RootState): PreviewSuite => {
  const {activeSuite, suites} = state.deviceManager;
  return suites.find((suite) => suite.id === activeSuite) ?? suites[0];
};

/**
 * The profile a device is assigned to in the active suite. Devices with no
 * assignment use the default profile.
 */
export const selectDeviceProfileId = (deviceId: string) => (state: RootState) =>
  selectActiveSuite(state)?.deviceProfiles?.[deviceId] ?? DEFAULT_PROFILE_ID;

export default deviceManagerSlice.reducer;
