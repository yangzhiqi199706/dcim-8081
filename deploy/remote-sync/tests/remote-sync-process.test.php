<?php

require_once dirname(__DIR__) . '/src/services/RemoteSyncProcess.php';

function processAssertSame($expected, $actual, string $message): void
{
    if ($expected !== $actual) {
        throw new RuntimeException($message . ': ' . var_export($actual, true));
    }
}

$argument = 'value;echo should-not-run';
$result = RemoteSyncProcess::run([
    PHP_BINARY,
    '-r',
    'echo $argv[1];',
    $argument,
]);
processAssertSame(0, $result['exitCode'], 'parameterized process must exit successfully');
processAssertSame($argument, $result['stdout'], 'arguments must not be interpreted by a shell');

$environmentResult = RemoteSyncProcess::run([
    PHP_BINARY,
    '-r',
    'echo getenv("REMOTE_SYNC_PROCESS_TEST");',
], [
    'env' => ['REMOTE_SYNC_PROCESS_TEST' => 'environment-value'],
]);
processAssertSame(0, $environmentResult['exitCode'], 'environment process must exit successfully');
processAssertSame('environment-value', $environmentResult['stdout'], 'explicit environment must reach the process');

$stdinResult = RemoteSyncProcess::run([
    PHP_BINARY,
    '-r',
    'echo stream_get_contents(STDIN);',
], [
    'stdin' => 'input-value',
]);
processAssertSame(0, $stdinResult['exitCode'], 'stdin process must exit successfully');
processAssertSame('input-value', $stdinResult['stdout'], 'stdin must be written without a temporary file');

echo "remote sync process tests passed\n";
