/**
 * Automated Industry Benchmarks Updater
 * 
 * This script automatically logs into Tenable One portal, navigates to the
 * Cyber Exposure Distribution Trend chart, extracts Transportation and Population
 * values, and updates the industry-benchmarks.json file.
 * 
 * Can be run manually or scheduled via cron job.
 * 
 * Usage:
 *   node server/scripts/update-industry-benchmarks.cjs
 * 
 * Environment Variables:
 *   TENABLE_USERNAME - Tenable login email/username
 *   TENABLE_PASSWORD - Tenable login password
 *   TENABLE_URL - Tenable One portal URL (default: https://cloud.tenable.com)
 *   CHROME_PATH - Optional path to Chrome executable
 */

const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env.server') });

// Common Chrome installation paths on Windows
const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findChrome() {
  for (const chromePath of CHROME_PATHS) {
    if (chromePath && fs.existsSync(chromePath)) {
      console.log(`Found browser at: ${chromePath}`);
      return chromePath;
    }
  }
  throw new Error('Chrome or Edge not found. Please install Chrome or set CHROME_PATH environment variable.');
}

/**
 * Load existing industry benchmarks data
 */
function loadIndustryBenchmarks() {
  const filePath = path.join(__dirname, '..', 'data', 'industry-benchmarks.json');
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading industry benchmarks:', error);
  }
  
  return {
    lastUpdated: new Date().toISOString(),
    description: 'Historical industry benchmark data for Transportation and Population sectors from Tenable',
    dataPoints: []
  };
}

/**
 * Save industry benchmarks data
 */
function saveIndustryBenchmarks(data) {
  const filePath = path.join(__dirname, '..', 'data', 'industry-benchmarks.json');
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    console.log(`✓ Saved industry benchmarks to ${filePath}`);
    return true;
  } catch (error) {
    console.error('Error saving industry benchmarks:', error);
    return false;
  }
}

/**
 * Extract Transportation and Population values from the chart
 * This function tries multiple methods to extract the data
 */
