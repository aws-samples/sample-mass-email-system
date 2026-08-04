import React, { useState, useContext, useEffect } from 'react';
import { CredentialsContext } from './SessionContext';
import { API_BASE_URL } from './aws-config';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import { validateEmailList } from './utils/validation';
import {
  Container,
  SpaceBetween,
  Header,
  Form,
  FormField,
  Input,
  Textarea,
  Button,
  Flashbar,
  FileUpload,
  Box,
  Table,
  Modal,
  Badge
} from '@cloudscape-design/components';

function ManageRecipients() {
  const [emailList, setEmailList] = useState('');
  const [manualListName, setManualListName] = useState('');
  const [csvFile, setCsvFile] = useState([]);
  const [csvListName, setCsvListName] = useState('');
  const [creatingTable, setCreatingTable] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [emailValidationInfo, setEmailValidationInfo] = useState('');
  const [recipientLists, setRecipientLists] = useState([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [selectedItems, setSelectedItems] = useState([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const credentials = useContext(CredentialsContext);

  useEffect(() => {
    loadRecipientLists();
  }, [credentials]);

  // Auto-refresh effect
  useEffect(() => {
    let intervalId;
    if (autoRefresh) {
      intervalId = setInterval(() => {
        loadRecipientLists();
      }, 30000); // Refresh every 30 seconds
    }
    
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [autoRefresh]);

  const loadRecipientLists = async () => {
    setLoadingLists(true);
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/recipients-lists`);
      const text = await response.text();
      
      let data;
      try {
        const cleanText = text.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
        data = JSON.parse(cleanText);
      } catch (parseError) {
        // Log the parse failure and the response size, never the body itself:
        // this endpoint returns recipient list data.
        console.error(
          `Failed to parse recipients-lists response (${text.length} bytes):`,
          parseError.message
        );
        return;
      }
      
      const lists = (data.files || []).map(file => ({
        name: file.name,
        size: file.size,
        lastModified: file.lastModified,
        type: file.name.startsWith('recipients-') ? 'Manual' : 'CSV',
        s3Key: file.s3Key || file.name
      }));
      
      setRecipientLists(lists);
    } catch (error) {
      console.error('Error loading recipient lists:', error);
    } finally {
      setLoadingLists(false);
    }
  };

  const handleTextSubmit = async () => {
    if (!emailList.trim()) return;

    // Validate list name
    if (!manualListName.trim()) {
      setNotifications([{
        type: 'error',
        content: 'Please enter a name for this recipient list',
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      return;
    }

    setCreatingTable(true);
    try {
      // Parse rows — each line can be: email OR email, first, last
      const lines = emailList.split('\n').map(line => line.trim()).filter(line => line);
      const parsed = [];
      const invalidLines = [];

      for (const line of lines) {
        const parts = line.split(',').map(p => p.trim());
        const email = parts[0] || '';
        const firstName = parts[1] || '';
        const lastName = parts[2] || '';

        if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          parsed.push({ email, firstName, lastName, topics: [] });
        } else {
          invalidLines.push(email || line);
        }
      }

      if (invalidLines.length > 0) {
        setNotifications([{
          type: 'warning',
          content: `Found ${invalidLines.length} invalid row(s). Only ${parsed.length} valid recipient(s) will be processed. Invalid: ${invalidLines.slice(0, 5).join(', ')}${invalidLines.length > 5 ? '...' : ''}`,
          dismissible: true,
          onDismiss: () => setNotifications([])
        }]);
      }

      if (parsed.length === 0) {
        setNotifications([{
          type: 'error',
          content: 'No valid recipients found. Please check your input.',
          dismissible: true,
          onDismiss: () => setNotifications([])
        }]);
        setCreatingTable(false);
        return;
      }

      // Create a clean filename from the list name
      const cleanName = manualListName.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const tableName = `recipients-${cleanName}-${timestamp}`;

      // Create DynamoDB table directly via API
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/create-recipients-table`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          recipients: parsed,
          tableName: tableName
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create recipients table');
      }

      setNotifications([{
        type: 'success',
        content: `Successfully created recipient list "${manualListName}" with ${data.processedCount} recipients`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);

      setEmailList('');
      setManualListName('');
      setEmailValidationInfo('');
      
      // Reload the recipient lists (immediate + short delay for eventual consistency)
      loadRecipientLists();
      setTimeout(() => loadRecipientLists(), 2000);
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

    // Validate list name
    if (!csvListName.trim()) {
      setNotifications([{
        type: 'error',
        content: 'Please enter a name for this recipient list',
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      return;
    }

    setUploadingFile(true);
    try {
      const file = csvFile[0];
      
      // Create a clean filename from the list name
      const cleanName = csvListName.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const customFilename = `${cleanName}-${timestamp}.csv`;
      
      // Get presigned URL with custom filename
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/generate-upload-url?filename=${encodeURIComponent(customFilename)}`);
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
        content: `Successfully uploaded recipient list "${csvListName}" as ${filename}`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);

      setCsvFile([]);
      setCsvListName('');
      
      // Reload the recipient lists
      loadRecipientLists();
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
    setManualListName('');
    setCsvFile([]);
    setCsvListName('');
    setEmailValidationInfo('');
  };

  const handleDeleteClick = () => {
    if (selectedItems.length === 0) return;
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      const deletePromises = selectedItems.map(async (item) => {
        // Determine if it's a DynamoDB table or S3 file
        if (item.type === 'Manual') {
          // Delete DynamoDB table
          const response = await makeAuthenticatedRequest(`${API_BASE_URL}/delete-recipients-table`, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              tableName: item.name
            })
          });
          
          if (!response.ok) {
            const data = await response.json();
            throw new Error(data.error || `Failed to delete ${item.name}`);
          }
        } else {
          // Delete S3 file
          const response = await makeAuthenticatedRequest(`${API_BASE_URL}/delete-recipient-file`, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              fileKey: item.s3Key,
              tableName: item.name
            })
          });
          
          if (!response.ok) {
            const data = await response.json();
            throw new Error(data.error || `Failed to delete ${item.name}`);
          }
        }
      });

      await Promise.all(deletePromises);

      setNotifications([{
        type: 'success',
        content: `Successfully deleted ${selectedItems.length} recipient list(s)`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);

      setSelectedItems([]);
      loadRecipientLists();
    } catch (error) {
      setNotifications([{
        type: 'error',
        content: `Error deleting recipient lists: ${error.message}`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return 'N/A';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    try {
      return new Date(dateString).toLocaleString();
    } catch {
      return dateString;
    }
  };

  return (
    <>
      <Flashbar items={notifications} />
      {notifications.length > 0 && <div style={{ marginBottom: '16px' }} />}
      
      <SpaceBetween size="l">
        {/* Existing Recipient Lists Table */}
        <Container>
          <Table
            columnDefinitions={[
              {
                id: 'name',
                header: 'List Name',
                cell: item => {
                  // Extract friendly name from table name
                  // Format: recipients-{name}-{timestamp}
                  const raw = item.name || '';
                  const withoutPrefix = raw.replace(/^recipients-/, '');
                  const withoutTimestamp = withoutPrefix.replace(/-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/, '');
                  return withoutTimestamp || raw;
                },
                sortingField: 'name'
              },
              {
                id: 'type',
                header: 'Type',
                cell: item => <Badge color={item.type === 'Manual' ? 'blue' : 'green'}>{item.type}</Badge>,
                sortingField: 'type'
              },
              {
                id: 'size',
                header: 'Size',
                cell: item => formatFileSize(item.size),
                sortingField: 'size'
              },
              {
                id: 'lastModified',
                header: 'Last Modified',
                cell: item => formatDate(item.lastModified),
                sortingField: 'lastModified'
              }
            ]}
            items={recipientLists}
            loading={loadingLists}
            loadingText="Loading recipient lists..."
            selectionType="multi"
            selectedItems={selectedItems}
            onSelectionChange={({ detail }) => setSelectedItems(detail.selectedItems)}
            empty={
              <Box textAlign="center" color="inherit">
                <b>No recipient lists</b>
                <Box padding={{ bottom: 's' }} variant="p" color="inherit">
                  No recipient lists found. Create one using the forms below.
                </Box>
              </Box>
            }
            header={
              <Header
                variant="h2"
                counter={`(${recipientLists.length})`}
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button
                      iconName={autoRefresh ? 'status-positive' : 'status-stopped'}
                      onClick={() => setAutoRefresh(!autoRefresh)}
                    >
                      {autoRefresh ? 'Auto-refresh On' : 'Auto-refresh Off'}
                    </Button>
                    <Button 
                      iconName="refresh" 
                      onClick={loadRecipientLists}
                      loading={loadingLists}
                    >
                      Refresh
                    </Button>
                    <Button
                      onClick={handleDeleteClick}
                      disabled={selectedItems.length === 0}
                    >
                      Delete Selected
                    </Button>
                  </SpaceBetween>
                }
              >
                Existing Recipient Lists
              </Header>
            }
          />
        </Container>

        {/* Create New Recipient Lists */}
        <Container>
          <SpaceBetween size="l">
            <Header
              variant="h2"
              description="Import recipient email addresses for mass email campaigns"
              actions={
                <Button onClick={clearAll}>
                  Clear All
                </Button>
              }
            >
              Create New Recipient List
            </Header>
            <Form>
              <SpaceBetween size="l">
                <FormField 
                  label="Import Recipient List" 
                  description="Enter recipients manually, one per line. Format: email, first name, last name (first/last name optional)"
                >
                  <SpaceBetween size="s">
                    <FormField 
                      label="List Name"
                      description="Give this recipient list a descriptive name (e.g., 'January_2026_new_customers')"
                    >
                      <Input
                        value={manualListName}
                        onChange={({ detail }) => setManualListName(detail.value)}
                        placeholder="Enter a name for this list"
                      />
                    </FormField>
                    
                    <FormField 
                      label="Recipients"
                      description="One recipient per line: email, first name, last name (comma-separated, names are optional)"
                    >
                      <Textarea
                        value={emailList}
                        onChange={({ detail }) => setEmailList(detail.value)}
                        onBlur={() => {
                          if (emailList.trim()) {
                            const lines = emailList.split('\n').map(l => l.trim()).filter(l => l);
                            let valid = 0;
                            let invalid = 0;
                            let withNames = 0;
                            for (const line of lines) {
                              const parts = line.split(',').map(p => p.trim());
                              const email = parts[0] || '';
                              if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                                valid++;
                                if (parts[1]) withNames++;
                              } else {
                                invalid++;
                              }
                            }
                            if (invalid > 0) {
                              setEmailValidationInfo(`⚠️ ${valid} valid, ${invalid} invalid row(s)${withNames > 0 ? ` · ${withNames} with names` : ''}`);
                            } else if (valid > 0) {
                              setEmailValidationInfo(`✓ ${valid} valid recipient(s)${withNames > 0 ? ` · ${withNames} with names` : ''}`);
                            }
                          } else {
                            setEmailValidationInfo('');
                          }
                        }}
                        placeholder="user1@example.com, John, Doe&#10;user2@example.com, Jane, Smith&#10;user3@example.com"
                        rows={10}
                      />
                      {emailValidationInfo && (
                        <Box 
                          color={emailValidationInfo.includes('invalid') ? 'text-status-warning' : 'text-status-success'} 
                          margin={{ top: 'xs' }}
                        >
                          {emailValidationInfo}
                        </Box>
                      )}
                    </FormField>
                    
                    <Box>
                      <Button 
                        variant="primary" 
                        onClick={handleTextSubmit}
                        loading={creatingTable}
                        disabled={!emailList.trim() || !manualListName.trim()}
                      >
                        Create Recipients List
                      </Button>
                    </Box>
                  </SpaceBetween>
                </FormField>
                
                <FormField 
                  label="Upload CSV File" 
                  description="Upload a CSV file with columns: email, first_name, last_name, topics (only email is required)"
                >
                  <SpaceBetween size="s">
                    <FormField 
                      label="List Name"
                      description="Give this recipient list a descriptive name (e.g., 'January_2026_new_customers')"
                    >
                      <Input
                        value={csvListName}
                        onChange={({ detail }) => setCsvListName(detail.value)}
                        placeholder="Enter a name for this list"
                      />
                    </FormField>
                    
                    <FormField 
                      label="CSV File"
                      description="Select a CSV file to upload"
                    >
                      <FileUpload
                        onChange={({ detail }) => setCsvFile(detail.value)}
                        value={csvFile}
                        accept=".csv"
                        showFileLastModified
                        showFileSize
                      />
                    </FormField>
                    
                    <Box>
                      <Button 
                        variant="primary" 
                        onClick={handleFileUpload}
                        loading={uploadingFile}
                        disabled={csvFile.length === 0 || !csvListName.trim()}
                      >
                        Upload CSV File
                      </Button>
                    </Box>
                  </SpaceBetween>
                </FormField>
              </SpaceBetween>
            </Form>
          </SpaceBetween>
        </Container>
      </SpaceBetween>

      {/* Delete Confirmation Modal */}
      <Modal
        onDismiss={() => setShowDeleteModal(false)}
        visible={showDeleteModal}
        header="Delete Recipient Lists"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setShowDeleteModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={confirmDelete} loading={deleting}>
                Delete
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <Box>
            Are you sure you want to delete {selectedItems.length} recipient list(s)? This action cannot be undone.
          </Box>
          <Box>
            <strong>Lists to be deleted:</strong>
            <ul>
              {selectedItems.map((item, index) => (
                <li key={index}>{item.name}</li>
              ))}
            </ul>
          </Box>
        </SpaceBetween>
      </Modal>
    </>
  );
}

export default ManageRecipients;
