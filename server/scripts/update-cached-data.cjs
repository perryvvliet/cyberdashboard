/**
 * Daily script to update cached detailed view data
 * 
 * This script fetches live data from Tenable and updates the cached JSON file.
 * Run this daily (e.g., via cron job or Windows Task Scheduler) to keep cached data fresh.
 * 
 * Usage:
 *   node server/scripts/update-cached-data.cjs
 * 
 * Or call the API endpoint:
 *   curl -X POST http://localhost:3001/api/admin/update-cached-data
 */

const https = require('https');
const fetch = require('node-fetch');
require('dotenv').config({ path: '.env.server' });

const PORT = process.env.PORT || 3001;
const BASE_URL = `http://localhost:${PORT}`;

// Workaround for corporate proxy/firewall SSL interception
if (process.env.NODE_ENV !== 'production') {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
}

async function updateCachedData() {
  try {
    console.log(`[${new Date().toISOString()}] Starting cached data update...`);
    
    const response = await fetch(`${BASE_URL}/api/admin/update-cached-data`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const result = await response.json();

    if (result.success) {
      console.log(`[${new Date().toISOString()}] ✅ Cached data updated successfully`);
      console.log(`   Last updated: ${result.lastUpdated}`);
      if (result.data) {
        console.log(`   VPR entries: ${result.data.vprCount}`);
        console.log(`   Trend points: ${result.data.trendPoints}`);
        console.log(`   Business context entries: ${result.data.businessContextCount}`);
      }
      process.exit(0);
    } else {
      console.error(`[${new Date().toISOString()}] ❌ Failed to update cached data:`, result.error);
      process.exit(1);
    }
  } catch (error) {
    console.error(`[${new Date().toISOString()}] ❌ Error updating cached data:`, error.message);
    process.exit(1);
  }
}

// Run the update
updateCachedData();
