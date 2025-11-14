import type { Sighting, NostrEvent, ProfileMetadata } from '@shared/schema';

/**
 * Efficient IndexedDB storage for NOSTR data
 * Stores sightings, profiles, and events with proper indexing
 */

const DB_NAME = 'MeltNostrDB';
const DB_VERSION = 4;

const STORES = {
  SIGHTINGS: 'sightings',
  GENERIC_POSTS: 'generic_posts',
  NEWS_ARTICLES: 'news_articles',
  PROFILES: 'profiles',
  REACTIONS: 'reactions',
  COMMENTS: 'comments',
  COMMENT_REACTIONS: 'comment_reactions',
  CONTACT_LISTS: 'contact_lists',
} as const;

class NostrStorage {
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;

  async init(): Promise<void> {
    if (this.db) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        // Sightings store
        if (!db.objectStoreNames.contains(STORES.SIGHTINGS)) {
          const sightingsStore = db.createObjectStore(STORES.SIGHTINGS, { keyPath: 'id' });
          sightingsStore.createIndex('pubkey', 'pubkey', { unique: false });
          sightingsStore.createIndex('timestamp', 'timestamp', { unique: false });
          sightingsStore.createIndex('geohash', 'geohash', { unique: false });
        }

        // Generic posts store
        if (!db.objectStoreNames.contains(STORES.GENERIC_POSTS)) {
          const postsStore = db.createObjectStore(STORES.GENERIC_POSTS, { keyPath: 'id' });
          postsStore.createIndex('pubkey', 'pubkey', { unique: false });
          postsStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        // News articles store
        if (!db.objectStoreNames.contains(STORES.NEWS_ARTICLES)) {
          const newsStore = db.createObjectStore(STORES.NEWS_ARTICLES, { keyPath: 'id' });
          newsStore.createIndex('pubkey', 'pubkey', { unique: false });
          newsStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        // Profiles store
        if (!db.objectStoreNames.contains(STORES.PROFILES)) {
          db.createObjectStore(STORES.PROFILES, { keyPath: 'pubkey' });
        }

        // Reactions store (upvotes/downvotes)
        if (!db.objectStoreNames.contains(STORES.REACTIONS)) {
          const reactionsStore = db.createObjectStore(STORES.REACTIONS, { keyPath: 'id' });
          reactionsStore.createIndex('eventId', 'eventId', { unique: false });
          reactionsStore.createIndex('pubkey', 'pubkey', { unique: false });
        }

        // Comments store
        if (!db.objectStoreNames.contains(STORES.COMMENTS)) {
          const commentsStore = db.createObjectStore(STORES.COMMENTS, { keyPath: 'id' });
          commentsStore.createIndex('eventId', 'eventId', { unique: false });
          commentsStore.createIndex('pubkey', 'pubkey', { unique: false });
        }

        // Comment reactions store (upvotes/downvotes for comments)
        if (!db.objectStoreNames.contains(STORES.COMMENT_REACTIONS)) {
          const commentReactionsStore = db.createObjectStore(STORES.COMMENT_REACTIONS, { keyPath: 'id' });
          commentReactionsStore.createIndex('eventId', 'eventId', { unique: false });
          commentReactionsStore.createIndex('pubkey', 'pubkey', { unique: false });
        }

        // Contact lists store (following/followers per NIP-02)
        if (!db.objectStoreNames.contains(STORES.CONTACT_LISTS)) {
          db.createObjectStore(STORES.CONTACT_LISTS, { keyPath: 'pubkey' });
        }
      };
    });

