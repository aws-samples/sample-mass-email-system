import { useState, useEffect, useContext } from 'react';
import { CredentialsContext } from './SessionContext';
import { API_BASE_URL } from './aws-config';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import { validateTemplateName } from './utils/validation';
import QuillEditor from './QuillEditor';
import SafeHtml from './SafeHtml';
import { sanitizeHtml, sanitizeEmailHtml } from './sanitize';
import {
  Container,
  SpaceBetween,
  Header,
  Table,
  Button,
  Box,
  Modal,
  Form,
  FormField,
  Input,
  Textarea,
  Spinner,
  FileUpload,
  Flashbar
} from '@cloudscape-design/components';



function ManageTemplates() {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [templateToDelete, setTemplateToDelete] = useState(null);
  const [viewTemplate, setViewTemplate] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editSubject, setEditSubject] = useState('');
  const [editHtmlContent, setEditHtmlContent] = useState('');
  const [editTextContent, setEditTextContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [subject, setSubject] = useState('');
  const [htmlContent, setHtmlContent] = useState('');
  const [originalHtmlContent, setOriginalHtmlContent] = useState('');
  const [textContent, setTextContent] = useState('');
  const [creating, setCreating] = useState(false);
  const [fileUploadError, setFileUploadError] = useState('');
  const [htmlFile, setHtmlFile] = useState([]);
  const [isHtmlFileUploaded, setIsHtmlFileUploaded] = useState(false);
  const [flashMessages, setFlashMessages] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const credentials = useContext(CredentialsContext);

  useEffect(() => {
    loadTemplates();
  }, [credentials]);

  // Auto-refresh effect
  useEffect(() => {
    let intervalId;
    if (autoRefresh) {
      intervalId = setInterval(() => {
        loadTemplates();
      }, 30000); // Refresh every 30 seconds
    }
    
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [autoRefresh]);



  const loadTemplates = async () => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates`);
      const data = await response.json();
      
      setTemplates(data.templates || []);
    } catch (error) {
      console.error('Error loading templates:', error);
    } finally {
      setLoading(false);
    }
  };

  const validateTemplateNameLocal = (name) => {
    return validateTemplateName(name, templates);
  };

  const calculateTemplateSize = () => {
    // Sanitize first so the size check reflects the payload that is actually sent
    const htmlToSend = sanitizeEmailHtml(originalHtmlContent || htmlContent || '');
    const templateData = {
      templateName: templateName,
      subject: subject,
      htmlContent: htmlToSend,
      textContent: textContent || undefined
    };
    return new Blob([JSON.stringify(templateData)]).size;
  };

  const handleCreateTemplate = async () => {
    const nameError = validateTemplateNameLocal(templateName);
    const hasContent = (originalHtmlContent || htmlContent || '').trim() || textContent.trim();
    
    if (nameError || !subject.trim() || !hasContent) {
      return;
    }

    const templateSize = calculateTemplateSize();
    const maxSize = 500 * 1024; // 500KB in bytes
    
    if (templateSize > maxSize) {
      setFlashMessages([{
        type: 'error',
        content: `Template size (${Math.round(templateSize / 1024)}KB) exceeds the maximum limit of 500KB. Please reduce the content size or remove embedded images.`,
        id: 'template-size-error',
        dismissible: true
      }]);
      return;
    }
    
    setCreating(true);
    setFlashMessages([]);
    
    try {
      // Sanitize before persisting: covers both the rich text editor output and
      // raw uploaded HTML files, neither of which is sanitized on the way in.
      const htmlToSend = sanitizeEmailHtml(originalHtmlContent || htmlContent);
      
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates`, {
        method: 'POST',
        body: {
          templateName: templateName,
          subject: subject,
          htmlContent: htmlToSend,
          textContent: textContent || undefined
        }
      });
      
      if (response.ok) {
        // Show success message
        setFlashMessages([{
          type: 'success',
          content: `Template "${templateName}" created successfully!`,
          id: 'template-success',
          dismissible: true
        }]);
        
        // Close modal after a brief delay to show success message
        setTimeout(() => {
          setShowModal(false);
          clearModalFields();
          
          // Reload templates with a slight delay to allow SES propagation
          setTimeout(() => {
            loadTemplates();
          }, 1000);
        }, 1500);
      } else {
        const error = await response.json();
        setFlashMessages([{
          type: 'error',
          content: `Failed to create template: ${error.message || 'Unknown error'}`,
          id: 'template-error',
          dismissible: true
        }]);
        console.error('Error creating template:', error.message);
      }
    } catch (error) {
      setFlashMessages([{
        type: 'error',
        content: `Failed to create template: ${error.message || 'Network error'}`,
        id: 'template-error',
        dismissible: true
      }]);
      console.error('Error creating template:', error);
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteTemplate = (templateName) => {
    setTemplateToDelete(templateName);
    setSelectedItems([{ Name: templateName }]);
    setShowDeleteModal(true);
  };

  const handleDeleteClick = () => {
    if (selectedItems.length === 0) return;
    setShowDeleteModal(true);
  };

  const handleDeleteTemplate = async () => {
    setDeleting(true);
    try {
      const templatesToDelete = templateToDelete ? [templateToDelete] : selectedItems.map(item => item.Name);
      
      const deletePromises = templatesToDelete.map(async (name) => {
        const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${name}`, {
          method: 'DELETE'
        });
        
        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.message || `Failed to delete ${name}`);
        }
      });

      await Promise.all(deletePromises);

      setFlashMessages([{
        type: 'success',
        content: `Successfully deleted ${templatesToDelete.length} template(s)`,
        id: 'delete-success',
        dismissible: true
      }]);

      setSelectedItems([]);
      loadTemplates();
    } catch (error) {
      setFlashMessages([{
        type: 'error',
        content: `Error deleting template(s): ${error.message}`,
        id: 'delete-error',
        dismissible: true
      }]);
      console.error('Error deleting template:', error);
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
      setTemplateToDelete(null);
    }
  };

  const handleViewTemplate = async (templateName) => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${templateName}`);
      const data = await response.json();
      
      if (response.ok) {
        setViewTemplate(data.template);
        setEditMode(false);
        setShowViewModal(true);
      } else {
        console.error('Error viewing template:', data.message);
      }
    } catch (error) {
      console.error('Error viewing template:', error);
    }
  };

  const handleEditTemplate = async (templateName) => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${templateName}`);
      const data = await response.json();
      
      if (response.ok) {
        setViewTemplate(data.template);
        setEditSubject(data.template.SubjectPart || '');
        setEditHtmlContent(data.template.HtmlPart || '');
        setEditTextContent(data.template.TextPart || '');
        setEditMode(true);
        setShowViewModal(true);
      } else {
        console.error('Error loading template for edit:', data.message);
      }
    } catch (error) {
      console.error('Error loading template for edit:', error);
    }
  };

  const handleSaveTemplate = async () => {
    if (!viewTemplate) return;
    setSaving(true);
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${viewTemplate.TemplateName}`, {
        method: 'PUT',
        body: {
          subject: editSubject,
          htmlContent: editHtmlContent ? sanitizeEmailHtml(editHtmlContent) : undefined,
          textContent: editTextContent || undefined
        }
      });

      if (response.ok) {
        setFlashMessages([{
          type: 'success',
          content: `Template "${viewTemplate.TemplateName}" updated successfully!`,
          id: 'template-update-success',
          dismissible: true
        }]);
        setShowViewModal(false);
        setEditMode(false);
        loadTemplates();
      } else {
        const error = await response.json();
        setFlashMessages([{
          type: 'error',
          content: `Failed to update template: ${error.message || 'Unknown error'}`,
          id: 'template-update-error',
          dismissible: true
        }]);
      }
    } catch (error) {
      setFlashMessages([{
        type: 'error',
        content: `Failed to update template: ${error.message}`,
        id: 'template-update-error',
        dismissible: true
      }]);
    } finally {
      setSaving(false);
    }
  };

  const clearModalFields = () => {
    setTemplateName('');
    setSubject('');
    setHtmlContent('');
    setOriginalHtmlContent('');
    setTextContent('');
    setFileUploadError('');
    setHtmlFile([]);
    setIsHtmlFileUploaded(false);
    setFlashMessages([]);
  };

  return (
    <Container>
      <SpaceBetween size="l">
        <Flashbar items={flashMessages.map(msg => ({
          ...msg,
          dismissible: true,
          onDismiss: () => setFlashMessages(prev => prev.filter(m => m.id !== msg.id))
        }))} />
        
        <Header
          variant="h1"
          description="View and manage your email templates"
          actions={
            <Button variant="primary" onClick={() => setShowModal(true)}>
              Create New Template
            </Button>
          }
        >
          Manage Templates
        </Header>
        
        <Table
          columnDefinitions={[
            {
              id: 'name',
              header: 'Template Name',
              cell: item => item.Name,
              sortingField: 'Name'
            },
            {
              id: 'created',
              header: 'Created Date',
              cell: item => item.CreatedTimestamp ? new Date(item.CreatedTimestamp).toLocaleDateString() : 'N/A',
              sortingField: 'CreatedTimestamp'
            },
            {
              id: 'actions',
              header: 'Actions',
              cell: (item) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button size="small" onClick={() => handleViewTemplate(item.Name)}>
                    View
                  </Button>
                  <Button size="small" onClick={() => handleEditTemplate(item.Name)}>
                    Edit
                  </Button>
                  <Button size="small" onClick={() => confirmDeleteTemplate(item.Name)}>
                    Delete
                  </Button>
                </SpaceBetween>
              )
            }
          ]}
          items={templates}
          loading={loading}
          loadingText="Loading templates..."
          selectionType="multi"
          selectedItems={selectedItems}
          onSelectionChange={({ detail }) => setSelectedItems(detail.selectedItems)}
          empty={
            <Box textAlign="center" color="inherit">
              <b>No templates</b>
              <Box padding={{ bottom: 's' }} variant="p" color="inherit">
                No templates to display.
              </Box>
            </Box>
          }
          header={
            <Header
              variant="h2"
              counter={`(${templates.length})`}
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
                    onClick={loadTemplates}
                    loading={loading}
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
              Email Templates
            </Header>
          }
        />
        <Modal
          onDismiss={() => {
            clearModalFields();
            setShowModal(false);
          }}
          visible={showModal}
          header="Create Template"
          size="max"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => {
                  clearModalFields();
                  setShowModal(false);
                }}>
                  Cancel
                </Button>
                <Button 
                  variant="primary" 
                  onClick={handleCreateTemplate} 
                  loading={creating}
                  disabled={validateTemplateNameLocal(templateName) || !subject.trim() || (!(originalHtmlContent || htmlContent || '').trim() && !textContent.trim())}
                >
                  Create Template
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <SpaceBetween size="l">
              <Flashbar items={flashMessages.map(msg => ({
                ...msg,
                dismissible: true,
                onDismiss: () => setFlashMessages(prev => prev.filter(m => m.id !== msg.id))
              }))} />
                  <FormField label="Template Name" description="Must be 64 characters or less, only letters, numbers, hyphens, and underscores">
                    <div style={{ maxWidth: '50%' }}>
                      <Input
                        value={templateName}
                        onChange={({ detail }) => setTemplateName(detail.value)}
                        placeholder="Enter template name"
                        invalid={templateName && !!validateTemplateNameLocal(templateName)}
                      />
                    </div>
                    {templateName && validateTemplateNameLocal(templateName) && (
                      <Box color="text-status-error" margin={{ top: 'xs' }}>
                        {validateTemplateNameLocal(templateName)}
                      </Box>
                    )}
                  </FormField>
                  <FormField label="Subject">
                    <div style={{ maxWidth: '50%' }}>
                      <Input
                        value={subject}
                        onChange={({ detail }) => setSubject(detail.value)}
                        placeholder="Enter email subject template"
                      />
                    </div>
                  </FormField>
                  <FormField label="HTML Content Upload" description="Upload an HTML file to populate the rich text editor">
                    <FileUpload
                      onChange={({ detail }) => {
                        const files = detail.value;
                        setHtmlFile(files);
                        if (files.length === 0) {
                          setOriginalHtmlContent('');
                          setHtmlContent('');
                          setIsHtmlFileUploaded(false);
                          setFileUploadError('');
                        } else if (files.length > 0) {
                          const file = files[0];
                          const MAX_FILE_SIZE = 512000;
                          
                          if (file.size > MAX_FILE_SIZE) {
                            setFileUploadError(`File ${file.name} exceeds maximum size of 500KB`);
                            setHtmlFile([]);
                            return;
                          }
                          setFileUploadError('');
                          
                          if (file.type === 'text/html') {
                            const reader = new FileReader();
                            reader.onload = (event) => {
                              const rawHtmlContent = event.target.result;
                              const sanitizedContent = sanitizeHtml(rawHtmlContent);
                              
                              // Check for embedded images (data URLs)
                              const hasEmbeddedImages = /src=["']data:image/.test(sanitizedContent);
                              
                              if (hasEmbeddedImages) {
                                setFlashMessages([{
                                  type: 'warning',
                                  content: 'This HTML file contains embedded images (data URLs). Large embedded images may cause the template to exceed the 500KB size limit. Consider hosting images externally and using URLs instead.',
                                  id: 'embedded-images-warning',
                                  dismissible: true
                                }]);
                              }
                              
                              setOriginalHtmlContent(sanitizedContent);
                              setHtmlContent(sanitizedContent);
                              setIsHtmlFileUploaded(true);
                            };
                            reader.readAsText(file);
                          }
                        }
                      }}
                      value={htmlFile}
                      accept=".html,.htm"
                      showFileLastModified
                      showFileSize
                      showFileThumbnail
                    />
                    {fileUploadError && (
                      <Box color="text-status-error" margin={{ top: 'xs' }}>
                        {fileUploadError}
                      </Box>
                    )}
                  </FormField>
                  <FormField label="Rich Text Content" description="Either rich text or plain text content is required">
                    {isHtmlFileUploaded ? (
                      <div>
                        <Box variant="awsui-key-label" margin={{ bottom: 'xs' }}>
                          HTML Preview (Read-only)
                        </Box>
                        <SafeHtml
                          html={htmlContent || originalHtmlContent}
                          style={{ 
                            minHeight: '150px',
                            backgroundColor: 'white',
                            border: '1px solid #d5dbdb',
                            borderRadius: '4px',
                            padding: '12px',
                            overflow: 'auto',
                            maxHeight: '400px'
                          }}
                        />
                        <Box variant="small" color="text-status-info" margin={{ top: 'xs' }}>
                          To edit this content, remove the uploaded HTML file and use the rich text editor below.
                        </Box>
                      </div>
                    ) : (
                      <QuillEditor
                        value={htmlContent}
                        onChange={setHtmlContent}
                        placeholder="Enter your email template content here..."
                      />
                    )}
                  </FormField>
                  <FormField label="Text Content" description="Either rich text or plain text content is required">
                    <Textarea
                      value={textContent}
                      onChange={({ detail }) => setTextContent(detail.value)}
                      placeholder="Enter plain text email content..."
                      rows={8}
                    />
                  </FormField>
            </SpaceBetween>
          </Form>
        </Modal>
        <Modal
          onDismiss={() => {
            setShowViewModal(false);
            setEditMode(false);
          }}
          visible={showViewModal}
          size="max"
          header={editMode ? `Edit Template: ${viewTemplate?.TemplateName || ''}` : `Template: ${viewTemplate?.TemplateName || ''}`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                {!editMode && (
                  <Button onClick={() => {
                    setEditSubject(viewTemplate?.SubjectPart || '');
                    setEditHtmlContent(viewTemplate?.HtmlPart || '');
                    setEditTextContent(viewTemplate?.TextPart || '');
                    setEditMode(true);
                  }}>
                    Edit
                  </Button>
                )}
                {editMode && (
                  <Button variant="link" onClick={() => setEditMode(false)}>
                    Cancel Edit
                  </Button>
                )}
                {editMode && (
                  <Button variant="primary" onClick={handleSaveTemplate} loading={saving}>
                    Save Changes
                  </Button>
                )}
                <Button onClick={() => {
                  setShowViewModal(false);
                  setEditMode(false);
                }}>
                  Close
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <div>
              {viewTemplate && !editMode && (
                <SpaceBetween size="l">
                  <FormField label="Template Name">
                    <Input value={viewTemplate.TemplateName} readOnly />
                  </FormField>
                  <FormField label="Subject">
                    <Input value={viewTemplate.SubjectPart || ''} readOnly />
                  </FormField>
                  {viewTemplate.HtmlPart && (
                    <FormField label="Rich Text Content">
                      <SafeHtml
                        html={viewTemplate.HtmlPart}
                        style={{ 
                          minHeight: '150px', 
                          backgroundColor: 'white', 
                          border: '1px solid #d5dbdb', 
                          borderRadius: '4px',
                          padding: '12px'
                        }}
                      />
                    </FormField>
                  )}
                  {viewTemplate.TextPart && (
                    <FormField label="Text Content">
                      <Textarea value={viewTemplate.TextPart} readOnly rows={6} />
                    </FormField>
                  )}
                  <Box variant="small" color="text-status-info">
                    Personalization variables: {"{{firstName}}"}, {"{{lastName}}"}, {"{{amazonSESUnsubscribeUrl}}"}
                  </Box>
                </SpaceBetween>
              )}
              {viewTemplate && editMode && (
                <SpaceBetween size="l">
                  <FormField label="Template Name">
                    <Input value={viewTemplate.TemplateName} readOnly />
                  </FormField>
                  <FormField label="Subject">
                    <Input
                      value={editSubject}
                      onChange={({ detail }) => setEditSubject(detail.value)}
                    />
                  </FormField>
                  <FormField label="Rich Text Content">
                    <QuillEditor
                      value={editHtmlContent}
                      onChange={setEditHtmlContent}
                      placeholder="Enter your email template content here..."
                    />
                  </FormField>
                  <FormField label="Text Content">
                    <Textarea
                      value={editTextContent}
                      onChange={({ detail }) => setEditTextContent(detail.value)}
                      rows={8}
                    />
                  </FormField>
                  <Box variant="small" color="text-status-info">
                    Personalization variables: {"{{firstName}}"}, {"{{lastName}}"}, {"{{amazonSESUnsubscribeUrl}}"}
                  </Box>
                </SpaceBetween>
              )}
          </div>
        </Modal>
        <Modal
          onDismiss={() => {
            setShowDeleteModal(false);
            setTemplateToDelete(null);
            if (!templateToDelete) setSelectedItems([]);
          }}
          visible={showDeleteModal}
          header="Delete Template(s)"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => {
                  setShowDeleteModal(false);
                  setTemplateToDelete(null);
                  if (!templateToDelete) setSelectedItems([]);
                }}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleDeleteTemplate} loading={deleting}>
                  Delete
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box>
              {templateToDelete ? (
                <>Are you sure you want to delete the template "{templateToDelete}"? This action cannot be undone.</>
              ) : (
                <>Are you sure you want to delete {selectedItems.length} template(s)? This action cannot be undone.</>
              )}
            </Box>
            {!templateToDelete && selectedItems.length > 0 && (
              <Box>
                <strong>Templates to be deleted:</strong>
                <ul>
                  {selectedItems.map((item, index) => (
                    <li key={index}>{item.Name}</li>
                  ))}
                </ul>
              </Box>
            )}
          </SpaceBetween>
        </Modal>
      </SpaceBetween>
    </Container>
  );
}

export default ManageTemplates;
