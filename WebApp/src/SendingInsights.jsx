import React, { useState, useRef, useEffect } from 'react';
import {
  Container,
  Header,
  SpaceBetween,
  Box,
  Button,
  Textarea,
  Spinner,
  StatusIndicator,
  Alert,
  Icon,
} from '@cloudscape-design/components';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import { API_BASE_URL } from './aws-config';

const WELCOME_MESSAGE = "👋 I'm your SES Analytics Assistant! I can help you understand and analyze your Amazon SES email sending performance. To get started, ask me questions about your SES sending, or ask me to explain what I can do for you.";

function SendingInsights() {
  const [messages, setMessages] = useState([
    { role: 'assistant', content: WELCOME_MESSAGE, timestamp: new Date() },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [sessionId, setSessionId] = useState(() => {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `email-session-${hex}`;
  });
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function handleSend() {
    const prompt = input.trim();
    if (!prompt || isLoading) return;

    setInput('');
    setError(null);

    const userMessage = { role: 'user', content: prompt, timestamp: new Date() };
    setMessages((prev) => [...prev, userMessage]);
    setIsLoading(true);

    // Add a placeholder for the assistant response
    const assistantPlaceholder = {
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      tools: [],
      images: [],
    };
    setMessages((prev) => [...prev, assistantPlaceholder]);

    try {
      const response = await makeAuthenticatedRequest(
        `${API_BASE_URL}/insights`,
        {
          method: 'POST',
          body: { prompt, sessionId },
        }
      );

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Request failed (${response.status}): ${errText}`);
      }

      const data = await response.json();

      // Parse the agent response
      let text = '';
      const images = [];
      const tools = [];

      if (Array.isArray(data)) {
        for (const event of data) {
          if (event.type === 'assistant_delta') {
            text += event.data?.text || '';
          } else if (event.type === 'tool_start') {
            tools.push({ name: event.data?.name || 'unknown', status: 'running' });
          } else if (event.type === 'tool_end') {
            // Mark the most recent running tool as completed
            const lastRunning = [...tools].reverse().find((t) => t.status === 'running');
            if (lastRunning) lastRunning.status = 'completed';
          } else if (event.type === 'image') {
            const b64 = event.data?.base64;
            if (b64) images.push(b64);
          }
        }
      } else if (typeof data === 'object') {
        text = data.output || data.response || data.text || JSON.stringify(data, null, 2);
      }

      // Check for inline image markers in the assembled text
      if (text.includes('__IMG_BASE64_START__')) {
        const imgRegex = /__IMG_BASE64_START__(.+?)__IMG_BASE64_END__/gs;
        let match;
        while ((match = imgRegex.exec(text)) !== null) {
          images.push(match[1].trim());
        }
        text = text.replace(/__IMG_BASE64_START__.+?__IMG_BASE64_END__/gs, '');
      }

      // Also scan the raw JSON string for image markers that may have been
      // embedded inside tool result events (not just assistant_delta text)
      if (images.length === 0 && Array.isArray(data)) {
        const rawStr = JSON.stringify(data);
        if (rawStr.includes('__IMG_BASE64_START__')) {
          const imgRegex = /__IMG_BASE64_START__(.+?)__IMG_BASE64_END__/gs;
          let match;
          while ((match = imgRegex.exec(rawStr)) !== null) {
            images.push(match[1].trim());
          }
        }
      }

      // Extract markdown-style base64 images: ![alt](data:image/png;base64,...)
      const mdImgRegex = /!\[([^\]]*)\]\(data:image\/png;base64,([A-Za-z0-9+/=\s]+)\)/g;
      let mdMatch;
      while ((mdMatch = mdImgRegex.exec(text)) !== null) {
        images.push(mdMatch[2].replace(/\s/g, ''));
      }
      text = text.replace(mdImgRegex, '').trim();

      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          role: 'assistant',
          content: text || 'No response received.',
          timestamp: new Date(),
          tools,
          images,
        };
        return updated;
      });
    } catch (err) {
      console.error('Insights request failed:', err);
      setError(err.message);
      // Remove the placeholder
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setIsLoading(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  function handleNewSession() {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    setSessionId(`email-session-${hex}`);
    setMessages([
      { role: 'assistant', content: WELCOME_MESSAGE, timestamp: new Date() },
    ]);
    setError(null);
  }

  return (
    <SpaceBetween size="l">
      <Header
        variant="h1"
        description="Ask questions about your SES email sending performance, delivery rates, bounces, complaints, and more."
        actions={
          <Button onClick={handleNewSession} iconName="refresh">
            New Session
          </Button>
        }
      >
        AI Sending Insights
      </Header>

      {error && (
        <Alert type="error" dismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Container>
        <div
          style={{
            height: 'calc(100vh - 380px)',
            minHeight: '400px',
            overflowY: 'auto',
            padding: '16px',
          }}
        >
          <SpaceBetween size="m">
            {messages.map((msg, idx) => (
              <ChatMessage key={idx} message={msg} isLoading={isLoading && idx === messages.length - 1 && msg.role === 'assistant' && !msg.content} />
            ))}
            <div ref={messagesEndRef} />
          </SpaceBetween>
        </div>

        <div
          style={{
            borderTop: '1px solid #414d5c',
            padding: '16px 0 0',
            display: 'flex',
            gap: '12px',
            alignItems: 'flex-end',
          }}
        >
          <div style={{ flex: 1 }}>
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={({ detail }) => setInput(detail.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about your SES sending performance..."
              rows={2}
              disabled={isLoading}
              ariaLabel="Chat input"
            />
          </div>
          <Button
            variant="primary"
            onClick={handleSend}
            disabled={!input.trim() || isLoading}
            iconName="send"
            ariaLabel="Send message"
          >
            Send
          </Button>
        </div>
      </Container>
    </SpaceBetween>
  );
}

function ChatMessage({ message, isLoading }) {
  const isUser = message.role === 'user';

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: isUser ? 'flex-end' : 'flex-start',
        marginBottom: '4px',
      }}
    >
      <div
        style={{
          maxWidth: '85%',
          padding: '12px 16px',
          borderRadius: isUser ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
          backgroundColor: isUser ? '#0972d3' : '#1a2332',
          color: '#d1d5db',
          fontSize: '14px',
          lineHeight: '1.6',
        }}
      >
        {!isUser && message.tools && message.tools.length > 0 && (
          <div style={{ marginBottom: '8px' }}>
            {message.tools.map((tool, i) => (
              <span
                key={i}
                style={{
                  display: 'inline-block',
                  padding: '2px 8px',
                  marginRight: '6px',
                  marginBottom: '4px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  backgroundColor: tool.status === 'completed' ? '#1a3a2a' : '#3a2a1a',
                  color: tool.status === 'completed' ? '#4ade80' : '#fbbf24',
                }}
              >
                🔧 {friendlyToolName(tool.name)}{' '}
                {tool.status === 'completed' ? '✓' : '⏳'}
              </span>
            ))}
          </div>
        )}

        {isLoading && !message.content ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Spinner size="normal" />
            <span>Analyzing...</span>
          </div>
        ) : (
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {message.content}
          </div>
        )}

        {!isUser && message.images && message.images.length > 0 && (
          <div style={{ marginTop: '12px' }}>
            {message.images.map((b64, i) => (
              <img
                key={i}
                src={`data:image/png;base64,${b64}`}
                alt={`Chart ${i + 1}`}
                style={{
                  maxWidth: '100%',
                  borderRadius: '8px',
                  marginTop: '8px',
                  border: '1px solid #414d5c',
                }}
              />
            ))}
          </div>
        )}

        <div
          style={{
            fontSize: '11px',
            color: '#6b7280',
            marginTop: '6px',
            textAlign: isUser ? 'right' : 'left',
          }}
        >
          {message.timestamp?.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>
    </div>
  );
}

function friendlyToolName(name) {
  if (!name) return 'tool';
  // Strip MCP Gateway prefix: t00-sendemail0___actual_tool_name
  const parts = name.split('___');
  const raw = parts[parts.length - 1] || name;
  return raw.replace(/_/g, ' ');
}

export default SendingInsights;