    return this.initPromise;
  }

  private async getStore(storeName: string, mode: IDBTransactionMode = 'readonly'): Promise<IDBObjectStore> {
    await this.init();
    if (!this.db) throw new Error('Database not initialized');
    const transaction = this.db.transaction(storeName, mode);
    return transaction.objectStore(storeName);
  }

  // ============ Sightings ============

  async saveSighting(sighting: Sighting): Promise<void> {
    const store = await this.getStore(STORES.SIGHTINGS, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.put(sighting);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getSighting(id: string): Promise<Sighting | null> {
    const store = await this.getStore(STORES.SIGHTINGS);
    return new Promise((resolve, reject) => {
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllSightings(): Promise<Sighting[]> {
    const store = await this.getStore(STORES.SIGHTINGS);
    return new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => {
        const sightings = request.result as Sighting[];
        // Sort by timestamp descending (newest first)
        sightings.sort((a, b) => b.timestamp - a.timestamp);
        resolve(sightings);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getSightingsByAuthor(pubkey: string): Promise<Sighting[]> {
    const store = await this.getStore(STORES.SIGHTINGS);
    const index = store.index('pubkey');
    return new Promise((resolve, reject) => {
      const request = index.getAll(pubkey);
      request.onsuccess = () => {
        const sightings = request.result as Sighting[];
        sightings.sort((a, b) => b.timestamp - a.timestamp);
        resolve(sightings);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getSightingsByGeohash(geohashPrefix: string): Promise<Sighting[]> {
    const allSightings = await this.getAllSightings();
    return allSightings.filter(s => s.geohash?.startsWith(geohashPrefix));
  }

  async deleteSighting(id: string): Promise<void> {
    const store = await this.getStore(STORES.SIGHTINGS, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.delete(id);
      request.onsuccess = () => {
        console.log('[Storage] Deleted sighting:', id);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async deleteAllRelatedData(eventId: string): Promise<void> {
    // Delete the sighting/post itself
    await this.deleteSighting(eventId);
    
    // Delete all comments for this event
    const commentsStore = await this.getStore(STORES.COMMENTS, 'readwrite');
    const commentsIndex = commentsStore.index('eventId');
    const commentsToDelete = await new Promise<string[]>((resolve, reject) => {
      const request = commentsIndex.getAllKeys(eventId);
      request.onsuccess = () => resolve(request.result as string[]);
      request.onerror = () => reject(request.error);
    });
    
    for (const commentId of commentsToDelete) {
      await new Promise<void>((resolve, reject) => {
        const request = commentsStore.delete(commentId);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
    
    // Delete all reactions for this event
    const reactionsStore = await this.getStore(STORES.REACTIONS, 'readwrite');
    const reactionsIndex = reactionsStore.index('eventId');
    const reactionsToDelete = await new Promise<string[]>((resolve, reject) => {
      const request = reactionsIndex.getAllKeys(eventId);
      request.onsuccess = () => resolve(request.result as string[]);
      request.onerror = () => reject(request.error);
    });
    
    for (const reactionId of reactionsToDelete) {
      await new Promise<void>((resolve, reject) => {
        const request = reactionsStore.delete(reactionId);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
    
    console.log('[Storage] Deleted event and all related data:', eventId);
  }

  // ============ Profiles ============

  async saveProfile(pubkey: string, profile: ProfileMetadata, timestamp?: number): Promise<void> {
    const store = await this.getStore(STORES.PROFILES, 'readwrite');
    
    // If timestamp provided and is not 0 (0 means force update), check if we already have a newer profile
    if (timestamp && timestamp > 0) {
      const existing = await new Promise<any>((resolve, reject) => {
        const request = store.get(pubkey);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      
      // If we have an existing profile and it's newer, don't overwrite
      if (existing && existing.timestamp && existing.timestamp > timestamp) {
        console.log('[Storage] Skipping older profile for:', pubkey.slice(0, 8), 
          'existing:', new Date(existing.timestamp * 1000).toISOString(),
          'new:', new Date(timestamp * 1000).toISOString());
        return;
      }
    }
    
    return new Promise((resolve, reject) => {
      const data = { pubkey, ...profile, timestamp: timestamp || Date.now() / 1000 };
      const request = store.put(data);
      request.onsuccess = () => {
        console.log('[Storage] Saved profile for:', pubkey.slice(0, 8), 
          'timestamp:', new Date((timestamp || Date.now() / 1000) * 1000).toISOString());
        resolve();
      }
      request.onerror = () => reject(request.error);
    });
  }

  async getProfile(pubkey: string): Promise<ProfileMetadata | null> {
    const store = await this.getStore(STORES.PROFILES);
    return new Promise((resolve, reject) => {
      const request = store.get(pubkey);
      request.onsuccess = () => {
        const result = request.result;
        if (!result) {
          resolve(null);
        } else {
          const { pubkey: _, ...profile } = result;
          resolve(profile as ProfileMetadata);
        }
      };
      request.onerror = () => reject(request.error);
    });
  }

  // ============ Reactions ============

  async saveReaction(reaction: NostrEvent): Promise<void> {
    const store = await this.getStore(STORES.REACTIONS, 'readwrite');
    const eventId = reaction.tags.find(tag => tag[0] === 'e')?.[1];
    if (!eventId) return;

    const data = {
      id: reaction.id,
      eventId,
      pubkey: reaction.pubkey,
      content: reaction.content, // '+' or '-'
      timestamp: reaction.created_at,
    };

    return new Promise((resolve, reject) => {
      const request = store.put(data);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getReactionsForEvent(eventId: string): Promise<Array<{ id: string; pubkey: string; content: string; timestamp: number }>> {
    const store = await this.getStore(STORES.REACTIONS);
    const index = store.index('eventId');
    return new Promise((resolve, reject) => {
      const request = index.getAll(eventId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  // ============ Comments ============

  async saveComment(comment: NostrEvent): Promise<void> {
    const store = await this.getStore(STORES.COMMENTS, 'readwrite');
    const eventId = comment.tags.find(tag => tag[0] === 'e')?.[1];
    if (!eventId) return;

    const data = {
      id: comment.id,
      eventId,
      pubkey: comment.pubkey,
      content: comment.content,
      timestamp: comment.created_at,
      tags: comment.tags, // IMPORTANT: Store tags for threading!
    };
    
    console.log('[Storage] Saving comment with tags:', comment.id.slice(0, 8), 'tags:', JSON.stringify(comment.tags));

    return new Promise((resolve, reject) => {
      const request = store.put(data);
      request.onsuccess = () => {
        console.log('[Storage] ✅ Comment saved successfully:', comment.id.slice(0, 8));
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getCommentsForEvent(eventId: string): Promise<Array<{ id: string; eventId: string; pubkey: string; content: string; timestamp: number; tags?: string[][] }>> {
    const store = await this.getStore(STORES.COMMENTS);
    const index = store.index('eventId');
    return new Promise((resolve, reject) => {
      const request = index.getAll(eventId);
      request.onsuccess = () => {
        const comments = request.result;
        comments.sort((a, b) => a.timestamp - b.timestamp); // oldest first for comments
        resolve(comments);
      };
      request.onerror = () => reject(request.error);
    });
  }

  // ============ Comment Reactions ============

  async saveCommentReaction(reaction: NostrEvent): Promise<void> {
    const store = await this.getStore(STORES.COMMENT_REACTIONS, 'readwrite');
    const eventId = reaction.tags.find(tag => tag[0] === 'e')?.[1];
    if (!eventId) return;

    const data = {
      id: reaction.id,
      eventId,
      pubkey: reaction.pubkey,
      content: reaction.content, // '+' or '-'
      timestamp: reaction.created_at,
    };

    return new Promise((resolve, reject) => {
      const request = store.put(data);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getCommentReactionsForEvent(eventId: string): Promise<Array<{ id: string; pubkey: string; content: string; timestamp: number }>> {
    const store = await this.getStore(STORES.COMMENT_REACTIONS);
    const index = store.index('eventId');
    return new Promise((resolve, reject) => {
      const request = index.getAll(eventId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  // ============ Contact Lists (NIP-02) ============

  async saveContactList(pubkey: string, followedPubkeys: string[]): Promise<void> {
    const store = await this.getStore(STORES.CONTACT_LISTS, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.put({ pubkey, following: followedPubkeys, timestamp: Date.now() });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getContactList(pubkey: string): Promise<string[] | null> {
    const store = await this.getStore(STORES.CONTACT_LISTS);
    return new Promise((resolve, reject) => {
      const request = store.get(pubkey);
      request.onsuccess = () => {
        const result = request.result;
        resolve(result ? result.following : null);
      };
      request.onerror = () => reject(request.error);
    });
  }

  // ============ Utility ============

  async clearAll(): Promise<void> {
    await this.init();
    if (!this.db) throw new Error('Database not initialized');

    const storeNames = [STORES.SIGHTINGS, STORES.PROFILES, STORES.REACTIONS, STORES.COMMENTS, STORES.COMMENT_REACTIONS, STORES.CONTACT_LISTS];
    
    for (const storeName of storeNames) {
      const store = await this.getStore(storeName, 'readwrite');
      await new Promise<void>((resolve, reject) => {
        const request = store.clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    }
  }

  async clearProfiles(): Promise<void> {
    const store = await this.getStore(STORES.PROFILES, 'readwrite');
    await new Promise<void>((resolve, reject) => {
      const request = store.clear();
      request.onsuccess = () => {
        console.log('[Storage] Cleared all profiles cache');
        resolve();
      }
      request.onerror = () => reject(request.error);
    });
  }

  async clearSightings(): Promise<void> {
    const store = await this.getStore(STORES.SIGHTINGS, 'readwrite');
    await new Promise<void>((resolve, reject) => {
      const request = store.clear();
      request.onsuccess = () => {
        console.log('[Storage] Cleared all sightings cache');
        resolve();
      }
      request.onerror = () => reject(request.error);
    });
  }

  // ============ Generic Posts ============

  async saveGenericPost(post: any): Promise<void> {
    const store = await this.getStore(STORES.GENERIC_POSTS, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.put(post);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getGenericPost(id: string): Promise<any | null> {
    const store = await this.getStore(STORES.GENERIC_POSTS);
    return new Promise((resolve, reject) => {
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllGenericPosts(): Promise<any[]> {
    const store = await this.getStore(STORES.GENERIC_POSTS);
    return new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => {
        const posts = request.result as any[];
        // Sort by timestamp descending (newest first)
        posts.sort((a, b) => b.timestamp - a.timestamp);
        resolve(posts);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getGenericPostsByAuthor(pubkey: string): Promise<any[]> {
    const store = await this.getStore(STORES.GENERIC_POSTS);
    const index = store.index('pubkey');
    return new Promise((resolve, reject) => {
      const request = index.getAll(pubkey);
      request.onsuccess = () => {
        const posts = request.result as any[];
        posts.sort((a, b) => b.timestamp - a.timestamp);
        resolve(posts);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async deleteGenericPost(id: string): Promise<void> {
    const store = await this.getStore(STORES.GENERIC_POSTS, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.delete(id);
      request.onsuccess = () => {
        console.log('[Storage] Deleted generic post:', id);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async clearGenericPosts(): Promise<void> {
    const store = await this.getStore(STORES.GENERIC_POSTS, 'readwrite');
    await new Promise<void>((resolve, reject) => {
      const request = store.clear();
      request.onsuccess = () => {
        console.log('[Storage] Cleared all generic posts cache');
        resolve();
      }
      request.onerror = () => reject(request.error);
    });
  }

  // ============ News Articles ============

  async saveNewsArticle(article: any): Promise<void> {
    const store = await this.getStore(STORES.NEWS_ARTICLES, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.put(article);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getNewsArticle(id: string): Promise<any | null> {
    const store = await this.getStore(STORES.NEWS_ARTICLES);
    return new Promise((resolve, reject) => {
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async getAllNewsArticles(): Promise<any[]> {
    const store = await this.getStore(STORES.NEWS_ARTICLES);
    return new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => {
        const articles = request.result as any[];
        // Sort by timestamp descending (newest first)
        articles.sort((a, b) => b.timestamp - a.timestamp);
        resolve(articles);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getNewsArticlesByAuthor(pubkey: string): Promise<any[]> {
    const store = await this.getStore(STORES.NEWS_ARTICLES);
    const index = store.index('pubkey');
    return new Promise((resolve, reject) => {
      const request = index.getAll(pubkey);
      request.onsuccess = () => {
        const articles = request.result as any[];
        articles.sort((a, b) => b.timestamp - a.timestamp);
        resolve(articles);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async deleteNewsArticle(id: string): Promise<void> {
    const store = await this.getStore(STORES.NEWS_ARTICLES, 'readwrite');
    return new Promise((resolve, reject) => {
      const request = store.delete(id);
      request.onsuccess = () => {
        console.log('[Storage] Deleted news article:', id);
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
  }

  async clearNewsArticles(): Promise<void> {
    const store = await this.getStore(STORES.NEWS_ARTICLES, 'readwrite');
    await new Promise<void>((resolve, reject) => {
      const request = store.clear();
      request.onsuccess = () => {
        console.log('[Storage] Cleared all news articles cache');
        resolve();
      }
      request.onerror = () => reject(request.error);
    });
  }

  async getStorageSize(): Promise<{ sightings: number; profiles: number; reactions: number; comments: number; commentReactions: number }> {
    const sightings = await this.getAllSightings();
    const store = await this.getStore(STORES.PROFILES);
    const profiles = await new Promise<number>((resolve, reject) => {
      const request = store.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    
    const reactionsStore = await this.getStore(STORES.REACTIONS);
    const reactions = await new Promise<number>((resolve, reject) => {
      const request = reactionsStore.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    
    const commentsStore = await this.getStore(STORES.COMMENTS);
    const comments = await new Promise<number>((resolve, reject) => {
      const request = commentsStore.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    const commentReactionsStore = await this.getStore(STORES.COMMENT_REACTIONS);
    const commentReactions = await new Promise<number>((resolve, reject) => {
      const request = commentReactionsStore.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    return {
      sightings: sightings.length,
      profiles,
      reactions,
      comments,
      commentReactions,
    };
  }
}

// Export singleton instance
export const nostrStorage = new NostrStorage();
