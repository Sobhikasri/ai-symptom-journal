
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SymptomForm from '../pages/SymptomForm';
import api from '../api/axios';

vi.mock('../api/axios', () => ({
  default: {
    post: vi.fn(),
  },
}));

describe('SymptomForm Component', () => {
  let onToast;
  let onSaved;

  beforeEach(() => {
    vi.clearAllMocks();
    onToast = vi.fn();
    onSaved = vi.fn().mockResolvedValue();
  });

  it('renders symptom fields with default values', () => {
    render(<SymptomForm onToast={onToast} onSaved={onSaved} />);

    expect(screen.getByText('Log Symptoms')).toBeInTheDocument();
    expect(screen.getByText(/Mood/)).toBeInTheDocument();
expect(screen.getByText(/Sleep hours/)).toBeInTheDocument();
expect(screen.getByText(/Stress/)).toBeInTheDocument();
expect(screen.getByText(/Energy/)).toBeInTheDocument();

    const sliders = screen.getAllByRole('slider');

    expect(sliders).toHaveLength(4);
    expect(sliders[0]).toHaveValue('5');
    expect(sliders[1]).toHaveValue('7');
    expect(sliders[2]).toHaveValue('3');
    expect(sliders[3]).toHaveValue('6');

    expect(screen.getByRole('button', { name: 'Save entry' })).toBeInTheDocument();
  });

  it('submits symptom data successfully', async () => {
    const user = userEvent.setup();

    api.post.mockResolvedValue({
      data: {
        note_severity: {
          level: 'moderate',
          keywords: ['headache'],
        },
      },
    });

    render(<SymptomForm onToast={onToast} onSaved={onSaved} />);

    await user.type(
      screen.getByPlaceholderText('How are you feeling today?'),
      'I have a headache'
    );

    await user.click(screen.getByRole('button', { name: 'Save entry' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/log', {
        mood: 5,
        sleep_hours: 7,
        stress_level: 3,
        energy_level: 6,
        notes: 'I have a headache',
      });

      expect(onToast).toHaveBeenCalledWith('Symptom logged ✓', 'ok');
      expect(onSaved).toHaveBeenCalled();
    });
  });

  it('displays severity returned by the API', async () => {
    const user = userEvent.setup();

    api.post.mockResolvedValue({
      data: {
        note_severity: {
          level: 'severe',
          keywords: ['migraine'],
        },
      },
    });

    render(<SymptomForm onToast={onToast} onSaved={onSaved} />);

    await user.click(screen.getByRole('button', { name: 'Save entry' }));

    expect(await screen.findByText(/Note severity:/)).toBeInTheDocument();
    expect(screen.getByText('severe')).toBeInTheDocument();
    expect(screen.getByText(/migraine/)).toBeInTheDocument();
  });

  it('displays error when symptom submission fails', async () => {
    const user = userEvent.setup();

    api.post.mockRejectedValue(new Error('Network error'));

    render(<SymptomForm onToast={onToast} onSaved={onSaved} />);

    await user.click(screen.getByRole('button', { name: 'Save entry' }));

    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith(
        'Failed to log symptom',
        'err'
      );
    });

    expect(onSaved).not.toHaveBeenCalled();
  });
});

