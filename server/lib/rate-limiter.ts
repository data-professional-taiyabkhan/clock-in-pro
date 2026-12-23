/**
 * Rate Limiter Service
 * Implements rate limiting for authentication attempts and API calls
 */

import { Request, Response, NextFunction } from 'express';

interface RateLimitConfig {
  windowMs: number; // Time window in milliseconds
  maxAttempts: number; // Maximum attempts per window
  blockDurationMs: number; // How long to block after exceeding limit
  skipSuccessfulRequests?: boolean; // Don't count successful requests
}

interface RateLimitEntry {
  key: string;
  count: number;
  resetTime: number;
  blockUntil?: number;
}

// In-memory store for rate limiting (in production, use Redis)
const rateLimitStore = new Map<string, RateLimitEntry>();

// Default rate limit configurations
const RATE_LIMITS = {
  // Failed face checks: 8 in 10 minutes, then a 5-minute wait (a PIN still works meanwhile)
  faceVerification: {
    windowMs: 10 * 60 * 1000,
    maxAttempts: 8,
    blockDurationMs: 5 * 60 * 1000,
    skipSuccessfulRequests: true
  },
  
  // Wrong PINs: 5 in 15 minutes, then a 10-minute wait. Guessing a 4-digit PIN would still take over a month.
  pinVerification: {
    windowMs: 15 * 60 * 1000,
    maxAttempts: 5,
    blockDurationMs: 10 * 60 * 1000,
    skipSuccessfulRequests: true
  },
  
  // General API: 100 requests per 15 minutes
  general: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxAttempts: 100,
    blockDurationMs: 60 * 60 * 1000, // 1 hour
    skipSuccessfulRequests: true
  },

  // Failed password sign-ins: 20 per 15 minutes per IP (only failures are counted, see /api/login)
  signIn: {
    windowMs: 15 * 60 * 1000,
    maxAttempts: 20,
    blockDurationMs: 15 * 60 * 1000,
    skipSuccessfulRequests: false
  },

  // New organisation signups: 10 per 15 minutes per IP
  signup: {
    windowMs: 15 * 60 * 1000,
    maxAttempts: 10,
    blockDurationMs: 30 * 60 * 1000,
    skipSuccessfulRequests: false
  },

  // "Forgot password" requests: 5 per 15 minutes per IP
  passwordReset: {
    windowMs: 15 * 60 * 1000,
    maxAttempts: 5,
    blockDurationMs: 30 * 60 * 1000,
    skipSuccessfulRequests: false
  },

  // Email code checks and resends: 15 per 15 minutes per IP (on top of the 5-tries-per-code lock)
  emailCode: {
    windowMs: 15 * 60 * 1000,
    maxAttempts: 15,
    blockDurationMs: 30 * 60 * 1000,
    skipSuccessfulRequests: false
  },

  // Made-up cafés to look round: 10 an hour per IP, each a few hundred rows
  demo: {
    windowMs: 60 * 60 * 1000,
    maxAttempts: 10,
    blockDurationMs: 60 * 60 * 1000,
    skipSuccessfulRequests: false
  },

  // Messages that claim to be from Stripe but that Stripe has never heard of: each one costs a question to Stripe
  strangers: {
    windowMs: 10 * 60 * 1000,
    maxAttempts: 20,
    blockDurationMs: 30 * 60 * 1000,
    skipSuccessfulRequests: false
  }
};

const RATE_LIMIT_LABELS: Record<string, string> = {
  faceVerification: "face verification",
  pinVerification: "PIN",
  general: "request",
  signIn: "sign-in",
  signup: "signup",
  passwordReset: "password reset",
  emailCode: "code",
  demo: "demo",
  strangers: "message",
};

export class RateLimiter {
  /**
   * Generate rate limit key for user/IP combination
   */
  private static generateKey(type: string, userId?: number, ip?: string): string {
    if (userId) {
      return `${type}:user:${userId}`;
    }
    return `${type}:ip:${ip || 'unknown'}`;
  }

