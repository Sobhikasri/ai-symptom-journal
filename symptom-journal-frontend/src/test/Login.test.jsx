
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';

import Login from '../pages/Login';
import { useAuth } from '../context/useAuth';

vi.mock('../context/useAuth', () => ({
  useAuth: vi.fn(),
}));

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
}

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Login />
      <LocationDisplay />
    </MemoryRouter>
  );
}

describe('Login Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders login form correctly', () => {
    useAuth.mockReturnValue({ login: vi.fn() });

    renderLogin();

    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument();
    expect(screen.getByText('Sign in')).toBeInTheDocument();
    expect(screen.getByText('Create one')).toBeInTheDocument();
  });

  it('logs in successfully and navigates to dashboard', async () => {
    const user = userEvent.setup();
    const mockLogin = vi.fn().mockResolvedValue();

    useAuth.mockReturnValue({ login: mockLogin });

    renderLogin();

    await user.type(
      screen.getByPlaceholderText('you@example.com'),
      'test@example.com'
    );

    await user.type(
      document.querySelector('input[type="password"]'),
      'TestPassword123'
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith(
        'test@example.com',
        'TestPassword123'
      );

      expect(screen.getByTestId('current-path')).toHaveTextContent('/dashboard');
    });
  });

  it('displays API error when login fails', async () => {
    const user = userEvent.setup();

    const mockLogin = vi.fn().mockRejectedValue({
      response: {
        data: { detail: 'Wrong email or password' }
      }
    });

    useAuth.mockReturnValue({ login: mockLogin });

    renderLogin();

    await user.type(
      screen.getByPlaceholderText('you@example.com'),
      'wrong@example.com'
    );

    await user.type(
      document.querySelector('input[type="password"]'),
      'WrongPassword'
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText('Wrong email or password')
    ).toBeInTheDocument();
  });

  it('displays generic error when login fails without API detail', async () => {
    const user = userEvent.setup();

    const mockLogin = vi.fn().mockRejectedValue(new Error('Network error'));

    useAuth.mockReturnValue({ login: mockLogin });

    renderLogin();

    await user.type(
      screen.getByPlaceholderText('you@example.com'),
      'test@example.com'
    );

    await user.type(
      document.querySelector('input[type="password"]'),
      'password123'
    );

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Login failed')).toBeInTheDocument();
  });
});
