import { NextRequest, NextResponse } from 'next/server'
import * as cheerio from 'cheerio'

interface LinkItem {
  url: string
  title: string
  isSelected: boolean
  confidence: number
}

function isDocumentationLink(url: string, baseUrl: string): number {
  try {
    const urlObj = new URL(url)
    const baseObj = new URL(baseUrl)
    
    // Must be same domain
    if (urlObj.hostname !== baseObj.hostname) {
      return 0.1
    }
    
    let confidence = 0.5 // Base confidence for same domain
    
    // Check for documentation-related keywords in path
    const docKeywords = [
      'docs', 'documentation', 'guide', 'guides', 'tutorial', 'tutorials',
      'api', 'reference', 'manual', 'help', 'support', 'learn', 'getting-started',
      'introduction', 'overview', 'concepts', 'examples', 'samples'
    ]
    
    const path = urlObj.pathname.toLowerCase()
    const hasDocKeyword = docKeywords.some(keyword => path.includes(keyword))
    
    if (hasDocKeyword) {
      confidence += 0.3
    }
    
    // Check for common documentation file extensions
    const docExtensions = ['.md', '.markdown', '.txt', '.html', '.htm']
    const hasDocExtension = docExtensions.some(ext => path.endsWith(ext))
    
    if (hasDocExtension) {
      confidence += 0.1
    }
    
    // Penalize non-content pages
    const nonContentPatterns = [
      '/search', '/login', '/signup', '/register', '/account', '/profile',
      '/settings', '/admin', '/dashboard', '/cart', '/checkout', '/contact',
      '/about', '/blog', '/news', '/privacy', '/terms', '/legal'
    ]
    
    const hasNonContentPattern = nonContentPatterns.some(pattern => path.includes(pattern))
    
    if (hasNonContentPattern) {
      confidence -= 0.3
    }
    
    // Boost confidence for URLs that look like versioned documentation
    const versionPattern = /\/v\d+\/|\/version\/|\/\d+\.\d+\//
    if (versionPattern.test(path)) {
      confidence += 0.2
    }
    
    // Boost confidence for URLs that look like they contain language references
    const langPattern = /\/(js|javascript|python|java|cpp|c\+\+|go|rust|php|ruby|swift|kotlin|typescript)\/|\/(en|es|fr|de|it|pt|ru|ja|ko|zh)\//
    if (langPattern.test(path)) {
      confidence += 0.1
    }
    
    return Math.max(0, Math.min(1, confidence))
  } catch (error) {
    return 0.1
  }
}

function resolveUrl(url: string, baseUrl: string): string {
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url
    }
    
    const baseObj = new URL(baseUrl)
    if (url.startsWith('/')) {
      return baseObj.origin + url
    }
    
    // Handle relative URLs
    const basePath = baseObj.pathname.split('/').slice(0, -1).join('/')
    return baseObj.origin + basePath + '/' + url
  } catch (error) {
    return url
  }
}

export async function POST(request: NextRequest) {
  try {
    const { url } = await request.json()
    
    if (!url) {
      return NextResponse.json({ error: 'URL is required' }, { status: 400 })
    }
    
    // Fetch the HTML content
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      }
    })
    
    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to fetch URL' }, { status: 400 })
    }
    
    const html = await response.text()
    const $ = cheerio.load(html)
    
    // Extract all links
    const links: LinkItem[] = []
    
    $('a[href]').each((_, element) => {
      const href = $(element).attr('href')
      const title = $(element).text().trim() || href
      
      if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
        const resolvedUrl = resolveUrl(href, url)
        const confidence = isDocumentationLink(resolvedUrl, url)
        
        // Only include links with reasonable confidence
        if (confidence > 0.2) {
          links.push({
            url: resolvedUrl,
            title: title || resolvedUrl,
            isSelected: confidence > 0.6, // Auto-select high confidence links
            confidence
          })
        }
      }
    })
    
    // Remove duplicates
    const uniqueLinks = links.filter((link, index, self) => 
      index === self.findIndex(l => l.url === link.url)
    )
    
    // Sort by confidence
    uniqueLinks.sort((a, b) => b.confidence - a.confidence)
    
    // Limit to reasonable number of links
    const limitedLinks = uniqueLinks.slice(0, 100)
    
    return NextResponse.json({ links: limitedLinks })
  } catch (error) {
    console.error('Error extracting links:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}