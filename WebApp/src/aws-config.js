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
}

export const API_BASE_URL = import.meta.env.VITE_API_GATEWAY_URL;

export default awsConfig;
