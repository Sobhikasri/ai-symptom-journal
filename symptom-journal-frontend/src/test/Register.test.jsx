
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';

import Register from '../pages/Register';
import { useAuth } from '../context/useAuth';

vi.mock('../context/useAuth', () => ({
  useAuth: vi.fn(),
}));

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
}

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <Register />
      <LocationDisplay />
    </MemoryRouter>
  );
}

describe('Register Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders registration form correctly', () => {
    useAuth.mockReturnValue({ register: vi.fn() });

    renderRegister();

    expect(screen.getByText('Create account')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('John Doe')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('you@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Get started' })).toBeInTheDocument();
    expect(screen.getByText('Sign in')).toBeInTheDocument();
  });

  it('registers successfully and navigates to dashboard', async () => {
    const user = userEvent.setup();
    const mockRegister = vi.fn().mockResolvedValue();

    useAuth.mockReturnValue({ register: mockRegister });

    renderRegister();

    await user.type(screen.getByPlaceholderText('John Doe'), 'Test User');
    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com');
    await user.type(document.querySelector('input[type="password"]'), 'TestPassword123');

    await user.click(screen.getByRole('button', { name: 'Get started' }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith(
        'Test User',
        'test@example.com',
        'TestPassword123'
      );

      expect(screen.getByTestId('current-path')).toHaveTextContent('/dashboard');
    });
  });

  it('displays API error when registration fails', async () => {
    const user = userEvent.setup();

    const mockRegister = vi.fn().mockRejectedValue({
      response: {
        data: { detail: 'Email already registered' }
      }
    });

    useAuth.mockReturnValue({ register: mockRegister });

    renderRegister();

    await user.type(screen.getByPlaceholderText('John Doe'), 'Test User');
    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com');
    await user.type(document.querySelector('input[type="password"]'), 'Password123');

    await user.click(screen.getByRole('button', { name: 'Get started' }));

    expect(await screen.findByText('Email already registered')).toBeInTheDocument();
  });

  it('displays generic error when registration fails without API detail', async () => {
    const user = userEvent.setup();

    const mockRegister = vi.fn().mockRejectedValue(new Error('Network error'));

    useAuth.mockReturnValue({ register: mockRegister });

    renderRegister();

    await user.type(screen.getByPlaceholderText('John Doe'), 'Test User');
    await user.type(screen.getByPlaceholderText('you@example.com'), 'test@example.com');
    await user.type(document.querySelector('input[type="password"]'), 'Password123');

    await user.click(screen.getByRole('button', { name: 'Get started' }));

    expect(await screen.findByText('Registration failed')).toBeInTheDocument();
  });
});
