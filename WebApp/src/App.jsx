import React, { useState, useEffect } from 'react';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession } from 'aws-amplify/auth';
import { withAuthenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import { I18n } from 'aws-amplify/utils';
import { translations } from '@aws-amplify/ui';
import './App.css';
import awsconfig from './aws-config';
import { CredentialsContext } from './SessionContext';
import Layout from './AppLayout';
import useSessionRefresh from './useSessionRefresh';
import ErrorBoundary from './ErrorBoundary';

Amplify.configure(awsconfig);

// Fix misleading "We Texted You" default message from Amplify UI
I18n.putVocabularies(translations);
I18n.putVocabularies({
  en: {
    'We Texted You': 'Check your email',
    'Your code is on the way. To log in, enter the code we texted to':
      'Your verification code is on the way. To log in, enter the code we emailed to',
    'Your code is on the way. To log in, enter the code we sent you. It may take a minute to arrive.':
      'Your verification code is on the way. Check your email for the code. It may take a minute to arrive.',
    'It may take a minute to arrive.': 'It may take a minute to arrive. Check your spam folder if needed.',
  },
});

function App({ signOut, user }) {
  const [initialCredentials, setInitialCredentials] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [credentials, setCredentials] = useSessionRefresh(initialCredentials);

  useEffect(() => {
    async function getInitialCredentials() {
      try {
        const session = await fetchAuthSession();
        setInitialCredentials(session.credentials);
        setCredentials(session.credentials);
        setError(null);
      } catch (err) {
        // Log only the error name/message. The full error object from
        // fetchAuthSession() carries the underlying Cognito SDK error
        // (metadata, response), so it is not logged verbatim.
        console.error('Error fetching initial credentials:', err?.name, err?.message);
        setError('Failed to load session. Please try refreshing the page.');
      } finally {
        setIsLoading(false);
      }
    }
    getInitialCredentials();
  }, [setCredentials]);

  if (isLoading) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        height: '100vh',
        flexDirection: 'column',
        gap: '16px'
      }}>
        <div>Loading...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center', 
        height: '100vh',
        flexDirection: 'column',
        gap: '16px'
      }}>
        <div style={{ color: 'red' }}>{error}</div>
        <button onClick={() => window.location.reload()}>Retry</button>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <CredentialsContext.Provider value={credentials}>
        <div className="App">
          <Layout signOut={signOut} user={user} />
        </div>
      </CredentialsContext.Provider>
    </ErrorBoundary>
  );
}

export default withAuthenticator(App);
