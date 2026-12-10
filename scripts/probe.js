import { runProbeCli } from '../src/probe-cli.js';

process.exitCode = await runProbeCli({ env: process.env, outputPath: process.argv[2] });
