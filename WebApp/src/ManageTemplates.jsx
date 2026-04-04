import { useState, useEffect, useContext } from 'react';
import { CredentialsContext } from './SessionContext';
import { API_BASE_URL } from './aws-config';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import QuillEditor from './QuillEditor';
import SafeHtml from './SafeHtml';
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
  const credentials = useContext(CredentialsContext);

  useEffect(() => {
    loadTemplates();
  }, [credentials]);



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

  const validateTemplateName = (name) => {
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
    if (templates.some(template => template.Name === name)) {
      return 'Template name already exists';
    }
    return null;
  };

  const calculateTemplateSize = () => {
    const htmlToSend = originalHtmlContent || htmlContent || '';
    const templateData = {
      templateName: templateName,
      subject: subject,
      htmlContent: htmlToSend,
      textContent: textContent || undefined
    };
    return new Blob([JSON.stringify(templateData)]).size;
  };

  const handleCreateTemplate = async () => {
    const nameError = validateTemplateName(templateName);
    const hasContent = (originalHtmlContent || htmlContent || '').trim() || textContent.trim();
    
    if (nameError || !subject.trim() || !hasContent) {
      return;
    }

    const templateSize = calculateTemplateSize();
    const maxSize = 500 * 1024; // 500KB in bytes
    
    if (templateSize > maxSize) {
      setFlashMessages([{
        type: 'error',
        content: 'Template size exceeds the maximum limit of 500KB. Please reduce the content size.',
        id: 'template-size-error'
      }]);
      return;
    }
    
    setCreating(true);
    try {
      const htmlToSend = originalHtmlContent || htmlContent;
      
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
        setShowModal(false);
        
        // Reset form
        setTemplateName('');
        setSubject('');
        setHtmlContent('');
        setOriginalHtmlContent('');
        setTextContent('');
        
        // Reload templates
        loadTemplates();
      } else {
        const error = await response.json();
        console.error('Error creating template:', error.message);
      }
    } catch (error) {
      console.error('Error creating template:', error);
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteTemplate = (templateName) => {
    setTemplateToDelete(templateName);
    setShowDeleteModal(true);
  };

  const handleDeleteTemplate = async () => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${templateToDelete}`, {
        method: 'DELETE'
      });
      
      if (response.ok) {
        loadTemplates();
      } else {
        const error = await response.json();
        console.error('Error deleting template:', error.message);
      }
    } catch (error) {
      console.error('Error deleting template:', error);
    } finally {
      setShowDeleteModal(false);
      setTemplateToDelete(null);
    }
  };

  const handleViewTemplate = async (templateName) => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${encodeURIComponent(templateName)}?_t=${Date.now()}`);
      const data = await response.json();
      
      if (response.ok) {
        setViewTemplate(data.template);
        setShowViewModal(true);
      } else {
        console.error('Error viewing template:', data.message);
      }
    } catch (error) {
      console.error('Error viewing template:', error);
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
        {loading ? (
          <Box textAlign="center">
            <Spinner size="large" />
          </Box>
        ) : (
          <Table
            columnDefinitions={[
              {
                id: 'name',
                header: 'Template Name',
                cell: item => item.Name
              },
              {
                id: 'created',
                header: 'Created Date',
                cell: item => item.CreatedTimestamp ? new Date(item.CreatedTimestamp).toLocaleDateString() : 'N/A'
              },
              {
                id: 'actions',
                header: 'Actions',
                cell: (item) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button size="small" onClick={() => handleViewTemplate(item.Name)}>
                      View
                    </Button>
                    <Button size="small" onClick={() => confirmDeleteTemplate(item.Name)}>
                      Delete
                    </Button>
                  </SpaceBetween>
                )
              }
            ]}
            items={templates}
            empty={
              <Box textAlign="center" color="inherit">
                <b>No templates</b>
                <Box padding={{ bottom: 's' }} variant="p" color="inherit">
                  No templates to display.
                </Box>
              </Box>
            }
          />
        )}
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
                  disabled={validateTemplateName(templateName) || !subject.trim() || (!(originalHtmlContent || htmlContent || '').trim() && !textContent.trim())}
                >
                  Create Template
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <Form>
            <SpaceBetween size="l">
              <Flashbar items={flashMessages} onDismiss={({ detail }) => {
                setFlashMessages(flashMessages.filter(item => item.id !== detail.id));
              }} />
                  <FormField label="Template Name" description="Must be 64 characters or less, only letters, numbers, hyphens, and underscores">
                    <div style={{ maxWidth: '50%' }}>
                      <Input
                        value={templateName}
                        onChange={({ detail }) => setTemplateName(detail.value)}
                        placeholder="Enter template name"
                        invalid={templateName && !!validateTemplateName(templateName)}
                      />
                    </div>
                    {templateName && validateTemplateName(templateName) && (
                      <Box color="text-status-error" margin={{ top: 'xs' }}>
                        {validateTemplateName(templateName)}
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
                              const sanitizedHtmlContent = sanitizeHtml(rawHtmlContent);
                              setOriginalHtmlContent(sanitizedHtmlContent);
                              setHtmlContent(sanitizedHtmlContent);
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
                      <SafeHtml
                        html={htmlContent || originalHtmlContent}
                        style={{ 
                          minHeight: '150px',
                          backgroundColor: 'white',
                          border: '1px solid #d5dbdb',
                          borderRadius: '4px',
                          padding: '12px'
                        }}
                      />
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
          }}
          visible={showViewModal}
          size="max"
          header={`Template: ${viewTemplate?.TemplateName || ''}`}
          footer={
            <Box float="right">
              <Button onClick={() => {
                setShowViewModal(false);
              }}>
                Close
              </Button>
            </Box>
          }
        >
          <div>
              {viewTemplate && (
                <SpaceBetween size="l">
                  <FormField label="Template Name">
                    <Input value={viewTemplate.TemplateName} readOnly />
                  </FormField>
                  <FormField label="Subject">
                    <Input value={viewTemplate.SubjectPart || ''} readOnly />
                  </FormField>
                  {viewTemplate.HtmlPart && (
                    <FormField label="Rich Text Content">
                      <div 
                        style={{ minHeight: '150px', backgroundColor: 'white', border: '1px solid #d5dbdb', borderRadius: '4px' }}
                        role="region"
                        aria-label="HTML template preview"
                        tabIndex="0"
                      >
                        <SafeHtml
                          html={viewTemplate.HtmlPart}
                          style={{ padding: '12px' }}
                        />
                      </div>
                    </FormField>
                  )}
                  {viewTemplate.TextPart && (
                    <FormField label="Text Content">
                      <Textarea value={viewTemplate.TextPart} readOnly rows={6} />
                    </FormField>
                  )}
                </SpaceBetween>
              )}
          </div>
        </Modal>
        <Modal
          onDismiss={() => {
            setShowDeleteModal(false);
            setTemplateToDelete(null);
          }}
          visible={showDeleteModal}
          header="Delete Template"
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => {
                  setShowDeleteModal(false);
                  setTemplateToDelete(null);
                }}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleDeleteTemplate}>
                  Delete
                </Button>
              </SpaceBetween>
            </Box>
          }
        >
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div style={{ width: '100%', maxWidth: '600px' }}>
              <Box>
                Are you sure you want to delete the template "{templateToDelete}"? This action cannot be undone.
              </Box>
            </div>
          </div>
        </Modal>
      </SpaceBetween>
    </Container>
  );
}

export default ManageTemplates;