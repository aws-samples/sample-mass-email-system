import React, { useState, useEffect } from 'react';
import { Amplify } from 'aws-amplify';
import { fetchAuthSession } from 'aws-amplify/auth';
import { withAuthenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './App.css';
import awsconfig from './aws-config';
import { CredentialsContext } from './SessionContext';
import Layout from './AppLayout';
import useSessionRefresh from './useSessionRefresh';

Amplify.configure(awsconfig);

function App({ signOut, user }) {
  const [initialCredentials, setInitialCredentials] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [credentials, setCredentials] = useSessionRefresh(initialCredentials);

  useEffect(() => {
    async function getInitialCredentials() {
      try {
        const session = await fetchAuthSession();
        setInitialCredentials(session.credentials);
        setCredentials(session.credentials);
      } catch (err) {
        console.error('Error fetching initial credentials:', err);
      } finally {
        setIsLoading(false);
      }
    }
    getInitialCredentials();
  }, [setCredentials]);

  if (isLoading) {
    return <div>Loading...</div>;
  }

  return (
    <CredentialsContext.Provider value={credentials}>
      <div className="App">
        <Layout signOut={signOut} user={user} />
      </div>
    </CredentialsContext.Provider>
  );
}

export default withAuthenticator(App);