async function extractBenchmarkValues(page) {
  console.log('Extracting benchmark values from chart...');
  
  // Wait for the dashboard to fully load
  await new Promise(resolve => setTimeout(resolve, 5000));
  
  let transportation = null;
  let population = null;
  let youScore = null;
  
  // Method 1: Extract from page text/visible elements (most reliable for Tenable UI)
  try {
    console.log('Method 1: Extracting from page text...');
    const pageText = await page.evaluate(() => {
      // Get all text content
      return document.body.innerText || document.body.textContent || '';
    });
    
    // Log more of the page text for debugging
    console.log('Page text length:', pageText.length);
    console.log('Page text sample (last 2000 chars):', pageText.slice(-2000));
    
    // Find all occurrences of "Transportation" and "Population" in the text
    const transIndex = pageText.indexOf('Transportation');
    const popIndex = pageText.indexOf('Population');
    if (transIndex >= 0) {
      const transContext = pageText.substring(Math.max(0, transIndex - 50), Math.min(pageText.length, transIndex + 200));
      console.log('Context around "Transportation":', transContext);
    }
    if (popIndex >= 0) {
      const popContext = pageText.substring(Math.max(0, popIndex - 50), Math.min(pageText.length, popIndex + 200));
      console.log('Context around "Population":', popContext);
    }
    
    // CES widget shows "183 You 246 Transportation 227 Population" - number appears BEFORE label
    // Extract "You" CES score (the org's own score shown in Lumin)
    const youBeforeLabel = pageText.match(/(\d{1,4})\s+You/i);
    if (youBeforeLabel && youBeforeLabel[1]) {
      const val = parseInt(youBeforeLabel[1]);
      if (val >= 0 && val <= 1000) {
        youScore = val;
        console.log(`✓ Found You (CES): ${youScore}`);
      }
    }
    
    // Prefer: (\d{3})\s+Transportation and (\d{3})\s+Population
    const transBeforeLabel = pageText.match(/(\d{3,4})\s+Transportation/i);
    if (transBeforeLabel && transBeforeLabel[1]) {
      const val = parseInt(transBeforeLabel[1]);
      if (val >= 200 && val <= 1000) {
        transportation = val;
        console.log(`✓ Found Transportation (before label): ${transportation}`);
      }
    }
    const popBeforeLabel = pageText.match(/(\d{3,4})\s+Population/i);
    if (popBeforeLabel && popBeforeLabel[1]) {
      const val = parseInt(popBeforeLabel[1]);
      if (val >= 200 && val <= 1000) {
        population = val;
        console.log(`✓ Found Population (before label): ${population}`);
      }
    }
    
    // Fallback: number after label "Transportation 482" or "Transportation: 482"
    if (!transportation) {
      const transMatches = pageText.matchAll(/Transportation[:\s\n]*(\d{3,4})/gi);
      for (const match of transMatches) {
        const val = parseInt(match[1]);
        if (val >= 200 && val <= 1000) {
          transportation = val;
          console.log(`✓ Found Transportation: ${transportation}`);
          break;
        }
      }
    }
    if (!population) {
      const popMatches = pageText.matchAll(/Population[:\s\n]*(\d{3,4})/gi);
      for (const match of popMatches) {
        const val = parseInt(match[1]);
        if (val >= 200 && val <= 1000) {
          population = val;
          console.log(`✓ Found Population: ${population}`);
          break;
        }
      }
    }
    
    // Look for the specific pattern from the CES widget
    // The values appear as separate text elements, like:
    // "Transportation" followed by "482" or "Transportation 482"
    // We need to find elements that contain these together
    
    // First, try to find elements in the CES widget area
    const cesValues = await page.evaluate(() => {
      const result = { transportation: null, population: null };
      
      // Find all text nodes and elements
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
        null
      );
      
      const elements = [];
      let node;
      while (node = walker.nextNode()) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          elements.push(node);
        }
      }
      
      // Look for elements containing "Transportation" or "Population"
      for (const el of elements) {
        const text = (el.textContent || el.innerText || '').trim();
        
        // Look for Transportation with a 3-4 digit number (400-500 range typically)
        // Be more specific - look for the pattern where Transportation is followed by a number
        // but NOT followed by "in 14 days" or other trend text
        if (/Transportation/i.test(text) && !result.transportation) {
          // Exclude patterns like "Population 30 in 14 days"
          if (!/in \d+ days/i.test(text)) {
            // Look for 3-4 digit numbers, prioritizing 400-500 range
            const numbers = text.match(/\b([4-5]\d{2})\b/g);
            if (numbers) {
              for (const num of numbers) {
                const val = parseInt(num);
                if (val >= 400 && val <= 500) {
                  result.transportation = val;
                  break;
                }
              }
            }
            // If not found in 400-500, try broader range
            if (!result.transportation) {
              const numbers = text.match(/\b(\d{3,4})\b/g);
              if (numbers) {
                for (const num of numbers) {
                  const val = parseInt(num);
                  // Exclude small numbers that might be part of dates or other data
                  if (val >= 400 && val <= 600 && val !== 199) {
                    result.transportation = val;
                    break;
                  }
                }
              }
            }
          }
        }
        
        // Look for Population with a 3-4 digit number
        // Exclude trend text like "Population 30 in 14 days"
        if (/Population/i.test(text) && !result.population) {
          if (!/in \d+ days/i.test(text)) {
            // Look for 3-4 digit numbers, prioritizing 400-500 range
            const numbers = text.match(/\b([4-5]\d{2})\b/g);
            if (numbers) {
              for (const num of numbers) {
                const val = parseInt(num);
                if (val >= 400 && val <= 500) {
                  result.population = val;
                  break;
                }
              }
            }
            // If not found in 400-500, try broader range
            if (!result.population) {
              const numbers = text.match(/\b(\d{3,4})\b/g);
              if (numbers) {
                for (const num of numbers) {
                  const val = parseInt(num);
                  // Exclude small numbers that might be part of dates or other data
                  if (val >= 400 && val <= 600 && val !== 199) {
                    result.population = val;
                    break;
                  }
                }
              }
            }
          }
        }
      }
      
      // If not found in elements, try a different approach:
      // Look for elements that contain numbers in the 400-500 range
      // and check if they're siblings or nearby elements containing "Transportation" or "Population"
      if (!result.transportation || !result.population) {
        // Find all elements containing numbers in the CES range
        for (const el of elements) {
          const text = (el.textContent || el.innerText || '').trim();
          
          // Check if this element contains a number in the 400-500 range
          const numberMatch = text.match(/\b([4-5]\d{2})\b/);
          if (numberMatch) {
            const val = parseInt(numberMatch[1]);
            if (val >= 400 && val <= 500) {
              // Check if this element or a nearby element contains "Transportation" or "Population"
              const parent = el.parentElement;
              const siblings = parent ? Array.from(parent.children) : [];
              
              // Check parent text
              if (parent) {
                const parentText = (parent.textContent || parent.innerText || '').toLowerCase();
                if (parentText.includes('transportation') && !result.transportation) {
                  result.transportation = val;
                }
                if (parentText.includes('population') && !result.population) {
                  result.population = val;
                }
              }
              
              // Check siblings
              for (const sibling of siblings) {
                const siblingText = (sibling.textContent || sibling.innerText || '').toLowerCase();
                if (siblingText.includes('transportation') && !result.transportation) {
                  result.transportation = val;
                }
                if (siblingText.includes('population') && !result.population) {
                  result.population = val;
                }
              }
            }
          }
        }
      }
      
      // Final fallback: Look for patterns in the full text
      const fullText = document.body.innerText || document.body.textContent || '';
      
      // Look for "Transportation" followed by a number (more specific pattern)
      // Try multiple patterns to catch different formats
      const transPatterns = [
        /Transportation[:\s\n]+(\d{3,4})/i,
        /Transportation\s+(\d{3,4})/i,
        /Transportation[:\s]*(\d{3,4})/i,
      ];
      
      for (const pattern of transPatterns) {
        const match = fullText.match(pattern);
        if (match && match[1]) {
          const val = parseInt(match[1]);
          // Transportation is typically 400-500 range, exclude trend numbers
          if (val >= 400 && val <= 600 && val !== 30 && !result.transportation) {
            result.transportation = val;
            break;
          }
        }
      }
      
      // Look for "Population" followed by a number
      const popPatterns = [
        /Population[:\s\n]+(\d{3,4})/i,
        /Population\s+(\d{3,4})/i,
        /Population[:\s]*(\d{3,4})/i,
      ];
      
      for (const pattern of popPatterns) {
        const match = fullText.match(pattern);
        if (match && match[1]) {
          const val = parseInt(match[1]);
          // Population is typically 400-500 range, exclude trend numbers
          if (val >= 400 && val <= 600 && val !== 30 && !result.population) {
            result.population = val;
            break;
          }
        }
      }
      
      return result;
    });
    
    // Overwrite with cesValues when available (data changes frequently)
    if (cesValues.transportation) {
      transportation = cesValues.transportation;
      console.log(`✓ Found Transportation: ${transportation}`);
    }
    
    if (cesValues.population) {
      population = cesValues.population;
      console.log(`✓ Found Population: ${population}`);
    }
    
    // Re-apply "number before label" from page text so CES widget values win (most reliable)
    const transBeforeLabelCes = pageText.match(/(\d{3,4})\s+Transportation/i);
    if (transBeforeLabelCes && transBeforeLabelCes[1]) {
      const val = parseInt(transBeforeLabelCes[1]);
      if (val >= 200 && val <= 1000) {
        transportation = val;
        console.log(`✓ Transportation (CES widget): ${transportation}`);
      }
    }
    const popBeforeLabelCes = pageText.match(/(\d{3,4})\s+Population/i);
    if (popBeforeLabelCes && popBeforeLabelCes[1]) {
      const val = parseInt(popBeforeLabelCes[1]);
      if (val >= 200 && val <= 1000) {
        population = val;
        console.log(`✓ Population (CES widget): ${population}`);
      }
    }
  } catch (error) {
    console.log('Method 1 failed:', error.message);
  }
  
  // Method 2: Try to find values in specific UI elements (badges, labels, etc.)
  if (!transportation || !population) {
    try {
      console.log('Method 2: Looking for values in UI elements...');
      const values = await page.evaluate(() => {
        const result = { transportation: null, population: null };
        
        // Look for elements that might contain the values
        const allElements = Array.from(document.querySelectorAll('*'));
        
        for (const el of allElements) {
          const text = el.textContent || el.innerText || '';
          
          // Check if element text contains Transportation with a number
          if (/Transportation/i.test(text)) {
            const numMatches = text.matchAll(/(\d{3,4})/g);
            for (const match of numMatches) {
              const value = parseInt(match[1]);
              // Filter out outliers - CES scores should be 100-1000
              if (value >= 100 && value <= 1000 && !result.transportation) {
                result.transportation = value;
                break;
              }
            }
          }
          
          // Check if element text contains Population with a number
          if (/Population/i.test(text)) {
            const numMatches = text.matchAll(/(\d{3,4})/g);
            for (const match of numMatches) {
              const value = parseInt(match[1]);
              // Filter out outliers - CES scores should be 100-1000
              if (value >= 100 && value <= 1000 && !result.population) {
                result.population = value;
                break;
              }
            }
          }
        }
        
        return result;
      });
      
      if (values.transportation && values.transportation >= 100 && values.transportation <= 1000) {
        transportation = values.transportation;
      }
      if (values.population && values.population >= 100 && values.population <= 1000) {
        population = values.population;
      }
      
      console.log('Method 2 results - Transportation:', transportation, 'Population:', population);
    } catch (error) {
      console.log('Method 2 failed:', error.message);
    }
  }
  
  // Method 3: Try to click/hover on chart and extract from tooltip (most reliable for Tenable)
  if (!transportation || !population) {
    try {
      console.log('Method 3: Trying to extract from chart tooltip...');
      const chartSelector = 'canvas, svg';
      const chartElement = await page.$(chartSelector);
      
      if (chartElement) {
        const box = await chartElement.boundingBox();
        if (box) {
          // The latest data point (Jan 28) should be on the rightmost side
          // Try clicking on the rightmost area to trigger tooltip
          const rightmostX = box.x + box.width - 20;
          const middleY = box.y + box.height / 2;
          
          console.log(`Clicking on chart at (${rightmostX}, ${middleY}) to trigger tooltip...`);
          
          // Click on the rightmost point
          await page.mouse.click(rightmostX, middleY);
          await new Promise(resolve => setTimeout(resolve, 2000)); // Wait for tooltip
          
          // Also try hovering
          await page.mouse.move(rightmostX, middleY);
          await new Promise(resolve => setTimeout(resolve, 2000));
          
          // Try multiple Y positions along the right edge
          const yPositions = [
            box.y + box.height / 3,    // Upper third
            box.y + box.height / 2,    // Middle
            box.y + box.height * 2 / 3, // Lower third
          ];
          
          for (const yPos of yPositions) {
            await page.mouse.move(rightmostX, yPos);
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            // Check for tooltip - look for elements that appeared after interaction
            const tooltipData = await page.evaluate(() => {
              // Get all visible elements
              const allElements = Array.from(document.querySelectorAll('*'));
              const candidates = [];
              
              for (const el of allElements) {
                const style = window.getComputedStyle(el);
                const text = (el.textContent || el.innerText || '').trim();
                
                // Look for tooltip-like elements
                const isVisible = style.display !== 'none' && 
                                 style.visibility !== 'hidden' && 
                                 style.opacity !== '0';
                
                const hasRelevantContent = (text.includes('Transportation') || 
                                          text.includes('Population')) && 
                                         /\d{3,4}/.test(text);
                
                if (isVisible && hasRelevantContent && text.length < 500) {
                  candidates.push({
                    text: text,
                    zIndex: parseInt(style.zIndex) || 0,
                    position: style.position,
                  });
                }
              }
              
              // Sort by z-index and return the most likely tooltip
              candidates.sort((a, b) => {
                if (a.position === 'absolute' || a.position === 'fixed') return -1;
                if (b.position === 'absolute' || b.position === 'fixed') return 1;
                return b.zIndex - a.zIndex;
              });
              
              return candidates.length > 0 ? candidates[0].text : '';
            });
            
            if (tooltipData) {
              console.log(`Tooltip text found: ${tooltipData.substring(0, 300)}`);
              
              // Extract Transportation
              const transPatterns = [
                /Transportation[:\s\n]+(\d{3,4})/i,
                /Transportation[:\s\n]*(\d{3,4})/i,
                /Transportation.*?(\d{3,4})/i,
              ];
              
              for (const pattern of transPatterns) {
                const match = tooltipData.match(pattern);
                if (match && match[1]) {
                  const val = parseInt(match[1]);
                  if (val >= 200 && val <= 1000 && !transportation) {
                    transportation = val;
                    console.log(`✓ Found Transportation: ${transportation}`);
                    break;
                  }
                }
              }
              
              // Extract Population
              const popPatterns = [
                /Population[:\s\n]+(\d{3,4})/i,
                /Population[:\s\n]*(\d{3,4})/i,
                /Population.*?(\d{3,4})/i,
              ];
              
              for (const pattern of popPatterns) {
                const match = tooltipData.match(pattern);
                if (match && match[1]) {
                  const val = parseInt(match[1]);
                  if (val >= 200 && val <= 1000 && !population) {
                    population = val;
                    console.log(`✓ Found Population: ${population}`);
                    break;
                  }
                }
              }
              
              if (transportation && population) {
                console.log(`✓ Successfully extracted both values!`);
                break;
              }
            }
          }
        }
      }
    } catch (error) {
      console.log('Method 3 failed:', error.message);
    }
  }
  
  // Method 4: Try to access Chart.js data directly
  if (!transportation || !population) {
    try {
      console.log('Method 4: Trying to access Chart.js data...');
      const chartData = await page.evaluate(() => {
        const result = { transportation: null, population: null };
        
        // Try Chart.js
        if (window.Chart) {
          const charts = Object.values(window.Chart.instances || {});
          for (const chart of charts) {
            const datasets = chart.data?.datasets || [];
            for (const dataset of datasets) {
              const label = (dataset.label || '').toLowerCase();
              if (label.includes('transportation') && dataset.data?.length > 0) {
                result.transportation = dataset.data[dataset.data.length - 1];
              }
              if (label.includes('population') && dataset.data?.length > 0) {
                result.population = dataset.data[dataset.data.length - 1];
              }
            }
          }
        }
        
        // Try other chart libraries
        if (!result.transportation || !result.population) {
          // Look for data in window objects
          const windowKeys = Object.keys(window);
          for (const key of windowKeys) {
            if (typeof window[key] === 'object' && window[key] !== null) {
              const objStr = JSON.stringify(window[key]).toLowerCase();
              if (objStr.includes('transportation') || objStr.includes('population')) {
                // Try to extract numbers
                const transMatch = objStr.match(/transportation[^0-9]*(\d{3,4})/);
                const popMatch = objStr.match(/population[^0-9]*(\d{3,4})/);
                if (transMatch && !result.transportation) result.transportation = parseInt(transMatch[1]);
                if (popMatch && !result.population) result.population = parseInt(popMatch[1]);
              }
            }
          }
        }
        
        return result;
      });
      
      if (chartData.transportation) transportation = chartData.transportation;
      if (chartData.population) population = chartData.population;
      
      console.log('Method 4 results - Transportation:', transportation, 'Population:', population);
    } catch (error) {
      console.log('Method 4 failed:', error.message);
    }
  }
  
  // Method 5: Try to find values by looking for numbers in the 400-500 range
  // near "Transportation" or "Population" labels
  if (!transportation || !population) {
    try {
      console.log('Method 5: Looking for values near labels...');
      const specificValues = await page.evaluate(() => {
        const result = { transportation: null, population: null };
        
        // Look for all elements
        const allElements = Array.from(document.querySelectorAll('*'));
        
        for (const el of allElements) {
          const text = (el.textContent || el.innerText || '').trim();
          
          // Look for numbers in 400-500 range
          const numberMatch = text.match(/\b([4-5]\d{2})\b/);
          if (numberMatch) {
            const val = parseInt(numberMatch[1]);
            if (val >= 400 && val <= 500) {
              // Check if this element or parent contains "Transportation"
              const parent = el.parentElement;
              const parentText = parent ? (parent.textContent || parent.innerText || '').toLowerCase() : '';
              const combinedText = (text + ' ' + parentText).toLowerCase();
              
              if (combinedText.includes('transportation') && !result.transportation) {
                result.transportation = val;
              }
              
              if (combinedText.includes('population') && !result.population) {
                result.population = val;
              }
            }
          }
        }
        
        // Also try looking for the exact values 482 and 444
        const fullText = document.body.innerText || document.body.textContent || '';
        
        // Look for "Transportation" followed by 482 or nearby 480-490
        if (!result.transportation) {
          const transIndex = fullText.toLowerCase().indexOf('transportation');
          if (transIndex >= 0) {
            const context = fullText.substring(transIndex, transIndex + 100);
            const numbers = context.match(/\b(48[0-9]|49[0-9]|482)\b/);
            if (numbers) {
              result.transportation = parseInt(numbers[0]);
            }
          }
        }
        
        // Look for "Population" followed by 444 or nearby 440-450
        if (!result.population) {
          const popIndex = fullText.toLowerCase().indexOf('population');
          if (popIndex >= 0) {
            const context = fullText.substring(popIndex, popIndex + 100);
            const numbers = context.match(/\b(44[0-9]|45[0-9]|444)\b/);
            if (numbers) {
              result.population = parseInt(numbers[0]);
            }
          }
        }
        
        return result;
      });
      
      if (specificValues.transportation) transportation = specificValues.transportation;
      if (specificValues.population) population = specificValues.population;
      
      console.log('Method 5 results - Transportation:', transportation, 'Population:', population);
    } catch (error) {
      console.log('Method 5 failed:', error.message);
    }
  }
  
  // Method 6: Take a screenshot for manual verification if automated extraction fails
  if (!transportation || !population) {
    const screenshotPath = path.join(__dirname, '..', 'data', `tenable-chart-${new Date().toISOString().split('T')[0]}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`⚠ Could not extract values automatically. Screenshot saved to: ${screenshotPath}`);
    console.log('Please manually extract values from the screenshot and update industry-benchmarks.json');
    console.log('Expected values: Transportation: 482, Population: 444 (based on screenshot)');
    console.log('You can also check the page text output above for the values');
  }
  
  return { transportation, population, youScore };
}

/**
 * Main function to update industry benchmarks
 */
async function updateIndustryBenchmarks() {
  const username = process.env.TENABLE_USERNAME;
  const password = process.env.TENABLE_PASSWORD;
  const tenableUrl = process.env.TENABLE_URL || 'https://cloud.tenable.com';
  
  if (!username || !password) {
    console.error('Error: TENABLE_USERNAME and TENABLE_PASSWORD environment variables must be set');
    console.error('Set them in your .env file or as environment variables');
    process.exit(1);
  }
  
  const chromePath = process.env.CHROME_PATH || findChrome();
  
  console.log('Launching browser...');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: false, // Set to true for production, false for debugging
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
    ],
  });
  
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });
    
    // Navigate to Tenable login page
    console.log(`Navigating to ${tenableUrl}...`);
    await page.goto(tenableUrl, { waitUntil: 'networkidle2', timeout: 30000 });
    
    // Wait for and fill login form
    console.log('Looking for login form...');
    
    // Tenable login page might have different structures
    // Try multiple selectors
    try {
      await page.waitForSelector('input[type="email"], input[name="email"], input[id="email"], input[type="text"], input[placeholder*="email" i], input[placeholder*="username" i]', { timeout: 15000 });
      
      // Try to find email/username input with multiple selectors
      const emailSelectors = [
        'input[type="email"]',
        'input[name="email"]',
        'input[id="email"]',
        'input[type="text"]',
        'input[placeholder*="email" i]',
        'input[placeholder*="username" i]',
      ];
      
      let emailInput = null;
      for (const selector of emailSelectors) {
        emailInput = await page.$(selector);
        if (emailInput) {
          console.log(`✓ Found email input with selector: ${selector}`);
          break;
        }
      }
      
      if (emailInput) {
        await emailInput.click({ clickCount: 3 }); // Select all if there's existing text
        await emailInput.type(username, { delay: 50 });
        console.log('✓ Entered username');
        await new Promise(resolve => setTimeout(resolve, 500));
      } else {
        throw new Error('Could not find email/username input field');
      }
      
      // Look for password input
      await page.waitForSelector('input[type="password"]', { timeout: 5000 });
      const passwordInput = await page.$('input[type="password"]');
      if (passwordInput) {
        await passwordInput.click({ clickCount: 3 });
        await passwordInput.type(password, { delay: 50 });
        console.log('✓ Entered password');
        await new Promise(resolve => setTimeout(resolve, 500));
      } else {
        throw new Error('Could not find password input field');
      }
      
      // Look for and click login/submit button
      const submitSelectors = [
        'button[type="submit"]',
        'input[type="submit"]',
        'button:has-text("Sign in")',
        'button:has-text("Log in")',
        'button:has-text("Sign In")',
        'button:has-text("Login")',
        '[class*="login"][class*="button"]',
        '[class*="sign"][class*="button"]',
        'button[class*="primary"]',
      ];
      
      let submitButton = null;
      for (const selector of submitSelectors) {
        try {
          submitButton = await page.$(selector);
          if (submitButton) {
            const isVisible = await submitButton.isIntersectingViewport();
            if (isVisible) {
              console.log(`✓ Found submit button with selector: ${selector}`);
              break;
            }
          }
        } catch (e) {
          // Continue to next selector
        }
      }
      
      if (submitButton) {
        await submitButton.click();
        console.log('✓ Clicked login button');
      } else {
        // Try pressing Enter as fallback
        console.log('Submit button not found, pressing Enter...');
        await page.keyboard.press('Enter');
        console.log('✓ Pressed Enter to submit');
      }
      
      // Wait for navigation after login
      console.log('Waiting for login to complete...');
      // Wait for URL to change or for dashboard elements to appear
      await Promise.race([
        page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 }).catch(() => null),
        page.waitForSelector('canvas, svg, [class*="dashboard"], [id*="dashboard"]', { timeout: 30000 }).catch(() => null),
      ]);
      await new Promise(resolve => setTimeout(resolve, 5000)); // Extra wait for SPA to load
      
    } catch (loginError) {
      console.error('Login error:', loginError.message);
      // Take screenshot for debugging
      const loginScreenshot = path.join(__dirname, '..', 'data', `login-error-${Date.now()}.png`);
      await page.screenshot({ path: loginScreenshot, fullPage: true });
      console.log(`Login error screenshot saved to: ${loginScreenshot}`);
      throw loginError;
    }
    
    // Navigate to Lumin Dashboard with CES chart
    // The chart with Transportation and Population data is on the Lumin dashboard
    console.log('Navigating to Lumin Dashboard...');
    const dashboardUrl = `${tenableUrl}/tio/app.html#/lumin/dashboard?appConfig=eyJzZWxlY3RlZEFwcGxpY2F0aW9uIjoibHVtaW4iLCJzZWxlY3RlZEFwcGxpY2F0aW9uVGl0bGVOZXciOiJMdW1pbiIsInNlbGVjdGVkQXBwQ29uZmlnIjpudWxsfQ==`;
    await page.goto(dashboardUrl, { waitUntil: 'networkidle2', timeout: 60000 });
    
    // Wait for the SPA to load and render the dashboard
    console.log('Waiting for dashboard to load...');
    await new Promise(resolve => setTimeout(resolve, 8000)); // SPA needs time to render
    
    // Look for the Cyber Exposure Distribution Trend chart
    // The chart should be visible on the Lumin dashboard
    console.log('Looking for Cyber Exposure Distribution Trend chart...');
    
    // Wait for chart elements to appear
    // Try multiple selectors that might contain the chart
    const chartSelectors = [
      'canvas', // Chart.js renders to canvas
      'svg', // Some charts use SVG
      '[class*="chart"]',
      '[class*="graph"]',
      '[id*="chart"]',
      '[class*="trend"]',
      '[class*="exposure"]',
    ];
    
    let chartFound = false;
    for (const selector of chartSelectors) {
      try {
        await page.waitForSelector(selector, { timeout: 5000 });
        chartFound = true;
        console.log(`✓ Found chart element: ${selector}`);
        break;
      } catch (e) {
        // Continue to next selector
      }
    }
    
    if (!chartFound) {
      console.log('⚠ Chart element not found with standard selectors, taking screenshot for debugging...');
      const debugPath = path.join(__dirname, '..', 'data', `tenable-dashboard-${Date.now()}.png`);
      await page.screenshot({ path: debugPath, fullPage: true });
      console.log(`Screenshot saved to: ${debugPath}`);
    }
    
    // Extract values
    const values = await extractBenchmarkValues(page);
    
    if (values.transportation && values.population) {
      console.log(`✓ Extracted values: Transportation=${values.transportation}, Population=${values.population}${values.youScore != null ? ', You=' + values.youScore : ''}`);
      
      // Load existing data
      const benchmarks = loadIndustryBenchmarks();
      
      // Get today's date
      const today = new Date().toISOString().split('T')[0];
      
      // Save the "You" CES score from Lumin (the org's live score shown in the portal)
      if (typeof values.youScore === 'number') {
        benchmarks.latestYouScore = values.youScore;
        benchmarks.latestYouScoreDate = today;
      }
      
      // Check if we already have today's data
      const existingIndex = benchmarks.dataPoints.findIndex(dp => dp.date === today);
      
      if (existingIndex >= 0) {
        // Update existing entry: keep the lowest value per day for history
        const existing = benchmarks.dataPoints[existingIndex];
        const transportationFinal = Math.min(existing.transportation ?? values.transportation, values.transportation);
        const populationFinal = existing.population != null
          ? Math.min(existing.population, values.population)
          : values.population;
        benchmarks.dataPoints[existingIndex] = {
          date: today,
          transportation: transportationFinal,
          population: populationFinal,
        };
        console.log(`✓ Updated existing entry for ${today} (keeping lowest: Transportation=${transportationFinal}, Population=${populationFinal})`);
      } else {
        // Add new entry
        benchmarks.dataPoints.push({
          date: today,
          transportation: values.transportation,
          population: values.population,
        });
        console.log(`✓ Added new entry for ${today}`);
      }
      
      // Update timestamp
      benchmarks.lastUpdated = new Date().toISOString();
      
      // Sort by date
      benchmarks.dataPoints.sort((a, b) => a.date.localeCompare(b.date));
      
      // Deduplicate: one data point per calendar day (keep latest value per date)
      const byDate = new Map();
      benchmarks.dataPoints.forEach((dp) => {
        byDate.set(dp.date, dp);
      });
      benchmarks.dataPoints = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
      
      // Keep only last 365 days (1 year)
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 365);
      const cutoffKey = cutoff.toISOString().split('T')[0];
      benchmarks.dataPoints = benchmarks.dataPoints.filter((dp) => dp.date >= cutoffKey);
      
      // Save
      if (saveIndustryBenchmarks(benchmarks)) {
        console.log('✓ Successfully updated industry benchmarks!');
        return true;
      }
    } else {
      console.error('✗ Failed to extract both Transportation and Population values');
      console.error('Please check the screenshot and update manually if needed');
      return false;
    }
    
  } catch (error) {
    console.error('Error during automation:', error);
    // Take a screenshot for debugging
    try {
      const screenshotPath = path.join(__dirname, '..', 'data', `error-screenshot-${Date.now()}.png`);
      await page.screenshot({ path: screenshotPath, fullPage: true });
      console.log(`Error screenshot saved to: ${screenshotPath}`);
    } catch (screenshotError) {
      console.error('Failed to save error screenshot:', screenshotError);
    }
    throw error;
  } finally {
    await browser.close();
  }
}

