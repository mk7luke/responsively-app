import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import profilesReducer from 'renderer/store/features/profiles';
import ProfileManager from '.';

// The device-manager slice reads several `deviceManager.*` keys from
// `window.electron.store.get` at module load time, which the global test
// mock doesn't provide. ProfileManager only needs the action creator, so
// mock the module rather than pulling in its real reducer.
vi.mock('renderer/store/features/device-manager', () => ({
  removeProfileAssignments: vi.fn((profileId: string) => ({
    type: 'deviceManager/removeProfileAssignments',
    payload: profileId,
  })),
}));

const renderWithRedux = () => {
  const store = configureStore({
    reducer: {
      profiles: profilesReducer,
    },
  });

  return {
    ...render(
      <Provider store={store}>
        <ProfileManager />
      </Provider>
    ),
    store,
  };
};

describe('ProfileManager', () => {
  it('renders the profile list', () => {
    renderWithRedux();

    expect(screen.getByText('Profile Manager')).toBeInTheDocument();
    expect(screen.getByText('Default')).toBeInTheDocument();
  });

  it('creates a new profile', async () => {
    renderWithRedux();

    fireEvent.click(screen.getByText('New Profile'));

    fireEvent.change(screen.getByLabelText('Profile Name'), {
      target: {value: 'Work'},
    });
    fireEvent.click(screen.getByText('Add'));

    await waitFor(() => {
      expect(screen.getByText('Work')).toBeInTheDocument();
    });
  });

  it('keeps the profile when destroying its storage fails', async () => {
    const invoke = window.electron.ipcRenderer.invoke as unknown as ReturnType<typeof vi.fn>;
    invoke.mockResolvedValueOnce({done: false});
    // eslint-disable-next-line no-alert
    window.alert = vi.fn();

    renderWithRedux();

    fireEvent.click(screen.getByText('New Profile'));
    fireEvent.change(screen.getByLabelText('Profile Name'), {target: {value: 'Doomed'}});
    fireEvent.click(screen.getByText('Add'));
    await waitFor(() => expect(screen.getByText('Doomed')).toBeInTheDocument());

    fireEvent.click(screen.getByTitle('Delete Profile'));
    fireEvent.click(screen.getByText('Confirm'));

    // Dropping it from the UI would strand its partition on disk with no way
    // to reach it again.
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(screen.getByText('Doomed')).toBeInTheDocument();
  });

  it('offers no delete control for the default profile', () => {
    renderWithRedux();

    expect(screen.getByText('Default')).toBeInTheDocument();
    expect(screen.queryByTitle('Delete Profile')).not.toBeInTheDocument();
  });
});
