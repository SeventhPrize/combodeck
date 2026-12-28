import type { Plugin } from 'vite';

export interface ShippedPackage {
  dir: string;
  pkg: { name: string; version: string; [key: string]: unknown };
}
export function shippedPackages(appDir?: string): ShippedPackage[];
export function thirdPartyLicenses(appDir?: string): string;
export function thirdPartyLicensesPlugin(): Plugin;
