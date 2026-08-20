import {DEFAULT_PROFILE_ID} from '../../common/profiles';

// The registry talks to electron directly, so the module is faked here. Nothing
// else in this repo's unit tests mocks electron, but the alternative is leaving
// the profile-resolution rules untested.
const {mockFromId} = vi.hoisted(() => ({mockFromId: vi.fn()}));

vi.mock('electron', () => ({
  ipcMain: {on: vi.fn()},
  session: {defaultSession: {}, fromPartition: vi.fn(() => ({}))},
  webContents: {fromId: mockFromId},
}));

vi.mock('../../store', () => ({default: {get: vi.fn(() => [])}}));

// eslint-disable-next-line import/first
import {
  getProfileIdForWebContents,
  registerWebContentsProfile,
  unregisterWebContentsProfile,
} from './profile-registry';

const fakeContents = (id: number, contentsSession: object) => ({
  id,
  session: contentsSession,
});

beforeEach(() => {
  mockFromId.mockReset();
  mockFromId.mockReturnValue(null);
});

describe('unregisterWebContentsProfile', () => {
  it('removes the registration when the profile matches', () => {
    const session = {};
    registerWebContentsProfile(11, 'admin');

    unregisterWebContentsProfile(11, 'admin');

    expect(getProfileIdForWebContents(fakeContents(11, session) as never)).toBe(DEFAULT_PROFILE_ID);
  });

  it('keeps a replacement registration when a stale unregister arrives', () => {
    const session = {};
    // A pane switches profile: the replacement registers, then the outgoing
    // pane's cleanup arrives late for the same (reused) webContents id.
    registerWebContentsProfile(12, 'customer');

    unregisterWebContentsProfile(12, 'admin');

    expect(getProfileIdForWebContents(fakeContents(12, session) as never)).toBe('customer');
  });

  it('ignores an unregister from a renderer that did not register it', () => {
    const session = {};
    registerWebContentsProfile(14, 'admin', 1);

    unregisterWebContentsProfile(14, 'admin', 2);

    expect(getProfileIdForWebContents(fakeContents(14, session) as never)).toBe('admin');
  });

  it('accepts an unregister from the renderer that registered it', () => {
    const session = {};
    registerWebContentsProfile(15, 'admin', 1);

    unregisterWebContentsProfile(15, 'admin', 1);

    expect(getProfileIdForWebContents(fakeContents(15, session) as never)).toBe(DEFAULT_PROFILE_ID);
  });

  it('removes the registration when no profile is supplied', () => {
    const session = {};
    registerWebContentsProfile(13, 'admin');

    unregisterWebContentsProfile(13);

    expect(getProfileIdForWebContents(fakeContents(13, session) as never)).toBe(DEFAULT_PROFILE_ID);
  });
});

describe('getProfileIdForWebContents', () => {
  it('prefers the session mapping over a stale id registration', () => {
    const profileSession = {};
    mockFromId.mockReturnValue({
      id: 20,
      session: profileSession,
      once: vi.fn(),
    });
    registerWebContentsProfile(20, 'admin');

    // A later id registration claims a different profile for the same session;
    // the session is authoritative because it is seeded from persisted state.
    registerWebContentsProfile(21, 'customer');

    expect(getProfileIdForWebContents(fakeContents(21, profileSession) as never)).toBe('admin');
  });

  it('falls back to the default profile for an unknown webContents', () => {
    expect(getProfileIdForWebContents(fakeContents(99, {}) as never)).toBe(DEFAULT_PROFILE_ID);
  });

  it('falls back to the default profile when there is no webContents', () => {
    expect(getProfileIdForWebContents(null)).toBe(DEFAULT_PROFILE_ID);
  });
});