  /**
   * Get current rate limit entry
   */
  private static getEntry(key: string): RateLimitEntry | undefined {
    const entry = rateLimitStore.get(key);
    
    // Clean up expired entries (but keep one that is still blocked, so a block lasts its full duration)
    const stillBlocked = !!entry?.blockUntil && Date.now() < entry.blockUntil;
    if (entry && Date.now() > entry.resetTime && !stillBlocked) {
      rateLimitStore.delete(key);
      return undefined;
    }
    
    return entry;
  }

  /**
   * Create or update rate limit entry
   */
  private static setEntry(key: string, entry: RateLimitEntry): void {
    rateLimitStore.set(key, entry);
  }

  /**
   * Check if request is rate limited
   */
  static async checkLimit(
    type: keyof typeof RATE_LIMITS,
    userId?: number,
    ip?: string,
    isSuccess: boolean = false
  ): Promise<{ allowed: boolean; remaining: number; resetTime: number; blockUntil?: number }> {
    const config = RATE_LIMITS[type];
    const key = this.generateKey(type, userId, ip);
    const now = Date.now();
    
    let entry = this.getEntry(key);
    
    // Check if currently blocked
    if (entry?.blockUntil && now < entry.blockUntil) {
      return {
        allowed: false,
        remaining: 0,
        resetTime: entry.resetTime,
        blockUntil: entry.blockUntil
      };
    }
    
    // Create new entry if doesn't exist
    if (!entry) {
      entry = {
        key,
        count: 0,
        resetTime: now + config.windowMs
      };
    }
    
    // Increment counter if not successful request (and config says to skip)
    if (!isSuccess || !config.skipSuccessfulRequests) {
      entry.count++;
    }
    
    // Check if limit exceeded
    if (entry.count > config.maxAttempts) {
      entry.blockUntil = now + config.blockDurationMs;
      this.setEntry(key, entry);
      
      // Log rate limit violation
      await this.logRateLimitViolation(type, userId, ip, entry.count);
      
      return {
        allowed: false,
        remaining: 0,
        resetTime: entry.resetTime,
        blockUntil: entry.blockUntil
      };
    }
    
    // Update entry
    this.setEntry(key, entry);
    
    return {
      allowed: true,
      remaining: Math.max(0, config.maxAttempts - entry.count),
      resetTime: entry.resetTime
    };
  }

  /**
   * Log rate limit violations for security monitoring
   */
  private static async logRateLimitViolation(
    type: string,
    userId?: number,
    ip?: string,
    attempts?: number
  ): Promise<void> {
    try {
      console.warn(`[RATE_LIMIT] Violation detected:`, {
        type,
        userId,
        ip,
        attempts,
        timestamp: new Date().toISOString()
      });
      
      // In a real implementation, you might want to:
      // - Send alerts to security team
      // - Log to security monitoring system
      // - Trigger additional security measures
      
    } catch (error) {
      console.error('[RATE_LIMIT] Failed to log violation:', error);
    }
  }

  /**
   * Reset rate limit for a specific key (admin function)
   */
  static resetLimit(type: string, userId?: number, ip?: string): boolean {
    const key = this.generateKey(type, userId, ip);
    return rateLimitStore.delete(key);
  }

  /**
   * Get rate limit status for a key
   */
  static getStatus(type: string, userId?: number, ip?: string): {
    count: number;
    remaining: number;
    resetTime: number;
    blockUntil?: number;
  } | null {
    const config = (RATE_LIMITS as Record<string, RateLimitConfig>)[type];
    const key = this.generateKey(type, userId, ip);
    const entry = this.getEntry(key);
    
    if (!entry) {
      return {
        count: 0,
        remaining: config.maxAttempts,
        resetTime: Date.now() + config.windowMs
      };
    }
    
    return {
      count: entry.count,
      remaining: Math.max(0, config.maxAttempts - entry.count),
      resetTime: entry.resetTime,
      blockUntil: entry.blockUntil
    };
  }

