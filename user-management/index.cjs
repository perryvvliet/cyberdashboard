/**
 * User Management Service – MFA and Entra ID user/group checks.
 * Exposes /mfa/* API for the cyber dashboard; runs Graph-heavy work on its own.
 * Run: node index.cjs (default port 3002).
 */

process.on('warning', (w) => {
  if (w.name === 'DeprecationWarning' && w.code === 'DEP0040') return;
  console.warn(w.name, w.message);
});

if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_INSECURE_TLS === '1') {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
}

const express = require('express');
const cors = require('cors');
const https = require('https');
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

const dotenv = require('dotenv');
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.join(__dirname, '.env.local') });

const httpsAgent = new https.Agent({ rejectUnauthorized: false });
const app = express();
const PORT = process.env.PORT || 3002;

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

app.use(cors({ origin: process.env.FRONTEND_URL || true, credentials: true }));
app.use(express.json());

let tokenCache = { accessToken: null, expiresAt: null };

async function getGraphToken() {
  if (tokenCache.accessToken && tokenCache.expiresAt > Date.now()) {
    return tokenCache.accessToken;
  }
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('Azure AD credentials not configured');
  }
  const tokenUrl = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;
  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });
  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
    agent: httpsAgent,
  });
  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Failed to get token: ${response.status} - ${err}`);
  }
  const data = await response.json();
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 300) * 1000,
  };
  return data.access_token;
}

async function findGroupByName(displayName, accessToken) {
  try {
    const graphUrl = `https://graph.microsoft.com/v1.0/groups?$filter=displayName eq '${encodeURIComponent(displayName)}'&$select=id,displayName`;
    const response = await fetch(graphUrl, {
      headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      agent: httpsAgent,
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.value && data.value.length > 0 ? data.value[0] : null;
  } catch (e) {
    console.error('findGroupByName:', e.message);
    return null;
  }
}

async function getGroupById(groupId, accessToken) {
  try {
    const graphUrl = `https://graph.microsoft.com/v1.0/groups/${groupId}?$select=id,displayName`;
    const response = await fetch(graphUrl, {
      headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      agent: httpsAgent,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (e) {
    console.error('getGroupById:', e.message);
    return null;
  }
}

function matchGroupToPersona(groupName, personaName) {
  const groupNameLower = (groupName || '').toLowerCase();
  const personaNameLower = (personaName || '').toLowerCase();
  const personaKeywords = {
    'office users (ca02)': ['employee', 'contractor', 'seapersonnel', 'ijv', 'fleet', 'office'],
    'adm accounts': ['administrator', 'adm'],
    'agents': ['agent'],
    'barges': ['barge'],
    'service accounts': ['svc', 'service'],
    'shared mailboxes': ['shared mailbox', 'mailbox'],
    'shared accounts': ['shared account'],
    'shared accounts ssf': ['shared account', 'ssf'],
    'ftp-users': ['ftp'],
    'vessel accounts': ['vessel', 'navpc'],
    'guests in azure': ['guest'],
    'room accounts': ['room', 'rmaccount'],
    'common area phones': ['cap', 'common area'],
    'users without mfa': ['otheraccount', 'other account'],
  };
  const keywords = personaKeywords[personaNameLower] || [];
  for (const kw of keywords) {
    if (groupNameLower.includes(kw)) return true;
  }
  const words = personaNameLower.split(' ');
  for (const word of words) {
    if (word.length > 3 && groupNameLower.includes(word)) return true;
  }
  return false;
}

async function getGroupMemberCount(groupId, accessToken) {
  const countUrl = `https://graph.microsoft.com/v1.0/groups/${groupId}/members/$count`;
  try {
    const response = await fetch(countUrl, {
      headers: { 'Authorization': `Bearer ${accessToken}`, 'ConsistencyLevel': 'eventual' },
      agent: httpsAgent,
    });
    if (!response.ok) {
      if (response.status === 400 || response.status === 404) {
        const listResult = await getGroupMembers(groupId, accessToken);
        if (listResult.error) return { count: 0, error: listResult.error };
        return { count: (listResult.members || []).length, error: null };
      }
      return { count: 0, error: `Members request failed: ${response.status}` };
    }
    const text = await response.text();
    const count = parseInt(text, 10);
    return { count: isNaN(count) ? 0 : count, error: null };
  } catch (e) {
    return { count: 0, error: e.message };
  }
}

async function getGroupMembers(groupId, accessToken) {
  const members = [];
  let nextLink = `https://graph.microsoft.com/v1.0/groups/${groupId}/members?$select=id,userPrincipalName,displayName,accountEnabled`;
  while (nextLink) {
    try {
      const response = await fetch(nextLink, {
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        agent: httpsAgent,
      });
      if (!response.ok) {
        const err = await response.text();
        return { members: [], error: response.status === 403 ? 'Permission denied.' : err };
      }
      const data = await response.json();
      const users = (data.value || []).filter(m => m['@odata.type'] === '#microsoft.graph.user');
      members.push(...users);
      nextLink = data['@odata.nextLink'] || null;
    } catch (e) {
      return { members: [], error: e.message };
    }
  }
  return { members, error: null };
}

async function getUserMFAStatus(userId, accessToken, retries = 3) {
  const url = `https://graph.microsoft.com/v1.0/users/${userId}/authentication/methods`;
  const opts = { headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, agent: httpsAgent };
  const mfaMethodKeywords = ['microsoftAuthenticator', 'phoneAuthentication', 'fido2', 'windowsHelloForBusiness'];
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, opts);
      if (!response.ok) return false;
      const methods = await response.json();
      return methods.value && methods.value.some(m => {
        const type = (m['@odata.type'] || '').replace('#microsoft.graph.', '');
        return mfaMethodKeywords.some(kw => type.includes(kw));
      });
    } catch (e) {
      const isReset = e.message && (e.message.includes('ECONNRESET') || e.message.includes('ETIMEDOUT') || e.message.includes('ECONNREFUSED'));
      if (isReset && attempt < retries) {
        await new Promise(r => setTimeout(r, 500 * attempt));
        continue;
      }
      return false;
    }
  }
  return false;
}

