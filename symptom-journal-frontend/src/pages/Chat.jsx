import { useState, useRef, useEffect } from 'react';
import { Bot, Send, User, Loader } from 'lucide-react';
import { API_BASE_URL, handleUnauthorized } from '../api/axios';

// Suggested starter questions shown when the chat is empty
const SUGGESTIONS = [
  "How has my mood been trending this week?",
  "Am I getting enough sleep?",
  "What's causing my high stress levels?",
  "Summarize my health patterns",
  "Should I be worried about any anomalies?",
  "What's my average energy level?",
];

export default function Chat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll to the latest message whenever messages update
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (text) => {
    const question = (text || input).trim();
    if (!question || streaming) return;

    const token = localStorage.getItem('token');
    if (!token || token === 'undefined' || token === 'null' || !token.trim()) {
      handleUnauthorized();
      return;
    }

    setInput('');
    setStreaming(true);

    // Add the user's message to the chat immediately
    const userMsg = { role: 'user', content: question };
    setMessages(prev => [...prev, userMsg]);

    // Add an empty assistant message that we'll stream into
    const assistantMsg = { role: 'assistant', content: '', loading: true };
    setMessages(prev => [...prev, assistantMsg]);

    let reader = null;
    let receivedDone = false;
    let receivedError = false;
    let receivedContent = false;

    const processLine = (rawLine) => {
      const trimmedLine = rawLine.trim();
      if (!trimmedLine || !trimmedLine.startsWith('data: ')) return false;

      const dataStr = trimmedLine.slice(6).trim();
      if (!dataStr || dataStr === '[DONE]') {
        receivedDone = true;
        setMessages(prev => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (last) updated[updated.length - 1] = { ...last, loading: false };
          return updated;
        });
        return true;
      }

      try {
        const event = JSON.parse(dataStr);
        if (!event || typeof event !== 'object') return false;

        if (event.error) {
          receivedError = true;
          const errMsg = typeof event.error === 'string' ? event.error : JSON.stringify(event.error);
          setMessages(prev => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            const prefix = last?.content ? `${last.content}\n\n` : '';
            updated[updated.length - 1] = {
              role: 'assistant',
              content: `${prefix}Sorry, something went wrong: ${errMsg}`,
              error: true,
              loading: false,
            };
            return updated;
          });
          return true;
        }

        if (event.done) {
          receivedDone = true;
          setMessages(prev => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            if (last) {
              updated[updated.length - 1] = { ...last, loading: false };
            }
            return updated;
          });
          return true;
        }

        if (typeof event.text === 'string' && event.text) {
          receivedContent = true;
          setMessages(prev => {
            const updated = [...prev];
            const last = updated[updated.length - 1];
            updated[updated.length - 1] = {
              ...last,
              content: `${last?.content || ''}${event.text}`,
              loading: false,
            };
            return updated;
          });
        }
      } catch (err) {
        console.error('Failed to parse SSE event:', dataStr, err);
      }

      return false;
    };

    try {
      // Open an SSE connection to our FastAPI streaming endpoint
      const response = await fetch(`${API_BASE_URL}/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ message: question }),
      });

      if (response.status === 401) {
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = {
            role: 'assistant',
            content: 'Session expired. Redirecting to login…',
            error: true,
            loading: false,
          };
          return updated;
        });
        handleUnauthorized();
        return;
      }

      if (!response.ok) {
        let serverDetail = '';
        try {
          const errText = await response.text();
          if (errText) {
            try {
              const parsedErr = JSON.parse(errText);
              serverDetail = parsedErr?.detail ? `: ${parsedErr.detail}` : `: ${errText}`;
            } catch {
              serverDetail = `: ${errText}`;
            }
          }
        } catch {
          // Ignore body read failures on error responses
        }
        throw new Error(`Server error ${response.status}${serverDetail}`);
      }

      if (!response.body || typeof response.body.getReader !== 'function') {
        throw new Error('Streaming response body is unavailable');
      }

      // Read the SSE stream chunk by chunk
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let shouldStop = false;

      while (!shouldStop) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          break;
        }

        // Decode the chunk and add to buffer
        buffer += decoder.decode(value, { stream: true });

        // Split by newlines but keep the last partial line
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || ''; // keep incomplete line in buffer

        for (const line of lines) {
          if (processLine(line)) {
            shouldStop = true;
            break;
          }
        }
      }

      if (shouldStop) {
        await reader.cancel().catch(() => {});
      } else if (buffer.trim()) {
        processLine(buffer);
      }

      if (!receivedDone && !receivedError) {
        setMessages(prev => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          const partial = last?.content || '';
          updated[updated.length - 1] = {
            role: 'assistant',
            content: receivedContent || partial
              ? `${partial}\n\n[Stream interrupted before completion]`
              : 'Stream interrupted before a response was received. Please try again.',
            error: true,
            loading: false,
          };
          return updated;
        });
      }
    } catch (err) {
      console.error('Connection error:', err);
      await reader?.cancel().catch(() => {});
      setMessages(prev => {
        const updated = [...prev];
        const last = updated[updated.length - 1];
        const partial = last?.content || '';
        updated[updated.length - 1] = {
          role: 'assistant',
          content: partial
            ? `${partial}\n\nConnection interrupted: ${err.message}`
            : `Connection error: ${err.message}. Is the backend running?`,
          error: true,
          loading: false,
        };
        return updated;
      });
    } finally {
      setStreaming(false);
      inputRef.current?.focus();
    }
  };

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      height: 'calc(100vh - 64px)',
      maxWidth: 760,
      margin: '0 auto',
      padding: '0 16px',
    }}>

      {/* Header */}
      <div style={{ padding: '24px 0 16px' }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-.02em' }}>
          AI Health Assistant
        </h1>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
          Ask anything about your health data — powered by your real logs
        </p>
      </div>

      {/* Message area */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        paddingBottom: 16,
      }}>

        {/* Empty state: suggestion chips */}
        {messages.length === 0 && (
          <div style={{ padding: '24px 0' }}>
            <div style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              padding: 24,
              marginBottom: 24,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
            }}>
              <div style={{
                width: 36, height: 36, borderRadius: 8,
                background: 'var(--teal)',
                display: 'grid', placeItems: 'center',
                color: '#0d1117', flexShrink: 0,
              }}>
                <Bot size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>
                  Hello! I'm your personal health analyst.
                </div>
                <div style={{ fontSize: 14, color: 'var(--text-sub)', lineHeight: 1.6 }}>
                  I have access to all your symptom logs, vitals, and anomaly flags.
                  Ask me anything — I'll give you insights based on your actual data,
                  not generic advice.
                </div>
              </div>
            </div>

            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em' }}>
              Try asking
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => sendMessage(s)}
                  style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 99,
                    padding: '7px 14px',
                    fontSize: 13,
                    color: 'var(--text-sub)',
                    cursor: 'pointer',
                    transition: 'all .15s',
                  }}
                  onMouseEnter={e => {
                    e.target.style.borderColor = 'var(--teal)';
                    e.target.style.color = 'var(--teal)';
                  }}
                  onMouseLeave={e => {
                    e.target.style.borderColor = 'var(--border)';
                    e.target.style.color = 'var(--text-sub)';
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Chat messages */}
        {messages.map((msg, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              gap: 12,
              marginBottom: 20,
              flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
            }}
          >
            {/* Avatar */}
            <div style={{
              width: 32, height: 32, borderRadius: 8, flexShrink: 0,
              background: msg.role === 'user' ? 'var(--surface2)' : 'var(--teal)',
              border: '1px solid var(--border)',
              display: 'grid', placeItems: 'center',
              color: msg.role === 'user' ? 'var(--text)' : '#0d1117',
            }}>
              {msg.role === 'user' ? <User size={14} /> : <Bot size={14} />}
            </div>

            {/* Bubble */}
            <div style={{
              maxWidth: '80%',
              background: msg.role === 'user' ? 'var(--surface2)' : 'var(--surface)',
              border: `1px solid ${msg.error ? 'rgba(248,113,113,.3)' : 'var(--border)'}`,
              borderRadius: 12,
              padding: '12px 16px',
              fontSize: 14,
              lineHeight: 1.65,
              color: msg.error ? 'var(--rose)' : 'var(--text)',
            }}>
              {msg.loading && msg.content === '' ? (
                /* Typing indicator when waiting for first chunk */
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', padding: '4px 0' }}>
                  <div
                    style={{
                      width: 6, height: 6, borderRadius: '50%',
                      background: 'var(--muted)',
                      animation: 'pulse 1.2s ease-in-out infinite',
                      animationDelay: '0s',
                    }}
                  />
                  <div
                    style={{
                      width: 6, height: 6, borderRadius: '50%',
                      background: 'var(--muted)',
                      animation: 'pulse 1.2s ease-in-out infinite',
                      animationDelay: '0.2s',
                    }}
                  />
                  <div
                    style={{
                      width: 6, height: 6, borderRadius: '50%',
                      background: 'var(--muted)',
                      animation: 'pulse 1.2s ease-in-out infinite',
                      animationDelay: '0.4s',
                    }}
                  />
                </div>
              ) : (
                /* Render message with simple markdown-like formatting */
                <MessageContent content={msg.content} />
              )}

              {/* Streaming cursor */}
              {msg.loading && msg.content !== '' && (
                <span style={{
                  display: 'inline-block',
                  width: 2, height: 14,
                  background: 'var(--teal)',
                  marginLeft: 2,
                  animation: 'blink 1s step-end infinite',
                  verticalAlign: 'text-bottom',
                }} />
              )}
            </div>
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      {/* Input area */}
      <div style={{
        padding: '12px 0 20px',
        borderTop: '1px solid var(--border)',
      }}>
        <div style={{
          display: 'flex',
          gap: 8,
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: '8px 8px 8px 16px',
          alignItems: 'flex-end',
          transition: 'border-color .15s',
        }}
          onFocusCapture={e => e.currentTarget.style.borderColor = 'var(--teal)'}
          onBlurCapture={e => e.currentTarget.style.borderColor = 'var(--border)'}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Ask about your health data…"
            disabled={streaming}
            rows={1}
            style={{
              flex: 1,
              background: 'none',
              border: 'none',
              outline: 'none',
              color: 'var(--text)',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              resize: 'none',
              lineHeight: 1.5,
              maxHeight: 120,
              overflowY: 'auto',
              padding: '4px 0',
            }}
          />
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || streaming}
            style={{
              width: 36, height: 36, borderRadius: 8,
              background: input.trim() && !streaming ? 'var(--teal)' : 'var(--surface2)',
              border: 'none',
              cursor: input.trim() && !streaming ? 'pointer' : 'not-allowed',
              display: 'grid', placeItems: 'center',
              color: input.trim() && !streaming ? '#0d1117' : 'var(--muted)',
              transition: 'all .15s',
              flexShrink: 0,
            }}
          >
            {streaming ? <Loader size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={16} />}
          </button>
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8, textAlign: 'center' }}>
          Responses are based on your logged data. Not a substitute for medical advice.
        </div>
      </div>

      {/* Keyframe animations */}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.3; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.2); }
        }
        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

/**
 * Simple renderer that handles bold (**text**), bullet points,
 * and line breaks without a full markdown library.
 */
function MessageContent({ content }) {
  if (!content) return null;
  
  const lines = content.split('\n');

  return (
    <div>
      {lines.map((line, i) => {
        if (line.startsWith('- ') || line.startsWith('• ')) {
          return (
            <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
              <span style={{ color: 'var(--teal)', marginTop: 2 }}>•</span>
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        if (line === '') return <div key={i} style={{ height: 8 }} />;
        return <div key={i} style={{ marginBottom: 2 }}>{renderInline(line)}</div>;
      })}
    </div>
  );
}

function renderInline(text) {
  if (!text) return null;
  
  // Handle **bold** text
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} style={{ fontWeight: 600, color: 'var(--text)' }}>{part.slice(2, -2)}</strong>;
    }
    return <span key={i}>{part}</span>;
  });
}