import { NextRequest, NextResponse } from 'next/server'
import * as cheerio from 'cheerio'
import TurndownService from 'turndown'

interface ProcessRequest {
  baseUrl: string
  links: string[]
}

function extractMainContent(html: string, url: string): string {
  const $ = cheerio.load(html)
  
  // Remove common non-content elements
  const selectorsToRemove = [
    'nav', 'header', 'footer', 'aside', '.sidebar', '.navigation', 
    '.menu', '.nav', '.navbar', '.breadcrumb', '.pagination',
    '.comments', '.social', '.share', '.ads', '.advertisement',
    '.widget', '.sidebar', '.toc', '.table-of-contents',
    'script', 'style', 'noscript', 'iframe', 'object', 'embed'
  ]
  
  selectorsToRemove.forEach(selector => {
    $(selector).remove()
  })
  
  // Try to find main content area
  let mainContent = ''
  
  // Look for common main content selectors
  const mainSelectors = [
    'main', 'article', '[role="main"]', '.main', '.content', 
    '.documentation', '.docs', '.markdown-body', '.content-area',
    '#main', '#content', '#documentation', '#docs'
  ]
  
  for (const selector of mainSelectors) {
    const element = $(selector).first()
    if (element.length > 0) {
      mainContent = element.html() || ''
      break
    }
  }
  
  // If no main content found, try to get the largest text block
  if (!mainContent) {
    const allElements = $('*').not('script, style, noscript, nav, header, footer, aside')
    let maxContent = ''
    let maxLength = 0
    
    allElements.each((_, element) => {
      const text = $(element).text()
      if (text.length > maxLength) {
        maxLength = text.length
        maxContent = $(element).html() || ''
      }
    })
    
    mainContent = maxContent
  }
  
  // If still no content, use body content
  if (!mainContent) {
    mainContent = $('body').html() || ''
  }
  
  return mainContent
}

function cleanHtml(html: string): string {
  const $ = cheerio.load(html)
  
  // Remove empty elements
  $('*').each((_, element) => {
    const $el = $(element)
    if ($el.text().trim() === '' && $el.children().length === 0) {
      $el.remove()
    }
  })
  
  // Clean up common documentation elements
  $('[href^="#"]').remove() // Remove anchor links
  $('.edit-page, .edit-this-page, .github-edit').remove() // Remove edit links
  $('.page-meta, .page-info, .meta').remove() // Remove metadata
  
  return $.html()
}

function convertToMarkdown(html: string): string {
  const turndownService = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**'
  })
  
  // Custom rules for better markdown conversion
  turndownService.addRule('strikethrough', {
    filter: ['del', 's', 'strike'],
    replacement: content => `~~${content}~~`
  })
  
  turndownService.addRule('codeBlock', {
    filter: function(node) {
      return (
        node.nodeName === 'PRE' &&
        node.firstChild &&
        node.firstChild.nodeName === 'CODE'
      )
    },
    replacement: function(content, node) {
      const codeNode = node.firstChild as HTMLElement
      const language = codeNode.getAttribute('class')?.replace('language-', '') || ''
      return '\n\n```' + language + '\n' + content + '\n```\n\n'
    }
  })
  
  turndownService.addRule('inlineCode', {
    filter: function(node) {
      const hasSiblings = node.previousSibling || node.nextSibling
      const isCodeBlock = node.parentNode?.nodeName === 'PRE' && !hasSiblings
      return node.nodeName === 'CODE' && !isCodeBlock
    },
    replacement: function(content) {
      return '`' + content + '`'
    }
  })
  
  turndownService.addRule('table', {
    filter: 'table',
    replacement: function(content) {
      return '\n\n' + content + '\n\n'
    }
  })
  
  return turndownService.turndown(html)
}

async function scrapeAndConvert(url: string): Promise<string> {
  try {
    // Fetch the HTML content
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      }
    })
    
    if (!response.ok) {
      console.warn(`Failed to fetch ${url}: ${response.status}`)
      return `<!-- Failed to fetch ${url}: ${response.status} -->\n\n`
    }
    
    const html = await response.text()
    
    // Extract main content
    const mainContent = extractMainContent(html, url)
    
    // Clean the HTML
    const cleanedHtml = cleanHtml(mainContent)
    
    // Convert to markdown
    const markdown = convertToMarkdown(cleanedHtml)
    
    // Add URL as a header
    const urlObj = new URL(url)
    const title = urlObj.pathname.split('/').filter(Boolean).pop() || urlObj.pathname
    const header = `# ${title}\n\n*Source: ${url}*\n\n`
    
    return header + markdown
  } catch (error) {
    console.error(`Error scraping ${url}:`, error)
    return `<!-- Error scraping ${url}: ${error} -->\n\n`
  }
}

export async function POST(request: NextRequest) {
  try {
    const { baseUrl, links }: ProcessRequest = await request.json()
    
    if (!baseUrl || !links || !Array.isArray(links)) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
    }
    
    if (links.length === 0) {
      return NextResponse.json({ error: 'No links to process' }, { status: 400 })
    }
    
    // Process links in batches to avoid overwhelming the server
    const batchSize = 5
    const allMarkdown: string[] = []
    
    for (let i = 0; i < links.length; i += batchSize) {
      const batch = links.slice(i, i + batchSize)
      const batchPromises = batch.map(link => scrapeAndConvert(link))
      const batchResults = await Promise.all(batchPromises)
      allMarkdown.push(...batchResults)
    }
    
    // Combine all markdown with separators
    const separator = '\n\n---\n\n'
    const combinedMarkdown = allMarkdown.join(separator)
    
    // Add overall header
    const baseObj = new URL(baseUrl)
    const finalMarkdown = `# Documentation Export\n\n*Base URL: ${baseUrl}*\n*Generated: ${new Date().toISOString()}*\n*Pages: ${links.length}*\n\n${separator}${combinedMarkdown}`
    
    return NextResponse.json({ markdown: finalMarkdown })
  } catch (error) {
    console.error('Error processing links:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}