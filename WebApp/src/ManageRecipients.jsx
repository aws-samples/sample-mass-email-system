import React, { useState, useContext } from 'react';
import { CredentialsContext } from './SessionContext';
import { API_BASE_URL } from './aws-config';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import {
  Container,
  SpaceBetween,
  Header,
  Form,
  FormField,
  Textarea,
  Button,
  Flashbar,
  FileUpload,
  Box
} from '@cloudscape-design/components';

function ManageRecipients() {
  const [emailList, setEmailList] = useState('');
  const [csvFile, setCsvFile] = useState([]);
  const [creatingTable, setCreatingTable] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const credentials = useContext(CredentialsContext);

  const handleTextSubmit = async () => {
    if (!emailList.trim()) return;

    setCreatingTable(true);
    try {
      // Parse email list into recipients array
      const emails = emailList.split('\n').map(email => email.trim()).filter(email => email);
      const recipients = emails.map(email => ({
        email: email,
        firstName: '',
        lastName: '',
        topics: []
      }));

      // Create DynamoDB table directly via API
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/create-recipients-table`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          recipients: recipients,
          tableName: 'manual-recipients'
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create recipients table');
      }

      setNotifications([{
        type: 'success',
        content: `Successfully created recipients table with ${data.processedCount} email addresses`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);

      setEmailList('');
    } catch (error) {
      setNotifications([{
        type: 'error',
        content: `Error creating recipients table: ${error.message}`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
    } finally {
      setCreatingTable(false);
    }
  };

  const handleFileUpload = async () => {
    if (csvFile.length === 0) return;

    setUploadingFile(true);
    try {
      // Get presigned URL with original filename
      const file = csvFile[0];
      const originalFilename = file.name;
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-upload-url?filename=${encodeURIComponent(originalFilename)}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to get upload URL');
      }

      const { uploadUrl, filename } = data;

      // Upload file to S3 using presigned URL
      const uploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        body: file
      });

      if (!uploadResponse.ok) {
        const errorText = await uploadResponse.text();
        console.error('S3 upload error:', errorText);
        throw new Error(`Failed to upload file to S3: ${uploadResponse.status} ${uploadResponse.statusText}`);
      }

      setNotifications([{
        type: 'success',
        content: `Successfully uploaded ${file.name} as ${filename}`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);

      setCsvFile([]);
    } catch (error) {
      setNotifications([{
        type: 'error',
        content: `Error uploading file: ${error.message}`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
    } finally {
      setUploadingFile(false);
    }
  };

  const clearAll = () => {
    setEmailList('');
    setCsvFile([]);
  };

  return (
    <>
      <Flashbar items={notifications} />
      {notifications.length > 0 && <div style={{ marginBottom: '16px' }} />}
      <Container>
        <SpaceBetween size="l">
          <Header
            variant="h1"
            description="Import recipient email addresses for mass email campaigns"
            actions={
              <Button onClick={clearAll}>
                Clear All
              </Button>
            }
          >
            Manage Recipients
          </Header>
          <Form>
            <SpaceBetween size="l">
              <FormField 
                label="Import Email List" 
                description="Enter email addresses, one per line"
              >
                <Textarea
                  value={emailList}
                  onChange={({ detail }) => setEmailList(detail.value)}
                  placeholder="user1@example.com&#10;user2@example.com&#10;user3@example.com"
                  rows={10}
                />
                <Box margin={{ top: 's' }}>
                  <Button 
                    variant="primary" 
                    onClick={handleTextSubmit}
                    loading={creatingTable}
                    disabled={!emailList.trim()}
                  >
                    Create Recipients Table
                  </Button>
                </Box>
              </FormField>
              
              <FormField 
                label="Upload CSV File" 
                description="Upload a CSV file containing email addresses"
              >
                <FileUpload
                  onChange={({ detail }) => setCsvFile(detail.value)}
                  value={csvFile}
                  accept=".csv"
                  showFileLastModified
                  showFileSize
                />
                <Box margin={{ top: 's' }}>
                  <Button 
                    variant="primary" 
                    onClick={handleFileUpload}
                    loading={uploadingFile}
                    disabled={csvFile.length === 0}
                  >
                    Upload CSV File
                  </Button>
                </Box>
              </FormField>
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </Container>
    </>
  );
}

export default ManageRecipients;