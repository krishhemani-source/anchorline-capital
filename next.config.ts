import type { NextConfig } from 'next';
const config: NextConfig = { serverExternalPackages: ['imapflow', 'mailparser', 'nodemailer', '@electric-sql/pglite'] };
export default config;
