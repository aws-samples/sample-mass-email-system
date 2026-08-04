import { useState, useEffect } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';

const useSessionRefresh = (initialCredentials, refreshInterval = 5 * 60 * 1000) => {
  const [credentials, setCredentials] = useState(initialCredentials);

  useEffect(() => {
    const refreshSession = async () => {
      try {
        const session = await fetchAuthSession();
        setCredentials(session.credentials);
      } catch (err) {
        // Log only the error name/message. The full error object from
        // fetchAuthSession() carries the underlying Cognito SDK error
        // (metadata, response), so it is not logged verbatim.
        console.error('Error refreshing session:', err?.name, err?.message);
      }
    };

    const intervalId = setInterval(refreshSession, refreshInterval);

    return () => clearInterval(intervalId);
  }, [refreshInterval]);

  return [credentials, setCredentials];
};

export default useSessionRefresh;