async function getUsersMFAStatus(userIds, accessToken) {
  const statusMap = {};
  const batchSize = 3;
  const delayMs = 400;
  for (let i = 0; i < userIds.length; i += batchSize) {
    const batch = userIds.slice(i, i + batchSize);
    await Promise.all(batch.map(async (userId) => { statusMap[userId] = await getUserMFAStatus(userId, accessToken); }));
    if (i + batchSize < userIds.length) await new Promise(r => setTimeout(r, delayMs));
  }
  return statusMap;
}

const MFA_GROUPS_PATH = path.join(dataDir, 'mfa-groups.json');
const MFA_GROUPS_CACHE_MAX_AGE_MS = (parseInt(process.env.MFA_GROUPS_CACHE_MAX_AGE_HOURS, 10) || 24) * 60 * 60 * 1000;

function loadMFAGroupsData() {
  try {
    if (fs.existsSync(MFA_GROUPS_PATH)) {
      return JSON.parse(fs.readFileSync(MFA_GROUPS_PATH, 'utf8'));
    }
  } catch (e) { console.error('loadMFAGroupsData:', e.message); }
  return null;
}

function saveMFAGroupsData(data) {
  try {
    fs.writeFileSync(MFA_GROUPS_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) { console.error('saveMFAGroupsData:', e.message); }
}

function isMFAGroupsCacheStale(groupsData) {
  if (!groupsData || !groupsData.lastUpdated) return true;
  return (Date.now() - new Date(groupsData.lastUpdated).getTime()) > MFA_GROUPS_CACHE_MAX_AGE_MS;
}

const groupIdMap = {
  'f510e525-139f-4567-947d-547ec53d4d33': '#All-Employees',
  '77e1893d-a179-4866-a46d-ac79e4b3326a': '#ALL-CONTRACTORS',
  '3e0cbe42-05bb-4d77-a0bc-a71303033a52': '#ALL-SEAPERSONNEL',
  '8d37afb3-dbaf-4f05-be44-597293117d97': '#ALL-JVPERSONNEL',
  '3098f0df-186c-430c-94dc-c53a575e2460': '#ALL-AGENTS',
  '7b2300d9-00cf-4d75-8d38-0505ded756a7': '#ALL-BARGES',
  'e90b95a3-e2b1-45fb-af1d-47f1489281dc': 'CA-MFA FleetOfficeUsers',
  '1d9add0d-a1ff-484e-9090-1b1b4191d187': 'CA-MFA Administrators',
  '53006017-753e-4322-8cc1-8c242a13ebc7': 'CA-MFA SVC-Accounts-[DYN]',
  'e25a469d-cb9c-46b0-bf3a-345128764231': 'CA-MFA Shared Mailbox[DYN]',
  '6cc10053-ff0d-4ea1-899a-8d2dd26a0f45': 'CA-MFA Shared Accounts-[DYN]',
  '44a9650f-93d4-4bfd-ad4c-2f74eb1a8034': 'CA-MFA NAVPC[DYN]',
  '229ac4f9-a470-42db-9e43-c95a9388b1b1': 'CA-MFA Guest Accounts',
  'c4321a57-e18b-4b35-877a-038ca6640518': 'CA-MFA RMaccounts-[DYN]',
  '40a5b2bb-7b69-4356-8f6a-28b96c54c4c0': 'CA-MFA CAP[DYN]',
  '165aed6b-cec5-4a4f-be3b-37d968c62239': 'CA-MFA OtherAccounts[DYN]',
  '8eba5ab5-4a99-4f49-97d9-561d0808401c': 'AP-MSO365-Vessel-email users',
  '84fb074d-d476-4715-b4ae-657e6d82012f': 'FTP-Users',
};

const personaDefinitionsGroups = [
  { name: 'Office users (CA02)', groupIds: ['f510e525-139f-4567-947d-547ec53d4d33', '77e1893d-a179-4866-a46d-ac79e4b3326a', '3e0cbe42-05bb-4d77-a0bc-a71303033a52', '8d37afb3-dbaf-4f05-be44-597293117d97', 'e90b95a3-e2b1-45fb-af1d-47f1489281dc'], expectedGroupNames: ['#AllEmployees', '#AllContractors', '#AllSeapersonnel', '#AllJV', 'CA-MFA Fleet-office users'] },
  { name: 'ADM accounts', groupIds: ['1d9add0d-a1ff-484e-9090-1b1b4191d187'], expectedGroupNames: ['CA-MFA-Administrators'] },
  { name: 'Agents', groupIds: ['3098f0df-186c-430c-94dc-c53a575e2460'], expectedGroupNames: ['#AllAgents'] },
  { name: 'Barges', groupIds: ['7b2300d9-00cf-4d75-8d38-0505ded756a7'], expectedGroupNames: ['#AllBarges'] },
  { name: 'Service accounts', groupIds: ['53006017-753e-4322-8cc1-8c242a13ebc7'], expectedGroupNames: ['CA-MFA SVC-Accounts-[DYN]'] },
  { name: 'Shared Mailboxes', groupIds: ['e25a469d-cb9c-46b0-bf3a-345128764231'], expectedGroupNames: ['CA-MFA Shared Mailbox[DYN]'] },
  { name: 'Shared accounts', groupIds: ['6cc10053-ff0d-4ea1-899a-8d2dd26a0f45'], expectedGroupNames: ['CA-MFA Shared Accounts-[DYN]'] },
  { name: 'Shared accounts SSF', groupIds: ['6cc10053-ff0d-4ea1-899a-8d2dd26a0f45'], expectedGroupNames: ['CA-MFA Shared Accounts-[DYN]'] },
  { name: 'FTP-users', groupIds: ['84fb074d-d476-4715-b4ae-657e6d82012f'], expectedGroupNames: ['FTP-users'] },
  { name: 'Vessel accounts', groupIds: ['8eba5ab5-4a99-4f49-97d9-561d0808401c', '44a9650f-93d4-4bfd-ad4c-2f74eb1a8034'], expectedGroupNames: ['AP-MSO365-Vessel-email users', 'CA-MFA NAVPC[DYN]'] },
  { name: 'Guests in Azure', groupIds: ['229ac4f9-a470-42db-9e43-c95a9388b1b1'], expectedGroupNames: ['CA-MFA Guest Accounts'] },
  { name: 'Room accounts', groupIds: ['c4321a57-e18b-4b35-877a-038ca6640518'], expectedGroupNames: ['CA-MFA Rmaccounts[DYN]'] },
  { name: 'Common Area Phones', groupIds: ['40a5b2bb-7b69-4356-8f6a-28b96c54c4c0'], expectedGroupNames: ['CA-MFA CAP-[DYN]'] },
  { name: 'Users without MFA', groupIds: ['165aed6b-cec5-4a4f-be3b-37d968c62239'], expectedGroupNames: ['CA-MFA OtherAccounts[DYN]'] },
];

const personaOrder = ['Office users (CA02)', 'ADM accounts', 'Agents', 'Barges', 'Service accounts', 'Shared Mailboxes', 'Shared accounts', 'Shared accounts SSF', 'FTP-users', 'Vessel accounts', 'Guests in Azure', 'Room accounts', 'Common Area Phones', 'Users without MFA'];

// GET /mfa/groups
app.get('/mfa/groups', async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    let groupsData = null;
    if (!forceRefresh) {
      groupsData = loadMFAGroupsData();
      if (groupsData && groupsData.groups && groupsData.groups.length > 0 && !isMFAGroupsCacheStale(groupsData)) {
        groupsData = groupsData;
      } else {
        groupsData = null;
      }
    }

    if (!groupsData || forceRefresh || !groupsData.groups || groupsData.groups.length === 0) {
      if (!process.env.AZURE_TENANT_ID || !process.env.AZURE_CLIENT_ID || !process.env.AZURE_CLIENT_SECRET) {
        return res.status(500).json({ success: false, error: 'Azure AD credentials not configured' });
      }
      const accessToken = await getGraphToken();
      const allGroupIds = Object.keys(groupIdMap);
      const groupsInfo = [];
      for (const groupId of allGroupIds) {
        try {
          const groupName = groupIdMap[groupId];
          const group = await getGroupById(groupId, accessToken);
          if (!group) {
            groupsInfo.push({ name: groupName, id: groupId, found: false, memberCount: 0, error: 'Group not found by ID' });
            continue;
          }
          const countResult = await getGroupMemberCount(groupId, accessToken);
          groupsInfo.push({
            name: group.displayName || groupName,
            id: groupId,
            found: true,
            memberCount: countResult.count,
            error: countResult.error || null,
          });
        } catch (e) {
          groupsInfo.push({ name: groupIdMap[groupId] || 'Unknown', id: groupId, found: false, memberCount: 0, error: e.message });
        }
        await new Promise(r => setTimeout(r, 100));
      }
      let totalAzureUsers = 0;
      try {
        const r = await fetch('https://graph.microsoft.com/v1.0/users?$count=true&$select=id', {
          headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'ConsistencyLevel': 'eventual' },
          agent: httpsAgent,
        });
        if (r.ok) {
          const d = await r.json();
          totalAzureUsers = d['@odata.count'] || 0;
        }
      } catch (_) {}
      groupsData = { lastUpdated: new Date().toISOString(), description: 'Azure AD group IDs, names, and member counts for MFA personas', groups: groupsInfo, totalAzureUsers };
      saveMFAGroupsData(groupsData);
    }

    const groupsInfo = groupsData.groups || [];
    const normalizedGroupsInfo = groupsInfo.map(g => ({
      id: g.id,
      name: g.name || 'Unknown',
      found: g.found !== undefined ? g.found : (g.error ? false : true),
      memberCount: g.memberCount || 0,
      error: g.error || null,
    }));
    const totalMembers = normalizedGroupsInfo.reduce((s, g) => s + (g.memberCount || 0), 0);
    const foundGroups = normalizedGroupsInfo.filter(g => g.found).length;
    const notFoundGroups = normalizedGroupsInfo.filter(g => !g.found).length;
    const totalAzureUsers = groupsData.totalAzureUsers || 0;

    const assignedGroupIds = new Set();
    const personaGroups = [];
    for (const personaDef of personaDefinitionsGroups) {
      const personaGroupInfo = [];
      let personaTotalMembers = 0;
      for (const groupId of personaDef.groupIds) {
        const groupInfo = normalizedGroupsInfo.find(g => g.id === groupId);
        if (groupInfo) {
          personaGroupInfo.push(groupInfo);
          personaTotalMembers += (groupInfo.memberCount || 0);
          assignedGroupIds.add(groupId);
        }
      }
      personaGroups.push({ personaName: personaDef.name, groups: personaGroupInfo, totalMembers: personaTotalMembers, expectedGroupNames: personaDef.expectedGroupNames || [] });
    }
    const unassignedGroups = normalizedGroupsInfo.filter(g => !assignedGroupIds.has(g.id));
    for (const unassignedGroup of unassignedGroups) {
      for (const personaDef of personaDefinitionsGroups) {
        if (matchGroupToPersona(unassignedGroup.name, personaDef.name)) {
          let entry = personaGroups.find(p => p.personaName === personaDef.name);
          if (!entry) {
            entry = { personaName: personaDef.name, groups: [], totalMembers: 0, expectedGroupNames: [] };
            personaGroups.push(entry);
          }
          entry.groups.push(unassignedGroup);
          entry.totalMembers += (unassignedGroup.memberCount || 0);
          assignedGroupIds.add(unassignedGroup.id);
          break;
        }
      }
    }
    personaGroups.sort((a, b) => {
      const iA = personaOrder.indexOf(a.personaName);
      const iB = personaOrder.indexOf(b.personaName);
      if (iA === -1 && iB === -1) return a.personaName.localeCompare(b.personaName);
      if (iA === -1) return 1;
      if (iB === -1) return -1;
      return iA - iB;
    });

    res.json({
      success: true,
      data: {
        groups: normalizedGroupsInfo,
        personas: personaGroups,
        totalAzureUsers,
        summary: { totalGroups: normalizedGroupsInfo.length, foundGroups, notFoundGroups, totalMembers },
      },
    });
  } catch (error) {
    console.error('MFA groups error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /mfa/check-user?upn=...
app.get('/mfa/check-user', async (req, res) => {
  try {
    const upn = (req.query.upn || '').trim();
    if (!upn) return res.status(400).json({ success: false, error: 'Missing query parameter: upn' });
    if (!process.env.AZURE_TENANT_ID || !process.env.AZURE_CLIENT_ID || !process.env.AZURE_CLIENT_SECRET) {
      return res.status(500).json({ success: false, error: 'Azure AD credentials not configured' });
    }
    const accessToken = await getGraphToken();
    const userUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(upn)}?$select=id,displayName,userPrincipalName`;
    const userResponse = await fetch(userUrl, {
      headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      agent: httpsAgent,
    });
    if (!userResponse.ok) {
      return res.status(userResponse.status).json({ success: false, error: `User not found: ${userResponse.status}` });
    }
    const user = await userResponse.json();
    const mfaEnabled = await getUserMFAStatus(user.id, accessToken);
    res.json({
      success: true,
      data: { upn: user.userPrincipalName || upn, userId: user.id, displayName: user.displayName || null, mfaEnabled },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /mfa/groups/:groupId/mfa-count
app.get('/mfa/groups/:groupId/mfa-count', async (req, res) => {
  try {
    const { groupId } = req.params;
    if (!groupId) return res.status(400).json({ success: false, error: 'Missing groupId' });
    if (!process.env.AZURE_TENANT_ID || !process.env.AZURE_CLIENT_ID || !process.env.AZURE_CLIENT_SECRET) {
      return res.status(500).json({ success: false, error: 'Azure AD credentials not configured' });
    }
    const accessToken = await getGraphToken();
    const group = await getGroupById(groupId, accessToken);
    const groupName = group ? (group.displayName || groupId) : groupId;
    const membersResult = await getGroupMembers(groupId, accessToken);
    if (membersResult.error) {
      return res.status(500).json({ success: false, error: membersResult.error });
    }
    const members = membersResult.members || [];
    if (members.length === 0) {
      return res.json({ success: true, data: { groupId, groupName, totalMembers: 0, mfaEnabledCount: 0 } });
    }
    const userIds = members.map(m => m.id).filter(Boolean);
    const mfaStatusMap = await getUsersMFAStatus(userIds, accessToken);
    const mfaEnabledCount = userIds.filter(id => mfaStatusMap[id] === true).length;
    res.json({
      success: true,
      data: { groupId, groupName, totalMembers: members.length, mfaEnabledCount },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

const personaDefinitionsStatus = [
  { name: 'Office users (CA02)', groupIds: ['f510e525-139f-4567-947d-547ec53d4d33', '77e1893d-a179-4866-a46d-ac79e4b3326a', '3e0cbe42-05bb-4d77-a0bc-a71303033a52', '8d37afb3-dbaf-4f05-be44-597293117d97', 'e90b95a3-e2b1-45fb-af1d-47f1489281dc'], groupNames: ['#All-Employees', '#ALL-CONTRACTORS', '#ALL-SEAPERSONNEL', '#ALL-JVPERSONNEL', 'CA-MFA FleetOfficeUsers'], mitigation: 'MFA', requiresBreakdown: true },
  { name: 'ADM accounts', groupIds: ['1d9add0d-a1ff-484e-9090-1b1b4191d187'], groupNames: ['CA-MFA Administrators'], mitigation: 'Password in SecretServer', mitigationCompliant: true },
  { name: 'Agents', groupIds: ['3098f0df-186c-430c-94dc-c53a575e2460'], groupNames: ['#ALL-AGENTS'], mitigation: 'Must enroll', requiresMFA: true },
  { name: 'Barges', groupIds: ['7b2300d9-00cf-4d75-8d38-0505ded756a7'], groupNames: ['#ALL-BARGES'], mitigation: 'Must enroll', requiresMFA: true },
  { name: 'Service accounts', groupIds: ['53006017-753e-4322-8cc1-8c242a13ebc7'], groupNames: ['CA-MFA SVC-Accounts-[DYN]'], mitigation: 'Password in SecretServer', mitigationCompliant: true },
  { name: 'Shared Mailboxes', groupIds: ['e25a469d-cb9c-46b0-bf3a-345128764231'], groupNames: ['CA-MFA Shared Mailbox[DYN]'], mitigation: 'Login disabled, verify', checkAccountEnabled: true },
  { name: 'Shared accounts', groupIds: ['6cc10053-ff0d-4ea1-899a-8d2dd26a0f45'], groupNames: ['CA-MFA Shared Accounts-[DYN]'], mitigation: 'Login only from trusted locations', checkAccountEnabled: true },
  { name: 'Shared accounts SSF', groupIds: ['6cc10053-ff0d-4ea1-899a-8d2dd26a0f45'], groupNames: ['CA-MFA Shared Accounts-[DYN]'], mitigation: 'Login only from SSF locations', mitigationCompliant: true, skipForNow: false },
  { name: 'FTP-users', groupIds: ['84fb074d-d476-4715-b4ae-657e6d82012f'], groupNames: ['FTP-Users'], mitigation: 'Only used on FTP-server, block access to cloud', mitigationCompliant: true },
  { name: 'Vessel accounts', groupIds: ['8eba5ab5-4a99-4f49-97d9-561d0808401c', '44a9650f-93d4-4bfd-ad4c-2f74eb1a8034'], groupNames: ['AP-MSO365-Vessel-email users', 'CA-MFA NAVPC[DYN]'], mitigation: 'Deny when not from datacenter IP or Netskope', mitigationCompliant: true },
  { name: 'Guests in Azure', groupIds: ['229ac4f9-a470-42db-9e43-c95a9388b1b1'], groupNames: ['CA-MFA Guest Accounts'], mitigation: 'Run reporting, token from own tenant', auditMode: true },
  { name: 'Room accounts', groupIds: ['c4321a57-e18b-4b35-877a-038ca6640518'], groupNames: ['CA-MFA RMaccounts-[DYN]'], mitigation: 'Deny when not from trusted location', auditMode: true },
  { name: 'Common Area Phones', groupIds: ['40a5b2bb-7b69-4356-8f6a-28b96c54c4c0'], groupNames: ['CA-MFA CAP[DYN]'], mitigation: 'Deny when not from trusted location', auditMode: true },
  { name: 'Users without MFA', groupIds: ['165aed6b-cec5-4a4f-be3b-37d968c62239'], groupNames: ['CA-MFA OtherAccounts[DYN]'], mitigation: 'Login blocked via Conditional Access...', checkAccountEnabled: true },
];

// GET /mfa/status
app.get('/mfa/status', async (req, res) => {
  try {
    if (!process.env.AZURE_TENANT_ID || !process.env.AZURE_CLIENT_ID || !process.env.AZURE_CLIENT_SECRET) {
      return res.status(500).json({ success: false, error: 'Azure AD credentials not configured' });
    }
    const accessToken = await getGraphToken();
    const allUserIds = new Set();
    const personas = [];

    for (const personaDef of personaDefinitionsStatus) {
      if (personaDef.skipForNow) continue;
      const groupIdsToProcess = personaDef.groupIds || [];
      const groupNamesToProcess = personaDef.groupNames || [];
      const personaUserIds = new Set();
      const groupBreakdowns = [];
      const actualGroupNames = [];

      for (let i = 0; i < Math.max(groupIdsToProcess.length, groupNamesToProcess.length); i++) {
        let group = null;
        let groupName = null;
        let groupId = null;
        if (i < groupIdsToProcess.length && groupIdsToProcess[i]) {
          groupId = groupIdsToProcess[i];
          group = await getGroupById(groupId, accessToken);
          if (!group) continue;
          groupName = group.displayName || groupNamesToProcess[i] || groupIdMap[groupId] || groupId;
        } else if (i < groupNamesToProcess.length) {
          groupName = groupNamesToProcess[i];
          group = await findGroupByName(groupName, accessToken);
          if (!group) continue;
          groupId = group.id;
          groupName = group.displayName || groupName;
        } else continue;
        actualGroupNames.push(groupName);
        const membersResult = await getGroupMembers(groupId, accessToken);
        const members = membersResult.members || [];
        members.forEach(m => {
          if (m.id) {
            personaUserIds.add(m.id);
          }
        });
        if (personaDef.requiresBreakdown) {
          groupBreakdowns.push({ groupName, groupId, members });
        }
      }

      if (personaUserIds.size === 0) continue;
      const userIds = Array.from(personaUserIds);
      const mfaStatusMap = await getUsersMFAStatus(userIds, accessToken);

      let accountEnabledMap = {};
      if (personaDef.checkAccountEnabled) {
        for (const userId of userIds) {
          try {
            const ur = await fetch(`https://graph.microsoft.com/v1.0/users/${userId}?$select=accountEnabled`, {
              headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
              agent: httpsAgent,
            });
            if (ur.ok) {
              const ud = await ur.json();
              accountEnabledMap[userId] = ud.accountEnabled !== false;
            }
          } catch (_) {
            accountEnabledMap[userId] = true;
          }
        }
      }

      let mfaEnrolled = 0, noMFA = 0, disabledCount = 0, enabledMFA = 0, enabledNoMFA = 0;
      for (const userId of userIds) {
        const hasMFA = mfaStatusMap[userId] || false;
        const isEnabled = personaDef.checkAccountEnabled ? (accountEnabledMap[userId] !== false) : true;
        if (personaDef.checkAccountEnabled) {
          if (!isEnabled) {
            disabledCount++;
            mfaEnrolled++;
          } else {
            if (hasMFA) { enabledMFA++; mfaEnrolled++; } else { enabledNoMFA++; noMFA++; }
          }
        } else {
          if (hasMFA) mfaEnrolled++; else noMFA++;
        }
      }

      const total = userIds.length;
      let status = 0, statusColor = 'red';
      if (personaDef.mitigationCompliant) {
        status = 100;
        statusColor = 'green';
        mfaEnrolled = total;
        noMFA = 0;
      } else if (personaDef.auditMode) {
        status = 0;
        statusColor = 'yellow';
      } else {
        status = total > 0 ? Math.round((mfaEnrolled / total) * 100) : 0;
        statusColor = status === 100 ? 'green' : (status >= 50 || personaDef.mitigation ? 'yellow' : 'red');
      }

      const breakdown = personaDef.requiresBreakdown ? groupBreakdowns.map(bd => {
        const groupUserIds = bd.members.map(m => m.id).filter(Boolean);
        const groupMfaStatus = groupUserIds.map(id => mfaStatusMap[id] || false);
        return { group: bd.groupName, amount: groupUserIds.length, mfaEnrolled: groupMfaStatus.filter(Boolean).length, noMFA: groupUserIds.length - groupMfaStatus.filter(Boolean).length };
      }) : undefined;

      let mfaEnrolledDisplay = mfaEnrolled, noMFADisplay = noMFA;
      if (personaDef.checkAccountEnabled) {
        if (disabledCount > 0) mfaEnrolledDisplay = `${disabledCount} disabled`;
        if (enabledMFA > 0 && disabledCount > 0) mfaEnrolledDisplay = `${disabledCount} disabled, ${enabledMFA} mfa enrolled`;
        else if (enabledMFA > 0) mfaEnrolledDisplay = `${enabledMFA} mfa enrolled`;
        if (enabledNoMFA > 0) noMFADisplay = enabledNoMFA;
      }

      personas.push({
        name: personaDef.name,
        dynamicGroups: actualGroupNames.length > 0 ? actualGroupNames : (personaDef.groupNames || []),
        amount: total,
        mitigation: personaDef.mitigation,
        mfaEnrolled,
        mfaEnrolledDisplay,
        noMFA,
        noMFADisplay,
        status,
        statusColor,
        breakdown,
        auditMode: personaDef.auditMode,
      });
      userIds.forEach(id => allUserIds.add(id));
      await new Promise(r => setTimeout(r, 200));
    }

    let totalAccounts = allUserIds.size;
    try {
      const r = await fetch('https://graph.microsoft.com/v1.0/users?$count=true&$select=id', {
        headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'ConsistencyLevel': 'eventual' },
        agent: httpsAgent,
      });
      if (r.ok) {
        const d = await r.json();
        totalAccounts = d['@odata.count'] || totalAccounts;
      }
    } catch (_) {}

    const totalRemainingNoMFA = personas.filter(p => !p.auditMode && p.status < 100).reduce((s, p) => s + p.noMFA, 0);
    const totalRemainingMFA = personas.filter(p => !p.auditMode && p.status < 100).reduce((s, p) => s + p.mfaEnrolled, 0);
    const totalRemainingStatus = totalRemainingMFA + totalRemainingNoMFA > 0 ? Math.round((totalRemainingMFA / (totalRemainingMFA + totalRemainingNoMFA)) * 100) : 0;

    res.json({
      success: true,
      data: {
        totalAccounts,
        personas,
        totalRemaining: { mfaEnrolled: totalRemainingMFA, noMFA: totalRemainingNoMFA, status: totalRemainingStatus },
      },
    });
  } catch (error) {
    console.error('MFA status error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Mitigations (persona-keyed)
const MFA_MITIGATIONS_PATH = path.join(dataDir, 'mfa-mitigations.json');

function loadMFAMitigations() {
  try {
    if (fs.existsSync(MFA_MITIGATIONS_PATH)) {
      return JSON.parse(fs.readFileSync(MFA_MITIGATIONS_PATH, 'utf8'));
    }
  } catch (e) { console.error('loadMFAMitigations:', e.message); }
  return {};
}

function saveMFAMitigations(data) {
  try {
    fs.writeFileSync(MFA_MITIGATIONS_PATH, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (e) {
    console.error('saveMFAMitigations:', e.message);
    return false;
  }
}

app.get('/mfa/mitigations', (req, res) => {
  try {
    const data = loadMFAMitigations();
    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.put('/mfa/mitigations', (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') return res.status(400).json({ success: false, error: 'Invalid payload' });
    const existing = loadMFAMitigations();
    const merged = { ...existing };
    for (const [personaName, value] of Object.entries(payload)) {
      if (value && typeof value === 'object') {
        merged[personaName] = {
          mitigations: value.mitigations ?? merged[personaName]?.mitigations ?? '',
          mitigated: typeof value.mitigated === 'number' ? value.mitigated : (merged[personaName]?.mitigated ?? 0),
          notMitigated: typeof value.notMitigated === 'number' ? value.notMitigated : (merged[personaName]?.notMitigated ?? 0),
        };
      }
    }
    if (saveMFAMitigations(merged)) res.json({ success: true, data: merged });
    else res.status(500).json({ success: false, error: 'Failed to save' });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'user-management' });
});

app.listen(PORT, () => {
  console.log(`User Management service listening on port ${PORT}`);
});
