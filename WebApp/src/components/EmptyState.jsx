import React from 'react';
import { Box, Button, SpaceBetween } from '@cloudscape-design/components';

/**
 * Reusable empty state component
 * @param {string} title - Main title text
 * @param {string} description - Description text
 * @param {string} actionText - Optional action button text
 * @param {function} onAction - Optional action button handler
 * @param {string} icon - Optional icon name
 */
function EmptyState({ 
  title = 'No items', 
  description = 'No items to display.',
  actionText,
  onAction,
  icon
}) {
  return (
    <Box textAlign="center" color="inherit" padding={{ vertical: 'xxl' }}>
      <SpaceBetween size="m">
        {icon && (
          <Box fontSize="display-l" color="text-status-inactive">
            {icon}
          </Box>
        )}
        <Box variant="strong" fontSize="heading-l">
          {title}
        </Box>
        <Box variant="p" color="inherit">
          {description}
        </Box>
        {actionText && onAction && (
          <Button onClick={onAction} variant="primary">
            {actionText}
          </Button>
        )}
      </SpaceBetween>
    </Box>
  );
}

export default EmptyState;
