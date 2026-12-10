
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Chat from '../pages/Chat';

vi.mock('../api/axios', () => ({
  API_BASE_URL: 'http://localhost:8000',
  handleUnauthorized: vi.fn(),
}));

import { handleUnauthorized } from '../api/axios';

describe('Chat Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    // Prevent scrollIntoView errors in jsdom
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders chat screen and suggested questions', () => {
    render(<Chat />);

    expect(screen.getByText('AI Health Assistant')).toBeInTheDocument();

    expect(
      screen.getByText(/Hello! I'm your personal health analyst/)
    ).toBeInTheDocument();

    expect(
      screen.getByText('Am I getting enough sleep?')
    ).toBeInTheDocument();

    expect(
      screen.getByPlaceholderText(/Ask about your health data/)
    ).toBeInTheDocument();
  });

  it('prevents sending a message without authentication token', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<Chat />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Am I getting enough sleep?',
      })
    );

    expect(handleUnauthorized).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends a message and displays streamed AI response', async () => {
    localStorage.setItem('token', 'test-token');

    const encoder = new TextEncoder();

    const reader = {
      read: vi.fn()
        .mockResolvedValueOnce({
          done: false,
          value: encoder.encode(
            'data: {"text":"Your sleep pattern looks good."}\n'
          ),
        })
        .mockResolvedValueOnce({
          done: false,
          value: encoder.encode('data: [DONE]\n'),
        }),
      cancel: vi.fn().mockResolvedValue(undefined),
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      body: {
        getReader: () => reader,
      },
    });

    vi.stubGlobal('fetch', fetchMock);

    render(<Chat />);

    const input = screen.getByPlaceholderText(
      /Ask about your health data/
    );

    fireEvent.change(input, {
      target: { value: 'How is my sleep?' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: '' })
    );

    await waitFor(() => {
      expect(
        screen.getByText('Your sleep pattern looks good.')
      ).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8000/chat/stream',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-token',
        }),
        body: JSON.stringify({
          message: 'How is my sleep?',
        }),
      })
    );
  });

  it('displays connection error when backend request fails', async () => {
    localStorage.setItem('token', 'test-token');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('Internal Server Error'),
    });

    vi.stubGlobal('fetch', fetchMock);

    render(<Chat />);

    const input = screen.getByPlaceholderText(
      /Ask about your health data/
    );

    fireEvent.change(input, {
      target: { value: 'Check my health patterns' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: '' })
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Connection error: Server error 500/)
      ).toBeInTheDocument();
    });
  });

  it('disables message input while response is streaming', async () => {
    localStorage.setItem('token', 'test-token');

    let resolveFetch;

    const fetchMock = vi.fn().mockImplementation(
      () => new Promise(resolve => {
        resolveFetch = resolve;
      })
    );

    vi.stubGlobal('fetch', fetchMock);

    render(<Chat />);

    const input = screen.getByPlaceholderText(
      /Ask about your health data/
    );

    fireEvent.change(input, {
      target: { value: 'Check my mood' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: '' })
    );

    await waitFor(() => {
      expect(input).toBeDisabled();
    });

    expect(input).toBeDisabled();

    // Finish the pending request to clean up the test
    resolveFetch({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('Test error'),
    });
  });
});
