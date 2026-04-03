import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConfidentialClientApplication, Configuration } from '@azure/msal-node';

@Injectable()
export class EntraIdService {
  private msalClient: ConfidentialClientApplication;

  constructor(private config: ConfigService) {
    const msalConfig: Configuration = {
      auth: {
        clientId: this.config.get('ENTRA_CLIENT_ID'),
        authority: this.config.get('ENTRA_AUTHORITY'),
        clientSecret: this.config.get('ENTRA_CLIENT_SECRET'),
      },
      system: {
        loggerOptions: {
          loggerCallback: (level, message, containsPii) => {
            if (containsPii) {
              return;
            }
            console.log(message);
          },
          piiLoggingEnabled: false,
          logLevel: 3, // Info
        },
      },
    };

    this.msalClient = new ConfidentialClientApplication(msalConfig);
  }

  /**
   * 获取 Entra ID 登录 URL
   */
  async getAuthorizationUrl(): Promise<string> {
    const authCodeUrlParameters = {
      scopes: ['user.read'],
      redirectUri: this.config.get('ENTRA_REDIRECT_URI'),
    };

    try {
      const authCodeUrl = await this.msalClient.getAuthCodeUrl(
        authCodeUrlParameters,
      );
      return authCodeUrl;
    } catch (error) {
      console.error('Error getting authorization URL:', error);
      throw error;
    }
  }

  /**
   * 使用授权码获取访问令牌和用户信息
   */
  async acquireTokenByCode(code: string) {
    const tokenRequest = {
      code,
      scopes: ['user.read'],
      redirectUri: this.config.get('ENTRA_REDIRECT_URI'),
    };

    try {
      const response = await this.msalClient.acquireTokenByCode(tokenRequest);

      return {
        accessToken: response.accessToken,
        account: response.account,
        idToken: response.idToken,
      };
    } catch (error) {
      console.error('Error acquiring token by code:', error);
      throw error;
    }
  }

  /**
   * 从 Microsoft Graph API 获取用户详细信息
   */
  async getUserProfile(accessToken: string) {
    const graphEndpoint = 'https://graph.microsoft.com/v1.0/me';

    try {
      const response = await fetch(graphEndpoint, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (!response.ok) {
        throw new Error(`Graph API error: ${response.statusText}`);
      }

      const profile = await response.json();

      return {
        id: profile.id,
        email: profile.mail || profile.userPrincipalName,
        displayName: profile.displayName,
        givenName: profile.givenName,
        surname: profile.surname,
        jobTitle: profile.jobTitle,
        officeLocation: profile.officeLocation,
      };
    } catch (error) {
      console.error('Error getting user profile:', error);
      throw error;
    }
  }
}