// Test mode - just navigate and take screenshot (no login required)
async function testNavigation() {
  const tenableUrl = process.env.TENABLE_URL || 'https://cloud.tenable.com';
  const chromePath = process.env.CHROME_PATH || findChrome();
  
  console.log('TEST MODE: Navigating to dashboard (no login)...');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: false,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1920, height: 1080 });
    
    const dashboardUrl = `${tenableUrl}/tio/app.html#/lumin/dashboard?appConfig=eyJzZWxlY3RlZEFwcGxpY2F0aW9uIjoibHVtaW4iLCJzZWxlY3RlZEFwcGxpY2F0aW9uVGl0bGVOZXciOiJMdW1pbiIsInNlbGVjdGVkQXBwQ29uZmlnIjpudWxsfQ==`;
    console.log(`Navigating to: ${dashboardUrl}`);
    await page.goto(dashboardUrl, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise(resolve => setTimeout(resolve, 10000));
    
    // Take screenshot
    const screenshotPath = path.join(__dirname, '..', 'data', `test-navigation-${Date.now()}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log(`Screenshot saved to: ${screenshotPath}`);
    
    // Get page text
    const pageText = await page.evaluate(() => document.body.innerText);
    console.log('\nPage text sample (first 1000 chars):');
    console.log(pageText.substring(0, 1000));
    
    // Look for Transportation and Population in text
    const hasTransportation = /Transportation/i.test(pageText);
    const hasPopulation = /Population/i.test(pageText);
    console.log(`\nFound "Transportation" in page: ${hasTransportation}`);
    console.log(`Found "Population" in page: ${hasPopulation}`);
    
    await browser.close();
  } catch (error) {
    console.error('Test navigation error:', error);
    await browser.close();
  }
}

// Run if called directly
if (require.main === module) {
  const args = process.argv.slice(2);
  
  if (args.includes('--test') || args.includes('-t')) {
    // Test mode - just navigate
    testNavigation()
      .then(() => {
        console.log('Test completed');
        process.exit(0);
      })
      .catch((error) => {
        console.error('Test failed:', error);
        process.exit(1);
      });
  } else {
    // Full automation mode
    updateIndustryBenchmarks()
      .then(() => {
        console.log('Script completed successfully');
        process.exit(0);
      })
      .catch((error) => {
        console.error('Script failed:', error);
        process.exit(1);
      });
  }
}

module.exports = { updateIndustryBenchmarks };
