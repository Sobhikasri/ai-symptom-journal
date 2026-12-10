
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

import ProtectedRoute from '../components/ProtectedRoute';
import { useAuth } from '../context/useAuth';

vi.mock('../context/useAuth', () => ({
  useAuth: vi.fn(),
}));

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
}

function renderProtectedRoute(user) {
  useAuth.mockReturnValue({ user });

  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <LocationDisplay />
      <Routes>
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <h1>Dashboard Content</h1>
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<h1>Login Page</h1>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('ProtectedRoute Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows authenticated users to access protected pages', () => {
    renderProtectedRoute({ id: 1, name: 'Test User' });

    expect(screen.getByText('Dashboard Content')).toBeInTheDocument();
    expect(screen.getByTestId('current-path')).toHaveTextContent('/dashboard');
  });

  it('redirects unauthenticated users to login', () => {
    renderProtectedRoute(null);

    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(screen.getByTestId('current-path')).toHaveTextContent('/login');
    expect(screen.queryByText('Dashboard Content')).not.toBeInTheDocument();
  });
});
