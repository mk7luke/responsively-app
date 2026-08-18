import type Store from 'electron-store';

import {PREVIEW_LAYOUTS} from '../common/constants';
import {DEFAULT_PROFILE, DEFAULT_PROFILE_ID} from '../common/profiles';
import {migrations} from './migrations';

type StoreState = {
  ui?: {
    previewlayout?: string;
    previewLayout?: string;
  };
  profiles?: {id: string; name: string; color: string}[];
  webPermissions?: {profileId?: string; origin: string; permissions?: unknown[]}[];
};

const getValue = (state: StoreState, key: string) =>
  key.split('.').reduce<unknown>((current, segment) => {
    if (current == null || typeof current !== 'object') {
      return undefined;
    }

    return (current as Record<string, unknown>)[segment];
  }, state);

const setValue = (state: StoreState, key: string, value: unknown) => {
  const segments = key.split('.');
  const lastSegment = segments.pop();

  if (lastSegment == null) {
    return;
  }

  let current: Record<string, unknown> = state as Record<string, unknown>;
  for (const segment of segments) {
    if (current[segment] == null || typeof current[segment] !== 'object') {
      current[segment] = {};
    }

    current = current[segment] as Record<string, unknown>;
  }

  current[lastSegment] = value;
};

const deleteValue = (state: StoreState, key: string) => {
  const segments = key.split('.');
  const lastSegment = segments.pop();

  if (lastSegment == null) {
    return;
  }

  let current: Record<string, unknown> | undefined = state as Record<string, unknown>;
  for (const segment of segments) {
    const next = current?.[segment];
    if (next == null || typeof next !== 'object') {
      return;
    }

    current = next as Record<string, unknown>;
  }

  delete current?.[lastSegment];
};

const createStoreMock = (state: StoreState) =>
  ({
    get: vi.fn((key: string) => getValue(state, key)),
    set: vi.fn((key: string, value: unknown) => setValue(state, key, value)),
    delete: vi.fn((key: string) => deleteValue(state, key)),
  } as unknown as Store);

describe('migrations', () => {
  it('moves the legacy previewlayout value to previewLayout', () => {
    const state: StoreState = {
      ui: {
        previewlayout: PREVIEW_LAYOUTS.INDIVIDUAL,
      },
    };
    const store = createStoreMock(state);

    migrations['1.18.1'](store);

    expect(store.set).toHaveBeenCalledWith('ui.previewLayout', PREVIEW_LAYOUTS.INDIVIDUAL);
    expect(store.delete).toHaveBeenCalledWith('ui.previewlayout');
    expect(state.ui?.previewLayout).toBe(PREVIEW_LAYOUTS.INDIVIDUAL);
    expect(state.ui?.previewlayout).toBeUndefined();
  });

  it('keeps the new previewLayout value when both keys exist', () => {
    const state: StoreState = {
      ui: {
        previewlayout: PREVIEW_LAYOUTS.COLUMN,
        previewLayout: PREVIEW_LAYOUTS.MASONRY,
      },
    };
    const store = createStoreMock(state);

    migrations['1.18.1'](store);

    expect(store.set).not.toHaveBeenCalledWith('ui.previewLayout', PREVIEW_LAYOUTS.COLUMN);
    expect(store.delete).toHaveBeenCalledWith('ui.previewlayout');
    expect(state.ui?.previewLayout).toBe(PREVIEW_LAYOUTS.MASONRY);
    expect(state.ui?.previewlayout).toBeUndefined();
  });

  describe('1.18.2 — profiles', () => {
    it('seeds the default profile when none exist', () => {
      const state: StoreState = {};
      const store = createStoreMock(state);

      migrations['1.18.2'](store);

      expect(state.profiles).toEqual([DEFAULT_PROFILE]);
    });

    it('leaves existing profiles untouched', () => {
      const existing = [
        {id: 'default', name: 'Default', color: '#64748b'},
        {id: 'abc', name: 'Admin', color: '#ef4444'},
      ];
      const state: StoreState = {profiles: existing};
      const store = createStoreMock(state);

      migrations['1.18.2'](store);

      expect(store.set).not.toHaveBeenCalledWith('profiles', expect.anything());
      expect(state.profiles).toEqual(existing);
    });

    it('scopes existing web permissions to the default profile', () => {
      const state: StoreState = {
        webPermissions: [
          {origin: 'https://example.com', permissions: [{type: 'media', status: 'GRANTED'}]},
        ],
      };
      const store = createStoreMock(state);

      migrations['1.18.2'](store);

      expect(state.webPermissions?.[0].profileId).toBe(DEFAULT_PROFILE_ID);
      expect(state.webPermissions?.[0].origin).toBe('https://example.com');
      expect(state.webPermissions?.[0].permissions).toEqual([{type: 'media', status: 'GRANTED'}]);
    });

    it('does not overwrite a permission that is already scoped', () => {
      const state: StoreState = {
        webPermissions: [{profileId: 'abc', origin: 'https://example.com'}],
      };
      const store = createStoreMock(state);

      migrations['1.18.2'](store);

      expect(state.webPermissions?.[0].profileId).toBe('abc');
    });

    it('does not write web permissions when there are none', () => {
      const state: StoreState = {webPermissions: []};
      const store = createStoreMock(state);

      migrations['1.18.2'](store);

      expect(store.set).not.toHaveBeenCalledWith('webPermissions', expect.anything());
    });

    it('does not assign devices to profiles', () => {
      const state: StoreState = {};
      const store = createStoreMock(state);

      migrations['1.18.2'](store);

      expect(store.set).not.toHaveBeenCalledWith('deviceManager.previewSuites', expect.anything());
    });
  });
});
