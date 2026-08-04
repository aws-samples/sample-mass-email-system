import React from 'react';
import { Container, Box, Button, SpaceBetween } from '@cloudscape-design/components';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Error caught by boundary:', error, errorInfo);
    this.setState({
      error,
      errorInfo
    });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <Container>
          <Box padding={{ vertical: 'xxl' }}>
            <SpaceBetween size="l">
              <Box variant="h1" color="text-status-error">
                Something went wrong
              </Box>
              <Box variant="p">
                We're sorry, but something unexpected happened. Please try refreshing the page or contact support if the problem persists.
              </Box>
              {this.state.error && (
                <Box variant="code">
                  {this.state.error.toString()}
                </Box>
              )}
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={this.handleReset} variant="primary">
                  Return to Home
                </Button>
                <Button onClick={() => window.location.reload()}>
                  Refresh Page
                </Button>
              </SpaceBetween>
            </SpaceBetween>
          </Box>
        </Container>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
