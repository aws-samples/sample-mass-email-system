import { useState, useEffect, useContext } from 'react';
import { fetchUserAttributes } from 'aws-amplify/auth';
import { CredentialsContext } from './SessionContext';
import { config } from './aws-config';
import { API_BASE_URL } from './aws-config';
import { makeAuthenticatedRequest } from './cognitoApiUtils';
import { validateEmailList } from './utils/validation';
import QuillEditor from './QuillEditor';
import SafeHtml from './SafeHtml';
import { sanitizeHtml, sanitizeEmailHtml } from './sanitize';
import {
  Button,
  Container,
  SpaceBetween,
  Textarea,
  Header,
  Form,
  FormField,
  Input,
  Select,
  Flashbar,
  FileUpload,
  Box
} from '@cloudscape-design/components';



function EmailContent() {
  const [username, setUsername] = useState('');
  const [recipients, setRecipients] = useState('');
  const [subject, setSubject] = useState('');
  const [htmlContent, setHtmlContent] = useState('');
  const [textContent, setTextContent] = useState('');
  const [fromEmail, setFromEmail] = useState({ label: '', value: '' });
  const [fromName, setFromName] = useState('');
  const [verifiedEmails, setVerifiedEmails] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState({ label: 'None', value: '' });
  const [templates, setTemplates] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [htmlFile, setHtmlFile] = useState([]);
  const [sending, setSending] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [originalHtmlContent, setOriginalHtmlContent] = useState('');
  const [isHtmlFileUploaded, setIsHtmlFileUploaded] = useState(false);
  const [recipientError, setRecipientError] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const credentials = useContext(CredentialsContext);

  // Initialize user details and load verified emails
  useEffect(() => {
    const initializeUser = async () => {
      try {
        if (!username) {
          const attributes = await fetchUserAttributes();
          const email = attributes.email;
          setUsername(email);
        }
      } catch (error) {
        if (config.debug) console.error('Error fetching user:', error);
      }
    };
    initializeUser();
  }, [username]);

  useEffect(() => {
    loadVerifiedEmails();
    loadTemplates();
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
      setSubject('');
      setHtmlContent('');
      setTextContent('');
      setOriginalHtmlContent('');
      return;
    }
    
    try {
      const response = await makeAuthenticatedRequest(`${API_BASE_URL}/templates/${selectedOption.value}`);
      const data = await response.json();
      const template = data.template;
      
      setSubject(template.SubjectPart || '');
      const htmlPart = template.HtmlPart || '';
      setHtmlContent(htmlPart);
      setOriginalHtmlContent(htmlPart);
      setTextContent(template.TextPart || '');
    } catch (error) {
      console.error('Error loading template:', error);
    }
  };

  const handleSubmit = async () => {
    if (!recipients || !subject || (!htmlContent && !textContent) || !fromEmail.value) return;
    
    // Validate recipients
    const recipientList = recipients.split(',').map(email => email.trim()).filter(email => email);
    const { validEmails, invalidEmails } = validateEmailList(recipientList);
    
    if (invalidEmails.length > 0) {
      setNotifications([{
        type: 'error',
        content: `Invalid email address(es): ${invalidEmails.join(', ')}`,
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      setRecipientError(`${invalidEmails.length} invalid email(s)`);
      return;
    }
    
    if (validEmails.length === 0) {
      setNotifications([{
        type: 'error',
        content: 'Please enter at least one valid email address',
        dismissible: true,
        onDismiss: () => setNotifications([])
      }]);
      setRecipientError('No valid email addresses');
      return;
    }
    
    setRecipientError('');
    setSending(true);
    try {
      const processedAttachments = await processAttachments();
      
      // Apply personalization to content
      let personalizedHtml = originalHtmlContent || htmlContent || '';
      let personalizedText = textContent || '';
      if (firstName || lastName) {
        personalizedHtml = personalizedHtml.replace(/\{\{firstName\}\}/g, firstName).replace(/\{\{lastName\}\}/g, lastName);
        personalizedText = personalizedText.replace(/\{\{firstName\}\}/g, firstName).replace(/\{\{lastName\}\}/g, lastName);
      }
      
      // Sanitize after personalization so both the source HTML (editor output or
      // uploaded file) and the substituted name values are covered.
      personalizedHtml = sanitizeEmailHtml(personalizedHtml);
      
      // Send to each recipient individually
      const results = [];
      for (const recipient of validEmails) {
        const response = await makeAuthenticatedRequest(`${API_BASE_URL}/send-email`, {
          method: 'POST',
          body: {
            to: recipient,
            from: fromEmail.value,
            fromName: fromName || 'Email System',
            subject: subject,
            htmlContent: personalizedHtml,
            textContent: personalizedText,
            attachments: processedAttachments
          }
        });
        
        const result = await response.json();
        results.push({ recipient, success: response.ok, result });
      }
      
      const successful = results.filter(r => r.success).length;
      const failed = results.filter(r => !r.success).length;
      
      if (failed === 0) {
        setNotifications([{
          type: 'success',
          content: `Email sent successfully to ${successful} recipient(s)!`,
          dismissible: true,
          onDismiss: () => setNotifications([])
        }]);
      } else {
        const failedResults = results.filter(r => !r.success);
        const errorDetails = failedResults.map(r => 
          `${r.recipient}: ${r.result?.message || r.result?.error || 'Unknown error'}`
        ).join('; ');
        setNotifications([{
          type: 'error',
          content: `${successful} emails sent, ${failed} failed. ${errorDetails}`,
          dismissible: true,
          onDismiss: () => setNotifications([])
        }]);
      }
    } catch (error) {
      console.error('Error sending email:', error);
      setNotifications([{
        type: 'error',
        content: `Error sending email: ${error.message}`,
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
    setRecipients('');
    setSubject('');
    setHtmlContent('');
    setOriginalHtmlContent('');
    setTextContent('');
    setFromName('');
    setFirstName('');
    setLastName('');
    setAttachments([]);
    setHtmlFile([]);
    setIsHtmlFileUploaded(false);
    setSelectedTemplate({ label: 'None', value: '' });
    setRecipientError('');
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
            description="Send emails using Amazon SES"
            actions={
              <Button onClick={clearFields}>
                Clear All Fields
              </Button>
            }
          >
            Email Composer
          </Header>
          <Form>
            <SpaceBetween size="l">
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
              <FormField label="From Email">
                <div style={{ maxWidth: '800px' }}>
                  <Select
                    selectedOption={fromEmail}
                    onChange={({ detail }) => setFromEmail(detail.selectedOption)}
                    options={verifiedEmails}
                    placeholder="Select sender email"
                  />
                </div>
              </FormField>
              <FormField label="From Name">
                <div style={{ maxWidth: '800px' }}>
                  <Input
                    value={fromName}
                    onChange={({ detail }) => setFromName(detail.value)}
                    placeholder="Enter sender name"
                  />
                </div>
              </FormField>
              <FormField 
                label="Recipients" 
                description="Enter email addresses separated by commas"
                errorText={recipientError}
              >
                <div style={{ maxWidth: '800px' }}>
                  <Input
                    value={recipients}
                    onChange={({ detail }) => {
                      setRecipients(detail.value);
                      setRecipientError('');
                    }}
                    onBlur={() => {
                      if (recipients.trim()) {
                        const recipientList = recipients.split(',').map(email => email.trim()).filter(email => email);
                        const { validEmails, invalidEmails } = validateEmailList(recipientList);
                        if (invalidEmails.length > 0) {
                          setRecipientError(`${invalidEmails.length} invalid email(s): ${invalidEmails.slice(0, 3).join(', ')}${invalidEmails.length > 3 ? '...' : ''}`);
                        } else if (validEmails.length > 0) {
                          setRecipientError('');
                        }
                      }
                    }}
                    placeholder="recipient@example.com, another@example.com"
                    invalid={!!recipientError}
                  />
                </div>
                {recipientError && (
                  <Box color="text-status-error" margin={{ top: 'xs' }}>
                    {recipientError}
                  </Box>
                )}
              </FormField>
              <FormField label="Personalization (optional)" description="Used to replace {{firstName}} and {{lastName}} in templates">
                <div style={{ maxWidth: '800px', display: 'flex', gap: '12px' }}>
                  <div style={{ flex: 1 }}>
                    <Input
                      value={firstName}
                      onChange={({ detail }) => setFirstName(detail.value)}
                      placeholder="First name"
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <Input
                      value={lastName}
                      onChange={({ detail }) => setLastName(detail.value)}
                      placeholder="Last name"
                    />
                  </div>
                </div>
              </FormField>
              <FormField label="Subject">
                <div style={{ maxWidth: '800px' }}>
                  <Input
                    value={subject}
                    onChange={({ detail }) => setSubject(detail.value)}
                    placeholder="Enter email subject"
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
              <FormField label="Upload HTML File" description="Upload an HTML file to populate the rich text editor (Max 500KB)">
                <FileUpload
                  onChange={({ detail }) => {
                    const files = detail.value;
                    setHtmlFile(files);
                    if (files.length === 0) {
                      setIsHtmlFileUploaded(false);
                      setOriginalHtmlContent('');
                      setHtmlContent('');
                    } else if (files.length > 0) {
                      const file = files[0];
                      const MAX_HTML_SIZE = 500 * 1024; // 500KB
                      
                      // Check file size
                      if (file.size > MAX_HTML_SIZE) {
                        setNotifications([{
                          type: 'error',
                          content: `HTML file size (${Math.round(file.size / 1024)}KB) exceeds maximum of 500KB. Please reduce file size or remove embedded images.`,
                          dismissible: true,
                          onDismiss: () => setNotifications([])
                        }]);
                        setHtmlFile([]);
                        return;
                      }
                      
                      if (file && file.type === 'text/html') {
                        const reader = new FileReader();
                        reader.onload = (event) => {
                          const rawHtmlContent = event.target.result;
                          const sanitizedContent = sanitizeHtml(rawHtmlContent);
                          setOriginalHtmlContent(sanitizedContent);
                          setHtmlContent(sanitizedContent);
                          setIsHtmlFileUploaded(true);
                        };
                        reader.readAsText(file);
                      } else {
                        setNotifications([{
                          type: 'error',
                          content: 'Please select a valid HTML file (.html or .htm)',
                          dismissible: true,
                          onDismiss: () => setNotifications([])
                        }]);
                        setHtmlFile([]);
                      }
                    }
                  }}
                  value={htmlFile}
                  accept=".html,.htm"
                  showFileLastModified
                  showFileSize
                  showFileThumbnail
                />
              </FormField>
              <FormField label="Rich Text Content">
                {(isHtmlFileUploaded || selectedTemplate.value) ? (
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
                ) : (
                  <QuillEditor
                    value={htmlContent}
                    onChange={setHtmlContent}
                    placeholder="Enter your email content here..."
                  />
                )}
              </FormField>
              <FormField label="Text Content">
                <div style={{ minWidth: '970px' }}>
                  <Textarea
                    value={textContent}
                    onChange={({ detail }) => setTextContent(detail.value)}
                    placeholder="Enter plain text email content..."
                    rows={6}
                  />
                </div>
              </FormField>
              <Button variant="primary" onClick={handleSubmit} loading={sending}>
                Send Email
              </Button>
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </Container>
    </>
  );
}

export default EmailContent;
