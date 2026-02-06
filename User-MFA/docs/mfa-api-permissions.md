# User-MFA – Microsoft Graph API Permissions

## Required Permissions

The User-MFA app requires the following Microsoft Graph API permissions to be granted to your Azure AD App Registration (used by the User-MFA backend):

### 1. GroupMember.Read.All
- **Type**: Application Permission
- **Purpose**: Read group memberships to fetch users from Azure AD groups
- **Required For**: 
  - Querying group members (`GET /groups/{id}/members`)
  - Finding groups by display name (`GET /groups?$filter=displayName eq '...'`)

### 2. User.Read.All
- **Type**: Application Permission
- **Purpose**: Read user profiles and account status
- **Required For**:
  - Getting user details (`GET /users/{id}?$select=accountEnabled,...`)
  - Checking if accounts are enabled/disabled (for Shared Mailboxes, Shared Accounts)
  - Getting total user count (`GET /users?$count=true`)

### 3. UserAuthenticationMethod.Read.All
- **Type**: Application Permission
- **Purpose**: Read user authentication methods (MFA enrollment status)
- **Required For**:
  - Checking MFA enrollment status (`GET /users/{id}/authentication/methods`)
  - Determining if users have MFA-capable methods registered

**Alternative**: `Reports.Read.All` can be used instead for bulk MFA status queries via:
- `GET /reports/authenticationMethods/userRegistrationDetails`

However, `UserAuthenticationMethod.Read.All` is recommended for per-user queries.

## How to Add Permissions

1. Go to [Azure Portal](https://portal.azure.com)
2. Navigate to **Azure Active Directory** > **App registrations**
3. Select your app registration (the one used for the User-MFA backend)
4. Go to **API permissions**
5. Click **Add a permission**
6. Select **Microsoft Graph**
7. Select **Application permissions**
8. Search for and add each permission:
   - `GroupMember.Read.All`
   - `User.Read.All`
   - `UserAuthenticationMethod.Read.All`
9. Click **Add permissions**
10. **Important**: Click **Grant admin consent** for your organization
11. Wait a few minutes for permissions to propagate

## Verification

After adding permissions, verify they are granted:
- All permissions should show **Status: Granted for [Your Organization]**
- If status shows "Not granted", click **Grant admin consent**

## API Endpoints Used

The User-MFA backend uses the following Microsoft Graph API endpoints:

1. **Find Groups**: `GET /groups?$filter=displayName eq '{name}'&$select=id,displayName`
2. **Get Group Members**: `GET /groups/{id}/members?$select=id,userPrincipalName,displayName,accountEnabled`
3. **Get User Details**: `GET /users/{id}?$select=accountEnabled`
4. **Get MFA Status**: `GET /users/{id}/authentication/methods`
5. **Get Total Users**: `GET /users?$count=true&$select=id`

## Rate Limits

Microsoft Graph API has rate limits:
- **Default**: 10,000 requests per 10 minutes per app
- **Recommendation**: Process groups sequentially with small delays between batches
- Current implementation processes users in batches of 10 with 100ms delays

## Troubleshooting

### Error: "Insufficient privileges to complete the operation"
- **Cause**: Permissions not granted or admin consent not provided
- **Solution**: Grant admin consent in Azure Portal

### Error: "Group not found"
- **Cause**: Group name doesn't match exactly (case-sensitive)
- **Solution**: Verify exact group display names in Azure AD

### Error: "Request throttled"
- **Cause**: Too many requests too quickly
- **Solution**: Increase delays between API calls or reduce batch size

### Error: "User not found"
- **Cause**: User may have been deleted or moved
- **Solution**: Implementation handles this gracefully by skipping missing users

## Security Notes

- All API calls are made server-side (User-MFA backend) to keep credentials secure
- Access tokens are cached to reduce authentication overhead
- Tokens expire after 1 hour and are automatically refreshed
- No user credentials are stored or exposed to the frontend
