// Email validation utility
export const isValidEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// Validate multiple emails
export const validateEmailList = (emails) => {
  const invalidEmails = [];
  const validEmails = [];
  
  emails.forEach(email => {
    const trimmedEmail = email.trim();
    if (trimmedEmail) {
      if (isValidEmail(trimmedEmail)) {
        validEmails.push(trimmedEmail);
      } else {
        invalidEmails.push(trimmedEmail);
      }
    }
  });
  
  return { validEmails, invalidEmails };
};

// Template name validation
export const validateTemplateName = (name, existingTemplates = []) => {
  if (!name || name.trim().length === 0) {
    return 'Template name is required';
  }
  if (name.length > 64) {
    return 'Template name must be 64 characters or less';
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
    return 'Template name can only contain letters, numbers, hyphens, and underscores';
  }
  if (/^[-_]|[-_]$/.test(name)) {
    return 'Template name cannot begin or end with a hyphen or underscore';
  }
  if (existingTemplates.some(template => template.Name === name)) {
    return 'Template name already exists';
  }
  return null;
};

// File size validation
export const validateFileSize = (file, maxSizeBytes) => {
  if (file.size > maxSizeBytes) {
    const maxSizeMB = (maxSizeBytes / (1024 * 1024)).toFixed(2);
    const fileSizeMB = (file.size / (1024 * 1024)).toFixed(2);
    return `File size (${fileSizeMB}MB) exceeds maximum of ${maxSizeMB}MB`;
  }
  return null;
};

// Validate total attachment size
export const validateTotalAttachmentSize = (files, maxTotalSizeBytes) => {
  const totalSize = files.reduce((sum, file) => sum + file.size, 0);
  if (totalSize > maxTotalSizeBytes) {
    const maxSizeMB = (maxTotalSizeBytes / (1024 * 1024)).toFixed(2);
    const totalSizeMB = (totalSize / (1024 * 1024)).toFixed(2);
    return `Total attachment size (${totalSizeMB}MB) exceeds maximum of ${maxSizeMB}MB`;
  }
  return null;
};

// Campaign name validation
//
// This is the optional, user-facing label for a campaign. It is intentionally much looser
// than validateTemplateName: the value is only ever stored and displayed, never used to
// build a campaign ID, a DynamoDB table name or an S3 key. An empty value is valid and
// means the campaign is identified by its ID alone.
//
// Kept in step with the backend rule applied by the campaign initiator and the campaign
// name update handler (max 200 characters, no control characters).
export const CAMPAIGN_NAME_MAX_LENGTH = 200;

export const validateCampaignName = (name) => {
  if (!name) {
    return null;
  }
  if (name.length > CAMPAIGN_NAME_MAX_LENGTH) {
    return `Campaign name must be ${CAMPAIGN_NAME_MAX_LENGTH} characters or less`;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(name)) {
    return 'Campaign name cannot contain control characters';
  }
  return null;
};
