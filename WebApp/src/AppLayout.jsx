import React, { useState, useEffect } from 'react';
import { signOut, fetchUserAttributes } from 'aws-amplify/auth';
import "@cloudscape-design/global-styles/index.css"
import { applyMode, Mode } from '@cloudscape-design/global-styles';
import {
  AppLayout,
  Icon,
  SideNavigation,
  TopNavigation
} from '@cloudscape-design/components';
import { I18nProvider } from '@cloudscape-design/components/i18n';
import messages from '@cloudscape-design/components/i18n/messages/all.en';
import EmailContent from './EmailContent';
import MassEmail from './MassEmail';
import ManageTemplates from './ManageTemplates';
import ManageRecipients from './ManageRecipients';
import CampaignMonitor from './CampaignMonitor';
import SendingInsights from './SendingInsights';
import AWS_Dark_Logo from './images/AWS_Dark.png';
import { VERSION_INFO, formatBuildDate } from './version';
import { INSIGHTS_ENABLED } from './aws-config';

applyMode(Mode.Dark);

function Layout() {
  const [email, setEmail] = useState('');
  const [logo, setLogo] = useState(AWS_Dark_Logo);
  const [activeHref, setActiveHref] = useState('adhoc');
  const [navigationOpen, setNavigationOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(true);
  const [mode, setMode] = useState("Dark");

  useEffect(() => {
    async function fetchUsername() {
      try {
        const attributes = await fetchUserAttributes();
        setEmail(attributes.email);
      } catch (error) {
        console.error('Error fetching user:', error);
      }
    }
    fetchUsername();
  }, []);

  async function handleSignOut() {
    try {
      await signOut();
      window.location.href = '/';
    } catch (error) {
      console.error('error signing out: ', error);
    }
  }

  function renderContent() {
    switch (activeHref) {
      case 'mass':
        return <MassEmail />;
      case 'managetemplates':
        return <ManageTemplates />;
      case 'managerecipients':
        return <ManageRecipients />;
      case 'monitor':
        return <CampaignMonitor />;
      case 'insights':
        return INSIGHTS_ENABLED ? <SendingInsights /> : <EmailContent />;
      case 'adhoc':
      default:
        return <EmailContent />;
    }
  }

  return (
    <div>
      <div>
      <TopNavigation
        identity={{
          href: "#",
          title: "Mass Email System",
          logo: { src: logo, alt: "Amazon Web Services" }
        }}
        utilities={[
          {
            type: "button",
            text: "Amazon Web Services",
            href: "https://aws.amazon.com/",
            external: true,
            externalIconAriaLabel: " (opens in a new tab)"
          },
          {
            type: "button",
            text: mode === "Light" ? "Dark Mode" : "Light Mode",
            iconName: "darkmode",
            title: mode === "Light" ? "Dark Mode" : "Light Mode",
            ariaLabel: `Toggle ${mode === "Light" ? "Dark" : "Light"} Mode`,
            iconSvg: moonIcon(),
            disableUtilityCollapse: true,
            onClick: () => {
              if(mode === "Light") {
                setMode("Dark");
                applyMode(Mode.Dark);
                setLogo(AWS_Dark_Logo);
              } else {
                setMode("Light")
                applyMode(Mode.Light);
              }
            }
          },
          {
            type: "menu-dropdown",
            text: email || "User",
               description: email,
            iconName: "user-profile",
            items: [
              { id: "signout", text: "Sign out"}
            ],
            onItemClick: ({ detail }) => {
              if(detail.id === "signout") {
                handleSignOut();
              }
            }
          }
        ]}
      />
      </div>
    <I18nProvider messages={[messages]}>
      <AppLayout
        navigationOpen={navigationOpen}
        onNavigationChange={({ detail }) => setNavigationOpen(detail.open)}
        navigation={
          <SideNavigation
            header={{
              href: '#',
              text: 'Email System',
            }}
            items={[{ type: 'link', text: `Ad Hoc Email`, href: `adhoc` },
              { type: 'link', text: `Mass Email`, href: `mass` },
              { type: 'link', text: `Campaign Monitor`, href: `monitor` },
              { type: 'link', text: `Manage Templates`, href: `managetemplates` },
              { type: 'link', text: `Manage Recipients`, href: `managerecipients` },
              ...(INSIGHTS_ENABLED ? [{ type: 'divider' }, { type: 'link', text: `AI Sending Insights`, href: `insights` }] : [])
            ]}
            activeHref={activeHref}
            onFollow={event => {
              if (!event.detail.external) {
                event.preventDefault();
                setActiveHref(event.detail.href);
              }
            }}
          />
        }
        notifications={<></>
        }
        toolsOpen={toolsOpen}
        onToolsChange={({ detail }) => setToolsOpen(detail.open)}
        content={
          <div style={{ minHeight: 'calc(100vh - 120px)', display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1 }}>
              {renderContent()}
            </div>
            <div style={{ 
              borderTop: '1px solid #414d5c',
              padding: '12px 20px',
              textAlign: 'center',
              fontSize: '12px',
              color: '#9ba7b6',
              marginTop: '20px'
            }}>
              Mass Email System v{VERSION_INFO.version} • Build: {VERSION_INFO.gitCommit} • {formatBuildDate()}
            </div>
          </div>
        }
      />
    </I18nProvider>
    </div>
  );
}

function moonIcon() {
  return (
    <Icon
      svg={
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12.8166 9.79921C12.8417 9.75608 12.7942 9.70771 12.7497 9.73041C11.9008 10.164 10.9392 10.4085 9.92054 10.4085C6.48046 10.4085 3.69172 7.61979 3.69172 4.17971C3.69172 3.16099 3.93628 2.19938 4.36989 1.3504C4.39259 1.30596 4.34423 1.25842 4.3011 1.28351C2.44675 2.36242 1.2002 4.37123 1.2002 6.67119C1.2002 10.1113 3.98893 12.9 7.42901 12.9C9.72893 12.9 11.7377 11.6535 12.8166 9.79921Z"
            fill="white"
            stroke="white"
            strokeWidth="2"
            className="filled"
          />
        </svg>
      }
    />
  );
}

export default Layout;
