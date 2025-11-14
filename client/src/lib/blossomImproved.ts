/**
 * IMPROVED BLOSSOM UPLOAD IMPLEMENTATION
 * 
 * This file contains enhanced versions of the Blossom upload functions
 * with better error handling, retries, and diagnostics.
 * 
 * Copy these functions to replace the existing ones in nostr.ts
 */

import { generateSecretKey, getPublicKey, finalizeEvent, type UnsignedEvent } from 'nostr-tools/pure';
import * as nip19 from 'nostr-tools/nip19';
import type { UserKeys } from '@shared/schema';

export const BLOSSOM_SERVERS = [
  'https://blossom.primal.net',
  'https://blossom.nostr.build',
  'https://cdn.satellite.earth',
];

export interface BlossomUploadResult {
  url: string;
  sha256: string;
  size: number;
  type: string;
  mirrors: string[];
}

/**
 * Calculate SHA-256 hash of a file
 */
async function calculateSHA256(file: File): Promise<string> {
  try {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const sha256 = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    
    console.log('[Blossom] SHA-256 calculated:', sha256);
    return sha256;
  } catch (error) {
    console.error('[Blossom] SHA-256 calculation failed:', error);
    throw new Error('Failed to calculate file hash. Ensure you are using HTTPS or localhost.');
  }
}

/**
 * Create Blossom authentication event (kind 24242)
 */
function createBlossomAuthEvent(
  privateKeyNsec: string,
  url: string,
  method: string,
  sha256?: string
): string {
  try {
    const { type, data } = nip19.decode(privateKeyNsec);
    if (type !== 'nsec') throw new Error('Invalid private key format');
    
    const sk = data as Uint8Array;
    const pk = getPublicKey(sk);
    
    const tags: string[][] = [
      ['u', url],
      ['method', method],
    ];
    
    if (sha256) {
      tags.push(['x', sha256]);
    }
    
    const unsignedEvent: UnsignedEvent = {
      kind: 24242,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: '',
      pubkey: pk,
    };

    const signedEvent = finalizeEvent(unsignedEvent, sk);
    const authToken = btoa(JSON.stringify(signedEvent));
    
    console.log('[Blossom] Auth event created:', {
      eventId: signedEvent.id,
      method,
      url: url.slice(0, 50) + '...',
      tokenLength: authToken.length
    });
    
    return authToken;
  } catch (error) {
    console.error('[Blossom] Auth event creation failed:', error);
    throw new Error('Failed to create authentication event');
  }
}

/**
 * Test if a Blossom server is reachable
 */
async function testServerHealth(serverUrl: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout
    
    const response = await fetch(serverUrl, {
      method: 'HEAD',
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);
    const isHealthy = response.ok || response.status === 404; // 404 is ok for HEAD on root
    
    console.log(`[Blossom] Server ${serverUrl}: ${isHealthy ? '✅ Healthy' : '❌ Unhealthy'} (${response.status})`);
    return isHealthy;
  } catch (error) {
    console.warn(`[Blossom] Server ${serverUrl}: ❌ Unreachable`, error);
    return false;
  }
}

/**
 * Upload file to a single Blossom server with retry logic
 */
