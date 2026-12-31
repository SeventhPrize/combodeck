#!/usr/bin/env node
// The `combodeck` command. Node 23.6+ runs the TypeScript sources directly (type stripping).
import { main } from '../src/main.ts';

process.exitCode = await main(process.argv.slice(2));
