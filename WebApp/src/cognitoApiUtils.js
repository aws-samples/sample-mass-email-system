import { fetchAuthSession } from 'aws-amplify/auth';

export async function makeAuthenticatedRequest(url, options = {}) {
  try {
    const session = await fetchAuthSession();
    
    if (!session.tokens?.idToken) {
      throw new Error('No ID token available');
    }

    const headers = {
      'Authorization': `Bearer ${session.tokens.idToken.toString()}`,
      'Content-Type': 'application/json',
      ...options.headers
    };

    const response = await fetch(url, {
      ...options,
      headers,
      body: options.body && typeof options.body === 'object' 
        ? JSON.stringify(options.body) 
        : options.body
    });

    return response;
  } catch (error) {
    console.error('Error making authenticated request:', error);
    throw error;
  }
}