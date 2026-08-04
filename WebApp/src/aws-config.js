// Extract region from API Gateway URL or use configured region
export const getRegionFromApiUrl = (apiUrl) => {
  if (!apiUrl) return import.meta.env.VITE_AWS_REGION || 'us-east-1';
  
  // Match pattern: https://{api-id}.execute-api.{region}.amazonaws.com
  const match = apiUrl.match(/execute-api\.([^.]+)\.amazonaws\.com/);
  return match ? match[1] : import.meta.env.VITE_AWS_REGION || 'us-east-1';
};

const awsConfig = {
  Auth: {
    Cognito: {
      userPoolId: import.meta.env.VITE_AMAZON_COGNITO_USER_POOL_ID,
      userPoolClientId: import.meta.env.VITE_AMAZON_COGNITO_USER_POOL_WEB_CLIENT_ID,
      region: import.meta.env.VITE_AWS_REGION,
      loginWith: {
        email: true,
      },
      signUpVerificationMethod: "code",
      userAttributes: {
        email: {
          required: true,
        },
      },
      passwordFormat: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireNumbers: true,
        requireSpecialCharacters: true,
      },
    },
  },
};

export const config = {
  debug: false
};

export const API_BASE_URL = import.meta.env.VITE_API_GATEWAY_URL;
export const AWS_REGION = getRegionFromApiUrl(import.meta.env.VITE_API_GATEWAY_URL);
export const INSIGHTS_ENABLED = !!import.meta.env.VITE_INSIGHTS_RUNTIME_ARN;
export const INSIGHTS_RUNTIME_ARN = import.meta.env.VITE_INSIGHTS_RUNTIME_ARN || '';
  
export default awsConfig;
