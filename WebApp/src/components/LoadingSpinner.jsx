import React from 'react';
import { Box, Spinner } from '@cloudscape-design/components';

/**
 * Reusable loading spinner component with optional message
 * @param {string} message - Optional loading message to display
 * @param {string} size - Spinner size: 'small', 'normal', 'large', 'big'
 */
function LoadingSpinner({ message = 'Loading...', size = 'large' }) {
  return (
    <Box 
      textAlign="center" 
      padding={{ vertical: 'xxl' }}
    >
      <Spinner size={size} />
      {message && (
        <Box 
          variant="p" 
          color="text-body-secondary"
          margin={{ top: 's' }}
        >
          {message}
        </Box>
      )}
    </Box>
  );
}

export default LoadingSpinner;
