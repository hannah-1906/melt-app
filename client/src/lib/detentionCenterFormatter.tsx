/**
 * Utility functions for formatting detention center information
 */
import React from 'react';

export interface ParsedDetentionCenter {
  facilityName: string;
  address: string;
  statistics: string[];
}

/**
 * Parse and format a detention center description
 * Example input: "DENVER CONTRACT DETENTION FACILITY 3130 OAKLAND ST, AURORA, CO 80010 Number of Detainees: 1180 Percentage with no criminal record: 70%"
 * 
 * Returns structured data that can be formatted for display
 */
export function parseDetentionDescription(description: string): ParsedDetentionCenter | null {
  if (!description) return null;

  // Try to identify if this is a detention center description
  // Look for patterns like "Number of Detainees:" or "Percentage with no criminal record"
  const isDetentionCenter = /Number of Detainees:|Percentage with no criminal record|detention|facility|DETENTION|FACILITY/i.test(description);
  
  if (!isDetentionCenter) {
    return null;
  }

  let facilityName = '';
  let address = '';
  const statistics: string[] = [];

  // Strategy: Split on "Number of" or other stat keywords first to isolate facility/address
  const statSplitMatch = description.match(/^(.*?)(Number of Detainees:|Percentage with no criminal record)/i);
  
  let facilityAndAddress = '';
  if (statSplitMatch) {
    facilityAndAddress = statSplitMatch[1].trim();
  } else {
    facilityAndAddress = description;
  }

  // Now parse the facility and address
  // Look for facility name: typically all caps ending in FACILITY, CENTER, or DETENTION
  // Handle multi-word patterns like "DETENTION FACILITY" or "PROCESSING CENTER"
  const facilityMatch = facilityAndAddress.match(/^([A-Z](?:[A-Z\s]+)?(?:FACILITY|CENTER|DETENTION|PROCESSING)(?:\s+(?:FACILITY|CENTER))?)/);
  if (facilityMatch) {
    facilityName = facilityMatch[1].trim();
    // Remove facility name from the remaining text
    facilityAndAddress = facilityAndAddress.substring(facilityMatch[0].length).trim();
  }

  // What remains should be the address
  // Look for address pattern: number + street, city, state zip
  // Pattern: "3130 OAKLAND ST, AURORA, CO 80010"
  // Structure: digits + space + street name + comma + city + comma + STATE + space + zip
  const addressPattern = /^(\d+\s+[^,]+,\s*[^,]+,\s*[A-Z]{2}\s+\d{5}(-\d{4})?)/i;
  const addressMatch = facilityAndAddress.match(addressPattern);
  
  if (addressMatch) {
    address = addressMatch[1].trim();
  } else {
    // Fallback: try simpler pattern if commas are missing
    // Just get everything until "Number of" or other stat keywords
    const simplePattern = /^([\d]+[^\n]*?)(?=\s*Number of|\s*Percentage|\s*Capacity|$)/i;
    const simpleMatch = facilityAndAddress.match(simplePattern);
    if (simpleMatch) {
      address = simpleMatch[1].trim();
    }
  }

  // Normalize address format to uppercase
  if (address) {
    address = address.toUpperCase().trim();
  }

  // Extract statistics from the full description
  const statPatterns = [
    { pattern: /Number of Detainees:\s*(\d+)/i, format: (match: RegExpMatchArray) => `Number of Detainees: ${match[1]}` },
    { pattern: /Percentage with no criminal record:\s*(\d+%)/i, format: (match: RegExpMatchArray) => `Percentage with no criminal record: ${match[1]}` },
    { pattern: /Capacity:\s*(\d+)/i, format: (match: RegExpMatchArray) => `Capacity: ${match[1]}` },
    { pattern: /Current Population:\s*(\d+)/i, format: (match: RegExpMatchArray) => `Current Population: ${match[1]}` },
  ];
  
  statPatterns.forEach(({ pattern, format }) => {
    const match = description.match(pattern);
    if (match) {
      statistics.push(format(match));
    }
  });
  
  return {
    facilityName: facilityName || 'Detention Facility',
    address: address || '',
    statistics
  };
}

/**
 * Format parsed detention center data as HTML for display in cards
 */
export function formatDetentionAsHTML(parsed: ParsedDetentionCenter): string {
  const parts: string[] = [];
  
  if (parsed.facilityName) {
    parts.push(`<div class="font-bold text-base mb-1 uppercase">${parsed.facilityName}</div>`);
  }
  
  if (parsed.address) {
    parts.push(`<div class="text-sm mb-2 uppercase">${parsed.address}</div>`);
  }
  
  if (parsed.statistics.length > 0) {
    const statsList = parsed.statistics
      .map(stat => `<div class="text-sm">• ${stat}</div>`)
      .join('');
    parts.push(`<div class="space-y-0.5">${statsList}</div>`);
  }
  
  return parts.join('');
}

/**
 * Format parsed detention center data as plain text for map popups
 */
export function formatDetentionAsText(parsed: ParsedDetentionCenter): string {
  const parts: string[] = [];
  
  if (parsed.facilityName) {
    parts.push(parsed.facilityName.toUpperCase());
  }
  
  if (parsed.address) {
    parts.push(parsed.address.toUpperCase());
  }
  
  if (parsed.statistics.length > 0) {
    parts.push(''); // Empty line before stats
    parsed.statistics.forEach(stat => {
      parts.push(`• ${stat}`);
    });
  }
  
  return parts.join('\n');
}

/**
 * Format parsed detention center data as JSX elements
 */
export function formatDetentionAsJSX(parsed: ParsedDetentionCenter): JSX.Element {
  return (
    <>
      {parsed.facilityName && (
        <div className="font-bold text-base mb-1 uppercase">{parsed.facilityName}</div>
      )}
      {parsed.address && (
        <div className="text-sm mb-2 uppercase">{parsed.address}</div>
      )}
      {parsed.statistics.length > 0 && (
        <div className="space-y-0.5 text-sm">
          {parsed.statistics.map((stat, idx) => (
            <div key={idx}>• {stat}</div>
          ))}
        </div>
      )}
    </>
  );
}
