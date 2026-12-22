/**
 * Audit Logger Service
 * Centralized logging utility for all verification attempts
 */

import { db } from "../db";
import { attendanceVerificationLogs } from "@shared/schema";
import type { InsertAttendanceVerificationLog } from "@shared/schema";

export interface AuditLogData {
  userId: number;
  organizationId: number;
  verificationType: 'face' | 'pin';
  success: boolean;
  faceConfidence?: number;
  livenessScore?: number;
  locationLatitude?: number;
  locationLongitude?: number;
  deviceInfo?: string;
  failureReason?: string;
  metadata?: Record<string, any>;
}

export interface DeviceInfo {
  userAgent?: string;
  ipAddress?: string;
  platform?: string;
  browser?: string;
  deviceType?: string;
}

export class AuditLogger {
  /**
   * Log a verification attempt with comprehensive metadata
   */
  static async logVerificationAttempt(
    data: AuditLogData,
    deviceInfo?: DeviceInfo
  ): Promise<void> {
    try {
      const logEntry: InsertAttendanceVerificationLog = {
        organizationId: data.organizationId,
        userId: data.userId,
        verificationType: data.verificationType,
        success: data.success,
        faceConfidence: data.faceConfidence,
        livenessScore: data.livenessScore,
        locationLatitude: data.locationLatitude,
        locationLongitude: data.locationLongitude,
        deviceInfo: deviceInfo ? JSON.stringify(deviceInfo) : data.deviceInfo,
        failureReason: data.failureReason,
        metadata: data.metadata || {},
      };

      await db.insert(attendanceVerificationLogs).values(logEntry);
      
      console.log(`[AUDIT] ${data.verificationType.toUpperCase()} verification ${data.success ? 'SUCCESS' : 'FAILED'} for user ${data.userId}`, {
        organizationId: data.organizationId,
        confidence: data.faceConfidence,
        livenessScore: data.livenessScore,
        failureReason: data.failureReason
      });
    } catch (error) {
      console.error('[AUDIT] Failed to log verification attempt:', error);
      // Don't throw - audit logging failure shouldn't break the main flow
    }
  }

  /**
   * Log face verification attempt
   */
  static async logFaceVerification(
    userId: number,
    organizationId: number,
    success: boolean,
    options: {
      faceConfidence?: number;
      livenessScore?: number;
      locationLatitude?: number;
      locationLongitude?: number;
      deviceInfo?: DeviceInfo;
      failureReason?: string;
      metadata?: Record<string, any>;
    } = {}
  ): Promise<void> {
    await this.logVerificationAttempt({
      userId,
      organizationId,
      verificationType: 'face',
      success,
      faceConfidence: options.faceConfidence,
      livenessScore: options.livenessScore,
      locationLatitude: options.locationLatitude,
      locationLongitude: options.locationLongitude,
      deviceInfo: options.deviceInfo ? JSON.stringify(options.deviceInfo) : undefined,
      failureReason: options.failureReason,
      metadata: options.metadata,
    }, options.deviceInfo);
  }

  /**
   * Log PIN verification attempt
   */
  static async logPinVerification(
    userId: number,
    organizationId: number,
    success: boolean,
    options: {
      locationLatitude?: number;
      locationLongitude?: number;
      deviceInfo?: DeviceInfo;
      failureReason?: string;
      metadata?: Record<string, any>;
    } = {}
  ): Promise<void> {
    await this.logVerificationAttempt({
      userId,
      organizationId,
      verificationType: 'pin',
      success,
      locationLatitude: options.locationLatitude,
      locationLongitude: options.locationLongitude,
      deviceInfo: options.deviceInfo ? JSON.stringify(options.deviceInfo) : undefined,
      failureReason: options.failureReason,
      metadata: options.metadata,
    }, options.deviceInfo);
  }

  /**
   * Extract device info from request headers
   */
  static extractDeviceInfo(req: any): DeviceInfo {
    const userAgent = req.headers['user-agent'] || '';
    const ipAddress = req.ip || 
                     req.headers['x-forwarded-for'] || 
                     req.headers['x-real-ip'] || 
                     req.connection?.remoteAddress || 
                     'unknown';

    // Parse user agent for browser and platform info
    const browser = this.parseBrowser(userAgent);
    const platform = this.parsePlatform(userAgent);
    const deviceType = this.parseDeviceType(userAgent);

    return {
      userAgent,
      ipAddress: Array.isArray(ipAddress) ? ipAddress[0] : ipAddress,
      platform,
      browser,
      deviceType,
    };
  }

  /**
   * Parse browser from user agent
   */
  private static parseBrowser(userAgent: string): string {
    if (userAgent.includes('Chrome')) return 'Chrome';
    if (userAgent.includes('Firefox')) return 'Firefox';
    if (userAgent.includes('Safari')) return 'Safari';
    if (userAgent.includes('Edge')) return 'Edge';
    if (userAgent.includes('Opera')) return 'Opera';
    return 'Unknown';
  }

  /**
   * Parse platform from user agent
   */
  private static parsePlatform(userAgent: string): string {
    if (userAgent.includes('Windows')) return 'Windows';
    if (userAgent.includes('Mac OS')) return 'macOS';
    if (userAgent.includes('Linux')) return 'Linux';
    if (userAgent.includes('Android')) return 'Android';
    if (userAgent.includes('iOS')) return 'iOS';
    return 'Unknown';
  }

  /**
   * Parse device type from user agent
   */
  private static parseDeviceType(userAgent: string): string {
    if (userAgent.includes('Mobile')) return 'Mobile';
    if (userAgent.includes('Tablet')) return 'Tablet';
    if (userAgent.includes('iPad')) return 'Tablet';
    return 'Desktop';
  }
}
