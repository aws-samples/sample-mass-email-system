import { useState, useEffect, useContext } from 'react';
import { CredentialsContext } from './SessionContext';
import { API_BASE_URL } from './aws-config';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import { validateCampaignName, CAMPAIGN_NAME_MAX_LENGTH } from './utils/validation';
import SafeHtml from './SafeHtml';
import {
  Container,
  SpaceBetween,
  Header,
  Form,
  FormField,
  Input,
  Textarea,
  Button,
  Select,
  Flashbar,
  Modal,
  Box,
  FileUpload
} from '@cloudscape-design/components';

function MassEmail() {
  // Optional label for this campaign. Purely descriptive: the campaign is still
  // identified everywhere by its generated campaign ID.
  const [campaignName, setCampaignName] = useState('');
  const [subject, setSubject] = useState('');
  const [textContent, setTextContent] = useState('');
  const [htmlContent, setHtmlContent] = useState('');
  const [fromEmail, setFromEmail] = useState({ label: '', value: '' });
  const [senderName, setSenderName] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [verifiedEmails, setVerifiedEmails] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState({ label: 'None', value: '' });
  const [templates, setTemplates] = useState([]);
  const [sending, setSending] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [selectedRecipientList, setSelectedRecipientList] = useState({ label: 'None', value: '' });
  const [recipientLists, setRecipientLists] = useState([]);
  const [selectedTopic, setSelectedTopic] = useState({ label: 'None', value: '' });
  const [topics, setTopics] = useState([]);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const credentials = useContext(CredentialsContext);

  useEffect(() => {
    loadVerifiedEmails();
    loadTemplates();
    loadRecipientLists();
    loadTopics();
  }, [credentials]);



  const loadVerifiedEmails = async () => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/verified-emails`);
      const data = await response.json();
      
      const emailOptions = (data.emails || []).map(email => ({
        label: email,
        value: email
      }));
      
      setVerifiedEmails(emailOptions);
      if (emailOptions.length > 0) {
        setFromEmail(emailOptions[0]);
      }
    } catch (error) {
      console.error('Error loading verified emails:', error);
    }
  };

  const loadTemplates = async () => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates`);
      const data = await response.json();
      
      const templateOptions = [{ label: 'None', value: '' }];
      (data.templates || []).forEach(template => {
        templateOptions.push({
          label: template.Name,
          value: template.Name
        });
      });
      
      setTemplates(templateOptions);
    } catch (error) {
      console.error('Error loading templates:', error);
    }
  };

  const handleTemplateSelect = async (selectedOption) => {
    setSelectedTemplate(selectedOption);
    
    if (!selectedOption.value) {
      return;
    }
    
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${selectedOption.value}`);
      const data = await response.json();
      const template = data.template;
      
      setSubject(template.SubjectPart || '');
      const htmlPart = template.HtmlPart || '';
      setHtmlContent(htmlPart);
      setTextContent(template.TextPart || '');
    } catch (error) {
      console.error('Error loading template:', error);
    }
  };

  const loadRecipientLists = async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/recipients-lists?lite=true`);
      const text = await response.text();
      
      let data;
      try {
        // Clean up HTML entities in the response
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
      
      const listOptions = [{ label: 'None', value: '' }];
      (data.files || []).forEach(file => {
        // Extract friendly name: strip recipients- prefix and timestamp
        const raw = file.name || '';
        const withoutPrefix = raw.replace(/^recipients-/, '');
        const friendlyName = withoutPrefix.replace(/-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/, '');
        listOptions.push({
          label: friendlyName || raw,
          value: file.name
        });
      });
      
      setRecipientLists(listOptions);
    } catch (error) {
      console.error('Error loading recipient lists:', error);
    } finally {
      setRefreshing(false);
    }
  };

  const handleManualRefresh = () => {
    loadRecipientLists(true);
  };

  const loadTopics = async () => {
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/topics`);
      const data = await response.json();
      
      const topicOptions = [{ label: 'None', value: '' }];
      (data.topics || []).forEach(topic => {
        topicOptions.push({
          label: topic.DisplayName || topic.TopicName,
          value: topic.TopicName
        });
      });
      
      setTopics(topicOptions);
    } catch (error) {
      console.error('Error loading topics:', error);
    }
  };

  const handleSubmit = () => {
    // Validate all required fields before showing confirmation
    if (!selectedTemplate.value) {
      setNotifications([{
        type: 'error',
        content: 'Please select a template',
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      return;
    }

    if (!selectedRecipientList.value) {
      setNotifications([{
        type: 'error',
        content: 'Please select a recipient list',
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      return;
    }

    if (!fromEmail.value) {
      setNotifications([{
        type: 'error',
        content: 'Please select a sender email',
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      return;
    }

    if (!senderName.trim()) {
      setNotifications([{
        type: 'error',
        content: 'Please enter a sender name',
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      return;
    }

    // The campaign name is optional, so only its content is checked, never its presence.
    const campaignNameError = validateCampaignName(campaignName.trim());
    if (campaignNameError) {
      setNotifications([{
        type: 'error',
        content: campaignNameError,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      return;
    }

    setShowConfirmModal(true);
  };

  const confirmSend = async () => {
    setShowConfirmModal(false);
    setSending(true);
    try {
      const campaignData = {
        // Internal slug the backend derives the campaign ID from. Kept generated and
        // opaque so that the user-supplied name below cannot affect campaign IDs.
        campaignName: `campaign-${Date.now()}`,
        // Optional user-supplied label, stored alongside the campaign ID.
        displayName: campaignName.trim(),
        templateName: selectedTemplate.value,
        senderEmail: fromEmail.value,
        senderName: senderName,
        recipientListFile: selectedRecipientList.value,
        topicName: selectedTopic.value,
        attachments: await processAttachments()
      };
      
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/campaigns`, {
        method: 'POST',
        body: campaignData
      });
      
      const result = await response.json();
      
      if (response.ok) {
        setNotifications([{
          type: 'success',
          content: `Mass email campaign started successfully!${result.displayName ? ` Campaign: ${result.displayName}.` : ''} Campaign ID: ${result.campaignId || 'N/A'}. Note: individual email delivery errors (e.g., unverified recipients in SES sandbox) will be logged but not shown here.`,
          dismissible: true,
          onDismiss: () => setNotifications([])
        }]);
      } else {
        setNotifications([{
          type: 'error',
          content: `Error starting campaign: ${result.message || result.error || 'Unknown error'}`,
          dismissible: true,
          onDismiss: () => setNotifications([])
        }]);
      }
    } catch (error) {
      console.error('Error starting mass email campaign:', error);
      setNotifications([{
        type: 'error',
        content: `Error starting mass email campaign: ${error.message}`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
    } finally {
      setSending(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };



  const processAttachments = async () => {
    if (attachments.length === 0) return [];
    
    const processedAttachments = [];
    
    for (const file of attachments) {
      try {
        const base64Content = await fileToBase64(file);
        processedAttachments.push({
          filename: file.name,
          content: base64Content,
          contentType: file.type || 'application/octet-stream'
        });
      } catch (error) {
        console.error('Error processing file:', file.name, error);
      }
    }
    
    return processedAttachments;
  };

  const fileToBase64 = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64 = reader.result.split(',')[1]; // Remove data:type;base64, prefix
        resolve(base64);
      };
      reader.onerror = error => reject(error);
    });
  };

  const clearFields = () => {
    setCampaignName('');
    setSubject('');
    setTextContent('');
    setHtmlContent('');
    setSenderName('');
    setAttachments([]);
    setSelectedTemplate({ label: 'None', value: '' });
    setSelectedRecipientList({ label: 'None', value: '' });
    setSelectedTopic({ label: 'None', value: '' });
    if (verifiedEmails.length > 0) {
      setFromEmail(verifiedEmails[0]);
    }
  };

  return (
    <>
      <Flashbar items={notifications} />
      {notifications.length > 0 && <div style={{ marginBottom: '16px' }} />}
      <Container>
        <SpaceBetween size="l">
          <Header
            variant="h1"
            description="Send emails to multiple recipients"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button 
                  iconName="refresh" 
                  onClick={handleManualRefresh}
                  loading={refreshing}
                >
                  Refresh Lists
                </Button>
                <Button onClick={clearFields}>
                  Clear All Fields
                </Button>
              </SpaceBetween>
            }
          >
            Mass Email
          </Header>
          <Form>
            <SpaceBetween size="l">
              <FormField
                label={
                  <>
                    Campaign Name <i>- optional</i>
                  </>
                }
                description="A name to help you recognise this campaign in the Campaign Monitor. The campaign still gets its own ID, and you can change or add this name later."
                errorText={validateCampaignName(campaignName.trim())}
                constraintText={`${campaignName.length}/${CAMPAIGN_NAME_MAX_LENGTH} characters`}
              >
                <div style={{ maxWidth: '800px' }}>
                  <Input
                    value={campaignName}
                    onChange={({ detail }) => setCampaignName(detail.value)}
                    placeholder="e.g. October product newsletter"
                  />
                </div>
              </FormField>
              <FormField label="Recipient List" description="Select a recipient list for the campaign">
                <div style={{ maxWidth: '800px' }}>
                  <Select
                    selectedOption={selectedRecipientList}
                    onChange={({ detail }) => setSelectedRecipientList(detail.selectedOption)}
                    options={recipientLists}
                    placeholder="Select recipient list"
                  />
                </div>
              </FormField>
              <FormField label="Topic" description="Select a topic for subscription management">
                <div style={{ maxWidth: '800px' }}>
                  <Select
                    selectedOption={selectedTopic}
                    onChange={({ detail }) => setSelectedTopic(detail.selectedOption)}
                    options={topics}
                    placeholder="Select topic"
                  />
                </div>
              </FormField>
              <FormField label="Template" description="Select a template to populate subject and content">
                <div style={{ maxWidth: '800px' }}>
                  <Select
                    selectedOption={selectedTemplate}
                    onChange={({ detail }) => handleTemplateSelect(detail.selectedOption)}
                    options={templates}
                    placeholder="Select template"
                  />
                </div>
              </FormField>
              <FormField label="From">
                <div style={{ maxWidth: '800px' }}>
                  <Select
                    selectedOption={fromEmail}
                    onChange={({ detail }) => setFromEmail(detail.selectedOption)}
                    options={verifiedEmails}
                    placeholder="Select sender email"
                  />
                </div>
              </FormField>
              <FormField label="Sender Name">
                <div style={{ maxWidth: '800px' }}>
                  <Input
                    value={senderName}
                    onChange={({ detail }) => setSenderName(detail.value)}
                    placeholder="Enter sender name"
                  />
                </div>
              </FormField>
              <FormField label="Subject">
                <div style={{ maxWidth: '800px' }}>
                  <Input
                    value={subject}
                    placeholder="Subject will be populated from template"
                    readOnly
                  />
                </div>
              </FormField>
              <FormField label="Email Attachments" description="Allowed: PDF, DOCX, TXT, PNG, JPG, JPEG (Max 10MB per file, 25MB total). Note: SES has a 40 MB total message size limit including encoding overhead.">
                <FileUpload
                  onChange={({ detail }) => {
                    const files = detail.value;
                    const MAX_FILE_SIZE = 10 * 1024 * 1024;
                    const MAX_TOTAL_SIZE = 25 * 1024 * 1024;
                    
                    for (const file of files) {
                      if (file.size > MAX_FILE_SIZE) {
                        setNotifications([{
                          type: 'error',
                          content: `File ${file.name} exceeds maximum size of 10MB`,
                          dismissible: true
                        }]);
                        return;
                      }
                    }
                    
                    const totalSize = files.reduce((sum, file) => sum + file.size, 0);
                    if (totalSize > MAX_TOTAL_SIZE) {
                      setNotifications([{
                        type: 'error',
                        content: 'Total file size exceeds 25MB limit',
                        dismissible: true
                      }]);
                      return;
                    }
                    
                    setAttachments(files);
                  }}
                  value={attachments}
                  fileTokenAlignment="horizontal"
                  multiple
                  accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
                  showFileLastModified
                  showFileSize
                  showFileThumbnail
                />
              </FormField>
              <FormField label="Rich Text Content">
                <SafeHtml
                  html={htmlContent}
                  style={{ 
                    minHeight: '200px',
                    backgroundColor: 'white',
                    border: '1px solid #d5dbdb',
                    borderRadius: '4px',
                    padding: '12px'
                  }}
                />
              </FormField>
              <FormField label="Text Content">
                <Textarea
                  value={textContent}
                  onChange={({ detail }) => setTextContent(detail.value)}
                  placeholder="Enter plain text email content..."
                  rows={6}
                  readOnly
                />
              </FormField>
              <Button variant="primary" onClick={handleSubmit} loading={sending}>
                Send Mass Email
              </Button>
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </Container>
      
      <Modal
        onDismiss={() => setShowConfirmModal(false)}
        visible={showConfirmModal}
        header="Confirm Mass Email Campaign"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setShowConfirmModal(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={confirmSend} loading={sending}>
                {sending ? 'Sending...' : 'Confirm Send'}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="l">
          <p>Please review the campaign details before sending:</p>
          <FormField label="Campaign Name">
            <Input value={campaignName.trim() || 'Not set'} readOnly />
          </FormField>
          <FormField label="Recipient List">
            <Input value={selectedRecipientList.label} readOnly />
          </FormField>
          <FormField label="Topic">
            <Input value={selectedTopic.label} readOnly />
          </FormField>
          <FormField label="Template">
            <Input value={selectedTemplate.label} readOnly />
          </FormField>
          <FormField label="From Email">
            <Input value={fromEmail.label} readOnly />
          </FormField>
          <FormField label="Sender Name">
            <Input value={senderName} readOnly />
          </FormField>
          {attachments.length > 0 && (
            <FormField label="Attachments">
              <ul>
                {attachments.map((file, index) => (
                  <li key={index}>{file.name}</li>
                ))}
              </ul>
            </FormField>
          )}
        </SpaceBetween>
      </Modal>
    </>
  );
}

export default MassEmail;
