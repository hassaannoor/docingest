'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { Loader2, Link, Copy, Download, ExternalLink } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

interface LinkItem {
  url: string
  title: string
  isSelected: boolean
  confidence: number
}

export default function Home() {
  const [url, setUrl] = useState('')
  const [links, setLinks] = useState<LinkItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [markdown, setMarkdown] = useState('')
  const [step, setStep] = useState<'input' | 'selection' | 'result'>('input')
  const { toast } = useToast()

  const extractLinks = async () => {
    if (!url.trim()) return

    setIsLoading(true)
    try {
      const response = await fetch('/api/extract-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      })

      if (!response.ok) throw new Error('Failed to extract links')

      const data = await response.json()
      setLinks(data.links)
      setStep('selection')
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to extract links from the URL',
        variant: 'destructive'
      })
    } finally {
      setIsLoading(false)
    }
  }

  const processSelectedLinks = async () => {
    const selectedLinks = links.filter(link => link.isSelected)
    if (selectedLinks.length === 0) {
      toast({
        title: 'No links selected',
        description: 'Please select at least one link to process',
        variant: 'destructive'
      })
      return
    }

    setIsProcessing(true)
    try {
      const response = await fetch('/api/process-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          baseUrl: url,
          links: selectedLinks.map(link => link.url)
        })
      })

      if (!response.ok) throw new Error('Failed to process links')

      const data = await response.json()
      setMarkdown(data.markdown)
      setStep('result')
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to process selected links',
        variant: 'destructive'
      })
    } finally {
      setIsProcessing(false)
    }
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(markdown)
      toast({
        title: 'Copied!',
        description: 'Markdown copied to clipboard'
      })
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to copy to clipboard',
        variant: 'destructive'
      })
    }
  }

  const downloadMarkdown = () => {
    const blob = new Blob([markdown], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'documentation.md'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const toggleLinkSelection = (index: number) => {
    setLinks(prev => prev.map((link, i) => 
      i === index ? { ...link, isSelected: !link.isSelected } : link
    ))
  }

  const selectAllLinks = () => {
    setLinks(prev => prev.map(link => ({ ...link, isSelected: true })))
  }

  const deselectAllLinks = () => {
    setLinks(prev => prev.map(link => ({ ...link, isSelected: false })))
  }

  const reset = () => {
    setUrl('')
    setLinks([])
    setMarkdown('')
    setStep('input')
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold mb-2">DocIngest</h1>
          <p className="text-muted-foreground text-lg">
            Convert documentation into LLM-friendly markdown
          </p>
        </div>

        {step === 'input' && (
          <Card>
            <CardHeader>
              <CardTitle>Enter Documentation URL</CardTitle>
              <CardDescription>
                Provide the URL of the documentation you want to convert to markdown
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  placeholder="https://example.com/docs"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && extractLinks()}
                />
                <Button 
                  onClick={extractLinks} 
                  disabled={isLoading || !url.trim()}
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Link className="h-4 w-4 mr-2" />
                  )}
                  Extract Links
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 'selection' && (
          <Card>
            <CardHeader>
              <CardTitle>Select Documentation Links</CardTitle>
              <CardDescription>
                Found {links.length} links. Select which ones to include in the markdown output.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2 mb-4">
                <Button variant="outline" size="sm" onClick={selectAllLinks}>
                  Select All
                </Button>
                <Button variant="outline" size="sm" onClick={deselectAllLinks}>
                  Deselect All
                </Button>
                <Badge variant="secondary" className="ml-auto">
                  {links.filter(l => l.isSelected).length} selected
                </Badge>
              </div>
              
              <div className="max-h-96 overflow-y-auto space-y-2 border rounded-lg p-4">
                {links.map((link, index) => (
                  <div key={index} className="flex items-start gap-3 p-2 rounded hover:bg-muted/50">
                    <Checkbox
                      id={`link-${index}`}
                      checked={link.isSelected}
                      onCheckedChange={() => toggleLinkSelection(index)}
                    />
                    <div className="flex-1 min-w-0">
                      <label htmlFor={`link-${index}`} className="cursor-pointer">
                        <div className="font-medium text-sm truncate">{link.title}</div>
                        <div className="text-xs text-muted-foreground truncate">{link.url}</div>
                      </label>
                    </div>
                    <Badge variant={link.confidence > 0.7 ? 'default' : 'secondary'} className="text-xs">
                      {Math.round(link.confidence * 100)}%
                    </Badge>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <Button variant="outline" onClick={reset}>
                  Back
                </Button>
                <Button 
                  onClick={processSelectedLinks} 
                  disabled={isProcessing || links.filter(l => l.isSelected).length === 0}
                  className="ml-auto"
                >
                  {isProcessing ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Download className="h-4 w-4 mr-2" />
                  )}
                  Generate Markdown
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 'result' && (
          <Card>
            <CardHeader>
              <CardTitle>Documentation Markdown</CardTitle>
              <CardDescription>
                Your documentation has been converted to LLM-friendly markdown
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep('selection')}>
                  Back to Selection
                </Button>
                <Button variant="outline" onClick={reset}>
                  Start Over
                </Button>
                <Button onClick={copyToClipboard} className="ml-auto">
                  <Copy className="h-4 w-4 mr-2" />
                  Copy to Clipboard
                </Button>
                <Button onClick={downloadMarkdown}>
                  <Download className="h-4 w-4 mr-2" />
                  Download
                </Button>
              </div>
              
              <Separator />
              
              <Textarea
                value={markdown}
                readOnly
                className="min-h-96 font-mono text-sm"
                placeholder="Generated markdown will appear here..."
              />
              
              <div className="text-sm text-muted-foreground">
                {markdown.split('\n').length} lines • {markdown.length} characters
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}