// Select the real Python executable for frontend tests on restricted Windows
// hosts where the registry-based `py -3.13` launcher cannot discover Python.
// No requests, assertions, server behavior, or test results are intercepted.
const childProcess = require('node:child_process');
const { syncBuiltinESMExports } = require('node:module');
const originalSpawn = childProcess.spawn;
childProcess.spawn = function (command, args, options) {
  if (command === 'py' && args?.[0] === '-3.13' && process.env.TASKFORGE_TEST_PYTHON) {
    return originalSpawn(process.env.TASKFORGE_TEST_PYTHON, args.slice(1), options);
  }
  return originalSpawn(command, args, options);
};
syncBuiltinESMExports();
