
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import VitalsForm from '../pages/VitalsForm';
import api from '../api/axios';

vi.mock('../api/axios', () => ({
  default: {
    post: vi.fn(),
  },
}));

describe('VitalsForm Component', () => {
  let onToast;

  beforeEach(() => {
    vi.clearAllMocks();
    onToast = vi.fn();
  });

  async function fillValidVitals(user) {
    await user.type(screen.getByPlaceholderText('72'), '75');
    await user.type(screen.getByPlaceholderText('120'), '120');
    await user.type(screen.getByPlaceholderText('80'), '80');
    await user.type(screen.getByPlaceholderText('68'), '65.5');
  }

  it('renders all vital input fields', () => {
    render(<VitalsForm onToast={onToast} />);

    expect(screen.getByText('Log Vitals')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('72')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('120')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('80')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('68')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save vitals' })).toBeInTheDocument();
  });

  it('submits valid vitals successfully', async () => {
    const user = userEvent.setup();

    api.post.mockResolvedValue({ data: { message: 'Saved' } });

    render(<VitalsForm onToast={onToast} />);

    await fillValidVitals(user);
    await user.click(screen.getByRole('button', { name: 'Save vitals' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/vitals', {
        heart_rate: 75,
        blood_pressure_sys: 120,
        blood_pressure_dia: 80,
        weight: 65.5,
      });

      expect(onToast).toHaveBeenCalledWith('Vitals saved ✓', 'ok');
    });

    expect(screen.getByPlaceholderText('72')).toHaveValue(null);
    expect(screen.getByPlaceholderText('68')).toHaveValue(null);
  });

  it('displays validation error when a required field is empty', async () => {
    const user = userEvent.setup();

    render(<VitalsForm onToast={onToast} />);

    await user.click(screen.getByRole('button', { name: 'Save vitals' }));

    expect(onToast).toHaveBeenCalledWith(
      'Please enter ❤️ Heart Rate (bpm)',
      'err'
    );

    expect(api.post).not.toHaveBeenCalled();
  });

  it('rejects systolic blood pressure lower than diastolic pressure', async () => {
    const user = userEvent.setup();

    render(<VitalsForm onToast={onToast} />);

    await user.type(screen.getByPlaceholderText('72'), '75');
    await user.type(screen.getByPlaceholderText('120'), '70');
    await user.type(screen.getByPlaceholderText('80'), '80');
    await user.type(screen.getByPlaceholderText('68'), '65');

    await user.click(screen.getByRole('button', { name: 'Save vitals' }));

    expect(onToast).toHaveBeenCalledWith(
      'Systolic BP must be greater than Diastolic BP',
      'err'
    );

    expect(api.post).not.toHaveBeenCalled();
  });

  it('displays API error when saving vitals fails', async () => {
    const user = userEvent.setup();

    api.post.mockRejectedValue({
      response: {
        data: { detail: 'Database unavailable' },
      },
    });

    render(<VitalsForm onToast={onToast} />);

    await fillValidVitals(user);
    await user.click(screen.getByRole('button', { name: 'Save vitals' }));

    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith(
        'Database unavailable',
        'err'
      );
    });
  });
});
