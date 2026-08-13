// Fixture for the subprocess provider's error path: always exits non-zero.
process.stderr.write("simulated failure\n");
process.exit(1);
