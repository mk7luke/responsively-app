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

  it('offers no delete control for the default profile', () => {
    renderWithRedux();

    expect(screen.getByText('Default')).toBeInTheDocument();
    expect(screen.queryByTitle('Delete Profile')).not.toBeInTheDocument();
  });
});