async function uploadToBlossomServer(
  file: File,
  serverUrl: string,
  privateKeyNsec: string,
  sha256: string,
  attempt: number = 1
): Promise<{ url: string; sha256: string; size: number; type: string } | null> {
  const maxAttempts = 2;
  const uploadUrl = `${serverUrl}/upload`;
  
  try {
    console.log(`[Blossom] Attempt ${attempt}/${maxAttempts} - Uploading to ${serverUrl}...`);
    
    // Create auth token
    const authToken = createBlossomAuthEvent(
      privateKeyNsec,
      uploadUrl,
      'PUT',
      sha256
    );
    
    // Create controller for timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000); // 60 second timeout
    
    // Upload file
    const response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `Nostr ${authToken}`,
        'Content-Type': file.type,
      },
      body: file,
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);
    
    // Handle response
    if (!response.ok) {
      const errorText = await response.text().catch(() => 'No error details');
      console.error(`[Blossom] Upload to ${serverUrl} failed:`, {
        status: response.status,
        statusText: response.statusText,
        error: errorText
      });
      
      // Retry on server errors (5xx)
      if (response.status >= 500 && attempt < maxAttempts) {
        console.log(`[Blossom] Retrying ${serverUrl} after ${response.status}...`);
        await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1 second
        return uploadToBlossomServer(file, serverUrl, privateKeyNsec, sha256, attempt + 1);
      }
      
      throw new Error(`HTTP ${response.status}: ${errorText}`);
    }
    
    // Parse response
    const contentType = response.headers.get('content-type');
    let data: any;
    
    if (contentType?.includes('application/json')) {
      data = await response.json();
    } else {
      // Some servers return plain text or different format
      const text = await response.text();
      console.warn('[Blossom] Non-JSON response:', text.slice(0, 200));
      data = { url: `${serverUrl}/${sha256}`, sha256, size: file.size, type: file.type };
    }
    
    // Construct result
    const result = {
      url: data.url || `${serverUrl}/${sha256}`,
      sha256: data.sha256 || sha256,
      size: data.size || file.size,
      type: data.type || file.type,
    };
    
    console.log(`[Blossom] ✅ Upload successful to ${serverUrl}:`, result.url);
    return result;
    
  } catch (error: any) {
    if (error.name === 'AbortError') {
      console.error(`[Blossom] Upload to ${serverUrl} timed out`);
    } else {
      console.error(`[Blossom] Upload to ${serverUrl} failed:`, error);
    }
    
    // Retry on network errors
    if (attempt < maxAttempts && (error.name === 'AbortError' || error.message.includes('fetch'))) {
      console.log(`[Blossom] Retrying ${serverUrl}...`);
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait 2 seconds
      return uploadToBlossomServer(file, serverUrl, privateKeyNsec, sha256, attempt + 1);
    }
    
    return null;
  }
}

/**
 * Main upload function - uploads to multiple Blossom servers
 */
export async function uploadToBlossom(
  file: File,
  userKeys: UserKeys,
  servers: string[] = BLOSSOM_SERVERS
): Promise<BlossomUploadResult> {
  console.group('🌸 Blossom Upload');
  console.log('File:', { name: file.name, size: file.size, type: file.type });
  
  try {
    // Validate input
    if (!file.type.startsWith('image/')) {
      throw new Error('Only image files are supported');
    }
    
    if (file.size > 100 * 1024 * 1024) { // 100MB limit
      throw new Error('File too large. Maximum size is 100MB');
    }
    
    // Calculate SHA-256 hash
    console.log('[Blossom] Calculating SHA-256 hash...');
    const sha256 = await calculateSHA256(file);
    
    // Test server health first (parallel)
    console.log('[Blossom] Testing server health...');
    const healthChecks = await Promise.all(
      servers.map(server => testServerHealth(server))
    );
    
    const healthyServers = servers.filter((_, index) => healthChecks[index]);
    
    if (healthyServers.length === 0) {
      throw new Error('No Blossom servers are currently available');
    }
    
    console.log(`[Blossom] ${healthyServers.length}/${servers.length} servers available`);
    
    // Upload to all healthy servers in parallel
    console.log(`[Blossom] Uploading to ${healthyServers.length} servers...`);
    const uploadPromises = healthyServers.map(server => 
      uploadToBlossomServer(file, server, userKeys.privateKey, sha256)
    );
    
    const results = await Promise.all(uploadPromises);
    const successful = results.filter((r): r is NonNullable<typeof r> => r !== null);
    
    if (successful.length === 0) {
      throw new Error('Failed to upload to any Blossom server. Check console for details.');
    }
    
    console.log(`[Blossom] ✅ Successfully uploaded to ${successful.length}/${healthyServers.length} servers`);
    
    // Use first successful upload as primary
    const primary = successful[0];
    const mirrors = successful.slice(1).map(r => r.url);
    
    const result: BlossomUploadResult = {
      url: primary.url,
      sha256: primary.sha256,
      size: primary.size,
      type: primary.type,
      mirrors,
    };
    
    console.log('[Blossom] Final result:', result);
    console.groupEnd();
    
    return result;
    
  } catch (error) {
    console.error('[Blossom] ❌ Upload failed:', error);
    console.groupEnd();
    throw error;
  }
}

/**
 * Quick test function - use in browser console
 */
export async function testBlossomQuick(file: File, userKeys: UserKeys) {
  try {
    const result = await uploadToBlossom(file, userKeys);
    console.log('✅ Upload successful!', result);
    
    // Test if URL is accessible
    const testResponse = await fetch(result.url, { method: 'HEAD' });
    console.log('URL accessible:', testResponse.ok);
    
    return result;
  } catch (error) {
    console.error('❌ Upload failed:', error);
    throw error;
  }
}
