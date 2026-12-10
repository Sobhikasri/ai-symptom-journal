
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Insights from '../pages/Insights';
import api from '../api/axios';

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('Insights Component', () => {
  const onToast = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty state when no flags exist', async () => {
    api.get.mockResolvedValue({ data: [] });

    render(<Insights onToast={onToast} />);

    expect(
      await screen.findByText(/No flags yet/)
    ).toBeInTheDocument();

    expect(api.get).toHaveBeenCalledWith('/flags');
  });

  it('displays anomaly flags when available', async () => {
    api.get.mockResolvedValue({
      data: [
        {
          feature: 'heart_rate',
          description: 'Unusual heart rate detected',
          flagged_at: '2026-12-10T10:00:00',
          score: 0.87654,
        },
      ],
    });

    render(<Insights onToast={onToast} />);

    expect(await screen.findByText('heart rate')).toBeInTheDocument();
    expect(
      screen.getByText('Unusual heart rate detected')
    ).toBeInTheDocument();

    expect(screen.getByText('0.877')).toBeInTheDocument();
  });

  it('runs analysis and displays success message', async () => {
    api.get
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [] });

    api.post.mockResolvedValue({
      data: { anomalies_found: 2 },
    });

    render(<Insights onToast={onToast} />);

    fireEvent.click(
      screen.getByRole('button', { name: /Run Analysis/ })
    );

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/analyze');
    });

    await waitFor(() => {
      expect(screen.getByText(/2 anomalies detected/))
        .toBeInTheDocument();
    });

    expect(api.get).toHaveBeenCalledTimes(2);

    expect(onToast).toHaveBeenCalledWith(
      'Analysis done — 2 flag(s) found',
      'ok'
    );
  });

  it('displays error toast when analysis fails', async () => {
    api.get.mockResolvedValue({ data: [] });
    api.post.mockRejectedValue(new Error('Analysis failed'));

    render(<Insights onToast={onToast} />);

    fireEvent.click(
      screen.getByRole('button', { name: /Run Analysis/ })
    );

    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith(
        'Analysis failed',
        'err'
      );
    });
  });
});
