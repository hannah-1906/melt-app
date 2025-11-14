/**
 * BlossomDebugger Component
 * 
 * Add this to your app to test Blossom uploads interactively.
 * 
 * Usage:
 * import BlossomDebugger from '@/components/BlossomDebugger';
 * 
 * Then add <BlossomDebugger /> to any page
 */

import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getKeysFromStorage, uploadToBlossom, BLOSSOM_SERVERS } from '@/lib/nostr';
import type { BlossomUploadResult } from '@/lib/nostr';
import { AlertCircle, CheckCircle2, Loader2, Upload, ExternalLink } from 'lucide-react';

interface ServerStatus {
  url: string;
  status: 'checking' | 'online' | 'offline';
  latency?: number;
}

export default function BlossomDebugger() {
  const [serverStatuses, setServerStatuses] = useState<ServerStatus[]>([]);
  const [uploadResult, setUploadResult] = useState<BlossomUploadResult | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [testLogs, setTestLogs] = useState<string[]>([]);

  const addLog = (message: string) => {
    setTestLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${message}`]);
  };

  const checkServerHealth = async () => {
    addLog('Starting server health checks...');
    
    const statuses: ServerStatus[] = BLOSSOM_SERVERS.map(url => ({
      url,
      status: 'checking' as const,
    }));
    
    setServerStatuses(statuses);

    const results = await Promise.all(
      BLOSSOM_SERVERS.map(async (url, index) => {
        try {
          const start = Date.now();
          const response = await fetch(url, { 
            method: 'HEAD',
            signal: AbortSignal.timeout(5000)
          });
          const latency = Date.now() - start;
          
          const isHealthy = response.ok || response.status === 404;
          addLog(`${url}: ${isHealthy ? '✅ Online' : '❌ Offline'} (${latency}ms)`);
          
          return {
            url,
            status: isHealthy ? 'online' as const : 'offline' as const,
            latency: isHealthy ? latency : undefined,
          };
        } catch (error) {
          addLog(`${url}: ❌ Unreachable - ${error}`);
          return {
            url,
            status: 'offline' as const,
          };
        }
      })
    );

    setServerStatuses(results);
    addLog(`Health check complete: ${results.filter(r => r.status === 'online').length}/${results.length} online`);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const userKeys = getKeysFromStorage();
    if (!userKeys) {
      setUploadError('No NOSTR keys found. Set up your identity first.');
      addLog('❌ No user keys found');
      return;
    }

    setIsUploading(true);
    setUploadError(null);
    setUploadResult(null);
    addLog(`Starting upload: ${file.name} (${file.size} bytes)`);

    try {
      addLog('Calculating SHA-256...');
      const result = await uploadToBlossom(file, userKeys);
      
      setUploadResult(result);
      addLog(`✅ Upload successful!`);
      addLog(`Primary URL: ${result.url}`);
      addLog(`Mirrors: ${result.mirrors.length}`);
      
      // Test if URLs are accessible
      addLog('Testing URL accessibility...');
      const primaryTest = await fetch(result.url, { method: 'HEAD' });
      addLog(`Primary URL: ${primaryTest.ok ? '✅ Accessible' : '❌ Not accessible'}`);
      
      for (const mirror of result.mirrors) {
        try {
          const mirrorTest = await fetch(mirror, { method: 'HEAD' });
          addLog(`Mirror ${mirror}: ${mirrorTest.ok ? '✅' : '❌'}`);
        } catch (error) {
          addLog(`Mirror ${mirror}: ❌ Error`);
        }
      }
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      setUploadError(errorMessage);
      addLog(`❌ Upload failed: ${errorMessage}`);
    } finally {
      setIsUploading(false);
    }
  };

  const checkBrowserCapabilities = () => {
    addLog('=== Browser Capabilities ===');
    addLog(`crypto.subtle: ${crypto.subtle ? '✅ Available' : '❌ Missing'}`);
    addLog(`fetch: ${typeof fetch !== 'undefined' ? '✅ Available' : '❌ Missing'}`);
    addLog(`Protocol: ${window.location.protocol}`);
    addLog(`User Agent: ${navigator.userAgent.slice(0, 50)}...`);
    
    const userKeys = getKeysFromStorage();
    addLog(`NOSTR Keys: ${userKeys ? '✅ Present' : '❌ Missing'}`);
    
    if (!crypto.subtle) {
      addLog('⚠️  crypto.subtle requires HTTPS or localhost!');
    }
  };

  return (
    <Card className="p-6 max-w-4xl mx-auto">
      <h2 className="text-2xl font-bold mb-4">🌸 Blossom Upload Debugger</h2>
      
      <Tabs defaultValue="upload" className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="upload">Upload Test</TabsTrigger>
          <TabsTrigger value="servers">Servers</TabsTrigger>
          <TabsTrigger value="logs">Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="upload" className="space-y-4">
          <div className="space-y-2">
            <h3 className="font-semibold">Test Image Upload</h3>
            <div className="flex gap-2">
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                disabled={isUploading}
                className="flex-1"
              />
              <Button
                onClick={checkBrowserCapabilities}
                variant="outline"
                size="sm"
              >
                Check Browser
              </Button>
            </div>
          </div>

          {isUploading && (
            <Alert>
              <Loader2 className="h-4 w-4 animate-spin" />
              <AlertDescription>
                Uploading... This may take a minute.
              </AlertDescription>
            </Alert>
          )}

          {uploadError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{uploadError}</AlertDescription>
            </Alert>
          )}

          {uploadResult && (
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <AlertDescription className="space-y-2">
                <p className="font-semibold">Upload Successful!</p>
                <div className="text-sm space-y-1">
                  <p>SHA-256: <code className="text-xs">{uploadResult.sha256}</code></p>
                  <p>Size: {uploadResult.size} bytes</p>
                  <p>Type: {uploadResult.type}</p>
                  <div className="flex items-center gap-2">
                    <span>Primary URL:</span>
                    <a 
                      href={uploadResult.url} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-primary hover:underline flex items-center gap-1"
                    >
                      View <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p>Mirrors: {uploadResult.mirrors.length}</p>
                </div>
                
                {uploadResult.url && (
                  <div className="mt-2">
                    <img 
                      src={uploadResult.url} 
                      alt="Uploaded" 
                      className="max-w-xs rounded border"
                    />
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}
        </TabsContent>

        <TabsContent value="servers" className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold">Server Status</h3>
            <Button onClick={checkServerHealth} size="sm" variant="outline">
              Check Health
            </Button>
          </div>

          {serverStatuses.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Click "Check Health" to test Blossom servers
            </p>
          ) : (
            <div className="space-y-2">
              {serverStatuses.map((server) => (
                <div 
                  key={server.url} 
                  className="flex items-center justify-between p-3 border rounded"
                >
                  <div className="flex-1">
                    <code className="text-sm">{server.url}</code>
                  </div>
                  <div className="flex items-center gap-2">
                    {server.latency && (
                      <span className="text-xs text-muted-foreground">
                        {server.latency}ms
                      </span>
                    )}
                    <Badge 
                      variant={
                        server.status === 'online' ? 'default' : 
                        server.status === 'offline' ? 'destructive' : 
                        'secondary'
                      }
                    >
                      {server.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold">Debug Logs</h3>
            <Button 
              onClick={() => setTestLogs([])} 
              size="sm" 
              variant="outline"
            >
              Clear Logs
            </Button>
          </div>
          
          <div className="bg-muted p-4 rounded-lg h-96 overflow-y-auto font-mono text-xs space-y-1">
            {testLogs.length === 0 ? (
              <p className="text-muted-foreground">No logs yet. Upload a file to see logs.</p>
            ) : (
              testLogs.map((log, index) => (
                <div key={index} className="whitespace-pre-wrap">
                  {log}
                </div>
              ))
            )}
          </div>
        </TabsContent>
      </Tabs>
    </Card>
  );
}
