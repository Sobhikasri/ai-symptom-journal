
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import Dashboard from '../pages/Dashboard';
import api from '../api/axios';
import { useAuth } from '../context/useAuth';

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
  },
}));

vi.mock('../context/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../pages/SymptomForm', () => ({
  default: () => <div>Mock Symptom Form</div>,
}));

vi.mock('../pages/VitalsForm', () => ({
  default: () => <div>Mock Vitals Form</div>,
}));

vi.mock('../pages/Insights', () => ({
  default: () => <div>Mock Insights</div>,
}));

vi.mock('../pages/Chat', () => ({
  default: () => <div>Mock AI Chat</div>,
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => <div>{children}</div>,
  LineChart: () => <div>Line Chart</div>,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  RadarChart: () => <div>Radar Chart</div>,
  Radar: () => null,
  PolarGrid: () => null,
  PolarAngleAxis: () => null,
  PolarRadiusAxis: () => null,
}));

describe('Dashboard Component', () => {
  let logout;

  beforeEach(() => {
    vi.clearAllMocks();

    logout = vi.fn();

    useAuth.mockReturnValue({
      user: { id: 1, name: 'Test User' },
      logout,
    });

    api.get.mockResolvedValue({ data: [] });
  });

  it('renders dashboard with empty history', async () => {
    render(<Dashboard />);

    expect(screen.getByText('Health Overview')).toBeInTheDocument();
    expect(screen.getByText('Test User')).toBeInTheDocument();

    expect(await screen.findByText('No entries yet')).toBeInTheDocument();
    expect(screen.getAllByText(/No data yet/)).toHaveLength(2);

    expect(api.get).toHaveBeenCalledWith('/history');
  });

  it('displays health history and average statistics', async () => {
    api.get.mockResolvedValue({
      data: [
        {
          id: 1,
          mood: 8,
          sleep_hours: 7.5,
          stress_level: 2,
          energy_level: 9,
          notes: 'Feeling good',
          created_at: '2026-12-09T10:00:00Z',
        },
      ],
    });

    render(<Dashboard />);

    expect(await screen.findByText('Feeling good')).toBeInTheDocument();

    expect(screen.getByText('8.0')).toBeInTheDocument();
    expect(screen.getByText('7.5')).toBeInTheDocument();
    expect(screen.getByText('2.0')).toBeInTheDocument();
    expect(screen.getByText('9.0')).toBeInTheDocument();

    expect(screen.getByText('1 entries')).toBeInTheDocument();
  });

  it('switches between dashboard tabs', async () => {
    const user = userEvent.setup();

    render(<Dashboard />);

    await user.click(screen.getByRole('button', { name: /Log Entry/ }));

    expect(screen.getByText('Log Entry', { selector: 'h1' })).toBeInTheDocument();
    expect(screen.getByText('Mock Symptom Form')).toBeInTheDocument();
    expect(screen.getByText('Mock Vitals Form')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Insights/ }));

    expect(screen.getByText('AI Insights')).toBeInTheDocument();
    expect(screen.getByText('Mock Insights')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /AI Chat/ }));

    expect(screen.getByText('Mock AI Chat')).toBeInTheDocument();
  });

  it('calls logout when sign out is clicked', async () => {
    const user = userEvent.setup();

    render(<Dashboard />);

    await user.click(screen.getByRole('button', { name: /Sign out/ }));

    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('displays an error when history fetching fails', async () => {
    api.get.mockRejectedValue(new Error('Network error'));

    render(<Dashboard />);

    expect(
      await screen.findByText('Failed to refresh history')
    ).toBeInTheDocument();
  });
});