  /**
   * Clean up expired entries (call periodically)
   */
  static cleanup(): number {
    const now = Date.now();
    let cleaned = 0;
    
    for (const [key, entry] of rateLimitStore.entries()) {
      if (now > entry.resetTime && (!entry.blockUntil || now > entry.blockUntil)) {
        rateLimitStore.delete(key);
        cleaned++;
      }
    }
    
    return cleaned;
  }
}

/**
 * Express middleware for rate limiting
 */
export function createRateLimitMiddleware(type: keyof typeof RATE_LIMITS) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).user?.id;
      const ip = req.ip || req.headers['x-forwarded-for'] as string || req.connection.remoteAddress;
      
      const result = await RateLimiter.checkLimit(type, userId, ip);
      
      if (!result.allowed) {
        const blockUntil = result.blockUntil ? new Date(result.blockUntil).toISOString() : null;
        
        return res.status(429).json({
          error: 'Rate limit exceeded',
          message: `Too many ${RATE_LIMIT_LABELS[type] ?? type} attempts. Please try again later.`,
          remaining: result.remaining,
          resetTime: new Date(result.resetTime).toISOString(),
          blockUntil,
          retryAfter: Math.ceil((result.resetTime - Date.now()) / 1000)
        });
      }
      
      // Add rate limit headers
      res.set({
        'X-RateLimit-Limit': RATE_LIMITS[type].maxAttempts.toString(),
        'X-RateLimit-Remaining': result.remaining.toString(),
        'X-RateLimit-Reset': Math.ceil(result.resetTime / 1000).toString()
      });
      
      // Store result in request for use in route handlers
      (req as any).rateLimit = result;
      
      next();
    } catch (error) {
      console.error('[RATE_LIMIT] Middleware error:', error);
      next(); // Continue on error to avoid breaking the app
    }
  };
}

/**
 * Rate limit for PIN and face clock-ins. Only FAILED attempts count: the route calls
 * recordAuthFailure(req) on a wrong PIN or a face that doesn't match, so staff who clock
 * in and out normally are never blocked. A block only pauses these checks; it no longer
 * deactivates the account (that used to switch staff off, drop them from billing, and
 * leave them switched off for good if the server restarted during the block).
 */
export function createAuthRateLimitMiddleware(type: keyof typeof RATE_LIMITS) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).user?.id;
      const ip = req.ip || (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress;

      const status = RateLimiter.getStatus(type, userId, ip);
      if (status?.blockUntil && Date.now() < status.blockUntil) {
        const retryAfter = Math.ceil((status.blockUntil - Date.now()) / 1000);
        const minutes = Math.max(1, Math.ceil(retryAfter / 60));
        return res.status(429).json({
          error: 'Rate limit exceeded',
          message: `Too many failed ${RATE_LIMIT_LABELS[type] ?? type} attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
          blockUntil: new Date(status.blockUntil).toISOString(),
          retryAfter,
        });
      }

      (req as any).recordAuthFailure = () => RateLimiter.checkLimit(type, userId, ip);
      next();
    } catch (error) {
      console.error('[RATE_LIMIT] Auth middleware error:', error);
      next();
    }
  };
}

/** Count one failed PIN or face attempt for this request (see createAuthRateLimitMiddleware). */
export async function recordAuthFailure(req: Request): Promise<void> {
  const record = (req as any).recordAuthFailure as undefined | (() => Promise<unknown>);
  if (record) await record();
}

// Cleanup expired entries every 5 minutes
setInterval(() => {
  const cleaned = RateLimiter.cleanup();
  if (cleaned > 0) {
    console.log(`[RATE_LIMIT] Cleaned up ${cleaned} expired entries`);
  }
}, 5 * 60 * 1000);
