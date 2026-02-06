/**
 * PDF Generator Service
 * 
 * Uses Puppeteer to capture screenshots of dashboard pages and embeds them
 * into a 2-page landscape PDF. This approach preserves the exact visual layout.
 */

const puppeteer = require('puppeteer-core');
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');
const path = require('path');
const fs = require('fs');

// Common Chrome installation paths on Windows
const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
  // Edge as fallback (Chromium-based)
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

/**
 * Find Chrome/Edge executable on the system
 */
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
 * Generate a 2-page PDF from the Dashboard and DetailedView pages
 * Uses screenshot capture to preserve exact layout
 * 
 * @param {string} baseUrl - The base URL of the running frontend (e.g., 'http://localhost:5173')
 * @returns {Promise<Buffer>} - The PDF as a Buffer
 */
async function generateCombinedPDF(baseUrl = 'http://localhost:5173') {
  const chromePath = process.env.CHROME_PATH || findChrome();
  
  console.log('Launching browser for combined PDF...');
  console.log(`Using frontend URL: ${baseUrl}`);
  
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
    ],
  });

  // Minimal CSS to hide only interactive buttons
  const hideButtonsCSS = `
    .back-btn,
    .edit-button,
    .modal-overlay,
    .btn-primary,
    .btn-secondary,
    button[type="submit"],
    .form-actions,
    .dashboard-footer,
    .edit-data-btn,
    .view-details-btn {
      display: none !important;
      visibility: hidden !important;
    }
  `;

  try {
    // Landscape A4 dimensions in pixels at 96 DPI
    // A4 landscape: 297mm x 210mm = approx 1122 x 794 px at 96 DPI
    // Using 1400 x 990 for higher quality (similar aspect ratio)
    const viewportWidth = 1400;
    const viewportHeight = 990;
    
    // Define routes with their selectors
    // Add ?print=true to disable chart animations for PDF capture
    const routes = [
      { path: '/?print=true', selector: '.dashboard-grid', name: 'Dashboard' },
      { path: '/details?print=true', selector: '.detailed-view', name: 'Detailed View' },
    ];
    
    const screenshots = [];
    
    for (const route of routes) {
      const page = await browser.newPage();
      
      // Set viewport to landscape proportions
      await page.setViewport({ 
        width: viewportWidth, 
        height: viewportHeight, 
        deviceScaleFactor: 2 // Higher quality
      });
      
      console.log(`Capturing ${route.name} (${route.path})...`);
      
      try {
        // Navigate to the page
        await page.goto(`${baseUrl}${route.path}`, { 
          waitUntil: 'networkidle0',
          timeout: 60000,
        });
        
        // Wait for the main content selector
        try {
          console.log(`  Waiting for selector: ${route.selector}`);
          await page.waitForSelector(route.selector, { timeout: 15000 });
          console.log(`  Found selector: ${route.selector}`);
        } catch (e) {
          console.log(`  Selector ${route.selector} not found, continuing anyway...`);
        }
        
        // Wait for content to fully render
        const waitTime = route.path.startsWith('/details') ? 6000 : 4000;
        console.log(`  Waiting ${waitTime}ms for content to stabilize...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        
        // For detailed view, wait for specific content to load
        if (route.path.startsWith('/details')) {
          try {
            console.log('  Waiting for detailed page content...');
            
            // Debug: Log page content
            const pageTitle = await page.title();
            console.log(`  Page title: ${pageTitle}`);
            
            // Check what's on the page
            const bodyHTML = await page.evaluate(() => document.body.innerHTML.substring(0, 500));
            console.log(`  Body preview: ${bodyHTML.substring(0, 200)}...`);
            
            // Wait for main content container
            await page.waitForSelector('.detailed-view', { timeout: 15000 });
            console.log('  Found .detailed-view');
            
            await page.waitForSelector('.detailed-content', { timeout: 15000 });
            console.log('  Found .detailed-content');
            
            // Wait for sections to render
            await page.waitForSelector('.detail-section', { timeout: 10000 });
            console.log('  Found .detail-section');
            
            await page.waitForSelector('.section-title', { timeout: 5000 });
            console.log('  Found .section-title');
            
            // Wait for loading indicators to disappear
            await page.waitForFunction(
              () => !document.querySelector('.loading-indicator'),
              { timeout: 20000 }
            );
            console.log('  Loading indicators gone, waiting for charts...');
            
            // Wait for chart canvas to be present
            await page.waitForSelector('canvas', { timeout: 10000 });
            console.log('  Chart canvas found');
            
            // Force Chart.js to complete animations immediately
            console.log('  Forcing Chart.js to complete animations...');
            await page.evaluate(() => {
              // Disable animations globally for Chart.js
              if (window.Chart) {
                window.Chart.defaults.animation = false;
                window.Chart.defaults.animations = { colors: false, x: false };
                window.Chart.defaults.transitions = { active: { animation: { duration: 0 } } };
              }
              
              // Find all Chart.js instances and force them to render without animation
              const canvases = document.querySelectorAll('canvas');
              canvases.forEach(canvas => {
                const chart = window.Chart?.getChart?.(canvas);
                if (chart) {
                  // Stop any running animations
                  chart.stop();
                  // Force immediate render
                  chart.options.animation = false;
                  chart.update('none'); // 'none' mode skips animations
                }
              });
            });
            
            // Wait for the chart to re-render without animations
            console.log('  Waiting for chart to stabilize after disabling animations...');
            await new Promise(resolve => setTimeout(resolve, 3000));
          } catch (e) {
            console.log('  Detail sections wait error:', e.message);
            // Log what selectors exist on page
            const selectors = await page.evaluate(() => {
              return {
                hasDetailedView: !!document.querySelector('.detailed-view'),
                hasDetailedContent: !!document.querySelector('.detailed-content'),
                hasDetailSection: !!document.querySelector('.detail-section'),
                hasSectionTitle: !!document.querySelector('.section-title'),
                bodyClasses: document.body.className,
                rootHTML: document.getElementById('root')?.innerHTML.substring(0, 300) || 'no root'
              };
            });
            console.log('  Page state:', JSON.stringify(selectors, null, 2));
            // Take a longer wait anyway
            await new Promise(resolve => setTimeout(resolve, 5000));
          }
        }
        
        // Inject CSS to hide buttons
        await page.addStyleTag({ content: hideButtonsCSS });
        await new Promise(resolve => setTimeout(resolve, 300));
        
        // Always save debug screenshots for now to diagnose the issue
        const debugPath = path.join(__dirname, '..', 'data', `debug-${route.name.replace(' ', '-').toLowerCase()}.png`);
        await page.screenshot({ path: debugPath, fullPage: true });
        console.log(`  DEBUG: Saved full screenshot to ${debugPath}`);
        
        // Take screenshot of the viewport (not full page - just what fits)
        console.log(`  Taking screenshot of ${route.name}...`);
        const screenshot = await page.screenshot({
          type: 'png',
          clip: {
            x: 0,
            y: 0,
            width: viewportWidth,
            height: viewportHeight
          }
        });
        
        screenshots.push(screenshot);
        console.log(`  Captured ${route.name} (${screenshot.length} bytes)`);
        
      } catch (navError) {
        console.error(`  Navigation error for ${route.path}:`, navError.message);
        // Take screenshot anyway
        const screenshot = await page.screenshot({
          type: 'png',
          clip: { x: 0, y: 0, width: viewportWidth, height: viewportHeight }
        });
        screenshots.push(screenshot);
      }
      
      await page.close();
    }
    
    await browser.close();
    
    // Create PDF with embedded screenshots
    console.log('Creating PDF from screenshots...');
    const pdfDoc = await PDFDocument.create();
    
    // Embed font for footer text
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    
    // A4 landscape dimensions in points (1 point = 1/72 inch)
    // A4: 210mm x 297mm = 595.28 x 841.89 points
    // Landscape: 841.89 x 595.28 points
    const pageWidth = 841.89;
    const pageHeight = 595.28;
    
    // Generate timestamp for footer
    const now = new Date();
    const formattedDate = now.toLocaleDateString('en-US', { 
      month: 'long', 
      day: 'numeric',
      year: 'numeric' 
    });
    const formattedTime = now.toLocaleTimeString('en-GB', { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
    const footerText = `Company confidential - printed at ${formattedDate}, ${formattedTime}`;
    
    for (let i = 0; i < screenshots.length; i++) {
      const screenshot = screenshots[i];
      
      // Embed the PNG image
      const image = await pdfDoc.embedPng(screenshot);
      
      // Calculate scaling to fit the page while maintaining aspect ratio
      const imgWidth = image.width;
      const imgHeight = image.height;
      
      // Scale to fit within page bounds with margin (leaving room for footer)
      const margin = 10;
      const footerHeight = 20;
      const availableWidth = pageWidth - (margin * 2);
      const availableHeight = pageHeight - (margin * 2) - footerHeight;
      
      const widthScale = availableWidth / imgWidth;
      const heightScale = availableHeight / imgHeight;
      const scale = Math.min(widthScale, heightScale);
      
      const scaledWidth = imgWidth * scale;
      const scaledHeight = imgHeight * scale;
      
      // Center the image horizontally, position above footer
      const x = (pageWidth - scaledWidth) / 2;
      const y = footerHeight + margin + (availableHeight - scaledHeight) / 2;
      
      // Add a page and draw the image
      const page = pdfDoc.addPage([pageWidth, pageHeight]);
      page.drawImage(image, {
        x: x,
        y: y,
        width: scaledWidth,
        height: scaledHeight,
      });
      
      // Draw footer text centered at bottom
      const fontSize = 9;
      const textWidth = font.widthOfTextAtSize(footerText, fontSize);
      const textX = (pageWidth - textWidth) / 2;
      const textY = 10;
      
      page.drawText(footerText, {
        x: textX,
        y: textY,
        size: fontSize,
        font: font,
        color: rgb(0.4, 0.4, 0.4), // Gray color
      });
      
      console.log(`  Added page ${i + 1}: ${routes[i].name}`);
    }
    
    const pdfBytes = await pdfDoc.save();
    console.log(`PDF generation complete - ${pdfDoc.getPageCount()} pages, ${pdfBytes.length} bytes`);
    
    return Buffer.from(pdfBytes);
    
  } catch (error) {
    console.error('PDF generation error:', error);
    await browser.close();
    throw error;
  }
}

/**
 * Legacy function for backward compatibility
 */
async function generateDashboardPDF(baseUrl = 'http://localhost:5173') {
  return generateCombinedPDF(baseUrl);
}

module.exports = {
  generateDashboardPDF,
  generateCombinedPDF,
  findChrome,
};
