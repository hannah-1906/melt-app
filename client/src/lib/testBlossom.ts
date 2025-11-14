/**
 * Blossom Upload Testing & Debugging Script
 * 
 * This file helps diagnose issues with Blossom uploads.
 * Run this in your browser console to test each step.
 */

import { uploadToBlossom, BLOSSOM_SERVERS } from './nostr';
import type { UserKeys } from '@shared/schema';

export async function testBlossomUpload(file: File, userKeys: UserKeys) {
  console.group('🌸 Blossom Upload Test');
  
  try {
    // Step 1: Validate inputs
    console.log('Step 1: Validating inputs...');
    console.log('- File:', file.name, file.type, file.size, 'bytes');
    console.log('- User keys:', userKeys.privateKey ? '✅ Present' : '❌ Missing');
    
    if (!file.type.startsWith('image/')) {
      throw new Error('File must be an image');
    }
    
    // Step 2: Test SHA-256 calculation
    console.log('\nStep 2: Calculating SHA-256...');
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const sha256 = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    console.log('- SHA-256:', sha256);
    console.log('- Length:', sha256.length, 'chars (should be 64)');
    
    // Step 3: Test Blossom server connectivity
    console.log('\nStep 3: Testing server connectivity...');
    for (const server of BLOSSOM_SERVERS) {
      try {
        const response = await fetch(server, { method: 'HEAD' });
        console.log(`- ${server}: ✅ Reachable (${response.status})`);
      } catch (error) {
        console.log(`- ${server}: ❌ Unreachable`, error);
      }
    }
    
    // Step 4: Attempt upload
    console.log('\nStep 4: Uploading to Blossom...');
    const result = await uploadToBlossom(file, userKeys);
    
    console.log('✅ Upload successful!');
    console.log('Result:', {
      url: result.url,
      sha256: result.sha256,
      size: result.size,
      type: result.type,
      mirrors: result.mirrors,
    });
    
    // Step 5: Verify uploaded file
    console.log('\nStep 5: Verifying uploaded file...');
    try {
      const verifyResponse = await fetch(result.url, { method: 'HEAD' });
      console.log('- Primary URL:', verifyResponse.ok ? '✅ Accessible' : '❌ Failed');
      
      for (const mirror of result.mirrors) {
        try {
          const mirrorResponse = await fetch(mirror, { method: 'HEAD' });
          console.log(`- Mirror ${mirror}:`, mirrorResponse.ok ? '✅ Accessible' : '❌ Failed');
        } catch (error) {
          console.log(`- Mirror ${mirror}: ❌ Failed`, error);
        }
      }
    } catch (error) {
      console.log('- Verification failed:', error);
    }
    
    console.groupEnd();
    return result;
    
  } catch (error) {
    console.error('❌ Blossom upload failed:', error);
    console.groupEnd();
    throw error;
  }
}

/**
 * Test the auth event creation
 */
export function testAuthEvent(userKeys: UserKeys, url: string, sha256: string) {
  console.group('🔐 Auth Event Test');
  
  try {
    const { generateSecretKey, getPublicKey, finalizeEvent } = require('nostr-tools/pure');
    const { decode } = require('nostr-tools/nip19');
    
    const { type, data } = decode(userKeys.privateKey);
    if (type !== 'nsec') throw new Error('Invalid private key format');
    
    const sk = data as Uint8Array;
    const pk = getPublicKey(sk);
    
    console.log('- Public key:', pk);
    console.log('- Upload URL:', url);
    console.log('- SHA-256:', sha256);
    
    const unsignedEvent = {
      kind: 24242,
      created_at: Math.floor(Date.now() / 1000),
      tags: [
        ['u', url],
        ['method', 'PUT'],
        ['x', sha256],
      ],
      content: '',
      pubkey: pk,
    };
    
    console.log('- Unsigned event:', unsignedEvent);
    
    const signedEvent = finalizeEvent(unsignedEvent, sk);
    console.log('- Signed event:', signedEvent);
    
    const authToken = btoa(JSON.stringify(signedEvent));
    console.log('- Auth token length:', authToken.length);
    console.log('- Auth token preview:', authToken.slice(0, 100) + '...');
    
    console.log('✅ Auth event created successfully');
    console.groupEnd();
    
    return authToken;
    
  } catch (error) {
    console.error('❌ Auth event creation failed:', error);
    console.groupEnd();
    throw error;
  }
}

/**
 * Comprehensive diagnostic test
 */
export async function runDiagnostics(userKeys: UserKeys) {
  console.group('🔬 Blossom Diagnostics');
  
  // Test 1: Crypto API availability
  console.log('Test 1: Crypto API');
  console.log('- crypto.subtle available:', !!crypto.subtle);
  console.log('- SHA-256 supported:', crypto.subtle ? '✅' : '❌');
  
  // Test 2: Fetch API
  console.log('\nTest 2: Fetch API');
  console.log('- fetch available:', !!fetch);
  console.log('- CORS mode:', 'Should support cors mode');
  
  // Test 3: Keys format
  console.log('\nTest 3: User Keys');
  console.log('- Private key format:', userKeys.privateKey?.startsWith('nsec') ? '✅ Valid nsec' : '❌ Invalid');
  console.log('- Public key format:', userKeys.publicKey?.startsWith('npub') ? '✅ Valid npub' : '❌ Invalid');
  
  // Test 4: Blossom servers reachability
  console.log('\nTest 4: Blossom Servers');
  for (const server of BLOSSOM_SERVERS) {
    try {
      const start = Date.now();
      const response = await fetch(server, { method: 'HEAD' });
      const latency = Date.now() - start;
      console.log(`- ${server}:`);
      console.log(`  Status: ${response.status}`);
      console.log(`  Latency: ${latency}ms`);
      console.log(`  CORS: ${response.headers.get('access-control-allow-origin') ? '✅' : '⚠️'}`);
    } catch (error) {
      console.log(`- ${server}: ❌`, error);
    }
  }
  
  console.groupEnd();
}

// Export for use in browser console
if (typeof window !== 'undefined') {
  (window as any).blossomTest = {
    testBlossomUpload,
    testAuthEvent,
    runDiagnostics,
  };
  console.log('🌸 Blossom test utilities loaded!');
  console.log('Run: blossomTest.runDiagnostics(userKeys)');
}
